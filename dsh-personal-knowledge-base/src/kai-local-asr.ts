/**
 * Built-in Cohere Transcribe 2.
 *
 * A plugin-owned Python venv runs the ASR model in one managed child process.
 * The Host talks to it over stdin/stdout JSON lines, so no external server or
 * port is required. Packages install through Setup; model weights download on
 * first use.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const INSTALL_LOG = 'install.log'
const MARKER = 'installed.json'
const WORKER = 'worker.py'
const WORKER_SCRIPT = String.raw`import base64
import io
import json
import os
import sys
import traceback
import wave

protocol = os.fdopen(os.dup(1), 'w', encoding='utf-8', buffering=1)
os.dup2(2, 1)
sys.stdout = sys.stderr

MODEL_ID = os.environ.get('KAI_ASR_MODEL', 'CohereLabs/cohere-transcribe-2.0-nano')
processor = None
model = None


def load():
    global processor, model
    if model is not None:
        return
    import torch
    from huggingface_hub import snapshot_download
    from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor

    path = snapshot_download(MODEL_ID)
    processor = AutoProcessor.from_pretrained(path)
    device = 'mps' if torch.backends.mps.is_available() else 'cuda' if torch.cuda.is_available() else 'cpu'
    dtype = torch.float32 if device == 'cpu' else 'auto'
    model = AutoModelForSpeechSeq2Seq.from_pretrained(path, device_map=device, dtype=dtype)


def decode_wav(data):
    import numpy as np

    with wave.open(io.BytesIO(data), 'rb') as audio:
        channels = audio.getnchannels()
        width = audio.getsampwidth()
        rate = audio.getframerate()
        frames = audio.readframes(audio.getnframes())
    if width != 2:
        raise ValueError('Only 16-bit PCM WAV is supported')
    pcm = np.frombuffer(frames, dtype='<i2').astype(np.float32) / 32768.0
    if channels > 1:
        pcm = pcm.reshape(-1, channels).mean(axis=1)
    if rate != 16000 and len(pcm) > 0:
        target = max(1, int(round(len(pcm) * 16000 / rate)))
        pcm = np.interp(np.linspace(0, len(pcm) - 1, target), np.arange(len(pcm)), pcm).astype(np.float32)
    return pcm


def transcribe(audio, language):
    import torch

    load()
    inputs = processor.apply_transcription_request(audio, language=language or None, transcript_mode='verbatim').to(model.device, dtype=model.dtype)
    with torch.inference_mode():
        out = model.generate(**inputs)
    text = processor.decode(out, skip_special_tokens=True, audio_chunk_index=inputs['audio_chunk_index'])[0]
    return str(text).strip()


def handle(request):
    command = request.get('cmd')
    if command == 'ping':
        return {'ok': True, 'pong': True}
    if command == 'transcribe':
        audio = base64.b64decode(str(request.get('audioBase64') or ''))
        text = transcribe(decode_wav(audio), str(request.get('language') or ''))
        return {'ok': True, 'text': text}
    return {'ok': False, 'error': 'Invalid worker request'}


for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    request = {}
    try:
        request = json.loads(line)
        response = handle(request)
    except Exception as error:
        traceback.print_exc()
        response = {'ok': False, 'error': 'Built-in transcription failed: ' + str(error)}
    response['id'] = request.get('id')
    protocol.write(json.dumps(response) + '\n')
    protocol.flush()
`

const PACKAGES = [
  'transformers[torch,audio] @ git+https://github.com/huggingface/transformers',
  'accelerate',
  'huggingface_hub',
] as const

export interface KaiLocalAsrStatus {
  installed: boolean
  installing: boolean
  error: string
}

interface Pending {
  resolve: (value: string) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class KaiLocalAsr {
  private readonly pluginDir: string
  private readonly workDir: string
  private readonly venvDir: string
  private readonly venvPython: string
  private readonly modelsDir: string
  private readonly markerPath: string
  private readonly logPath: string
  private readonly workerPath: string
  private worker: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private stderrTail = ''
  private nextId = 1
  private pending = new Map<number, Pending>()
  private installPromise: Promise<KaiLocalAsrStatus> | null = null
  private installing = false
  private error = ''
  private disposed = false

  constructor(pluginDir: string) {
    this.pluginDir = pluginDir
    this.workDir = join(pluginDir, '.asr')
    this.venvDir = join(pluginDir, '.asr-venv')
    this.modelsDir = join(this.workDir, 'models')
    this.venvPython = process.platform === 'win32'
      ? join(this.venvDir, 'Scripts', 'python.exe')
      : join(this.venvDir, 'bin', 'python')
    this.markerPath = join(this.workDir, MARKER)
    this.logPath = join(this.workDir, INSTALL_LOG)
    this.workerPath = join(this.workDir, WORKER)
  }

  status(): KaiLocalAsrStatus {
    return {
      installed: this.installed(),
      installing: this.installing,
      error: this.error,
    }
  }

  installed(): boolean {
    return existsSync(this.markerPath) && existsSync(this.venvPython)
  }

  private command(executable: string, args: string[], capture = false): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(executable, args, {
        cwd: this.pluginDir,
        env: { ...process.env, PYTHONUNBUFFERED: '1', PIP_DISABLE_PIP_VERSION_CHECK: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let output = ''
      const keep = (chunk: Buffer): void => {
        const value = chunk.toString('utf8')
        output = `${output}${value}`.slice(-8000)
        if (!capture) return
        appendFileSync(this.logPath, value)
      }
      child.stdout.on('data', keep)
      child.stderr.on('data', keep)
      child.once('error', error => { reject(error) })
      child.once('exit', code => {
        if (code === 0) resolve(output)
        else reject(new Error(`${executable} exited with ${String(code)}: ${output.slice(-1200)}`))
      })
    })
  }

  /** Create the venv and install Cohere Transcribe 2. Safe to run again to repair. */
  install(): Promise<KaiLocalAsrStatus> {
    if (this.installing && this.installPromise !== null) return this.installPromise
    this.installing = true
    this.error = ''
    const python = process.env.KAI_PYTHON?.trim() || (process.platform === 'win32' ? 'python' : 'python3')
    const run = (async (): Promise<KaiLocalAsrStatus> => {
      try {
        mkdirSync(this.workDir, { recursive: true })
        writeFileSync(this.logPath, '')
        rmSync(this.markerPath, { force: true })
        if (!existsSync(this.venvPython)) {
          await this.command(python, ['-m', 'venv', this.venvDir])
        }
        await this.command(this.venvPython, [
          '-m', 'pip', 'install', '--no-cache-dir', '--disable-pip-version-check', ...PACKAGES,
        ], true)
        await this.command(this.venvPython, ['-c', 'import torch, transformers; from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor'])
        writeFileSync(this.markerPath, `${JSON.stringify({
          installedAt: new Date().toISOString(),
          packages: PACKAGES,
          model: process.env.KAI_ASR_MODEL ?? 'CohereLabs/cohere-transcribe-2.0-nano',
        }, null, 2)}\n`)
        this.error = ''
      } catch (failure) {
        this.error = message(failure).slice(-2000)
        throw new Error(`Built-in Cohere install failed: ${this.error}`)
      } finally {
        this.installing = false
        this.installPromise = null
      }
      return this.status()
    })()
    this.installPromise = run
    return run
  }

  private ensureWorker(): ChildProcessWithoutNullStreams {
    if (this.disposed) throw new Error('Built-in Cohere is shutting down')
    if (!this.installed()) {
      throw new Error('Built-in Cohere is not installed. Install it from Mr. Kai Setup.')
    }
    if (this.worker !== null && !this.worker.killed && this.worker.exitCode === null) return this.worker
    mkdirSync(this.modelsDir, { recursive: true })
    writeFileSync(this.workerPath, WORKER_SCRIPT)
    const worker = spawn(this.venvPython, ['-u', this.workerPath], {
      cwd: this.pluginDir,
      env: {
        ...process.env,
        KAI_ASR_MODELS: this.modelsDir,
        HF_HOME: join(this.modelsDir, 'hf'),
        HUGGINGFACE_HUB_CACHE: join(this.modelsDir, 'hf', 'hub'),
        HF_HUB_DISABLE_TELEMETRY: '1',
        HF_HUB_DISABLE_XET: '1',
        PYTHONUNBUFFERED: '1',
        TOKENIZERS_PARALLELISM: 'false',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.worker = worker
    this.buffer = ''
    this.stderrTail = ''
    worker.stdout.on('data', chunk => {
      this.buffer += chunk.toString('utf8')
      while (true) {
        const newline = this.buffer.indexOf('\n')
        if (newline === -1) break
        const line = this.buffer.slice(0, newline).trim()
        this.buffer = this.buffer.slice(newline + 1)
        if (line === '') continue
        this.handleLine(line)
      }
    })
    worker.stderr.on('data', chunk => {
      this.stderrTail = `${this.stderrTail}${chunk.toString('utf8')}`.slice(-8000)
    })
    worker.once('error', error => {
      this.failPending(`Built-in Cohere failed to start: ${message(error)}`)
    })
    worker.once('exit', code => {
      if (this.worker === worker) this.worker = null
      const detail = this.stderrTail.slice(-1500)
      this.failPending(`Built-in Cohere stopped (${String(code)})${detail === '' ? '' : `: ${detail}`}`)
    })
    return worker
  }

  private handleLine(line: string): void {
    let payload: Record<string, unknown>
    try {
      payload = JSON.parse(line) as Record<string, unknown>
    } catch {
      return
    }
    const id = typeof payload.id === 'number' ? payload.id : null
    if (id === null) return
    const request = this.pending.get(id)
    if (request === undefined) return
    this.pending.delete(id)
    clearTimeout(request.timer)
    if (payload.ok === true && typeof payload.text === 'string') {
      request.resolve(payload.text)
      return
    }
    const error = typeof payload.error === 'string' ? payload.error : 'Built-in Cohere returned an error'
    request.reject(new Error(error))
  }

  private failPending(error: string): void {
    for (const [id, request] of this.pending) {
      clearTimeout(request.timer)
      request.reject(new Error(error))
      this.pending.delete(id)
    }
  }

  /** Transcribe one 16 kHz WAV clip with the built-in Cohere model. */
  transcribe(audioBase64: string, language: string): Promise<string> {
    const worker = this.ensureWorker()
    const id = this.nextId
    this.nextId += 1
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('Built-in Cohere timed out'))
      }, 20 * 60 * 1000)
      this.pending.set(id, { resolve, reject, timer })
      worker.stdin.write(`${JSON.stringify({ id, cmd: 'transcribe', audioBase64, language })}\n`, error => {
        if (error === undefined || error === null) return
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error)
      })
    })
  }

  /** Stop the worker before the plugin unloads. */
  dispose(): void {
    this.disposed = true
    this.failPending('Built-in Cohere was shut down')
    if (this.worker !== null) {
      this.worker.kill()
      this.worker = null
    }
  }
}

/**
 * Built-in Kokoro and VieNeu TTS.
 *
 * Packages live in a plugin-owned Python venv and run in one managed child
 * process. The Host talks to it over stdin/stdout JSON lines, so no external
 * server or port is required. Model weights download on first use.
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

import time

try:
    import huggingface_hub
    _hf_download = huggingface_hub.hf_hub_download

    def _hf_download_retry(*args, **kwargs):
        last = None
        for attempt in range(12):
            try:
                return _hf_download(*args, **kwargs)
            except Exception as error:
                last = error
                sys.stderr.write('[tts] download attempt ' + str(attempt + 1) + ' failed: ' + str(error) + '\n')
                sys.stderr.flush()
                time.sleep(min(2 + attempt * 2, 20))
        raise last

    huggingface_hub.hf_hub_download = _hf_download_retry
except Exception:
    pass

import numpy as np

MODELS = os.environ.get('KAI_TTS_MODELS', '')
kokoro = None
vieneu = None


def wav_bytes(audio, sample_rate):
    data = np.asarray(audio, dtype=np.float32)
    if data.ndim > 1:
        data = data.mean(axis=1)
    if data.size == 0:
        return b''
    peak = float(np.max(np.abs(data)))
    if peak > 1.0:
        data = data / peak
    pcm = np.clip(data * 32767.0, -32768, 32767).astype('<i2')
    buffer = io.BytesIO()
    with wave.open(buffer, 'wb') as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(int(sample_rate))
        out.writeframes(pcm.tobytes())
    return buffer.getvalue()


def download(path, url):
    if os.path.isfile(path) and os.path.getsize(path) > 0:
        return
    import urllib.request
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temporary = path + '.part'
    urllib.request.urlretrieve(url, temporary)
    os.replace(temporary, path)


def mark(name):
    try:
        with open(os.path.join(MODELS, name + '.ready'), 'w', encoding='utf-8') as handle:
            handle.write('1')
    except OSError:
        pass


def load_kokoro():
    global kokoro
    if kokoro is None:
        from kokoro_onnx import Kokoro
        model = os.path.join(MODELS, 'kokoro', 'kokoro-v1.0.int8.onnx')
        voices = os.path.join(MODELS, 'kokoro', 'voices-v1.0.bin')
        download(model, 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/kokoro-v1.0.int8.onnx')
        download(voices, 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/voices-v1.0.bin')
        kokoro = Kokoro(model, voices)
    mark('kokoro')
    return kokoro


def load_vieneu():
    global vieneu
    if vieneu is None:
        from vieneu import Vieneu
        vieneu = Vieneu(mode='v3turbo')
    mark('vieneu')
    return vieneu


def handle(request):
    command = request.get('cmd')
    if command == 'ping':
        return {'ok': True, 'pong': True}
    engine = request.get('engine')
    if command == 'prepare':
        if engine == 'kokoro':
            load_kokoro()
        elif engine == 'vieneu':
            load_vieneu()
        else:
            raise ValueError('Unknown engine: ' + str(engine))
        return {'ok': True, 'engine': engine, 'audioBase64': '', 'mimeType': 'audio/wav'}
    text = str(request.get('text') or '')
    if not text.strip():
        return {'ok': True, 'engine': engine, 'audioBase64': '', 'mimeType': 'audio/wav'}
    if engine == 'kokoro':
        tts = load_kokoro()
        voice = str(request.get('voice') or 'af_heart')
        if voice in ('', 'default'):
            voice = 'af_heart'
        language = str(request.get('language') or 'en')
        if language == 'en':
            language = 'en-us'
        audio, rate = tts.create(text, voice=voice, lang=language)
        return {
            'ok': True,
            'engine': 'kokoro',
            'audioBase64': base64.b64encode(wav_bytes(audio, rate)).decode('ascii'),
            'mimeType': 'audio/wav',
        }
    if engine == 'vieneu':
        tts = load_vieneu()
        voice = str(request.get('voice') or 'default')
        options = {}
        if voice not in ('', 'default', 'auto'):
            options['voice'] = voice
        audio = tts.infer(text, **options)
        return {
            'ok': True,
            'engine': 'vieneu',
            'audioBase64': base64.b64encode(wav_bytes(audio, tts.sample_rate)).decode('ascii'),
            'mimeType': 'audio/wav',
        }
    raise ValueError('Unknown engine: ' + str(engine))


for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        request = json.loads(line)
        identifier = request.get('id')
        try:
            result = handle(request)
        except Exception as error:
            result = {'ok': False, 'error': str(error), 'trace': traceback.format_exc()[-2000:]}
        result['id'] = identifier
        protocol.write(json.dumps(result, ensure_ascii=False) + '\n')
        protocol.flush()
    except Exception:
        protocol.write(json.dumps({'ok': False, 'error': 'Invalid worker request'}) + '\n')
        protocol.flush()
`

const PACKAGES = ['kokoro-onnx==0.6.1', 'vieneu==3.8.7', 'tokenizers==0.23.3'] as const

export interface KaiLocalTtsStatus {
  installed: boolean
  installing: boolean
  error: string
  log: string
  kokoroReady: boolean
  vieneuReady: boolean
}

interface Pending {
  resolve: (value: Record<string, unknown>) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class KaiLocalTts {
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
  private installPromise: Promise<KaiLocalTtsStatus> | null = null
  private installing = false
  private error = ''
  private disposed = false

  constructor(pluginDir: string) {
    this.pluginDir = pluginDir
    this.workDir = join(pluginDir, '.tts')
    this.venvDir = join(pluginDir, '.tts-venv')
    this.modelsDir = join(this.workDir, 'models')
    this.venvPython = process.platform === 'win32'
      ? join(this.venvDir, 'Scripts', 'python.exe')
      : join(this.venvDir, 'bin', 'python')
    this.markerPath = join(this.workDir, MARKER)
    this.logPath = join(this.workDir, INSTALL_LOG)
    this.workerPath = join(this.workDir, WORKER)
  }

  status(): KaiLocalTtsStatus {
    return {
      installed: this.installed(),
      installing: this.installing,
      error: this.error,
      log: this.tail(this.logPath, 4000),
      kokoroReady: this.kokoroReady(),
      vieneuReady: this.vieneuReady(),
    }
  }

  installed(): boolean {
    return existsSync(this.markerPath) && existsSync(this.venvPython)
  }

  kokoroReady(): boolean {
    return this.installed()
      && existsSync(join(this.modelsDir, 'kokoro', 'kokoro-v1.0.int8.onnx'))
      && existsSync(join(this.modelsDir, 'kokoro', 'voices-v1.0.bin'))
  }

  vieneuReady(): boolean {
    if (!this.installed()) return false
    if (existsSync(join(this.modelsDir, 'vieneu.ready'))) return true
    return existsSync(join(this.modelsDir, 'hf', 'hub', 'models--pnnbao-ump--VieNeu-TTS-v3-Turbo'))
      && existsSync(join(this.modelsDir, 'hf', 'hub', 'models--OpenMOSS-Team--MOSS-Audio-Tokenizer-Nano-ONNX'))
  }

  private tail(path: string, size: number): string {
    try {
      const text = readFileSync(path, 'utf8')
      return text.slice(-size)
    } catch {
      return ''
    }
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

  /** Create the venv and install both engines. Safe to run again to repair. */
  install(): Promise<KaiLocalTtsStatus> {
    if (this.installing && this.installPromise !== null) return this.installPromise
    this.installing = true
    this.error = ''
    const python = process.env.KAI_PYTHON?.trim() || (process.platform === 'win32' ? 'python' : 'python3')
    const run = (async (): Promise<KaiLocalTtsStatus> => {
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
        await this.command(this.venvPython, ['-c', 'import kokoro_onnx, vieneu'])
        writeFileSync(this.markerPath, `${JSON.stringify({
          installedAt: new Date().toISOString(),
          packages: PACKAGES,
        }, null, 2)}\n`)
        this.error = ''
      } catch (failure) {
        this.error = message(failure).slice(-2000)
        throw new Error(`Built-in TTS install failed: ${this.error}`)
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
    if (this.disposed) throw new Error('Built-in TTS is shutting down')
    if (!this.installed()) {
      throw new Error('Built-in TTS is not installed. Install it from Mr. Kai Setup.')
    }
    if (this.worker !== null && !this.worker.killed && this.worker.exitCode === null) return this.worker
    mkdirSync(this.modelsDir, { recursive: true })
    writeFileSync(this.workerPath, WORKER_SCRIPT)
    const worker = spawn(this.venvPython, ['-u', this.workerPath], {
      cwd: this.pluginDir,
      env: {
        ...process.env,
        KAI_TTS_MODELS: this.modelsDir,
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
      this.failPending(`Built-in TTS failed to start: ${message(error)}`)
    })
    worker.once('exit', code => {
      if (this.worker === worker) this.worker = null
      const detail = this.stderrTail.slice(-1500)
      this.failPending(`Built-in TTS stopped (${String(code)})${detail === '' ? '' : `: ${detail}`}`)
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
    if (payload.ok === true) {
      request.resolve(payload)
      return
    }
    const error = typeof payload.error === 'string' ? payload.error : 'Built-in TTS returned an error'
    request.reject(new Error(error))
  }

  private failPending(error: string): void {
    for (const [id, request] of this.pending) {
      clearTimeout(request.timer)
      request.reject(new Error(error))
      this.pending.delete(id)
    }
  }

  private request(command: Record<string, unknown>, timeoutMs: number): Promise<Record<string, unknown>> {
    const worker = this.ensureWorker()
    const id = this.nextId
    this.nextId += 1
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('Built-in TTS timed out'))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      worker.stdin.write(`${JSON.stringify({ id, ...command })}\n`, error => {
        if (error === undefined || error === null) return
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error)
      })
    })
  }

  /** Synthesize one sentence with the built-in engine. */
  async speak(engine: 'kokoro' | 'vieneu', text: string, voice: string, language: string): Promise<{ audioBase64: string; mimeType: string; engine: 'kokoro' | 'vieneu' }> {
    const payload = await this.request({ cmd: 'speak', engine, text, voice, language }, 20 * 60 * 1000)
    if (typeof payload.audioBase64 !== 'string') throw new Error('Built-in TTS returned no audio')
    return {
      audioBase64: payload.audioBase64,
      mimeType: typeof payload.mimeType === 'string' ? payload.mimeType : 'audio/wav',
      engine: payload.engine === 'vieneu' ? 'vieneu' : 'kokoro',
    }
  }

  /** Download and load one engine, or reuse it when already loaded. */
  async prepare(engine: 'kokoro' | 'vieneu'): Promise<void> {
    await this.request({ cmd: 'prepare', engine }, 20 * 60 * 1000)
  }

  /** Delete one cached model and restart the worker on the next use. */
  remove(engine: 'kokoro' | 'vieneu'): void {
    this.stopWorker('Built-in TTS worker restarted for model removal')
    if (engine === 'kokoro') {
      rmSync(join(this.modelsDir, 'kokoro'), { recursive: true, force: true })
      rmSync(join(this.modelsDir, 'kokoro.ready'), { force: true })
    } else {
      rmSync(join(this.modelsDir, 'hf', 'hub', 'models--pnnbao-ump--VieNeu-TTS-v3-Turbo'), { recursive: true, force: true })
      rmSync(join(this.modelsDir, 'hf', 'hub', 'models--OpenMOSS-Team--MOSS-Audio-Tokenizer-Nano-ONNX'), { recursive: true, force: true })
      rmSync(join(this.modelsDir, 'vieneu.ready'), { force: true })
    }
  }

  private stopWorker(reason: string): void {
    this.failPending(reason)
    if (this.worker !== null) {
      this.worker.kill()
      this.worker = null
    }
  }

  /** Stop the worker before the plugin unloads. */
  dispose(): void {
    this.disposed = true
    this.stopWorker('Built-in TTS was shut down')
  }
}

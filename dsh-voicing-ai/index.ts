/**
 * Voicing AI Host half: one microphone turn against a local Ollama model.
 *
 * The browser records a WAV clip and posts it here. This module transcribes it
 * with the model's OpenAI-compatible transcription route, asks the chat route
 * for a reply, and streams the reply text back as server-sent events. Nothing
 * leaves the machine and no key is involved.
 *
 * @module @local/dsh-voicing-ai
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-voicing-ai'

/** The bundle serves one HTTP surface; the command registry is optional. */
export const inject = ['webServer']

const here = dirname(fileURLToPath(import.meta.url))
const configPath = join(here, 'config.json')
const MAX_AUDIO_BYTES = 12_000_000
const DEFAULT_OLLAMA = 'http://127.0.0.1:11434'
const DEFAULT_MODEL = 'lfm3-audio'
const SYSTEM_PROMPT = 'You are a concise voice assistant. Answer in one or two short spoken sentences. No lists, no markdown.'

interface VoicingConfig {
  ollamaUrl: string
  model: string
  language: string
  systemPrompt: string
  keepAlive: string
  voice: string
  speechModel: string
  speechVoice: string
}

function readConfig(): VoicingConfig {
  let raw: any = {}
  try {
    raw = JSON.parse(readFileSync(configPath, 'utf8'))
  } catch {
    raw = {}
  }
  const text = (value: unknown, fallback: string): string =>
    typeof value === 'string' && value !== '' ? value : fallback
  return {
    ollamaUrl: text(raw.ollamaUrl, DEFAULT_OLLAMA).replace(/\/+$/, ''),
    model: text(raw.model, DEFAULT_MODEL),
    language: text(raw.language, 'en'),
    systemPrompt: text(raw.systemPrompt, SYSTEM_PROMPT),
    keepAlive: text(raw.keepAlive, '10m'),
    voice: text(raw.voice, 'female-american-english'),
    // Ears and mouth are separate jobs: the audio model hears well but speaks
    // through a 4-bit codec, while a purpose-built TTS model speaks cleanly.
    speechModel: text(raw.speechModel, 'phonon'),
    speechVoice: text(raw.speechVoice, 'default'),
  }
}

function readJson(req: any): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
      if (body.length > MAX_AUDIO_BYTES * 1.4) req.destroy()
    })
    req.on('end', () => {
      try {
        resolve(body === '' ? {} : JSON.parse(body))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res: any, status: number, body: any) {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(data),
  })
  res.end(data)
}

/**
 * Ollama streams a WAV whose header carries a placeholder length, so the browser
 * cannot decode it as a file. Return the PCM payload and its rate instead.
 */
function pcmPayload(wav: Buffer): { pcm: Buffer; rate: number } | undefined {
  if (wav.length < 44 || wav.subarray(0, 4).toString('ascii') !== 'RIFF') return undefined
  const rate = wav.readUInt32LE(24)
  const marker = wav.indexOf('data', 12, 'ascii')
  if (marker === -1) return undefined
  return { pcm: wav.subarray(marker + 8), rate }
}

/** Ask one model for one sentence and return the PCM it produced. */
async function say(config: VoicingConfig, model: string, voice: string, text: string, signal: AbortSignal): Promise<{ pcm: Buffer; rate: number }> {
  const response = await fetch(`${config.ollamaUrl}/v1/audio/speech`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, input: text, voice }),
    signal,
  })
  if (!response.ok) throw new Error(`speech failed: HTTP ${response.status} ${await response.text()}`)
  const wav = Buffer.from(await response.arrayBuffer())
  const payload = pcmPayload(wav)
  if (payload === undefined) throw new Error('speech returned no PCM payload')
  return payload
}

/**
 * One spoken sentence, as raw 16-bit mono PCM. The speech model is tried first;
 * when it is not installed the audio model answers in its own voice, which is
 * rougher but keeps the window talking.
 */
async function synthesize(config: VoicingConfig, text: string, signal: AbortSignal): Promise<{ pcm: Buffer; rate: number }> {
  if (config.speechModel !== '' && config.speechModel !== config.model) {
    try {
      return await say(config, config.speechModel, config.speechVoice, text, signal)
    } catch (error) {
      console.warn(`[voicing] ${config.speechModel} unavailable, falling back to ${config.model}`, error)
    }
  }
  return say(config, config.model, config.voice, text, signal)
}

/** Build the multipart body Ollama's transcription route expects, without a form library. */
function transcriptionForm(model: string, language: string, audio: Buffer): { body: Buffer; contentType: string } {
  const boundary = `----dshvoicing${Date.now().toString(16)}`
  const parts: Buffer[] = []
  const field = (key: string, value: string) => {
    parts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
      'utf8',
    ))
  }
  field('model', model)
  field('language', language)
  field('response_format', 'json')
  parts.push(Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="turn.wav"\r\nContent-Type: audio/wav\r\n\r\n`,
    'utf8',
  ))
  parts.push(audio)
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'))
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` }
}

async function transcribe(config: VoicingConfig, audio: Buffer, signal: AbortSignal): Promise<string> {
  const form = transcriptionForm(config.model, config.language, audio)
  const response = await fetch(`${config.ollamaUrl}/v1/audio/transcriptions`, {
    method: 'POST',
    headers: { 'content-type': form.contentType, 'content-length': String(form.body.length) },
    body: form.body,
    signal,
  })
  if (!response.ok) {
    const detail = await response.text()
    // Ollama answers a clip it hears no speech in with a model-capability error,
    // so the caller's "say something first" message is the useful one.
    if (response.status === 400 && /does not support/i.test(detail)) return ''
    throw new Error(`transcription failed: HTTP ${response.status} ${detail}`)
  }
  const payload: any = await response.json()
  return typeof payload?.text === 'string' ? payload.text.trim() : ''
}

/**
 * Ask the chat route and yield each text chunk. Ollama streams newline-delimited
 * JSON; a chunk that carries no content (thinking, stats) is skipped.
 */
async function* chat(config: VoicingConfig, turns: Array<{ role: string; content: string }>, signal: AbortSignal): AsyncGenerator<string> {
  const response = await fetch(`${config.ollamaUrl}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: 'system', content: config.systemPrompt }, ...turns],
      stream: true,
      think: false,
      keep_alive: config.keepAlive,
      options: { temperature: 0.4, num_predict: 400 },
    }),
    signal,
  })
  if (!response.ok || response.body === null) {
    throw new Error(`chat failed: HTTP ${response.status} ${await response.text()}`)
  }
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true })
    let newline = buffer.indexOf('\n')
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      newline = buffer.indexOf('\n')
      if (line === '') continue
      let event: any
      try {
        event = JSON.parse(line)
      } catch {
        continue
      }
      if (event?.error !== undefined) throw new Error(String(event.error))
      const piece = event?.message?.content
      if (typeof piece === 'string' && piece !== '') yield piece
      if (event?.done === true) return
    }
  }
}

export function apply(ctx: any, config: any = {}) {
  const read = () => ({ ...readConfig(), ...(config !== null && typeof config === 'object' ? config : {}) })
  const active = new Set<AbortController>()
  ctx.effect(() => () => {
    for (const controller of active) controller.abort()
    active.clear()
  }, 'dsh-voicing-ai: abort turns')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-voicing-ai/status',
    handler: async (req, res) => {
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      const settings = read()
      try {
        const response = await fetch(`${settings.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(2500) })
        const payload: any = await response.json()
        const models = Array.isArray(payload?.models) ? payload.models : []
        const names = models.map((entry: any) => String(entry?.name ?? ''))
        const ready = names.some((entry: string) => entry === settings.model || entry.startsWith(`${settings.model}:`))
        sendJson(res, 200, { reachable: true, ready, model: settings.model, models: names })
      } catch (error) {
        sendJson(res, 200, {
          reachable: false,
          ready: false,
          model: settings.model,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    },
  }), 'dsh-voicing-ai: status route')

  // A live segment: text only. The window sends one whenever a phrase ends, so
  // the transcript paints while the user keeps talking.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-voicing-ai/transcribe',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        if (typeof body.audio !== 'string' || body.audio === '') throw new Error('audio required')
        const audio = Buffer.from(body.audio, 'base64')
        if (audio.length > MAX_AUDIO_BYTES) throw new Error('audio clip too large')
        const text = await transcribe(read(), audio, AbortSignal.timeout(30_000))
        sendJson(res, 200, { text })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-voicing-ai: live transcribe route')

  // One spoken sentence: text in, raw PCM out. The window queues the buffer
  // behind whatever is already playing.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-voicing-ai/speak',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      const controller = new AbortController()
      res.on('close', () => {
        if (!res.writableEnded) controller.abort()
      })
      try {
        const body = await readJson(req)
        const text = typeof body.text === 'string' ? body.text.trim() : ''
        if (text === '') throw new Error('text required')
        const settings = read()
        const { pcm, rate } = await synthesize(settings, text.slice(0, 600), controller.signal)
        res.writeHead(200, {
          'content-type': 'application/octet-stream',
          'x-sample-rate': String(rate),
          'x-channels': '1',
          'cache-control': 'no-store',
          'content-length': String(pcm.length),
        })
        res.end(pcm)
      } catch (error) {
        if (!res.headersSent) sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-voicing-ai: speak route')

  // One turn: optional audio in, streamed reply text out as server-sent events.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-voicing-ai/turn',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      const controller = new AbortController()
      active.add(controller)
      // `close` also fires after a normal end, so only a torn-down response
      // means the caller walked away.
      res.on('close', () => {
        if (!res.writableEnded) controller.abort()
      })
      const write = (payload: any) => {
        try {
          res.write(`data: ${JSON.stringify(payload)}\n\n`)
        } catch {
          controller.abort()
        }
      }
      try {
        const body = await readJson(req)
        const settings = read()
        const history = Array.isArray(body.history)
          ? body.history
            .filter((entry: any) => entry !== null && typeof entry === 'object')
            .slice(-8)
            .map((entry: any) => ({
              role: entry.role === 'assistant' ? 'assistant' : 'user',
              content: typeof entry.content === 'string' ? entry.content : '',
            }))
            .filter((entry: any) => entry.content !== '')
          : []

        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        })

        let prompt = typeof body.text === 'string' ? body.text.trim() : ''
        if (typeof body.audio === 'string' && body.audio !== '') {
          const audio = Buffer.from(body.audio, 'base64')
          if (audio.length > MAX_AUDIO_BYTES) throw new Error('audio clip too large')
          const transcript = await transcribe(settings, audio, controller.signal)
          if (transcript === '') throw new Error('no speech found in the clip')
          write({ kind: 'transcript', text: transcript })
          prompt = prompt === '' ? transcript : `${prompt}\n\n${transcript}`
        }
        if (prompt === '') throw new Error('nothing to send: no audio and no text')
        write({ kind: 'prompt', text: prompt })

        let text = ''
        for await (const piece of chat(settings, [...history, { role: 'user', content: prompt }], controller.signal)) {
          text += piece
          write({ kind: 'delta', text: piece })
        }
        write({ kind: 'done', text })
        res.end()
      } catch (error) {
        if (!res.headersSent) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
        } else {
          write({ kind: 'error', error: error instanceof Error ? error.message : String(error) })
          res.end()
        }
      } finally {
        active.delete(controller)
      }
    },
  }), 'dsh-voicing-ai: turn route')

  /** The narrow `ctx.commands` face this plugin registers into. */
  ctx.inject(['commands'], (scope: any) => {
    scope.effect(() => scope.commands.register({
      name: 'voicing',
      description: 'Open the Voicing AI window and report its state',
      input: { hint: '<open|status>' },
      handler: async ({ rawInput }: { rawInput: string }) => {
        const sub = rawInput.trim().split(/\s+/).filter((part) => part !== '')[0] ?? 'open'
        const settings = read()
        if (sub === 'status') {
          try {
            const response = await fetch(`${settings.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(2500) })
            const payload: any = await response.json()
            const names = (Array.isArray(payload?.models) ? payload.models : []).map((entry: any) => String(entry?.name ?? ''))
            const ready = names.some((entry: string) => entry === settings.model || entry.startsWith(`${settings.model}:`))
            return { kind: 'success' as const, text: ready ? `${settings.model} ready` : `${settings.model} not pulled. Run: ollama pull ${settings.model}` }
          } catch (error) {
            return { kind: 'error' as const, text: `Ollama unreachable at ${settings.ollamaUrl}: ${error instanceof Error ? error.message : String(error)}` }
          }
        }
        if (sub !== 'open') return { kind: 'error' as const, text: 'Subcommands: open, status' }
        return { kind: 'success' as const, text: 'Voicing AI opens in the bottom-right window. Press the microphone to talk.' }
      },
    }), 'dsh-voicing-ai: /voicing command')
  })

  return {
    readConfig: read,
  }
}

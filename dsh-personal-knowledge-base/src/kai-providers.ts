/**
 * Network adapters for Mr. Kai.
 *
 * Every provider is an HTTP endpoint so the desktop runtime can swap local
 * ONNX workers, edge servers, or hosted APIs without changing the vault tools.
 * The request shapes are documented in README.md.
 */

export interface KaiConfig {
  geminiKey: string
  geminiModel: string
  geminiBaseUrl: string
  sttUrl: string
  sttKey: string
  sttModel: string
  kokoroUrl: string
  kokoroVoice: string
  vieneuUrl: string
  vieneuVoice: string
  notebookUrl: string
  notebookKey: string
  notebookId: string
  language: string
  helperLanguage: string
}

export interface GeminiFunctionCall {
  name: string
  args: Record<string, unknown>
}

export interface GeminiPart {
  text?: string
  functionCall?: GeminiFunctionCall
  functionResponse?: { name: string; response: Record<string, unknown> }
  [key: string]: unknown
}

export interface GeminiContent {
  role: 'user' | 'model'
  parts: GeminiPart[]
}

export interface GeminiResult {
  text: string
  calls: GeminiFunctionCall[]
  parts: GeminiPart[]
}

const TOOL_DECLARATIONS = [
  {
    name: 'search_notes',
    description: 'Search the Markdown vault by words. Returns paths, titles, and excerpts.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words to find.' },
        folder: { type: 'string', description: 'Optional vault-relative folder to search.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Optional tags that must match.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_note',
    description: 'Read one Markdown note from the vault, including frontmatter.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Vault-relative .md path.' } },
      required: ['path'],
    },
  },
  {
    name: 'create_note',
    description: 'Create a new Markdown note. Never overwrite an existing path.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Vault-relative .md path.' },
        content: { type: 'string', description: 'Markdown body.' },
        frontmatter: { type: 'string', description: 'Optional JSON object string for YAML frontmatter.' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'modify_note',
    description: 'Edit an existing Markdown note safely. append adds content, replace_section replaces one heading section, patch replaces the body. Every edit is backed up.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Vault-relative .md path.' },
        operation: { type: 'string', enum: ['append', 'replace_section', 'patch'] },
        targetHeading: { type: 'string', description: 'Heading title for replace_section.' },
        content: { type: 'string', description: 'Markdown to add or use as the replacement.' },
      },
      required: ['path', 'operation', 'content'],
    },
  },
  {
    name: 'create_folder',
    description: 'Create a folder inside the vault, including missing parent folders.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Vault-relative folder path.' } },
      required: ['path'],
    },
  },
  {
    name: 'rename_path',
    description: 'Rename or move a note or folder inside the vault. Set updateBacklinks for notes so wikilinks and Markdown links keep working.',
    parameters: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Current vault-relative path.' },
        to: { type: 'string', description: 'New vault-relative path.' },
        updateBacklinks: { type: 'boolean', description: 'Update links that point to the old note path.' },
      },
      required: ['from', 'to'],
    },
  },
  {
    name: 'delete_path',
    description: 'Move a note or folder to .dsh-kb-trash. Use only when the user explicitly asks to delete it; the item stays restorable.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Vault-relative path to remove.' } },
      required: ['path'],
    },
  },
  {
    name: 'create_practice_form',
    description: 'Create a Practice Form from a vault note and register its target items in the deployment ledger.',
    parameters: {
      type: 'object',
      properties: { sourceNotePath: { type: 'string', description: 'Vault-relative source note path.' } },
      required: ['sourceNotePath'],
    },
  },
  {
    name: 'log_attempt',
    description: 'Record a language-item attempt. mode is review, drill, conversation, spaced, or advance.',
    parameters: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Item id from the deployment ledger.' },
        mode: { type: 'string', enum: ['review', 'drill', 'conversation', 'spaced', 'advance'] },
        success: { type: 'boolean' },
        correctionNote: { type: 'string', description: 'Optional short correction or observation.' },
      },
      required: ['itemId', 'mode', 'success'],
    },
  },
]

export const KAI_TOOL_DECLARATIONS = TOOL_DECLARATIONS

function timeout(ms: number): AbortSignal {
  return AbortSignal.timeout(ms)
}

function authHeader(key: string): Record<string, string> {
  return key === '' ? {} : { authorization: `Bearer ${key}` }
}

async function failure(response: Response, provider: string): Promise<Error> {
  let body = ''
  try {
    body = await response.text()
  } catch {
    // The status and provider name are still useful.
  }
  return new Error(`${provider} request failed (${response.status})${body === '' ? '' : `: ${body.slice(0, 400)}`}`)
}

/** Split the parts returned by Gemini from its wrapper. Exported for tests. */
export function parseGeminiParts(payload: unknown): { parts: GeminiPart[]; text: string; calls: GeminiFunctionCall[] } {
  const root = typeof payload === 'object' && payload !== null ? payload as Record<string, unknown> : {}
  const candidates = Array.isArray(root.candidates) ? root.candidates : []
  const first = candidates[0] as Record<string, unknown> | undefined
  const content = first?.content as Record<string, unknown> | undefined
  const parts = Array.isArray(content?.parts) ? content.parts as GeminiPart[] : []
  const text = parts.map(part => typeof part.text === 'string' ? part.text : '').join('')
  const calls: GeminiFunctionCall[] = []
  for (const part of parts) {
    const call = part.functionCall
    if (call === undefined || typeof call.name !== 'string') continue
    const args = typeof call.args === 'object' && call.args !== null ? call.args as Record<string, unknown> : {}
    calls.push({ name: call.name, args })
  }
  return { parts, text, calls }
}

export async function geminiGenerate(
  config: KaiConfig,
  messages: GeminiContent[],
  system: string,
): Promise<GeminiResult> {
  if (config.geminiKey === '') throw new Error('Gemini API key is not configured')
  if (config.geminiModel === '') throw new Error('Gemini model is not configured')
  const base = config.geminiBaseUrl.replace(/\/+$/, '')
  const url = `${base}/models/${encodeURIComponent(config.geminiModel)}:generateContent`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': config.geminiKey },
    body: JSON.stringify({
      contents: messages,
      systemInstruction: { parts: [{ text: system }] },
      tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 2048 },
    }),
    signal: timeout(120_000),
  })
  if (!response.ok) throw await failure(response, 'Gemini')
  const payload: unknown = await response.json()
  const parsed = parseGeminiParts(payload)
  if (parsed.parts.length === 0) throw new Error('Gemini returned no content')
  return parsed
}

/** Send an audio recording to a Cohere Transcribe compatible endpoint. */
export async function transcribeAudio(
  config: KaiConfig,
  audioBase64: string,
  mime: string,
  language: string,
): Promise<string> {
  if (config.sttUrl === '') throw new Error('Transcription is unavailable.')
  const form = new FormData()
  const audio = new Blob([Buffer.from(audioBase64, 'base64')], { type: mime === '' ? 'audio/webm' : mime })
  const explicitLanguage = language !== '' && language !== 'auto'
  // The local Cohere Transcribe UI posts `audio` to /transcribe and uses nano/full model keys.
  const local = (() => {
    try {
      return new URL(config.sttUrl).pathname.replace(/\/+$/, '').endsWith('/transcribe')
    } catch {
      return false
    }
  })()
  if (local) {
    form.append('audio', audio, 'speech.webm')
    form.append('mode', 'verbatim')
    if (explicitLanguage) form.append('language', language)
    if (config.sttModel === 'nano' || config.sttModel === 'full') form.append('model', config.sttModel)
  } else {
    form.append('file', audio, 'speech.webm')
    form.append('model', config.sttModel)
    if (explicitLanguage) form.append('language', language)
  }
  const response = await fetch(config.sttUrl, {
    method: 'POST',
    headers: { ...authHeader(config.sttKey) },
    body: form,
    signal: timeout(90_000),
  })
  if (!response.ok) throw await failure(response, 'Cohere Transcribe')
  const payload = await response.json() as {
    text?: unknown
    transcript?: unknown
    results?: Array<{ alternatives?: Array<{ transcript?: unknown }> }>
  }
  const value = payload.text ?? payload.transcript ?? payload.results?.[0]?.alternatives?.[0]?.transcript
  if (typeof value !== 'string') throw new Error('Cohere Transcribe returned no text')
  return value.trim()
}

function audioFromJson(payload: Record<string, unknown>): { audioBase64: string; mimeType: string } | null {
  const candidates = ['audioContent', 'audio_base64', 'audioBase64', 'audio', 'data', 'output']
  for (const key of candidates) {
    const value = payload[key]
    if (typeof value !== 'string' || value === '') continue
    const match = /^data:([^;,]+)?;base64,(.+)$/s.exec(value)
    if (match !== null) return { audioBase64: match[2] ?? '', mimeType: match[1] ?? 'audio/mpeg' }
    return {
      audioBase64: value,
      mimeType: typeof payload.mimeType === 'string' ? payload.mimeType : typeof payload.mime_type === 'string' ? payload.mime_type : 'audio/mpeg',
    }
  }
  return null
}

function targetFor(text: string, engine: 'kokoro' | 'vieneu'): string {
  if (engine === 'kokoro') return 'Kokoro'
  return 'VieNeu'
}

/** Synthesize one sentence. Kokoro accepts the OpenAI speech shape; VieNeu accepts plain text. */
export async function synthesize(
  config: KaiConfig,
  text: string,
  engine: 'kokoro' | 'vieneu',
): Promise<{ audioBase64: string; mimeType: string; engine: 'kokoro' | 'vieneu' }> {
  const url = engine === 'kokoro' ? config.kokoroUrl : config.vieneuUrl
  if (url === '') throw new Error(`${targetFor(text, engine)} endpoint is not configured`)
  const body = engine === 'kokoro'
    ? { model: 'kokoro', input: text, voice: config.kokoroVoice, response_format: 'mp3' }
    : { model: 'vieneu', text, voice: config.vieneuVoice, language: 'vi' }
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'audio/*, application/json' },
    body: JSON.stringify(body),
    signal: timeout(90_000),
  })
  if (!response.ok) throw await failure(response, targetFor(text, engine))
  const type = response.headers.get('content-type') ?? ''
  if (type.toLowerCase().startsWith('audio/')) {
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length === 0) throw new Error(`${targetFor(text, engine)} returned empty audio`)
    return { audioBase64: buffer.toString('base64'), mimeType: type, engine }
  }
  const payload: unknown = await response.json()
  if (typeof payload !== 'object' || payload === null) throw new Error(`${targetFor(text, engine)} returned unreadable audio`)
  const audio = audioFromJson(payload as Record<string, unknown>)
  if (audio === null) throw new Error(`${targetFor(text, engine)} returned no audio`)
  return { ...audio, engine }
}

export type NotebookSource =
  | { kind: 'text'; title: string; content: string }
  | { kind: 'url'; title: string; url: string }
  | { kind: 'file'; title: string; fileName: string; mimeType: string; dataBase64: string }

function notebookBase(config: KaiConfig): string {
  if (config.notebookUrl === '') throw new Error('Gemini Notebook endpoint is not configured')
  if (config.notebookId === '') throw new Error('Notebook id is not configured')
  return `${config.notebookUrl.replace(/\/+$/, '')}/notebooks/${encodeURIComponent(config.notebookId)}`
}

function notebookHeaders(config: KaiConfig): Record<string, string> {
  const key = config.notebookKey === '' ? config.geminiKey : config.notebookKey
  return { 'content-type': 'application/json', ...authHeader(key) }
}

export function parseNotebookSourceId(payload: unknown): string {
  const root = typeof payload === 'object' && payload !== null ? payload as Record<string, unknown> : {}
  const value = root.sourceId ?? root.source_id ?? root.id ?? root.name
  if (typeof value === 'string' && value !== '') return value
  const source = root.source
  if (typeof source === 'object' && source !== null) {
    const nested = source as Record<string, unknown>
    const id = nested.sourceId ?? nested.source_id ?? nested.id ?? nested.name
    if (typeof id === 'string' && id !== '') return id
  }
  return ''
}

/** Add a text, URL, or file source to the configured notebook. */
export async function notebookAddSource(config: KaiConfig, source: NotebookSource): Promise<{ sourceId: string; raw: unknown }> {
  const response = await fetch(`${notebookBase(config)}/sources`, {
    method: 'POST',
    headers: notebookHeaders(config),
    body: JSON.stringify(source.kind === 'text'
      ? { title: source.title, content: source.content, mimeType: 'text/markdown', sourceType: 'text' }
      : source.kind === 'url'
        ? { title: source.title, url: source.url, sourceType: 'url' }
        : {
            title: source.title,
            fileName: source.fileName,
            mimeType: source.mimeType,
            dataBase64: source.dataBase64,
            sourceType: 'file',
          }),
    signal: timeout(120_000),
  })
  if (!response.ok) throw await failure(response, 'Gemini Notebook')
  const payload: unknown = await response.json()
  return { sourceId: parseNotebookSourceId(payload), raw: payload }
}

/** Ask the notebook for a grounded, cited Markdown output. */
export async function notebookGenerate(config: KaiConfig, prompt: string, sourceIds: string[] = []): Promise<string> {
  const response = await fetch(`${notebookBase(config)}/generate`, {
    method: 'POST',
    headers: notebookHeaders(config),
    body: JSON.stringify({ prompt, sourceIds }),
    signal: timeout(180_000),
  })
  if (!response.ok) throw await failure(response, 'Gemini Notebook')
  const payload = await response.json() as {
    markdown?: unknown
    text?: unknown
    output?: unknown
    answer?: unknown
  }
  const value = payload.markdown ?? payload.text ?? payload.output ?? payload.answer
  if (typeof value !== 'string' || value.trim() === '') throw new Error('Gemini Notebook returned no Markdown')
  return value.trim()
}

/**
 * dsh-outline chat: a small chat box over the selected DSH model. It exposes
 * the Outline MCP document tools plus web_search and web_fetch when available,
 * so a reply stays quick without running a full agent harness.
 */

import { randomUUID } from 'node:crypto'

export interface ChatToolAction {
  name: string
  ok: boolean
}

export interface DisplayMessage {
  role: 'user' | 'assistant'
  text: string
  tools?: ChatToolAction[]
}

export interface StoredChat {
  history: ChatMessage[]
  visible: DisplayMessage[]
}

type TextPart = { type: 'text'; text: string }
type ReasoningPart = { type: 'reasoning'; text: string }
type ToolCallPart = { type: 'tool-call'; id: string; name: string; arguments: string }
export type ChatContentPart = TextPart | ReasoningPart | ToolCallPart

export type ChatMessage =
  | { role: 'user'; content: TextPart[] }
  | {
      role: 'assistant'
      id: string
      content: ChatContentPart[]
      source: { kind: 'model'; provider: string; model: string }
    }
  | {
      role: 'tool'
      id: string
      toolCallId: string
      content: TextPart[]
      isError?: boolean
      source: { kind: 'tool'; callId: string }
    }

export interface ToolSchema {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface StreamChunk {
  type?: string
  index?: number
  text?: string
  id?: string
  name?: string
  argumentsDelta?: string
  block?: Record<string, unknown>
  reason?: Record<string, unknown>
}

export interface LlmRequest {
  provider: string
  model: string
  reasoningEffort?: string
  messages: ChatMessage[]
  system?: string
  tools?: ToolSchema[]
  signal?: AbortSignal
}

export interface LlmService {
  stream(options: LlmRequest): AsyncIterable<StreamChunk>
}

export interface WebService {
  search?(request: { query: string; maxResults?: number }, signal?: AbortSignal): Promise<unknown>
  fetch?(request: { url: string }, signal?: AbortSignal): Promise<unknown>
}

export interface ChatOptions {
  baseUrl?: string
  apiKey?: string
  provider: string
  model: string
  reasoningEffort?: string
  llm: LlmService
  web?: WebService
  systemPrompt?: string
}

interface McpTool {
  name: string
  title?: string
  description?: string
  inputSchema?: Record<string, unknown>
}

interface StreamPart {
  kind: 'text' | 'reasoning' | 'tool-call'
  text: string
  id?: string
  name?: string
  args?: string
}

const MAX_ROUNDS = 6
const MAX_TOOL_RESULT_CHARS = 12_000

const DEFAULT_SYSTEM_PROMPT = [
  'You are the Outline assistant inside DSH.',
  'Use the Outline tools to find, read, create, update, and organize collections and documents. When the user asks to find or update a document, call the matching tool and confirm from its result.',
  'Never claim a document change without a successful tool call.',
  'Use web_search or web_fetch only for external information.',
  'You have full access to the Outline MCP tools, including deletion and attachment tools. Use destructive tools only when the user clearly asks.',
  'Reply in the user\'s language and keep replies concise.',
].join(' ')

const WEB_SEARCH_TOOL: ToolSchema = {
  name: 'web_search',
  description: 'Search the web for current information and return citeable sources.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search query.' },
      maxResults: { type: 'integer', minimum: 1, maximum: 10 },
    },
    required: ['query'],
    additionalProperties: false,
  },
}

const WEB_FETCH_TOOL: ToolSchema = {
  name: 'web_fetch',
  description: 'Fetch one web page and return its decoded text.',
  parameters: {
    type: 'object',
    properties: {
      url: { type: 'string', description: 'HTTP or HTTPS URL.' },
    },
    required: ['url'],
    additionalProperties: false,
  },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function cleanSchema(value: unknown): Record<string, unknown> {
  const clean = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(clean)
    if (!isRecord(input)) return input
    const output: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(input)) {
      if (key === '$schema') continue
      output[key] = clean(entry)
    }
    return output
  }
  const result = clean(value)
  if (!isRecord(result)) return { type: 'object', properties: {} }
  if (result.type === undefined) result.type = 'object'
  return result
}

/** Outline's MCP server is stateless streamable HTTP; accept both JSON and SSE replies. */
class OutlineMcp {
  private readonly endpoint: string
  private readonly apiKey: string
  private nextId = 1

  constructor(baseUrl: string, apiKey: string) {
    this.endpoint = `${baseUrl.replace(/\/+$/, '')}/mcp`
    this.apiKey = apiKey
  }

  private async rpc(method: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    const id = this.nextId++
    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal,
    })
    if (!response.ok) throw new Error(`Outline MCP request failed with HTTP ${response.status}`)
    const text = await response.text()
    const contentType = response.headers.get('content-type') ?? ''
    let payload: unknown
    if (contentType.includes('text/event-stream') || text.startsWith('event:') || text.startsWith('data:')) {
      const data: string[] = []
      for (const line of text.split(/\r?\n/)) {
        if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
      }
      for (let index = data.length - 1; index >= 0 && payload === undefined; index--) {
        try {
          const candidate: unknown = JSON.parse(data[index] ?? '')
          if (isRecord(candidate) && candidate.id === id) payload = candidate
        } catch {
          // Non-JSON SSE comments and partial events are ignored.
        }
      }
      if (payload === undefined) {
        try {
          payload = JSON.parse(data.join('\n')) as unknown
        } catch {
          // Handled below.
        }
      }
    } else {
      payload = JSON.parse(text) as unknown
    }
    if (!isRecord(payload)) throw new Error('Outline MCP returned an empty response.')
    if (isRecord(payload.error)) {
      throw new Error(typeof payload.error.message === 'string' ? payload.error.message : 'Outline MCP returned an error.')
    }
    if (!('result' in payload)) throw new Error('Outline MCP returned no result.')
    return payload.result
  }

  async listTools(signal?: AbortSignal): Promise<McpTool[]> {
    const result = await this.rpc('tools/list', {}, signal)
    if (!isRecord(result) || !Array.isArray(result.tools)) throw new Error('Outline MCP returned no tools.')
    const tools: McpTool[] = []
    for (const raw of result.tools) {
      if (!isRecord(raw) || typeof raw.name !== 'string') continue
      tools.push({
        name: raw.name,
        title: typeof raw.title === 'string' ? raw.title : undefined,
        description: typeof raw.description === 'string' ? raw.description : undefined,
        inputSchema: isRecord(raw.inputSchema) ? raw.inputSchema : undefined,
      })
    }
    return tools
  }

  async callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<{ text: string; isError: boolean }> {
    const result = await this.rpc('tools/call', { name, arguments: args }, signal)
    if (!isRecord(result)) return { text: 'Outline MCP returned an empty tool result.', isError: true }
    const texts: string[] = []
    if (Array.isArray(result.content)) {
      for (const block of result.content) {
        if (isRecord(block) && block.type === 'text' && typeof block.text === 'string') texts.push(block.text)
      }
    }
    let text = texts.join('\n').trim()
    if (text === '' && result.structuredContent !== undefined) text = JSON.stringify(result.structuredContent)
    if (text === '') text = 'The tool returned no text.'
    return { text: limit(text), isError: result.isError === true }
  }
}

function limit(text: string): string {
  if (text.length <= MAX_TOOL_RESULT_CHARS) return text
  return `${text.slice(0, MAX_TOOL_RESULT_CHARS)}\n[truncated]`
}

function renderSearch(result: unknown): string {
  if (!isRecord(result)) return 'No results.'
  const lines: string[] = []
  if (typeof result.content === 'string' && result.content.trim() !== '') lines.push(result.content.trim())
  if (Array.isArray(result.sources)) {
    result.sources.forEach((source, index) => {
      if (!isRecord(source) || typeof source.url !== 'string') return
      const title = typeof source.title === 'string' && source.title !== '' ? source.title : source.url
      const detail = typeof source.snippet === 'string' && source.snippet !== ''
        ? source.snippet
        : typeof source.summary === 'string' ? source.summary : ''
      lines.push(`${index + 1}. ${title}\n${source.url}${detail === '' ? '' : `\n${detail}`}`)
    })
  }
  if (result.truncated === true) lines.push('[Search results were truncated.]')
  return lines.length === 0 ? 'No results.' : limit(lines.join('\n\n'))
}

function renderFetch(result: unknown): string {
  if (!isRecord(result)) return 'No page content.'
  const url = typeof result.url === 'string' ? result.url : ''
  const status = typeof result.statusCode === 'number' ? `Status ${result.statusCode}` : ''
  const body = isRecord(result.body) ? result.body : undefined
  const kind = body !== undefined && typeof body.kind === 'string' ? body.kind : ''
  const content = body !== undefined && typeof body.content === 'string' ? body.content : ''
  const header = [url, status, kind].filter(part => part !== '').join(' · ')
  const truncated = result.truncated === true ? '\n[Fetched page was truncated.]' : ''
  return limit(`${header}${header === '' ? '' : '\n\n'}${content}${truncated}`)
}

async function executeTool(
  web: WebService,
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
): Promise<{ text: string; isError: boolean }> {
  try {
    if (name === 'web_search') {
      if (web.search === undefined) throw new Error('Web search is not available in this profile.')
      const query = typeof args.query === 'string' ? args.query.trim() : ''
      if (query === '') throw new Error('web_search needs a non-empty query.')
      const raw = await web.search({
        query,
        ...(typeof args.maxResults === 'number' ? { maxResults: args.maxResults } : {}),
      }, signal)
      return { text: renderSearch(raw), isError: false }
    }
    if (name === 'web_fetch') {
      if (web.fetch === undefined) throw new Error('Web fetch is not available in this profile.')
      const url = typeof args.url === 'string' ? args.url.trim() : ''
      if (url === '') throw new Error('web_fetch needs a non-empty URL.')
      const raw = await web.fetch({ url }, signal)
      return { text: renderFetch(raw), isError: false }
    }
    throw new Error(`Unknown tool: ${name}`)
  } catch (error) {
    return { text: `${name} failed: ${errorMessage(error)}`, isError: true }
  }
}

async function streamAssistant(
  options: ChatOptions,
  messages: ChatMessage[],
  tools: ToolSchema[],
  signal: AbortSignal,
): Promise<ChatContentPart[]> {
  const parts = new Map<number, StreamPart>()
  let finish: Record<string, unknown> | undefined
  const stream = options.llm.stream({
    provider: options.provider,
    model: options.model,
    ...(options.reasoningEffort === undefined ? {} : { reasoningEffort: options.reasoningEffort }),
    messages,
    system: options.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
    ...(tools.length === 0 ? {} : { tools }),
    signal,
  })
  for await (const chunk of stream) {
    if (!isRecord(chunk) || typeof chunk.type !== 'string') continue
    if (chunk.type === 'text-delta' && typeof chunk.index === 'number' && typeof chunk.text === 'string') {
      const part = parts.get(chunk.index) ?? { kind: 'text', text: '' }
      part.text += chunk.text
      parts.set(chunk.index, part)
    } else if (chunk.type === 'reasoning-delta' && typeof chunk.index === 'number' && typeof chunk.text === 'string') {
      const part = parts.get(chunk.index) ?? { kind: 'reasoning', text: '' }
      part.text += chunk.text
      parts.set(chunk.index, part)
    } else if (chunk.type === 'tool-call-delta' && typeof chunk.index === 'number') {
      const part = parts.get(chunk.index) ?? { kind: 'tool-call', text: '', args: '' }
      if (typeof chunk.id === 'string') part.id = chunk.id
      if (typeof chunk.name === 'string') part.name = chunk.name
      if (typeof chunk.argumentsDelta === 'string') part.args = (part.args ?? '') + chunk.argumentsDelta
      parts.set(chunk.index, part)
    } else if (chunk.type === 'block-end' && typeof chunk.index === 'number' && isRecord(chunk.block)) {
      const block = chunk.block
      const existing = parts.get(chunk.index)
      if ((block.type === 'text' || block.type === 'reasoning') && typeof block.text === 'string') {
        parts.set(chunk.index, { kind: block.type, text: block.text })
      } else if (block.type === 'tool-call') {
        parts.set(chunk.index, {
          kind: 'tool-call',
          text: '',
          id: typeof block.id === 'string' ? block.id : existing?.id,
          name: typeof block.name === 'string' ? block.name : existing?.name,
          args: typeof block.arguments === 'string' ? block.arguments : existing?.args,
        })
      }
    } else if (chunk.type === 'finish' && isRecord(chunk.reason)) {
      finish = chunk.reason
    }
  }
  if (finish !== undefined && (finish.kind === 'error' || finish.kind === 'aborted')) {
    const failure = isRecord(finish.failure) ? finish.failure : undefined
    const message = failure !== undefined && typeof failure.message === 'string' ? failure.message : 'The model call failed.'
    throw new Error(message)
  }
  const blocks: ChatContentPart[] = []
  for (const part of [...parts.entries()].sort(([left], [right]) => left - right).map(([, part]) => part)) {
    if (part.kind === 'text') {
      if (part.text.trim() !== '') blocks.push({ type: 'text', text: part.text })
    } else if (part.kind === 'reasoning') {
      if (part.text.trim() !== '') blocks.push({ type: 'reasoning', text: part.text })
    } else {
      blocks.push({
        type: 'tool-call',
        id: part.id ?? `call_${randomUUID()}`,
        name: part.name ?? '',
        arguments: part.args ?? '{}',
      })
    }
  }
  return blocks
}

export async function runChatTurn(
  options: ChatOptions,
  history: ChatMessage[],
  text: string,
  signal: AbortSignal,
): Promise<{ history: ChatMessage[]; reply: string; actions: ChatToolAction[]; changed: boolean }> {
  const mcp = options.baseUrl !== undefined && options.apiKey !== undefined
    && options.baseUrl.trim() !== '' && options.apiKey.trim() !== ''
    ? new OutlineMcp(options.baseUrl.trim(), options.apiKey.trim())
    : undefined
  const tools: ToolSchema[] = []
  const outlineTools = new Set<string>()
  if (mcp !== undefined) {
    for (const tool of await mcp.listTools(signal)) {
      if (outlineTools.has(tool.name)) continue
      outlineTools.add(tool.name)
      tools.push({
        name: tool.name,
        description: tool.description ?? tool.title ?? '',
        parameters: cleanSchema(tool.inputSchema),
      })
    }
  }
  if (options.web?.search !== undefined) tools.push(WEB_SEARCH_TOOL)
  if (options.web?.fetch !== undefined) tools.push(WEB_FETCH_TOOL)
  const messages: ChatMessage[] = [...history, { role: 'user', content: [{ type: 'text', text }] }]
  const actions: ChatToolAction[] = []
  let changed = false

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const content = await streamAssistant(options, messages, tools, signal)
    if (content.length === 0) throw new Error('The model returned an empty reply.')
    if (content.every(part => part.type === 'reasoning')) throw new Error('The model returned only reasoning.')
    messages.push({
      role: 'assistant',
      id: randomUUID(),
      content,
      source: { kind: 'model', provider: options.provider, model: options.model },
    })
    const toolCalls = content.filter((part): part is ToolCallPart => part.type === 'tool-call')
    if (toolCalls.length === 0) {
      const reply = content.filter((part): part is TextPart => part.type === 'text').map(part => part.text).join('').trim()
      if (reply === '') throw new Error('The model returned an empty reply.')
      return { history: messages, reply, actions, changed }
    }
    for (const call of toolCalls) {
      let args: Record<string, unknown> = {}
      let result: { text: string; isError: boolean }
      try {
        const parsed: unknown = JSON.parse(call.arguments.trim() === '' ? '{}' : call.arguments)
        if (!isRecord(parsed)) throw new Error('Tool arguments must be a JSON object.')
        args = parsed
        if (call.name === 'web_search' || call.name === 'web_fetch') {
          result = options.web === undefined
            ? { text: `${call.name} failed: Web access is not available in this profile.`, isError: true }
            : await executeTool(options.web, call.name, args, signal)
        } else if (mcp !== undefined && outlineTools.has(call.name)) {
          result = await mcp.callTool(call.name, args, signal)
        } else {
          result = { text: `${call.name} failed: Unknown tool.`, isError: true }
        }
      } catch (error) {
        result = { text: `${call.name} failed: ${errorMessage(error)}`, isError: true }
      }
      actions.push({ name: call.name, ok: !result.isError })
      if (!result.isError && outlineTools.has(call.name)
        && call.name !== 'fetch' && !call.name.startsWith('list_') && !call.name.startsWith('get_')) {
        changed = true
      }
      messages.push({
        role: 'tool',
        id: randomUUID(),
        toolCallId: call.id,
        content: [{ type: 'text', text: result.text }],
        ...(result.isError ? { isError: true as const } : {}),
        source: { kind: 'tool', callId: call.id },
      })
    }
  }
  throw new Error('Outline chat stopped after too many tool rounds.')
}

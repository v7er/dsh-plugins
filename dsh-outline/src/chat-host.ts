/**
 * dsh-outline chat: Outline MCP over Streamable HTTP plus an LLM tool loop.
 * The browser never sees the API key; every model and MCP call stays here.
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

export interface ChatOptions {
  baseUrl: string
  apiKey: string
  provider: string
  model: string
  reasoningEffort?: string
  llm: LlmService
  systemPrompt?: string
}

const MAX_ROUNDS = 8
const MAX_TOOL_RESULT_CHARS = 12_000

const DEFAULT_SYSTEM_PROMPT = [
  'You are the Outline assistant inside DSH.',
  'Use the provided Outline MCP tools to search, read, create, update, and organize collections (folders) and documents (notes).',
  'When the user asks to create a folder or a note, call the matching tool and confirm from its result. Never claim success without a successful tool call.',
  'Deletion tools are intentionally unavailable. Reply in the user\'s language and keep replies concise.',
].join(' ')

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
      if (raw.name === 'create_attachment' || raw.name.startsWith('delete_')) continue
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
    if (text.length > MAX_TOOL_RESULT_CHARS) {
      text = `${text.slice(0, MAX_TOOL_RESULT_CHARS)}\n[truncated]`
    }
    return { text, isError: result.isError === true }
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
    tools,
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
): Promise<{ history: ChatMessage[]; reply: string; actions: ChatToolAction[] }> {
  const mcp = new OutlineMcp(options.baseUrl, options.apiKey)
  const mcpTools = await mcp.listTools(signal)
  const tools: ToolSchema[] = mcpTools.map(tool => ({
    name: tool.name,
    description: tool.description ?? tool.title ?? '',
    parameters: cleanSchema(tool.inputSchema),
  }))
  const messages: ChatMessage[] = [...history, { role: 'user', content: [{ type: 'text', text }] }]
  const actions: ChatToolAction[] = []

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
      return { history: messages, reply, actions }
    }
    for (const call of toolCalls) {
      let args: Record<string, unknown> = {}
      let result: { text: string; isError: boolean }
      try {
        const parsed: unknown = JSON.parse(call.arguments.trim() === '' ? '{}' : call.arguments)
        if (!isRecord(parsed)) throw new Error('Tool arguments must be a JSON object.')
        args = parsed
        result = await mcp.callTool(call.name, args, signal)
      } catch (error) {
        result = { text: `Outline tool call failed: ${errorMessage(error)}`, isError: true }
      }
      actions.push({ name: call.name, ok: !result.isError })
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

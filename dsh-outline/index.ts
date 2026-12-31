/**
 * dsh-outline Host half: Outline workspace URL for the left-sidebar webview
 * plus the small chat engine behind the Outline chat box.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  runChatTurn,
  type ChatMessage,
  type ChatToolAction,
  type DisplayMessage,
  type LlmService,
  type StoredChat,
  type WebService,
} from './src/chat-host.ts'

export const name = 'dsh-outline'
export const inject = ['webServer']

const here = dirname(fileURLToPath(import.meta.url))
const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const stateDir = join(DSH_HOME, 'dsh-outline')
const chatPath = join(stateDir, 'chat.json')
const MAX_BODY_BYTES = 64 * 1024
const MAX_MESSAGE_CHARS = 8_000
const CHAT_TIMEOUT_MS = 5 * 60_000

interface Config {
  url?: string
  apiKey?: string
  apiKeyFile?: string
  provider?: string
  model?: string
  systemPrompt?: string
}

interface Route {
  kind: 'exact'
  path: string
  handler(request: IncomingMessage, response: ServerResponse): void | Promise<void>
}

interface CommandDefinition {
  name: string
  description: string
  input?: { hint: string }
  handler(invocation: {
    rawInput: string
    signal?: AbortSignal
  }): { kind: 'success' | 'error'; text: string } | Promise<{ kind: 'success' | 'error'; text: string }>
}

interface CommandRegistry {
  register(definition: CommandDefinition): () => void
}

interface Scope {
  effect(fn: () => (() => void) | void, label?: string): () => void
  inject(deps: string[], callback: (scope: Scope) => void): void
  get(name: string): unknown
  webServer: { register(route: Route): () => void }
  commands?: CommandRegistry
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(body))
}

function safeOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin
  if (typeof origin !== 'string' || origin === '') return true
  const host = request.headers.host
  if (typeof host !== 'string') return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
    size += buffer.length
    if (size > MAX_BODY_BYTES) throw new Error('Request body is too large.')
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return {}
  return JSON.parse(text) as unknown
}

function baseUrlOf(config: Config): string {
  const configured = config.url?.trim() || process.env.OUTLINE_URL?.trim() || 'http://127.0.0.1:38433'
  return configured.replace(/\/+$/, '')
}

function apiKeyOf(config: Config): string {
  if (config.apiKey?.trim()) return config.apiKey.trim()
  const environmentKey = process.env.OUTLINE_API_KEY?.trim()
  if (environmentKey) return environmentKey
  const configuredFile = config.apiKeyFile?.trim()
  const file = configuredFile === undefined || configuredFile === ''
    ? join(here, '.outline-key')
    : isAbsolute(configuredFile) ? configuredFile : resolve(here, configuredFile)
  if (!existsSync(file)) return ''
  return readFileSync(file, 'utf8').trim()
}

function resolveModel(ctx: Scope, config: Config): { provider: string; model: string; reasoningEffort?: string } {
  if (config.provider?.trim() && config.model?.trim()) {
    return { provider: config.provider.trim(), model: config.model.trim() }
  }
  const service = ctx.get('agentDefaultModel')
  if (isRecord(service)) {
    const read = service.currentSelection
    if (typeof read === 'function') {
      const selection: unknown = read.call(service)
      if (isRecord(selection)
        && typeof selection.provider === 'string'
        && typeof selection.model === 'string') {
        return {
          provider: selection.provider,
          model: selection.model,
          ...(typeof selection.reasoningEffort === 'string' ? { reasoningEffort: selection.reasoningEffort } : {}),
        }
      }
    }
  }
  throw new Error('No default model is available. Pick a model in DSH or set provider and model in the dsh-outline config.')
}

function webServiceOf(ctx: Scope): WebService | undefined {
  const web = ctx.get('web')
  if (!isRecord(web)) return undefined
  const service: WebService = {}
  if (typeof web.search === 'function') {
    service.search = web.search.bind(web) as WebService['search']
  }
  if (typeof web.fetch === 'function') {
    service.fetch = web.fetch.bind(web) as WebService['fetch']
  }
  return service.search === undefined && service.fetch === undefined ? undefined : service
}

function isDisplayMessage(value: unknown): value is DisplayMessage {
  return isRecord(value)
    && (value.role === 'user' || value.role === 'assistant')
    && typeof value.text === 'string'
}

function loadChat(): StoredChat {
  if (!existsSync(chatPath)) return { history: [], visible: [] }
  try {
    const parsed: unknown = JSON.parse(readFileSync(chatPath, 'utf8'))
    if (isRecord(parsed) && Array.isArray(parsed.history) && Array.isArray(parsed.visible)) {
      return {
        history: parsed.history as ChatMessage[],
        visible: parsed.visible.filter(isDisplayMessage),
      }
    }
  } catch {
    // A corrupt chat file starts a fresh conversation.
  }
  return { history: [], visible: [] }
}

function saveChat(chat: StoredChat): void {
  mkdirSync(stateDir, { recursive: true })
  const temporary = `${chatPath}.tmp`
  writeFileSync(temporary, JSON.stringify(chat, null, 2))
  renameSync(temporary, chatPath)
}

function trimHistory(history: ChatMessage[]): ChatMessage[] {
  if (history.length <= 80) return history
  let start = history.length - 60
  while (start < history.length && history[start]?.role !== 'user') start++
  return history.slice(start < history.length ? start : history.length - 60)
}

function modelLabel(ctx: Scope, config: Config): string {
  try {
    const model = resolveModel(ctx, config)
    return `${model.provider}/${model.model}`
  } catch {
    return ''
  }
}

function isChatReady(ctx: Scope, config: Config): boolean {
  const llm = ctx.get('llm')
  return apiKeyOf(config) !== ''
    && isRecord(llm)
    && typeof llm.stream === 'function'
    && modelLabel(ctx, config) !== ''
}

let chatBusy = false

async function processChat(
  ctx: Scope,
  config: Config,
  text: string,
  externalSignal?: AbortSignal,
): Promise<{ reply: string; messages: DisplayMessage[]; tools: ChatToolAction[]; changed: boolean }> {
  const message = text.trim()
  if (message === '') throw new Error('Message is empty.')
  if (message.length > MAX_MESSAGE_CHARS) throw new Error(`Message is too long (max ${MAX_MESSAGE_CHARS} characters).`)
  if (chatBusy) throw new Error('Outline chat is already processing a message.')
  chatBusy = true
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(new Error('Outline chat timed out.')), CHAT_TIMEOUT_MS)
  const abort = (): void => controller.abort()
  if (externalSignal?.aborted) abort()
  externalSignal?.addEventListener('abort', abort, { once: true })
  try {
    const key = apiKeyOf(config)
    if (key === '') throw new Error('Outline API key is missing. Save it to .outline-key or configure apiKey.')
    const llm = ctx.get('llm')
    if (!isRecord(llm) || typeof llm.stream !== 'function') {
      throw new Error('LLM service is not available in this profile.')
    }
    const model = resolveModel(ctx, config)
    const current = loadChat()
    const web = webServiceOf(ctx)
    const result = await runChatTurn(
      {
        baseUrl: baseUrlOf(config),
        apiKey: key,
        provider: model.provider,
        model: model.model,
        ...(model.reasoningEffort === undefined ? {} : { reasoningEffort: model.reasoningEffort }),
        llm: llm as unknown as LlmService,
        ...(web === undefined ? {} : { web }),
        ...(config.systemPrompt === undefined ? {} : { systemPrompt: config.systemPrompt }),
      },
      current.history,
      message,
      controller.signal,
    )
    const tools = result.actions
    const next: StoredChat = {
      history: trimHistory(result.history),
      visible: [
        ...current.visible,
        { role: 'user' as const, text: message },
        { role: 'assistant' as const, text: result.reply, ...(tools.length > 0 ? { tools } : {}) },
      ].slice(-200),
    }
    saveChat(next)
    return { reply: result.reply, messages: next.visible, tools, changed: result.changed }
  } finally {
    clearTimeout(timeout)
    externalSignal?.removeEventListener('abort', abort)
    chatBusy = false
  }
}

export function apply(ctx: Scope, config: Config = {}): void {
  const baseUrl = baseUrlOf(config)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-outline/state',
    handler: (request, response) => {
      if (request.method !== 'GET') {
        sendJson(response, 405, { error: 'Method not allowed.' })
        return
      }
      sendJson(response, 200, {
        url: baseUrl,
        messages: loadChat().visible,
        ready: isChatReady(ctx, config),
      })
    },
  }), 'dsh-outline: state route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-outline/chat',
    handler: async (request, response) => {
      if (request.method !== 'POST') {
        sendJson(response, 405, { error: 'Method not allowed.' })
        return
      }
      if (!safeOrigin(request) || request.headers['x-dsh-outline'] !== '1') {
        sendJson(response, 403, { error: 'Forbidden.' })
        return
      }
      let body: unknown
      try {
        body = await readJsonBody(request)
      } catch (error) {
        sendJson(response, 400, { error: errorMessage(error) })
        return
      }
      if (!isRecord(body) || typeof body.text !== 'string') {
        sendJson(response, 400, { error: 'Send a JSON body with a text field.' })
        return
      }
      const controller = new AbortController()
      const abort = (): void => {
        if (!response.writableEnded) controller.abort()
      }
      response.on('close', abort)
      try {
        const result = await processChat(ctx, config, body.text, controller.signal)
        sendJson(response, 200, result)
      } catch (error) {
        sendJson(response, 500, { error: errorMessage(error) })
      } finally {
        response.off('close', abort)
      }
    },
  }), 'dsh-outline: chat route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-outline/clear',
    handler: async (request, response) => {
      if (request.method !== 'POST') {
        sendJson(response, 405, { error: 'Method not allowed.' })
        return
      }
      if (!safeOrigin(request) || request.headers['x-dsh-outline'] !== '1') {
        sendJson(response, 403, { error: 'Forbidden.' })
        return
      }
      if (chatBusy) {
        sendJson(response, 409, { error: 'Outline chat is still processing a message.' })
        return
      }
      saveChat({ history: [], visible: [] })
      sendJson(response, 200, { messages: [] })
    },
  }), 'dsh-outline: clear route')

  ctx.inject(['commands'], (scope) => {
    const commands = scope.commands
    if (commands === undefined) return
    scope.effect(() => commands.register({
      name: 'outline',
      description: 'Check Outline, chat in the Outline tab, or clear the chat',
      input: { hint: '<status|chat|clear>' },
      handler: async ({ rawInput, signal }) => {
        const parts = rawInput.trim().split(/\s+/).filter(part => part !== '')
        const subcommand = parts[0] ?? 'status'
        if (subcommand === 'status') {
          const ready = isChatReady(ctx, config)
          const model = modelLabel(ctx, config)
          return {
            kind: 'success',
            text: [
              `Outline: ${baseUrl}`,
              `Chat: ${ready ? 'ready' : 'not ready'}`,
              ...(model === '' ? [] : [`Model: ${model}`]),
              ...(apiKeyOf(config) === '' ? ['Outline API key: missing'] : []),
              `Web tools: ${webServiceOf(ctx) === undefined ? 'unavailable' : 'available'}`,
            ].join('\n'),
          }
        }
        if (subcommand === 'clear') {
          if (chatBusy) return { kind: 'error', text: 'Outline chat is still processing a message.' }
          saveChat({ history: [], visible: [] })
          return { kind: 'success', text: 'Outline chat cleared.' }
        }
        if (subcommand === 'chat') {
          const text = parts.slice(1).join(' ')
          if (text === '') return { kind: 'error', text: 'Usage: /outline chat <message>' }
          try {
            const result = await processChat(ctx, config, text, signal)
            return { kind: 'success', text: result.reply }
          } catch (error) {
            return { kind: 'error', text: errorMessage(error) }
          }
        }
        return { kind: 'error', text: 'Subcommands: status, chat <message>, clear' }
      },
    }), 'dsh-outline: /outline command')
  })
}

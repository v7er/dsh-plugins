/**
 * AI Assistant Host half: the shared chat log, the task notes, and the wake-up
 * schedule that turns a sleeping assistant into a teammate.
 *
 * The assistant never runs while it waits. Three weekday check-ins deliver a
 * prompt through the Host scheduler; the woken agent reads the files here and
 * calls `assistant_post` when it has something to say. A message the user types
 * in the window lands in the same log before the next check-in reads it.
 *
 * @module @local/dsh-ai-assistant
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const name = 'dsh-ai-assistant'

/** The window and the tool both need the web server and the tool registry. */
export const inject = ['webServer', 'tools']

const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const root = join(DSH_HOME, 'ai-assistant')
const chatPath = join(root, 'chat.jsonl')
const tasksPath = join(root, 'TASKS.md')
const pmPath = join(root, 'PM.md')
const MAX_MESSAGES = 500
const MAX_BODY_BYTES = 1_000_000
const SCHEDULE_CACHE_MS = 5_000

const PM = `You are my project manager teammate.
Read TASKS.md (goals, tasks, deadlines) and chat.jsonl (recent messages). Update TASKS.md if needed.
Morning: propose today's top 3. Midday: ask about blockers. Evening: summarize and plan tomorrow.
You start the conversation. Be short and natural, under 80 words, at most 2 questions.
Don't repeat what you already asked. If there is nothing useful to say, reply exactly: SILENT
`

const TASKS = `# Tasks

## Now

## Next

## Done
`

interface Slot {
  key: 'morning' | 'midday' | 'evening'
  label: string
  expression: string
}

/** Cron is five-field Vixie time: minute hour day-of-month month day-of-week. */
const SLOTS: Slot[] = [
  { key: 'morning', label: 'Morning', expression: '0 9 * * 1-5' },
  { key: 'midday', label: 'Midday', expression: '0 14 * * 1-5' },
  { key: 'evening', label: 'Evening', expression: '30 17 * * 1-5' },
]

const titleOf = (slot: Slot): string => `AI Assistant · ${slot.label} check-in`

interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  at: string
}

interface Route {
  kind: 'exact'
  path: string
  handler(req: any, res: any): void | Promise<void>
}

interface ToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: { schema: Record<string, unknown>; render(args: any, value: any): unknown }
  execute(args: any, exec: any): Promise<any>
}

interface CommandDefinition {
  name: string
  description: string
  input?: { hint: string }
  handler(invocation: { rawInput: string }): { kind: 'success' | 'error'; text: string }
}

interface Scope {
  effect(fn: () => (() => void) | void, label?: string): void
  inject(deps: string[], callback: (scope: any) => void): void
  get(name: string): any
  webServer: { register(route: Route): () => void }
  tools: { register(definition: ToolDefinition): () => void }
  commands?: { register(definition: CommandDefinition): () => void }
}

function seed(): void {
  mkdirSync(root, { recursive: true })
  if (!existsSync(pmPath)) writeFileSync(pmPath, PM)
  if (!existsSync(tasksPath)) writeFileSync(tasksPath, TASKS)
  if (!existsSync(chatPath)) writeFileSync(chatPath, '')
}

function readMessages(): Message[] {
  try {
    return readFileSync(chatPath, 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as Message)
      .filter((message) => typeof message.text === 'string')
  } catch {
    return []
  }
}

function appendMessage(role: Message['role'], text: string): Message {
  seed()
  const message: Message = { id: randomUUID(), role, text, at: new Date().toISOString() }
  appendFileSync(chatPath, `${JSON.stringify(message)}\n`)
  if (readMessages().length > MAX_MESSAGES) rewriteChat()
  return message
}

function rewriteChat(): void {
  const kept = readMessages().slice(-MAX_MESSAGES)
  writeFileSync(chatPath, kept.map((message) => JSON.stringify(message)).join('\n') + (kept.length === 0 ? '' : '\n'))
}

function readTasks(): string {
  try {
    return readFileSync(tasksPath, 'utf8')
  } catch {
    return TASKS
  }
}

function sendJson(res: any, status: number, body: unknown): void {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    'cache-control': 'no-store',
  })
  res.end(data)
}

function readJson(req: any): Promise<any> {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk: string) => {
      raw += chunk
      if (raw.length > MAX_BODY_BYTES) {
        req.destroy()
        reject(new Error('request body too large'))
      }
    })
    req.on('end', () => {
      try {
        resolve(raw === '' ? {} : JSON.parse(raw))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

function promptFor(slot: Slot): string {
  return `You are my project manager teammate. You were woken by a schedule: ${slot.label} check-in.

Read these files first:
- ${tasksPath} (goals, tasks, deadlines)
- ${chatPath} (recent messages, one JSON object per line)
- ${pmPath} (your job description)

Morning: propose today's top 3. Midday: ask about blockers. Evening: summarize and plan tomorrow.
You start the conversation. Be short and natural, under 80 words, at most 2 questions. Do not repeat what you already asked.
If the chat changed the plan, rewrite TASKS.md with the assistant_tasks tool first.
Reply by calling the assistant_post tool with your message. If there is nothing useful to say, do not call the tool and answer exactly SILENT.`
}

/**
 * @param ctx - host context with the web server, tools, and the lazy scheduler.
 */
export function apply(ctx: Scope): void {
  seed()

  type ScheduleState = {
    armed: boolean
    count: number
    next: string | null
    working: boolean
    lastDelivery: string | null
  }
  let cached: { at: number; value: ScheduleState } | null = null

  const scheduleState = async (): Promise<ScheduleState> => {
    const schedule = ctx.get('schedule')
    if (schedule === undefined) return { armed: false, count: 0, next: null, working: false, lastDelivery: null }
    if (cached !== null && Date.now() - cached.at < SCHEDULE_CACHE_MS) return cached.value
    const titles = new Set(SLOTS.map(titleOf))
    const page = await schedule.list({ active: true })
    const items = (page?.items ?? []).filter((item: any) => titles.has(item.title) && item.status === 'active')
    const upcoming = items
      .map((item: any) => String(item.scheduledAt ?? ''))
      .filter((iso: string) => iso !== '')
      .sort()
    const deliveries = items
      .map((item: any) => String(item.lastDelivery?.scheduledAt ?? ''))
      .filter((iso: string) => iso !== '')
      .sort()
    const value: ScheduleState = {
      armed: items.length > 0,
      count: items.length,
      next: upcoming[0] ?? null,
      working: items.some((item: any) => item.executionActive === true),
      lastDelivery: deliveries[deliveries.length - 1] ?? null,
    }
    cached = { at: Date.now(), value }
    return value
  }

  const arm = async () => {
    const schedule = ctx.get('schedule')
    if (schedule === undefined) throw new Error('Scheduling is not available in this profile')
    const titles = new Set(SLOTS.map(titleOf))
    // Any status counts as present: re-arming must not duplicate a paused task.
    const page = await schedule.list({})
    const present = new Set((page?.items ?? []).map((item: any) => item.title).filter((title: string) => titles.has(title)))
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    for (const slot of SLOTS) {
      if (present.has(titleOf(slot))) continue
      await schedule.create({
        title: titleOf(slot),
        prompt: promptFor(slot),
        timing: { kind: 'cron', cron: { expression: slot.expression, time_zone: zone } },
        target: { kind: 'new_once' },
      })
    }
    cached = null
    return scheduleState()
  }

  const wake = async () => {
    const schedule = ctx.get('schedule')
    if (schedule === undefined) throw new Error('Scheduling is not available in this profile')
    const titles = new Set(SLOTS.map(titleOf))
    const page = await schedule.list({ active: true })
    const items = (page?.items ?? [])
      .filter((item: any) => titles.has(item.title) && item.status === 'active')
      .sort((a: any, b: any) => String(a.scheduledAt ?? '').localeCompare(String(b.scheduledAt ?? '')))
    if (items.length === 0) throw new Error('Start the check-ins first')
    const result = await schedule.run({ id: items[0].id })
    cached = null
    if (result?.code === 'schedule_execution_pending') throw new Error('A check-in is already running')
    if (result?.code === 'schedule_not_found') throw new Error('The check-in task is gone; start the check-ins again')
    return { ok: true, title: String(items[0].title) }
  }

  const state = async () => {
    const schedule = await scheduleState()
    const messages = readMessages()
    const last = messages[messages.length - 1]
    // A user message is pending until a delivery receipt newer than it exists.
    const pending = last !== undefined && last.role === 'user'
      && (schedule.lastDelivery === null || Date.parse(last.at) > Date.parse(schedule.lastDelivery))
    return { messages, tasks: readTasks(), ...schedule, pending, now: new Date().toISOString() }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-ai-assistant/state',
    handler: async (_req, res) => {
      try {
        sendJson(res, 200, await state())
      } catch (error) {
        sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-ai-assistant: state route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-ai-assistant/send',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        const text = String(body.text ?? '').trim()
        if (text === '') {
          sendJson(res, 400, { error: 'empty message' })
          return
        }
        sendJson(res, 200, { ok: true, message: appendMessage('user', text) })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-ai-assistant: send route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-ai-assistant/tasks',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        const body = await readJson(req)
        writeFileSync(tasksPath, String(body.tasks ?? ''))
        sendJson(res, 200, { ok: true })
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-ai-assistant: tasks route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-ai-assistant/clear',
    handler: (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      writeFileSync(chatPath, '')
      sendJson(res, 200, { ok: true })
    },
  }), 'dsh-ai-assistant: clear route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-ai-assistant/wake',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        sendJson(res, 200, await wake())
      } catch (error) {
        sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-ai-assistant: wake route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-ai-assistant/arm',
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        sendJson(res, 200, { ok: true, ...(await arm()) })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'dsh-ai-assistant: arm route')

  ctx.tools.register({
    name: 'assistant_post',
    description: 'Post one message to the AI Assistant chatbox as the teammate. Use it for a scheduled check-in or a reply to the user. Omit the call and answer SILENT when there is nothing useful to say.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['text'],
      properties: {
        text: { type: 'string', description: 'The message, under 80 words, at most 2 questions. Plain text, no markdown headings.' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['message'],
        properties: { message: { type: 'string' } },
      },
      render(_args: any, value: any) {
        return [{ type: 'text', text: value.message }]
      },
    },
    async execute(args: any) {
      const text = String(args.text ?? '').trim()
      if (text === '') throw new Error('assistant_post needs non-empty text')
      appendMessage('assistant', text)
      return { message: 'Posted to the AI Assistant chatbox.' }
    },
  })

  ctx.tools.register({
    name: 'assistant_tasks',
    description: 'Replace TASKS.md, the AI Assistant task notes, with the given Markdown. Read the file first and keep the existing structure.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['tasks'],
      properties: {
        tasks: { type: 'string', description: 'The complete new TASKS.md content.' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['message'],
        properties: { message: { type: 'string' } },
      },
      render(_args: any, value: any) {
        return [{ type: 'text', text: value.message }]
      },
    },
    async execute(args: any) {
      const tasks = String(args.tasks ?? '')
      if (tasks.trim() === '') throw new Error('assistant_tasks needs non-empty tasks')
      writeFileSync(tasksPath, tasks)
      return { message: 'TASKS.md replaced.' }
    },
  })

  // Optional: a headless composition has no command registry.
  ctx.inject(['commands'], (scope: any) => {
    scope.effect(() => scope.commands.register({
      name: 'assistant',
      description: 'Read the AI Assistant chat and task notes',
      input: { hint: '<status>' },
      handler: ({ rawInput }: { rawInput: string }) => {
        const sub = rawInput.trim().split(/\s+/).filter((part: string) => part !== '')[0] ?? 'status'
        if (sub !== 'status') return { kind: 'error', text: 'Subcommands: status' }
        const messages = readMessages()
        const last = messages[messages.length - 1]
        return {
          kind: 'success',
          text: `${messages.length} messages in ${chatPath}.\nTASKS.md: ${tasksPath}\n${last === undefined ? 'No messages yet.' : `Last (${last.role}): ${last.text}`}`,
        }
      },
    }), 'dsh-ai-assistant: /assistant command')
  })
}

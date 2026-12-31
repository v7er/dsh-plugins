/**
 * dsh-outline Client half: the Outline row in the left sidebar, a persistent
 * Outline webview over the main panel, and a small chat box inside that panel.
 *
 * The webview is deliberately kept outside the main `keyed` slot: DSH unmounts
 * a keyed panel when another panel is selected, while a `shell.overlay` entry
 * stays mounted. The main slot only measures the reserved rectangle and the
 * overlay positions the same iframe over it, so navigating away never reloads
 * Outline. The chat controls live inside that rectangle, so they are visible
 * only while the Outline tab is selected.
 */
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

const NS = 'dshOutline'

/** The narrow client services this plugin uses. */
interface ClientScope {
  effect(fn: () => void | (() => void), label?: string): () => void
  locale: {
    register(namespace: string, dictionaries: Record<string, Record<string, string>>): () => void
    bind(namespace: string): (key: string) => string
  }
  slots: {
    inject(key: string, callback: () => () => void): void
    register<P>(options: Record<string, unknown>, component: React.ComponentType<P>): () => void
  }
}

/** Services this client half needs before it loads. */
export const inject = ['slots', 'locale']

const en: Record<string, string> = {
  panel: 'Outline',
  'frame.title': 'Outline workspace',
  loading: 'Opening Outline…',
  'frame.error': 'Outline could not load: {message}',
  retry: 'Retry',
  'chat.open': 'Open Outline chat',
  reload: 'Reload Outline',
  'chat.close': 'Close Outline chat',
  'chat.title': 'Outline chat',
  'chat.clear': 'Clear chat',
  'chat.placeholder': 'Ask Outline to find or update a document…',
  'chat.send': 'Send',
  'chat.sending': 'Sending…',
  'chat.thinking': 'Working with Outline…',
  'chat.empty': 'Ask Outline to find or update a document, or ask a question. Web search is used only when it helps.',
  'chat.notReady': 'Outline chat is not ready. Check the Outline API key and the selected model.',
  'chat.error': 'Outline chat failed: {message}',
  'chat.clearError': 'Could not clear chat: {message}',
  'chat.tools': 'Tools used',
  'chat.you': 'You',
  'chat.assistant': 'Outline',
}

const zh: Record<string, string> = {
  panel: 'Outline',
  'frame.title': 'Outline 工作区',
  loading: '正在打开 Outline…',
  'frame.error': 'Outline 加载失败：{message}',
  retry: '重试',
  'chat.open': '打开 Outline 聊天框',
  reload: '刷新 Outline',
  'chat.close': '关闭 Outline 聊天框',
  'chat.title': 'Outline 聊天框',
  'chat.clear': '清空对话',
  'chat.placeholder': '让 Outline 查找或更新文档…',
  'chat.send': '发送',
  'chat.sending': '发送中…',
  'chat.thinking': '正在操作 Outline…',
  'chat.empty': '让 Outline 查找或更新文档，或直接提问。需要时会搜索网页。',
  'chat.notReady': 'Outline 聊天框尚未就绪。请检查 Outline API 密钥和所选模型。',
  'chat.error': 'Outline 聊天失败：{message}',
  'chat.clearError': '清空聊天失败：{message}',
  'chat.tools': '使用的工具',
  'chat.you': '你',
  'chat.assistant': 'Outline',
}

const CSS = `
.dsho-anchor { flex: 1 1 auto; width: 100%; min-width: 0; min-height: 0; }
.dsho-frame { position: fixed; z-index: 1; display: flex; flex-direction: column; box-sizing: border-box; overflow: hidden; background: var(--dsw-alias-bg-base); pointer-events: auto; }
.dsho-frame iframe { display: block; width: 100%; height: 100%; border: 0; background: var(--dsw-alias-bg-base); }
.dsho-frame-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; height: 100%; padding: 24px; box-sizing: border-box; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; text-align: center; }
.dsho-frame-state button, .dsho-ghost { height: 28px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; }
.dsho-frame-state button:hover, .dsho-ghost:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsho-chat-launcher { position: absolute; right: 16px; bottom: 16px; z-index: 2; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 9999px; background: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-label-primary-inverted); box-shadow: var(--dsw-elevation-panel); cursor: pointer; pointer-events: auto; transition: opacity 120ms var(--ds-ease-in-out); }
.dsho-chat-launcher:hover { opacity: 0.9; }
.dsho-reload { position: absolute; right: 60px; bottom: 16px; z-index: 2; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9999px; background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-secondary); box-shadow: var(--dsw-elevation-panel); cursor: pointer; pointer-events: auto; transition: opacity 120ms var(--ds-ease-in-out); }
.dsho-reload:hover { opacity: 0.9; }
.dsho-chat { position: absolute; right: 16px; bottom: 60px; z-index: 2; display: flex; flex-direction: column; width: 380px; max-width: calc(100% - 32px); height: min(520px, calc(100% - 72px)); box-sizing: border-box; overflow: hidden; background: var(--dsw-alias-bg-layer-3); border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); box-shadow: var(--dsw-elevation-prominent); pointer-events: auto; }
.dsho-chat-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dsho-chat-title { flex: 1; min-width: 0; margin: 0; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; font-weight: 500; }
.dsho-chat-note { margin: 0; padding: 8px 12px 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.dsho-chat-messages { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 12px; }
.dsho-chat-empty { margin: auto; padding: 24px 12px; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; text-align: center; }
.dsho-msg { max-width: 88%; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
.dsho-msg-user { align-self: flex-end; padding: 6px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); }
.dsho-msg-assistant { align-self: flex-start; padding: 0 2px; }
.dsho-tools { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.dsho-tool { padding: 1px 6px; border-radius: 9999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; font-weight: 500; }
.dsho-tool-fail { color: var(--dsw-alias-state-error-primary); }
.dsho-thinking { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; padding: 0 2px; }
.dsho-chat-error { margin: 0; padding: 0 12px 8px; color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.dsho-chat-composer { display: flex; align-items: flex-end; gap: 8px; padding: 10px 12px 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsho-chat-input { flex: 1; min-width: 0; min-height: 32px; max-height: 96px; box-sizing: border-box; resize: vertical; padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; }
.dsho-chat-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.dsho-chat-input:focus { border-color: var(--dsw-alias-state-business-primary); outline: var(--dsw-focus-ring-width) solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsho-send { flex: none; min-width: 56px; height: 32px; padding: 0 12px; border: 0; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-label-primary-inverted); font: inherit; font-size: 13px; line-height: 20px; font-weight: 500; cursor: pointer; }
.dsho-send:hover:not(:disabled) { opacity: 0.9; }
.dsho-send:disabled { opacity: 0.5; cursor: default; }
.dsho-ghost:disabled { opacity: 0.5; cursor: default; }
.dsho-frame-state button:focus-visible, .dsho-ghost:focus-visible, .dsho-chat-launcher:focus-visible, .dsho-reload:focus-visible, .dsho-chat-input:focus-visible, .dsho-send:focus-visible, .dsho-icon-button:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dsho-icon-button { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dsho-icon-button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
@media (prefers-reduced-motion: reduce) { .dsho-chat-launcher, .dsho-reload { transition: none; } }
`

type ToolAction = { name: string; ok: boolean }
type ChatMsg = { role: 'user' | 'assistant'; text: string; tools?: ToolAction[] }
type Translate = (key: string) => string

interface FrameRect { left: number; top: number; width: number; height: number }
interface FrameState { rect: FrameRect | null }

let frameState: FrameState = { rect: null }
const listeners = new Set<() => void>()

function subscribeFrame(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function setRect(rect: FrameRect | null): void {
  const previous = frameState.rect
  if (previous === rect) return
  if (previous !== null && rect !== null
    && previous.left === rect.left && previous.top === rect.top
    && previous.width === rect.width && previous.height === rect.height) return
  frameState = { rect }
  for (const listener of listeners) listener()
}

function useFrameRect(): FrameRect | null {
  return useSyncExternalStore(subscribeFrame, () => frameState.rect)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function format(t: Translate, key: string, replacements: Record<string, string | number>): string {
  let value = t(key)
  for (const [name, replacement] of Object.entries(replacements)) {
    value = value.replaceAll(`{${name}}`, String(replacement))
  }
  return value
}

function isChatMessage(value: unknown): value is ChatMsg {
  if (!isRecord(value)) return false
  if (value.role !== 'user' && value.role !== 'assistant') return false
  if (typeof value.text !== 'string') return false
  if (value.tools === undefined) return true
  return Array.isArray(value.tools) && value.tools.every(tool =>
    isRecord(tool) && typeof tool.name === 'string' && typeof tool.ok === 'boolean')
}

interface RemoteState { url: string; messages: ChatMsg[]; ready: boolean }

async function loadRemoteState(): Promise<RemoteState> {
  const response = await fetch('/dsh-outline/state')
  let data: unknown
  try {
    data = await response.json() as unknown
  } catch {
    throw new Error(`HTTP ${response.status}`)
  }
  if (!response.ok) {
    throw new Error(isRecord(data) && typeof data.error === 'string' ? data.error : `HTTP ${response.status}`)
  }
  if (!isRecord(data) || typeof data.url !== 'string') throw new Error('Outline state has no URL.')
  return {
    url: data.url,
    messages: Array.isArray(data.messages) ? data.messages.filter(isChatMessage) : [],
    ready: data.ready === true,
  }
}

/** The left-sidebar row icon: a rounded Outline page. */
function OutlineIcon({ size = 16 }: { size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="M8 8h8" />
      <path d="M8 12h8" />
      <path d="M8 16h5" />
    </svg>
  )
}

/** A chat bubble for the floating MCP chatbox. */
function ChatIcon({ size = 18 }: { size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3V7a2 2 0 0 1 2-2z" />
    </svg>
  )
}

/** A circular arrow for the Outline webview reload button. */
function ReloadIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v5h-5" />
    </svg>
  )
}

function CloseIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

/**
 * The main-slot occupant reserves the center rectangle. It stays empty; the
 * iframe in the overlay is what the user sees.
 */
function OutlinePanel(): React.ReactElement {
  const hostRef = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const measure = (): void => {
      const box = host.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) {
        setRect(null)
        return
      }
      setRect({ left: box.left, top: box.top, width: box.width, height: box.height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      setRect(null)
    }
  }, [])
  return <div ref={hostRef} className="dsho-anchor" aria-hidden="true" />
}

interface OutlineChatProps {
  t: Translate
  open: boolean
  onOpen: () => void
  onClose: () => void
  messages: ChatMsg[]
  ready: boolean
  loadError: string | null
  onMessages: (messages: ChatMsg[]) => void
  onSync: () => void
  onOutlineChanged: () => void
}

/**
 * The Outline chat box. It stays mounted with the overlay, so conversation
 * state and the open panel survive every main-panel navigation.
 */
function OutlineChat({
  t, open, onOpen, onClose, messages, ready, loadError, onMessages, onSync, onOutlineChanged,
}: OutlineChatProps): React.ReactElement {
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const launcherRef = useRef<HTMLButtonElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    onSync()
    inputRef.current?.focus()
  }, [open, onSync])

  useEffect(() => {
    if (listRef.current !== null) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, pending, busy, open])

  const close = (): void => {
    onClose()
    requestAnimationFrame(() => launcherRef.current?.focus())
  }

  const send = async (): Promise<void> => {
    const text = draft.trim()
    if (text === '' || busy) return
    setBusy(true)
    setPending(text)
    setError(null)
    setDraft('')
    try {
      const response = await fetch('/dsh-outline/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dsh-outline': '1' },
        body: JSON.stringify({ text }),
      })
      const data: unknown = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(isRecord(data) && typeof data.error === 'string' ? data.error : `HTTP ${response.status}`)
      }
      if (!isRecord(data) || !Array.isArray(data.messages)) throw new Error('Outline chat returned an invalid response.')
      onMessages(data.messages.filter(isChatMessage))
      if (data.changed === true) onOutlineChanged()
      onSync()
    } catch (sendError) {
      setError(errorMessage(sendError))
      setDraft(text)
    } finally {
      setPending(null)
      setBusy(false)
    }
  }

  const clear = async (): Promise<void> => {
    if (busy) return
    setError(null)
    try {
      const response = await fetch('/dsh-outline/clear', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dsh-outline': '1' },
      })
      const data: unknown = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(isRecord(data) && typeof data.error === 'string' ? data.error : `HTTP ${response.status}`)
      }
      onMessages([])
      setDraft('')
    } catch (clearError) {
      setError(format(t, 'chat.clearError', { message: errorMessage(clearError) }))
    }
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void send()
    }
  }

  const chatError = error !== null
    ? format(t, 'chat.error', { message: error })
    : loadError !== null ? format(t, 'chat.error', { message: loadError }) : null

  return (
    <>
      <button
        ref={launcherRef}
        type="button"
        className="dsho-chat-launcher"
        aria-label={t('chat.open')}
        aria-expanded={open}
        aria-controls="dsho-chat-panel"
        title={t('chat.open')}
        onClick={open ? close : onOpen}
      >
        <ChatIcon />
      </button>
      {open ? (
        <section
          id="dsho-chat-panel"
          className="dsho-chat"
          role="dialog"
          aria-label={t('chat.title')}
          aria-modal="false"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              close()
            }
          }}
        >
          <header className="dsho-chat-head">
            <h2 className="dsho-chat-title">{t('chat.title')}</h2>
            <button
              type="button"
              className="dsho-ghost"
              onClick={() => { void clear() }}
              disabled={busy || messages.length === 0}
            >
              {t('chat.clear')}
            </button>
            <button type="button" className="dsho-icon-button" aria-label={t('chat.close')} onClick={close}>
              <CloseIcon />
            </button>
          </header>
          {!ready && chatError === null ? <p className="dsho-chat-note">{t('chat.notReady')}</p> : null}
          <div ref={listRef} className="dsho-chat-messages" role="log" aria-live="polite">
            {messages.length === 0 && pending === null && !busy ? (
              <p className="dsho-chat-empty">{t('chat.empty')}</p>
            ) : null}
            {messages.map((message, index) => (
              <div
                key={`${index}-${message.role}`}
                className={`dsho-msg dsho-msg-${message.role}`}
                aria-label={message.role === 'user' ? t('chat.you') : t('chat.assistant')}
              >
                {message.text}
                {message.tools !== undefined && message.tools.length > 0 ? (
                  <div className="dsho-tools" aria-label={t('chat.tools')}>
                    {message.tools.map((tool, toolIndex) => (
                      <span key={`${toolIndex}-${tool.name}`} className={`dsho-tool${tool.ok ? '' : ' dsho-tool-fail'}`}>
                        {tool.ok ? '✓' : '✗'} {tool.name}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {pending !== null ? <div className="dsho-msg dsho-msg-user">{pending}</div> : null}
            {busy ? <div className="dsho-thinking" role="status">{t('chat.thinking')}</div> : null}
          </div>
          {chatError !== null ? <p className="dsho-chat-error" role="alert">{chatError}</p> : null}
          <form
            className="dsho-chat-composer"
            onSubmit={(event) => {
              event.preventDefault()
              void send()
            }}
          >
            <textarea
              ref={inputRef}
              className="dsho-chat-input"
              rows={1}
              value={draft}
              placeholder={t('chat.placeholder')}
              aria-label={t('chat.placeholder')}
              disabled={busy}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
            />
            <button className="dsho-send" type="submit" disabled={busy || draft.trim() === ''}>
              {busy ? t('chat.sending') : t('chat.send')}
            </button>
          </form>
        </section>
      ) : null}
    </>
  )
}

/** Always-mounted overlay: persistent iframe, with the chat inside its rectangle. */
function OutlineOverlay({ t }: { t: Translate }): React.ReactElement {
  const rect = useFrameRect()
  const [url, setUrl] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let live = true
    setLoadError(null)
    loadRemoteState().then(
      (state) => {
        if (!live) return
        setUrl(state.url)
        setMessages(state.messages)
        setReady(state.ready)
      },
      (error: unknown) => {
        if (!live) return
        setLoadError(errorMessage(error))
      },
    )
    return () => { live = false }
  }, [attempt])

  const sync = React.useCallback((): void => {
    loadRemoteState().then(
      (state) => {
        setMessages(state.messages)
        setReady(state.ready)
        setLoadError(null)
      },
      (error: unknown) => { setLoadError(errorMessage(error)) },
    )
  }, [])

  const reload = React.useCallback((): void => { setReloadKey(value => value + 1) }, [])
  const visible = rect !== null
  const frameStyle: React.CSSProperties = rect === null
    ? { display: 'none' }
    : { left: rect.left, top: rect.top, width: rect.width, height: rect.height }

  return (
    <div className="dsho-frame" style={frameStyle} aria-hidden={!visible}>
      {url !== null ? (
        <iframe
          key={reloadKey}
          src={url}
          title={t('frame.title')}
          allow="clipboard-read; clipboard-write; fullscreen"
        />
      ) : loadError !== null ? (
        <div className="dsho-frame-state">
          <span>{format(t, 'frame.error', { message: loadError })}</span>
          <button type="button" onClick={() => setAttempt(value => value + 1)}>{t('retry')}</button>
        </div>
      ) : (
        <div className="dsho-frame-state">{t('loading')}</div>
      )}
      {url !== null ? (
        <button
          type="button"
          className="dsho-reload"
          aria-label={t('reload')}
          title={t('reload')}
          onClick={reload}
        >
          <ReloadIcon />
        </button>
      ) : null}
      <OutlineChat
        t={t}
        open={open}
        onOpen={() => setOpen(true)}
        onClose={() => setOpen(false)}
        messages={messages}
        ready={ready}
        loadError={loadError}
        onMessages={setMessages}
        onSync={sync}
        onOutlineChanged={reload}
      />
    </div>
  )
}

/** Register the dictionaries, styles, sidebar row, main panel, and overlay. */
export function apply(ctx: ClientScope): void {
  const t = ctx.locale.bind(NS)

  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-outline: dictionaries')

  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.dshOutline = 'styles'
    style.textContent = CSS
    document.head.appendChild(style)
    return () => style.remove()
  }, 'dsh-outline: styles')

  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: 'outline',
    locale: NS,
  }, OutlinePanel)), 'dsh-outline: main panel')

  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: 'outline',
    // Below Linear (20) and tldraw (21).
    order: 22,
    locale: NS,
    label: () => t('panel'),
  }, OutlineIcon)), 'dsh-outline: sidebar entry')

  ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'dsh-outline.overlay',
    locale: NS,
    inject: () => ({}),
  }, OutlineOverlay)), 'dsh-outline: overlay')
}

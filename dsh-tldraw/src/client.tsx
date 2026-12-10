/**
 * tldraw browser half: one global canvas in the left sidebar, and one canvas per
 * workspace as a right-sidebar tab.
 *
 * A board is a whole tldraw snapshot kept by the Host (`/dsh-tldraw/board`), so
 * the global sheet is shared by every Session and a workspace sheet is shared by
 * every Session in that workspace. `scopeKey` is `global` or
 * `workspace:<workspaceId>`; the Host maps it to a snapshot file.
 */
import React, { useEffect, useState } from 'react'
import { Tldraw, getSnapshot, loadSnapshot, type Editor } from 'tldraw'
import tldrawCss from 'tldraw/tldraw.css?inline'

const NS = 'dshTldraw'
const API = '/dsh-tldraw/board'
const SAVE_DELAY_MS = 700

/** The narrow client services this plugin uses. */
interface ClientScope {
  effect(fn: () => void | (() => void), label?: string): () => void
  inject(deps: string[], callback: (scope: TabsScope) => void): void
  locale: {
    register(namespace: string, dictionaries: Record<string, Record<string, string>>): () => void
    bind(namespace: string): (key: string) => string
  }
  slots: {
    inject(key: string, callback: () => () => void): void
    register<P>(options: Record<string, unknown>, component: React.ComponentType<P>): () => void
  }
}

/** The scope inside `inject(['sidebarRightTabs'])`: the right Sidebar is composed. */
interface TabsScope extends ClientScope {
  sidebarRightTabs: {
    register(definition: {
      id: string
      kind: string
      title: () => string
      guide?: readonly {
        id: string
        order: number
        title: () => string
        description?: () => string
        icon?: React.ComponentType<{ size?: number }>
      }[]
    }): () => void
  }
}

/** One workspace as the sidebar's Workspace snapshot exposes it. */
interface WorkspaceRow {
  readonly workspaceId: string
  readonly sessionIds: readonly string[]
}

/** Props every slot occupant receives from the framework's Workspace adapter. */
interface WorkspaceBoardProps {
  sessionId: string
  useWorkspaces: <T>(selector: (snapshot: {
    items: readonly WorkspaceRow[]
    phase: 'pending' | 'ready'
  }) => T) => T
}

const en: Record<string, string> = {
  'panel': 'Canvas',
  'tab.title': 'Canvas',
  'guide.title': 'Workspace canvas',
  'guide.description': 'Sketch this workspace on an infinite sheet.',
  'loading': 'Loading canvas…',
  'error': 'The canvas could not load.',
  'retry': 'Retry',
  'noWorkspace': 'This session is not in a workspace, so it has no workspace canvas.',
  'saveFailed': 'Canvas not saved',
}

const zh: Record<string, string> = {
  'panel': '画布',
  'tab.title': '画布',
  'guide.title': '工作区画布',
  'guide.description': '在此工作区的无限画布上写画。',
  'loading': '正在加载画布…',
  'error': '画布加载失败。',
  'retry': '重试',
  'noWorkspace': '此会话不属于任何工作区，因此没有工作区画布。',
  'saveFailed': '画布未保存',
}

const CSS = `
.dsh-tldraw-panel { position: relative; width: 100%; height: 100%; min-height: 0; overflow: hidden; }
.dsh-tldraw-panel > .dsh-tldraw-host { position: absolute; inset: 0; }
.dsh-tldraw-note { display: flex; align-items: center; justify-content: center; gap: 8px; height: 100%; margin: 0; padding: 24px; box-sizing: border-box; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.dsh-tldraw-note button { padding: 2px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.dsh-tldraw-save { position: absolute; bottom: 12px; left: 12px; z-index: 200; padding: 4px 8px; border-radius: var(--dsw-radius-sm); background: var(--dsw-specific-menu); box-shadow: var(--dsw-elevation-panel); color: var(--dsw-alias-state-error-primary); font-size: 12px; pointer-events: none; }
`

/** Read one board; an untouched scope answers 404 and starts empty. */
async function loadBoard(scopeKey: string): Promise<unknown> {
  const response = await fetch(`${API}?scope=${encodeURIComponent(scopeKey)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`canvas ${response.status}`)
  const body = await response.json() as { snapshot?: unknown }
  return body.snapshot ?? null
}

/** Replace one board. */
async function saveBoard(scopeKey: string, snapshot: unknown): Promise<void> {
  const response = await fetch(`${API}?scope=${encodeURIComponent(scopeKey)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ snapshot }),
  })
  if (!response.ok) throw new Error(`canvas ${response.status}`)
}

/** Snapshot shape `loadSnapshot` accepts. */
type Snapshot = Parameters<typeof loadSnapshot>[1]

/**
 * Bind one editor to its board: restore the snapshot, then save user edits.
 * @param editor - mounted tldraw editor.
 * @param snapshot - stored snapshot, or null for a fresh board.
 * @param scopeKey - board identity.
 * @param onSaveFailed - reports whether the last save failed.
 * @returns the unmount cleanup, which flushes a pending save.
 */
function bindEditor(editor: Editor, snapshot: unknown, scopeKey: string, onSaveFailed: (failed: boolean) => void): () => void {
  if (snapshot !== null) {
    try {
      loadSnapshot(editor.store, snapshot as Snapshot)
    } catch {
      // An unreadable board starts empty instead of losing the whole canvas.
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = (): void => {
    timer = undefined
    void saveBoard(scopeKey, getSnapshot(editor.store)).then(() => onSaveFailed(false), () => onSaveFailed(true))
  }
  // Document scope only: panning and page switches stay out of the saved file.
  const unsubscribe = editor.store.listen(() => {
    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(flush, SAVE_DELAY_MS)
  }, { scope: 'document' })
  return () => {
    unsubscribe()
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    void saveBoard(scopeKey, getSnapshot(editor.store)).catch(() => undefined)
  }
}

/** One canvas bound to one board scope. */
function Board({ scopeKey, t }: { scopeKey: string; t: (key: string) => string }): React.ReactElement {
  const [snapshot, setSnapshot] = useState<{ value: unknown } | 'loading' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [saveFailed, setSaveFailed] = useState(false)

  useEffect(() => {
    let live = true
    setSnapshot('loading')
    loadBoard(scopeKey).then(
      (value) => { if (live) setSnapshot({ value }) },
      () => { if (live) setSnapshot('error') },
    )
    return () => { live = false }
  }, [scopeKey, attempt])

  if (snapshot === 'loading') {
    return <p className="dsh-tldraw-note">{t('loading')}</p>
  }
  if (snapshot === 'error') {
    return (
      <p className="dsh-tldraw-note">
        {t('error')}
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>{t('retry')}</button>
      </p>
    )
  }
  return (
    <div className="dsh-tldraw-panel">
      <div className="dsh-tldraw-host">
        <Tldraw key={scopeKey} onMount={(editor) => bindEditor(editor, snapshot.value, scopeKey, setSaveFailed)} />
      </div>
      {saveFailed ? <span className="dsh-tldraw-save">{t('saveFailed')}</span> : null}
    </div>
  )
}

/** The left-sidebar canvas: one sheet for the whole machine. */
function GlobalBoard({ t }: { t: (key: string) => string }): React.ReactElement {
  return <Board scopeKey="global" t={t} />
}

/** The right-sidebar canvas: the current Session's workspace sheet. */
function WorkspaceBoard({ sessionId, useWorkspaces, t }: WorkspaceBoardProps & {
  t: (key: string) => string
}): React.ReactElement {
  const workspaceId = useWorkspaces((snapshot) =>
    snapshot.items.find((workspace) => workspace.sessionIds.includes(sessionId))?.workspaceId)
  const phase = useWorkspaces((snapshot) => snapshot.phase)
  if (workspaceId === undefined && phase !== 'ready') return <p className="dsh-tldraw-note">{t('loading')}</p>
  if (workspaceId === undefined) return <p className="dsh-tldraw-note">{t('noWorkspace')}</p>
  return <Board scopeKey={`workspace:${workspaceId}`} t={t} />
}

/** A pencil on a sheet, for the sidebar row and the guide card. */
function CanvasIcon({ size = 16 }: { size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20h16" />
      <path d="M6 16l9.5-9.5a2.1 2.1 0 0 1 3 3L9 19H6v-3z" />
    </svg>
  )
}

/** Services this client half needs before it loads. */
export const inject = ['slots', 'locale']

/** Register the dictionaries, styles, and both canvases. */
export function apply(ctx: ClientScope): void {
  const t = ctx.locale.bind(NS)

  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-tldraw: dictionaries')

  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.dshTldraw = 'styles'
    style.textContent = `${tldrawCss}\n${CSS}`
    document.head.appendChild(style)
    return () => style.remove()
  }, 'dsh-tldraw: styles')

  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: 'tldraw',
    locale: NS,
  }, GlobalBoard)), 'dsh-tldraw: global canvas panel')
  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: 'tldraw',
    // Below Linear (20); this row follows it in the sidebar.
    order: 21,
    locale: NS,
    label: () => t('panel'),
  }, CanvasIcon)), 'dsh-tldraw: sidebar entry')

  // A composition without the right Sidebar keeps the panel and loses only the tab.
  ctx.inject(['sidebarRightTabs'], (scope) => {
    scope.effect(() => scope.sidebarRightTabs.register({
      id: 'dsh-tldraw/workspace',
      kind: 'tldraw',
      title: () => t('tab.title'),
      guide: [{
        id: 'workspace',
        order: 20,
        title: () => t('guide.title'),
        description: () => t('guide.description'),
        icon: CanvasIcon,
      }],
    }), 'dsh-tldraw: workspace tab type')
    scope.effect(() => scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
      name: 'sidebar.right.pane.tab',
      key: 'dsh-tldraw/workspace',
      locale: NS,
    }, WorkspaceBoard)), 'dsh-tldraw: workspace tab body')
  })
}

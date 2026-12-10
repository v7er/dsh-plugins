/**
 * dsh-workspace client half: the Git split with its editor tabs and the
 * git-bug issue tracker, moved out of dsh-enhance.
 */
import React from 'react'
import { en, zh } from './dictionaries'
import { GitSplit } from './git-view'
import { apply as applyBoard, inject as boardInject } from './board-client'

const NS = 'dshWorkspace'
/** Re-check a Session folder for Git while a new project may still be running `git init`. */
const GIT_REPO_RETRY_MS = 2000
const GIT_REPO_RETRIES = 5

export const inject = ['slots', 'locale', 'uiWorkspace', 'workspaces', 'sessions', 'sidebarRight', 'shortcuts']


/** Settings page: one switch, plus a note about the editor tabs. */
function SettingsPage({ t }: { t: (key: string) => string }): React.ReactElement {
  const [config, setConfig] = React.useState<Record<string, any> | null>(null)
  const [saving, setSaving] = React.useState(false)
  React.useEffect(() => {
    void fetch('/dsh-workspace/config')
      .then((response) => response.json())
      .then((data) => setConfig(data !== null && typeof data === 'object' ? data : {}))
      .catch(() => setConfig({}))
  }, [])
  const toggle = (key: string) => {
    const next = { ...config, [key]: config?.[key] !== true }
    setConfig(next)
    setSaving(true)
    void fetch('/dsh-workspace/config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(next),
    }).finally(() => setSaving(false))
  }
  const h: any = React.createElement
  if (config === null) {
    return h('div', { style: { padding: '16px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, t('settings.loading'))
  }
  const rows: Array<[string, string, string]> = [['gitSplit', t('settings.gitSplit'), t('settings.gitSplitHint')]]
  return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', padding: '16px' } },
    h('h2', { style: { margin: '0 0 8px', fontSize: '16px', fontWeight: 600 } }, t('settings.title')),
    ...rows.map(([key, label, hint]) => h('div', {
      key,
      style: { display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 0', borderBottom: '1px solid var(--dsw-alias-border-l2)' },
    },
    h('div', { style: { flex: 1, minWidth: 0 } },
      h('div', { style: { fontSize: '13px' } }, label),
      h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, hint)),
    h('button', {
      type: 'button',
      role: 'switch',
      'aria-checked': config[key] === true,
      'aria-label': label,
      disabled: saving,
      onClick: () => toggle(key),
      style: {
        position: 'relative', width: '36px', height: '20px', flex: 'none', border: 'none', borderRadius: '10px',
        background: config[key] === true ? 'var(--dsw-alias-state-business-primary)' : 'var(--dsw-alias-border-l3)',
        cursor: 'pointer', padding: 0,
      },
    }, h('span', {
      style: {
        position: 'absolute', top: '2px', left: config[key] === true ? '18px' : '2px', width: '16px', height: '16px',
        borderRadius: '50%', background: '#fff', transition: 'left 0.15s',
      },
    })))),
    h('div', { style: { marginTop: '8px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, t('settings.reload')))
}

export function apply(ctx: any): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-workspace: dictionaries')

  ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'dsh-workspace',
    order: 51,
    label: () => ctx.locale.bind(NS)('settings.title'),
    locale: NS,
  }, SettingsPage)), 'dsh-workspace: settings')

  const registerSplit = (): void => {
    // Own the conversation shell only while the focused Session sits in a
    // Git repository; shadowing at a lower priority restores it otherwise.
    ctx.effect(() => {
      let dispose: (() => void) | null = null
      let checkedCwd: string | null = null
      let present = false
      let token = 0
      let retry: ReturnType<typeof setTimeout> | null = null
      let tries = 0
      const sync = () => {
        const state = ctx.sessions.list.getSnapshot()
        if (state === null || typeof state !== 'object' || state.phase !== 'ready') return
        const current = (Object.values(state.byId ?? {}) as any[])
          .find((session) => (session?.retainedBy?.mainView ?? 0) > 0)
        // A global panel unmounts the conversation: keep the last answer
        // instead of tearing the split down and rebuilding it on return.
        if (current === undefined) {
          if ((state.ids?.length ?? 0) === 0) {
            token += 1
            checkedCwd = ''
            present = false
            if (dispose !== null) {
              dispose()
              dispose = null
            }
          }
          return
        }
        const cwd = typeof current?.cwd === 'string' ? current.cwd : ''
        if (cwd === checkedCwd) return
        checkedCwd = cwd
        tries = 0
        const mine = ++token
        const settle = (found: boolean) => {
          if (mine !== token || found === present) return
          present = found
          if (found) {
            if (dispose === null) {
              dispose = ctx.slots.inject('main.conversation', () => ctx.slots.register({
                name: 'main.conversation',
                priority: -1,
                locale: NS,
                inject: () => ({
                  // The split draws the View tabs itself; the shipped header
                  // slot belongs to the shell entry this one shadows.
                  views: (ctx.slots.entries?.('conversation.view') ?? [])
                    .filter((entry: any) => typeof entry.options.id === 'string')
                    .map((entry: any) => ({ id: entry.options.id, label: entry.options.label ?? entry.options.id })),
                  onToggleSidebar: () => {
                    if (ctx.sidebarRight === null) return
                    try {
                      ctx.sidebarRight.toggleExpanded()
                    } catch {
                      // No on-screen Session owns a surface yet; nothing to toggle.
                    }
                  },
                  isSidebarOpen: () => ctx.sidebarRight?.isExpanded() === true,
                  onOpenSession: (id: string) => {
                    try {
                      ctx.uiWorkspace?.openSession(id)
                    } catch {
                      // No workspace service in this composition.
                    }
                  },
                  onEditorKeys: (captured: boolean) => {
                    try {
                      void Promise.resolve(ctx.shortcuts?.recording?.(captured)).catch(() => {})
                    } catch {
                      // No shortcut service in this composition.
                    }
                  },
                }),
              }, GitSplit))
            }
          } else if (dispose !== null) {
            dispose()
            dispose = null
          }
        }
        if (cwd === '') {
          settle(false)
          return
        }
        void fetch('/dsh-workspace/git?op=repo&cwd=' + encodeURIComponent(cwd))
          .then((response) => response.json())
          .then((data) => {
            const found = typeof data?.root === 'string'
            settle(found)
            // A new project can run `git init` just after its Session
            // starts. Re-check instead of hiding the split for good.
            if (!found && mine === token && tries < GIT_REPO_RETRIES) {
              tries += 1
              if (retry !== null) clearTimeout(retry)
              retry = setTimeout(() => {
                retry = null
                checkedCwd = null
                sync()
              }, GIT_REPO_RETRY_MS)
            }
          })
          .catch(() => {
            checkedCwd = null
            settle(false)
          })
      }
      sync()
      const off = ctx.sessions.list.subscribe(sync)
      return () => {
        off()
        if (retry !== null) clearTimeout(retry)
        if (dispose !== null) dispose()
      }
    }, 'dsh-workspace: git split')
  }

  void fetch('/dsh-workspace/config')
    .then((response) => response.json())
    .catch(() => ({}))
    .then((config) => {
      if (config === null || typeof config !== 'object' || config.gitSplit !== false) registerSplit()
    })

  applyBoard(ctx)
}

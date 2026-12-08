/**
 * Obsidian browser half: a sidebar entry after Linear, an embedded web vault in
 * the right sidebar, and the launcher card that opens the desktop app.
 *
 * The Host owns the vault index and the launch; this module renders and posts.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-obsidiant',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dshObsidiant'
    const TAB_ID = '@local/dsh-obsidiant'
    const API = '/dsh-obsidiant'

    const en = {
      'panel': 'Obsidian',
      'title': 'Obsidian',
      'guide': 'Your vault, or the desktop app on this Mac.',
      'vault': 'Vault: {vault}',
      'noVault': 'No vault found yet. Open Obsidian once to create one.',
      'open': 'Open Obsidian',
      'opening': 'Opening…',
      'opened': 'Opened on your desktop.',
      'missing': 'Obsidian is not installed in /Applications.',
      'checking': 'Checking…',
      'openInBrowser': 'Open in browser',
      'openDesktop': 'Open on desktop',
      'failed': 'Could not open Obsidian.',
    }

    const zh = {
      'panel': 'Obsidian',
      'title': 'Obsidian',
      'guide': '你的仓库，或这台 Mac 上的桌面应用。',
      'vault': '仓库：{vault}',
      'noVault': '还没有仓库。打开一次 Obsidian 创建它。',
      'open': '打开 Obsidian',
      'opening': '正在打开…',
      'opened': '已在桌面打开。',
      'missing': 'Obsidian 没有安装在 /Applications。',
      'checking': '检查中…',
      'openInBrowser': '在浏览器中打开',
      'openDesktop': '在桌面打开',
      'failed': '无法打开 Obsidian。',
    }

    const CSS = `
      .dsho-pane { display: flex; flex-direction: column; gap: 16px; height: 100%; min-height: 0; padding: 16px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; }
      .dsho-center { align-items: center; justify-content: center; }
      .dsho-card { display: flex; flex-direction: column; align-items: center; gap: 12px; max-width: 360px; padding: 24px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); text-align: center; }
      .dsho-name { font-size: 16px; font-weight: 600; line-height: 24px; }
      .dsho-meta { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
      .dsho-note { font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-success-primary); }
      .dsho-error { font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary); }
      .dsho-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 32px; padding: 0 16px; border: 1px solid transparent; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-label-primary-inverted); font: inherit; font-size: 13px; font-weight: 600; line-height: 20px; cursor: pointer; }
      .dsho-btn:hover:not(:disabled) { filter: brightness(1.06); }
      .dsho-btn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
      .dsho-btn:disabled { opacity: .6; cursor: not-allowed; }
      .dsho-head { display: flex; align-items: center; gap: 8px; min-height: 32px; flex: none; }
      .dsho-title { font-size: 13px; font-weight: 600; line-height: 20px; }
      .dsho-vault { margin-left: auto; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
      .dsho-frame { flex: 1; width: 100%; min-height: 0; border: none; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); }
      .dsho-link { font-size: 12px; line-height: 18px; color: var(--dsw-alias-link); }
      .dsho-chip { min-height: 24px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; line-height: 16px; cursor: pointer; }
      .dsho-chip:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsho-chip:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
      .dsho-glyph { color: var(--dsw-alias-label-secondary); }
    `

    function ObsidianIcon({ size }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M12 2.5 19 8l-3 12H8L5 8Z' }),
      h('path', { d: 'M12 2.5 10 10 5 8 M10 10 16 20 M10 10 19 8' }))
    }

    function ObsidianPane({ t, autoOpen }) {
      const [status, setStatus] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [opened, setOpened] = React.useState(false)
      const autoOpened = React.useRef(false)

      const refresh = React.useCallback(() => {
        void fetch(API + '/status')
          .then((response) => response.json())
          .then((data) => {
            if (data !== null && typeof data === 'object') setStatus(data)
          })
          .catch((failure) => setError(String(failure)))
      }, [])

      const open = React.useCallback(async () => {
        setBusy(true)
        setError(null)
        try {
          const response = await fetch(API + '/open', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
          const data = await response.json()
          if (!response.ok) throw new Error(data.error ?? t('failed'))
          setOpened(true)
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setBusy(false)
        }
      }, [t])

      React.useEffect(() => { refresh() }, [refresh])

      // The sidebar entry is the launcher: opening its panel opens the app,
      // unless a web vault is configured and the panel already embeds it.
      React.useEffect(() => {
        if (autoOpen !== true || status === null || status.url !== '' || autoOpened.current) return
        autoOpened.current = true
        void open()
      }, [autoOpen, status, open])

      if (status === null) {
        return h('div', { className: 'dsho-pane dsho-center' },
          h('div', { className: 'dsho-meta' }, error ?? t('checking')))
      }

      if (typeof status.url === 'string' && status.url !== '') {
        return h('div', { className: 'dsho-pane' },
          h('div', { className: 'dsho-head' },
            h('span', { className: 'dsho-glyph' }, h(ObsidianIcon, { size: 16 })),
            h('span', { className: 'dsho-title' }, t('title')),
            typeof status.vault === 'string' && status.vault !== ''
              ? h('span', { className: 'dsho-vault', title: status.vault }, status.vault)
              : null,
            h('button', {
              type: 'button',
              className: 'dsho-chip',
              disabled: busy,
              onClick: () => { void open() },
            }, t('openDesktop')),
            h('a', {
              className: 'dsho-link',
              href: status.url,
              target: '_blank',
              rel: 'noreferrer',
            }, t('openInBrowser'))),
          error !== null ? h('div', { className: 'dsho-error', role: 'alert' }, error) : null,
          h('iframe', {
            className: 'dsho-frame',
            src: status.url,
            title: t('title'),
            allow: 'clipboard-read; clipboard-write; fullscreen',
          }))
      }

      return h('div', { className: 'dsho-pane dsho-center' },
        h('div', { className: 'dsho-card' },
          h('span', { className: 'dsho-glyph' }, h(ObsidianIcon, { size: 36 })),
          h('div', { className: 'dsho-name' }, t('title')),
          h('div', { className: 'dsho-meta' },
            typeof status.vault === 'string' && status.vault !== ''
              ? t('vault').replace('{vault}', status.vault)
              : t('noVault')),
          h('button', {
            type: 'button',
            className: 'dsho-btn',
            disabled: busy || status.app !== true,
            onClick: () => { void open() },
          }, busy ? t('opening') : t('open')),
          opened ? h('div', { className: 'dsho-note' }, t('opened')) : null,
          status.app !== true ? h('div', { className: 'dsho-error' }, t('missing')) : null,
          error !== null ? h('div', { className: 'dsho-error', role: 'alert' }, error) : null))
    }

    function MainBody(props) {
      return h(ObsidianPane, { t: props.t, autoOpen: true })
    }

    function TabBody(props) {
      return h(ObsidianPane, { t: props.t })
    }

    function apply(ctx) {
      const t = ctx.locale.bind(NS)

      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-obsidiant: dictionaries')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.dshObsidiant = 'pane'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'dsh-obsidiant: styles')

      ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: 'obsidiant',
        locale: NS,
      }, MainBody)), 'dsh-obsidiant: obsidian panel')

      ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: 'obsidiant',
        order: 25,
        locale: NS,
        label: () => t('panel'),
      }, ObsidianIcon)), 'dsh-obsidiant: sidebar entry')

      ctx.inject(['sidebarRightTabs'], (scope) => {
        scope.effect(() => scope.sidebarRightTabs.register({
          id: TAB_ID,
          kind: 'obsidiant',
          multiple: false,
          keepMounted: true,
          title: () => t('title'),
          guide: [{
            id: 'obsidiant',
            order: 30,
            title: () => t('title'),
            description: () => t('guide'),
          }],
        }), 'dsh-obsidiant: rightbar tab type')

        scope.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
        }, TabBody)), 'dsh-obsidiant: rightbar tab body')
      })
    }

    return { inject: ['slots', 'locale'], apply }
  },
})

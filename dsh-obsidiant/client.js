/**
 * Obsidian browser half: a sidebar entry after Linear and a right-sidebar tab
 * that stream the containerized app through noVNC. The Host owns Docker; this
 * module iframes the URL it returns.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-obsidiant',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dshObsidiant'
    const TAB_ID = '@local/dsh-obsidiant'
    const API = '/dsh-obsidiant'
    const IMAGE = 'dsh-obsidian:1.15.1'

    const en = {
      'panel': 'Obsidian',
      'title': 'Obsidian',
      'guide': 'Your vault, streamed into the right sidebar.',
      'vault': 'Vault: {vault}',
      'noVault': 'No vault found. Open Obsidian once on this Mac to register one.',
      'start': 'Start Obsidian',
      'starting': 'Starting…',
      'stop': 'Stop',
      'noDocker': 'Docker is not running. Start OrbStack or Docker Desktop, then retry.',
      'noImage': 'Image {image} is missing. Build it once: docker build -t {image} on the plugin docker folder.',
      'stale': 'The Obsidian Host half is outdated. Reload the plugin or restart DSH once.',
      'checking': 'Checking…',
      'retry': 'Retry',
      'refresh': 'Refresh the stream',
      'openInBrowser': 'Open in browser',
      'webVault': 'Web vault',
    }

    const zh = {
      'panel': 'Obsidian',
      'title': 'Obsidian',
      'guide': '你的仓库，通过右侧栏串流显示。',
      'vault': '仓库：{vault}',
      'noVault': '没有找到仓库。先在这台 Mac 上打开一次 Obsidian。',
      'start': '启动 Obsidian',
      'starting': '启动中…',
      'stop': '停止',
      'noDocker': 'Docker 没有运行。启动 OrbStack 或 Docker Desktop 后重试。',
      'noImage': '镜像 {image} 不存在。先在插件 docker 目录执行：docker build -t {image} .',
      'stale': 'Obsidian 的主进程部分已过期。重新加载插件，或重启一次 DSH。',
      'checking': '检查中…',
      'retry': '重试',
      'refresh': '刷新画面',
      'openInBrowser': '在浏览器中打开',
      'webVault': '网页仓库',
    }

    const CSS = `
      .dsho-pane { display: flex; flex-direction: column; gap: 16px; height: 100%; min-height: 0; padding: 16px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; }
      .dsho-center { align-items: center; justify-content: center; }
      .dsho-card { display: flex; flex-direction: column; align-items: center; gap: 12px; max-width: 360px; padding: 24px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); text-align: center; }
      .dsho-name { font-size: 16px; font-weight: 600; line-height: 24px; }
      .dsho-meta { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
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
      .dsho-chip:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsho-chip:disabled { opacity: .6; cursor: not-allowed; }
      .dsho-chip:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
      .dsho-glyph { color: var(--dsw-alias-label-secondary); }
      .dsho-actions { display: flex; align-items: center; gap: 8px; }
    `

    // Read a JSON body without assuming one: a missing route answers with an
    // empty body, and the raw JSON parse error hides the real cause.
    async function readJson(response) {
      const text = await response.text()
      let data = null
      try {
        data = text === '' ? null : JSON.parse(text)
      } catch {
        data = null
      }
      if (!response.ok) throw new Error(data !== null && typeof data.error === 'string' ? data.error : `HTTP ${response.status}`)
      if (data === null || typeof data !== 'object') throw new Error('Empty response')
      return data
    }

    function ObsidianIcon({ size }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M12 2.5 19 8l-3 12H8L5 8Z' }),
      h('path', { d: 'M12 2.5 10 10 5 8 M10 10 16 20 M10 10 19 8' }))
    }

    function ObsidianPane({ t, autoOpen = true }) {
      const [status, setStatus] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [nonce, setNonce] = React.useState(0)
      const autoStarted = React.useRef(false)

      const refresh = React.useCallback(async () => {
        try {
          const data = await readJson(await fetch(API + '/status'))
          if (typeof data.docker !== 'boolean') throw new Error(t('stale'))
          setStatus(data)
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      }, [t])

      // Reload the noVNC frame and re-read the Host state without touching DSH.
      const retry = React.useCallback(async () => {
        setError(null)
        setNonce((value) => value + 1)
        await refresh()
      }, [refresh])

      const call = React.useCallback(async (action) => {
        setBusy(true)
        setError(null)
        try {
          const response = await fetch(API + '/' + action, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
          await readJson(response)
          await refresh()
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setBusy(false)
        }
      }, [refresh, t])

      React.useEffect(() => { void refresh() }, [refresh])

      // The sidebar entry is the launcher: opening its panel starts the stream
      // unless one is already up or a web vault replaced it.
      React.useEffect(() => {
        if (autoOpen !== true || status === null || status.mode !== 'vnc') return
        if (status.url !== '' || autoStarted.current) return
        autoStarted.current = true
        void call('start')
      }, [autoOpen, status, call])

      if (status === null) {
        return h('div', { className: 'dsho-pane dsho-center' },
          h('div', { className: 'dsho-card' },
            h('span', { className: 'dsho-glyph' }, h(ObsidianIcon, { size: 36 })),
            h('div', { className: 'dsho-name' }, t('title')),
            h('div', { className: error === null ? 'dsho-meta' : 'dsho-error', role: error === null ? undefined : 'alert' },
              error ?? t('checking')),
            h('button', {
              type: 'button',
              className: 'dsho-chip',
              onClick: () => { void retry() },
            }, t('retry'))))
      }

      const vaultName = status.vault !== null && typeof status.vault === 'object' ? status.vault.name : ''

      if (typeof status.url === 'string' && status.url !== '') {
        return h('div', { className: 'dsho-pane' },
          h('div', { className: 'dsho-head' },
            h('span', { className: 'dsho-glyph' }, h(ObsidianIcon, { size: 16 })),
            h('span', { className: 'dsho-title' }, t('title')),
            vaultName !== '' ? h('span', { className: 'dsho-vault', title: vaultName }, vaultName) : null,
            h('button', {
              type: 'button',
              className: 'dsho-chip',
              title: t('refresh'),
              'aria-label': t('refresh'),
              disabled: busy,
              onClick: () => { void retry() },
            }, '↻'),
            status.mode === 'vnc'
              ? h('button', {
                type: 'button',
                className: 'dsho-chip',
                disabled: busy,
                onClick: () => { void call('stop') },
              }, t('stop'))
              : null,
            h('a', {
              className: 'dsho-link',
              href: status.url,
              target: '_blank',
              rel: 'noreferrer',
            }, t('openInBrowser'))),
          error !== null ? h('div', { className: 'dsho-error', role: 'alert' }, error) : null,
          h('iframe', {
            key: 'frame-' + nonce,
            className: 'dsho-frame',
            src: status.url,
            title: t('title'),
            allow: 'clipboard-read; clipboard-write; fullscreen',
          }))
      }

      const reason = error !== null
        ? error
        : status.docker !== true ? t('noDocker')
          : status.image !== true ? t('noImage').replaceAll('{image}', IMAGE)
            : status.vault === null ? t('noVault')
              : null

      return h('div', { className: 'dsho-pane dsho-center' },
        h('div', { className: 'dsho-card' },
          h('span', { className: 'dsho-glyph' }, h(ObsidianIcon, { size: 36 })),
          h('div', { className: 'dsho-name' }, t('title')),
          vaultName !== ''
            ? h('div', { className: 'dsho-meta' }, t('vault').replace('{vault}', vaultName))
            : null,
          reason !== null ? h('div', { className: 'dsho-error', role: 'alert' }, reason) : null,
          h('div', { className: 'dsho-actions' },
            h('button', {
              type: 'button',
              className: 'dsho-btn',
              disabled: busy,
              onClick: () => { void call('start') },
            }, busy ? t('starting') : t('start')),
            h('button', {
              type: 'button',
              className: 'dsho-chip',
              disabled: busy,
              onClick: () => { void retry() },
            }, t('retry')))))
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
      }, ObsidianPane)), 'dsh-obsidiant: obsidian panel')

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
        }, ObsidianPane)), 'dsh-obsidiant: rightbar tab body')
      })
    }

    return { inject: ['slots', 'locale'], apply }
  },
})

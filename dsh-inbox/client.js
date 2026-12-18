/**
 * Inbox panel: a sidebar entry above Plugins and a full view in the main
 * area that lists inbox messages and runs their actions.
 *
 * The Host owns the list and the meaning of every action; this module only
 * renders and posts.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-inbox',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dshInbox'
    const API = '/dsh-inbox'
    const POLL_MS = 5000
    let layout = null

    const en = {
      'meta.title': 'Inbox',
      'meta.description': 'A sidebar entry and panel that list messages plugins send to the inbox, with their actions.',
      'panel': 'Inbox',
      'title': 'Inbox',
      'clear': 'Nothing unread',
      'empty': 'Inbox is empty',
      'markAll': 'Mark all read',
      'dismiss': 'Dismiss',
      'confirm': 'Confirm',
      'choose': 'Choose workspace',
      'error': 'The action failed.',
      'unread': '{count} unread',
    }

    const zh = {
      'meta.title': '收件箱',
      'meta.description': '侧边栏入口和主区域面板，列出插件发送的消息及其操作。',
      'panel': '收件箱',
      'title': '收件箱',
      'clear': '没有未读消息',
      'empty': '收件箱为空',
      'markAll': '全部标为已读',
      'dismiss': '关闭',
      'confirm': '确认',
      'choose': '选择工作区',
      'error': '操作失败。',
      'unread': '{count} 条未读',
    }

    const CSS = `
.dshn-page { display: flex; flex-direction: column; height: 100%; min-height: 0; width: 100%; max-width: 960px; margin: 0 auto; padding: 20px 24px; box-sizing: border-box; gap: 12px; overflow: hidden; }
.dshn-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.dshn-heading { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dshn-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dshn-meta { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshn-spacer { flex: 1; }
.dshn-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 28px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; line-height: 16px; cursor: pointer; white-space: nowrap; }
.dshn-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshn-btn:active { background: var(--dsw-alias-interactive-bg-active); }
.dshn-btn.primary { background: var(--dsw-alias-state-success-primary); border-color: transparent; color: var(--dsw-alias-label-primary-inverted); }
.dshn-btn.primary:hover { opacity: 0.9; }
.dshn-btn:disabled { opacity: 0.5; cursor: default; }
.dshn-error { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary); }
.dshn-list { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; padding-bottom: 8px; }
.dshn-empty { margin: 8px 4px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshn-item {
  display: flex; flex-direction: column; gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
}
.dshn-item-head { display: flex; align-items: flex-start; gap: 6px; }
.dshn-dot { flex: none; width: 6px; height: 6px; margin-top: 6px; border-radius: 9999px; background: var(--dsw-alias-state-success-primary); }
.dshn-item-title { flex: 1; min-width: 0; font-size: 13px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.dshn-x { flex: none; border: none; background: transparent; color: var(--dsw-alias-label-tertiary); font-size: 14px; line-height: 18px; cursor: pointer; padding: 0 2px; border-radius: var(--dsw-radius-xs); }
.dshn-x:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.dshn-item-body { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.dshn-actions, .dshn-choice { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 2px; }
.dshn-select { flex: 1; min-width: 0; height: 28px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; padding: 0 6px; }
.dshn-btn:focus-visible, .dshn-x:focus-visible, .dshn-select:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px;
}
`

    function InboxIcon({ size = 18 }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('path', { d: 'M22 12h-6l-2 3h-4l-2-3H2' }),
      h('path', { d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' }))
    }

    function useInbox(t) {
      const [items, setItems] = React.useState([])
      const [unread, setUnread] = React.useState(0)
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [choice, setChoice] = React.useState({})

      const refresh = React.useCallback(() => {
        fetch(`${API}/list`)
          .then(response => (response.ok ? response.json() : null))
          .then((payload) => {
            if (payload === null || typeof payload !== 'object') return
            setItems(Array.isArray(payload.items) ? payload.items : [])
            setUnread(Number(payload.unread) || 0)
          })
          .catch(() => {})
      }, [])

      React.useEffect(() => {
        refresh()
        const timer = setInterval(refresh, POLL_MS)
        return () => clearInterval(timer)
      }, [refresh])

      const post = async (body) => {
        setBusy(true)
        setError('')
        try {
          const response = await fetch(`${API}/act`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          })
          const payload = await response.json()
          if (payload.ok !== true) setError(payload.error || t('error'))
          else if (typeof payload.result?.panel === 'string') layout?.selectPanel(payload.result.panel)
          refresh()
          return payload
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
          return { ok: false }
        } finally {
          setBusy(false)
        }
      }

      return { items, unread, busy, error, choice, setChoice, post }
    }

    function InboxPage({ t }) {
      const inbound = useInbox(t)
      const { items, unread, busy, error, choice, post } = inbound

      return h('div', { className: 'dshn-page', 'aria-label': t('title') },
        h('div', { className: 'dshn-head' },
          h('div', { className: 'dshn-heading' },
            h('h1', { className: 'dshn-title' }, t('title')),
            h('span', { className: 'dshn-meta', role: 'status' },
              unread > 0 ? t('unread', { count: unread }) : t('clear'))),
          h('span', { className: 'dshn-spacer' }),
          items.length > 0
            ? h('button', {
              type: 'button',
              className: 'dshn-btn',
              disabled: busy,
              onClick: () => { void post({ op: 'readAll' }) },
            }, t('markAll'))
            : null),
        error === '' ? null : h('p', { className: 'dshn-error', role: 'alert' }, error),
        h('div', { className: 'dshn-list' },
          items.length === 0
            ? h('p', { className: 'dshn-empty' }, t('empty'))
            : items.map(item => h('div', {
              key: item.id,
              className: item.read === true ? 'dshn-item' : 'dshn-item dshn-unread',
            },
            h('div', { className: 'dshn-item-head' },
              item.read === true ? null : h('span', { className: 'dshn-dot', 'aria-hidden': true }),
              h('span', { className: 'dshn-item-title' }, item.title),
              h('button', {
                type: 'button',
                className: 'dshn-x',
                'aria-label': t('dismiss'),
                title: t('dismiss'),
                onClick: () => { void post({ op: 'dismiss', id: item.id }) },
              }, '\u00d7')),
            item.body === '' ? null : h('p', { className: 'dshn-item-body' }, item.body),
            Array.isArray(item.options) && item.options.length > 0
              ? h('div', { className: 'dshn-choice' },
                h('select', {
                  className: 'dshn-select',
                  'aria-label': t('choose'),
                  value: choice[item.id] ?? item.options[0].value,
                  onChange: event => inbound.setChoice(current => ({ ...current, [item.id]: event.target.value })),
                }, item.options.map(option => h('option', { key: option.value, value: option.value }, option.label))),
                h('button', {
                  type: 'button',
                  className: 'dshn-btn primary',
                  disabled: busy,
                  onClick: () => {
                    void post({
                      id: item.id,
                      actionId: 'choose',
                      value: choice[item.id] ?? item.options[0].value,
                    })
                  },
                }, item.confirmLabel || t('confirm')))
              : null,
            Array.isArray(item.actions) && item.actions.length > 0
              ? h('div', { className: 'dshn-actions' }, item.actions.map(action => h('button', {
                key: action.id,
                type: 'button',
                className: 'dshn-btn',
                disabled: busy,
                onClick: () => { void post({ id: item.id, actionId: action.id }) },
              }, action.label)))
              : null))))
    }

    function apply(ctx) {
      layout = ctx.layout
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-inbox: dictionaries')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.dshInbox = 'panel'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'dsh-inbox: styles')

      ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: 'inbox',
        locale: NS,
      }, InboxPage)), 'dsh-inbox: inbox panel')

      ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: 'inbox',
        // Plugins is order 0, so this row sits above it.
        order: -10,
        locale: NS,
        label: () => ctx.locale.bind(NS)('panel'),
      }, InboxIcon)), 'dsh-inbox: sidebar entry')
    }

    return { inject: ['slots', 'locale', 'layout'], apply }
  },
})

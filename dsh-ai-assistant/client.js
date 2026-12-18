/**
 * AI Assistant browser half: the chatbox window and its launcher, stacked next
 * to the Voicing launcher.
 *
 * The Host owns the schedule, the chat log, and TASKS.md. This module only
 * renders what the Host last reported and posts new messages back.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-ai-assistant',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dshAssistant'
    const API = '/dsh-ai-assistant'
    const READ_KEY = 'dsh-assistant:seen-at'
    const POLL_OPEN_MS = 5000
    const POLL_CLOSED_MS = 20000

    const en = {
      'meta.title': 'AI Assistant',
      'meta.description': 'A project-manager teammate that wakes on a schedule, reads your tasks and chat, and writes back in a floating chatbox.',
      'launch': 'Assistant',
      'title': 'AI Assistant',
      'window.collapse': 'Collapse',
      'window.expand': 'Expand',
      'window.close': 'Close assistant window',
      'window.tasks': 'Tasks',
      'window.chat': 'Chat',
      'empty.title': 'Your teammate is asleep',
      'empty.body': 'A schedule wakes it three times a weekday. It reads TASKS.md and this chat, then writes back. Start the check-ins to bring it to life.',
      'empty.armed': 'No messages yet. It writes here at each check-in.',
      'tasks.hint': 'Goals, tasks, deadlines. The assistant reads this before every check-in.',
      'tasks.save': 'Save',
      'tasks.cancel': 'Back to chat',
      'tasks.saved': 'Tasks saved.',
      'clear': 'Clear chat',
      'cleared': 'Chat cleared.',
      'arm': 'Start check-ins',
      'arming': 'Arming…',
      'send': 'Send',
      'placeholder': 'Leave a note for the next check-in…',
      'queued': 'Queued. The assistant reads this at its next check-in.',
      'state.off': 'Off',
      'state.available': 'Available',
      'state.queued': 'Queued',
      'state.working': 'Working',
      'state.error': 'Offline',
      'wake': 'Wake now',
      'waking': 'Waking…',
      'notice.wake': 'Waking the assistant…',
      'wake.error': 'Could not wake the assistant: {message}',
      'error': 'Cannot reach the assistant service.',
      'error.arm': 'Could not start the check-ins: {message}',
      'error.save': 'Could not save the tasks: {message}',
    }

    const zh = {
      'meta.title': 'AI 助手',
      'meta.description': '一个项目经理式队友：按计划唤醒，读取任务与聊天，然后在浮动聊天框中回你。',
      'launch': '助手',
      'title': 'AI 助手',
      'window.collapse': '收起',
      'window.expand': '展开',
      'window.close': '关闭助手窗口',
      'window.tasks': '任务',
      'window.chat': '聊天',
      'empty.title': '队友正在睡觉',
      'empty.body': '每个工作日它会按计划醒来三次，读取 TASKS.md 和本聊天，然后回复。启动签到让它开始工作。',
      'empty.armed': '还没有消息。每次签到后它都会写在这里。',
      'tasks.hint': '目标、任务、截止时间。助手每次签到前都会读取这里。',
      'tasks.save': '保存',
      'tasks.cancel': '返回聊天',
      'tasks.saved': '任务已保存。',
      'clear': '清空聊天',
      'cleared': '聊天已清空。',
      'arm': '启动签到',
      'arming': '正在安排…',
      'send': '发送',
      'placeholder': '给下次签到留个话…',
      'queued': '已排队。助手会在下次签到时读到。',
      'state.off': '未开启',
      'state.available': '在线',
      'state.queued': '待读取',
      'state.working': '处理中',
      'state.error': '离线',
      'wake': '立即唤醒',
      'waking': '唤醒中…',
      'notice.wake': '正在唤醒助手…',
      'wake.error': '无法唤醒助手：{message}',
      'error': '无法连接助手服务。',
      'error.arm': '无法启动签到：{message}',
      'error.save': '无法保存任务：{message}',
    }

    const CSS = `
.dsha-launch {
  position: fixed;
  right: 16px;
  bottom: 60px;
  z-index: 30;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px 0 10px;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary-inverted);
  background: var(--dsw-alias-state-success-primary);
  border: 1px solid transparent;
  border-radius: 9999px;
  box-shadow: var(--dsw-elevation-panel);
  cursor: pointer;
}
.dsha-launch:hover { filter: brightness(1.05); }
.dsha-launch:active { filter: brightness(.95); }
.dsha-launch:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.dsha-launch svg { display: block; }
.dsha-unread {
  width: 7px;
  height: 7px;
  border-radius: 9999px;
  background: var(--dsw-alias-label-primary-inverted);
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--dsw-alias-state-success-primary) 45%, transparent);
}
.dsha-win {
  position: fixed;
  right: 16px;
  bottom: 60px;
  width: 380px;
  max-width: calc(100vw - 32px);
  max-height: min(560px, calc(100vh - 76px));
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--dsw-alias-bg-layer-3);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-shadow: var(--dsw-elevation-prominent);
  z-index: 31;
  overflow: hidden;
}
.dsha-win[data-collapsed="true"] { height: auto; }
.dsha-head {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 8px 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  flex: none;
}
.dsha-title {
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  margin: 0;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsha-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: var(--dsw-alias-state-idle-primary);
}
.dsha-dot[data-state="available"] { background: var(--dsw-alias-state-success-primary); }
.dsha-dot[data-state="queued"] { background: var(--dsw-alias-state-warn-primary); }
.dsha-dot[data-state="working"] {
  background: var(--dsw-alias-state-business-primary);
  animation: dsha-pulse 900ms ease-in-out infinite;
}
.dsha-dot[data-state="off"] { background: var(--dsw-alias-state-idle-primary); }
.dsha-dot[data-state="error"] { background: var(--dsw-alias-state-error-primary); }
@keyframes dsha-pulse {
  0%, 100% { opacity: .4; }
  50% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .dsha-dot[data-state="working"] { animation: none; }
}
.dsha-btn {
  height: 28px;
  min-width: 28px;
  padding: 0 8px;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
}
.dsha-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsha-btn:active { background: var(--dsw-alias-interactive-bg-active); }
.dsha-btn:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.dsha-btn:disabled { opacity: .6; cursor: default; }
.dsha-btn[data-tone="ghost"] { background: transparent; border-color: transparent; }
.dsha-btn[data-tone="ghost"][data-active="true"] { background: var(--dsw-alias-interactive-bg-active); }
.dsha-btn[data-tone="primary"] {
  color: var(--dsw-alias-label-primary-inverted);
  background: var(--dsw-alias-state-success-primary);
  border-color: transparent;
}
.dsha-head .dsha-btn { flex: none; }
.dsha-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dsha-msg { display: flex; flex-direction: column; gap: 2px; }
.dsha-msg[data-role="user"] { align-items: flex-end; }
.dsha-msg[data-role="assistant"] { align-items: flex-start; }
.dsha-bubble {
  max-width: 85%;
  min-width: 0;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-md);
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.dsha-msg[data-role="user"] .dsha-bubble {
  background: color-mix(in oklab, var(--dsw-alias-state-success-primary) 14%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in oklab, var(--dsw-alias-state-success-primary) 30%, var(--dsw-alias-border-l1));
}
.dsha-time {
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
  padding: 0 2px;
}
.dsha-empty { padding: 12px 4px; }
.dsha-empty strong {
  display: block;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  margin-bottom: 4px;
}
.dsha-empty span {
  display: block;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
  margin-bottom: 12px;
}
.dsha-tasks { display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; }
.dsha-tasks-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dsha-tasks-input {
  flex: 1;
  min-height: 180px;
  resize: none;
  padding: 8px 10px;
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  font-family: var(--ds-font-family-code, monospace);
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
}
.dsha-tasks-input:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary);
  outline-offset: 1px;
}
.dsha-note {
  flex: none;
  margin: 0;
  padding: 8px 12px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  overflow-wrap: anywhere;
}
.dsha-note[data-tone="error"] { color: var(--dsw-alias-state-error-primary); }
.dsha-foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}
.dsha-status {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsha-input {
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  font: inherit;
  font-size: 13px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
}
.dsha-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.dsha-input:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary);
  outline-offset: 1px;
}
.dsha-row { display: flex; align-items: center; gap: 8px; }
`

    function Icon() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
        h('path', { d: 'M12 3v3M12 18v3M3 12h3M18 12h3' }),
        h('path', { d: 'M12 7.5 13.6 11l3.4 1-3.4 1L12 16.5 10.4 13 7 12l3.4-1Z' }))
    }

    const timeOf = (iso) => {
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }

    function AssistantWindow({ t }) {
      const [open, setOpen] = React.useState(false)
      const [collapsed, setCollapsed] = React.useState(false)
      const [view, setView] = React.useState('chat')
      const [data, setData] = React.useState({ messages: [], tasks: '', armed: false, next: null })
      const [draft, setDraft] = React.useState('')
      const [tasksDraft, setTasksDraft] = React.useState('')
      const [notice, setNotice] = React.useState(null)
      const [arming, setArming] = React.useState(false)
      const [waking, setWaking] = React.useState(false)
      const [failed, setFailed] = React.useState(false)
      const [seenAt, setSeenAt] = React.useState(() => {
        const raw = window.localStorage.getItem(READ_KEY)
        return raw === null ? 0 : Number(raw) || 0
      })
      const body = React.useRef(null)
      const input = React.useRef(null)

      const load = React.useCallback(async () => {
        try {
          const response = await fetch(`${API}/state`)
          if (!response.ok) throw new Error(String(response.status))
          const next = await response.json()
          setData(next)
          setFailed(false)
        } catch {
          setFailed(true)
        }
      }, [])

      React.useEffect(() => {
        void load()
        const timer = setInterval(() => { void load() }, open ? POLL_OPEN_MS : POLL_CLOSED_MS)
        return () => { clearInterval(timer) }
      }, [load, open])

      React.useEffect(() => {
        if (!open) return undefined
        const now = Date.now()
        setSeenAt(now)
        window.localStorage.setItem(READ_KEY, String(now))
        if (!collapsed && input.current !== null) input.current.focus()
        return undefined
      }, [open, collapsed])

      React.useEffect(() => {
        if (body.current === null) return
        const nearBottom = body.current.scrollHeight - body.current.scrollTop - body.current.clientHeight < 120
        if (view === 'chat' && nearBottom) body.current.scrollTop = body.current.scrollHeight
      }, [data.messages.length, view])

      React.useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') setOpen(false)
        }
        window.addEventListener('keydown', onKey)
        return () => { window.removeEventListener('keydown', onKey) }
      }, [open])

      React.useEffect(() => {
        if (view === 'tasks') setTasksDraft(data.tasks)
      }, [view, data.tasks])

      React.useEffect(() => {
        const last = data.messages[data.messages.length - 1]
        if (last !== undefined && last.role === 'assistant') setNotice(null)
      }, [data.messages])

      async function send() {
        const text = draft.trim()
        if (text === '') return
        setDraft('')
        try {
          const response = await fetch(`${API}/send`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text }),
          })
          if (!response.ok) throw new Error(String(response.status))
          // Reload instead of echoing locally: the server copy already carries the message.
          await load()
          setNotice(t('queued'))
          setFailed(false)
        } catch {
          setNotice(t('error'))
          setFailed(true)
        }
      }

      async function wake() {
        setWaking(true)
        setNotice(t('notice.wake'))
        try {
          const response = await fetch(`${API}/wake`, { method: 'POST' })
          const payload = await response.json()
          if (!response.ok || payload.ok !== true) throw new Error(payload.error ?? String(response.status))
          setFailed(false)
          await load()
        } catch (error) {
          setNotice(t('wake.error', { message: error instanceof Error ? error.message : String(error) }))
          setFailed(true)
        } finally {
          setWaking(false)
        }
      }

      async function arm() {
        setArming(true)
        try {
          const response = await fetch(`${API}/arm`, { method: 'POST' })
          const payload = await response.json()
          if (!response.ok || payload.ok !== true) throw new Error(payload.error ?? String(response.status))
          setData((current) => ({ ...current, armed: payload.armed, count: payload.count, next: payload.next }))
          setNotice(null)
        } catch (error) {
          setNotice(t('error.arm', { message: error instanceof Error ? error.message : String(error) }))
        } finally {
          setArming(false)
        }
      }

      async function clearChat() {
        try {
          const response = await fetch(`${API}/clear`, { method: 'POST' })
          if (!response.ok) throw new Error(String(response.status))
          setData((current) => ({ ...current, messages: [] }))
          setNotice(t('cleared'))
          setView('chat')
        } catch (error) {
          setNotice(t('error.save', { message: error instanceof Error ? error.message : String(error) }))
        }
      }

      async function saveTasks() {
        try {
          const response = await fetch(`${API}/tasks`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ tasks: tasksDraft }),
          })
          if (!response.ok) throw new Error(String(response.status))
          setData((current) => ({ ...current, tasks: tasksDraft }))
          setNotice(t('tasks.saved'))
          setView('chat')
        } catch (error) {
          setNotice(t('error.save', { message: error instanceof Error ? error.message : String(error) }))
        }
      }

      const unread = !open && data.messages.some(
        (message) => message.role === 'assistant' && Date.parse(message.at) > seenAt,
      )

      if (!open) {
        return h('button', {
          className: 'dsha-launch',
          onClick: () => setOpen(true),
          title: t('title'),
          'aria-label': t('launch'),
        }, h(Icon), h('span', null, t('launch')), unread ? h('span', { className: 'dsha-unread', 'aria-hidden': 'true' }) : null)
      }

      const nextLabel = typeof data.next === 'string' && data.next !== ''
        ? new Date(data.next).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })
        : ''

      const last = data.messages[data.messages.length - 1]
      const aiState = failed ? 'error'
        : data.working ? 'working'
          : !data.armed ? 'off'
            : data.pending ? 'queued' : 'available'
      const stateLabel = t(`state.${aiState}`)

      const head = h('header', { className: 'dsha-head' },
        h('span', { className: 'dsha-dot', 'data-state': aiState, title: stateLabel, 'aria-hidden': 'true' }),
        h('h2', { className: 'dsha-title' }, t('title')),
        data.armed ? h('button', {
          className: 'dsha-btn',
          disabled: waking || data.working,
          onClick: () => { void wake() },
          title: t('wake'),
        }, waking || data.working ? t('waking') : t('wake')) : null,
        h('button', {
          className: 'dsha-btn',
          'data-tone': 'ghost',
          'data-active': view === 'tasks' ? 'true' : 'false',
          onClick: () => { setView(view === 'tasks' ? 'chat' : 'tasks') },
          title: view === 'tasks' ? t('window.chat') : t('window.tasks'),
          'aria-pressed': view === 'tasks' ? 'true' : 'false',
        }, t('window.tasks')),
        h('button', {
          className: 'dsha-btn',
          'data-tone': 'ghost',
          onClick: () => setCollapsed((value) => !value),
          title: collapsed ? t('window.expand') : t('window.collapse'),
          'aria-expanded': collapsed ? 'false' : 'true',
        }, collapsed ? '▸' : '▾'),
        h('button', {
          className: 'dsha-btn',
          'data-tone': 'ghost',
          onClick: () => setOpen(false),
          title: t('window.close'),
          'aria-label': t('window.close'),
        }, '×'))

      if (collapsed) {
        return h('section', { className: 'dsha-win', 'data-collapsed': 'true', 'aria-label': t('title') }, head)
      }

      const chat = h(React.Fragment, null,
        h('div', { className: 'dsha-body', ref: body, role: 'log', 'aria-live': 'polite' },
          data.messages.length === 0
            ? h('div', { className: 'dsha-empty' },
              h('strong', null, t('empty.title')),
              h('span', null, t('empty.armed')),
              data.armed ? null : h('button', {
                className: 'dsha-btn',
                'data-tone': 'primary',
                disabled: arming,
                onClick: () => { void arm() },
              }, arming ? t('arming') : t('arm')))
            : data.messages.map((message) => h('div', {
              key: message.id,
              className: 'dsha-msg',
              'data-role': message.role,
            },
              h('p', { className: 'dsha-bubble' }, message.text),
              h('span', { className: 'dsha-time' }, timeOf(message.at))))),
        notice === null && !failed ? null : h('p', {
          className: 'dsha-note',
          'data-tone': failed ? 'error' : 'info',
          role: failed ? 'alert' : 'status',
        }, failed && notice === null ? t('error') : notice),
        h('footer', { className: 'dsha-foot' },
          h('span', {
            className: 'dsha-status',
            title: nextLabel === '' ? stateLabel : `${stateLabel} · ${nextLabel}`,
          }, nextLabel === '' ? stateLabel : `${stateLabel} · ${nextLabel}`),
          h('input', {
            className: 'dsha-input',
            value: draft,
            ref: input,
            placeholder: t('placeholder'),
            'aria-label': t('placeholder'),
            onChange: (event) => { setDraft(event.target.value) },
            onKeyDown: (event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              void send()
            },
          }),
          h('button', {
            className: 'dsha-btn',
            'data-tone': 'primary',
            disabled: draft.trim() === '',
            onClick: () => { void send() },
            title: t('send'),
          }, t('send'))))

      const tasks = h(React.Fragment, null,
        h('div', { className: 'dsha-body' },
          h('div', { className: 'dsha-tasks' },
            h('p', { className: 'dsha-tasks-hint' }, t('tasks.hint')),
            h('textarea', {
              className: 'dsha-tasks-input',
              value: tasksDraft,
              spellCheck: false,
              'aria-label': t('window.tasks'),
              onChange: (event) => { setTasksDraft(event.target.value) },
            }))),
        h('footer', { className: 'dsha-foot' },
          h('span', { className: 'dsha-status' }, notice ?? ''),
          h('button', { className: 'dsha-btn', onClick: () => { void clearChat() } }, t('clear')),
          h('button', { className: 'dsha-btn', onClick: () => setView('chat') }, t('tasks.cancel')),
          h('button', {
            className: 'dsha-btn',
            'data-tone': 'primary',
            onClick: () => { void saveTasks() },
          }, t('tasks.save'))))

      return h('section', { className: 'dsha-win', 'aria-label': t('title') }, head, view === 'tasks' ? tasks : chat)
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-ai-assistant: dictionaries')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.dshAssistant = 'window'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'dsh-ai-assistant: styles')
      ctx.effect(
        () => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-ai-assistant.window',
          locale: NS,
          inject: () => ({}),
        }, AssistantWindow)),
        'dsh-ai-assistant: window',
      )
    }

    return { inject: ['slots', 'locale'], apply, AssistantWindow }
  },
})

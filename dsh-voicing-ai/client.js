/**
 * Voicing AI browser half: the pinned window and the microphone turn.
 *
 * The Host owns transcription and the reply stream; this module records a clip,
 * posts it, and paints the text as it arrives.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-voicing-ai',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dshVoicing'
    const API = '/dsh-voicing-ai'

    const en = {
      'meta.title': 'Voicing AI',
      'meta.description': 'Talk to a local LFM3-Audio model through Ollama. Transcripts and replies appear in a pinned window.',
      'window.title': 'Voicing',
      'window.close': 'Close voicing window',
      'window.collapse': 'Collapse',
      'window.expand': 'Expand',
      'status.checking': 'Checking Ollama…',
      'status.ready': 'Ready',
      'status.offline': 'Ollama offline',
      'status.missingHint': 'Run: ollama pull {model}',
      'status.working': 'Listening…',
      'status.thinking': 'Thinking…',
      'mic.start': 'Start recording',
      'mic.stop': 'Stop and send',
      'text.placeholder': 'Speak, or type here and press Enter.',
      'text.send': 'Send',
      'text.you': 'You',
      'text.assistant': 'Voicing',
      'empty.title': 'Nothing said yet',
      'empty.hint': 'Press the microphone and speak. The transcript and the reply stream here.',
      'error.mic': 'Microphone unavailable: {message}',
      'error.empty': 'No speech found in that clip.',
    }

    const zh = {
      'meta.title': '语音助手',
      'meta.description': '通过 Ollama 与本地 LFM3-Audio 模型对话，转写与回复显示在固定窗口中。',
      'window.title': '语音',
      'window.close': '关闭语音窗口',
      'window.collapse': '收起',
      'window.expand': '展开',
      'status.checking': '正在检查 Ollama…',
      'status.ready': '就绪',
      'status.offline': 'Ollama 未连接',
      'status.missingHint': '运行：ollama pull {model}',
      'status.working': '正在聆听…',
      'status.thinking': '正在思考…',
      'mic.start': '开始录音',
      'mic.stop': '停止并发送',
      'text.placeholder': '说话，或在此输入后回车。',
      'text.send': '发送',
      'text.you': '你',
      'text.assistant': '语音助手',
      'empty.title': '还没有内容',
      'empty.hint': '按下麦克风并说话，转写和回复会实时显示在这里。',
      'error.mic': '麦克风不可用：{message}',
      'error.empty': '未在该片段中识别到语音。',
    }

    const CSS = `
.dshv-window {
  position: fixed;
  right: 16px;
  bottom: 16px;
  width: 360px;
  max-width: calc(100vw - 32px);
  max-height: min(520px, calc(100vh - 32px));
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--dsw-alias-bg-layer-3);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-shadow: var(--dsw-elevation-prominent);
  z-index: 30;
  overflow: hidden;
}
.dshv-window[data-collapsed="true"] { height: auto; }
.dshv-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}
.dshv-title {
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
.dshv-dot {
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  flex: none;
  background: var(--dsw-alias-state-idle-primary);
}
.dshv-dot[data-state="ready"] { background: var(--dsw-alias-state-success-primary); }
.dshv-dot[data-state="working"] { background: var(--dsw-alias-state-warn-primary); }
.dshv-dot[data-state="error"] { background: var(--dsw-alias-state-error-primary); }
.dshv-note {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  overflow-wrap: anywhere;
}
.dshv-note[data-tone="error"] { color: var(--dsw-alias-state-error-primary); }
.dshv-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dshv-row { display: flex; flex-direction: column; gap: 2px; }
.dshv-who {
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
}
.dshv-text {
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin: 0;
}
.dshv-row[data-role="assistant"] .dshv-text { color: var(--dsw-alias-label-secondary); }
.dshv-empty { padding: 16px 4px; text-align: left; }
.dshv-empty strong {
  display: block;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  margin-bottom: 4px;
}
.dshv-empty span { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshv-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}
.dshv-btn {
  height: 28px;
  min-width: 28px;
  padding: 0 10px;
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
.dshv-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshv-btn:active { background: var(--dsw-alias-interactive-bg-active); }
.dshv-btn:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.dshv-btn:disabled { opacity: .6; cursor: default; }
.dshv-btn[data-tone="primary"] {
  background: var(--dsw-alias-state-success-primary);
  border-color: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-label-primary-inverted);
}
.dshv-btn[data-tone="ghost"] { background: transparent; border-color: transparent; }
.dshv-btn[data-recording="true"] {
  background: var(--dsw-alias-state-error-primary);
  border-color: var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-label-primary-inverted);
}
.dshv-input {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm);
}
.dshv-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.dshv-input:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
  border-color: var(--dsw-alias-state-business-primary);
}
@media (prefers-reduced-motion: reduce) {
  .dshv-btn, .dshv-input { transition: none; }
}
`

    /** Linear resample to 16 kHz, which is the model's audio-encoder rate. */
    function resample(input, from, to) {
      if (from === to || input.length === 0) return input
      const ratio = from / to
      const length = Math.max(1, Math.round(input.length / ratio))
      const output = new Float32Array(length)
      for (let index = 0; index < length; index++) {
        const position = index * ratio
        const low = Math.floor(position)
        const high = Math.min(input.length - 1, low + 1)
        const weight = position - low
        output[index] = input[low] * (1 - weight) + input[high] * weight
      }
      return output
    }

    /** 16-bit mono PCM WAV, the only container the transcription route is known to take cleanly. */
    function encodeWav(samples, sampleRate) {
      const buffer = new ArrayBuffer(44 + samples.length * 2)
      const view = new DataView(buffer)
      const write = (offset, text) => {
        for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index))
      }
      write(0, 'RIFF')
      view.setUint32(4, 36 + samples.length * 2, true)
      write(8, 'WAVE')
      write(12, 'fmt ')
      view.setUint32(16, 16, true)
      view.setUint16(20, 1, true)
      view.setUint16(22, 1, true)
      view.setUint32(24, sampleRate, true)
      view.setUint32(28, sampleRate * 2, true)
      view.setUint16(32, 2, true)
      view.setUint16(34, 16, true)
      write(36, 'data')
      view.setUint32(40, samples.length * 2, true)
      let offset = 44
      for (let index = 0; index < samples.length; index++) {
        const clamped = Math.max(-1, Math.min(1, samples[index]))
        view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
        offset += 2
      }
      return new Uint8Array(buffer)
    }

    function base64(bytes) {
      let binary = ''
      const step = 0x8000
      for (let index = 0; index < bytes.length; index += step) {
        binary += String.fromCharCode.apply(null, bytes.subarray(index, index + step))
      }
      return window.btoa(binary)
    }

    /** Read one SSE body and hand each parsed payload to a callback. */
    async function streamTurn(payload, onEvent, signal) {
      const response = await fetch(`${API}/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      })
      if (!response.ok) {
        let message = `HTTP ${response.status}`
        try {
          const body = await response.json()
          if (typeof body?.error === 'string') message = body.error
        } catch {
          // keep the status line
        }
        throw new Error(message)
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let split = buffer.indexOf('\n\n')
        while (split !== -1) {
          const frame = buffer.slice(0, split)
          buffer = buffer.slice(split + 2)
          split = buffer.indexOf('\n\n')
          const line = frame.split('\n').find((entry) => entry.startsWith('data: '))
          if (line === undefined) continue
          try {
            onEvent(JSON.parse(line.slice(6)))
          } catch {
            // a malformed frame costs one event, not the turn
          }
        }
      }
    }

    function VoicingWindow({ t }) {
      const [open, setOpen] = React.useState(true)
      const [collapsed, setCollapsed] = React.useState(false)
      const [turns, setTurns] = React.useState([])
      const [phase, setPhase] = React.useState('idle')
      const [status, setStatus] = React.useState({ state: 'checking' })
      const [notice, setNotice] = React.useState(null)
      const [draft, setDraft] = React.useState('')
      const capture = React.useRef(null)
      const abort = React.useRef(null)
      const body = React.useRef(null)

      const append = React.useCallback((role, text) => {
        setTurns((current) => [...current.slice(-19), { role, text }])
      }, [])

      const patchLast = React.useCallback((text) => {
        setTurns((current) => {
          if (current.length === 0) return current
          const next = current.slice()
          next[next.length - 1] = { ...next[next.length - 1], text: next[next.length - 1].text + text }
          return next
        })
      }, [])

      const check = React.useCallback(() => {
        setStatus({ state: 'checking' })
        void fetch(`${API}/status`)
          .then((response) => response.json())
          .then((data) => {
            if (data?.reachable !== true) return setStatus({ state: 'offline', model: data?.model })
            if (data?.ready !== true) return setStatus({ state: 'missing', model: data?.model })
            setStatus({ state: 'ready', model: data?.model })
          })
          .catch(() => setStatus({ state: 'offline' }))
      }, [])

      React.useEffect(() => {
        check()
        return () => {
          abort.current?.abort()
          void stopCapture(capture.current, false)
          capture.current = null
        }
      }, [check])

      React.useEffect(() => {
        if (body.current !== null) body.current.scrollTop = body.current.scrollHeight
      }, [turns, phase])

      async function run(payload) {
        if (phase !== 'idle') return
        setNotice(null)
        setPhase('thinking')
        const controller = new AbortController()
        abort.current = controller
        let started = false
        try {
          await streamTurn(payload, (event) => {
            if (event.kind === 'transcript') {
              append('user', event.text)
            } else if (event.kind === 'delta') {
              if (!started) {
                started = true
                append('assistant', event.text)
              } else {
                patchLast(event.text)
              }
            } else if (event.kind === 'done' && !started) {
              append('assistant', event.text ?? '')
            } else if (event.kind === 'error') {
              throw new Error(event.error)
            }
          }, controller.signal)
        } catch (error) {
          if (error?.name === 'AbortError') return
          setNotice(error instanceof Error ? error.message : String(error))
        } finally {
          abort.current = null
          setPhase('idle')
        }
      }

      async function stopCapture(state, send) {
        if (state === null) return null
        try {
          state.processor.disconnect()
          state.source.disconnect()
          state.silence.disconnect()
        } catch {
          // already torn down
        }
        for (const track of state.stream.getTracks()) track.stop()
        const rate = state.context.sampleRate
        try {
          await state.context.close()
        } catch {
          // already closed
        }
        let total = 0
        for (const chunk of state.chunks) total += chunk.length
        if (!send || total === 0) return null
        const joined = new Float32Array(total)
        let offset = 0
        for (const chunk of state.chunks) {
          joined.set(chunk, offset)
          offset += chunk.length
        }
        return { wav: encodeWav(resample(joined, rate, 16000), 16000), seconds: total / rate }
      }

      async function toggleMic() {
        if (phase === 'recording') {
          setPhase('thinking')
          const result = await stopCapture(capture.current, true)
          capture.current = null
          if (result === null || result.seconds < 0.35) {
            setPhase('idle')
            setNotice(t('error.empty'))
            return
          }
          setPhase('idle')
          const history = turns.map((turn) => ({ role: turn.role, content: turn.text }))
          await run({ audio: base64(result.wav), history })
          return
        }
        if (phase !== 'idle') return
        setNotice(null)
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
          })
          const context = new AudioContext()
          await context.resume()
          const source = context.createMediaStreamSource(stream)
          const processor = context.createScriptProcessor(4096, 1, 1)
          const silence = context.createGain()
          silence.gain.value = 0
          const chunks = []
          processor.onaudioprocess = (event) => {
            chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)))
          }
          source.connect(processor)
          processor.connect(silence)
          silence.connect(context.destination)
          capture.current = { stream, context, source, processor, silence, chunks }
          setPhase('recording')
        } catch (error) {
          setPhase('idle')
          setNotice(t('error.mic', { message: error instanceof Error ? error.message : String(error) }))
        }
      }

      function submitDraft() {
        const text = draft.trim()
        if (text === '' || phase !== 'idle') return
        setDraft('')
        append('user', text)
        void run({ text, history: turns.map((turn) => ({ role: turn.role, content: turn.text })) })
      }

      if (!open) {
        return h('button', {
          className: 'dshv-btn',
          style: { position: 'fixed', right: '16px', bottom: '16px', zIndex: 30 },
          'data-tone': 'primary',
          onClick: () => setOpen(true),
          title: t('window.title'),
        }, t('window.title'))
      }

      const state = phase === 'recording' ? 'working' : phase === 'thinking' ? 'working' : status.state
      const dot = state === 'checking' ? 'idle' : state
      const detail = phase === 'recording'
        ? t('status.working')
        : phase === 'thinking'
          ? t('status.thinking')
          : status.state === 'ready'
            ? t('status.ready')
            : status.state === 'missing'
              ? t('status.missingHint', { model: status.model ?? '' })
              : status.state === 'offline'
                ? t('status.offline')
                : t('status.checking')

      return h('section', { className: 'dshv-window', 'data-collapsed': collapsed ? 'true' : 'false', 'aria-label': t('window.title') },
        h('header', { className: 'dshv-header' },
          h('span', { className: 'dshv-dot', 'data-state': dot, 'aria-hidden': 'true' }),
          h('h2', { className: 'dshv-title' }, t('window.title')),
          h('button', {
            className: 'dshv-btn',
            'data-tone': 'ghost',
            onClick: () => setCollapsed((value) => !value),
            title: collapsed ? t('window.expand') : t('window.collapse'),
            'aria-expanded': collapsed ? 'false' : 'true',
          }, collapsed ? '▸' : '▾'),
          h('button', {
            className: 'dshv-btn',
            'data-tone': 'ghost',
            onClick: () => { setOpen(false) },
            title: t('window.close'),
            'aria-label': t('window.close'),
          }, '×')),
        collapsed ? null : h(React.Fragment, null,
          h('p', { className: 'dshv-note', 'data-tone': status.state === 'missing' || status.state === 'offline' ? 'error' : undefined }, detail),
          notice === null ? null : h('p', { className: 'dshv-note', 'data-tone': 'error', role: 'alert' }, notice),
          h('div', { className: 'dshv-body', ref: body, 'aria-live': 'polite' },
            turns.length === 0
              ? h('div', { className: 'dshv-empty' },
                h('strong', null, t('empty.title')),
                h('span', null, t('empty.hint')))
              : turns.map((turn, index) => h('div', {
                key: `${index}-${turn.role}`,
                className: 'dshv-row',
                'data-role': turn.role,
              },
                h('span', { className: 'dshv-who' }, turn.role === 'user' ? t('text.you') : t('text.assistant')),
                h('p', { className: 'dshv-text' }, turn.text)))),
          h('footer', { className: 'dshv-footer' },
            h('button', {
              className: 'dshv-btn',
              'data-tone': phase === 'recording' ? undefined : 'primary',
              'data-recording': phase === 'recording' ? 'true' : 'false',
              disabled: phase === 'thinking' || status.state === 'offline' || status.state === 'missing',
              onClick: () => { void toggleMic() },
              title: phase === 'recording' ? t('mic.stop') : t('mic.start'),
              'aria-pressed': phase === 'recording' ? 'true' : 'false',
            }, phase === 'recording' ? '■' : '●'),
            h('input', {
              className: 'dshv-input',
              value: draft,
              placeholder: t('text.placeholder'),
              'aria-label': t('text.placeholder'),
              disabled: phase !== 'idle',
              onChange: (event) => { setDraft(event.target.value) },
              onKeyDown: (event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                submitDraft()
              },
            }),
            h('button', {
              className: 'dshv-btn',
              'data-tone': 'ghost',
              disabled: phase !== 'idle' || draft.trim() === '',
              onClick: submitDraft,
              title: t('text.send'),
            }, t('text.send')))))
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-voicing-ai: dictionaries')
      const t = ctx.locale.bind(NS)
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.dshVoicing = 'window'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'dsh-voicing-ai: styles')
      ctx.effect(
        () => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-voicing-ai.window',
          locale: NS,
          inject: () => ({ t }),
        }, VoicingWindow)),
        'dsh-voicing-ai: window',
      )
    }

    return { inject: ['slots', 'locale'], apply, encodeWav, resample }
  },
})

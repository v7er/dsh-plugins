/**
 * Voicing AI browser half: the pinned window, push-to-talk, and the reply stream.
 *
 * The Host owns transcription and the reply stream; this module records while
 * Space is held, paints words as they are heard, and speaks the reply back.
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
      'meta.description': 'Talk to a local audio model through Ollama. Speech is transcribed as you hold Space and replies are spoken back.',
      'window.title': 'Voicing',
      'window.clear': 'Clear chat',
      'window.mute': 'Mute replies',
      'window.unmute': 'Speak replies',
      'window.collapse': 'Collapse',
      'window.expand': 'Expand',
      'window.close': 'Close voicing window',
      'status.ready': 'Ollama ready · {model}',
      'status.offline': 'Ollama is not reachable',
      'status.missingHint': 'Run: ollama pull {model}',
      'status.checking': 'Checking Ollama…',
      'mic.granted': 'Microphone allowed',
      'mic.prompt': 'Microphone not asked yet',
      'mic.denied': 'Microphone blocked',
      'mic.unsupported': 'Microphone not available in this client',
      'mic.insecure': 'Microphone needs a secure origin',
      'mic.unknown': 'Microphone state unknown',
      'mic.checking': 'Asking…',
      'mic.deniedHint': 'Allow the microphone for DeepSeek Harness in System Settings › Privacy & Security › Microphone, then reload the page.',
      'mic.unsupportedHint': 'This build exposes no microphone API, so voice input cannot work here. Type in the box instead.',
      'mic.insecureHint': 'The page is not on a secure origin, so the browser hides the microphone API. Open the app over http://127.0.0.1.',
      'mic.blockedVoice': 'Voice is blocked. Typed input still works.',
      'hold.idle': 'Hold Space to talk',
      'hold.talking': 'Listening… release to send',
      'hold.waiting': 'Waiting for the reply…',
      'hold.speaking': 'Speaking…',
      'mic.start': 'Hold to talk',
      'mic.stop': 'Release to send',
      'text.placeholder': 'Speak, or type here and press Enter.',
      'text.send': 'Send',
      'empty.title': 'Nothing said yet',
      'empty.hint': 'Hold Space and speak. Your words appear here as they are heard; releasing sends the turn.',
      'error.mic': 'Microphone unavailable: {message}',
      'error.noDevice': 'No microphone found. Plug one in, then press Check microphone.',
      'error.transcribe': 'Could not read that phrase: {message}',
      'notice.nothing': 'Nothing was heard. Hold Space, speak, then release.',
      'notice.busy': 'The previous reply is still running. Press Space to interrupt it first.',
    }

    const zh = {
      'meta.title': '语音助手',
      'meta.description': '通过 Ollama 与本地音频模型对话。按住空格说话，实时转写，回复会朗读出来。',
      'window.title': '语音',
      'window.clear': '清空对话',
      'window.mute': '关闭语音播报',
      'window.unmute': '开启语音播报',
      'window.collapse': '收起',
      'window.expand': '展开',
      'window.close': '关闭语音窗口',
      'status.ready': 'Ollama 就绪 · {model}',
      'status.offline': 'Ollama 未连接',
      'status.missingHint': '运行：ollama pull {model}',
      'status.checking': '正在检查 Ollama…',
      'mic.granted': '麦克风已允许',
      'mic.prompt': '麦克风尚未询问',
      'mic.denied': '麦克风已阻止',
      'mic.unsupported': '当前客户端不支持麦克风',
      'mic.insecure': '麦克风需要安全来源',
      'mic.unknown': '麦克风状态未知',
      'mic.checking': '正在询问…',
      'mic.deniedHint': '请在“系统设置 › 隐私与安全性 › 麦克风”中允许 DeepSeek Harness，然后重新加载页面。',
      'mic.unsupportedHint': '此版本未提供麦克风接口，语音输入无法使用。可以改用下方输入框。',
      'mic.insecureHint': '页面不是安全来源，浏览器隐藏了麦克风接口。请通过 http://127.0.0.1 打开应用。',
      'mic.blockedVoice': '语音输入被阻止，仍可使用键盘输入。',
      'hold.idle': '按住空格说话',
      'hold.talking': '正在聆听… 松开即发送',
      'hold.waiting': '等待回复…',
      'hold.speaking': '正在播报…',
      'mic.start': '按住说话',
      'mic.stop': '松开即发送',
      'text.placeholder': '说话，或在此输入后回车。',
      'text.send': '发送',
      'empty.title': '还没有内容',
      'empty.hint': '按住空格说话，文字会实时出现；松开即发送本轮。',
      'error.mic': '麦克风不可用：{message}',
      'error.noDevice': '未找到麦克风。接入后请点“检查麦克风”。',
      'error.transcribe': '无法识别这句话：{message}',
      'notice.nothing': '没有听到内容。按住空格说话，然后松开。',
      'notice.busy': '上一条回复还在进行中。先按空格打断它。',
    }

    const CSS = `
.dshv-window {
  position: fixed;
  right: 16px;
  bottom: 16px;
  width: 380px;
  max-width: calc(100vw - 32px);
  max-height: min(560px, calc(100vh - 32px));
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
  gap: 4px;
  padding: 8px 8px 8px 12px;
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
.dshv-ico {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--dsw-radius-xs);
  color: var(--dsw-alias-label-tertiary);
}
.dshv-ico[data-state="ok"] { color: var(--dsw-alias-state-success-primary); }
.dshv-ico[data-state="warn"] { color: var(--dsw-alias-state-warn-primary); }
.dshv-ico[data-state="bad"] { color: var(--dsw-alias-state-error-primary); }
.dshv-ico:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary);
  outline-offset: 1px;
}
.dshv-btn {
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
.dshv-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshv-btn:active { background: var(--dsw-alias-interactive-bg-active); }
.dshv-btn:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.dshv-btn:disabled { opacity: .6; cursor: default; }
.dshv-btn[data-tone="ghost"] { background: transparent; border-color: transparent; }
.dshv-micbtn {
  width: 32px;
  height: 32px;
  min-width: 32px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  color: var(--dsw-alias-label-primary-inverted);
  background: var(--dsw-alias-state-success-primary);
  border: 1px solid transparent;
}
.dshv-micbtn[data-holding="true"] {
  background: var(--dsw-alias-state-error-primary);
}
.dshv-micbtn:disabled { opacity: .5; }
.dshv-note {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  margin: 0;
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
  gap: 8px;
}
.dshv-msg { display: flex; }
.dshv-msg[data-role="user"] { justify-content: flex-end; }
.dshv-msg[data-role="assistant"] { justify-content: flex-start; }
.dshv-bubble {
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
.dshv-msg[data-role="user"] .dshv-bubble {
  background: color-mix(in oklab, var(--dsw-alias-state-success-primary) 14%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in oklab, var(--dsw-alias-state-success-primary) 30%, var(--dsw-alias-border-l1));
}
.dshv-msg[data-live="true"] .dshv-bubble {
  border-style: dashed;
  color: var(--dsw-alias-label-secondary);
}
.dshv-empty { padding: 12px 4px; text-align: left; }
.dshv-empty strong {
  display: block;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  margin-bottom: 4px;
}
.dshv-empty span { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshv-state {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  min-height: 32px;
}
.dshv-state[hidden] { display: none; }
.dshv-state-text {
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
.dshv-wave {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 16px;
  width: 28px;
}
.dshv-wave i {
  display: block;
  width: 3px;
  height: 100%;
  border-radius: 9999px;
  background: currentColor;
  transform-origin: center;
  animation: dshv-wave 900ms ease-in-out infinite;
}
.dshv-wave i:nth-child(2) { animation-delay: 120ms; }
.dshv-wave i:nth-child(3) { animation-delay: 240ms; }
.dshv-wave i:nth-child(4) { animation-delay: 360ms; }
.dshv-wave i:nth-child(5) { animation-delay: 480ms; }
.dshv-state[data-visual="holding"] .dshv-wave { color: var(--dsw-alias-state-success-primary); }
.dshv-state[data-visual="speaking"] .dshv-wave { color: var(--dsw-alias-state-business-primary); }
.dshv-dots { display: flex; align-items: center; gap: 4px; height: 16px; }
.dshv-dots i {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: var(--dsw-alias-state-business-primary);
  animation: dshv-dot 1200ms ease-in-out infinite;
}
.dshv-dots i:nth-child(2) { animation-delay: 200ms; }
.dshv-dots i:nth-child(3) { animation-delay: 400ms; }
@keyframes dshv-wave {
  0%, 100% { transform: scaleY(.25); opacity: .55; }
  50% { transform: scaleY(1); opacity: 1; }
}
@keyframes dshv-dot {
  0%, 100% { opacity: .25; transform: translateY(0); }
  50% { opacity: 1; transform: translateY(-2px); }
}
.dshv-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}
.dshv-input {
  flex: 1;
  min-width: 0;
  height: 32px;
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
  .dshv-wave i, .dshv-dots i { animation: none; opacity: .8; }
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

    /**
     * Why capture cannot start, before any permission call: an insecure origin
     * hides the API, and a client without media devices has nothing to ask.
     * Returns null when a capture attempt is worth making.
     */
    function micBlocker() {
      if (window.isSecureContext === false) return 'insecure'
      if (navigator.mediaDevices === undefined || typeof navigator.mediaDevices.getUserMedia !== 'function') return 'unsupported'
      return null
    }

    /** Map a capture rejection onto the states the window can explain. */
    function micFailure(error) {
      const name = error !== null && typeof error === 'object' ? String(error.name) : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
      if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'nodevice'
      return 'unknown'
    }

    /** Header icons. The shape carries the meaning; the tooltip carries the detail. */
    function Icon({ name }) {
      const common = {
        width: 14,
        height: 14,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }
      if (name === 'mic') {
        return h('svg', common,
          h('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }),
          h('path', { d: 'M5 11a7 7 0 0 0 14 0' }),
          h('path', { d: 'M12 18v3' }))
      }
      if (name === 'mic-off') {
        return h('svg', common,
          h('path', { d: 'M4 4l16 16' }),
          h('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }))
      }
      if (name === 'server') {
        return h('svg', common,
          h('rect', { x: 3, y: 4, width: 18, height: 7, rx: 2 }),
          h('rect', { x: 3, y: 13, width: 18, height: 7, rx: 2 }),
          h('path', { d: 'M7 7.5h.01M7 16.5h.01' }))
      }
      if (name === 'speaker') {
        return h('svg', common,
          h('path', { d: 'M4 9h4l5-4v14l-5-4H4z' }),
          h('path', { d: 'M17 8a6 6 0 0 1 0 8' }))
      }
      if (name === 'speaker-off') {
        return h('svg', common,
          h('path', { d: 'M4 9h4l5-4v14l-5-4H4z' }),
          h('path', { d: 'M17 9l4 6M21 9l-4 6' }))
      }
      return h('svg', common, h('circle', { cx: 12, cy: 12, r: 9 }))
    }

    function VoicingWindow({ t }) {
      const [open, setOpen] = React.useState(true)
      const [collapsed, setCollapsed] = React.useState(false)
      const [turns, setTurns] = React.useState([])
      const [phase, setPhase] = React.useState('idle')
      const [status, setStatus] = React.useState({ state: 'checking' })
      const [mic, setMic] = React.useState({ state: 'checking' })
      const [notice, setNotice] = React.useState(null)
      const [draft, setDraft] = React.useState('')
      const [live, setLive] = React.useState('')
      const [level, setLevel] = React.useState(0)
      const [hold, setHold] = React.useState(false)
      const [voiceOn, setVoiceOn] = React.useState(true)
      const [streaming, setStreaming] = React.useState(false)
      const [playing, setPlaying] = React.useState(false)
      const capture = React.useRef(null)
      const abort = React.useRef(null)
      const body = React.useRef(null)
      const heard = React.useRef('')
      const jobs = React.useRef([])
      const working = React.useRef(false)
      const audio = React.useRef(null)
      const sources = React.useRef(new Set())
      const playhead = React.useRef(0)
      const speaking = React.useRef(false)
      const spoken = React.useRef('')
      const voiceRef = React.useRef(true)
      const busy = React.useRef(false)
      const submitting = React.useRef(false)
      const holdRef = React.useRef(false)
      const speechOff = React.useRef(false)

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

      /** Read the permission the browser already holds; this never prompts. */
      const readMic = React.useCallback(async () => {
        const blocker = micBlocker()
        if (blocker !== null) return setMic({ state: blocker })
        const permissions = navigator.permissions
        if (permissions === undefined || typeof permissions.query !== 'function') {
          return setMic({ state: 'prompt' })
        }
        try {
          const result = await permissions.query({ name: 'microphone' })
          const state = result.state === 'granted' ? 'granted'
            : result.state === 'denied' ? 'denied'
              : 'prompt'
          setMic({ state })
          result.onchange = () => { setMic({ state: result.state }) }
        } catch {
          setMic({ state: 'prompt' })
        }
      }, [])

      React.useEffect(() => {
        check()
        void readMic()
        return () => {
          abort.current?.abort()
          void teardown(capture.current)
          capture.current = null
        }
      }, [check, readMic])

      React.useEffect(() => {
        if (body.current !== null) body.current.scrollTop = body.current.scrollHeight
      }, [turns, live, phase])

      /** One playback context for the window, resumed on a user gesture. */
      function audioContext() {
        if (audio.current === null) {
          const Ctor = window.AudioContext ?? window.webkitAudioContext
          audio.current = new Ctor()
        }
        if (audio.current.state === 'suspended') void audio.current.resume()
        return audio.current
      }

      /** Queue raw 16-bit mono PCM after whatever is already playing. */
      function enqueuePcm(bytes, rate) {
        const context = audioContext()
        const count = Math.floor(bytes.length / 2)
        if (count === 0) return
        const buffer = context.createBuffer(1, count, rate)
        const channel = buffer.getChannelData(0)
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        for (let index = 0; index < count; index++) channel[index] = view.getInt16(index * 2, true) / 32768
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(context.destination)
        const start = Math.max(context.currentTime + 0.04, playhead.current)
        source.start(start)
        playhead.current = start + buffer.duration
        sources.current.add(source)
        speaking.current = true
        setPlaying(true)
        source.onended = () => {
          sources.current.delete(source)
          speaking.current = sources.current.size > 0
          if (!speaking.current) setPlaying(false)
        }
      }

      function stopSpeaking() {
        speechJobs.current = []
        for (const source of sources.current) {
          try {
            source.stop()
          } catch {
            // already finished
          }
        }
        sources.current.clear()
        speaking.current = false
        setPlaying(false)
        playhead.current = 0
      }

      /**
       * Speech is synthesized one sentence at a time, in order. Two requests in
       * flight can resolve out of order, and playing sentence 3 before sentence 2
       * sounds like scrambled noise, so the queue is strictly sequential.
       */
      const speechJobs = React.useRef([])
      const speechBusy = React.useRef(false)
      const drainSpeech = React.useCallback(async () => {
        if (speechBusy.current) return
        speechBusy.current = true
        try {
          while (speechJobs.current.length > 0) {
            const text = speechJobs.current.shift()
            if (!voiceRef.current) continue
            try {
              const response = await fetch(`${API}/speak`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ text }),
              })
              if (!response.ok) continue
              const body = await response.arrayBuffer()
              if (speechOff.current) continue
              const rate = Number(response.headers.get('x-sample-rate')) || 24000
              enqueuePcm(new Uint8Array(body), rate)
            } catch {
              // a missing voice must not cost the reply
            }
          }
        } finally {
          speechBusy.current = false
        }
      }, [])

      /** Queue one sentence; it is spoken after everything queued before it. */
      const speak = React.useCallback((text) => {
        if (!voiceRef.current || text.trim() === '') return
        speechJobs.current.push(text)
        void drainSpeech()
      }, [drainSpeech])

      /** Split streamed text into sentences so speech starts before the reply ends. */
      function flushSentences(final) {
        let text = spoken.current
        const boundary = /[.!?…]+["')\\]]*\\s/
        for (;;) {
          const match = boundary.exec(text)
          if (match === null) break
          const end = match.index + match[0].length
          const sentence = text.slice(0, end).trim()
          text = text.slice(end)
          if (sentence !== '') speak(sentence)
        }
        spoken.current = text
        if (final && text.trim() !== '') {
          speak(text.trim())
          spoken.current = ''
        }
      }

      async function run(payload) {
        if (busy.current) {
          setNotice(t('notice.busy'))
          return
        }
        busy.current = true
        setNotice(null)
        setPhase('thinking')
        const controller = new AbortController()
        abort.current = controller
        let started = false
        spoken.current = ''
        speechOff.current = false
        setStreaming(false)
        try {
          await streamTurn(payload, (event) => {
            if (event.kind === 'transcript') {
              append('user', event.text)
            } else if (event.kind === 'delta') {
              if (!started) {
                started = true
                setStreaming(true)
                append('assistant', event.text)
              } else {
                patchLast(event.text)
              }
              if (!speechOff.current) {
                spoken.current += event.text
                flushSentences(false)
              }
            } else if (event.kind === 'done') {
              if (!started) {
                started = true
                append('assistant', event.text ?? '')
              }
              if (!speechOff.current) flushSentences(true)
            } else if (event.kind === 'error') {
              throw new Error(event.error)
            }
          }, controller.signal)
        } catch (error) {
          if (error?.name === 'AbortError') return
          setNotice(error instanceof Error ? error.message : String(error))
        } finally {
          abort.current = null
          busy.current = false
          setStreaming(false)
          setPhase('idle')
        }
      }

      /** Flatten captured frames into one buffer; returns null for an empty clip. */
      function flatten(frames) {
        let total = 0
        for (const frame of frames) total += frame.length
        if (total === 0) return null
        const joined = new Float32Array(total)
        let offset = 0
        for (const frame of frames) {
          joined.set(frame, offset)
          offset += frame.length
        }
        return joined
      }

      /** Close the audio graph and release the device. */
      async function teardown(state) {
        if (state === null) return
        try {
          state.processor.disconnect()
          state.source.disconnect()
          state.silence.disconnect()
        } catch {
          // already torn down
        }
        for (const track of state.stream.getTracks()) track.stop()
        try {
          await state.context.close()
        } catch {
          // already closed
        }
      }

      /** Send one finished phrase to the Host and append what it heard. */
      const transcribeSegment = React.useCallback(async (frames, rate) => {
        const joined = flatten(frames)
        if (joined === null || joined.length < rate * 0.25) return
        jobs.current.push(base64(encodeWav(resample(joined, rate, 16000), 16000)))
        if (jobs.current.length > 3) jobs.current.shift()
        if (working.current) return
        working.current = true
        try {
          while (jobs.current.length > 0) {
            const clip = jobs.current.shift()
            try {
              const response = await fetch(`${API}/transcribe`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ audio: clip }),
              })
              if (!response.ok) continue
              const data = await response.json()
              const text = typeof data?.text === 'string' ? data.text.trim() : ''
              if (text === '') continue
              heard.current = heard.current === '' ? text : `${heard.current} ${text}`
              setLive(heard.current)
            } catch (error) {
              console.warn('[voicing] phrase failed', error)
              setNotice(t('error.transcribe', { message: error instanceof Error ? error.message : String(error) }))
            }
          }
        } finally {
          working.current = false
        }
      }, [t])

      /** Send everything heard as one turn. */
      const turnsRef = React.useRef([])
      turnsRef.current = turns
      const submitLive = React.useCallback(async () => {
        if (submitting.current || busy.current) return
        const text = heard.current.trim()
        if (text === '') return
        submitting.current = true
        try {
          setNotice(null)
          heard.current = ''
          setLive('')
          append('user', text)
          const history = turnsRef.current.map((turn) => ({ role: turn.role, content: turn.text }))
          await run({ text, history })
        } finally {
          submitting.current = false
        }
      }, [])

      /** Push-to-talk: holding Space records, releasing sends. */
      const beginTalk = React.useCallback(async () => {
        if (capture.current !== null) return
        // Speaking is interruptible: the reply stops mid-sentence, its remaining
        // sentences are dropped, and the turn stops generating.
        speechOff.current = true
        stopSpeaking()
        if (busy.current) abort.current?.abort()
        abort.current = null
        setStreaming(false)
        setNotice(null)
        heard.current = ''
        setLive('')
        holdRef.current = true
        setHold(true)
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
          const state = {
            stream,
            context,
            source,
            processor,
            silence,
            rate: context.sampleRate,
            frames: [],
            speech: false,
            quiet: 0,
            ticks: 0,
            noise: [],
            floor: 0.004,
            threshold: 0.01,
            hadSpeech: false,
          }
          // A phrase ends on silence so its words land while the key is still held.
          processor.onaudioprocess = (event) => {
            const frame = new Float32Array(event.inputBuffer.getChannelData(0))
            let sum = 0
            for (let index = 0; index < frame.length; index++) sum += frame[index] * frame[index]
            const rms = Math.sqrt(sum / frame.length)
            state.ticks++
            if (state.ticks % 3 === 0) setLevel(Math.min(1, rms * 9))
            if (speaking.current) return
            // Half a second of calibration, capped so a voice heard during it
            // cannot raise the gate above normal speech.
            if (state.noise.length < 6) {
              state.noise.push(rms)
              state.frames.push(frame)
              if (state.frames.length > 480) state.frames.shift()
              if (state.noise.length === 6) {
                const sorted = state.noise.slice().sort((left, right) => left - right)
                state.floor = Math.min(0.02, Math.max(0.0015, sorted[1]))
                state.threshold = Math.min(0.04, Math.max(0.006, state.floor * 2))
                state.noise = []
              }
              return
            }
            const voiced = rms > state.threshold || rms > 0.06
            if (!voiced) state.floor = Math.min(0.02, state.floor * 0.9 + rms * 0.1)
            state.frames.push(frame)
            if (state.frames.length > 480) state.frames.shift()
            if (voiced) {
              state.quiet = 0
              state.speech = true
              state.hadSpeech = true
            } else if (state.speech) {
              state.quiet++
              if (state.quiet >= 8) {
                state.speech = false
                const phrase = state.frames.slice()
                state.frames = state.frames.slice(-2)
                if (state.hadSpeech) void transcribeSegment(phrase, state.rate)
                state.hadSpeech = false
              }
            }
          }
          source.connect(processor)
          processor.connect(silence)
          silence.connect(context.destination)
          capture.current = state
        } catch (error) {
          holdRef.current = false
          setHold(false)
          const state = micFailure(error)
          if (state !== 'unknown') setMic({ state })
          setNotice(state === 'nodevice'
            ? t('error.noDevice')
            : t('error.mic', { message: error instanceof Error ? error.message : String(error) }))
        }
      }, [transcribeSegment, t])

      /** Release: flush the last phrase, close the device, and send what was said. */
      const endTalk = React.useCallback(async () => {
        if (!holdRef.current) return
        holdRef.current = false
        setHold(false)
        const state = capture.current
        capture.current = null
        if (state === null) return
        const tail = state.frames.slice()
        await teardown(state)
        setLevel(0)
        if (tail.length > 2) await transcribeSegment(tail, state.rate)
        else if (working.current) {
          // Let the phrase already in flight land before deciding it was empty.
          await new Promise((resolve) => {
            const wait = () => { if (!working.current) resolve(); else setTimeout(wait, 120) }
            wait()
          })
        }
        if (heard.current.trim() === '') {
          setNotice(t('notice.nothing'))
          return
        }
        await submitLive()
      }, [submitLive, transcribeSegment, t])

      const clearChat = React.useCallback(() => {
        stopSpeaking()
        abort.current?.abort()
        abort.current = null
        setTurns([])
        heard.current = ''
        setLive('')
        setNotice(null)
        setPhase('idle')
      }, [])

      function submitDraft() {
        const text = draft.trim()
        if (text === '' || phase !== 'idle') return
        setDraft('')
        append('user', text)
        void run({ text, history: turns.map((turn) => ({ role: turn.role, content: turn.text })) })
      }

      const talkRef = React.useRef({ beginTalk, endTalk })
      talkRef.current = { beginTalk, endTalk }
      const armed = React.useRef({ collapsed, open, blocked: false })
      armed.current = {
        collapsed,
        open,
        blocked: status.state === 'offline' || status.state === 'missing'
          || (mic.state === 'denied' || mic.state === 'unsupported' || mic.state === 'insecure'),
      }

      React.useEffect(() => {
        const inField = (event) => {
          const target = event.target
          return target !== null && typeof target.closest === 'function'
            && target.closest('input, textarea, select, [contenteditable="true"]') !== null
        }
        const onDown = (event) => {
          if (event.code !== 'Space' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
          if (armed.current.collapsed || !armed.current.open || inField(event)) return
          event.preventDefault()
          if (armed.current.blocked) return
          void talkRef.current.beginTalk()
        }
        const onUp = (event) => {
          if (event.code !== 'Space') return
          if (armed.current.collapsed || !armed.current.open || inField(event)) return
          void talkRef.current.endTalk()
        }
        window.addEventListener('keydown', onDown)
        window.addEventListener('keyup', onUp)
        return () => {
          window.removeEventListener('keydown', onDown)
          window.removeEventListener('keyup', onUp)
        }
      }, [])

      if (!open) {
        return h('button', {
          className: 'dshv-btn',
          style: { position: 'fixed', right: '16px', bottom: '16px', zIndex: 30 },
          'data-tone': 'primary',
          onClick: () => setOpen(true),
          title: t('window.title'),
        }, t('window.title'))
      }

      const micBad = mic.state === 'denied' || mic.state === 'unsupported' || mic.state === 'insecure' || mic.state === 'nodevice'
      const micHint = mic.state === 'denied' ? t('mic.deniedHint')
        : mic.state === 'unsupported' ? t('mic.unsupportedHint')
          : mic.state === 'insecure' ? t('mic.insecureHint')
            : mic.state === 'nodevice' ? t('mic.blockedVoice')
              : null
      const micLabel = mic.state === 'granted' ? t('mic.granted')
        : mic.state === 'denied' ? t('mic.denied')
          : mic.state === 'unsupported' ? t('mic.unsupported')
            : mic.state === 'insecure' ? t('mic.insecure')
              : mic.state === 'nodevice' ? t('error.noDevice')
                : mic.state === 'prompt' ? t('mic.prompt')
                  : mic.state === 'checking' ? t('mic.checking')
                    : t('mic.unknown')
      const serverLabel = status.state === 'ready' ? t('status.ready', { model: status.model ?? '' })
        : status.state === 'missing' ? t('status.missingHint', { model: status.model ?? '' })
          : status.state === 'offline' ? t('status.offline')
            : t('status.checking')
      const visual = hold ? 'holding'
        : phase !== 'idle' ? 'waiting'
          : playing ? 'speaking' : null
      const visualText = visual === 'holding' ? t('hold.talking')
        : visual === 'waiting' ? (streaming ? t('hold.speaking') : t('hold.waiting'))
          : visual === 'speaking' ? t('hold.speaking')
            : t('hold.idle')

      return h('section', { className: 'dshv-window', 'data-collapsed': collapsed ? 'true' : 'false', 'aria-label': t('window.title') },
        h('header', { className: 'dshv-header' },
          h('h2', { className: 'dshv-title' }, t('window.title')),
          h('span', {
            className: 'dshv-ico',
            'data-state': status.state === 'ready' ? 'ok' : status.state === 'checking' ? 'warn' : 'bad',
            title: serverLabel,
            'aria-label': serverLabel,
            tabIndex: 0,
          }, h(Icon, { name: 'server' })),
          h('span', {
            className: 'dshv-ico',
            'data-state': mic.state === 'granted' ? 'ok' : mic.state === 'prompt' || mic.state === 'checking' ? 'warn' : 'bad',
            title: `${micLabel}${micHint === null ? '' : ` — ${micHint}`}`,
            'aria-label': micLabel,
            tabIndex: 0,
          }, h(Icon, { name: micBad ? 'mic-off' : 'mic' })),
          h('button', {
            className: 'dshv-btn',
            'data-tone': 'ghost',
            onClick: () => {
              const next = !voiceOn
              setVoiceOn(next)
              voiceRef.current = next
              if (!next) stopSpeaking()
            },
            title: voiceOn ? t('window.mute') : t('window.unmute'),
            'aria-label': voiceOn ? t('window.mute') : t('window.unmute'),
            'aria-pressed': voiceOn ? 'true' : 'false',
          }, h(Icon, { name: voiceOn ? 'speaker' : 'speaker-off' })),
          h('button', {
            className: 'dshv-btn',
            'data-tone': 'ghost',
            onClick: clearChat,
            disabled: turns.length === 0 && live === '',
            title: t('window.clear'),
            'aria-label': t('window.clear'),
          }, t('window.clear')),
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
          micHint === null && notice === null ? null : h('p', {
            className: 'dshv-note',
            'data-tone': 'error',
            role: 'alert',
          }, notice === null ? micHint : notice),
          h('div', { className: 'dshv-body', ref: body, 'aria-live': 'polite' },
            turns.length === 0 && live === ''
              ? h('div', { className: 'dshv-empty' },
                h('strong', null, t('empty.title')),
                h('span', null, t('empty.hint')))
              : null,
            turns.map((turn, index) => h('div', {
              key: `${index}-${turn.role}`,
              className: 'dshv-msg',
              'data-role': turn.role,
            }, h('p', { className: 'dshv-bubble' }, turn.text))),
            live === '' ? null : h('div', {
              className: 'dshv-msg',
              'data-role': 'user',
              'data-live': 'true',
            }, h('p', { className: 'dshv-bubble' }, live))),
          h('div', {
            className: 'dshv-state',
            'data-visual': visual ?? 'idle',
            role: 'status',
            'aria-live': 'polite',
          },
            visual === 'waiting'
              ? h('span', { className: 'dshv-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))
              : visual === null
                ? h(Icon, { name: 'mic' })
                : h('span', { className: 'dshv-wave', 'aria-hidden': 'true', style: { opacity: 0.4 + level * 0.6 } },
                  h('i'), h('i'), h('i'), h('i'), h('i')),
            h('span', { className: 'dshv-state-text' }, visualText)),
          h('footer', { className: 'dshv-footer' },
            h('button', {
              className: 'dshv-micbtn',
              'data-holding': hold ? 'true' : 'false',
              disabled: armed.current.blocked && !hold,
              onPointerDown: (event) => {
                event.preventDefault()
                if (armed.current.blocked) return
                void beginTalk()
              },
              onPointerUp: () => { void endTalk() },
              onPointerLeave: () => { void endTalk() },
              onKeyDown: (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                if (armed.current.blocked) return
                void beginTalk()
              },
              onKeyUp: (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                void endTalk()
              },
              title: hold ? t('mic.stop') : t('mic.start'),
              'aria-label': t('mic.start'),
              'aria-pressed': hold ? 'true' : 'false',
            }, h(Icon, { name: 'mic' })),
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
          inject: () => ({}),
        }, VoicingWindow)),
        'dsh-voicing-ai: window',
      )
    }

    return { inject: ['slots', 'locale'], apply, encodeWav, resample, micBlocker, micFailure, VoicingWindow }
  },
})

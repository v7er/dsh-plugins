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
      'window.clear': 'Clear chat',
      'window.mute': 'Mute replies',
      'window.unmute': 'Speak replies',
      'window.collapse': 'Collapse',
      'window.expand': 'Expand',
      'status.checking': 'Checking Ollama…',
      'status.ready': 'Ready',
      'status.offline': 'Ollama offline',
      'status.missingHint': 'Run: ollama pull {model}',
      'status.listening': 'Listening. Pause to send.',
      'activity.listening': 'Listening',
      'activity.listeningIn': 'Listening · closes in {seconds}s',
      'activity.noSignal': 'No sound from the microphone',
      'activity.holding': 'Hold to open the microphone: {seconds}s',
      'notice.nothing': 'Nothing captured yet. Speak first, then tap Space to send.',
      'notice.hold': 'Hold Space for 0.5 s to open the microphone.',
      'error.transcribe': 'Could not read that phrase: {message}',
      'activity.talking': 'Talking. Press Space to send.',
      'activity.speech': 'Hearing you',
      'activity.waiting': 'Sending in {seconds}s',
      'activity.sending': 'Sending',
      'activity.thinking': 'Thinking',
      'activity.replying': 'Replying',
      'activity.speaking': 'Speaking',
      'status.thinking': 'Thinking…',
      'mic.start': 'Start recording',
      'mic.stop': 'Stop and send',
      'text.placeholder': 'Speak, or type here and press Enter.',
      'text.send': 'Send',
      'text.you': 'You',
      'text.assistant': 'Voicing',
      'empty.title': 'Nothing said yet',
      'empty.hint': 'Press the microphone and talk. Words appear as you speak; pause for 2.5 s and the turn sends itself.',
      'error.mic': 'Microphone unavailable: {message}',
      'error.noDevice': 'No microphone found. Plug one in, then press Check microphone.',
      'mic.label': 'Microphone',
      'mic.granted': 'Allowed',
      'mic.prompt': 'Not asked yet',
      'mic.denied': 'Blocked',
      'mic.unsupported': 'Not available in this client',
      'mic.insecure': 'Needs a secure origin',
      'mic.unknown': 'Unknown',
      'mic.check': 'Check microphone',
      'mic.checking': 'Asking…',
      'mic.deniedHint': 'Allow the microphone for DeepSeek Harness in System Settings › Privacy & Security › Microphone, then reload the page.',
      'mic.unsupportedHint': 'This build exposes no microphone API, so voice input cannot work here. Type in the box instead.',
      'mic.insecureHint': 'The page is not on a secure origin, so the browser hides the microphone API. Open the app over http://127.0.0.1.',
      'mic.blockedVoice': 'Voice input is blocked. Typed input still works.',
    }

    const zh = {
      'meta.title': '语音助手',
      'meta.description': '通过 Ollama 与本地 LFM3-Audio 模型对话，转写与回复显示在固定窗口中。',
      'window.title': '语音',
      'window.close': '关闭语音窗口',
      'window.clear': '清空对话',
      'window.mute': '关闭语音播报',
      'window.unmute': '开启语音播报',
      'window.collapse': '收起',
      'window.expand': '展开',
      'status.checking': '正在检查 Ollama…',
      'status.ready': '就绪',
      'status.offline': 'Ollama 未连接',
      'status.missingHint': '运行：ollama pull {model}',
      'status.listening': '正在聆听，停顿即发送。',
      'activity.listening': '正在聆听',
      'activity.listeningIn': '正在聆听 · {seconds} 秒后关闭',
      'activity.noSignal': '麦克风没有声音',
      'activity.holding': '继续按住以打开麦克风：{seconds} 秒',
      'notice.nothing': '还没有内容。先说话，再按空格发送。',
      'notice.hold': '按住空格 0.5 秒以打开麦克风。',
      'error.transcribe': '无法识别这句话：{message}',
      'activity.talking': '正在说话，按空格结束。',
      'activity.speech': '正在听你说',
      'activity.waiting': '{seconds} 秒后发送',
      'activity.sending': '正在发送',
      'activity.thinking': '正在思考',
      'activity.replying': '正在回复',
      'activity.speaking': '正在播报',
      'status.thinking': '正在思考…',
      'mic.start': '开始录音',
      'mic.stop': '停止并发送',
      'text.placeholder': '说话，或在此输入后回车。',
      'text.send': '发送',
      'text.you': '你',
      'text.assistant': '语音助手',
      'empty.title': '还没有内容',
      'empty.hint': '按下麦克风后直接说话，文字实时出现；停顿 2.5 秒自动发送。',
      'error.mic': '麦克风不可用：{message}',
      'error.noDevice': '未找到麦克风。接入后请点“检查麦克风”。',
      'mic.label': '麦克风',
      'mic.granted': '已允许',
      'mic.prompt': '尚未询问',
      'mic.denied': '已阻止',
      'mic.unsupported': '当前客户端不支持',
      'mic.insecure': '需要安全来源',
      'mic.unknown': '未知',
      'mic.check': '检查麦克风',
      'mic.checking': '正在询问…',
      'mic.deniedHint': '请在“系统设置 › 隐私与安全性 › 麦克风”中允许 DeepSeek Harness，然后重新加载页面。',
      'mic.unsupportedHint': '此版本未提供麦克风接口，语音输入无法使用。可以改用下方输入框。',
      'mic.insecureHint': '页面不是安全来源，浏览器隐藏了麦克风接口。请通过 http://127.0.0.1 打开应用。',
      'mic.blockedVoice': '语音输入被阻止，仍可使用键盘输入。',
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
.dshv-activity {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}
.dshv-activity-glyph {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 18px;
  color: inherit;
}
.dshv-activity-text {
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: inherit;
  font-variant-numeric: tabular-nums;
}
.dshv-activity[data-state="speech"],
.dshv-activity[data-state="talking"] { color: var(--dsw-alias-state-success-primary); }
.dshv-activity[data-state="waiting"] { color: var(--dsw-alias-state-warn-primary); }
.dshv-activity[data-state="holding"],
.dshv-activity[data-state="sending"],
.dshv-activity[data-state="thinking"],
.dshv-activity[data-state="replying"] { color: var(--dsw-alias-state-business-primary); }
.dshv-activity[data-state="speaking"] { color: var(--dsw-alias-label-primary); }
.dshv-activity[data-state="nosignal"] { color: var(--dsw-alias-state-error-primary); }
.dshv-activity[data-state="listening"] { color: var(--dsw-alias-label-secondary); }
.dshv-mic {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.dshv-mic-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dshv-mic-line { display: flex; align-items: baseline; gap: 6px; }
.dshv-mic-label {
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
}
.dshv-mic-value { font-size: 12px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dshv-mic[data-state="granted"] .dshv-mic-value { color: var(--dsw-alias-state-success-primary); }
.dshv-mic[data-state="denied"] .dshv-mic-value,
.dshv-mic[data-state="unsupported"] .dshv-mic-value,
.dshv-mic[data-state="insecure"] .dshv-mic-value { color: var(--dsw-alias-state-error-primary); }
.dshv-mic[data-state="prompt"] .dshv-mic-value { color: var(--dsw-alias-state-warn-primary); }
.dshv-mic-hint {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  margin: 0;
  overflow-wrap: anywhere;
}
.dshv-mic[data-state="denied"] .dshv-mic-hint,
.dshv-mic[data-state="unsupported"] .dshv-mic-hint,
.dshv-mic[data-state="insecure"] .dshv-mic-hint { color: var(--dsw-alias-label-primary); }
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
.dshv-row[data-live="true"] .dshv-text { color: var(--dsw-alias-label-secondary); }
.dshv-live-dot {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: var(--dsw-alias-state-success-primary);
  animation: dshv-pulse 1200ms ease-in-out infinite;
}
.dshv-level {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: transparent;
}
.dshv-level-fill {
  display: block;
  height: 100%;
  background: var(--dsw-alias-state-success-primary);
  transition: width 90ms linear;
}
@keyframes dshv-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) {
  .dshv-live-dot { animation: none; }
  .dshv-level-fill { transition: none; }
}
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

    /** Chip icons. Shapes carry the meaning; the words next to them repeat it. */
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
      if (name === 'talking' || name === 'speech') {
        return h('svg', common,
          h('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }),
          h('path', { d: 'M5 11a7 7 0 0 0 14 0' }),
          h('path', { d: 'M12 18v3' }))
      }
      if (name === 'sending') {
        return h('svg', common,
          h('path', { d: 'M12 19V6' }),
          h('path', { d: 'M6 12l6-6 6 6' }))
      }
      if (name === 'thinking') {
        return h('svg', common,
          h('circle', { cx: 6, cy: 12, r: 1.4, fill: 'currentColor', stroke: 'none' }),
          h('circle', { cx: 12, cy: 12, r: 1.4, fill: 'currentColor', stroke: 'none' }),
          h('circle', { cx: 18, cy: 12, r: 1.4, fill: 'currentColor', stroke: 'none' }))
      }
      if (name === 'replying') {
        return h('svg', common,
          h('path', { d: 'M4 5h16v11H9l-5 4z' }))
      }
      if (name === 'speaking') {
        return h('svg', common,
          h('path', { d: 'M4 9h4l5-4v14l-5-4H4z' }),
          h('path', { d: 'M17 8a6 6 0 0 1 0 8' }))
      }
      if (name === 'nosignal') {
        return h('svg', common,
          h('path', { d: 'M4 4l16 16' }),
          h('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }))
      }
      if (name === 'waiting' || name === 'holding') {
        return h('svg', common,
          h('circle', { cx: 12, cy: 12, r: 9 }),
          h('path', { d: 'M12 7v5l3 2' }))
      }
      return h('svg', common,
        h('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }),
        h('path', { d: 'M5 11a7 7 0 0 0 14 0' }),
        h('path', { d: 'M12 18v3' }))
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
      const [micOn, setMicOn] = React.useState(false)
      const [voiceOn, setVoiceOn] = React.useState(true)
      const [activity, setActivity] = React.useState('idle')
      const [remain, setRemain] = React.useState(2)
      const [streaming, setStreaming] = React.useState(false)
      const [gate, setGate] = React.useState(null)
      const [holding, setHolding] = React.useState(false)
      const [holdLeft, setHoldLeft] = React.useState(0.5)
      const lastSound = React.useRef(0)
      const lastVoice = React.useRef(0)
      const idleFrom = React.useRef(0)
      const manual = React.useRef(false)
      const capture = React.useRef(null)
      const audio = React.useRef(null)
      const sources = React.useRef(new Set())
      const playhead = React.useRef(0)
      const speaking = React.useRef(false)
      const spoken = React.useRef('')
      const voiceRef = React.useRef(true)
      const silenceAt = React.useRef(0)
      const submitting = React.useRef(false)
      const busy = React.useRef(false)
      const abort = React.useRef(null)
      const body = React.useRef(null)
      const heard = React.useRef('')
      const jobs = React.useRef([])
      const working = React.useRef(false)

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
          // A browser without the microphone permission name cannot be read;
          // the capture attempt reports the truth.
          setMic({ state: 'prompt' })
        }
      }, [])

      /** Ask for capture once and release it immediately, so the state is real. */
      const requestMic = React.useCallback(async () => {
        const blocker = micBlocker()
        if (blocker !== null) return setMic({ state: blocker })
        setMic({ state: 'checking' })
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
          for (const track of stream.getTracks()) track.stop()
          setMic({ state: 'granted' })
        } catch (error) {
          const state = micFailure(error)
          setMic({ state })
          if (state === 'unknown') setNotice(t('error.mic', { message: error instanceof Error ? error.message : String(error) }))
        }
      }, [t])

      React.useEffect(() => {
        check()
        void readMic()
        return () => {
          abort.current?.abort()
          void teardown(capture.current)
          capture.current = null
        }
      }, [check])

      React.useEffect(() => {
        if (body.current !== null) body.current.scrollTop = body.current.scrollHeight
      }, [turns, phase, live])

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
        source.onended = () => {
          sources.current.delete(source)
          speaking.current = sources.current.size > 0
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
              const rate = Number(response.headers.get('x-sample-rate')) || 24000
              enqueuePcm(new Uint8Array(await response.arrayBuffer()), rate)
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
        const boundary = /[.!?…]+["')\]]*\s/
        for (;;) {
          const match = boundary.exec(text)
          if (match === null) break
          const end = match.index + match[0].length
          const sentence = text.slice(0, end).trim()
          text = text.slice(end)
          if (sentence !== '') void speak(sentence)
        }
        spoken.current = text
        if (final && text.trim() !== '') {
          void speak(text.trim())
          spoken.current = ''
        }
      }

      async function run(payload) {
        if (phase !== 'idle' || busy.current) return
        busy.current = true
        setNotice(null)
        setPhase('thinking')
        const controller = new AbortController()
        abort.current = controller
        let started = false
        spoken.current = ''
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
              spoken.current += event.text
              flushSentences(false)
            } else if (event.kind === 'done') {
              if (!started) {
                started = true
                append('assistant', event.text ?? '')
              }
              flushSentences(true)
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
        if (joined === null || joined.length < rate * 0.35) return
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
              // One lost phrase must not stop the rest, but the reason has to show.
              console.warn('[voicing] phrase failed', error)
              setNotice(t('error.transcribe', { message: error instanceof Error ? error.message : String(error) }))
            }
          }
        } finally {
          working.current = false
        }
      }, [t])

      /** Publish the live line and the ref it reads from, in one place. */
      function setLiveText(text) {
        heard.current = text
        setLive(text)
      }

      /** Send what has been heard so far as one turn, then keep listening. */
      const submitLive = React.useCallback(async () => {
        if (submitting.current || busy.current) return
        const text = heard.current.trim()
        if (text === '') return
        submitting.current = true
        try {
          setNotice(null)
          append('user', text)
          setLiveText('')
          const history = turns.map((turn) => ({ role: turn.role, content: turn.text }))
          await run({ text, history })
        } finally {
          submitting.current = false
        }
      }, [turns])

      /**
       * One clock for the whole live loop. It runs only while the window is
       * genuinely idle: no turn in flight, no reply being spoken, nothing on the
       * line waiting to be sent. Speaking resets it; 5 s of it closes the mic.
       */
      React.useEffect(() => {
        if (!micOn) return
        const timer = setInterval(() => {
          const now = Date.now()
          const quietFor = now - silenceAt.current
          const line = heard.current.trim()
          const busy = phase !== 'idle' || submitting.current || speaking.current
          if (busy) {
            idleFrom.current = 0
            return
          }
          if (idleFrom.current === 0) idleFrom.current = now
          const idleFor = now - idleFrom.current
          if (quietFor < 400) {
            setActivity('speech')
            return
          }
          if (line !== '') {
            setActivity('waiting')
            setRemain(Math.max(0, Math.ceil((1500 - quietFor) / 500) / 2))
            if (quietFor >= 1500 && !submitting.current) {
              setActivity('sending')
              void submitLive()
            }
            return
          }
          if (now - lastSound.current > 2500) {
            setActivity('nosignal')
            return
          }
          if (idleFor > 5000) {
            manual.current = false
            void stopListening()
            return
          }
          setActivity('listening')
          setRemain(Math.max(0, Math.ceil((5000 - idleFor) / 500) / 2))
        }, 200)
        return () => clearInterval(timer)
      }, [micOn, phase, submitLive])

      async function startListening() {
        setNotice(null)
        setActivity(manual.current ? 'talking' : 'listening')
        setLiveText('')
        silenceAt.current = Date.now()
        lastSound.current = Date.now()
        lastVoice.current = Date.now()
        idleFrom.current = 0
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
            // Ambient level, learned from the room instead of assumed: a fan or a
            // street keeps most rooms above any fixed threshold.
            noise: [],
            floor: 0.004,
            threshold: 0.012,
            hadSpeech: false,
          }
          // Silence closes a phrase, so its text can land while the user talks.
          processor.onaudioprocess = (event) => {
            const frame = new Float32Array(event.inputBuffer.getChannelData(0))
            let sum = 0
            for (let index = 0; index < frame.length; index++) sum += frame[index] * frame[index]
            const rms = Math.sqrt(sum / frame.length)
            state.ticks++
            if (state.ticks % 3 === 0) setLevel(Math.min(1, rms * 9))
            if (speaking.current) return
            if (rms > 0.001) lastSound.current = Date.now()
            // Calibrate on the first second, then judge against the room. The
            // floor is capped: if someone talks during calibration their voice
            // must not become the threshold, or the gate can never open again.
            if (state.noise.length < 6) {
              state.noise.push(rms)
              state.frames.push(frame)
              if (state.frames.length > 480) state.frames.shift()
              if (state.noise.length === 6) {
                const sorted = state.noise.slice().sort((left, right) => left - right)
                state.floor = Math.min(0.02, Math.max(0.0015, sorted[1]))
                state.threshold = Math.min(0.04, Math.max(0.006, state.floor * 2))
                state.noise = []
                console.info('[voicing] noise floor', state.floor.toFixed(4), 'threshold', state.threshold.toFixed(4))
                setGate({ floor: state.floor, threshold: state.threshold })
              }
              return
            }
            const voiced = rms > state.threshold || rms > 0.06
            if (!voiced) state.floor = Math.min(0.02, state.floor * 0.9 + rms * 0.1)
            state.frames.push(frame)
            if (state.frames.length > 480) state.frames.shift()
            if (voiced) {
              silenceAt.current = Date.now()
              lastVoice.current = Date.now()
              idleFrom.current = 0
              state.quiet = 0
              state.speech = true
              state.hadSpeech = true
            } else if (state.speech) {
              state.quiet++
              if (state.quiet >= 10) {
                state.speech = false
                const phrase = state.frames.slice()
                state.frames = state.frames.slice(-2)
                // A phrase that never crossed the gate is room noise, not speech.
                if (state.hadSpeech) void transcribeSegment(phrase, state.rate)
                state.hadSpeech = false
              }
            }
          }
          source.connect(processor)
          processor.connect(silence)
          silence.connect(context.destination)
          capture.current = state
          setMicOn(true)
        } catch (error) {
          setMicOn(false)
          const state = micFailure(error)
          if (state !== 'unknown') setMic({ state })
          setNotice(state === 'nodevice'
            ? t('error.noDevice')
            : t('error.mic', { message: error instanceof Error ? error.message : String(error) }))
        }
      }

      async function stopListening() {
        manual.current = false
        setMicOn(false)
        setActivity('idle')
        stopSpeaking()
        const state = capture.current
        capture.current = null
        if (state === null) return
        const tail = state.frames.slice()
        await teardown(state)
        // A phrase still in flight when the button was pressed deserves to land
        // before the turn is sent.
        if (heard.current.trim() === '') {
          const joined = flatten(tail)
          if (joined !== null && joined.length > 1600) await transcribeSegment(tail, state.rate)
        }
        if (heard.current.trim() !== '') await submitLive()
      }

      /**
       * Space is the whole control: hold it for 2 s to open the microphone, tap it
       * while open to send immediately. Live mode keeps listening afterwards.
       */
      const HOLD_SECONDS = 0.5
      const holdStart = React.useRef(0)
      const holdTimer = React.useRef(null)
      const justOpened = React.useRef(false)
      const openMic = React.useCallback(async () => {
        if (capture.current !== null) return
        manual.current = true
        setActivity('talking')
        await startListening()
      }, [startListening])

      const sendNow = React.useCallback(async () => {
        const state = capture.current
        if (state !== null) {
          const tail = state.frames.slice()
          state.frames = []
          if (tail.length > 1) await transcribeSegment(tail, state.rate)
        }
        if (heard.current.trim() === '') {
          setNotice(t('notice.nothing'))
          return
        }
        silenceAt.current = Date.now()
        setActivity('sending')
        await submitLive()
      }, [submitLive, transcribeSegment, t])

      const explain = React.useCallback(() => { setNotice(t('notice.hold')) }, [t])
      const spaceRef = React.useRef({ openMic, sendNow, micOn })
      spaceRef.current = { openMic, sendNow, micOn, explain }
      const armed = React.useRef({ collapsed, open })
      armed.current = { collapsed, open }

      React.useEffect(() => {
        const writable = (event) => {
          const target = event.target
          return !(target !== null && typeof target.closest === 'function'
            && target.closest('input, textarea, select, [contenteditable="true"]') !== null)
        }
        const onDown = (event) => {
          if (event.code !== 'Space' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
          if (armed.current.collapsed || !armed.current.open || !writable(event)) return
          event.preventDefault()
          if (spaceRef.current.micOn) return
          holdStart.current = Date.now()
          setHolding(true)
          setHoldLeft(HOLD_SECONDS)
          holdTimer.current = setInterval(() => {
            const left = HOLD_SECONDS - (Date.now() - holdStart.current) / 1000
            setHoldLeft(Math.max(0, Math.round(left * 10) / 10))
            if (left <= 0) {
              clearInterval(holdTimer.current)
              holdTimer.current = null
              justOpened.current = true
              setHolding(false)
              void spaceRef.current.openMic()
            }
          }, 100)
        }
        const onUp = (event) => {
          if (event.code !== 'Space') return
          const wasHolding = holdTimer.current !== null
          if (holdTimer.current !== null) {
            clearInterval(holdTimer.current)
            holdTimer.current = null
          }
          setHolding(false)
          // Releasing the same press that opened the microphone must not send.
          if (justOpened.current) {
            justOpened.current = false
            return
          }
          if (!spaceRef.current.micOn) {
            if (wasHolding) spaceRef.current.explain()
            return
          }
          if (!wasHolding) void spaceRef.current.sendNow()
        }
        window.addEventListener('keydown', onDown)
        window.addEventListener('keyup', onUp)
        return () => {
          window.removeEventListener('keydown', onDown)
          window.removeEventListener('keyup', onUp)
          if (holdTimer.current !== null) clearInterval(holdTimer.current)
        }
      }, [])

      function clearChat() {
        stopSpeaking()
        abort.current?.abort()
        abort.current = null
        setTurns([])
        setLiveText('')
        setNotice(null)
        setPhase('idle')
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

      const state = micOn ? 'working' : phase === 'thinking' ? 'working' : status.state
      const dot = state === 'checking' ? 'idle' : state
      const shown = holding ? 'holding'
        : phase === 'thinking' ? (streaming ? 'replying' : 'sending')
          : speaking.current ? 'speaking' : activity
      const activityText = shown === 'holding' ? t('activity.holding', { seconds: String(holdLeft) })
        : shown === 'nosignal' ? t('activity.noSignal')
        : shown === 'replying' ? t('activity.replying')
        : shown === 'talking' ? t('activity.talking')
        : shown === 'speech' ? t('activity.speech')
        : shown === 'waiting' ? t('activity.waiting', { seconds: String(remain) })
          : shown === 'sending' ? t('activity.sending')
          : shown === 'listening' && remain > 0 ? t('activity.listeningIn', { seconds: String(remain) })
            : shown === 'thinking' ? t('activity.thinking')
              : shown === 'speaking' ? t('activity.speaking')
                : t('activity.listening')
      const micBlocked = mic.state === 'denied' || mic.state === 'unsupported' || mic.state === 'insecure'
      const micText = mic.state === 'granted' ? t('mic.granted')
        : mic.state === 'denied' ? t('mic.denied')
          : mic.state === 'unsupported' ? t('mic.unsupported')
            : mic.state === 'insecure' ? t('mic.insecure')
              : mic.state === 'nodevice' ? t('error.noDevice')
                : mic.state === 'prompt' ? t('mic.prompt')
                  : mic.state === 'checking' ? t('mic.checking')
                    : t('mic.unknown')
      const micHint = mic.state === 'denied' ? t('mic.deniedHint')
        : mic.state === 'unsupported' ? t('mic.unsupportedHint')
          : mic.state === 'insecure' ? t('mic.insecureHint')
            : mic.state === 'nodevice' ? t('mic.blockedVoice')
              : null
      const detail = micOn
        ? t('status.listening')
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
            onClick: () => {
              const next = !voiceOn
              setVoiceOn(next)
              voiceRef.current = next
              if (!next) stopSpeaking()
            },
            title: voiceOn ? t('window.mute') : t('window.unmute'),
            'aria-label': voiceOn ? t('window.mute') : t('window.unmute'),
            'aria-pressed': voiceOn ? 'true' : 'false',
          }, voiceOn ? '🔊' : '🔇'),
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
          micOn || holding || phase !== 'idle'
            ? h('div', {
              className: 'dshv-activity',
              'data-state': shown,
              role: 'status',
              'aria-live': 'polite',
              title: gate === null ? undefined : `noise ${gate.floor.toFixed(4)} · gate ${gate.threshold.toFixed(4)}`,
            },
              h('span', { className: 'dshv-activity-glyph', 'aria-hidden': 'true' }, h(Icon, { name: shown })),
              h('span', { className: 'dshv-activity-text' }, activityText))
            : h('p', { className: 'dshv-note', 'data-tone': status.state === 'missing' || status.state === 'offline' ? 'error' : undefined }, detail),
          notice === null ? null : h('p', { className: 'dshv-note', 'data-tone': 'error', role: 'alert' }, notice),
          h('div', { className: 'dshv-mic', 'data-state': mic.state, role: micBlocked ? 'alert' : undefined },
            h('div', { className: 'dshv-mic-body' },
              h('span', { className: 'dshv-mic-line' },
                h('span', { className: 'dshv-mic-label' }, t('mic.label')),
                h('span', { className: 'dshv-mic-value' }, micText)),
              micHint === null ? null : h('p', { className: 'dshv-mic-hint' }, micHint)),
            micOn
              ? h('div', { className: 'dshv-level', 'aria-hidden': 'true' },
                h('span', { className: 'dshv-level-fill', style: { width: `${Math.round(level * 100)}%` } }))
              : null,
            mic.state === 'denied' || mic.state === 'prompt' || mic.state === 'nodevice'
              ? h('button', {
                className: 'dshv-btn',
                disabled: mic.state === 'checking',
                onClick: () => { void requestMic() },
                title: t('mic.check'),
              }, mic.state === 'checking' ? t('mic.checking') : t('mic.check'))
              : null),
          h('div', { className: 'dshv-body', ref: body, 'aria-live': 'polite' },
            turns.length === 0 && live === ''
              ? h('div', { className: 'dshv-empty' },
                h('strong', null, t('empty.title')),
                h('span', null, t('empty.hint')))
              : null,
            live === '' ? null : h('div', { className: 'dshv-row', 'data-role': 'user', 'data-live': 'true' },
              h('span', { className: 'dshv-who' }, t('text.you')),
              h('p', { className: 'dshv-text' }, live),
              micOn ? h('span', { className: 'dshv-live-dot', 'aria-hidden': 'true' }) : null),
            turns.map((turn, index) => h('div', {
                key: `${index}-${turn.role}`,
                className: 'dshv-row',
                'data-role': turn.role,
              },
              h('span', { className: 'dshv-who' }, turn.role === 'user' ? t('text.you') : t('text.assistant')),
              h('p', { className: 'dshv-text' }, turn.text))),
          ),
          h('footer', { className: 'dshv-footer' },
            h('button', {
              className: 'dshv-btn',
              'data-tone': micOn ? undefined : 'primary',
              'data-recording': micOn ? 'true' : 'false',
              disabled: status.state === 'offline' || status.state === 'missing' || (micBlocked && !micOn),
              onClick: () => { void (micOn ? stopListening() : startListening()) },
              title: micOn ? t('mic.stop') : t('mic.start'),
              'aria-pressed': micOn ? 'true' : 'false',
            }, micOn ? '■' : '●'),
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

    return { inject: ['slots', 'locale'], apply, encodeWav, resample, micBlocker, micFailure, VoicingWindow }
  },
})

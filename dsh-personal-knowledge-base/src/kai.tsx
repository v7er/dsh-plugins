import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import {
  getKaiState,
  kaiAttempt,
  kaiAsrInstall,
  kaiAutoSetup,
  kaiCoach,
  kaiIngest,
  kaiPractice,
  kaiPracticeGet,
  kaiPull,
  kaiSpeak,
  kaiSync,
  kaiTranscribe,
  kaiTtsInstall,
  kaiTtsPrepare,
  kaiTtsRemove,
  updateSettings,
  type KaiAutoSetupResult,
  type KaiJob,
  type KaiPracticeData,
  type KaiPracticePrompt,
  type KaiSettingsView,
  type KaiState,
  type KaiToolAction,
  type KaiSettingsPatch,
  type KbState,
  type KbSettingsPatch,
} from './api.ts'
import { ConfirmDialog, Modal } from './dialogs.tsx'
import { useT } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { getKaiToolsOpen } from './kai-context.ts'
import { encodeWav } from './wav.ts'
import { speechSegments } from './kai-speech.ts'
import { readAudioDevicePrefs, saveAudioDevicePrefs, type AudioDevicePrefs } from './audio-devices.ts'
import { storedVoiceLanguage, type VoiceLanguage } from './voice-language.ts'

export type KaiTab = 'coach' | 'practice' | 'sources' | 'deployment' | 'setup'
type Phase = 'idle' | 'listening' | 'recording' | 'transcribing' | 'thinking' | 'speaking'
const VOICE_LANGUAGE_KEY = 'dsh-kb:kai:voice-language'

interface Turn {
  role: 'user' | 'assistant'
  text: string
  actions?: KaiToolAction[]
  credits?: Array<{ id: string; item: string; stage: string }>
}

interface SavedChat {
  turns: Turn[]
  draft: string
}

function appendSavedChat(key: string, turn: Turn, before?: Turn, draft = '', notify = false): void {
  try {
    const saved = readSavedChat(key)
    const turns = [...saved.turns]
    const last = turns[turns.length - 1]
    if (before !== undefined && (last === undefined || last.role !== before.role || last.text !== before.text)) {
      turns.push(before)
    }
    turns.push(turn)
    const stored = turns.slice(-40)
    window.localStorage.setItem(key, JSON.stringify({ turns: stored, draft }))
    if (notify) window.dispatchEvent(new CustomEvent('dsh-kb:kai-chat-saved', { detail: { key, turns: stored } }))
  } catch {
    // Storage can be unavailable; the chat still works.
  }
}

function readSavedChat(key: string): SavedChat {
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === null) return { turns: [], draft: '' }
    const value = JSON.parse(raw) as { turns?: unknown; draft?: unknown }
    const turns: Turn[] = []
    if (Array.isArray(value.turns)) {
      for (const item of value.turns.slice(-40)) {
        if (typeof item !== 'object' || item === null) continue
        const entry = item as Record<string, unknown>
        if ((entry.role !== 'user' && entry.role !== 'assistant') || typeof entry.text !== 'string') continue
        const actions = Array.isArray(entry.actions)
          ? entry.actions.flatMap(action => {
              if (typeof action !== 'object' || action === null) return []
              const value = action as Record<string, unknown>
              if (typeof value.name !== 'string' || typeof value.ok !== 'boolean' || typeof value.detail !== 'string') return []
              return [{ name: value.name, ok: value.ok, detail: value.detail }]
            })
          : undefined
        const credits = Array.isArray(entry.credits)
          ? entry.credits.flatMap(credit => {
              if (typeof credit !== 'object' || credit === null) return []
              const value = credit as Record<string, unknown>
              if (typeof value.id !== 'string' || typeof value.item !== 'string' || typeof value.stage !== 'string') return []
              return [{ id: value.id, item: value.item, stage: value.stage }]
            })
          : undefined
        turns.push({
          role: entry.role,
          text: entry.text,
          ...(actions !== undefined && actions.length > 0 ? { actions } : {}),
          ...(credits !== undefined && credits.length > 0 ? { credits } : {}),
        })
      }
    }
    return { turns, draft: typeof value.draft === 'string' ? value.draft : '' }
  } catch {
    return { turns: [], draft: '' }
  }
}

interface PracticeRun {
  path: string
  data: KaiPracticeData
  index: number
  answer: string
  feedback: string
  checked: boolean
  actions: KaiToolAction[]
  finished: boolean
}

interface KaiForm {
  geminiKey: string
  geminiModel: string
  geminiBaseUrl: string
}

const EMPTY_KAI: KaiSettingsView = {
  geminiModel: 'gemini-2.5-flash',
  geminiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  sttUrl: '',
  sttModel: 'cohere-transcribe-03-2026',
  kokoroUrl: '',
  kokoroVoice: 'af_heart',
  vieneuUrl: '',
  vieneuVoice: 'default',
  notebookUrl: '',
  notebookId: '',
  syncFolders: [],
  syncIntervalMinutes: 0,
  language: 'en',
  helperLanguage: 'vi',
  hasGeminiKey: false,
  hasSttKey: false,
  hasNotebookKey: false,
}

export const KAI_TABS: readonly KaiTab[] = ['practice', 'deployment', 'setup']

const AUTO_FIELD_KEYS: Record<string, string> = {
  geminiKey: 'kai.setup.geminiKey',
  geminiModel: 'kai.setup.geminiModel',
  geminiBaseUrl: 'kai.setup.geminiBase',
}

const STAGES = ['captured', 'primed', 'rehearsed', 'deployed', 'consolidated'] as const

function toForm(settings: KaiSettingsView): KaiForm {
  return {
    geminiKey: '',
    geminiModel: settings.geminiModel,
    geminiBaseUrl: settings.geminiBaseUrl,
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const value = typeof reader.result === 'string' ? reader.result : ''
      const comma = value.indexOf(',')
      resolve(comma === -1 ? '' : value.slice(comma + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'))
    reader.readAsDataURL(file)
  })
}

function base64ToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: mime })
}

async function blobToWav16k(blob: Blob): Promise<Blob> {
  const AudioCtor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (AudioCtor === undefined || typeof OfflineAudioContext === 'undefined') throw new Error('Audio conversion is unavailable')
  const context = new AudioCtor()
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer())
    const frames = Math.max(1, Math.ceil(decoded.duration * 16000))
    const offline = new OfflineAudioContext(1, frames, 16000)
    const source = offline.createBufferSource()
    source.buffer = decoded
    source.connect(offline.destination)
    source.start()
    const rendered = await offline.startRendering()
    return new Blob([encodeWav(rendered.getChannelData(0), 16000)], { type: 'audio/wav' })
  } finally {
    await context.close().catch(() => {})
  }
}

function stageLabel(stage: string, t: (key: string) => string): string {
  const known = (STAGES as readonly string[]).includes(stage)
  return known ? t(`kai.stage.${stage}`) : stage
}

interface KaiPanelProps {
  kb?: KbState
  activePath: string
  activeSelection: string
  onOpenNote: (path: string) => void
  onRefresh: () => Promise<void>
  onOpenFull?: (tab: KaiTab) => void
  onCloseChat?: () => void
  initialTab?: KaiTab
  variant?: 'dialog' | 'chat'
  storageKey?: string
}

interface KaiDialogProps {
  kb: KbState
  activePath: string
  activeSelection: string
  onClose: () => void
  onOpenNote: (path: string) => void
  onRefresh: () => Promise<void>
  initialTab?: KaiTab
}

function KaiPanel({
  kb,
  activePath,
  activeSelection,
  onOpenNote,
  onRefresh,
  onOpenFull,
  onCloseChat,
  initialTab = 'practice',
  variant = 'dialog',
  storageKey = 'default',
}: KaiPanelProps): ReactNode {
  const t = useT()
  const [tab, setTab] = useState<KaiTab>(variant === 'chat' ? 'coach' : initialTab)
  const [kai, setKai] = useState<KaiState | null>(null)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const savedChatRef = useRef<SavedChat | null>(null)
  if (savedChatRef.current === null) {
    savedChatRef.current = variant === 'chat' ? readSavedChat(`dsh-kb:kai-chat:${storageKey}`) : { turns: [], draft: '' }
  }
  const [turns, setTurns] = useState<Turn[]>(savedChatRef.current.turns)
  const [draft, setDraft] = useState(savedChatRef.current.draft)
  const [clearOpen, setClearOpen] = useState(false)
  const [coachBusy, setCoachBusy] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [listening, setListening] = useState(false)
  const [speakReplies, setSpeakReplies] = useState(true)
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguage>(() => {
    try {
      return storedVoiceLanguage(window.localStorage.getItem(VOICE_LANGUAGE_KEY))
    } catch {
      return 'auto'
    }
  })
  const [audioPrefs, setAudioPrefs] = useState<AudioDevicePrefs>(() => readAudioDevicePrefs())
  const [audioInputs, setAudioInputs] = useState<Array<{ id: string; label: string }>>([])
  const [audioOutputs, setAudioOutputs] = useState<Array<{ id: string; label: string }>>([])
  const [audioBusy, setAudioBusy] = useState(false)
  const [audioError, setAudioError] = useState('')
  const [practice, setPractice] = useState<PracticeRun | null>(null)
  const [practiceBusy, setPracticeBusy] = useState(false)
  const [youtube, setYoutube] = useState('')
  const [ingestBusy, setIngestBusy] = useState(false)
  const [syncBusy, setSyncBusy] = useState(false)
  const [pullBusy, setPullBusy] = useState(false)
  const [setupBusy, setSetupBusy] = useState(false)
  const [asrBusy, setAsrBusy] = useState(false)
  const [ttsBusy, setTtsBusy] = useState<'' | 'install' | 'kokoro' | 'vieneu' | 'remove'>('')
  const [ttsTestBusy, setTtsTestBusy] = useState<'' | 'auto' | 'kokoro' | 'vieneu'>('')
  const [ttsRemoveOpen, setTtsRemoveOpen] = useState<'kokoro' | 'vieneu' | null>(null)
  const [autoBusy, setAutoBusy] = useState(false)
  const [autoResult, setAutoResult] = useState<KaiAutoSetupResult | null>(null)
  const [advancingId, setAdvancingId] = useState('')
  const [form, setForm] = useState<KaiForm>(() => toForm(kb?.settings.kai ?? EMPTY_KAI))
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const turnsRef = useRef<Turn[]>(turns)
  turnsRef.current = turns
  const draftRef = useRef(draft)
  draftRef.current = draft
  const practiceRef = useRef<PracticeRun | null>(practice)
  practiceRef.current = practice
  const tabRef = useRef<KaiTab>(tab)
  tabRef.current = tab
  const kaiRef = useRef<KaiState | null>(kai)
  kaiRef.current = kai
  const activePathRef = useRef(activePath)
  activePathRef.current = activePath
  const activeSelectionRef = useRef(activeSelection)
  activeSelectionRef.current = activeSelection
  const speakRepliesRef = useRef(speakReplies)
  speakRepliesRef.current = speakReplies
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh
  const mountedRef = useRef(true)
  const visibleRef = useRef(true)
  const turnsBoxRef = useRef<HTMLDivElement | null>(null)
  const listeningRef = useRef(false)
  const speakingRef = useRef(false)
  const startingRef = useRef(false)
  const micRequestRef = useRef(0)
  const coachBusyRef = useRef(false)
  const practiceBusyRef = useRef(false)
  const advancingRef = useRef('')
  const speakCancelledRef = useRef(false)

  useEffect(() => {
    try {
      window.localStorage.setItem(VOICE_LANGUAGE_KEY, voiceLanguage)
    } catch {
      // Storage can be unavailable; the choice still applies for this session.
    }
  }, [voiceLanguage])

  useEffect(() => {
    if (variant !== 'chat') return
    try {
      window.localStorage.setItem(`dsh-kb:kai-chat:${storageKey}`, JSON.stringify({ turns: turns.slice(-40), draft }))
    } catch {
      // Storage can be unavailable; the chat still works.
    }
  }, [draft, storageKey, turns, variant])

  useEffect(() => () => {
    if (variant !== 'chat') return
    try {
      window.localStorage.setItem(`dsh-kb:kai-chat:${storageKey}`, JSON.stringify({ turns: turnsRef.current.slice(-40), draft: draftRef.current }))
    } catch {
      // Storage can be unavailable; the chat still works.
    }
  }, [storageKey, variant])

  useEffect(() => {
    if (variant !== 'chat') return
    const key = `dsh-kb:kai-chat:${storageKey}`
    const onSaved = (event: Event): void => {
      const detail = (event as CustomEvent<{ key?: string; turns?: Turn[] }>).detail
      if (detail?.key !== key || !Array.isArray(detail.turns)) return
      setTurns(previous => detail.turns !== undefined && detail.turns.length > previous.length ? detail.turns : previous)
    }
    window.addEventListener('dsh-kb:kai-chat-saved', onSaved)
    return () => window.removeEventListener('dsh-kb:kai-chat-saved', onSaved)
  }, [storageKey, variant])

  interface MicSession {
    context: AudioContext
    stream: MediaStream
    analyser: AnalyserNode
    timer: number
    data: Uint8Array<ArrayBuffer>
  }

  const panelRef = useRef<HTMLDivElement | null>(null)
  const micRef = useRef<MicSession | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const speechFramesRef = useRef(0)
  const silenceFramesRef = useRef(0)
  const discardRef = useRef(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const currentStopRef = useRef<(() => void) | null>(null)

  const refreshKai = useCallback(async (): Promise<void> => {
    try {
      const next = await getKaiState()
      if (!mountedRef.current) return
      setKai(next)
      setLoadError('')
    } catch (failure) {
      if (mountedRef.current) setLoadError(errorText(failure))
    }
  }, [])

  const refreshAudioDevices = useCallback(async (requestAccess = false): Promise<void> => {
    const media = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices
    if (media?.enumerateDevices === undefined) {
      setAudioError(t('kai.audio.unsupported'))
      return
    }
    setAudioBusy(true)
    try {
      if (requestAccess && media.getUserMedia !== undefined) {
        const stream = await media.getUserMedia({ audio: true })
        stream.getTracks().forEach(track => { track.stop() })
      }
      const devices = await media.enumerateDevices()
      const choices = (kind: MediaDeviceKind, fallbackKey: string): Array<{ id: string; label: string }> =>
        devices
          .filter(device => device.kind === kind && device.deviceId !== '' && device.deviceId !== 'default')
          .map((device, index) => ({ id: device.deviceId, label: device.label || t(fallbackKey, { index: index + 1 }) }))
      setAudioInputs(choices('audioinput', 'kai.audio.microphone'))
      setAudioOutputs(choices('audiooutput', 'kai.audio.speaker'))
      setAudioError('')
    } catch (failure) {
      setAudioError(errorText(failure))
    } finally {
      setAudioBusy(false)
    }
  }, [t])

  const changeAudioPrefs = (patch: Partial<AudioDevicePrefs>): void => {
    const next = { ...audioPrefs, ...patch }
    setAudioPrefs(next)
    saveAudioDevicePrefs(next)
  }

  useEffect(() => {
    if (tab !== 'setup') return undefined
    void refreshAudioDevices(false)
    const media = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices
    if (media?.addEventListener === undefined) return undefined
    const onDeviceChange = (): void => { void refreshAudioDevices(false) }
    media.addEventListener('devicechange', onDeviceChange)
    return () => media.removeEventListener('devicechange', onDeviceChange)
  }, [refreshAudioDevices, tab])

  useEffect(() => {
    void refreshKai()
    void onRefreshRef.current()
  }, [refreshKai])

  const processingJobs = kai?.jobs.some(job => job.status === 'processing') === true
  const hadProcessingJobs = useRef(false)
  const announcedJobsRef = useRef(new Set<string>())
  useEffect(() => {
    if (!processingJobs) return undefined
    hadProcessingJobs.current = true
    const timer = window.setInterval(() => { void refreshKai() }, 1500)
    return () => { window.clearInterval(timer) }
  }, [processingJobs, refreshKai])

  const handleTranscriptRef = useRef<(value: string) => Promise<void>>(async () => {})
  const finishRecordingRef = useRef<(blob: Blob) => Promise<void>>(async () => {})
  const stopSpeakingRef = useRef<() => void>(() => {})

  const stopSpeaking = (): void => {
    speakCancelledRef.current = true
    currentStopRef.current?.()
    currentStopRef.current = null
    audioRef.current = null
    speakingRef.current = false
    if (!mountedRef.current) return
    if (listeningRef.current) setPhase(recorderRef.current === null ? 'listening' : 'recording')
    else setPhase('idle')
  }

  const clearMessage = (): void => {
    setError('')
    setNotice('')
  }

  const clearChatHistory = (): void => {
    turnsRef.current = []
    setTurns([])
    savedChatRef.current = { turns: [], draft }
    try {
      window.localStorage.removeItem(`dsh-kb:kai-chat:${storageKey}`)
    } catch {
      // Storage can be unavailable; the visible history still clears.
    }
    setClearOpen(false)
  }

  const finishRecording = async (blob: Blob): Promise<void> => {
    if (!mountedRef.current) return
    if (blob.size < 400) {
      setPhase(listeningRef.current ? 'listening' : 'idle')
      return
    }
    setPhase('transcribing')
    try {
      let payload = blob
      try {
        payload = await blobToWav16k(blob)
      } catch {
        // Fall back to the recorded format for an external transcription endpoint.
      }
      const base64 = await fileToBase64(payload)
      if (base64 === '') throw new Error('The recording is empty')
      if (!mountedRef.current) return
      const result = await kaiTranscribe(base64, payload.type || 'audio/webm', voiceLanguage === 'auto' ? undefined : voiceLanguage)
      if (!mountedRef.current) return
      const value = result.text.trim()
      if (value === '') {
        setError(t('kai.error.noSpeech'))
        setPhase(listeningRef.current ? 'listening' : 'idle')
        return
      }
      await handleTranscriptRef.current(value)
    } catch (failure) {
      if (!mountedRef.current) return
      setError(errorText(failure))
      if (listeningRef.current && !speakingRef.current) setPhase('listening')
      else if (!speakingRef.current) setPhase('idle')
    }
  }

  finishRecordingRef.current = finishRecording

  const beginRecording = (): void => {
    const session = micRef.current
    if (session === null || recorderRef.current !== null) return
    if (typeof MediaRecorder === 'undefined') {
      setError(t('kai.error.recorder'))
      return
    }
    let mime = ''
    for (const candidate of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
      if (MediaRecorder.isTypeSupported(candidate)) {
        mime = candidate
        break
      }
    }
    let recorder: MediaRecorder
    try {
      recorder = mime === '' ? new MediaRecorder(session.stream) : new MediaRecorder(session.stream, { mimeType: mime })
    } catch (failure) {
      setError(errorText(failure))
      return
    }
    chunksRef.current = []
    recorder.ondataavailable = event => {
      if (event.data.size > 0) chunksRef.current.push(event.data)
    }
    recorder.onstop = () => {
      const chunks = chunksRef.current
      chunksRef.current = []
      recorderRef.current = null
      if (discardRef.current) {
        discardRef.current = false
        return
      }
      const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' })
      void finishRecordingRef.current(blob)
    }
    recorder.start()
    recorderRef.current = recorder
    speechFramesRef.current = 0
    silenceFramesRef.current = 0
    setPhase('recording')
  }

  const startListening = async (): Promise<void> => {
    if (listeningRef.current || startingRef.current) return
    clearMessage()
    const ready = kaiRef.current?.ready
    if (ready?.gemini !== true || ready?.stt !== true) {
      setError(t('kai.error.voiceUnset'))
      return
    }
    if (typeof navigator === 'undefined' || navigator.mediaDevices?.getUserMedia === undefined) {
      setError(t('kai.error.micUnsupported'))
      return
    }
    const requestId = micRequestRef.current + 1
    micRequestRef.current = requestId
    startingRef.current = true
    let stream: MediaStream | null = null
    let context: AudioContext | null = null
    try {
      stopSpeakingRef.current()
      const constraints: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      const inputId = readAudioDevicePrefs().inputId
      if (inputId !== '') constraints.deviceId = { ideal: inputId }
      stream = await navigator.mediaDevices.getUserMedia({ audio: constraints })
      if (micRequestRef.current !== requestId) {
        stream.getTracks().forEach(track => { track.stop() })
        return
      }
      const AudioCtor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AudioCtor === undefined) throw new Error(t('kai.error.audioContext'))
      context = new AudioCtor()
      await context.resume()
      if (micRequestRef.current !== requestId) {
        stream.getTracks().forEach(track => { track.stop() })
        void context.close().catch(() => {})
        return
      }
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      source.connect(analyser)
      const data = new Uint8Array(analyser.fftSize)
      const timer = window.setInterval(() => {
        const session = micRef.current
        if (session === null) return
        session.analyser.getByteTimeDomainData(session.data)
        let sum = 0
        for (let index = 0; index < session.data.length; index += 1) {
          const value = ((session.data[index] ?? 128) - 128) / 128
          sum += value * value
        }
        const rms = Math.sqrt(sum / session.data.length)
        const speaking = speakingRef.current
        if (speaking) {
          if (rms > 0.18 && recorderRef.current === null) {
            stopSpeakingRef.current()
            speechFramesRef.current = 3
          }
          return
        }
        if (recorderRef.current !== null) {
          if (rms < 0.025) silenceFramesRef.current += 1
          else silenceFramesRef.current = 0
          if (silenceFramesRef.current >= 18) {
            silenceFramesRef.current = 0
            recorderRef.current.stop()
          }
          return
        }
        if (rms > 0.04) speechFramesRef.current += 1
        else speechFramesRef.current = 0
        if (speechFramesRef.current >= 3) {
          speechFramesRef.current = 0
          beginRecording()
        }
      }, 60)
      micRef.current = { context, stream, analyser, timer, data }
      startingRef.current = false
      listeningRef.current = true
      setListening(true)
      setPhase('listening')
    } catch (failure) {
      stream?.getTracks().forEach(track => { track.stop() })
      void context?.close().catch(() => {})
      if (micRequestRef.current !== requestId) return
      startingRef.current = false
      setError(errorText(failure))
      setPhase('idle')
    }
  }

  const stopListening = (): void => {
    micRequestRef.current += 1
    startingRef.current = false
    listeningRef.current = false
    setListening(false)
    const session = micRef.current
    if (session !== null) {
      window.clearInterval(session.timer)
      session.stream.getTracks().forEach(track => { track.stop() })
      void session.context.close().catch(() => {})
      micRef.current = null
    }
    if (recorderRef.current !== null) {
      discardRef.current = true
      try {
        recorderRef.current.stop()
      } catch {
        recorderRef.current = null
      }
    }
    if (!speakingRef.current) setPhase('idle')
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      micRequestRef.current += 1
      startingRef.current = false
      listeningRef.current = false
      const session = micRef.current
      if (session !== null) {
        window.clearInterval(session.timer)
        session.stream.getTracks().forEach(track => { track.stop() })
        void session.context.close().catch(() => {})
        micRef.current = null
      }
      if (recorderRef.current !== null) {
        discardRef.current = true
        try {
          recorderRef.current.stop()
        } catch {
          recorderRef.current = null
        }
      }
      stopSpeakingRef.current()
    }
  }, [])

  // The rightbar keeps this panel mounted when another tab is shown; silence it then.
  useEffect(() => {
    const element = panelRef.current
    if (element === null || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(entries => {
      const entry = entries[0]
      if (entry === undefined) return
      visibleRef.current = entry.isIntersecting
      if (entry.isIntersecting) return
      stopListening()
      stopSpeakingRef.current()
    })
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [])

  useEffect(() => {
    const onStop = (): void => {
      stopListening()
      stopSpeakingRef.current()
    }
    window.addEventListener('dsh-kb:kai-stop', onStop)
    return () => { window.removeEventListener('dsh-kb:kai-stop', onStop) }
  }, [])

  useEffect(() => {
    const box = turnsBoxRef.current
    if (box !== null) box.scrollTop = box.scrollHeight
  }, [turns.length])

  const playAudio = (base64: string, mime: string): Promise<void> => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(base64ToBlob(base64, mime))
      const audio = new Audio(url)
      audioRef.current = audio
      let settled = false
      const finish = (): void => {
        if (settled) return
        settled = true
        URL.revokeObjectURL(url)
        if (audioRef.current === audio) audioRef.current = null
        if (currentStopRef.current === stop) currentStopRef.current = null
        resolve()
      }
      const stop = (): void => {
        audio.pause()
        finish()
      }
      const start = (): void => {
        if (settled) return
        void audio.play().catch(() => {
          if (mountedRef.current) setError(t('kai.error.playAudio'))
          finish()
        })
      }
      currentStopRef.current = stop
      audio.onended = finish
      audio.onerror = finish
      const sinkAudio = audio as HTMLAudioElement & { setSinkId?: (deviceId: string) => Promise<void> }
      const outputId = readAudioDevicePrefs().outputId
      if (outputId !== '' && typeof sinkAudio.setSinkId === 'function') {
        void sinkAudio.setSinkId(outputId).then(start, start)
      } else {
        start()
      }
    })
  }

  const speakReply = async (value: string): Promise<void> => {
    if (!mountedRef.current || !visibleRef.current || !speakRepliesRef.current) return
    if (variant === 'chat' && getKaiToolsOpen()) return
    const clean = value.replace(/[*_`#>]/g, '').trim()
    if (clean === '') return
    const ready = kaiRef.current?.ready
    if (ready !== undefined && !ready.ttsKokoro && !ready.ttsVieneu) return
    speakCancelledRef.current = false
    speakingRef.current = true
    setPhase('speaking')
    const segments = speechSegments(clean)
    for (const segment of segments) {
      if (!mountedRef.current || speakCancelledRef.current) break
      try {
        const response = await kaiSpeak(segment.text)
        if (!mountedRef.current) break
        for (const audio of response.segments) {
          if (!mountedRef.current || speakCancelledRef.current) break
          if (audio.error !== undefined) {
            setError(audio.error)
            continue
          }
          if (audio.audioBase64 === undefined) continue
          await playAudio(audio.audioBase64, audio.mimeType ?? 'audio/mpeg')
        }
      } catch (failure) {
        if (mountedRef.current) setError(errorText(failure))
        break
      }
    }
    speakingRef.current = false
    if (mountedRef.current && !speakCancelledRef.current) {
      if (listeningRef.current) setPhase(recorderRef.current === null ? 'listening' : 'recording')
      else setPhase('idle')
    }
  }

  useEffect(() => {
    if (processingJobs) return
    if (!hadProcessingJobs.current) return
    hadProcessingJobs.current = false
    void onRefreshRef.current()
    const ready = kaiRef.current?.jobs.find(job => job.status === 'ready' && !announcedJobsRef.current.has(job.id))
    const voiceReady = kaiRef.current?.ready
    if (ready === undefined || !visibleRef.current || !speakRepliesRef.current) return
    if (variant === 'chat' && getKaiToolsOpen()) return
    if (voiceReady?.ttsKokoro !== true && voiceReady?.ttsVieneu !== true) return
    announcedJobsRef.current.add(ready.id)
    void speakReply(t('kai.sources.readyNotice', { title: ready.title }))
  }, [processingJobs, speakReply, t])

  const runCoach = async (value: string): Promise<void> => {
    const input = value.trim()
    if (input === '' || coachBusyRef.current) return
    if (kaiRef.current?.ready.gemini !== true) {
      setError(t('kai.error.geminiUnset'))
      return
    }
    clearMessage()
    stopSpeakingRef.current()
    coachBusyRef.current = true
    setCoachBusy(true)
    setPhase('thinking')
    const history = turnsRef.current.slice(-10).map(turn => ({ role: turn.role, text: turn.text }))
    setTurns(previous => [...previous, { role: 'user', text: input }])
    try {
      const result = await kaiCoach({
        transcript: input,
        activeNotePath: activePathRef.current,
        activeSelection: activeSelectionRef.current,
        mode: 'conversation',
        history,
      })
      const assistantTurn: Turn = {
        role: 'assistant',
        text: result.reply,
        actions: result.actions,
        credits: result.credits,
      }
      // A navigation can unmount this panel while the reply is in flight.
      // Store the reply before the mounted check so the conversation survives.
      const unmounted = !mountedRef.current
      appendSavedChat(`dsh-kb:kai-chat:${storageKey}`, assistantTurn, { role: 'user', text: input }, draftRef.current, unmounted)
      if (unmounted) return
      setTurns(previous => [...previous, assistantTurn])
      void speakReply(result.reply)
      void refreshKai()
      void onRefreshRef.current()
    } catch (failure) {
      if (mountedRef.current) setError(errorText(failure))
    } finally {
      coachBusyRef.current = false
      if (mountedRef.current) {
        setCoachBusy(false)
        if (!speakingRef.current && !listeningRef.current) setPhase('idle')
        else if (!speakingRef.current) setPhase(recorderRef.current === null ? 'listening' : 'recording')
      }
    }
  }

  const checkPractice = async (answer: string): Promise<void> => {
    const current = practiceRef.current
    if (current === null || current.finished || practiceBusyRef.current) return
    const prompt = current.data.prompts[current.index]
    if (prompt === undefined) return
    if (answer.trim() === '') {
      setError(t('kai.practice.answerRequired'))
      return
    }
    if (kaiRef.current?.ready.gemini !== true) {
      setError(t('kai.error.geminiUnset'))
      return
    }
    clearMessage()
    stopSpeakingRef.current()
    practiceBusyRef.current = true
    setPracticeBusy(true)
    setPhase('thinking')
    setPractice({ ...current, answer, feedback: '', checked: false, actions: [] })
    try {
      const result = await kaiCoach({
        transcript: answer,
        activeNotePath: current.path,
        activeSelection: prompt.text,
        mode: 'practice',
        history: [],
      })
      if (!mountedRef.current) return
      setPractice(previous => previous === null ? previous : {
        ...previous,
        answer,
        feedback: result.reply,
        checked: true,
        actions: result.actions,
      })
      void speakReply(result.reply)
      void refreshKai()
      void onRefreshRef.current()
    } catch (failure) {
      if (mountedRef.current) setError(errorText(failure))
    } finally {
      practiceBusyRef.current = false
      if (mountedRef.current) {
        setPracticeBusy(false)
        if (!speakingRef.current && !listeningRef.current) setPhase('idle')
        else if (!speakingRef.current) setPhase(recorderRef.current === null ? 'listening' : 'recording')
      }
    }
  }

  const handleTranscript = async (value: string): Promise<void> => {
    if (variant === 'chat') {
      await runCoach(value)
      return
    }
    const current = practiceRef.current
    if (current !== null && !current.finished) {
      await checkPractice(value)
      return
    }
    setError(t('kai.practice.startFirst'))
  }

  handleTranscriptRef.current = handleTranscript
  stopSpeakingRef.current = stopSpeaking

  const startPractice = async (path: string): Promise<void> => {
    clearMessage()
    try {
      const data = await kaiPracticeGet(path)
      if (data.prompts.length === 0) {
        setError(t('kai.practice.empty'))
        return
      }
      setPractice({ path: data.path, data, index: 0, answer: '', feedback: '', checked: false, actions: [], finished: false })
      setTab('practice')
    } catch (failure) {
      setError(errorText(failure))
    }
  }

  const createFromOpen = async (): Promise<void> => {
    if (activePath === '') return
    clearMessage()
    try {
      const result = await kaiPractice(activePath)
      await refreshKai()
      void onRefreshRef.current()
      setNotice(t('kai.practice.created', { path: result.path }))
      await startPractice(result.path)
    } catch (failure) {
      setError(errorText(failure))
    }
  }

  const markPassed = async (): Promise<void> => {
    const current = practiceRef.current
    if (current === null || current.finished || practiceBusyRef.current) return
    const prompt = current.data.prompts[current.index]
    if (prompt === undefined) return
    if (!current.checked) {
      setError(t('kai.practice.checkFirst'))
      return
    }
    practiceBusyRef.current = true
    setPracticeBusy(true)
    try {
      if (prompt.item !== undefined) {
        await kaiAttempt({ itemId: prompt.item, mode: 'drill', success: true, correctionNote: '' })
      }
      const next = current.index + 1
      setPractice(previous => previous === null ? previous : {
        ...previous,
        index: Math.min(next, previous.data.prompts.length - 1),
        answer: '',
        feedback: '',
        checked: false,
        actions: [],
        finished: next >= previous.data.prompts.length,
      })
      await refreshKai()
      void onRefreshRef.current()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      practiceBusyRef.current = false
      setPracticeBusy(false)
    }
  }

  const submitDraft = (event: FormEvent): void => {
    event.preventDefault()
    const value = draft.trim()
    if (value === '' || coachBusy) return
    setDraft('')
    void runCoach(value)
  }

  const advanceItem = async (itemId: string): Promise<void> => {
    if (advancingRef.current !== '') return
    advancingRef.current = itemId
    setAdvancingId(itemId)
    clearMessage()
    try {
      await kaiAttempt({ itemId, mode: 'advance', success: true, correctionNote: '' })
      await refreshKai()
      void onRefreshRef.current()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      advancingRef.current = ''
      setAdvancingId('')
    }
  }

  const ingestFile = async (file: File): Promise<void> => {
    if (file.size > 16 * 1024 * 1024) {
      setError(t('kai.sources.tooLarge'))
      return
    }
    clearMessage()
    setIngestBusy(true)
    try {
      const dataBase64 = await fileToBase64(file)
      const kind = /\.pdf$/i.test(file.name) || file.type === 'application/pdf' ? 'pdf' : 'image'
      await kaiIngest({ kind, name: file.name, dataBase64 })
      await refreshKai()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setIngestBusy(false)
    }
  }

  const ingestYoutube = async (): Promise<void> => {
    const url = youtube.trim()
    if (url === '') {
      setError(t('kai.sources.youtubeRequired'))
      return
    }
    clearMessage()
    setIngestBusy(true)
    try {
      await kaiIngest({ kind: 'youtube', url })
      setYoutube('')
      await refreshKai()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setIngestBusy(false)
    }
  }

  const syncNow = async (force: boolean): Promise<void> => {
    clearMessage()
    setSyncBusy(true)
    try {
      const result = await kaiSync(force)
      setNotice(t('kai.sources.synced', { synced: result.synced, skipped: result.skipped, failed: result.failed }))
      await refreshKai()
      void onRefreshRef.current()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setSyncBusy(false)
    }
  }

  const pullNow = async (): Promise<void> => {
    clearMessage()
    setPullBusy(true)
    try {
      const result = await kaiPull()
      setNotice(t('kai.sources.pulled', { path: result.notePath }))
      await refreshKai()
      void onRefreshRef.current()
      onOpenNote(result.notePath)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setPullBusy(false)
    }
  }

  const runAutoSetup = async (): Promise<void> => {
    if (autoBusy) return
    clearMessage()
    setAutoBusy(true)
    try {
      const result = await kaiAutoSetup()
      setAutoResult(result)
      setForm(toForm(result.settings))
      await refreshKai()
      await onRefreshRef.current()
      setNotice(t('kai.setup.autoDone', { applied: result.applied.length, missing: result.missing.length }))
    } catch (failure) {
      const message = errorText(failure)
      setError(/Unknown action/i.test(message) ? t('kai.setup.autoRestart') : message)
    } finally {
      setAutoBusy(false)
    }
  }

  const saveSetup = async (): Promise<void> => {
    clearMessage()
    setSetupBusy(true)
    try {
      const patch: KaiSettingsPatch = {
        geminiModel: form.geminiModel.trim(),
        geminiBaseUrl: form.geminiBaseUrl.trim(),
        ...(form.geminiKey.trim() === '' ? {} : { geminiKey: form.geminiKey.trim() }),
      }
      const payload: KbSettingsPatch = { kai: patch }
      await updateSettings(payload)
      setForm(previous => ({ ...previous, geminiKey: '' }))
      await onRefresh()
      await refreshKai()
      setNotice(t('kai.setup.saved'))
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setSetupBusy(false)
    }
  }

  const installAsr = async (): Promise<void> => {
    if (asrBusy) return
    clearMessage()
    setAsrBusy(true)
    try {
      await kaiAsrInstall()
      await refreshKai()
      setNotice(t('kai.setup.asrInstalled'))
    } catch (failure) {
      const message = errorText(failure)
      setError(/Unknown action/i.test(message) ? t('kai.setup.asrRestart') : message)
    } finally {
      setAsrBusy(false)
    }
  }

  const ttsName = (engine: 'kokoro' | 'vieneu'): string => t(engine === 'kokoro' ? 'kai.voice.kokoro' : 'kai.voice.vieneu')

  const installTts = async (): Promise<void> => {
    if (ttsBusy !== '') return
    clearMessage()
    setTtsBusy('install')
    try {
      await kaiTtsInstall()
      await refreshKai()
      setNotice(t('kai.voice.runtimeInstalled'))
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setTtsBusy('')
    }
  }

  const prepareTts = async (engine: 'kokoro' | 'vieneu'): Promise<void> => {
    if (ttsBusy !== '') return
    clearMessage()
    setTtsBusy(engine)
    try {
      await kaiTtsPrepare(engine)
      await refreshKai()
      setNotice(t('kai.voice.downloaded', { name: ttsName(engine) }))
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setTtsBusy('')
    }
  }

  const removeTts = async (engine: 'kokoro' | 'vieneu'): Promise<void> => {
    if (ttsBusy !== '') return
    clearMessage()
    setTtsBusy('remove')
    try {
      await kaiTtsRemove(engine)
      setTtsRemoveOpen(null)
      await refreshKai()
      setNotice(t('kai.voice.removed', { name: ttsName(engine) }))
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setTtsBusy('')
    }
  }

  const testTts = async (engine: 'auto' | 'kokoro' | 'vieneu'): Promise<void> => {
    if (ttsTestBusy !== '') return
    clearMessage()
    stopListening()
    stopSpeakingRef.current()
    setTtsTestBusy(engine)
    try {
      const text = engine === 'kokoro'
        ? t('kai.voice.testKokoro')
        : engine === 'vieneu' ? t('kai.voice.testVieneu') : t('kai.voice.testFallback')
      const response = await kaiSpeak(text, engine === 'auto' ? undefined : engine)
      for (const segment of response.segments) {
        if (segment.error !== undefined) throw new Error(segment.error)
        if (segment.audioBase64 === undefined) continue
        await playAudio(segment.audioBase64, segment.mimeType ?? 'audio/mpeg')
      }
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setTtsTestBusy('')
    }
  }

  const tabLabel = (name: KaiTab): string => t(`kai.tab.${name}`)
  const autoFieldLabel = (field: string): string => t(AUTO_FIELD_KEYS[field] ?? field)
  const autoReport = autoResult === null ? null : (
    <div className="kb-kai-auto" role="status">
      <span className="kb-kai-section-title">{t('kai.setup.autoResult')}</span>
      {autoResult.applied.length === 0 ? (
        autoResult.missing.length === 0 ? null : <span className="kb-field-hint">{t('kai.setup.autoNothing')}</span>
      ) : (
        <ul className="kb-kai-actions">
          {autoResult.applied.map(entry => (
            <li key={entry.field}>
              <Icon name="check" size={12} />
              <span>{autoFieldLabel(entry.field)}</span>
              <span className="kb-kai-action-detail">{entry.source}</span>
            </li>
          ))}
        </ul>
      )}
      {autoResult.missing.length === 0 ? (
        <span className="kb-field-hint">{t('kai.setup.autoComplete')}</span>
      ) : (
        <p className="kb-field-error">{t('kai.setup.autoMissing', { fields: autoResult.missing.map(autoFieldLabel).join(', ') })}</p>
      )}
    </div>
  )

  const selectTab = (name: KaiTab): void => {
    if (name !== 'coach' && name !== 'practice') {
      stopListening()
      stopSpeakingRef.current()
    }
    setTab(name)
  }

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const step = event.key === 'ArrowRight' ? 1 : -1
    const next = (index + step + KAI_TABS.length) % KAI_TABS.length
    const name = KAI_TABS[next]
    if (name === undefined) return
    selectTab(name)
    tabRefs.current[next]?.focus()
  }

  const voicePhase = t(`kai.phase.${phase}`)
  const currentKai = kai
  const voiceTabs = tab === 'coach' || tab === 'practice'
  const voiceAllowed = variant === 'chat' || (practice !== null && !practice.finished)
  const showVoice = voiceTabs || phase !== 'idle'
  const geminiReady = currentKai?.ready.gemini === true
  const sttReady = currentKai?.ready.stt === true
  const ttsReady = currentKai?.ready.ttsKokoro === true || currentKai?.ready.ttsVieneu === true
  const voiceReady = geminiReady && sttReady
  const sttProvider = currentKai?.ready.sttProvider ?? 'none'
  const sttProviderLabel = sttProvider === 'builtin'
    ? t('kai.voice.providerBuiltin')
    : sttProvider === 'cohere'
      ? t('kai.voice.providerCohere')
      : sttProvider === 'dsh' ? t('kai.voice.providerDsh') : t('kai.voice.providerNone')
  const ttsInstalled = currentKai?.builtinTts?.installed === true
  const kokoroReady = ttsInstalled && currentKai?.builtinTts?.kokoroReady === true
  const vieneuReady = ttsInstalled && currentKai?.builtinTts?.vieneuReady === true
  const currentPrompt: KaiPracticePrompt | undefined = practice?.data.prompts[practice.index]
  const kaiSettings = kb?.settings.kai ?? EMPTY_KAI

  return (
    <div ref={panelRef} className={variant === 'chat' ? 'kb-kai kb-kai-chat' : 'kb-kai'}>
        {variant === 'dialog' ? (
          <div className="kb-kai-tabs" role="tablist" aria-label={t('kai.tabs')}>
            {KAI_TABS.map((name, index) => (
              <button
                key={name}
                ref={element => { tabRefs.current[index] = element }}
                type="button"
                role="tab"
                id={`kb-kai-tab-${name}`}
                aria-selected={tab === name}
                aria-controls={`kb-kai-panel-${name}`}
                tabIndex={tab === name ? 0 : -1}
                className={tab === name ? 'kb-kai-tab kb-kai-tab-active' : 'kb-kai-tab'}
                onClick={() => { selectTab(name) }}
                onKeyDown={event => { onTabKeyDown(event, index) }}
              >
                {tabLabel(name)}
              </button>
            ))}
          </div>
        ) : (
          <div className="kb-kai-chat-head">
            <span className="kb-kai-path kb-kai-chat-note" title={activePath === '' ? undefined : activePath}>
              {activePath === '' ? t('kai.chat.noNote') : t('kai.chat.note', { path: activePath })}
            </span>
            <button
              type="button"
              className="kb-button kb-button-sm"
              onClick={() => {
                stopListening()
                stopSpeakingRef.current()
                onOpenFull?.('practice')
              }}
            >
              {t('kai.chat.openFull')}
            </button>
            <button
              type="button"
              className="kb-icon-button"
              aria-label={t('kai.chat.clear')}
              title={t('kai.chat.clear')}
              disabled={turns.length === 0 || coachBusy || practiceBusy}
              onClick={() => setClearOpen(true)}
            >
              <Icon name="trash" />
            </button>
            {onCloseChat === undefined ? null : (
              <button type="button" className="kb-icon-button" aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onCloseChat}>
                <Icon name="x" />
              </button>
            )}
          </div>
        )}

        {error !== '' ? (
          <div className="kb-kai-banner kb-kai-banner-error" role="alert">
            <Icon name="alert-triangle" size={14} />
            <span>{error}</span>
          </div>
        ) : null}
        {notice !== '' ? (
          <div className="kb-kai-banner" role="status">
            <Icon name="check" size={14} />
            <span>{notice}</span>
          </div>
        ) : null}
        {loadError !== '' && kai !== null ? (
          <div className="kb-kai-banner kb-kai-banner-error" role="alert">
            <span>{loadError}</span>
            <button type="button" className="kb-button kb-button-sm" onClick={() => { void refreshKai() }}>{t('error.retry')}</button>
          </div>
        ) : null}

        {showVoice ? (
          <div className="kb-kai-voice">
            <div className="kb-kai-wave" data-active={listening || phase === 'speaking' ? 'true' : 'false'} aria-hidden="true">
              <span /><span /><span /><span /><span />
            </div>
            <div className="kb-kai-voice-copy">
              {voiceTabs ? (
                <button
                  type="button"
                  className={listening ? 'kb-button' : 'kb-button kb-button-primary'}
                  aria-pressed={listening}
                  disabled={!listening && (!voiceReady || !voiceAllowed || phase === 'transcribing' || phase === 'thinking')}
                  title={!voiceReady ? t('kai.error.voiceUnset') : !voiceAllowed ? t('kai.practice.startFirst') : undefined}
                  onClick={() => { if (listening) stopListening(); else void startListening() }}
                >
                  <Icon name="microphone" size={14} />
                  <span>{listening ? t('kai.voice.stop') : t('kai.voice.start')}</span>
                </button>
              ) : null}
              <span className="kb-kai-phase" aria-live="polite">{voicePhase}</span>
              {phase === 'speaking' ? (
                <button type="button" className="kb-button kb-button-sm" onClick={stopSpeaking}>
                  {t('kai.voice.interrupt')}
                </button>
              ) : null}
            </div>
            {voiceTabs ? (
              <>
                <label className="kb-kai-language" title={t('kai.voice.languageHint')}>
                  <span>{t('kai.voice.language')}</span>
                  <select
                    className="kb-input"
                    value={voiceLanguage}
                    aria-label={t('kai.voice.language')}
                    disabled={phase === 'transcribing' || phase === 'thinking'}
                    onChange={event => { setVoiceLanguage(storedVoiceLanguage(event.target.value)) }}
                  >
                    <option value="auto">{t('kai.voice.languageAuto')}</option>
                    <option value="vi">{t('kai.voice.languageVi')}</option>
                    <option value="en">{t('kai.voice.languageEn')}</option>
                  </select>
                </label>
                <label className="kb-kai-toggle" title={!ttsReady ? t('kai.error.ttsUnset') : undefined}>
                  <input type="checkbox" checked={speakReplies} disabled={!ttsReady} onChange={event => { setSpeakReplies(event.target.checked) }} />
                  <span>{t('kai.voice.replies')}</span>
                </label>
              </>
            ) : null}
          </div>
        ) : null}

        {kai === null ? (
          <div className="kb-kai-empty" role={loadError === '' ? 'status' : 'alert'}>
            <p>{loadError === '' ? t('kai.loading') : t('kai.loadFailed')}</p>
            {loadError === '' ? null : (
              <button type="button" className="kb-button" onClick={() => { void refreshKai() }}>{t('error.retry')}</button>
            )}
          </div>
        ) : (
          <>
        {tab === 'coach' ? (
          <div role="region" aria-label={t('kai.title')} className="kb-kai-panel">
            {currentKai !== null && !geminiReady ? (
              <div className="kb-kai-empty">
                <p>{t('kai.coach.setupHint')}</p>
                <div className="kb-kai-actions-row">
                  <button type="button" className="kb-button kb-button-primary" disabled={autoBusy} onClick={() => { void runAutoSetup() }}>
                    {autoBusy ? t('dialog.working') : t('kai.setup.auto')}
                  </button>
                  <button
                    type="button"
                    className="kb-button"
                    onClick={() => {
                      stopListening()
                      stopSpeakingRef.current()
                      if (onOpenFull !== undefined) onOpenFull('setup')
                      else selectTab('setup')
                    }}
                  >
                    {t('kai.coach.openSetup')}
                  </button>
                </div>
              </div>
            ) : null}
            {autoReport}
            <div ref={turnsBoxRef} className="kb-kai-turns" aria-live="polite">
              {turns.length === 0 ? (
                <div className="kb-kai-empty">
                  <p>{t('kai.coach.empty')}</p>
                  <p className="kb-field-hint">{t('kai.coach.emptyHint')}</p>
                </div>
              ) : turns.map((turn, index) => (
                <article key={index} className={turn.role === 'user' ? 'kb-kai-turn kb-kai-turn-user' : 'kb-kai-turn'}>
                  <span className="kb-kai-turn-role">{t(turn.role === 'user' ? 'kai.role.you' : 'kai.role.kai')}</span>
                  <p>{turn.text}</p>
                  {turn.actions !== undefined && turn.actions.length > 0 ? (
                    <ul className="kb-kai-actions">
                      {turn.actions.map((action, actionIndex) => (
                        <li key={actionIndex} data-ok={action.ok ? 'true' : 'false'}>
                          <Icon name={action.ok ? 'check' : 'alert-triangle'} size={12} />
                          <span>{action.name}</span>
                          <span className="kb-kai-action-detail">{action.detail}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {turn.credits !== undefined && turn.credits.length > 0 ? (
                    <p className="kb-kai-credit">{t('kai.coach.credits', { count: turn.credits.length })}</p>
                  ) : null}
                </article>
              ))}
            </div>
            <form className="kb-kai-compose" onSubmit={submitDraft}>
              <input
                className="kb-input"
                value={draft}
                onChange={event => { setDraft(event.target.value) }}
                placeholder={t('kai.coach.placeholder')}
                aria-label={t('kai.coach.placeholder')}
                disabled={coachBusy || !geminiReady}
              />
              <button type="submit" className="kb-button kb-button-primary" disabled={coachBusy || !geminiReady || draft.trim() === ''}>
                {coachBusy ? t('dialog.working') : t('kai.coach.send')}
              </button>
            </form>
          </div>
        ) : null}

        {tab === 'practice' ? (
          <div id="kb-kai-panel-practice" role="tabpanel" aria-labelledby="kb-kai-tab-practice" className="kb-kai-panel">
            {practice === null ? (
              <>
                <div className="kb-kai-row">
                  <div>
                    <p className="kb-kai-section-title">{t('kai.practice.fromNote')}</p>
                    <p className="kb-field-hint">{activePath === '' ? t('kai.practice.noNote') : activePath}</p>
                  </div>
                  <button type="button" className="kb-button" disabled={activePath === ''} onClick={() => { void createFromOpen() }}>
                    {t('kai.practice.create')}
                  </button>
                </div>
                <div className="kb-kai-list">
                  {currentKai?.practiceForms === undefined || currentKai.practiceForms.length === 0 ? (
                    <div className="kb-kai-empty">
                      <p>{t('kai.practice.emptyList')}</p>
                    </div>
                  ) : currentKai.practiceForms.map(formItem => (
                    <div key={formItem.path} className="kb-kai-list-row">
                      <button type="button" className="kb-kai-link" onClick={() => { void startPractice(formItem.path) }}>
                        <Icon name="file-text" size={14} />
                        <span>{formItem.title}</span>
                      </button>
                      <span className="kb-kai-path">{formItem.path}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : practice.finished || currentPrompt === undefined ? (
              <div className="kb-kai-empty">
                <p>{t('kai.practice.finished')}</p>
                <div className="kb-kai-actions-row">
                  <button type="button" className="kb-button kb-button-primary" onClick={() => {
                    setPractice({ ...practice, index: 0, answer: '', feedback: '', checked: false, actions: [], finished: false })
                  }}
                  >
                    {t('kai.practice.restart')}
                  </button>
                  <button type="button" className="kb-button" onClick={() => { setPractice(null) }}>{t('kai.practice.forms')}</button>
                </div>
              </div>
            ) : (
              <>
                <div className="kb-kai-row">
                  <span className="kb-kai-path">{practice.path}</span>
                  <button type="button" className="kb-button kb-button-sm" onClick={() => { setPractice(null) }}>
                    {t('kai.practice.forms')}
                  </button>
                </div>
                <div className="kb-kai-progress">
                  <span>{t('kai.practice.progress', { index: practice.index + 1, total: practice.data.prompts.length })}</span>
                  <span className="kb-kai-chip">{currentPrompt.section}</span>
                </div>
                <div className="kb-kai-prompt">
                  <p>{currentPrompt.text}</p>
                  {currentPrompt.item === undefined ? null : <span className="kb-field-hint">{t('kai.practice.target', { item: currentPrompt.item })}</span>}
                </div>
                <textarea
                  className="kb-textarea"
                  value={practice.answer}
                  onChange={event => {
                    setPractice({
                      ...practice,
                      answer: event.target.value,
                      feedback: '',
                      checked: false,
                      actions: [],
                    })
                  }}
                  placeholder={t('kai.practice.answer')}
                  aria-label={t('kai.practice.answer')}
                  rows={3}
                  disabled={practiceBusy}
                />
                <div className="kb-kai-actions-row">
                  <button
                    type="button"
                    className="kb-button kb-button-primary"
                    disabled={practiceBusy || !geminiReady || practice.answer.trim() === ''}
                    onClick={() => { void checkPractice(practice.answer) }}
                  >
                    {practiceBusy ? t('dialog.working') : t('kai.practice.check')}
                  </button>
                  <button type="button" className="kb-button" disabled={practiceBusy || !practice.checked} onClick={() => { void markPassed() }}>
                    {t('kai.practice.pass')}
                  </button>
                </div>
                {practice.feedback !== '' ? (
                  <article className="kb-kai-feedback" aria-live="polite">
                    <span className="kb-kai-turn-role">{t('kai.role.kai')}</span>
                    <p>{practice.feedback}</p>
                    {practice.actions.length > 0 ? (
                      <ul className="kb-kai-actions">
                        {practice.actions.map((action, index) => (
                          <li key={index} data-ok={action.ok ? 'true' : 'false'}>
                            <Icon name={action.ok ? 'check' : 'alert-triangle'} size={12} />
                            <span>{action.name}</span>
                            <span className="kb-kai-action-detail">{action.detail}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </article>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {tab === 'sources' ? (
          <div id="kb-kai-panel-sources" role="tabpanel" aria-labelledby="kb-kai-tab-sources" className="kb-kai-panel">
            <div className="kb-kai-section">
              <h3 className="kb-kai-section-title">{t('kai.sources.ingestTitle')}</h3>
              <p className="kb-field-hint">{t('kai.sources.ingestHint')}</p>
              <div
                className="kb-kai-drop"
                onDragOver={(event: DragEvent<HTMLDivElement>) => { event.preventDefault() }}
                onDrop={(event: DragEvent<HTMLDivElement>) => {
                  event.preventDefault()
                  const file = event.dataTransfer.files[0]
                  if (file !== undefined) void ingestFile(file)
                }}
              >
                <label className="kb-kai-file-label">
                  <Icon name="file-text" size={16} />
                  <span>{ingestBusy ? t('kai.sources.uploading') : t('kai.sources.chooseFile')}</span>
                  <input
                    type="file"
                    accept=".pdf,image/png,image/jpeg,image/gif,image/webp,image/avif"
                    className="kb-sr-only"
                    disabled={ingestBusy}
                    onChange={event => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      if (file !== undefined) void ingestFile(file)
                    }}
                  />
                </label>
              </div>
              <form
                className="kb-kai-inline"
                onSubmit={(event: FormEvent<HTMLFormElement>) => {
                  event.preventDefault()
                  void ingestYoutube()
                }}
              >
                <input
                  className="kb-input"
                  value={youtube}
                  onChange={event => { setYoutube(event.target.value) }}
                  placeholder={t('kai.sources.youtubePlaceholder')}
                  aria-label={t('kai.sources.youtubeLabel')}
                  disabled={ingestBusy}
                />
                <button type="submit" className="kb-button kb-button-primary" disabled={ingestBusy}>
                  {t('kai.sources.importYouTube')}
                </button>
              </form>
            </div>

            <div className="kb-kai-section">
              <h3 className="kb-kai-section-title">{t('kai.sources.jobsTitle')}</h3>
              {currentKai === null || currentKai.jobs.length === 0 ? (
                <p className="kb-field-hint">{t('kai.sources.noJobs')}</p>
              ) : (
                <div className="kb-kai-list">
                  {currentKai.jobs.map((job: KaiJob) => (
                    <div key={job.id} className="kb-kai-job">
                      <div className="kb-kai-row">
                        <span className="kb-kai-job-title">{job.title}</span>
                        <span className="kb-kai-chip" data-status={job.status}>{t(`kai.job.${job.status}`)}</span>
                      </div>
                      <span className="kb-field-hint">{job.error === '' ? job.step : job.error}</span>
                      {job.notePath === '' ? null : (
                        <button type="button" className="kb-kai-link" onClick={() => { onOpenNote(job.notePath) }}>
                          <Icon name="file-text" size={14} />
                          <span>{job.notePath}</span>
                        </button>
                      )}
                      {job.practiceFormPath === '' ? null : (
                        <button type="button" className="kb-kai-link" onClick={() => { void startPractice(job.practiceFormPath) }}>
                          <Icon name="notebook" size={14} />
                          <span>{t('kai.sources.openPractice')}</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="kb-kai-section">
              <h3 className="kb-kai-section-title">{t('kai.sources.syncTitle')}</h3>
              <p className="kb-field-hint">
                {currentKai?.sync.configured === true
                  ? t('kai.sources.syncReady', {
                      folders: currentKai.sync.folders.length === 0 ? '-' : currentKai.sync.folders.join(', '),
                      minutes: currentKai.sync.intervalMinutes,
                    })
                  : t('kai.sources.syncMissing')}
              </p>
              {currentKai?.sync.lastAt !== undefined && currentKai.sync.lastAt !== '' ? (
                <p className="kb-field-hint">
                  {t('kai.sources.syncStats', {
                    synced: currentKai.sync.synced,
                    skipped: currentKai.sync.skipped,
                    failed: currentKai.sync.failed,
                    at: new Date(currentKai.sync.lastAt).toLocaleString(),
                  })}
                </p>
              ) : null}
              {currentKai?.sync.error !== undefined && currentKai.sync.error !== '' ? (
                <p className="kb-field-error">{currentKai.sync.error}</p>
              ) : null}
              <div className="kb-kai-actions-row">
                <button type="button" className="kb-button" disabled={currentKai?.sync.configured !== true || syncBusy || currentKai.sync.busy} onClick={() => { void syncNow(false) }}>
                  {syncBusy || currentKai?.sync.busy === true ? t('dialog.working') : t('kai.sources.syncNow')}
                </button>
                <button type="button" className="kb-button kb-button-primary" disabled={currentKai?.sync.configured !== true || pullBusy} onClick={() => { void pullNow() }}>
                  {pullBusy ? t('dialog.working') : t('kai.sources.pull')}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'deployment' ? (
          <div id="kb-kai-panel-deployment" role="tabpanel" aria-labelledby="kb-kai-tab-deployment" className="kb-kai-panel">
            <div className="kb-kai-row">
              <p className="kb-kai-section-title">{t('kai.deployment.title')}</p>
              <button type="button" className="kb-button kb-button-sm" onClick={() => { void refreshKai() }}>{t('kai.deployment.refresh')}</button>
            </div>
            {currentKai === null || currentKai.deployment.length === 0 ? (
              <div className="kb-kai-empty">
                <p>{t('kai.deployment.empty')}</p>
              </div>
            ) : (
              <div className="kb-kai-list">
                {currentKai.deployment.map(item => (
                  <div key={item.id} className="kb-kai-deploy">
                    <div className="kb-kai-row">
                      <span className="kb-kai-deploy-item">{item.item}</span>
                      <span className="kb-kai-chip" data-stage={item.stage}>{stageLabel(item.stage, t)}</span>
                    </div>
                    <div className="kb-kai-row">
                      <span className="kb-field-hint">{item.source} {t('kai.deployment.attempts', { count: item.attempts })}</span>
                      <button type="button" className="kb-button kb-button-sm" disabled={item.stage === 'consolidated' || advancingId !== ''} onClick={() => { void advanceItem(item.id) }}>
                        {advancingId === item.id ? t('dialog.working') : t('kai.deployment.advance')}
                      </button>
                    </div>
                    {item.note === '' ? null : <span className="kb-field-hint">{item.note}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {tab === 'setup' ? (
          <form
            id="kb-kai-panel-setup"
            role="tabpanel"
            aria-labelledby="kb-kai-tab-setup"
            className="kb-kai-panel"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault()
              void saveSetup()
            }}
          >
            <p className="kb-field-hint">{t('kai.setup.hint')}</p>
            <p className="kb-field-hint">{t('kai.setup.stt', { provider: sttProviderLabel })}</p>
            <div className="kb-kai-section">
              <h3 className="kb-kai-section-title">{t('kai.setup.asrTitle')}</h3>
              <p className="kb-field-hint">{t(currentKai?.builtinAsr?.installed === true ? 'kai.setup.asrReady' : 'kai.setup.asrMissing')}</p>
              {currentKai?.builtinAsr?.installed === true ? null : (
                <div className="kb-kai-actions-row">
                  <button type="button" className="kb-button kb-button-primary" disabled={asrBusy} onClick={() => { void installAsr() }}>
                    {asrBusy ? t('dialog.working') : t('kai.setup.asrInstall')}
                  </button>
                </div>
              )}
            </div>
            <div className="kb-kai-actions-row">
              <button type="button" className="kb-button kb-button-primary" disabled={autoBusy} onClick={() => { void runAutoSetup() }}>
                {autoBusy ? t('dialog.working') : t('kai.setup.auto')}
              </button>
            </div>
            <p className="kb-field-hint">{t('kai.setup.autoHint')}</p>
            {autoReport}
            <div className="kb-kai-form-grid">
              <div className="kb-field kb-kai-span">
                <label htmlFor="kb-kai-gemini-key">{t('kai.setup.geminiKey')}</label>
                <input id="kb-kai-gemini-key" className="kb-input" type="password" autoComplete="off" value={form.geminiKey} placeholder={kaiSettings.hasGeminiKey ? t('kai.setup.keySet') : t('kai.setup.keyUnset')} onChange={event => { setForm({ ...form, geminiKey: event.target.value }) }} />
              </div>
              <div className="kb-field">
                <label htmlFor="kb-kai-gemini-model">{t('kai.setup.geminiModel')}</label>
                <input id="kb-kai-gemini-model" className="kb-input" value={form.geminiModel} onChange={event => { setForm({ ...form, geminiModel: event.target.value }) }} spellCheck={false} />
              </div>
              <div className="kb-field">
                <label htmlFor="kb-kai-gemini-base">{t('kai.setup.geminiBase')}</label>
                <input id="kb-kai-gemini-base" className="kb-input" value={form.geminiBaseUrl} onChange={event => { setForm({ ...form, geminiBaseUrl: event.target.value }) }} spellCheck={false} />
              </div>
            </div>
            <div className="kb-kai-actions-row">
              <button type="submit" className="kb-button kb-button-primary" disabled={setupBusy}>
                {setupBusy ? t('dialog.saving') : t('kai.setup.save')}
              </button>
            </div>
            <div className="kb-kai-section">
              <div className="kb-kai-row">
                <h3 className="kb-kai-section-title">{t('kai.audio.title')}</h3>
                <button type="button" className="kb-button kb-button-sm" disabled={audioBusy} onClick={() => { void refreshAudioDevices(true) }}>
                  {audioBusy ? t('dialog.working') : t('kai.audio.refresh')}
                </button>
              </div>
              <p className="kb-field-hint">{t('kai.audio.hint')}</p>
              {audioError === '' ? null : <p className="kb-field-error" role="alert">{audioError}</p>}
              <div className="kb-kai-form-grid">
                <div className="kb-field">
                  <label htmlFor="kb-kai-audio-input">{t('kai.audio.input')}</label>
                  <select
                    id="kb-kai-audio-input"
                    className="kb-input"
                    value={audioPrefs.inputId}
                    onChange={event => { changeAudioPrefs({ inputId: event.target.value }) }}
                  >
                    <option value="">{t('kai.audio.default')}</option>
                    {audioInputs.map(device => <option key={device.id} value={device.id}>{device.label}</option>)}
                    {audioPrefs.inputId !== '' && !audioInputs.some(device => device.id === audioPrefs.inputId) ? (
                      <option value={audioPrefs.inputId}>{t('kai.audio.unavailable')}</option>
                    ) : null}
                  </select>
                </div>
                <div className="kb-field">
                  <label htmlFor="kb-kai-audio-output">{t('kai.audio.output')}</label>
                  <select
                    id="kb-kai-audio-output"
                    className="kb-input"
                    value={audioPrefs.outputId}
                    onChange={event => { changeAudioPrefs({ outputId: event.target.value }) }}
                  >
                    <option value="">{t('kai.audio.default')}</option>
                    {audioOutputs.map(device => <option key={device.id} value={device.id}>{device.label}</option>)}
                    {audioPrefs.outputId !== '' && !audioOutputs.some(device => device.id === audioPrefs.outputId) ? (
                      <option value={audioPrefs.outputId}>{t('kai.audio.unavailable')}</option>
                    ) : null}
                  </select>
                </div>
              </div>
            </div>
            <div className="kb-kai-section">
              <div>
                <h3 className="kb-kai-section-title">{t('kai.voice.title')}</h3>
                <p className="kb-field-hint">{t('kai.voice.hint')}</p>
              </div>
              {ttsInstalled ? null : (
                <div className="kb-kai-actions-row">
                  <button type="button" className="kb-button kb-button-primary" disabled={ttsBusy !== ''} onClick={() => { void installTts() }}>
                    {ttsBusy === 'install' ? t('dialog.working') : t('kai.voice.installRuntime')}
                  </button>
                </div>
              )}
              <div className="kb-kai-model">
                <div className="kb-kai-row">
                  <div>
                    <p className="kb-kai-model-name">
                      <span>{t('kai.voice.fallback')}</span>
                      <span className="kb-kai-chip">{t('kai.voice.fallbackBadge')}</span>
                    </p>
                    <p className="kb-field-hint">{t('kai.voice.fallbackDesc')}</p>
                  </div>
                  <div className="kb-kai-model-actions">
                    <button type="button" className="kb-button kb-button-sm" disabled={!ttsInstalled || ttsTestBusy !== ''} onClick={() => { void testTts('auto') }}>
                      {ttsTestBusy === 'auto' ? t('dialog.working') : t('kai.voice.test')}
                    </button>
                  </div>
                </div>
              </div>
              <div className="kb-kai-model">
                <div className="kb-kai-row">
                  <div>
                    <p className="kb-kai-model-name">
                      <span>{t('kai.voice.kokoro')}</span>
                      <span className="kb-kai-chip">{t('kai.voice.kokoroBadge')}</span>
                      <span className="kb-kai-chip" data-status={kokoroReady ? 'ready' : undefined}>
                        {kokoroReady ? t('kai.voice.ready') : t('kai.voice.missing')}
                      </span>
                    </p>
                    <p className="kb-field-hint">{t('kai.voice.kokoroDesc')}</p>
                  </div>
                  <div className="kb-kai-model-actions">
                    {kokoroReady ? (
                      <>
                        <button type="button" className="kb-button kb-button-sm" disabled={ttsTestBusy !== '' || ttsBusy !== ''} onClick={() => { void testTts('kokoro') }}>
                          {ttsTestBusy === 'kokoro' ? t('dialog.working') : t('kai.voice.test')}
                        </button>
                        <button
                          type="button"
                          className="kb-button kb-button-sm"
                          disabled={ttsBusy !== ''}
                          aria-label={t('kai.voice.removeName', { name: ttsName('kokoro') })}
                          onClick={() => setTtsRemoveOpen('kokoro')}
                        >
                          <Icon name="trash" size={14} />
                          <span>{t('kai.voice.remove')}</span>
                        </button>
                      </>
                    ) : (
                      <button type="button" className="kb-button kb-button-primary kb-button-sm" disabled={!ttsInstalled || ttsBusy !== ''} onClick={() => { void prepareTts('kokoro') }}>
                        {ttsBusy === 'kokoro' ? t('dialog.working') : t('kai.voice.download')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="kb-kai-model">
                <div className="kb-kai-row">
                  <div>
                    <p className="kb-kai-model-name">
                      <span>{t('kai.voice.vieneu')}</span>
                      <span className="kb-kai-chip">{t('kai.voice.vieneuBadge')}</span>
                      <span className="kb-kai-chip" data-status={vieneuReady ? 'ready' : undefined}>
                        {vieneuReady ? t('kai.voice.ready') : t('kai.voice.missing')}
                      </span>
                    </p>
                    <p className="kb-field-hint">{t('kai.voice.vieneuDesc')}</p>
                  </div>
                  <div className="kb-kai-model-actions">
                    {vieneuReady ? (
                      <>
                        <button type="button" className="kb-button kb-button-sm" disabled={ttsTestBusy !== '' || ttsBusy !== ''} onClick={() => { void testTts('vieneu') }}>
                          {ttsTestBusy === 'vieneu' ? t('dialog.working') : t('kai.voice.test')}
                        </button>
                        <button
                          type="button"
                          className="kb-button kb-button-sm"
                          disabled={ttsBusy !== ''}
                          aria-label={t('kai.voice.removeName', { name: ttsName('vieneu') })}
                          onClick={() => setTtsRemoveOpen('vieneu')}
                        >
                          <Icon name="trash" size={14} />
                          <span>{t('kai.voice.remove')}</span>
                        </button>
                      </>
                    ) : (
                      <button type="button" className="kb-button kb-button-primary kb-button-sm" disabled={!ttsInstalled || ttsBusy !== ''} onClick={() => { void prepareTts('vieneu') }}>
                        {ttsBusy === 'vieneu' ? t('dialog.working') : t('kai.voice.download')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </form>
        ) : null}
          </>
        )}
        {clearOpen ? (
          <ConfirmDialog
            title={t('kai.chat.clearTitle')}
            message={t('kai.chat.clearMessage')}
            confirmLabel={t('kai.chat.clearConfirm')}
            onClose={() => setClearOpen(false)}
            onConfirm={clearChatHistory}
          />
        ) : null}
        {ttsRemoveOpen === null ? null : (
          <ConfirmDialog
            title={t('kai.voice.confirmTitle', { name: ttsName(ttsRemoveOpen) })}
            message={t('kai.voice.confirmMessage', { name: ttsName(ttsRemoveOpen) })}
            confirmLabel={t('kai.voice.confirmRemove')}
            onClose={() => setTtsRemoveOpen(null)}
            onConfirm={() => { void removeTts(ttsRemoveOpen) }}
          />
        )}
      </div>
  )
}

export function KaiDialog({ kb, activePath, activeSelection, onClose, onOpenNote, onRefresh, initialTab }: KaiDialogProps): ReactNode {
  const t = useT()
  return (
    <Modal
      title={t('kai.title')}
      description={t('kai.description')}
      onClose={onClose}
      wide
      footer={<button type="button" className="kb-button" onClick={onClose}>{t('dialog.close')}</button>}
    >
      <KaiPanel
        kb={kb}
        activePath={activePath}
        activeSelection={activeSelection}
        onOpenNote={onOpenNote}
        onRefresh={onRefresh}
        initialTab={initialTab}
        variant="dialog"
      />
    </Modal>
  )
}

/** The chatbox shown in the Knowledge workspace's own right panel. */
export function KaiChatPanel({ activePath, activeSelection, onOpenNote, onRefresh, onOpenFull, onCloseChat, storageKey }: {
  activePath: string
  activeSelection: string
  onOpenNote: (path: string) => void
  onRefresh: () => Promise<void>
  onOpenFull: (tab: KaiTab) => void
  onCloseChat: () => void
  storageKey: string
}): ReactNode {
  return (
    <KaiPanel
      activePath={activePath}
      activeSelection={activeSelection}
      onOpenNote={onOpenNote}
      onRefresh={onRefresh}
      onOpenFull={onOpenFull}
      onCloseChat={onCloseChat}
      storageKey={storageKey}
      variant="chat"
    />
  )
}



export interface AudioDevicePrefs {
  inputId: string
  outputId: string
}

const AUDIO_DEVICE_PREFS_KEY = 'dsh-kb:kai:audio-devices'
const DEFAULT_AUDIO_DEVICE_PREFS: AudioDevicePrefs = { inputId: '', outputId: '' }

export function parseAudioDevicePrefs(raw: string | null): AudioDevicePrefs {
  if (raw === null) return { ...DEFAULT_AUDIO_DEVICE_PREFS }
  try {
    const value = JSON.parse(raw) as { inputId?: unknown; outputId?: unknown }
    return {
      inputId: typeof value.inputId === 'string' ? value.inputId : '',
      outputId: typeof value.outputId === 'string' ? value.outputId : '',
    }
  } catch {
    return { ...DEFAULT_AUDIO_DEVICE_PREFS }
  }
}

export function readAudioDevicePrefs(): AudioDevicePrefs {
  try {
    return parseAudioDevicePrefs(window.localStorage.getItem(AUDIO_DEVICE_PREFS_KEY))
  } catch {
    return { ...DEFAULT_AUDIO_DEVICE_PREFS }
  }
}

export function saveAudioDevicePrefs(prefs: AudioDevicePrefs): void {
  try {
    window.localStorage.setItem(AUDIO_DEVICE_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // Storage can be unavailable; the choice still applies for this session.
  }
}

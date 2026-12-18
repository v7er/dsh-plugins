export type VoiceLanguage = 'auto' | 'vi' | 'en'

/** Keep only the three language choices the chatbox can send. */
export function storedVoiceLanguage(raw: string | null): VoiceLanguage {
  return raw === 'vi' || raw === 'en' ? raw : 'auto'
}

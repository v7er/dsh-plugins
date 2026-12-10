/**
 * Vault features are independent of the file tree and editor.
 *
 * A feature receives the shared vault context and decides where its note lives.
 * Add one to FEATURES, give it an icon and two locale keys, and it appears in
 * the sidebar's quick actions. No editor change is needed.
 */
import type { IconName } from './icons.tsx'
import type { KbSettings } from './api.ts'

export interface FeatureContext {
  t: (key: string) => string
  settings: KbSettings
  today: string
  /** Open an existing note or create it with this content, then open it. */
  openOrCreate: (path: string, content: string) => Promise<void>
}

export interface VaultFeature {
  id: string
  labelKey: string
  hintKey: string
  icon: IconName
  run(context: FeatureContext): Promise<void>
}

export function dailyPathFor(settings: KbSettings, today: string): string {
  const parts: string[] = []
  for (const part of settings.dailyDir.replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  const dir = parts.join('/')
  return dir === '' ? `${today}.md` : `${dir}/${today}.md`
}

export function dailyContentFor(settings: KbSettings, date: string): string {
  return settings.dailyTemplate
    .replaceAll('{date}', date)
    .replaceAll('{title}', date)
}

export const diaryFeature: VaultFeature = {
  id: 'diary',
  labelKey: 'feature.diary',
  hintKey: 'feature.diaryHint',
  icon: 'calendar',
  async run({ settings, today, openOrCreate }) {
    await openOrCreate(dailyPathFor(settings, today), dailyContentFor(settings, today))
  },
}

export const FEATURES: readonly VaultFeature[] = [diaryFeature]

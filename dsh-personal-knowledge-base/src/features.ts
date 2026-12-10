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

function dailyPath(settings: KbSettings, today: string): string {
  const dir = settings.dailyDir
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(part => part !== '' && part !== '.' && part !== '..')
    .join('/')
  return dir === '' ? `${today}.md` : `${dir}/${today}.md`
}

export const diaryFeature: VaultFeature = {
  id: 'diary',
  labelKey: 'feature.diary',
  hintKey: 'feature.diaryHint',
  icon: 'calendar',
  async run({ settings, today, openOrCreate }) {
    const content = settings.dailyTemplate
      .replaceAll('{date}', today)
      .replaceAll('{title}', today)
    await openOrCreate(dailyPath(settings, today), content)
  },
}

export const FEATURES: readonly VaultFeature[] = [diaryFeature]

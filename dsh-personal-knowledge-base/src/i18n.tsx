import { createContext, useContext } from 'react'

export type Translate = (key: string, replacements?: Record<string, string | number>) => string

const LocaleContext = createContext<Translate>(key => key)

export const LocaleProvider = LocaleContext.Provider

export function useT(): Translate {
  return useContext(LocaleContext)
}

export function translate(t: (key: string) => string, key: string, replacements?: Record<string, string | number>): string {
  let value = t(key)
  if (replacements !== undefined) {
    for (const [name, replacement] of Object.entries(replacements)) {
      value = value.replaceAll(`{${name}}`, String(replacement))
    }
  }
  return value
}

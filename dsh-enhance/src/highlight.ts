/**
 * Shiki highlighting for the Git split. The CSS-variables theme reuses the
 * host's existing `--shiki-*` tokens, so light and dark follow the app theme.
 */
import { createCssVariablesTheme, createHighlighter, type Highlighter, type ThemedToken } from 'shiki'
import { languageForPath } from './highlight-lang'

const cssVariablesTheme = createCssVariablesTheme({
  name: 'css-variables',
  variablePrefix: '--shiki-',
  fontStyle: true,
})

let pending: Promise<Highlighter> | null = null

function highlighter(): Promise<Highlighter> {
  pending ??= createHighlighter({ themes: [cssVariablesTheme], langs: [] })
  return pending
}

async function resolveLanguage(hl: Highlighter, path: string): Promise<string | undefined> {
  const language = languageForPath(path)
  if (language === undefined) return undefined
  try {
    await hl.loadLanguage(language as any)
    return language
  } catch {
    return undefined
  }
}

/** Highlight a whole file to Shiki HTML, or null when the language is unknown. */
export async function highlightHtml(code: string, path: string): Promise<string | null> {
  const hl = await highlighter()
  const language = await resolveLanguage(hl, path)
  if (language === undefined) return null
  return hl.codeToHtml(code, { lang: language as any, theme: 'css-variables' })
}

/** One themed token, already flattened for direct rendering. */
export interface HighToken {
  text: string
  color?: string
  fontStyle?: number
}

/** Highlight a block into one token array per line, or null when unknown. */
export async function highlightLines(code: string, path: string): Promise<HighToken[][] | null> {
  const hl = await highlighter()
  const language = await resolveLanguage(hl, path)
  if (language === undefined) return null
  const result = hl.codeToTokens(code, { lang: language as any, theme: 'css-variables' })
  return result.tokens.map((line: ThemedToken[]) => line.map((token) => ({
    text: token.content,
    ...(token.color === undefined ? {} : { color: token.color }),
    ...(token.fontStyle === undefined || token.fontStyle === 0 ? {} : { fontStyle: token.fontStyle }),
  })))
}

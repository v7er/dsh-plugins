import { noteDir } from './api.ts'

export function splitFrontmatter(value: string): { header: string; body: string } {
  const match = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(value)
  if (match === null) return { header: '', body: value }
  return { header: match[0], body: value.slice(match[0].length) }
}

export function relativeFromNote(notePath: string, assetPath: string): string {
  const from = noteDir(notePath).split('/').filter(Boolean)
  const to = assetPath.split('/').filter(Boolean)
  let shared = 0
  while (shared < from.length && shared < to.length && from[shared] === to[shared]) shared += 1
  return [...from.slice(shared).map(() => '..'), ...to.slice(shared)].join('/')
}

export function richWiki(markdown: string): string {
  return markdown.replace(/\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_match, target: string, section: string | undefined, alias: string | undefined) => {
    const destination = `${target}${section ?? ''}`
    const label = alias ?? destination
    return `[${label}](dsh-wiki://${encodeURIComponent(destination)})`
  })
}

export function plainWiki(markdown: string): string {
  return markdown.replace(/\[([^\]]*)\]\(dsh-wiki:\/\/([^)]+)\)/g, (_match, label: string, encoded: string) => {
    let target = encoded
    try {
      target = decodeURIComponent(encoded)
    } catch {
      // Keep the encoded text when it is not valid percent encoding.
    }
    return label === target ? `[[${target}]]` : `[[${target}|${label}]]`
  })
}

export function richImages(markdown: string, resolveAsset: (source: string) => string): string {
  return markdown.replace(/(!\[[^\]]*\]\()([^)\s]+)(\))/g, (match, start: string, source: string, end: string) => {
    if (/^(https?:|data:)/i.test(source) || source.startsWith('/dsh-kb/asset?') || source.startsWith('#')) return match
    return `${start}${resolveAsset(source)}${end}`
  })
}

export function plainImages(markdown: string, notePath: string): string {
  return markdown.replace(/\/dsh-kb\/asset\?path=([^)\s]+)/g, (match, raw: string) => {
    try {
      return relativeFromNote(notePath, decodeURIComponent(raw))
    } catch {
      return match
    }
  })
}

export function richify(markdown: string, resolveAsset: (source: string) => string): string {
  return richImages(richWiki(markdown), resolveAsset)
}

export function plainify(markdown: string, notePath: string): string {
  return plainWiki(plainImages(markdown, notePath))
}

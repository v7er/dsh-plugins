import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import mermaid from 'mermaid'
import { Icon, type IconName } from './icons.tsx'
import { renderMarkdown } from './markdown.ts'
import { useT } from './i18n.tsx'
import { noteDir, noteTitle } from './api.ts'

export type EditorMode = 'write' | 'split' | 'preview'

export interface OpenTab {
  path: string
  content: string
  savedContent: string
  mtime: number | null
  size: number
  saving: boolean
  loading: boolean
  error: string
  conflict: { current: string; mtime: number } | null
}

interface EditorProps {
  tab: OpenTab
  mode: EditorMode
  resolveAsset: (source: string) => string
  onChange: (content: string) => void
  onSave: () => void
  onReloadConflict: () => void
  onOverwriteConflict: () => void
  onOpenWikilink: (target: string) => void
  onOpenNoteLink: (href: string) => void
}

interface ToolAction {
  id: string
  labelKey: string
  icon: IconName
}

const TOOLS: ToolAction[] = [
  { id: 'h1', labelKey: 'editor.h1', icon: 'h-1' },
  { id: 'h2', labelKey: 'editor.h2', icon: 'h-2' },
  { id: 'bold', labelKey: 'editor.bold', icon: 'bold' },
  { id: 'italic', labelKey: 'editor.italic', icon: 'italic' },
  { id: 'link', labelKey: 'editor.link', icon: 'link' },
  { id: 'list', labelKey: 'editor.list', icon: 'list' },
  { id: 'quote', labelKey: 'editor.quote', icon: 'quote' },
  { id: 'code', labelKey: 'editor.code', icon: 'code' },
  { id: 'table', labelKey: 'editor.table', icon: 'table' },
  { id: 'diagram', labelKey: 'editor.diagram', icon: 'sitemap' },
]

function wordCount(value: string): number {
  const text = value.trim()
  return text === '' ? 0 : text.split(/\s+/).length
}

let mermaidReady = false
const diagramCache = new Map<string, string>()
const MAX_DIAGRAM_CACHE = 80

function cacheDiagram(key: string, svg: string): void {
  if (diagramCache.size >= MAX_DIAGRAM_CACHE) {
    const first = diagramCache.keys().next().value
    if (first !== undefined) diagramCache.delete(first)
  }
  diagramCache.set(key, svg)
}

function prepareMermaid(): void {
  if (mermaidReady) return
  mermaidReady = true
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: 'inherit',
  })
}

function themeVariables(element: HTMLElement): Record<string, string> {
  const styles = getComputedStyle(element)
  const token = (name: string, fallback: string): string => styles.getPropertyValue(name).trim() || fallback
  return {
    background: token('--dsw-alias-bg-base', '#ffffff'),
    primaryColor: token('--dsw-alias-bg-layer-2', '#f4f4f2'),
    primaryTextColor: token('--dsw-alias-label-primary', '#1f2321'),
    primaryBorderColor: token('--dsw-alias-border-l3', '#c9cbc7'),
    secondaryColor: token('--dsw-alias-bg-layer-3', '#fafaf8'),
    tertiaryColor: token('--dsw-alias-bg-layer-1', '#ffffff'),
    lineColor: token('--dsw-alias-label-secondary', '#5f6661'),
    textColor: token('--dsw-alias-label-primary', '#1f2321'),
    edgeLabelBackground: token('--dsw-alias-bg-base', '#ffffff'),
    clusterBkg: token('--dsw-alias-bg-layer-2', '#f4f4f2'),
    clusterBorder: token('--dsw-alias-border-l1', '#dedfdc'),
    noteBkgColor: token('--dsw-alias-state-warn-primary', '#c58b2a'),
    noteTextColor: token('--dsw-alias-label-primary', '#1f2321'),
    fontFamily: styles.fontFamily,
  }
}

function Preview({
  html,
  diagrams,
  t,
  onOpenWikilink,
  onOpenNoteLink,
}: {
  html: string
  diagrams: string[]
  t: (key: string) => string
  onOpenWikilink: (target: string) => void
  onOpenNoteLink: (href: string) => void
}): ReactNode {
  const body = useRef<HTMLDivElement>(null)
  const counter = useRef(0)
  const [themeTick, setThemeTick] = useState(0)

  useEffect(() => {
    const element = document.documentElement
    const observer = new MutationObserver(() => setThemeTick(tick => tick + 1))
    observer.observe(element, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] })
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => setThemeTick(tick => tick + 1)
    media.addEventListener('change', onChange)
    return () => {
      observer.disconnect()
      media.removeEventListener('change', onChange)
    }
  }, [])

  useEffect(() => {
    const host = body.current
    if (host === null || diagrams.length === 0) return
    let cancelled = false
    prepareMermaid()
    const nodes = Array.from(host.querySelectorAll<HTMLElement>('.kb-diagram[data-diagram]'))
    for (const node of nodes) {
      const index = Number(node.dataset.diagram)
      const source = diagrams[index]
      if (source === undefined) continue
      const variables = themeVariables(node)
      const cacheKey = `${JSON.stringify(variables)}:${index}:${source}`
      const cached = diagramCache.get(cacheKey)
      if (cached !== undefined) {
        node.innerHTML = cached
        continue
      }
      counter.current += 1
      const id = `kb-mermaid-${counter.current}`
      node.replaceChildren()
      const label = document.createElement('div')
      label.className = 'kb-diagram-loading'
      label.textContent = t('editor.diagramRendering')
      node.append(label)
      const showFailure = (error: unknown): void => {
        if (cancelled) return
        node.replaceChildren()
        const failure = document.createElement('div')
        failure.className = 'kb-diagram-error'
        const title = document.createElement('p')
        title.className = 'kb-diagram-error-title'
        title.textContent = t('editor.diagramError')
        const detail = document.createElement('pre')
        detail.textContent = `${error instanceof Error ? error.message : String(error)}\n\n${source}`
        failure.append(title, detail)
        node.append(failure)
      }
      try {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily: 'inherit',
          themeVariables: variables,
        })
        void mermaid.render(id, source)
          .then(({ svg }) => {
            if (cancelled) return
            cacheDiagram(cacheKey, svg)
            node.innerHTML = svg
          })
          .catch(showFailure)
      } catch (error) {
        showFailure(error)
      }
    }
    return () => {
      cancelled = true
    }
  }, [html, diagrams, t, themeTick])

  const onClick = (event: MouseEvent<HTMLDivElement>): void => {
    const target = event.target
    if (!(target instanceof Element)) return
    const link = target.closest('a')
    if (link === null) return
    const wikilink = link.getAttribute('data-wikilink')
    if (wikilink !== null) {
      event.preventDefault()
      onOpenWikilink(wikilink)
      return
    }
    const noteLink = link.getAttribute('data-note-link')
    if (noteLink !== null) {
      event.preventDefault()
      onOpenNoteLink(noteLink)
    }
  }

  return <div ref={body} className="kb-preview" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
}

export function EditorPane({ tab, mode, resolveAsset, onChange, onSave, onReloadConflict, onOverwriteConflict, onOpenWikilink, onOpenNoteLink }: EditorProps): ReactNode {
  const t = useT()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const rendered = useMemo(() => renderMarkdown(tab.content, { resolveAsset }), [tab.content, resolveAsset])
  const words = useMemo(() => wordCount(tab.content), [tab.content])

  const updateCursor = (): void => {
    const element = textarea.current
    if (element === null) return
    const before = element.value.slice(0, element.selectionStart)
    const lines = before.split('\n')
    setCursor({ line: lines.length, column: (lines[lines.length - 1]?.length ?? 0) + 1 })
  }

  const applyEdit = (next: string, start: number, end: number): void => {
    onChange(next)
    window.requestAnimationFrame(() => {
      const element = textarea.current
      if (element === null) return
      element.focus()
      element.setSelectionRange(start, end)
      updateCursor()
    })
  }

  const replaceSelection = (before: string, after = '', fallback = ''): void => {
    const element = textarea.current
    if (element === null) return
    const start = element.selectionStart
    const end = element.selectionEnd
    const selection = element.value.slice(start, end) || fallback
    const next = `${element.value.slice(0, start)}${before}${selection}${after}${element.value.slice(end)}`
    applyEdit(next, start + before.length, start + before.length + selection.length)
  }

  const prefixLines = (prefix: string): void => {
    const element = textarea.current
    if (element === null) return
    const start = element.selectionStart
    const end = element.selectionEnd
    const lineStart = element.value.lastIndexOf('\n', start - 1) + 1
    const lineEnd = element.value.indexOf('\n', end) === -1 ? element.value.length : element.value.indexOf('\n', end)
    const block = element.value.slice(lineStart, lineEnd)
    const nextBlock = block.split('\n').map(line => `${prefix}${line}`).join('\n')
    const next = `${element.value.slice(0, lineStart)}${nextBlock}${element.value.slice(lineEnd)}`
    applyEdit(next, lineStart, lineStart + nextBlock.length)
  }

  const insertBlock = (text: string): void => {
    const element = textarea.current
    if (element === null) return
    const start = element.selectionStart
    const end = element.selectionEnd
    const before = element.value.slice(0, start)
    const after = element.value.slice(end)
    const lead = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
    const tail = after === '' || after.startsWith('\n') ? '' : '\n'
    const block = `${lead}${text}${tail}`
    applyEdit(`${before}${block}${after}`, start + block.length, start + block.length)
  }

  const runTool = (id: string): void => {
    switch (id) {
      case 'h1':
        prefixLines('# ')
        break
      case 'h2':
        prefixLines('## ')
        break
      case 'bold':
        replaceSelection('**', '**', t('editor.sampleText'))
        break
      case 'italic':
        replaceSelection('*', '*', t('editor.sampleText'))
        break
      case 'link':
        replaceSelection('[', '](https://)', t('editor.sampleLink'))
        break
      case 'list':
        prefixLines('- ')
        break
      case 'quote':
        prefixLines('> ')
        break
      case 'code':
        insertBlock('```\n' + t('editor.sampleCode') + '\n```')
        break
      case 'table':
        insertBlock('| Column | Column |\n| --- | --- |\n| Value | Value |')
        break
      case 'diagram':
        insertBlock('```mermaid\nflowchart LR\n  Idea --> Note\n  Note --> Publish\n```')
        break
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    const element = event.currentTarget
    const mod = event.metaKey || event.ctrlKey
    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault()
      onSave()
      return
    }
    if (mod && event.key.toLowerCase() === 'b') {
      event.preventDefault()
      runTool('bold')
      return
    }
    if (mod && event.key.toLowerCase() === 'i') {
      event.preventDefault()
      runTool('italic')
      return
    }
    if (mod && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      runTool('link')
      return
    }
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault()
      const start = element.selectionStart
      const end = element.selectionEnd
      const next = `${element.value.slice(0, start)}  ${element.value.slice(end)}`
      applyEdit(next, start + 2, start + 2)
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      const start = element.selectionStart
      if (start !== element.selectionEnd) return
      const lineStart = element.value.lastIndexOf('\n', start - 1) + 1
      const line = element.value.slice(lineStart, start)
      const match = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line)
      if (match === null) return
      if (match[3].trim() === '') {
        event.preventDefault()
        const next = `${element.value.slice(0, lineStart)}\n${element.value.slice(start)}`
        applyEdit(next, lineStart + 1, lineStart + 1)
        return
      }
      event.preventDefault()
      const marker = /\d/.test(match[2])
        ? `${String(Number.parseInt(match[2], 10) + 1)}. `
        : `${match[2]} `
      const insertion = `\n${match[1]}${marker}`
      const next = `${element.value.slice(0, start)}${insertion}${element.value.slice(element.selectionEnd)}`
      applyEdit(next, start + insertion.length, start + insertion.length)
    }
  }

  const toolbar = (
    <div className="kb-toolbar" role="toolbar" aria-label={t('editor.formatting')}>
      {TOOLS.map(tool => (
        <button
          key={tool.id}
          type="button"
          className="kb-tool"
          title={t(tool.labelKey)}
          aria-label={t(tool.labelKey)}
          onClick={() => runTool(tool.id)}
        >
          <Icon name={tool.icon} />
        </button>
      ))}
    </div>
  )

  return (
    <div className={`kb-editor kb-mode-${mode}`}>
      {mode === 'preview' ? null : toolbar}
      <div className="kb-editor-body">
        {mode === 'preview' ? null : (
          <div className="kb-write">
            <textarea
              ref={textarea}
              className="kb-textarea kb-markdown-input"
              aria-label={t('editor.markdown')}
              value={tab.content}
              onChange={event => onChange(event.target.value)}
              onKeyDown={onKeyDown}
              onSelect={updateCursor}
              onClick={updateCursor}
              onKeyUp={updateCursor}
              spellCheck
              placeholder={t('editor.placeholder')}
            />
          </div>
        )}
        {mode === 'write' ? null : (
          <div className="kb-read">
            {tab.content.trim() === ''
              ? <div className="kb-preview-empty">{t('editor.emptyPreview')}</div>
              : <Preview
                  html={rendered.html}
                  diagrams={rendered.diagrams}
                  t={t}
                  onOpenWikilink={onOpenWikilink}
                  onOpenNoteLink={onOpenNoteLink}
                />}
          </div>
        )}
      </div>
      {tab.conflict === null ? null : (
        <div className="kb-conflict" role="alert">
          <div className="kb-conflict-copy">
            <strong>{t('editor.conflictTitle')}</strong>
            <span>{t('editor.conflictBody')}</span>
          </div>
          <div className="kb-conflict-actions">
            <button type="button" className="kb-button kb-button-danger" onClick={onOverwriteConflict}>{t('editor.overwrite')}</button>
            <button type="button" className="kb-button kb-button-primary" onClick={onReloadConflict}>{t('editor.reload')}</button>
          </div>
        </div>
      )}
      <div className="kb-statusbar">
        <span className="kb-status-path" title={tab.path}>{noteDir(tab.path) === '' ? t('editor.root') : noteDir(tab.path)}</span>
        <span className="kb-status-dot" aria-hidden="true">/</span>
        <span>{noteTitle(tab.path)}</span>
        <span className="kb-status-spacer" />
        {tab.error === '' ? null : (
          <>
            <span className="kb-status-error" role="alert">{tab.error}</span>
            <button type="button" className="kb-status-retry" onClick={onSave}>{t('editor.retrySave')}</button>
          </>
        )}
        {tab.saving ? <span className="kb-status-saving">{t('editor.saving')}</span> : null}
        <span>{t('editor.words', { count: words })}</span>
        <span>{t('editor.cursor', { line: cursor.line, column: cursor.column })}</span>
      </div>
    </div>
  )
}

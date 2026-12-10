import { Editor, defaultValueCtx, editorViewCtx, editorViewOptionsCtx, rootCtx } from '@milkdown/core'
import { clipboard } from '@milkdown/plugin-clipboard'
import { cursor } from '@milkdown/plugin-cursor'
import { history, redoCommand, undoCommand } from '@milkdown/plugin-history'
import { listener, listenerConfigCtx, listenerCtx } from '@milkdown/plugin-listener'
import { commonmark } from '@milkdown/preset-commonmark'
import { gfm } from '@milkdown/preset-gfm'
import { Milkdown, MilkdownProvider, useEditor } from '@milkdown/react'
import { $prose, callCommand, replaceAll } from '@milkdown/utils'
import { Plugin } from '@milkdown/prose/state'
import { redo as historyRedo, undo as historyUndo } from 'prosemirror-history'
import { createVimPlugin, getVimStateFromEditorState } from 'vim-prosemirror'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import mermaid from 'mermaid'
import { Icon, type IconName } from './icons.tsx'
import { renderMarkdown } from './markdown.ts'
import { useT } from './i18n.tsx'
import { NotePickerDialog } from './dialogs.tsx'
import { plainify, richify, splitFrontmatter } from './rich.ts'
import { highlightMarkdown } from './highlight.ts'
import { noteDir, noteTitle, uploadImage } from './api.ts'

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
  backlinkCount: number
  onOpenBacklinks: () => void
  onUploadError: (message: string) => void
  notes: string[]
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

function MilkdownNote({ markdown, notePath, resolveAsset, onChange, onOpenWikilink, onOpenNoteLink, vim }: {
  markdown: string
  notePath: string
  resolveAsset: (source: string) => string
  onChange: (markdown: string) => void
  onOpenWikilink: (target: string) => void
  onOpenNoteLink: (href: string) => void
  vim: boolean
}): ReactNode {
  return (
    <MilkdownProvider>
      <MilkdownSurface markdown={markdown} notePath={notePath} resolveAsset={resolveAsset} onChange={onChange} onOpenWikilink={onOpenWikilink} onOpenNoteLink={onOpenNoteLink} vim={vim} />
    </MilkdownProvider>
  )
}

export function MilkdownPreview({ markdown, notePath, resolveAsset, onOpenWikilink, onOpenNoteLink }: {
  markdown: string
  notePath: string
  resolveAsset: (source: string) => string
  onOpenWikilink: (target: string) => void
  onOpenNoteLink: (href: string) => void
}): ReactNode {
  return (
    <MilkdownProvider>
      <MilkdownSurface
        markdown={markdown}
        notePath={notePath}
        resolveAsset={resolveAsset}
        onChange={() => {}}
        onOpenWikilink={onOpenWikilink}
        onOpenNoteLink={onOpenNoteLink}
        readOnly
      />
    </MilkdownProvider>
  )
}

function MilkdownSurface({ markdown, notePath, resolveAsset, onChange, onOpenWikilink, onOpenNoteLink, readOnly = false, vim = false }: {
  markdown: string
  notePath: string
  resolveAsset: (source: string) => string
  onChange: (markdown: string) => void
  onOpenWikilink: (target: string) => void
  onOpenNoteLink: (href: string) => void
  readOnly?: boolean
  vim?: boolean
}): ReactNode {
  const t = useT()
  const host = useRef<HTMLDivElement>(null)
  const markdownRef = useRef(markdown)
  markdownRef.current = markdown
  const bodyRef = useRef(richify(splitFrontmatter(markdown).body, resolveAsset))
  const changeRef = useRef(onChange)
  changeRef.current = onChange
  const [vimMode, setVimMode] = useState('normal')

  const { get, loading } = useEditor((root) => {
    const initial = splitFrontmatter(markdownRef.current)
    const initialBody = richify(initial.body, resolveAsset)
    const editor = Editor.make()
      .config(ctx => {
        ctx.set(rootCtx, root)
        ctx.set(defaultValueCtx, initialBody)
        if (readOnly) {
          ctx.set(editorViewOptionsCtx, { editable: () => false, attributes: { class: 'kb-milkdown-read' } })
        } else {
          ctx.set(listenerConfigCtx, { debounce: 0 })
          ctx.get(listenerCtx).markdownUpdated((_ctx, next) => {
            bodyRef.current = next
            const header = splitFrontmatter(markdownRef.current).header
            changeRef.current(`${header}${plainify(next, notePath)}`)
          })
          if (vim) {
            ctx.get(listenerCtx).stateUpdated((_ctx, state) => {
              const next = getVimStateFromEditorState(state)
              if (next !== null) setVimMode(current => current === next.mode ? current : next.mode)
            })
          }
        }
      })
      .use(commonmark)
      .use(gfm)
    if (readOnly) editor.use(mermaidPreviewPlugin)
    else {
      editor.use(history).use(clipboard).use(cursor).use(listener)
      if (vim) editor.use(vimPlugin)
    }
    return editor
  }, [notePath, readOnly, vim])

  useEffect(() => {
    if (loading) return
    const body = splitFrontmatter(markdown).body
    const richBody = richify(body, resolveAsset)
    if (richBody === bodyRef.current) return
    const editor = get()
    if (editor === undefined) return
    editor.action(replaceAll(richBody))
    bodyRef.current = richBody
  }, [get, loading, markdown, notePath, resolveAsset])

  useEffect(() => {
    if (readOnly) return
    const element = host.current
    if (element === null) return
    const onUndo = (event: globalThis.KeyboardEvent): void => {
      const mod = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()
      if (!mod || (key !== 'z' && key !== 'y')) return
      const editor = get()
      if (editor === undefined) return
      event.preventDefault()
      event.stopPropagation()
      const command = key === 'y' || (key === 'z' && event.shiftKey) ? redoCommand : undoCommand
      editor.action(callCommand(command.key))
    }
    element.addEventListener('keydown', onUndo, true)
    return () => element.removeEventListener('keydown', onUndo, true)
  }, [get, readOnly])

  return (
    <div
      ref={host}
      className={readOnly ? 'kb-milkdown kb-milkdown-preview' : 'kb-milkdown'}
      onClick={event => {
        const anchor = event.target instanceof Element ? event.target.closest('a') : null
        const href = anchor?.getAttribute('href') ?? ''
        if (href.startsWith('dsh-wiki://')) {
          event.preventDefault()
          try {
            onOpenWikilink(decodeURIComponent(href.slice('dsh-wiki://'.length)))
          } catch {
            // A malformed link is left alone.
          }
        } else if (/\.md(?:#.*)?$/i.test(href) && !/^[a-z][a-z0-9+.-]*:/i.test(href)) {
          event.preventDefault()
          onOpenNoteLink(href)
        } else if (/^(https?:|mailto:)/i.test(href)) {
          event.preventDefault()
          window.open(href, '_blank', 'noopener,noreferrer')
        }
      }}
    >
      {loading ? <div className="kb-milkdown-loading">{t('editor.richLoading')}</div> : null}
      {vim && !readOnly ? <div className={`kb-vim-badge kb-vim-${vimMode}`} role="status">{vimMode.toUpperCase()}</div> : null}
      <Milkdown />
    </div>
  )
}

function wordCount(value: string): number {
  const text = value.trim()
  return text === '' ? 0 : text.split(/\s+/).length
}

let mermaidReady = false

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

const vimPlugin = $prose(ctx => createVimPlugin({
  undo: () => {
    const view = ctx.get(editorViewCtx)
    return view === undefined ? false : historyUndo(view.state, transaction => view.dispatch(transaction))
  },
  redo: () => {
    const view = ctx.get(editorViewCtx)
    return view === undefined ? false : historyRedo(view.state, transaction => view.dispatch(transaction))
  },
}))

let milkdownDiagramId = 0
const mermaidPreviewPlugin = $prose(() => new Plugin({
  props: {
    nodeViews: {
      code_block: node => {
        const dom = document.createElement('div')
        dom.className = 'kb-milkdown-code'
        const pre = document.createElement('pre')
        const code = document.createElement('code')
        pre.append(code)
        const diagram = document.createElement('div')
        diagram.className = 'kb-diagram'
        dom.append(pre, diagram)
        let current = node
        let key = ''
        let cancelled = false
        let sequence = 0

        const showError = (error: unknown): void => {
          diagram.replaceChildren()
          const failure = document.createElement('div')
          failure.className = 'kb-diagram-error'
          const title = document.createElement('p')
          title.className = 'kb-diagram-error-title'
          title.textContent = 'Diagram error'
          const detail = document.createElement('pre')
          detail.textContent = `${error instanceof Error ? error.message : String(error)}\n\n${current.textContent}`
          failure.append(title, detail)
          diagram.append(failure)
        }

        const render = (): void => {
          const language = String(current.attrs.language ?? '')
          const source = current.textContent
          if (language !== 'mermaid') {
            pre.hidden = false
            diagram.hidden = true
            code.className = language === '' ? '' : `language-${language}`
            code.textContent = source
            return
          }
          pre.hidden = true
          diagram.hidden = false
          const nextKey = `${language}\u0000${source}`
          if (nextKey === key) return
          key = nextKey
          sequence += 1
          const request = sequence
          const id = `kb-preview-mermaid-${milkdownDiagramId}`
          milkdownDiagramId += 1
          diagram.replaceChildren()
          const label = document.createElement('div')
          label.className = 'kb-diagram-loading'
          label.textContent = 'Drawing diagram...'
          diagram.append(label)
          prepareMermaid()
          try {
            mermaid.initialize({
              startOnLoad: false,
              securityLevel: 'strict',
              theme: 'base',
              fontFamily: 'inherit',
              themeVariables: themeVariables(diagram),
            })
            void mermaid.render(id, source)
              .then(({ svg }) => {
                if (!cancelled && request === sequence) diagram.innerHTML = svg
              })
              .catch(error => {
                if (!cancelled && request === sequence) showError(error)
              })
          } catch (error) {
            showError(error)
          }
        }

        render()
        return {
          dom,
          update(next: typeof node) {
            if (next.type.name !== 'code_block') return false
            current = next
            render()
            return true
          },
          destroy() {
            cancelled = true
          },
        }
      },
    },
  },
}))

export function EditorPane({ tab, mode, resolveAsset, onChange, onSave, onReloadConflict, onOverwriteConflict, onOpenWikilink, onOpenNoteLink, backlinkCount, onOpenBacklinks, onUploadError, notes }: EditorProps): ReactNode {
  const t = useT()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const highlight = useRef<HTMLPreElement>(null)
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const [uploading, setUploading] = useState(0)
  const [findOpen, setFindOpen] = useState(false)
  const [sourceMode, setSourceMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('dsh-kb:source') === '1'
    } catch {
      return false
    }
  })
  const [linkPickerOpen, setLinkPickerOpen] = useState(false)
  const [linkAnchor, setLinkAnchor] = useState<{ start: number; end: number } | null>(null)
  const [findQuery, setFindQuery] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  const findInput = useRef<HTMLInputElement>(null)
  const [vimEnabled, setVimEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('dsh-kb:vim')
      return saved === null ? true : saved === '1'
    } catch {
      return true
    }
  })
  const [outlineOpen, setOutlineOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('dsh-kb:outline') === '1'
    } catch {
      return false
    }
  })
  const rendered = useMemo(() => renderMarkdown(tab.content, { resolveAsset }), [tab.content, resolveAsset])
  const words = useMemo(() => wordCount(tab.content), [tab.content])
  const highlighted = useMemo(() => highlightMarkdown(tab.content), [tab.content])

  const updateCursor = (): void => {
    const element = textarea.current
    if (element === null) return
    const before = element.value.slice(0, element.selectionStart)
    const lines = before.split('\n')
    setCursor({ line: lines.length, column: (lines[lines.length - 1]?.length ?? 0) + 1 })
  }

  const relativeAsset = (assetPath: string): string => {
    const from = noteDir(tab.path).split('/').filter(Boolean)
    const to = assetPath.split('/').filter(Boolean)
    let shared = 0
    while (shared < from.length && shared < to.length && from[shared] === to[shared]) shared += 1
    return [...from.slice(shared).map(() => '..'), ...to.slice(shared)].join('/')
  }

  const fileToBase64 = (file: File): Promise<string> => new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error(t('toast.uploadFailed', { error: file.name })))
    reader.readAsDataURL(file)
  })

  const uploadFiles = async (files: File[]): Promise<void> => {
    const images = files.filter(file => file.type.startsWith('image/'))
    if (images.length === 0) return
    setUploading(images.length)
    try {
      const snippets: string[] = []
      for (const file of images) {
        const data = await fileToBase64(file)
        const uploaded = await uploadImage(tab.path, file.name, data)
        const alt = file.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '')
        snippets.push(`![${alt}](${relativeAsset(uploaded.path)})`)
      }
      const snippet = snippets.join('\n')
      if (textarea.current === null) {
        onChange(`${tab.content}${tab.content === '' || tab.content.endsWith('\n') ? '' : '\n'}\n${snippet}\n`)
      } else {
        replaceSelection(snippet, '', '')
      }
    } catch (error) {
      onUploadError(t('toast.uploadFailed', { error: error instanceof Error ? error.message : String(error) }))
    } finally {
      setUploading(0)
    }
  }

  const findMatches = (value: string): number[] => {
    const needle = value.toLocaleLowerCase()
    if (needle === '') return []
    const haystack = tab.content.toLocaleLowerCase()
    const found: number[] = []
    let cursor = 0
    while (found.length < 500) {
      const at = haystack.indexOf(needle, cursor)
      if (at === -1) break
      found.push(at)
      cursor = at + Math.max(1, needle.length)
    }
    return found
  }

  const selectFindMatch = (index: number, query = findQuery): void => {
    const matches = findMatches(query)
    if (matches.length === 0) return
    const bounded = ((index % matches.length) + matches.length) % matches.length
    setFindIndex(bounded)
    const element = textarea.current
    if (element === null) return
    element.focus()
    element.setSelectionRange(matches[bounded], matches[bounded] + query.length)
    updateCursor()
  }

  const openFind = (): void => {
    setFindOpen(true)
    window.requestAnimationFrame(() => findInput.current?.focus())
  }

  const openLinkPicker = (): void => {
    const element = textarea.current
    setLinkAnchor(element === null ? { start: 0, end: 0 } : { start: element.selectionStart, end: element.selectionEnd })
    setLinkPickerOpen(true)
  }

  const insertNoteLink = (path: string): void => {
    const anchor = linkAnchor ?? { start: 0, end: 0 }
    const label = noteTitle(path)
    const target = path.replace(/\.(md|markdown)$/i, '')
    const link = `[[${target}|${label}]]`
    const element = textarea.current
    const value = element?.value ?? tab.content
    const next = `${value.slice(0, anchor.start)}${link}${value.slice(anchor.end)}`
    applyEdit(next, anchor.start + link.length, anchor.start + link.length)
    setLinkPickerOpen(false)
  }

  const jumpToHeading = (heading: { id: string; line: number }): void => {
    const preview = document.getElementById(heading.id)
    preview?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    const element = textarea.current
    if (element === null) return
    const lines = tab.content.split('\n')
    const offset = lines.slice(0, heading.line).join('\n').length + (heading.line > 0 ? 1 : 0)
    element.focus()
    element.setSelectionRange(offset, offset)
    updateCursor()
  }

  const toggleOutline = (): void => {
    setOutlineOpen(previous => {
      const next = !previous
      try {
        window.localStorage.setItem('dsh-kb:outline', next ? '1' : '0')
      } catch {
        // Storage can be unavailable; the panel still toggles.
      }
      return next
    })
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
    if (mod && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      openFind()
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
      <button
        type="button"
        className="kb-tool kb-source-toggle"
        aria-pressed={sourceMode}
        title={sourceMode ? t('editor.rich') : t('editor.source')}
        aria-label={sourceMode ? t('editor.rich') : t('editor.source')}
        onClick={() => {
          const next = !sourceMode
          setSourceMode(next)
          if (!next) setFindOpen(false)
          try {
            window.localStorage.setItem('dsh-kb:source', next ? '1' : '0')
          } catch {
            // Storage can be unavailable; the mode still toggles.
          }
        }}
      >
        <Icon name={sourceMode ? 'eye' : 'code'} />
      </button>
      {sourceMode ? null : (
        <>
          <button
            type="button"
            className="kb-tool kb-vim-toggle"
            aria-pressed={vimEnabled}
            title={t('editor.vim')}
            aria-label={t('editor.vim')}
            onClick={() => {
              const next = !vimEnabled
              setVimEnabled(next)
              try {
                window.localStorage.setItem('dsh-kb:vim', next ? '1' : '0')
              } catch {
                // Storage can be unavailable; the mode still toggles.
              }
            }}
          >
            <span aria-hidden="true">V</span>
          </button>
          <span className="kb-tool-divider" aria-hidden="true" />
        </>
      )}
      {sourceMode ? TOOLS.map(tool => (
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
      )) : null}
      {sourceMode ? (
        <>
          <span className="kb-tool-divider" aria-hidden="true" />
          <button type="button" className="kb-tool" title={t('editor.find')} aria-label={t('editor.find')} onClick={openFind}>
            <Icon name="search" />
          </button>
          <button type="button" className="kb-tool" title={t('linkPicker.title')} aria-label={t('linkPicker.title')} onClick={openLinkPicker}>
            <Icon name="notebook" />
          </button>
        </>
      ) : null}
      <span className="kb-tool-divider" aria-hidden="true" />
      <button
        type="button"
        className="kb-tool kb-outline-toggle"
        aria-pressed={outlineOpen}
        title={t('editor.outline')}
        aria-label={t('editor.outline')}
        onClick={toggleOutline}
      >
        <Icon name="bookmark" />
      </button>
    </div>
  )

  return (
    <div
      className={`kb-editor kb-mode-${mode}`}
      onDragOver={event => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }
      }}
      onPasteCapture={event => {
        const files = Array.from(event.clipboardData.files)
        if (files.length > 0) {
          event.preventDefault()
          void uploadFiles(files)
        }
      }}
      onDropCapture={event => {
        const files = Array.from(event.dataTransfer.files)
        if (files.length > 0) {
          event.preventDefault()
          void uploadFiles(files)
        }
      }}
    >
      {mode === 'preview' ? null : toolbar}
      <div className="kb-editor-body">
        {mode === 'preview' ? null : (
          <div className="kb-write">
            {sourceMode ? (
              <div className="kb-source-wrap">
                <pre ref={highlight} className="kb-source-highlight" aria-hidden="true"><code dangerouslySetInnerHTML={{ __html: highlighted }} /></pre>
                <textarea
                  ref={textarea}
                  className="kb-textarea kb-markdown-input kb-source-input"
                  aria-label={t('editor.markdown')}
                  value={tab.content}
                  onChange={event => onChange(event.target.value)}
                  onKeyDown={onKeyDown}
                  onSelect={updateCursor}
                  onClick={updateCursor}
                  onKeyUp={updateCursor}
                  onScroll={event => {
                    const layer = highlight.current
                    if (layer === null) return
                    layer.scrollTop = event.currentTarget.scrollTop
                    layer.scrollLeft = event.currentTarget.scrollLeft
                  }}
                  spellCheck
                  placeholder={t('editor.placeholder')}
                />
              </div>
            ) : (
              <MilkdownNote key={tab.path} markdown={tab.content} notePath={tab.path} resolveAsset={resolveAsset} onChange={onChange} onOpenWikilink={onOpenWikilink} onOpenNoteLink={onOpenNoteLink} vim={vimEnabled} />
            )}
          </div>
        )}
        {mode === 'write' ? null : (
          <div className="kb-read">
            {tab.content.trim() === ''
              ? <div className="kb-preview-empty">{t('editor.emptyPreview')}</div>
              : <MilkdownPreview
                  key={tab.path}
                  markdown={tab.content}
                  notePath={tab.path}
                  resolveAsset={resolveAsset}
                  onOpenWikilink={onOpenWikilink}
                  onOpenNoteLink={onOpenNoteLink}
                />}
          </div>
        )}
        {outlineOpen ? (
          <aside className="kb-outline" aria-label={t('editor.outline')}>
            <div className="kb-outline-title">{t('editor.outline')}</div>
            {rendered.headings.length === 0 ? <p className="kb-outline-empty">{t('editor.noHeadings')}</p> : (
              <nav className="kb-outline-list">
                {rendered.headings.map(heading => (
                  <button
                    key={`${heading.id}-${heading.line}`}
                    type="button"
                    className="kb-outline-item"
                    style={{ paddingLeft: `${8 + (heading.level - 1) * 10}px` }}
                    onClick={() => jumpToHeading(heading)}
                  >
                    {heading.text}
                  </button>
                ))}
              </nav>
            )}
          </aside>
        ) : null}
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
      {linkPickerOpen ? (
        <NotePickerDialog notes={notes} onPick={insertNoteLink} onClose={() => setLinkPickerOpen(false)} />
      ) : null}

      {findOpen && sourceMode ? (
        <div className="kb-findbar" role="search">
          <span className="kb-findbar-label">{t('editor.find')}</span>
          <input
            ref={findInput}
            className="kb-input kb-findbar-input"
            value={findQuery}
            onChange={event => {
              const value = event.target.value
              setFindQuery(value)
              setFindIndex(0)
              selectFindMatch(0, value)
            }}
            onKeyDown={event => {
              if (event.key === 'Escape') {
                event.preventDefault()
                setFindOpen(false)
                textarea.current?.focus()
              } else if (event.key === 'Enter') {
                event.preventDefault()
                selectFindMatch(findIndex + (event.shiftKey ? -1 : 1))
              }
            }}
            placeholder={t('editor.findPlaceholder')}
            aria-label={t('editor.findPlaceholder')}
          />
          <span className="kb-findbar-count">{findQuery === '' ? '' : t('editor.findCount', { index: findMatches(findQuery).length === 0 ? 0 : findIndex + 1, total: findMatches(findQuery).length })}</span>
          <button type="button" className="kb-icon-button kb-find-prev" aria-label={t('editor.findPrevious')} title={t('editor.findPrevious')} onClick={() => selectFindMatch(findIndex - 1)}>
            <Icon name="chevron-right" size={14} />
          </button>
          <button type="button" className="kb-icon-button" aria-label={t('editor.findNext')} title={t('editor.findNext')} onClick={() => selectFindMatch(findIndex + 1)}>
            <Icon name="chevron-right" size={14} />
          </button>
          <button type="button" className="kb-icon-button" aria-label={t('dialog.close')} title={t('dialog.close')} onClick={() => { setFindOpen(false); textarea.current?.focus() }}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ) : null}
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
        {uploading > 0 ? <span className="kb-status-saving">{t('editor.uploading', { count: uploading })}</span> : null}
        {tab.saving ? <span className="kb-status-saving">{t('editor.saving')}</span> : null}
        <button type="button" className="kb-status-links" onClick={onOpenBacklinks}>
          <Icon name="link" size={12} />
          {t('editor.backlinks', { count: backlinkCount })}
        </button>
        <span>{t('editor.words', { count: words })}</span>
        {sourceMode ? <span>{t('editor.cursor', { line: cursor.line, column: cursor.column })}</span> : null}
      </div>
    </div>
  )
}

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Icon, type IconName } from './icons.tsx'
import { useT } from './i18n.tsx'
import type { Backlink, BrokenLink, KbState, OrphanNote, TagInfo, TrashEntry } from './api.ts'

interface ModalProps {
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  wide?: boolean
}

export function Modal({ title, description, children, footer, onClose, wide = false }: ModalProps): ReactNode {
  const t = useT()
  const titleId = useId()
  const surface = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const element = surface.current
    const focusables = (): HTMLElement[] => element === null
      ? []
      : Array.from(element.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]'))
    const timer = window.requestAnimationFrame(() => {
      const preferred = element?.querySelector<HTMLElement>('[data-autofocus]')
      ;(preferred ?? focusables()[0] ?? element)?.focus()
    })
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(timer)
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [])

  return (
    <div className="kb-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
      <div
        ref={surface}
        className={wide ? 'kb-modal kb-modal-wide' : 'kb-modal'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="kb-modal-head">
          <div className="kb-modal-heading">
            <h2 id={titleId} className="kb-modal-title">{title}</h2>
            {description === undefined ? null : <p className="kb-modal-description">{description}</p>}
          </div>
          <button type="button" className="kb-icon-button" aria-label={t('dialog.close')} onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="kb-modal-body">{children}</div>
        {footer === undefined ? null : <div className="kb-modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

interface PromptProps {
  title: string
  description?: string
  label: string
  initial?: string
  placeholder?: string
  submitLabel: string
  busy?: boolean
  error?: string
  selectStem?: boolean
  onClose: () => void
  onSubmit: (value: string) => void
}

export function PromptDialog({ title, description, label, initial = '', placeholder, submitLabel, busy = false, error = '', selectStem = false, onClose, onSubmit }: PromptProps): ReactNode {
  const t = useT()
  const [value, setValue] = useState(initial)
  const input = useRef<HTMLInputElement>(null)
  const submit = (event: FormEvent): void => {
    event.preventDefault()
    if (value.trim() === '' || busy) return
    onSubmit(value.trim())
  }
  useEffect(() => {
    const element = input.current
    if (element === null) return
    element.focus()
    if (selectStem) {
      const dot = element.value.lastIndexOf('.')
      element.setSelectionRange(0, dot > 0 ? dot : element.value.length)
    }
  }, [selectStem])
  return (
    <Modal
      title={title}
      description={description}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="kb-button" onClick={onClose}>{t('dialog.cancel')}</button>
          <button type="submit" form="kb-prompt-form" className="kb-button kb-button-primary" disabled={busy || value.trim() === ''}>
            {busy ? t('dialog.working') : submitLabel}
          </button>
        </>
      )}
    >
      <form id="kb-prompt-form" className="kb-field" onSubmit={submit}>
        <label htmlFor="kb-prompt-input">{label}</label>
        <input
          ref={input}
          id="kb-prompt-input"
          data-autofocus
          className="kb-input"
          value={value}
          placeholder={placeholder}
          onChange={event => setValue(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        {error === '' ? null : <p className="kb-field-error" role="alert">{error}</p>}
      </form>
    </Modal>
  )
}

interface ConfirmProps {
  title: string
  message: string
  confirmLabel: string
  busy?: boolean
  onClose: () => void
  onConfirm: () => void
}

export function ConfirmDialog({ title, message, confirmLabel, busy = false, onClose, onConfirm }: ConfirmProps): ReactNode {
  const t = useT()
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="kb-button" onClick={onClose}>{t('dialog.cancel')}</button>
          <button type="button" className="kb-button kb-button-danger" disabled={busy} onClick={onConfirm}>
            {busy ? t('dialog.working') : confirmLabel}
          </button>
        </>
      )}
    >
      <p className="kb-confirm-message">{message}</p>
    </Modal>
  )
}

interface SettingsProps {
  state: KbState
  busy: boolean
  error: string
  onChooseFolder: () => void
  onOpenVault: (path: string) => void
  onSave: (dailyDir: string, dailyTemplate: string) => void
  onClose: () => void
}

export function SettingsDialog({ state, busy, error, onChooseFolder, onOpenVault, onSave, onClose }: SettingsProps): ReactNode {
  const t = useT()
  const [dailyDir, setDailyDir] = useState(state.settings.dailyDir)
  const [template, setTemplate] = useState(state.settings.dailyTemplate)
  return (
    <Modal
      title={t('settings.title')}
      description={t('settings.description')}
      onClose={onClose}
      wide
      footer={(
        <>
          <button type="button" className="kb-button" onClick={onClose}>{t('dialog.cancel')}</button>
          <button
            type="button"
            className="kb-button kb-button-primary"
            disabled={busy}
            onClick={() => onSave(dailyDir, template)}
          >
            {busy ? t('dialog.saving') : t('settings.save')}
          </button>
        </>
      )}
    >
      <div className="kb-settings">
        <div className="kb-settings-row">
          <div className="kb-settings-folder">
            <div className="kb-field-label">{t('settings.vaultFolder')}</div>
            <p className="kb-path-display">{state.vault === '' ? t('settings.noFolder') : state.vault}</p>
          </div>
          <button type="button" className="kb-button" onClick={onChooseFolder} disabled={busy}>
            {t('settings.chooseFolder')}
          </button>
        </div>
        {state.recentVaults.filter(path => path !== state.vault).length === 0 ? null : (
          <div className="kb-field">
            <div className="kb-field-label">{t('settings.recent')}</div>
            <div className="kb-recent-list">
              {state.recentVaults.filter(path => path !== state.vault).map(path => (
                <button key={path} type="button" className="kb-recent" onClick={() => onOpenVault(path)} disabled={busy} title={path}>
                  <Icon name="folder" size={14} />
                  <span>{path.split('/').pop() ?? path}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="kb-field">
          <label htmlFor="kb-daily-dir">{t('settings.dailyFolder')}</label>
          <input
            id="kb-daily-dir"
            data-autofocus
            className="kb-input"
            value={dailyDir}
            onChange={event => setDailyDir(event.target.value)}
            placeholder={t('settings.dailyFolderPlaceholder')}
            spellCheck={false}
          />
          <p className="kb-field-hint">{t('settings.dailyFolderHint')}</p>
        </div>
        <div className="kb-field">
          <label htmlFor="kb-daily-template">{t('settings.template')}</label>
          <textarea
            id="kb-daily-template"
            className="kb-textarea kb-template-input"
            value={template}
            onChange={event => setTemplate(event.target.value)}
            rows={6}
            spellCheck={false}
          />
          <p className="kb-field-hint">{t('settings.templateHint')}</p>
        </div>
        {error === '' ? null : <p className="kb-field-error" role="alert">{error}</p>}
      </div>
    </Modal>
  )
}

export interface CommandItem {
  id: string
  title: string
  hint?: string
  group: string
  icon: IconName
  run: () => void
}

interface CommandPaletteProps {
  items: CommandItem[]
  onClose: () => void
}

export function CommandPalette({ items, onClose }: CommandPaletteProps): ReactNode {
  const t = useT()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const needle = query.trim().toLocaleLowerCase()
  const matches = items.filter(item => needle === ''
    || item.title.toLocaleLowerCase().includes(needle)
    || (item.hint ?? '').toLocaleLowerCase().includes(needle)).slice(0, 14)

  useEffect(() => {
    setActive(0)
  }, [query])

  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>(`[data-command-index="${active}"]`)
    row?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const run = (item: CommandItem | undefined): void => {
    if (item === undefined) return
    item.run()
  }

  return (
    <Modal title={t('palette.title')} description={t('palette.description')} onClose={onClose} wide>
      <div className="kb-palette">
        <div className="kb-search kb-palette-search">
          <span className="kb-search-icon"><Icon name="search" size={14} /></span>
          <input
            ref={input}
            data-autofocus
            className="kb-search-input"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.placeholder')}
            role="combobox"
            aria-expanded="true"
            aria-controls="kb-command-list"
            aria-activedescendant={matches[active] === undefined ? undefined : `kb-command-${matches[active].id}`}
            onKeyDown={event => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                if (matches.length > 0) setActive(current => Math.min(matches.length - 1, current + 1))
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActive(current => Math.max(0, current - 1))
              } else if (event.key === 'Enter') {
                event.preventDefault()
                run(matches[active])
              }
            }}
          />
        </div>
        <div ref={list} id="kb-command-list" className="kb-command-list" role="listbox" aria-label={t('palette.results')}>
          {matches.length === 0 ? <p className="kb-search-empty">{t('palette.empty')}</p> : null}
          {matches.map((item, index) => {
            const previous = matches[index - 1]
            const showGroup = previous === undefined || previous.group !== item.group
            return (
              <div key={item.id}>
                {showGroup ? <div className="kb-command-group">{item.group}</div> : null}
                <button
                  id={`kb-command-${item.id}`}
                  data-command-index={index}
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  className={index === active ? 'kb-command kb-command-active' : 'kb-command'}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => run(item)}
                >
                  <Icon name={item.icon} size={15} />
                  <span className="kb-command-title">{item.title}</span>
                  {item.hint === undefined ? null : <span className="kb-command-hint">{item.hint}</span>}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}

interface BacklinksProps {
  path: string
  backlinks: Backlink[]
  onOpen: (path: string) => void
  onClose: () => void
}

export function BacklinksDialog({ path, backlinks, onOpen, onClose }: BacklinksProps): ReactNode {
  const t = useT()
  return (
    <Modal title={t('links.title')} description={t('links.description', { path })} onClose={onClose} wide>
      {backlinks.length === 0 ? <p className="kb-search-empty">{t('links.empty')}</p> : (
        <div className="kb-link-list">
          {backlinks.map(link => (
            <button key={link.path} type="button" className="kb-link-row" onClick={() => onOpen(link.path)}>
              <span className="kb-link-row-title">{link.title}</span>
              <span className="kb-link-row-path">{link.path}</span>
              <span className="kb-link-row-excerpt">{link.excerpt}</span>
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}

interface TrashProps {
  entries: TrashEntry[]
  loading: boolean
  error: string
  onRestore: (entry: TrashEntry) => void
  onDelete: (entry: TrashEntry) => void
  onClose: () => void
}

export function TrashDialog({ entries, loading, error, onRestore, onDelete, onClose }: TrashProps): ReactNode {
  const t = useT()
  return (
    <Modal title={t('trash.title')} description={t('trash.description')} onClose={onClose} wide>
      {loading ? <p className="kb-search-empty">{t('trash.loading')}</p> : error !== '' ? <p className="kb-field-error" role="alert">{error}</p> : entries.length === 0 ? (
        <p className="kb-search-empty">{t('trash.empty')}</p>
      ) : (
        <div className="kb-trash-list">
          {entries.map(entry => (
            <div key={entry.trash} className="kb-trash-row">
              <div className="kb-trash-copy">
                <span className="kb-trash-title">{entry.original === '' ? entry.trash : entry.original}</span>
                <span className="kb-trash-meta">{entry.deletedAt === '' ? t('trash.unknownDate') : new Date(entry.deletedAt).toLocaleString()}</span>
              </div>
              <div className="kb-trash-actions">
                <button type="button" className="kb-button kb-button-sm" disabled={entry.original === ''} onClick={() => onRestore(entry)}>
                  {t('trash.restore')}
                </button>
                <button type="button" className="kb-button kb-button-sm kb-button-danger" onClick={() => onDelete(entry)}>
                  {t('trash.delete')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}

interface TagsProps {
  tags: TagInfo[]
  loading: boolean
  error: string
  onOpenNote: (path: string) => void
  onClose: () => void
}

export function TagsDialog({ tags, loading, error, onOpenNote, onClose }: TagsProps): ReactNode {
  const t = useT()
  const [selected, setSelected] = useState(tags[0]?.tag ?? '')
  const current = tags.find(tag => tag.tag === selected) ?? tags[0]
  return (
    <Modal title={t('tags.title')} description={t('tags.description')} onClose={onClose} wide>
      {loading ? <p className="kb-search-empty">{t('tags.loading')}</p> : error !== '' ? <p className="kb-field-error" role="alert">{error}</p> : tags.length === 0 ? (
        <p className="kb-search-empty">{t('tags.empty')}</p>
      ) : (
        <div className="kb-tags">
          <div className="kb-tag-list" role="listbox" aria-label={t('tags.title')}>
            {tags.map(tag => (
              <button
                key={tag.tag}
                type="button"
                role="option"
                aria-selected={tag.tag === current?.tag}
                className={tag.tag === current?.tag ? 'kb-tag kb-tag-active' : 'kb-tag'}
                onClick={() => setSelected(tag.tag)}
              >
                <span>{tag.tag}</span>
                <span className="kb-tag-count">{tag.count}</span>
              </button>
            ))}
          </div>
          <div className="kb-tag-notes">
            <div className="kb-outline-title">{current?.tag}</div>
            {(current?.paths ?? []).map(path => (
              <button key={path} type="button" className="kb-tag-note" onClick={() => { onOpenNote(path); onClose() }}>
                <Icon name="file-text" size={14} />
                <span>{path}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  )
}

interface DailyProps {
  initial: string
  onOpen: (date: string) => void
  onClose: () => void
}

export function DailyDialog({ initial, onOpen, onClose }: DailyProps): ReactNode {
  const t = useT()
  const [date, setDate] = useState(initial)
  return (
    <Modal
      title={t('daily.title')}
      description={t('daily.description')}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="kb-button" onClick={onClose}>{t('dialog.cancel')}</button>
          <button type="button" className="kb-button kb-button-primary" disabled={date === ''} onClick={() => onOpen(date)}>
            {t('daily.open')}
          </button>
        </>
      )}
    >
      <div className="kb-field">
        <label htmlFor="kb-daily-date">{t('daily.date')}</label>
        <input
          id="kb-daily-date"
          data-autofocus
          type="date"
          className="kb-input"
          value={date}
          onChange={event => setDate(event.target.value)}
        />
      </div>
    </Modal>
  )
}

interface NotePickerProps {
  notes: string[]
  onPick: (path: string) => void
  onClose: () => void
}

export function NotePickerDialog({ notes, onPick, onClose }: NotePickerProps): ReactNode {
  const t = useT()
  const [query, setQuery] = useState('')
  const needle = query.trim().toLocaleLowerCase()
  const matches = notes.filter(path => needle === '' || path.toLocaleLowerCase().includes(needle)).slice(0, 40)
  return (
    <Modal title={t('linkPicker.title')} description={t('linkPicker.description')} onClose={onClose} wide>
      <div className="kb-palette">
        <div className="kb-search kb-palette-search">
          <span className="kb-search-icon"><Icon name="search" size={14} /></span>
          <input
            data-autofocus
            className="kb-search-input"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={t('linkPicker.placeholder')}
            aria-label={t('linkPicker.placeholder')}
          />
        </div>
        <div className="kb-link-picker">
          {matches.length === 0 ? <p className="kb-search-empty">{t('linkPicker.empty')}</p> : matches.map(path => (
            <button key={path} type="button" className="kb-link-pick" onClick={() => onPick(path)}>
              <Icon name="file-text" size={14} />
              <span className="kb-link-pick-title">{path.split('/').pop()?.replace(/\.(md|markdown)$/i, '') ?? path}</span>
              <span className="kb-link-pick-path">{path}</span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  )
}

interface BrokenLinksProps {
  links: BrokenLink[]
  loading: boolean
  error: string
  onOpenNote: (path: string) => void
  onClose: () => void
}

export function BrokenLinksDialog({ links, loading, error, onOpenNote, onClose }: BrokenLinksProps): ReactNode {
  const t = useT()
  return (
    <Modal title={t('broken.title')} description={t('broken.description')} onClose={onClose} wide>
      {loading ? <p className="kb-search-empty">{t('broken.loading')}</p> : error !== '' ? <p className="kb-field-error" role="alert">{error}</p> : links.length === 0 ? (
        <p className="kb-search-empty">{t('broken.empty')}</p>
      ) : (
        <div className="kb-link-list">
          {links.map((link, index) => (
            <button key={`${link.from}-${link.line}-${index}`} type="button" className="kb-link-row" onClick={() => { onOpenNote(link.from); onClose() }}>
              <span className="kb-link-row-title">{link.target}</span>
              <span className="kb-link-row-path">{link.from}:{link.line} · {link.kind === 'wiki' ? 'wikilink' : 'markdown'}</span>
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}

interface OrphansProps {
  notes: OrphanNote[]
  loading: boolean
  error: string
  onOpenNote: (path: string) => void
  onClose: () => void
}

export function OrphansDialog({ notes, loading, error, onOpenNote, onClose }: OrphansProps): ReactNode {
  const t = useT()
  return (
    <Modal title={t('orphans.title')} description={t('orphans.description')} onClose={onClose} wide>
      {loading ? <p className="kb-search-empty">{t('orphans.loading')}</p> : error !== '' ? <p className="kb-field-error" role="alert">{error}</p> : notes.length === 0 ? (
        <p className="kb-search-empty">{t('orphans.empty')}</p>
      ) : (
        <div className="kb-link-list">
          {notes.map(note => (
            <button key={note.path} type="button" className="kb-link-row" onClick={() => { onOpenNote(note.path); onClose() }}>
              <span className="kb-link-row-title">{note.title}</span>
              <span className="kb-link-row-path">{note.path}</span>
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Icon } from './icons.tsx'
import { useT } from './i18n.tsx'
import type { KbState } from './api.ts'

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
  onSave: (dailyDir: string, dailyTemplate: string) => void
  onClose: () => void
}

export function SettingsDialog({ state, busy, error, onChooseFolder, onSave, onClose }: SettingsProps): ReactNode {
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

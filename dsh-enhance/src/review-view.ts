/**
 * Right-sidebar Review tab: every file this turn wrote or edited, and every
 * image it read, captured, or attached, in one place to look over.
 */
import React from 'react'
import type { FlowSnapshot } from './flow-graph'
import { buildFlowReview, type ReviewFile, type ReviewImage } from './flow-review'

const h: any = React.createElement

type ReviewTranslate = (key: string, params?: Record<string, string | number>) => string
type ReviewRenderFactory = (name: string, props: object, opts?: { fallback?: React.ReactNode }) => React.ReactNode
type ReviewLoadImage = (attachment: unknown) => Promise<string>

export interface ReviewViewProps {
  t: ReviewTranslate
  sessionId: string
  useTrajectory?: (selector: (value: unknown) => unknown) => unknown
  renderFactorySlot?: ReviewRenderFactory
  loadImage?: ReviewLoadImage
}

const REVIEW_ICONS: Record<string, string[]> = {
  file: ['M14 3v4a1 1 0 0 0 1 1h4', 'M17 21H7a2 2 0 0 1 -2 -2V5a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z'],
  image: ['M15 8h.01', 'M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3H6a3 3 0 0 1 -3 -3z', 'M3 16l5 -5c.9 -.9 2.1 -.9 3 0l5 5', 'M14 14l1 -1c.9 -.9 2.1 -.9 3 0l3 3'],
  back: ['M15 6l-6 6l6 6'],
  alert: ['M12 9v4', 'M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0', 'M12 16h.01'],
}

function ReviewIcon({ name, size = 16, className }: { name: string; size?: number; className?: string }) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className,
    'aria-hidden': true,
  }, ...(REVIEW_ICONS[name] ?? []).map((d, index) => h('path', { key: index, d })))
}

function changeLabel(change: ReviewFile['change'], t: ReviewTranslate): string {
  if (change === 'write') return t('review.write')
  if (change === 'patch') return t('review.patch')
  return t('review.edit')
}

function byteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The shared image factory handles the lightbox; without it, names still list. */
function ReviewImages({ images, t, renderFactorySlot, loadImage }: {
  images: readonly ReviewImage[]
  t: ReviewTranslate
  renderFactorySlot?: ReviewRenderFactory
  loadImage?: ReviewLoadImage
  }) {
  if (images.length === 0) return null
  const gallery = renderFactorySlot === undefined || loadImage === undefined
    ? null
    : renderFactorySlot('conversation.images.content', {
      images: images.map((image) => ({ attachment: image.attachment, label: image.name })),
      loadImage,
      align: 'start',
    })
  if (gallery !== null && gallery !== undefined) return h('div', { className: 'dsh-review-images' }, gallery)
  return h('ul', { className: 'dsh-review-image-list' },
    ...images.map((image) => h('li', { key: image.id, className: 'dsh-review-image-fallback' },
      h('span', { className: 'dsh-review-row-icon' }, h(ReviewIcon, { name: 'image' })),
      h('span', { className: 'dsh-review-image-name' }, image.name),
      h('span', { className: 'dsh-review-row-meta' }, t('review.imageOnly')),
    )))
}

/** Edit bodies are two-tone; whole-file and patch bodies stay verbatim. */
function ReviewCode({ file, t }: { file: ReviewFile; t: ReviewTranslate }) {
  const colored = file.change === 'edit' && file.body.length <= 20_000
  const lines = colored ? file.body.split('\n') : []
  return h(React.Fragment, null,
    h('pre', { className: 'dsh-review-code' },
      colored
        ? lines.map((line, index) => h('span', {
          key: index,
          className: line.startsWith('+ ') ? 'is-added' : line.startsWith('- ') ? 'is-removed' : undefined,
        }, index < lines.length - 1 ? `${line}\n` : line))
        : file.body),
    file.truncated
      ? h('div', { className: 'dsh-review-note' }, t('review.truncated', { count: Math.round(file.body.length / 1024) }))
      : null,
  )
}

function FileDetail({ file, t, onBack }: { file: ReviewFile; t: ReviewTranslate; onBack: () => void }) {
  return h('div', { className: 'dsh-review-detail', role: 'region', 'aria-label': file.path },
    h('div', { className: 'dsh-review-detail-head' },
      h('button', {
        type: 'button',
        className: 'dsh-review-back',
        'aria-label': t('review.back'),
        onClick: onBack,
      }, h(ReviewIcon, { name: 'back' })),
      h('div', { className: 'dsh-review-detail-heading' },
        h('div', { className: 'dsh-review-detail-title' }, file.name),
        h('div', { className: 'dsh-review-detail-path' }, file.dir),
      ),
      h('span', { className: `dsh-review-badge is-${file.change}` }, changeLabel(file.change, t)),
    ),
    h('div', { className: 'dsh-review-detail-meta' },
      file.tool,
      file.count > 1 ? ` · ${t('review.edits', { count: file.count })}` : '',
      file.status === 'error' ? ` · ${t('review.failed')}` : file.status === 'running' ? ` · ${t('review.running')}` : '',
    ),
    h('div', { className: 'dsh-review-detail-body' }, h(ReviewCode, { file, t })),
  )
}

function FileRow({ file, t, onSelect }: { file: ReviewFile; t: ReviewTranslate; onSelect: (file: ReviewFile) => void }) {
  return h('button', {
    type: 'button',
    className: 'dsh-review-row',
    onClick: () => onSelect(file),
    'aria-label': `${file.name} · ${changeLabel(file.change, t)}`,
  },
  h('span', { className: 'dsh-review-row-icon' }, h(ReviewIcon, { name: 'file' })),
  h('span', { className: 'dsh-review-row-text' },
    h('span', { className: 'dsh-review-row-name' }, file.name),
    h('span', { className: 'dsh-review-row-path' }, file.dir),
  ),
  file.count > 1 ? h('span', { className: 'dsh-review-row-meta' }, t('review.edits', { count: file.count })) : null,
  h('span', { className: `dsh-review-badge is-${file.change}${file.status === 'error' ? ' is-error' : ''}` },
    file.status === 'error' ? h(ReviewIcon, { name: 'alert' }) : changeLabel(file.change, t)),
  )
}

function ReviewList({ review, t, onSelectFile, renderFactorySlot, loadImage }: {
  review: ReturnType<typeof buildFlowReview>
  t: ReviewTranslate
  onSelectFile: (file: ReviewFile) => void
  renderFactorySlot?: ReviewRenderFactory
  loadImage?: ReviewLoadImage
}) {
  return h('div', { className: 'dsh-review-list' },
    ...review.turns.map((turn) => h('section', { key: turn.turn, className: 'dsh-review-turn' },
      h('div', { className: 'dsh-review-turn-head' },
        h('span', { className: 'dsh-review-turn-title' }, t('review.turn', { turn: turn.turn })),
        h('span', { className: 'dsh-review-turn-count' },
          t('review.turnCounts', { files: turn.files.length, images: turn.images.length })),
      ),
      turn.images.length === 0 ? null : h('div', { className: 'dsh-review-section' },
        h('div', { className: 'dsh-review-section-title' }, t('review.images')),
        h('div', { className: 'dsh-review-gallery' },
          h(ReviewImages, { images: turn.images, t, renderFactorySlot, loadImage })),
      ),
      turn.files.length === 0 ? null : h('div', { className: 'dsh-review-section' },
        h('div', { className: 'dsh-review-section-title' }, t('review.files')),
        h('div', { className: 'dsh-review-rows' },
          ...turn.files.map((file) => h(FileRow, { key: file.id, file, t, onSelect: onSelectFile }))),
      ),
    )),
  )
}

function EmptyState({ t, unavailable }: { t: ReviewTranslate; unavailable?: boolean }) {
  return h('div', { className: 'dsh-review-empty' },
    h('span', { className: 'dsh-review-empty-icon' },
      h(ReviewIcon, { name: unavailable === true ? 'alert' : 'image', size: 28 })),
    h('div', { className: 'dsh-review-empty-title' },
      unavailable === true ? t('review.unavailable') : t('review.empty')),
    h('div', { className: 'dsh-review-empty-hint' },
      unavailable === true ? t('review.unavailableHint') : t('review.emptyHint')),
  )
}

/**
 * Review tab body. The Trajectory hook is optional at runtime so a profile
 * without it renders the unavailable state instead of throwing.
 */
export function ReviewView(props: ReviewViewProps) {
  if (typeof props.useTrajectory !== 'function') {
    return h('div', { className: 'dsh-review-root' },
      h('style', null, REVIEW_CSS),
      h(EmptyState, { t: props.t, unavailable: true }),
    )
  }
  return h(ReviewViewInner, props)
}

function ReviewViewInner(props: ReviewViewProps & { useTrajectory: NonNullable<ReviewViewProps['useTrajectory']> }) {
  const t = props.t
  const snapshot = props.useTrajectory((value) => value) as FlowSnapshot | undefined
  const review = React.useMemo(() => buildFlowReview(snapshot), [snapshot])
  const [selected, setSelected] = React.useState<{ turn: number; id: string } | null>(null)
  const selectedTurn = selected === null ? undefined : review.turns.find((turn) => turn.turn === selected.turn)
  const file = selected === null ? undefined : selectedTurn?.files.find((item) => item.id === selected.id)
  const onBack = React.useCallback(() => setSelected(null), [])

  React.useEffect(() => {
    if (selected !== null && file === undefined) setSelected(null)
  }, [file, selected])

  React.useEffect(() => {
    if (selected === null) return undefined
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])

  const selectFile = (next: ReviewFile): void => setSelected({ turn: next.turn, id: next.id })

  return h('div', { className: 'dsh-review-root', 'data-dsh-review': '' },
    h('style', null, REVIEW_CSS),
    h('div', { className: 'dsh-review-head' },
      h('div', { className: 'dsh-review-heading' },
        h('span', { className: 'dsh-review-title' }, t('review.title')),
        h('span', { className: 'dsh-review-count' },
          t('review.counts', { files: review.fileCount, images: review.imageCount })),
      ),
    ),
    h('div', { className: 'dsh-review-scroll' },
      file !== undefined
        ? h(FileDetail, { file, t, onBack })
        : review.turns.length === 0
          ? h(EmptyState, { t })
          : h(ReviewList, {
            review,
            t,
            onSelectFile: selectFile,
            renderFactorySlot: props.renderFactorySlot,
            loadImage: props.loadImage,
          }),
    ),
  )
}

const REVIEW_CSS = `
.dsh-review-root { display: flex; flex-direction: column; height: 100%; min-height: 0; box-sizing: border-box; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.dsh-review-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dsh-review-heading { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-review-title { font-size: 13px; line-height: 20px; font-weight: 600; }
.dsh-review-count { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dsh-review-scroll { flex: 1; min-height: 0; overflow: auto; padding: 12px; }
.dsh-review-list { display: flex; flex-direction: column; gap: 16px; }
.dsh-review-turn { display: flex; flex-direction: column; gap: 8px; }
.dsh-review-turn-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.dsh-review-turn-title { font-size: 12px; line-height: 18px; font-weight: 600; }
.dsh-review-turn-count { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dsh-review-section { display: flex; flex-direction: column; gap: 4px; }
.dsh-review-section-title { font-size: 11px; line-height: 16px; font-weight: 500; color: var(--dsw-alias-label-tertiary); }
.dsh-review-rows { display: flex; flex-direction: column; gap: 2px; }
.dsh-review-row { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 40px; padding: 6px 8px; border: 1px solid transparent; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); text-align: left; cursor: pointer; font: inherit; }
.dsh-review-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-review-row:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dsh-review-row-icon { display: inline-flex; flex: none; color: var(--dsw-alias-label-tertiary); }
.dsh-review-row-text { display: flex; flex-direction: column; gap: 0; min-width: 0; flex: 1; }
.dsh-review-row-name { font-size: 12px; line-height: 18px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-review-row-path { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-review-row-meta { flex: none; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dsh-review-badge { display: inline-flex; align-items: center; gap: 4px; flex: none; padding: 2px 6px; border-radius: 9999px; font-size: 11px; line-height: 16px; font-weight: 500; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
.dsh-review-badge.is-write { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
.dsh-review-badge.is-error { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.dsh-review-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
.dsh-review-images { display: flex; flex-wrap: wrap; gap: 8px; }
.dsh-review-image-list { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
.dsh-review-image-fallback { display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 4px 8px; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); }
.dsh-review-image-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 18px; }
.dsh-review-detail { display: flex; flex-direction: column; gap: 8px; }
.dsh-review-detail-head { display: flex; align-items: flex-start; gap: 8px; flex: none; }
.dsh-review-back { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: none; border: none; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dsh-review-back:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-review-back:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-review-detail-heading { display: flex; flex-direction: column; gap: 0; min-width: 0; flex: 1; }
.dsh-review-detail-title { font-size: 13px; line-height: 20px; font-weight: 600; overflow-wrap: anywhere; }
.dsh-review-detail-path { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
.dsh-review-detail-meta { flex: none; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.dsh-review-detail-body { display: flex; flex-direction: column; gap: 8px; }
.dsh-review-code { margin: 0; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-family: var(--ds-font-family-code); font-size: 12px; line-height: 18px; white-space: pre-wrap; overflow-wrap: anywhere; }
.dsh-review-code .is-added { color: var(--dsw-alias-state-success-primary); }
.dsh-review-code .is-removed { color: var(--dsw-alias-state-error-primary); }
.dsh-review-note { flex: none; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.dsh-review-empty { flex: 1; min-height: 240px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center; color: var(--dsw-alias-label-secondary); }
.dsh-review-empty-icon { display: inline-flex; color: var(--dsw-alias-label-tertiary); }
.dsh-review-empty-title { font-size: 13px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dsh-review-empty-hint { font-size: 12px; line-height: 18px; max-width: 32ch; }
@media (prefers-reduced-motion: reduce) {
  .dsh-review-row { transition: none; }
}
`

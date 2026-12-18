import { useEffect, useRef, useState, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { ICON_NAMES, Icon, isIconName, type IconName } from './icons.tsx'
import { useT } from './i18n.tsx'
import { Modal } from './dialogs.tsx'
import type { TreeNode } from './api.ts'
import { treeKeyAction } from './tree-keys.ts'

interface TreeProps {
  nodes: TreeNode[]
  activePath: string
  collapsed: ReadonlySet<string>
  dirIcons: Record<string, string>
  onToggle: (path: string) => void
  onOpen: (path: string) => void
  onRename: (path: string, isDir: boolean) => void
  onDelete: (path: string, isDir: boolean) => void
  onMove: (from: string, toDir: string, isDir: boolean) => void
  onSetIcon: (path: string, icon: IconName | null) => void
}

interface MenuState {
  path: string
  isDir: boolean
  top: number
  left: number
}

function TreeMenu({ menu, onClose, onRename, onDelete, onChangeIcon }: {
  menu: MenuState
  onClose: () => void
  onRename: () => void
  onDelete: () => void
  onChangeIcon: () => void
}): ReactNode {
  const t = useT()
  const menuRef = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const items = (): HTMLButtonElement[] => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    const close = (): void => closeRef.current()
    const onPointer = (event: MouseEvent): void => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target) === true) return
      close()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      const list = items()
      if (list.length === 0) return
      const index = list.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'ArrowDown'
        ? (index + 1) % list.length
        : (index - 1 + list.length) % list.length
      list[next].focus()
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    first.current?.focus()
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
      previous?.focus()
    }
  }, [])

  return (
    <div
      ref={menuRef}
      className="kb-menu"
      style={{ top: menu.top, left: menu.left }}
      role="menu"
      aria-label={t('tree.actions')}
    >
      <button
        ref={first}
        type="button"
        role="menuitem"
        className="kb-menu-item"
        onClick={() => { onClose(); onRename() }}
      >
        <Icon name="pencil" />
        <span>{t('tree.rename')}</span>
      </button>
      {menu.isDir
        ? (
          <button
            type="button"
            role="menuitem"
            className="kb-menu-item"
            onClick={() => { onClose(); onChangeIcon() }}
          >
            <Icon name="folder-open" />
            <span>{t('tree.changeIcon')}</span>
          </button>
        )
        : null}
      <button
        type="button"
        role="menuitem"
        className="kb-menu-item kb-menu-danger"
        onClick={() => { onClose(); onDelete() }}
      >
        <Icon name="trash" />
        <span>{t('tree.delete')}</span>
      </button>
    </div>
  )
}

function RowContent({ node, open, icon }: { node: TreeNode; open: boolean; icon: IconName | undefined }): ReactNode {
  return (
    <>
      {node.type === 'dir'
        ? <Icon name={icon ?? (open ? 'folder-open' : 'folder')} />
        : <Icon name="file-text" />}
      <span className="kb-tree-name">{node.type === 'file' ? node.name.replace(/\.(md|markdown)$/i, '') : node.name}</span>
    </>
  )
}

function TreeRow({ node, depth, parentPath, activePath, collapsed, dirIcons, onToggle, onOpen, onMenu, onMove }: {
  node: TreeNode
  depth: number
  parentPath: string | null
  activePath: string
  collapsed: ReadonlySet<string>
  dirIcons: Record<string, string>
  onToggle: (path: string) => void
  onOpen: (path: string) => void
  onMenu: (menu: MenuState) => void
  onMove: (from: string, toDir: string, isDir: boolean) => void
}): ReactNode {
  const [dragOver, setDragOver] = useState(false)
  const t = useT()
  const row = useRef<HTMLDivElement>(null)
  const isDir = node.type === 'dir'
  const open = isDir && !collapsed.has(node.path)
  const active = !isDir && node.path === activePath
  const custom = dirIcons[node.path]
  const icon = custom !== undefined && isIconName(custom) ? custom : undefined

  const openMenu = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    onMenu({
      path: node.path,
      isDir,
      top: Math.min(window.innerHeight - 132, rect.bottom + 4),
      left: Math.max(8, Math.min(window.innerWidth - 168, rect.right - 156)),
    })
  }

  return (
    <div className="kb-tree-branch">
      <div
        ref={row}
        className={['kb-tree-row', active ? 'kb-tree-row-active' : '', isDir ? 'kb-tree-row-dir' : ''].filter(Boolean).join(' ')}
        draggable
        onDragStart={event => {
          event.dataTransfer.setData('application/x-dsh-kb-path', node.path)
          event.dataTransfer.setData('application/x-dsh-kb-dir', isDir ? '1' : '0')
          event.dataTransfer.setData('text/plain', node.path)
          event.dataTransfer.effectAllowed = 'move'
        }}
        onDragOver={event => {
          if (!isDir) return
          const source = event.dataTransfer.types.includes('application/x-dsh-kb-path')
          if (!source) return
          event.preventDefault()
          event.stopPropagation()
          event.dataTransfer.dropEffect = 'move'
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={event => {
          if (!isDir) return
          const source = event.dataTransfer.getData('application/x-dsh-kb-path')
          if (source === '') return
          event.preventDefault()
          event.stopPropagation()
          setDragOver(false)
          onMove(source, node.path, event.dataTransfer.getData('application/x-dsh-kb-dir') === '1')
        }}
      >
        {dragOver ? <span className="kb-tree-drop" aria-hidden="true" /> : null}
        <button
          type="button"
          className="kb-tree-item"
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          aria-current={active ? 'page' : undefined}
          aria-expanded={isDir ? open : undefined}
          data-tree-path={node.path}
          data-tree-parent={parentPath ?? ''}
          data-tree-dir={isDir ? '1' : '0'}
          data-tree-open={open ? '1' : '0'}
          onClick={() => { if (isDir) onToggle(node.path); else onOpen(node.path) }}
          title={node.path}
        >
          {isDir ? <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} /> : <span className="kb-tree-chevron-space" />}
          <RowContent node={node} open={open} icon={icon} />
        </button>
        <button
          type="button"
          className="kb-tree-more"
          aria-label={t('tree.actionsFor', { name: node.name })}
          aria-haspopup="menu"
          onClick={openMenu}
        >
          <Icon name="dots" />
        </button>
      </div>
      {isDir && open
        ? (
          <div className="kb-tree-children">
            {(node as Extract<TreeNode, { type: 'dir' }>).children.map(child => (
              <TreeRow
                key={child.path}
                node={child}
                depth={depth + 1}
                parentPath={node.path}
                activePath={activePath}
                collapsed={collapsed}
                dirIcons={dirIcons}
                onToggle={onToggle}
                onOpen={onOpen}
                onMenu={onMenu}
                onMove={onMove}
              />
            ))}
          </div>
        )
        : null}
    </div>
  )
}

export function VaultTree({ nodes, activePath, collapsed, dirIcons, onToggle, onOpen, onRename, onDelete, onMove, onSetIcon }: TreeProps): ReactNode {
  const t = useT()
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [iconTarget, setIconTarget] = useState<{ path: string; name: string } | null>(null)
  const navRef = useRef<HTMLElement>(null)
  const lastFocusPath = useRef('')
  const lastFocusIndex = useRef(-1)

  const rememberTreeFocus = (target: Element): void => {
    const nav = navRef.current
    if (nav === null) return
    const item = target.closest('.kb-tree-row')?.querySelector<HTMLButtonElement>('.kb-tree-item') ?? null
    if (item === null) return
    const items = Array.from(nav.querySelectorAll<HTMLButtonElement>('.kb-tree-item'))
    const index = items.indexOf(item)
    if (index === -1) return
    lastFocusPath.current = item.dataset.treePath ?? ''
    lastFocusIndex.current = index
  }

  useEffect(() => {
    const nav = navRef.current
    if (nav === null || lastFocusPath.current === '') return
    const items = Array.from(nav.querySelectorAll<HTMLButtonElement>('.kb-tree-item'))
    if (items.some(button => button.dataset.treePath === lastFocusPath.current)) return
    const active = document.activeElement
    if (active instanceof HTMLElement && nav.contains(active)) return
    if (active !== null && active !== document.body) return
    const next = items[Math.min(lastFocusIndex.current, items.length - 1)]
    next?.focus()
  }, [nodes])

  const onTreeFocus = (event: ReactFocusEvent<HTMLElement>): void => {
    rememberTreeFocus(event.target)
  }

  const onTreeKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const target = event.target
    if (!(target instanceof HTMLElement)) return
    let item: HTMLButtonElement | null = null
    if (target.classList.contains('kb-tree-item') && target instanceof HTMLButtonElement) item = target
    else if (target.classList.contains('kb-tree-more')) item = target.closest('.kb-tree-row')?.querySelector<HTMLButtonElement>('.kb-tree-item') ?? null
    if (item === null) return
    const nav = navRef.current
    if (nav === null) return
    const items = Array.from(nav.querySelectorAll<HTMLButtonElement>('.kb-tree-item'))
    const index = items.indexOf(item)
    if (index === -1) return
    const action = treeKeyAction(event.key, items.map(button => ({
      path: button.dataset.treePath ?? '',
      parent: button.dataset.treeParent ?? '',
      isDir: button.dataset.treeDir === '1',
      open: button.dataset.treeOpen === '1',
    })), index)
    if (action === null) return
    event.preventDefault()
    if (action.type === 'focus') {
      items[action.index]?.focus()
      return
    }
    if (action.type === 'toggle') {
      onToggle(action.path)
      return
    }
    onDelete(action.path, action.isDir)
  }

  if (nodes.length === 0) {
    return (
      <div className="kb-tree-empty">
        <p>{t('tree.empty')}</p>
        <p className="kb-tree-empty-hint">{t('tree.emptyHint')}</p>
      </div>
    )
  }

  return (
    <>
      <nav
        ref={navRef}
        className="kb-tree"
        aria-label={t('tree.label')}
        onFocus={onTreeFocus}
        onKeyDown={onTreeKeyDown}
        onDragOver={event => {
          if (event.dataTransfer.types.includes('application/x-dsh-kb-path')) {
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
          }
        }}
        onDrop={event => {
          if (event.target !== event.currentTarget) return
          const source = event.dataTransfer.getData('application/x-dsh-kb-path')
          if (source === '') return
          event.preventDefault()
          onMove(source, '', event.dataTransfer.getData('application/x-dsh-kb-dir') === '1')
        }}
      >
        {nodes.map(node => (
          <TreeRow
            key={node.path}
            node={node}
            depth={0}
            parentPath={null}
            activePath={activePath}
            collapsed={collapsed}
            dirIcons={dirIcons}
            onToggle={onToggle}
            onOpen={onOpen}
            onMenu={setMenu}
            onMove={onMove}
          />
        ))}
        {menu === null ? null : (
          <TreeMenu
            menu={menu}
            onClose={() => setMenu(null)}
            onRename={() => onRename(menu.path, menu.isDir)}
            onDelete={() => onDelete(menu.path, menu.isDir)}
            onChangeIcon={() => setIconTarget({ path: menu.path, name: menu.path.split('/').pop() ?? menu.path })}
          />
        )}
      </nav>
      {iconTarget === null ? null : (
        <Modal
          title={t('tree.changeIcon')}
          description={t('tree.iconDescription', { name: iconTarget.name })}
          onClose={() => setIconTarget(null)}
        >
          <div className="kb-icon-picker" role="group" aria-label={t('tree.changeIcon')}>
            <button
              type="button"
              className="kb-icon-choice kb-icon-choice-wide"
              onClick={() => { onSetIcon(iconTarget.path, null); setIconTarget(null) }}
            >
              <Icon name="folder" />
              <span>{t('tree.iconNone')}</span>
            </button>
            {ICON_NAMES.map(name => (
              <button
                key={name}
                type="button"
                className="kb-icon-choice"
                aria-label={name}
                title={name}
                onClick={() => { onSetIcon(iconTarget.path, name); setIconTarget(null) }}
              >
                <Icon name={name} />
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}

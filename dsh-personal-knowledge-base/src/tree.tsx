import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { Icon } from './icons.tsx'
import { useT } from './i18n.tsx'
import type { TreeNode } from './api.ts'

interface TreeProps {
  nodes: TreeNode[]
  activePath: string
  collapsed: ReadonlySet<string>
  onToggle: (path: string) => void
  onOpen: (path: string) => void
  onRename: (path: string, isDir: boolean) => void
  onDelete: (path: string, isDir: boolean) => void
  onMove: (from: string, toDir: string, isDir: boolean) => void
}

interface MenuState {
  path: string
  isDir: boolean
  top: number
  left: number
}

function TreeMenu({ menu, onClose, onRename, onDelete }: {
  menu: MenuState
  onClose: () => void
  onRename: () => void
  onDelete: () => void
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

function RowContent({ node, open }: { node: TreeNode; open: boolean }): ReactNode {
  return (
    <>
      {node.type === 'dir'
        ? <Icon name={open ? 'folder-open' : 'folder'} />
        : <Icon name="file-text" />}
      <span className="kb-tree-name">{node.type === 'file' ? node.name.replace(/\.(md|markdown)$/i, '') : node.name}</span>
    </>
  )
}

function TreeRow({ node, depth, activePath, collapsed, onToggle, onOpen, onMenu, onMove }: {
  node: TreeNode
  depth: number
  activePath: string
  collapsed: ReadonlySet<string>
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

  const openMenu = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    onMenu({
      path: node.path,
      isDir,
      top: Math.min(window.innerHeight - 92, rect.bottom + 4),
      left: Math.max(8, Math.min(window.innerWidth - 168, rect.right - 156)),
    })
  }

  return (
    <div className="kb-tree-branch">
      <div
        ref={row}
        className={active ? 'kb-tree-row kb-tree-row-active' : 'kb-tree-row'}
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
          onClick={() => { if (isDir) onToggle(node.path); else onOpen(node.path) }}
          title={node.path}
        >
          {isDir ? <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} /> : <span className="kb-tree-chevron-space" />}
          <RowContent node={node} open={open} />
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
                activePath={activePath}
                collapsed={collapsed}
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

export function VaultTree({ nodes, activePath, collapsed, onToggle, onOpen, onRename, onDelete, onMove }: TreeProps): ReactNode {
  const t = useT()
  const [menu, setMenu] = useState<MenuState | null>(null)

  if (nodes.length === 0) {
    return (
      <div className="kb-tree-empty">
        <p>{t('tree.empty')}</p>
        <p className="kb-tree-empty-hint">{t('tree.emptyHint')}</p>
      </div>
    )
  }

  return (
    <nav
      className="kb-tree"
      aria-label={t('tree.label')}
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
          activePath={activePath}
          collapsed={collapsed}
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
        />
      )}
    </nav>
  )
}

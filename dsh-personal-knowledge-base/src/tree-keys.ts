/** Keyboard decisions for the vault tree, kept free of React and the DOM. */
export interface TreeKeyItem {
  path: string
  parent: string
  isDir: boolean
  open: boolean
}

export type TreeKeyAction =
  | { type: 'focus'; index: number }
  | { type: 'toggle'; path: string }
  | { type: 'delete'; path: string; isDir: boolean }
  | null

export function treeKeyAction(key: string, items: readonly TreeKeyItem[], index: number): TreeKeyAction {
  if (index < 0 || index >= items.length) return null
  const current = items[index]
  if (current === undefined) return null
  if (key === 'ArrowDown') return index + 1 < items.length ? { type: 'focus', index: index + 1 } : null
  if (key === 'ArrowUp') return index > 0 ? { type: 'focus', index: index - 1 } : null
  if (key === 'Home') return { type: 'focus', index: 0 }
  if (key === 'End') return { type: 'focus', index: items.length - 1 }
  if (key === 'ArrowRight') {
    if (!current.isDir) return null
    if (!current.open) return { type: 'toggle', path: current.path }
    const next = items[index + 1]
    return next !== undefined && next.parent === current.path ? { type: 'focus', index: index + 1 } : null
  }
  if (key === 'ArrowLeft') {
    if (current.isDir && current.open) return { type: 'toggle', path: current.path }
    if (current.parent !== '') {
      const parentIndex = items.findIndex(item => item.path === current.parent)
      if (parentIndex !== -1) return { type: 'focus', index: parentIndex }
    }
    return null
  }
  if (key === 'Delete' || key === 'Backspace') {
    return { type: 'delete', path: current.path, isDir: current.isDir }
  }
  return null
}

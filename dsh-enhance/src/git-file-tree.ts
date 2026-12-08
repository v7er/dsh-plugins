/**
 * Folder grouping for the split Git pane's tree view. Pure and browser-safe:
 * no Node built-ins, unlike `git-tree.ts` which serves the Host route too.
 */

/** One folder or file row in the changed-file tree. */
export interface GitTreeNode {
  name: string
  path: string
  kind: 'dir' | 'file'
  children: GitTreeNode[]
}

/**
 * Group repo-relative paths into folders for the tree view.
 *
 * Folders sort before files at every level, then by name. A path that appears
 * twice (staged and unstaged) is kept once.
 * @param paths - repo-relative file paths, forward-slash separated.
 * @returns the top-level nodes; folders carry their nested children.
 */
export function buildFileTree(paths: string[]): GitTreeNode[] {
  const root: GitTreeNode = { name: '', path: '', kind: 'dir', children: [] }
  for (const path of paths) {
    const parts = path.split('/').filter((part) => part !== '')
    if (parts.length === 0) continue
    let node = root
    for (let index = 0; index < parts.length; index += 1) {
      const name = parts[index] ?? ''
      const kind = index === parts.length - 1 ? 'file' : 'dir'
      const childPath = parts.slice(0, index + 1).join('/')
      let child = node.children.find((entry) => entry.name === name && entry.kind === kind)
      if (child === undefined) {
        child = { name, path: childPath, kind, children: [] }
        node.children.push(child)
      }
      node = child
    }
  }
  sortTree(root.children)
  return root.children
}

/** Folders first, then names, recursively. */
function sortTree(nodes: GitTreeNode[]): void {
  nodes.sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === 'dir' ? -1 : 1
    return left.name.localeCompare(right.name)
  })
  for (const node of nodes) if (node.kind === 'dir') sortTree(node.children)
}

/**
 * The inclusive key range between two visible rows, for Shift-click.
 * @param keys - visible row keys in display order.
 * @param anchor - the last clicked key.
 * @param target - the Shift-clicked key.
 * @returns the range, or null when either key is no longer visible.
 */
export function rangeKeys(keys: string[], anchor: string, target: string): string[] | null {
  const from = keys.indexOf(anchor)
  const to = keys.indexOf(target)
  if (from === -1 || to === -1) return null
  return keys.slice(Math.min(from, to), Math.max(from, to) + 1)
}

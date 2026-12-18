import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertRelative } from '../index.ts'

test('accepts a normal vault-relative note path', () => {
  assert.equal(assertRelative('Projects/Idea.md'), 'Projects/Idea.md')
  assert.equal(assertRelative('/Daily/2026-12-09.md'), 'Daily/2026-12-09.md')
})

test('rejects traversal, hidden paths, and empty paths', () => {
  assert.throws(() => assertRelative('../outside.md'), /escapes/)
  assert.throws(() => assertRelative('notes/../../outside.md'), /escapes/)
  assert.throws(() => assertRelative('.git/config'), /Hidden/)
  assert.throws(() => assertRelative(''), /required/)
})

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listTags, getBacklinks, listBrokenLinks, listOrphans, listTree, moveToTrash, listTrash, restoreTrash, uploadImage, renameEntry, normalizeDirIcons } from '../index.ts'

test('keeps only well-formed directory icon entries', () => {
  assert.deepEqual(
    normalizeDirIcons({ '/vault/Projects': 'folder-open', '/vault/Bad': 7, relative: 'folder', '/vault/Long': 'x'.repeat(41) }),
    { '/vault/Projects': 'folder-open' },
  )
  assert.deepEqual(normalizeDirIcons(null), {})
})

function tempVault(): { root: string; settings: { vault: string; dailyDir: string; dailyTemplate: string; recentVaults: string[]; dirIcons: Record<string, string> } } {
  const root = mkdtempSync(join(tmpdir(), 'dsh-kb-'))
  mkdirSync(join(root, 'Projects'), { recursive: true })
  writeFileSync(join(root, 'Home.md'), '---\ntags: [project, ideas]\n---\n\n# Home\n\n#daily See [[Projects/Alpha]] and [Alpha](Projects/Alpha.md).\n')
  writeFileSync(join(root, 'Single.md'), '---\ntags: journal\n---\n\n# Single\n')
  writeFileSync(join(root, 'Projects', 'Alpha.md'), '# Alpha\n\nBack to [[Home]].\n\n[[Missing]]\n')
  return { root, settings: { vault: root, dailyDir: 'Daily', dailyTemplate: '# {date}\n', recentVaults: [], dirIcons: {} } }
}

test('extracts frontmatter and inline tags from the vault', () => {
  const { root, settings } = tempVault()
  try {
    const tags = listTags(settings)
    assert.deepEqual(tags.map(tag => tag.tag).sort(), ['daily', 'ideas', 'journal', 'project'])
    assert.equal(tags.find(tag => tag.tag === 'project')?.count, 1)
    assert.equal(tags.find(tag => tag.tag === 'journal')?.count, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('resolves wikilink and markdown backlinks', () => {
  const { root, settings } = tempVault()
  try {
    assert.deepEqual(getBacklinks(settings, 'Projects/Alpha.md').map(link => link.path), ['Home.md'])
    assert.deepEqual(getBacklinks(settings, 'Home.md').map(link => link.path), ['Projects/Alpha.md'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('moves to trash, lists metadata, and restores the original path', () => {
  const { root, settings } = tempVault()
  try {
    moveToTrash(settings, 'Projects/Alpha.md')
    const entries = listTrash(settings)
    assert.equal(entries.length, 1)
    assert.equal(entries[0].original, 'Projects/Alpha.md')
    assert.equal(existsSync(join(root, 'Projects', 'Alpha.md')), false)
    const restored = restoreTrash(settings, entries[0].trash)
    assert.equal(restored.path, 'Projects/Alpha.md')
    assert.equal(existsSync(join(root, 'Projects', 'Alpha.md')), true)
    assert.equal(listTrash(settings).length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('uploads an image beside the note and refuses a non-image extension', () => {
  const { root, settings } = tempVault()
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  try {
    const uploaded = uploadImage(settings, 'Projects/Alpha.md', 'Dot.png', png)
    assert.equal(uploaded.path, 'Projects/assets/Dot.png')
    assert.ok(readFileSync(join(root, uploaded.path)).length > 0)
    assert.throws(() => uploadImage(settings, 'Projects/Alpha.md', 'bad.svg', png), /Only png/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('rename updates wikilinks and markdown links outside code fences', () => {
  const { root, settings } = tempVault()
  try {
    const result = renameEntry(settings, 'Projects/Alpha.md', 'Projects/Beta.md', true)
    assert.equal(result.path, 'Projects/Beta.md')
    assert.equal(result.updated, 1)
    const home = readFileSync(join(root, 'Home.md'), 'utf8')
    assert.match(home, /\[\[Projects\/Beta\]\]/)
    assert.match(home, /\[Alpha\]\(Projects\/Beta\.md\)/)
    assert.match(readFileSync(join(root, 'Projects', 'Beta.md'), 'utf8'), /\[\[Home\]\]/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('reports wikilinks with no matching note', () => {
  const { root, settings } = tempVault()
  try {
    const broken = listBrokenLinks(settings)
    assert.equal(broken.length, 1)
    assert.equal(broken[0].from, 'Projects/Alpha.md')
    assert.equal(broken[0].target, 'Missing')
    assert.equal(broken[0].kind, 'wiki')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('reports notes with no inbound links', () => {
  const { root, settings } = tempVault()
  try {
    const orphans = listOrphans(settings)
    assert.deepEqual(orphans.map(note => note.path), ['Single.md'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('keeps empty folders in the vault tree', () => {
  const { root, settings } = tempVault()
  try {
    mkdirSync(join(root, 'Empty'), { recursive: true })
    mkdirSync(join(root, 'Empty', 'Nested'), { recursive: true })
    const tree = listTree(settings)
    const empty = tree.find(node => node.type === 'dir' && node.path === 'Empty')
    assert.ok(empty !== undefined)
    assert.equal(empty.type === 'dir' ? empty.children[0]?.path : '', 'Empty/Nested')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

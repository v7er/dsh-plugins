import assert from 'node:assert/strict'
import { test } from 'node:test'
import { plainify, richWiki, plainWiki, richify, splitFrontmatter } from './rich.ts'

test('splits frontmatter without touching the body', () => {
  const result = splitFrontmatter('---\ntags: [a]\n---\n\n# Title\n')
  assert.equal(result.header, '---\ntags: [a]\n---\n')
  assert.equal(result.body, '\n# Title\n')
})

test('round trips wikilinks through the rich editor protocol', () => {
  const source = 'See [[Projects/Alpha|Alpha]] and [[Home#Today]].'
  const rich = richWiki(source)
  assert.match(rich, /dsh-wiki:\/\/Projects%2FAlpha/)
  assert.equal(plainWiki(rich), source)
})

test('round trips vault images through asset URLs', () => {
  const source = '![dot](assets/dot.png)'
  const rich = richify(source, value => `/dsh-kb/asset?path=${encodeURIComponent(value)}`)
  assert.match(rich, /\/dsh-kb\/asset\?path=assets%2Fdot\.png/)
  const plain = plainify(rich.replace('/dsh-kb/asset?path=assets%2Fdot.png', '/dsh-kb/asset?path=Projects%2Fassets%2Fdot.png'), 'Projects/Note.md')
  assert.equal(plain, '![dot](assets/dot.png)')
})

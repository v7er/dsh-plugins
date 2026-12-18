import assert from 'node:assert/strict'
import { test } from 'node:test'
import { highlightMarkdown } from './highlight.ts'

test('highlights headings, links, code, and lists without changing visible text', () => {
  const html = highlightMarkdown('# Hello **world**\n\n- [x] done\n\n`code` [link](https://x.test)')
  assert.match(html, /md-heading-marker/)
  assert.match(html, /md-strong/)
  assert.match(html, /md-task/)
  assert.match(html, /md-code/)
  assert.match(html, /md-link/)
  assert.match(html, /Hello/)
})

test('escapes HTML and leaves fenced code literal', () => {
  const html = highlightMarkdown('<script>x</script>\n```js\nconst a = 1 < 2\n```')
  assert.doesNotMatch(html, /<script>/)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /md-fence-line/)
})

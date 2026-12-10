import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderMarkdown } from './markdown.ts'

test('renders headings, emphasis, and code without leaking raw HTML', () => {
  const result = renderMarkdown('# Hello *world*\n\nA **bold** line with `code` and <script>alert(1)</script>.')
  assert.match(result.html, /<h1 id="hello-world">Hello <em>world<\/em><\/h1>/)
  assert.match(result.html, /<strong>bold<\/strong>/)
  assert.match(result.html, /<code>code<\/code>/)
  assert.match(result.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(result.html, /<script>/)
})

test('rejects javascript links and keeps safe links', () => {
  const result = renderMarkdown('[bad](javascript:alert(1)) [good](https://example.com)')
  assert.doesNotMatch(result.html, /javascript:/)
  assert.match(result.html, /href="https:\/\/example.com"/)
  assert.match(result.html, /target="_blank"/)
})

test('extracts Mermaid fences instead of rendering them as code', () => {
  const result = renderMarkdown('Before\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\nAfter')
  assert.equal(result.diagrams.length, 1)
  assert.match(result.diagrams[0], /flowchart LR/)
  assert.match(result.html, /data-diagram="0"/)
  assert.doesNotMatch(result.html, /language-mermaid/)
})

test('renders task lists, tables, and nested lists', () => {
  const result = renderMarkdown('- [x] done\n- [ ] todo\n\n| Name | Value |\n| --- | --- |\n| A | 1 |\n\n- one\n  - two')
  assert.match(result.html, /type="checkbox" disabled checked/)
  assert.match(result.html, /<table>/)
  assert.match(renderMarkdown('Name | Value\n--- | ---\nA | 1').html, /<table>/)
  assert.match(result.html, /<ul><li>one<ul><li>two<\/li><\/ul><\/li><\/ul>/)
})

test('escapes wikilinks and keeps their target', () => {
  const result = renderMarkdown('See [[Daily/2026-12-09|today]] and [[Ideas]]')
  assert.match(result.html, /data-wikilink="Daily\/2026-12-09"/)
  assert.match(result.html, />today<\/a>/)
  assert.match(result.html, /data-wikilink="Ideas"/)
})

test('resolves images through the supplied asset resolver', () => {
  const result = renderMarkdown('![alt](pic.png) ![other](<my pic.png>)', { resolveAsset: source => `/asset?path=${source}` })
  assert.match(result.html, /src="\/asset\?path=pic.png"/)
  assert.match(result.html, /src="\/asset\?path=my pic.png"/)
  assert.match(result.html, /alt="alt"/)
})

test('keeps note links with spaces in their destination', () => {
  const result = renderMarkdown('[other](<My Note.md>)')
  assert.match(result.html, /data-note-link="My Note.md"/)
})

test('renders callouts and strips frontmatter', () => {
  const result = renderMarkdown('---\ntitle: Test\n---\n\n> [!tip] Keep it small\n> Use one accent.')
  assert.doesNotMatch(result.html, /title: Test/)
  assert.match(result.html, /kb-callout-tip/)
  assert.match(result.html, /Keep it small/)
})

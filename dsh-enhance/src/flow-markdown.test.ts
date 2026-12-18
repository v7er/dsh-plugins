import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFlowMarkdown } from './flow-markdown.ts'

test('prose keeps its line breaks and splits on blank lines', () => {
  assert.deepEqual(parseFlowMarkdown('one\ntwo\n\nthree'), [
    { kind: 'para', text: 'one\ntwo' },
    { kind: 'para', text: 'three' },
  ])
})

test('fenced code stays verbatim, including blank lines and markdown glyphs', () => {
  assert.deepEqual(parseFlowMarkdown('before\n\n```ts\n# not a heading\n- not a list\n\nconst a = 1\n```\nafter'), [
    { kind: 'para', text: 'before' },
    { kind: 'code', text: '# not a heading\n- not a list\n\nconst a = 1' },
    { kind: 'para', text: 'after' },
  ])
})

test('headings, quotes, and rules become their own blocks', () => {
  assert.deepEqual(parseFlowMarkdown('## Plan\n\n> careful\n\n---\n'), [
    { kind: 'heading', level: 2, text: 'Plan' },
    { kind: 'quote', text: 'careful' },
    { kind: 'rule' },
  ])
})

test('bullet and numbered lists stay separate', () => {
  assert.deepEqual(parseFlowMarkdown('- one\n- two\n\n1. first\n2. second'), [
    { kind: 'list', ordered: false, items: ['one', 'two'] },
    { kind: 'list', ordered: true, items: ['first', 'second'] },
  ])
})

test('an unclosed fence still renders the rest as code', () => {
  assert.deepEqual(parseFlowMarkdown('```\nline'), [{ kind: 'code', text: 'line' }])
})

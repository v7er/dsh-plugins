import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const bundle = fileURLToPath(new URL('../dist/client.js', import.meta.url))

test('client bundle uses the DSH loader and exports apply and inject', { skip: !existsSync(bundle) && 'run npm run build first' }, () => {
  const source = readFileSync(bundle, 'utf8')
  assert.match(source, /window\.__ModuleLoader__\.load\(/)
  assert.match(source, /id: "@local\/dsh-personal-knowledge-base"/)
  assert.match(source, /exports\.apply=/)
  assert.match(source, /exports\.inject=/)
  assert.ok(source.length > 100_000)
})

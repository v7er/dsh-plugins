/**
 * Assert-based self-check for the Host routes. It never launches Obsidian:
 * the open route is only exercised with a vault name that does not exist.
 */
import { strict as assert } from 'node:assert'
import { apply } from './index.ts'

const routes = new Map()
const scope = {
  effect: (fn) => {
    const dispose = fn()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  webServer: {
    register: (route) => {
      routes.set(route.path, route.handler)
      return () => {}
    },
  },
  inject: (_deps, fn) => fn({ effect: scope.effect, commands: { register: () => () => {} } }),
}

apply(scope)

const call = async (path, method = 'GET', payload = {}) => {
  const handler = routes.get(path)
  assert.equal(typeof handler, 'function', `route ${path} registered`)
  let status = 0
  let body = ''
  const res = {
    writeHead: (code) => { status = code },
    end: (chunk) => { body = chunk ?? '' },
  }
  const req = {
    method,
    on: (event, listener) => {
      if (event === 'data') listener(Buffer.from(JSON.stringify(payload)))
      if (event === 'end') listener()
      return req
    },
    destroy: () => {},
  }
  await handler(req, res)
  return { status, body: JSON.parse(body) }
}

const status = await call('/dsh-obsidiant/status')
assert.equal(status.status, 200)
assert.equal(typeof status.body.app, 'boolean')
assert.ok(Array.isArray(status.body.vaults))
assert.equal(typeof status.body.url, 'string')

const rejected = await call('/dsh-obsidiant/open', 'POST', { vault: '__dsh_obsidiant_selftest_missing__' })
assert.equal(rejected.status, 400)
assert.match(rejected.body.error, /Unknown vault/)

console.log('selftest ok', JSON.stringify({ app: status.body.app, vaults: status.body.vaults.length }))

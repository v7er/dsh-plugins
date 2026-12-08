/**
 * Assert-based self-check for the Host routes. It reads status only; it never
 * starts or stops the container.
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
assert.equal(typeof status.body.docker, 'boolean')
assert.equal(typeof status.body.image, 'boolean')
assert.equal(typeof status.body.running, 'boolean')
assert.equal(status.body.mode, 'vnc')
assert.equal(typeof status.body.url, 'string')
assert.ok(status.body.vault === null || typeof status.body.vault.name === 'string')

const wrongMethod = await call('/dsh-obsidiant/start', 'GET')
assert.equal(wrongMethod.status, 405)

console.log('selftest ok', JSON.stringify({
  docker: status.body.docker,
  image: status.body.image,
  vault: status.body.vault?.name ?? null,
}))

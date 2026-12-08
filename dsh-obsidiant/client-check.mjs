/**
 * Wiring check for the browser half: load the module through a fake loader,
 * run `apply` against a fake client context, and assert the registrations the
 * sidebar and the right sidebar need. It does not render React.
 */
import { strict as assert } from 'node:assert'

let module = null
globalThis.window = { __ModuleLoader__: { load: (entry) => { module = entry } } }

await import('./client.js')
assert.equal(module.id, '@local/dsh-obsidiant')

const slots = []
const dictionaries = []
const tabTypes = []
const styles = []

const slotsApi = {
  inject: (name, fn) => {
    const dispose = fn()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  register: (options, component) => {
    slots.push({ options, component })
    return () => {}
  },
}

const ctx = {
  effect: (fn) => {
    const dispose = fn()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  locale: {
    register: (ns, value) => { dictionaries.push({ ns, value }); return () => {} },
    bind: () => (key) => key,
  },
  slots: slotsApi,
  inject: (_deps, fn) => fn({
    effect: ctx.effect,
    sidebarRightTabs: {
      register: (definition) => { tabTypes.push(definition); return () => {} },
    },
  }),
}

globalThis.document = {
  createElement: () => ({
    dataset: {},
    textContent: '',
    remove: () => {},
  }),
  head: { appendChild: (node) => { styles.push(node) } },
}

const React = {
  createElement: (...args) => args,
  useState: (value) => [value, () => {}],
  useRef: (value) => ({ current: value }),
  useCallback: (fn) => fn,
  useEffect: () => {},
}

const exported = module.factory((name) => {
  assert.equal(name, 'react')
  return React
})

assert.deepEqual(exported.inject, ['slots', 'locale'])
exported.apply(ctx)

const byName = (name) => slots.filter((entry) => entry.options.name === name)
assert.equal(byName('main').length, 1)
assert.equal(byName('main')[0].options.key, 'obsidiant')
assert.equal(byName('sidebar.panellist').length, 1)
assert.equal(byName('sidebar.panellist')[0].options.id, 'obsidiant')
assert.equal(byName('sidebar.panellist')[0].options.order, 25)
assert.equal(byName('sidebar.right.pane.tab').length, 1)
assert.equal(byName('sidebar.right.pane.tab')[0].options.key, '@local/dsh-obsidiant')
assert.equal(tabTypes.length, 1)
assert.equal(tabTypes[0].kind, 'obsidiant')
assert.equal(tabTypes[0].id, '@local/dsh-obsidiant')
assert.equal(dictionaries.length, 1)
assert.equal(styles.length, 1)

console.log('client-check ok', JSON.stringify({
  main: byName('main')[0].options.key,
  entryOrder: byName('sidebar.panellist')[0].options.order,
  tabKind: tabTypes[0].kind,
}))

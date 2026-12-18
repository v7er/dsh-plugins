import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const bundle = fileURLToPath(new URL('../dist/client.js', import.meta.url))

function fakeNode(tag = 'div'): Record<string, unknown> {
  return {
    tagName: tag.toUpperCase(),
    style: {},
    dataset: {},
    children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false } },
    appendChild(child: unknown) { return child },
    removeChild() {},
    remove() {},
    setAttribute() {},
    getAttribute() { return null },
    removeAttribute() {},
    hasAttribute() { return false },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true },
    querySelector() { return null },
    querySelectorAll() { return [] },
    closest() { return null },
    getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 } },
    focus() {},
    blur() {},
    click() {},
    scrollIntoView() {},
    setSelectionRange() {},
    cloneNode() { return fakeNode(tag) },
    contains() { return false },
    textContent: '',
    innerHTML: '',
    value: '',
    checked: false,
    disabled: false,
    selectionStart: 0,
    selectionEnd: 0,
  }
}

test('client bundle loads, applies, and registers the main, sidebar, and right tab', { skip: !existsSync(bundle) && 'run npm run build first' }, () => {
  const document: Record<string, unknown> = {
    createElement: (tag: string) => fakeNode(tag),
    createElementNS: (_namespace: string, tag: string) => fakeNode(tag),
    createTextNode: (text: string) => ({ textContent: text }),
    head: fakeNode('head'),
    body: fakeNode('body'),
    documentElement: fakeNode('html'),
    currentScript: null,
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener() {},
    removeEventListener() {},
    createRange: () => ({ selectNodeContents() {}, setStart() {}, setEnd() {}, cloneContents: () => ({}) }),
    getSelection: () => ({ rangeCount: 0, getRangeAt: () => ({}) }),
    execCommand: () => false,
  }
  const storage = new Map<string, string>()
  const moduleLoader: { payload?: unknown; load(payload: unknown): void } = { load(payload) { moduleLoader.payload = payload } }
  const windowStub: Record<string, unknown> = {
    document,
    navigator: { userAgent: 'node', platform: 'MacIntel', clipboard: { writeText: async () => {} } },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, String(value)),
      removeItem: (key: string) => storage.delete(key),
      key: (index: number) => [...storage.keys()][index] ?? null,
      get length() { return storage.size },
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
    cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    setTimeout,
    clearTimeout,
    getComputedStyle: () => ({ getPropertyValue: () => '', fontFamily: 'sans-serif' }),
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    location: { href: 'http://localhost/' },
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    __ModuleLoader__: moduleLoader,
  }
  windowStub.window = windowStub
  windowStub.self = windowStub
  windowStub.globalThis = windowStub

  const React = {
    createContext: (value: unknown) => ({ _currentValue: value, Provider: ({ children }: { children: unknown }) => children }),
    useContext: (context: { _currentValue: unknown }) => context._currentValue,
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
    useRef: (value: unknown) => ({ current: value }),
    useState: (value: unknown) => [typeof value === 'function' ? (value as () => unknown)() : value, () => {}],
    useEffect() {},
    useLayoutEffect() {},
    useId: () => 'id',
    Component: class { props: Record<string, unknown>; state: Record<string, unknown>; constructor(props: Record<string, unknown>) { this.props = props; this.state = {} } setState() {} },
    createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({ type, props, children }),
    Fragment: 'Fragment',
    forwardRef: (fn: unknown) => fn,
  }
  const jsx = (type: unknown, props: unknown) => ({ type, props })
  const requireStub = (name: string): unknown => {
    if (name === 'react') return React
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' }
    if (name === 'util') return { types: { isTypedArray: () => false } }
    throw new Error(`unexpected external ${name}`)
  }

  const sandbox: Record<string, unknown> = {
    window: windowStub,
    document,
    navigator: windowStub.navigator,
    localStorage: windowStub.localStorage,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch: windowStub.fetch,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    structuredClone,
    MutationObserver: windowStub.MutationObserver,
    ResizeObserver: windowStub.ResizeObserver,
    requestAnimationFrame: windowStub.requestAnimationFrame,
    cancelAnimationFrame: windowStub.cancelAnimationFrame,
    getComputedStyle: windowStub.getComputedStyle,
    matchMedia: windowStub.matchMedia,
    self: windowStub,
    globalThis: windowStub,
    location: windowStub.location,
    process: { env: { NODE_ENV: 'production' } },
  }
  vm.createContext(sandbox)
  vm.runInContext(readFileSync(bundle, 'utf8'), sandbox, { filename: 'client.js' })

  const loader = moduleLoader as {
    payload?: { id: string; factory: (request: (name: string) => unknown) => Record<string, unknown> }
  }
  assert.equal(loader.payload?.id, '@local/dsh-personal-knowledge-base')
  const exports = loader.payload?.factory(requireStub)
  assert.equal(typeof exports?.apply, 'function')
  assert.deepEqual(Array.from(exports?.inject as string[]), ['slots', 'locale', 'uiWorkspace', 'layout'])

  const slots = new Map<string, { definition: Record<string, unknown>; component: unknown }>()
  const rightDefinitions: Array<Record<string, unknown>> = []
  const ctx = {
    effect(fn: () => () => void) { return fn() },
    locale: { register: () => () => {}, bind: () => (key: string) => key },
    slots: {
      inject: (_owner: string, callback: () => () => void) => callback(),
      register(definition: Record<string, unknown>, component: unknown) {
        slots.set(`${String(definition.name)}:${String(definition.key ?? definition.id ?? '')}`, { definition, component })
        return () => {}
      },
    },
    uiWorkspace: { pickDirectory: async () => undefined },
    layout: { selectPanel() {} },
    inject(services: string[], callback: (scope: Record<string, unknown>) => void) {
      if (services.includes('sidebarRightTabs')) callback({ sidebarRightTabs: { register(definition: Record<string, unknown>) { rightDefinitions.push(definition); return () => {} } } })
      if (services.includes('sidebarRight')) callback({ sidebarRight: { openTab() {} } })
    },
  }
  ;(exports?.apply as (context: unknown) => void)(ctx)
  assert.ok(slots.has('main:knowledge-base'))
  assert.ok(slots.has('sidebar.panellist:knowledge-base'))
  assert.ok(slots.has('sidebar.right.pane.tab:@local/dsh-personal-knowledge-base/knowledge'))
  const definitions = rightDefinitions as Array<{ id?: string; kind?: string; guide?: Array<{ id: string }> }>
  assert.deepEqual(Array.from(definitions, definition => definition.kind), ['knowledge-base'])
  assert.equal(definitions[0]?.id, '@local/dsh-personal-knowledge-base/knowledge')
  assert.deepEqual(Array.from(definitions[0]?.guide ?? [], entry => entry.id), ['knowledge-base'])
})

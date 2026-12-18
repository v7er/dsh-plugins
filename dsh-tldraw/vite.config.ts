import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { name: string }

/**
 * Wrap the CJS bundle in the DSH client-module registration the Web loader
 * expects. The factory receives the loader's `require`, so React stays external.
 */
function dshClientWrapper(): Plugin {
  return {
    name: 'dsh-client-wrapper',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue
        const body = file.code.trimEnd()
        file.code = [
          'window.__ModuleLoader__.load({',
          `  id: ${JSON.stringify(pkg.name)},`,
          '  factory(require) {',
          '    const module = { exports: {} }',
          '    const exports = module.exports',
          body,
          '    return module.exports',
          '  },',
          '})',
          '',
        ].join('\n')
      }
    },
  }
}

export default defineConfig({
  plugins: [dshClientWrapper()],
  define: {
    // The app serves the client from `dsh-app://`, which tldraw does not count as
    // development, so the editor gates itself after 5s. A non-HTTPS local protocol
    // is development by tldraw's documented rule; tell the bundle that.
    'process.env.NODE_ENV': JSON.stringify('development'),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    minify: 'esbuild',
    target: 'es2022',
    // tldraw's stylesheet is imported with `?inline`; keep any url() it carries
    // inside the bundle instead of emitting files the loader would not fetch.
    assetsInlineLimit: 100_000_000,
    lib: {
      entry: 'src/client.tsx',
      formats: ['cjs'],
      fileName: () => 'client.js',
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      output: { inlineDynamicImports: true },
    },
  },
})

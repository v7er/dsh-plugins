import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  addLedgerItems,
  advanceStage,
  compilePracticeForm,
  extractTargetItems,
  itemId,
  parseDeploymentLedger,
  parseFrontmatter,
  parsePracticeForm,
  renderDeploymentLedger,
  setFrontmatterFields,
  slugify,
  speechSegments,
} from './kai-core.ts'
import { getKaiToolsOpen, setKaiToolsOpen } from './kai-context.ts'
import { KaiLocalTts } from './kai-local-tts.ts'
import { KaiLocalAsr } from './kai-local-asr.ts'
import { normalizeKai, parseEnvFile, scanKaiEnv } from '../index.ts'
import { KAI_TOOL_DECLARATIONS, parseGeminiParts, parseNotebookSourceId, transcribeAudio, type KaiConfig } from './kai-providers.ts'

test('frontmatter updates keep unknown fields and clear only the named field', () => {
  const original = '---\ntitle: "Old"\nown: keep\n---\n\n# Body\n'
  const next = setFrontmatterFields(original, { title: 'New', tags: ['a', 'b'], notebook_sync: true })
  const parsed = parseFrontmatter(next)
  assert.equal(parsed.title, 'New')
  assert.deepEqual(parsed.tags, ['a', 'b'])
  assert.equal(parsed.notebook_sync, true)
  assert.equal(parsed.own, 'keep')
  assert.match(next, /# Body/)
  const cleared = setFrontmatterFields(next, { notebook_sync: null })
  assert.equal('notebook_sync' in parseFrontmatter(cleared), false)
  assert.equal(parseFrontmatter(cleared).title, 'New')
})

test('practice forms carry target items and parse back into prompts', () => {
  const body = [
    '# Demo',
    '',
    '## Target Vocabulary & Deployment Frames',
    '- **turn-taking** (`n.`) - luân phiên lượt nói',
    '- **ground responses in [X]** (`v. phrase`) - neo câu trả lời vào [X]',
    '',
    '## Notes',
    'Low-latency turn-taking makes a voice assistant feel like a real teacher.',
    '',
  ].join('\n')
  assert.deepEqual(extractTargetItems(body), ['turn-taking', 'ground responses in [X]'])
  const compiled = compilePracticeForm({
    title: 'Demo',
    sourceNotePath: 'notes/demo.md',
    body,
    language: 'en',
    helperLanguage: 'vi',
  })
  const frontmatter = parseFrontmatter(compiled.content)
  assert.deepEqual(frontmatter.target_items, ['turn-taking', 'ground responses in [X]'])
  const prompts = parsePracticeForm(compiled.content)
  assert.ok(prompts.length >= 3)
  assert.ok(prompts.some(prompt => prompt.section.includes('Shadowing')))
  assert.ok(prompts.some(prompt => prompt.text.includes('turn-taking')))
  assert.ok(prompts.some(prompt => prompt.text.includes('________')))
  assert.ok(prompts.some(prompt => prompt.section.includes('Roleplay')))
})

test('deployment ledger round-trips pipes and advances one successful stage', () => {
  const first = addLedgerItems([], [
    { item: 'turn-taking', source: '[[demo]]' },
    { item: 'use A | B', source: '[[demo]]' },
  ]).items
  assert.equal(first.length, 2)
  assert.equal(itemId('turn-taking'), first[0]?.id)
  const advanced = first.map(entry => entry.item === 'turn-taking'
    ? { ...entry, stage: advanceStage(entry.stage, 'drill', true), attempts: entry.attempts + 1, note: 'passed' }
    : entry)
  const rendered = renderDeploymentLedger(advanced, '2026-12-16T00:00:00.000Z')
  const parsed = parseDeploymentLedger(rendered)
  assert.equal(parsed.length, 2)
  assert.equal(parsed.find(entry => entry.item === 'turn-taking')?.stage, 'rehearsed')
  assert.equal(parsed.find(entry => entry.item === 'turn-taking')?.note, 'passed')
  assert.equal(parsed.find(entry => entry.item === 'use A | B')?.item, 'use A | B')
  assert.equal(parseFrontmatter(rendered).type, 'deployment-ledger')
  assert.equal(advanceStage('captured', 'review', true), 'primed')
  assert.equal(advanceStage('captured', 'review', false), 'captured')
  assert.equal(advanceStage('deployed', 'spaced', true), 'consolidated')
  assert.equal(advanceStage('consolidated', 'advance', true), 'consolidated')
})

test('speech routing sends Vietnamese sentences to VieNeu', () => {
  const segments = speechSegments('Hello there. Xin chào bạn. How are you?')
  assert.deepEqual(segments.map(segment => segment.engine), ['kokoro', 'vieneu', 'kokoro'])
  assert.equal(segments[1]?.text, 'Xin chào bạn.')
  assert.equal(slugify('Ghi chú tiếng Việt'), 'ghi-chu-tieng-viet')
  assert.equal(slugify('学习笔记'), '学习笔记')
})

test('Gemini and Notebook response parsers keep tool calls and source ids', () => {
  const gemini = parseGeminiParts({
    candidates: [{
      content: {
        parts: [
          { text: 'Checking the vault. ' },
          { functionCall: { name: 'read_note', args: { path: 'notes/demo.md' } } },
        ],
      },
    }],
  })
  assert.equal(gemini.text, 'Checking the vault. ')
  assert.deepEqual(gemini.calls, [{ name: 'read_note', args: { path: 'notes/demo.md' } }])
  assert.equal(parseNotebookSourceId({ source: { sourceId: 'src_1' } }), 'src_1')
  assert.equal(parseNotebookSourceId({ name: 'notebooks/n/sources/s' }), 'notebooks/n/sources/s')
})

test('the tools modal marks the chat occluded', () => {
  setKaiToolsOpen(true)
  assert.equal(getKaiToolsOpen(), true)
  setKaiToolsOpen(false)
  assert.equal(getKaiToolsOpen(), false)
})

test('environment file parsing handles quotes and export prefixes', () => {
  assert.deepEqual(parseEnvFile([
    '# comment',
    'GEMINI_API_KEY="secret" # personal',
    "export KOKORO_URL='http://127.0.0.1:8880/v1/audio/speech' # local",
    'NOTEBOOK_API_KEY=abc # personal',
    'VIENEU_URL=http://127.0.0.1:9000/tts#fragment',
    'not a pair',
    'KAI_SYNC_MINUTES=10',
  ].join('\n')), {
    GEMINI_API_KEY: 'secret',
    KOKORO_URL: 'http://127.0.0.1:8880/v1/audio/speech',
    NOTEBOOK_API_KEY: 'abc',
    VIENEU_URL: 'http://127.0.0.1:9000/tts#fragment',
    KAI_SYNC_MINUTES: '10',
  })
})

test('auto setup finds provider settings in the environment', () => {
  const scan = scanKaiEnv({
    GEMINI_API_KEY: 'gemini-test',
    GOOGLE_API_KEY: 'google-test',
    NOTEBOOK_API_KEY: 'notebook-test',
    COHERE_API_KEY: 'cohere-test',
    COHERE_TRANSCRIBE_URL: 'http://127.0.0.1:8777/transcribe',
    KOKORO_URL: 'http://127.0.0.1:8880/v1/audio/speech',
    KAI_SYNC_FOLDERS: 'notes, Language-Sources',
    KAI_SYNC_MINUTES: '15',
    KAI_LANGUAGE: 'vi',
  })
  assert.equal(scan.patch.geminiKey, 'gemini-test')
  assert.equal(scan.patch.notebookKey, 'notebook-test')
  assert.equal(scan.patch.sttKey, 'cohere-test')
  assert.equal(scan.patch.sttUrl, 'http://127.0.0.1:8777/transcribe')
  assert.equal(scan.patch.kokoroUrl, 'http://127.0.0.1:8880/v1/audio/speech')
  assert.deepEqual(scan.patch.syncFolders, ['notes', 'Language-Sources'])
  assert.equal(scan.patch.syncIntervalMinutes, 15)
  assert.equal(scan.patch.language, 'vi')
  assert.ok(scan.found.some(entry => entry.field === 'geminiKey' && entry.source === 'GEMINI_API_KEY'))
  assert.ok(scan.found.every(entry => entry.source !== 'GOOGLE_API_KEY'))
})

test('built-in TTS reports not installed for an empty plugin folder', () => {
  const folder = mkdtempSync(join(tmpdir(), 'dsh-kai-tts-'))
  try {
    const tts = new KaiLocalTts(folder)
    const status = tts.status()
    assert.equal(status.installed, false)
    assert.equal(status.kokoroReady, false)
    assert.equal(status.vieneuReady, false)
    tts.dispose()
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('built-in TTS reports model readiness and removes a cached model', () => {
  const folder = mkdtempSync(join(tmpdir(), 'dsh-kai-tts-models-'))
  try {
    mkdirSync(join(folder, '.tts', 'models', 'kokoro'), { recursive: true })
    mkdirSync(join(folder, '.tts-venv', process.platform === 'win32' ? 'Scripts' : 'bin'), { recursive: true })
    writeFileSync(join(folder, '.tts-venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'), '')
    writeFileSync(join(folder, '.tts', 'installed.json'), '{}')
    writeFileSync(join(folder, '.tts', 'models', 'kokoro', 'kokoro-v1.0.int8.onnx'), 'x')
    writeFileSync(join(folder, '.tts', 'models', 'kokoro', 'voices-v1.0.bin'), 'x')
    const tts = new KaiLocalTts(folder)
    assert.equal(tts.status().kokoroReady, true)
    assert.equal(tts.status().vieneuReady, false)
    tts.remove('kokoro')
    assert.equal(tts.status().kokoroReady, false)
    tts.dispose()
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('built-in Cohere reports not installed for an empty plugin folder', () => {
  const folder = mkdtempSync(join(tmpdir(), 'dsh-kai-asr-'))
  try {
    const asr = new KaiLocalAsr(folder)
    assert.equal(asr.status().installed, false)
    asr.dispose()
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('Kai credentials are write-only and empty endpoints can be cleared', () => {
  const previous = normalizeKai({ geminiKey: 'secret', sttUrl: 'http://stt', notebookUrl: 'http://nb' })
  const kept = normalizeKai({ geminiKey: '', sttUrl: '', notebookUrl: '' }, previous)
  assert.equal(kept.geminiKey, 'secret')
  assert.equal(kept.sttUrl, '')
  assert.equal(kept.notebookUrl, '')
  const replaced = normalizeKai({ geminiKey: 'next' }, previous)
  assert.equal(replaced.geminiKey, 'next')
  assert.equal(replaced.sttUrl, 'http://stt')
})

test('Kai exposes vault folder, rename, and trash tools', () => {
  const names = KAI_TOOL_DECLARATIONS.map(tool => tool.name)
  for (const name of ['create_folder', 'rename_path', 'delete_path']) {
    assert.ok(names.includes(name), `${name} is missing`)
  }
  const trash = KAI_TOOL_DECLARATIONS.find(tool => tool.name === 'delete_path')
  assert.match(trash?.description ?? '', /explicitly asks to delete/i)
})

test('Cohere transcription omits language for auto detection and keeps explicit language', async () => {
  const originalFetch = globalThis.fetch
  const forms: FormData[] = []
  const config: KaiConfig = {
    geminiKey: '', geminiModel: '', geminiBaseUrl: '',
    sttUrl: 'http://127.0.0.1:8777/transcribe', sttKey: '', sttModel: 'cohere-transcribe-03-2026',
    kokoroUrl: '', kokoroVoice: '', vieneuUrl: '', vieneuVoice: '',
    notebookUrl: '', notebookKey: '', notebookId: '',
    language: 'en', helperLanguage: 'vi',
  }
  globalThis.fetch = async (_url, init) => {
    forms.push(init?.body as FormData)
    return new Response(JSON.stringify({ text: 'xin chào' }), { status: 200 })
  }
  try {
    const audio = Buffer.from('wav').toString('base64')
    assert.equal(await transcribeAudio(config, audio, 'audio/wav', ''), 'xin chào')
    assert.equal(forms[0]?.has('language'), false)
    assert.equal(forms[0]?.get('mode'), 'verbatim')
    assert.equal(await transcribeAudio(config, audio, 'audio/wav', 'vi'), 'xin chào')
    assert.equal(forms[1]?.get('language'), 'vi')
  } finally {
    globalThis.fetch = originalFetch
  }
})

# dsh-personal-knowledge-base

A local Markdown knowledge base inside DeepSeek Harness. Pick any folder, browse its notes, edit with live preview and Mermaid diagrams, and open a daily note. The folder stays a normal folder of `.md` files.

## What it does

- Keeps the vault on disk. There is no database, import step, or cloud account.
- Shows a compact vault tree with folders, including empty folders, notes, search, and tabbed editing.
- Keyboard drives the tree: Up and Down move between visible rows, Right expands or enters a folder, Left collapses or goes to the parent, Space opens a note or toggles a folder, and Delete moves the focused entry to trash after confirmation. The tree and right-side panels show a blue outline while they contain focus.
- Sets a Tabler icon before any folder name from the folder (...) menu.
- Uses Milkdown for the rich editor and the preview panel, with a Markdown source mode.
- Source mode uses a Dracula syntax theme. Vim keybindings are on by default in the rich editor, with a V toggle and a NORMAL/INSERT badge. Undo and redo work in both.
- Adds a Knowledge tab to the right sidebar for browsing and previewing notes. Open in main switches to the editor. The topbar bookmark button opens the right tab from the main panel.
- Adds a Mr. Kai chat panel to the right side of the Knowledge workspace. It is the chatbox: voice, transcript, tool actions, and composer stay available while the file tree, editor, and preview stay in the main panel. The chat follows the active note. Kai messages appear as left-side bubbles; your messages appear as right-side bubbles. Drag its left edge or use the separator's arrow keys to resize it; the first visit to Knowledge opens the chat once.
- Restores the workspace after navigating away or reloading: open tabs, active note, expanded folders, search text, editor mode, Kai chat open state and history, and unsaved drafts.
- Command palette for notes and actions (`Cmd/Ctrl+K`).
- Outline rail, in-note find, and heading jump.
- Tag browser for frontmatter tags and inline `#tags`.
- Daily archive dialog for any date.
- Recent vaults in settings.
- Insert note link picker in the editor.
- Rename updates wikilinks and markdown links, with backups in `.dsh-kb-trash/backups`.
- Broken-link and orphan-note reports.
- Drag notes and folders onto a folder to move them.
- Autosaves with an mtime check, so a file changed by another editor is not overwritten silently.
- Renders headings, lists, task lists, tables, quotes, callouts, links, wikilinks, images, code, and Mermaid fences.
- Creates or opens `Daily/YYYY-MM-DD.md` from a configurable template.
- Moves deleted notes and folders to `.dsh-kb-trash` inside the vault instead of deleting them. The trash browser restores or purges entries.
- Shows backlinks for the open note.
- Paste or drop an image to store it beside the note and insert the Markdown link.
- Exposes `/kb` with `status`, `today`, `search <text>`, and `open <path>`.
- Writes client failures to `client-errors.log` beside the plugin.
- Keeps overwrite backups under `.dsh-kb-trash/backups`.
- Adds Mr. Kai: voice chat over a Markdown vault, Gemini tool calls, built-in Cohere Transcribe 2 input, built-in Kokoro and VieNeu output, Practice Forms, and a 5-stage deployment ledger.
- Voice edits record recoverable copies in `.dsh-history/`.
- Keeps the Gemini key on the Host. The client only sees the configured flag.

## Layout

```
index.ts              Host: vault reads and writes, HTTP API, /kb command
src/client.tsx        Client: vault shell, tabs, search, dialogs
src/editor.tsx        Milkdown rich editor, Markdown source mode, toolbar, preview, Mermaid
src/markdown.ts       Safe Markdown renderer
src/features.ts       Feature registry and the diary feature
src/tree.tsx          Vault tree and row menu
src/tree-keys.ts      Tree keyboard navigation decisions
src/knowledge-persistence.ts  Saved workspace layout and draft helpers
src/styles.ts         Host-token CSS
src/kai.tsx           Mr. Kai chatbox and tools panel: voice coach, practice runner, deployment, setup
src/kai-core.ts       Frontmatter, Practice Forms, deployment ledger, and speech routing
src/kai-providers.ts  Gemini and external speech HTTP adapters
src/wav.ts            PCM WAV encoder for built-in speech input
src/kai-speech.ts     Sentence splitting and Vietnamese routing shared by Host and client
src/kai-context.ts    Tools-modal occlusion flag for the chat
src/kai-local-tts.ts  Built-in Kokoro/VieNeu venv installer and managed Python worker
src/kai-local-asr.ts  Built-in Cohere Transcribe 2 venv installer and managed Python worker
docs/MR-KAI.md        Provider contracts, vault layout, and operational limits
```

## Extending it

A feature is a small object. It gets the vault settings, the local date, and one operation:

```ts
export const reviewFeature: VaultFeature = {
  id: 'review',
  labelKey: 'feature.review',
  hintKey: 'feature.reviewHint',
  icon: 'calendar',
  async run({ settings, today, openOrCreate }) {
    await openOrCreate(`${settings.dailyDir}/review-${today}.md`, '# Review\n\n')
  },
}
```

Add it to `FEATURES` in `src/features.ts`, add the two locale keys in `src/client.tsx`, and it appears in the sidebar and welcome screen. New vault operations belong in `index.ts` as one `act` branch plus one client function in `src/api.ts`. Keep file access behind the Host so path checks and atomic writes stay in one place.

## Design direction

Reading this as a single-user local knowledge workspace, hosted inside DSH. The dials are ENERGY 1, RHYTHM 1, MOTION 1: a quiet file tree, one active document, hover and save feedback only.

- The palette is the host's semantic tokens plus one green accent. The accent marks the selected row, active tab, primary action, and caret, and nowhere else.
- The motif is the vault path: it repeats in the tab title, editor status bar, and settings, so the same document is always identifiable at a glance.
- Surfaces stay flat. Only menus and dialogs lift, because they overlap content.
- The editor is the focal point. The tree is compact at 28px rows and grows to 44px touch targets on narrow screens.

## Limits

- Raw HTML in Markdown is escaped. This is deliberate.
- Wikilinks open an existing note by exact path, path suffix, or title. They do not create missing notes.
- There is no graph view, comments, or multi-device sync. Mr. Kai works on the local vault and cannot browse the web.
- A save conflict shows Reload or Overwrite. Overwrite first copies the other version into `.dsh-kb-trash`. There is no line-level merge.
- Images support png, jpeg, gif, webp, and avif. SVG is not served.
- Mermaid is bundled, so diagrams render offline.
- A client smoke test loads the built bundle and checks the main, sidebar, and right-tab registrations.
- The vault is the export. Copy the folder to back it up or move it. Opening another folder is the import path.
- Graph view is intentionally post-1.0. Backlinks, tags, outlines, broken links, and orphans cover the knowledge structure.
- Mr. Kai needs only the Gemini key. Voice input runs built-in Cohere Transcribe 2 inside DSH; DSH's built-in Voice Input is the fallback. Speech uses built-in Kokoro and VieNeu. The host keeps the key; the browser never reads it.

## Mr. Kai

Open the Mr. Kai chat panel from the topbar microphone, the sidebar quick action, or the command palette. The chatbox opens beside the file tree, editor, and preview and follows the active note. The first time the Knowledge workspace is shown, the chatbox opens automatically; after that it remembers the open or closed state per vault. Drag the separator on its left edge, or focus it and press Left or Right, to resize; the width is remembered. Close it with the X in its header. The chat header shows the active note and has an **Open tools** button. The trash button clears this vault's saved chat after confirmation; notes and files are untouched. The command palette also lists **Mr. Kai tools** directly.

The chat uses built-in Cohere Transcribe 2 for speech input, DSH's built-in Voice Input as fallback, Gemini for vault tools, and built-in Kokoro or VieNeu for speech output. It replies in the language you used in conversation, can capture a spoken idea into `Inbox/`, and searches the vault before research answers. It can create folders, rename or move notes and folders, and move items to trash; it only deletes when you explicitly ask. The tools panel has three tabs:

- **Practice**: build and run a Practice Form from any note. Passing a prompt advances its target item in the deployment ledger.
- **Deployment**: inspect the five stages and advance an item by hand.
- **Setup**: install built-in Cohere input, set the Gemini key, model, and base URL, download or test local voices, and choose the microphone and speaker. Device choices are saved in browser local storage. Click **Refresh devices** to allow microphone access and show device names. Keys are write-only; leaving a key blank keeps the stored value. **Auto setup** scans the environment and the plugin `.env` for the Gemini brain settings.

Vault files:

```
practice-forms/<slug>-practice.md
deployment-ledger.md             Captured -> Consolidated items
.dsh-history/                    Copies made before Mr. Kai edits a file
```

The Host routes are `/dsh-kb/kai/state` and `/dsh-kb/kai/act`. Writes require the same `x-dsh-kb: 1` and same-origin checks as the rest of the plugin.

Auto setup recognizes `GEMINI_API_KEY`, `GEMINI_MODEL`, and `GEMINI_BASE_URL`. It reads them from the process environment and from `dsh-personal-knowledge-base/.env` (ignored by git). Values are saved on the Host and are not returned to the browser.

### Built-in speech

Kokoro and VieNeu run inside DSH without an external service. The plugin keeps a Python venv under `dsh-personal-knowledge-base/.tts-venv` with `kokoro-onnx==0.6.1`, `vieneu==3.8.7`, and `tokenizers==0.23.3`. A managed worker in `.tts/` runs as a child of the Host. Model weights live under `.tts/models/` (Kokoro v1.0 int8 plus VieNeu v3 Turbo ONNX) after first speech. The worker returns WAV audio and is stopped when the plugin unloads. No port, container, TTS config, or separate TTS app is needed.

Setup → **Speaking voice** shows **DSH fallback**, **Kokoro-82M**, and **VieNeu**. **Download** fetches a model, **Test** plays a sample through it, and **Remove** deletes the cached model. DSH fallback is the plugin's built-in local worker, not OS speech: it downloads a missing model on first use. The DSH host exposes no separate speech-output service, so the fallback never uses an operating-system voice.

Speech input runs Cohere Transcribe 2 directly inside DSH through a managed Python worker. Install it once from Setup. Packages live in `.asr-venv` (about 1 GB); the model downloads to `.asr/models/` on first speech (about 930 MB). There is no server, port, or separate voice app. If built-in Cohere is unavailable, DSH's built-in Voice Input (SenseVoice) is the fallback, then an explicitly configured `sttUrl`. The chatbox has a **Speech language** control: **Auto** keeps Cohere detection for full sentences, and **Tiếng Việt** or **English** can be selected for short clips. Cohere recommends an explicit language for clips under about 4 seconds, so five short words may be too little for Auto. The browser records 16 kHz mono WAV. Setup shows the active voice input and exposes no speech endpoints.

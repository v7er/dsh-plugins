# dsh-personal-knowledge-base — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `docs/DETAIL.md`, `docs/DELIVERY.md` and the source.

## Domains

- Vault selection and file tree.
- Markdown editor and preview.
- Search, navigation, tags.
- Daily notes.
- Safety: conflicts, trash, path checks.
- Mr. Kai: voice coaching, Notebook sync, ingestion, Practice Forms, deployment stages.

## Modules

- `index.ts` (TS) — Host routes and vault operations.
- `src/api.ts` (TS) — client calls into the Host API.
- `src/client.tsx`, `dialogs.tsx`, `editor.tsx`, `tree.tsx`, `icons.tsx` (TSX) — views.
- `src/markdown.ts`, `rich.ts`, `highlight.ts`, `features.ts`, `styles.ts`, `i18n.tsx` (TS) — rendering, locale and feature flags; tests beside them.
- `src/kai.tsx` (TSX) — Mr. Kai right-side chat panel and tools panel.
- `src/kai-core.ts`, `kai-providers.ts`, `kai-speech.ts`, `kai-context.ts` (TS) — frontmatter, Practice Forms, ledger, provider adapters, speech routing, and tools-modal occlusion.

## ✅ Done

- Vault picker, tree with empty folders, create, rename, move by drag, trash delete/restore.
- Milkdown editor: Write / Split / Preview, undo/redo, autosave, Cmd/Ctrl+S.
- Vim keybindings by default, `V` toolbar toggle to disable.
- Source mode with Dracula highlighting, find, formatting toolbar and link picker.
- Markdown: headings, lists, task lists, tables, quotes, callouts, code, links, wikilinks, images, Mermaid (raw HTML escaped).
- Image paste/drop into `assets`, lazy-served images.
- Command palette (`Cmd/Ctrl+K`), sidebar full-text search, backlinks.
- Tags from frontmatter and inline `#tags`; link updates on rename; broken-link check.
- Daily notes with configurable folder and template.
- Safety: mtime conflict prompt, `.dsh-kb-trash` backups, symlink-checked paths, same-origin write guard.
- Right sidebar Knowledge tab and card; Host routes and 50 passing tests.
- Vault tree keyboard navigation with Space open/toggle, Delete to trash, and a blue focus outline on the tree and right-side panels.
- Internal right-side Mr. Kai chat panel (the chatbox) beside the file tree, editor, and preview; entry points open it, the active note is shown, and tools open in a modal.
- Auto setup resolves Gemini keys from environment variables and `.env`, then reports what is still missing.
- Built-in Kokoro and VieNeu install into a plugin-owned Python venv and run through a managed Host worker; no external TTS server is required.
- Setup → Speaking voice lists DSH fallback, Kokoro-82M, and VieNeu with Download, Test, and Remove. The fallback is the local DSH worker, never an OS voice.
- Mr. Kai voice coach, Gemini vault tools, Kokoro and VieNeu routing, Notebook sync, PDF/image/YouTube ingestion, Practice Forms, and the five-stage deployment ledger.
- Mr. Kai vault file tools add folders, rename or move with link updates, and move-to-trash. Conversation, voice-note capture into `Inbox/`, and vault-first research use bilingual second-brain instructions.
- Built-in Cohere Transcribe 2 installs into a plugin-owned Python venv and runs first through a managed Host worker; no external server is required. DSH Voice Input is the fallback.
- The chatbox Speech language switch offers Auto, Tiếng Việt, or English and remembers the choice. Explicit language covers short clips where auto-detect is unreliable.
- The chat header has a confirmed clear-history action for the current vault; notes and files stay untouched.
- The Host no longer probes local ports. Setup shows the active voice input provider and the built-in Cohere install state.
- Setup has browser-local Microphone and Speaker pickers with a Refresh devices action; recording and playback use the chosen devices.

## 🚧 WIP

- Live verification of contrast and light/dark parity (DELIVERY R-25, R-34 marked UNVERIFIED).
- Mobile reflow check below 860 px and 720 px (PASS by code, not checked live).
- Bundle size: 6.3 MB, 1.8 MB gzip; performance was not measured (R-40 PARTIAL).
- Mr. Kai provider routes were exercised against a mock contract only; live Cohere, Gemini, Notebook, Kokoro, and VieNeu credentials were not available.
- Voice latency and barge-in were not checked with a real microphone.

## ⏳ Waiting

- Decide whether graph view and comments are in scope; both are documented as not built.

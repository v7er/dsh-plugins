# dsh-enhance — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `docs/DETAIL.md` and the client/host source.

## Domains

- Shell chrome: global bar, status bar, right sidebar.
- Workspace navigation: shadow browser, virtual groups, icons and badges.
- Git workbench: split view, editor tabs, issues.
- Command palette.
- Flow view and chat tool decorators.
- Model pins: settings to sort pinned models first in their provider group.

## Modules

- `src/index.ts` (TS) — Host: terminals, editors, config, git and issues routes.
- `src/client.ts` (TS) — client: shell patches, browser, palette, toolbar.
- `src/flow-view.ts`, `flow-graph.ts`, `flow-markdown.ts`, `flow-review.ts`, `flow-mock.ts` (TS) — Flow conversation view; tests beside them.
- `src/logo.ts` (TS) — logo upload and URL handling.
- `src/model-pins.ts` (TS) — pin normalization and stable model ordering; `src/model-pins.test.ts` covers it.

## ✅ Done

- Global bar with persistent ttyd terminals and a two-pane split.
- Status bar with configurable segments (`session`, `cwd`, `workspace`, `status`, `time`).
- Shadow workspace browser with Lucide icons, badges, logo upload (`badges.json`).
- Workspace row `⋯` menu has **Focus**; Focus hides every other workspace and group, and the header `×` or Escape restores all.
- Workspace and group `⋯` menus have **Clear all sessions**; it archives non-running sessions only, after confirmation, and keeps files and logs.
- Virtual groups from `groups.json`, including create, add folder, change icon.
- Editor tabs beside the Git Code tab (ttyd/nvim, VS Code proxy, noVNC, native).
- Git split view: timeline, refs, changes, multi-select, diff/file, Shiki, edit, commit, push, fetch, merge.
- `Cmd+K` command palette (cmdk) over actions, panels, sessions and workspaces.
- git-bug Issues tab with kanban/list, cycles, labels, comments and Start AI.
- Tool decorators (`decorators.json`) on Chat tool rows.
- `/enhance` slash command with `status`, `terminal`, `editor`, `stop`, `config`.

## 🚧 WIP

- Model pins settings (`Settings → Model pins`): host route, picker ordering, locale strings, test and build are done; needs a Host restart and a live picker check.

## ⏳ Waiting

- Decide whether the shadow browser regains drag reorder, fork, pin, content search and the session context menu; today it falls back to the shipped browser for those.
- Decide whether to decorate the Trajectory tab per tool; it has no per-tool DOM attribute and needs a forked or upstream-changed view.

## dsh-knowledge voice and second-brain backlog

Suggested 2026-12-16. Track the Knowledge voice loop here until it is implemented.

### ✅ Done

- AI vault file control: create folders, rename or move notes and folders with link updates, and move items to trash.
- Bilingual conversation, voice-note capture into `Inbox/`, and vault-first research behavior in the Mr. Kai prompt.
- Built-in Cohere Transcribe 2 runs in a plugin-owned Python worker inside DSH, auto-detects Vietnamese or English, and needs no server. Setup installs it and shows the active input.
- The chatbox has a persisted Speech language switch: Auto, Tiếng Việt, or English. Explicit language covers short clips where Cohere auto-detect is unreliable.
- Setup has browser-local microphone and speaker pickers, with a Refresh devices action that requests permission and shows device names.
- Setup → Speaking voice shows DSH fallback, Kokoro-82M, and VieNeu cards with Download, Test, and Remove. The fallback is the local DSH worker, not an OS voice.

### ⏳ Next

- [ ] Add a TTS engine preference (Auto, Kokoro, VieNeu) while keeping automatic routing as the default.
- [ ] Add a Capture mode that writes speech to `Inbox/YYYY-MM-DD-*.md` without waiting for a model round trip, then offers AI cleanup.
- [ ] Optionally keep audio clips beside captured notes, with retention and delete controls.
- [ ] Add DeepSeek or a DSH model option beside Gemini for context-heavy research turns.
- [ ] Stream speech transcripts and model tokens for true live talking; keep barge-in.
- [ ] Add source ingestion and web research with citations; current research reads only the vault.
- [ ] Evaluate a separate note folder taxonomy and inbox review flow for daily use.

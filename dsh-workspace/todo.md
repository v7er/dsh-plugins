# dsh-workspace — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `README.md`, the source and the current working tree.

## Domains

- Git split: history, changes, diff, file view and edit.
- Change finder: fuzzy files and grep over the changed files.
- Editor tabs.
- git-bug issues.
- Board: review, queue, turns, worktrees.

## Modules

- `src/index.ts` (TS) — Host: git commands, editors, issues, config routes.
- `src/git-view.ts` (TS) — the split UI, palette and file viewer.
- `src/git-tree.ts`, `git-diff.ts`, `git-graph.ts`, `git-file-tree.ts` (TS) — parsing and layout helpers.
- `src/highlight.ts`, `highlight-lang.ts` (TS) — Shiki wrappers.
- `src/board-host.ts`, `board-client.ts` (TS) — board port, still `@ts-nocheck`.
- `src/client.ts`, `dictionaries.ts`, `project-logo.ts` (TS) — registration, locale, logos.

## ✅ Done

- Git split over `main.conversation` while the Session folder is a repository.
- Commit timeline with lanes, refs, Working tree card, copy hash and merge.
- Changed files: staged / not staged / untracked, multi-select, flat or tree, per-row and bulk stage/reset.
- Diff and File tabs with Shiki, gutter, wrapping and truncation limits.
- File edit with mtime guard, undo/redo and save; commit message plus commit/push/fetch.
- Editor tabs (Neovim through ttyd, VS Code proxy) with key pass-through.
- Issues tab on git-bug: list/kanban, cycles as labels, labels, comments, Start AI worktrees.
- Board on the git-bug data source: Review / Queue / Done / Archive, cycles, turns, review diffs, `workspace_task` tool.
- Routes for git reads/writes, issues, editors, config and board.

## 🚧 WIP

- Space finder (Telescope-style fuzzy file list plus grep over the changed files): code, locale strings, route test and client build are done; needs an app restart for the new `op=grep` route and a live visual check.
- `board-host.ts` / `board-client.ts` still carry `@ts-nocheck` until their Linear-shaped types are tightened.

## ⏳ Waiting

- Decide whether the finder gets a preview pane, regex grep, or line highlighting; the current version opens the file and scrolls to the line.

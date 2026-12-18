# dsh-tldraw — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `docs/DETAIL.md` and the source.

## Domains

- Global canvas.
- Workspace canvas.
- Snapshot storage.

## Modules

- `index.ts` (TS) — Host: tldraw bundles, snapshot files, routes, command.
- `src/client.tsx` (TSX) — client canvas panel and workspace tab.

## ✅ Done

- Global canvas panel row in the left sidebar, one sheet for every Session.
- Workspace canvas tab from the right sidebar guide, one sheet per workspace.
- Autosave about 0.7 s after the last change and again on close; unsaved warning on failure.
- JSON storage in `boards/` (`global.json`, `workspace-<id>.json`).
- `/tldraw` command: `status`, `clear global`, `clear all`.

## ⏳ Waiting

- Decide the multi-machine story: boards are local files with last-write-wins, no sync.
- Decide the tldraw license: the watermark stays until a license removes it.

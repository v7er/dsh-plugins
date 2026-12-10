# tldraw canvas

A tldraw whiteboard inside DSH, in two scopes.

## What it does

- **Canvas panel** — a `Canvas` row in the left sidebar, directly after the Linear row. It opens one **global** sheet: the same drawing on every Session and every workspace.
- **Workspace canvas tab** — a `Workspace canvas` card in the right sidebar's guide. It opens one tab that draws the canvas of the **current workspace**, so every Session in that workspace sees the same drawing.
- **Saving** — edits save automatically about 0.7 s after the last change, and once more when the panel closes. A `Canvas not saved` note appears when a save fails.
- **Storage** — snapshots are JSON files in `boards/` beside the plugin (`global.json`, `workspace-<id>.json`). Deleting a file clears that canvas.

## Command

`/tldraw status` lists the stored canvases with their size and save time.
`/tldraw clear global` clears the global canvas; `clear all` removes every canvas.

## Limitations

- The right-sidebar canvas is bound to a workspace, not a Session. Changing a Session's workspace changes which sheet its tab draws; the tab itself stays open.
- The two canvases are independent. Nothing is copied between the global sheet and a workspace sheet.
- Boards are local files. They do not sync between machines, and two DSH windows editing the same board last-write-wins.
- tldraw shows its own watermark on the canvas; a tldraw license removes it.

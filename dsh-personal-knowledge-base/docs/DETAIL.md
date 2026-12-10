A local Markdown knowledge base for DeepSeek Harness.

## Use

1. Open **Notes** in the sidebar.
2. Choose a folder of Markdown files.
3. Open a note, create one, or start with today's daily note.

Notes remain ordinary `.md` files. The panel reads and writes the chosen folder directly.

## Editor

The editor has Write, Split, and Preview views. Changes autosave after a short pause, and `Cmd/Ctrl+S` saves immediately. `Cmd/Ctrl+K` focuses search. The toolbar inserts headings, emphasis, links, lists, quotes, code, tables, and a Mermaid starter diagram.

Markdown support includes headings, lists, task lists, tables, block quotes, callouts, fenced code, links, wikilinks, images, and Mermaid diagrams. Raw HTML is escaped rather than executed.

## Daily notes

The calendar action opens `Daily/YYYY-MM-DD.md`. The folder and template are configurable in vault settings. `{date}` and `{title}` are replaced with the local date.

## Safety

- A save checks the file's modification time first. If another editor changed the file, choose Reload or Overwrite. Overwrite copies the other version into `.dsh-kb-trash` first.
- Delete moves items to `.dsh-kb-trash` inside the vault.
- Paths are checked against the vault root, including symlinks.
- The HTTP API requires a same-origin request with the plugin header for writes.

## Limits

No backlinks, graph view, comments, sync, or merge editor. Wikilinks open notes that already exist. SVG images are not served.

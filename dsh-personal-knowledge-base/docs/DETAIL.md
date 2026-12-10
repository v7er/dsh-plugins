A local Markdown knowledge base for DeepSeek Harness.

The right sidebar Start guide also offers a Knowledge tab. It browses the vault and previews notes without leaving the current session. Open in main switches to the editor. The bookmark button in the main topbar opens the right tab directly.

## Use

1. Open **Knowledge** in the sidebar.
2. Choose a folder of Markdown files.
3. Open a note, create one, or start with today's daily note.

Empty folders appear in the tree. Notes remain ordinary `.md` files. The panel reads and writes the chosen folder directly. Drag a note or folder onto a folder in the tree to move it.

## Editor

The editor and the preview both use Milkdown. Write, Split, and Preview views share the same rendering. Undo and redo work in the rich editor. Source mode shows raw Markdown with a Dracula syntax theme, find, and the note link picker. The rich editor uses Vim keybindings by default: press i to insert, Esc for normal, and use the V toolbar toggle to disable Vim. Changes autosave after a short pause, and `Cmd/Ctrl+S` saves immediately. `Cmd/Ctrl+K` opens the command palette. Source mode has the formatting toolbar for headings, emphasis, links, lists, quotes, code, tables, and a Mermaid starter diagram.

Markdown support includes headings, lists, task lists, tables, block quotes, callouts, fenced code, links, wikilinks, images, and Mermaid diagrams. Raw HTML is escaped rather than executed. Paste or drop an image to add it to `assets` beside the note.

## Find and navigate

`Cmd/Ctrl+K` opens the command palette for notes and actions. The sidebar search reads the text of every note. The status bar shows backlinks for the open note.

## Tags

The Tags action collects frontmatter `tags` and inline `#tags`, then lists the notes for each tag.

Renaming a note updates wikilinks and markdown links that point to it. Changed notes are backed up first. The command palette can check for broken links.

## Daily notes

The calendar action opens `Daily/YYYY-MM-DD.md`. Another day opens any date. The folder and template are configurable in vault settings. The folder and template are configurable in vault settings. `{date}` and `{title}` are replaced with the local date.

## Safety

- A save checks the file's modification time first. If another editor changed the file, choose Reload or Overwrite. Overwrite copies the other version into `.dsh-kb-trash` first.
- Delete moves items to `.dsh-kb-trash` inside the vault. Restore or purge them from Trash.
- Overwrite keeps a backup under `.dsh-kb-trash/backups`.
- Paths are checked against the vault root, including symlinks.
- The HTTP API requires a same-origin request with the plugin header for writes.

## Limits

No graph view, comments, or sync. Wikilinks open notes that already exist. SVG images are not served. The vault folder is the export; opening another folder is the import path.

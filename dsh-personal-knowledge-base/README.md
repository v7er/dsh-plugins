# dsh-personal-knowledge-base

A local Markdown knowledge base inside DeepSeek Harness. Pick any folder, browse its notes, edit with live preview and Mermaid diagrams, and open a daily note. The folder stays a normal folder of `.md` files.

## What it does

- Keeps the vault on disk. There is no database, import step, or cloud account.
- Shows a compact vault tree with folders, including empty folders, notes, search, and tabbed editing.
- Sets a Tabler icon before any folder name from the folder (...) menu.
- Uses Milkdown for the rich editor and the preview panel, with a Markdown source mode.
- Source mode uses a Dracula syntax theme. Vim keybindings are on by default in the rich editor, with a V toggle and a NORMAL/INSERT badge. Undo and redo work in both.
- Adds a Knowledge tab to the right sidebar for browsing and previewing notes. Open in main switches to the editor. The topbar bookmark button opens the right tab from the main panel.
- Restores open tabs after reload.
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

## Layout

```
index.ts              Host: vault reads and writes, HTTP API, /kb command
src/client.tsx        Client: vault shell, tabs, search, dialogs
src/editor.tsx        Milkdown rich editor, Markdown source mode, toolbar, preview, Mermaid
src/markdown.ts       Safe Markdown renderer
src/features.ts       Feature registry and the diary feature
src/tree.tsx          Vault tree and row menu
src/styles.ts         Host-token CSS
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
- There are no backlinks, graph view, comments, or sync.
- A save conflict shows Reload or Overwrite. Overwrite first copies the other version into `.dsh-kb-trash`. There is no line-level merge.
- Images support png, jpeg, gif, webp, and avif. SVG is not served.
- Mermaid is bundled, so diagrams render offline.
- A client smoke test loads the built bundle and checks the main, sidebar, and right-tab registrations.
- The vault is the export. Copy the folder to back it up or move it. Opening another folder is the import path.
- Graph view is intentionally post-1.0. Backlinks, tags, outlines, broken links, and orphans cover the knowledge structure.

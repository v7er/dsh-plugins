# Product plan

Goal: a complete, local-first, Outline-like Markdown knowledge base inside DSH. Notes remain ordinary files in a user-chosen vault.

## Product principles

- The vault is the source of truth. No database of note bodies.
- The editor is the main surface. The tree, search, and panels defer to it.
- No silent data loss. Every overwrite is recoverable.
- One file tree, one open document, one clear action per state.
- Native host patterns over bespoke chrome.
- Every feature has a keyboard path and a visible empty state.

## Milestones

### M0. Stabilize the shell

Status: complete. Visual check confirmed the right sidebar Knowledge card, the Knowledge tab, and the Milkdown editor.

- Fix the blank preview pane in split view.
- Add an editor error boundary with a readable retry.
- Confirm tab loads, autosave, conflicts, and statusbar on a real vault.
- Add a visible save retry and a dirty tab indicator.
- Make the mode switch and split layout hold at every width.
- Add a deterministic client smoke test for the app shell.

Acceptance: open a note, see the same text in Write and Preview, edit and save, switch tabs without losing content, resize to phone width without broken panes.

### M1. Writing

Status: complete. Milkdown renders the rich editor and preview. Source mode uses a Dracula Markdown theme. Vim keybindings are available in the rich editor. Undo and redo are wired. Command palette, tab restore, backlinks, trash, image upload, outline, in-note find, and the link picker are in.

- Markdown toolbar with headings, bold, italic, link, list, quote, code, table, Mermaid.
- Find in note with next and previous match.
- Outline panel built from headings; click to scroll.
- Word count, character count, reading time.
- Adjustable editor width and font size.
- Paste and drag images into the vault, then insert the relative Markdown link.
- Link picker for existing notes and an option to create a missing note.
- Autosave delay and manual save.
- Tab restore after reload.

Acceptance: write a note with a heading, list, table, code, image, and Mermaid diagram without leaving the keyboard.

### M2. Find and navigate

Status: complete for 1.0. Tags, daily archive, backlinks, command palette, search keys, and the right viewer are in.



- Command palette for notes, commands, and headings.
- Full-text search with highlighted snippets and keyboard result navigation.
- Recent notes and pinned notes.
- Breadcrumbs for nested notes.
- Keyboard tree navigation with roving focus.
- Collapse all and reveal active note.
- Backlinks and unlinked mentions panel.
- Tags from frontmatter and inline `#tag` syntax; tag browser.
- Daily note calendar and previous/next day navigation.

Acceptance: reach any note in three keystrokes or fewer; see every note that links to the current note.

### M3. Vault operations

Status: complete. Trash restore, image upload, drag move, recent vaults, and the link picker are in. The vault folder is the export and import surface.

- Recent vaults and one-click switch.
- New note, new folder, duplicate, move, rename, and delete.
- Trash browser with restore and permanent delete.
- Drag and drop notes and folders to move them.
- Attachment browser.
- Import a folder of Markdown and export the vault as a zip.
- Optional daily template and note templates.
- Unsaved-work guard on vault switch and window close.

Acceptance: move a note between folders, delete it, restore it, and export the vault with no content loss.

### M4. Knowledge structure

Status: complete. Wikilinks resolve, backlinks exist, rename updates inbound links, and broken links and orphans are reported. Graph view moved to post-1.0.

- Wikilinks open, create, and resolve by path or title.
- Rename updates every wikilink that points at the note.
- Graph view for the local neighborhood of a note.
- Orphan and broken-link report.
- Outline-style document metadata: status, tags, updated time.
- Collections as saved tree filters.

Acceptance: rename a linked note and every inbound link still resolves.

### M5. Production hardening

Status: complete. Host path tests, feature tests, bundle smoke test, conflict backup, and trash restoration tests pass. Visual check confirmed the right sidebar card, right tab, and Milkdown editor.

- Host path tests for traversal, symlinks, drive letters, and hidden paths.
- Atomic write and conflict tests, including backup restore.
- Request body and file size limits.
- Search cache invalidation tests.
- Accessibility pass: focus order, labels, dialog traps, 44px mobile targets, reduced motion.
- Performance pass: lazy Mermaid, search bounds, large vault behavior.
- Error telemetry stays local; no network calls.
- Packaging, install check, detail page, release notes.
- Browser click-through on light and dark themes.

Acceptance: a fresh install opens an empty vault, creates a note, edits it, reloads it, and passes the documented release checklist.

## Right sidebar

A Knowledge tab is registered with the right sidebar tab service. It shows a compact note list and read-only rendered preview. Open in main switches the left panel and opens the same note.

## Architecture

Host:
- `index.ts`: vault paths, tree, read, write, conflict, trash, assets, search, `/kb`.
- One HTTP action surface, one read surface, one asset surface.
- Settings live beside the plugin, notes live only in the vault.

Client:
- `client.tsx`: shell, tabs, search, dialogs, feature entry points.
- `editor.tsx`: textarea, toolbar, preview, outline, Mermaid.
- `markdown.ts`: safe renderer.
- `tree.tsx`: tree and row actions.
- `features.ts`: feature registry. Diary is feature one.
- `styles.ts`: host-token CSS.

## Release checklist

- `npx tsc --noEmit`
- `npm run test`
- `npm run build`
- Host integration suite
- Plugin enabled and live route reachable
- Light and dark screenshots
- Mobile width check
- Keyboard path through every primary action
- No em dashes in authored copy

A local Markdown knowledge base for DeepSeek Harness.

The right sidebar Start guide also offers a Knowledge tab. It browses the vault and previews notes without leaving the current session. Open in main switches to the editor. The bookmark button in the main topbar opens the Knowledge tab directly.

## Use

1. Open **Knowledge** in the sidebar.
2. Choose a folder of Markdown files.
3. Open a note, create one, or start with today's daily note.

Empty folders appear in the tree. Notes remain ordinary `.md` files. The panel reads and writes the chosen folder directly. Drag a note or folder onto a folder in the tree to move it.

The tree has keyboard control: Up and Down move across visible rows, Right expands a folder and then enters it, Left collapses it or moves to the parent, Space opens a note or toggles a folder, Home and End jump to the ends, and Delete or Backspace opens the move-to-trash confirmation. The tree, the right sidebar, and the Mr. Kai chat panel show a blue outline while they contain focus.

Leaving Knowledge for another page and coming back restores the workspace. Open tabs, the active note, expanded tree folders, search text, Kai chat open state and conversation, draft composer text, and unsaved note drafts are saved per vault in local storage. Editor mode is saved locally for the whole app. A draft that conflicts with a note changed elsewhere reopens as a conflict instead of overwriting.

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

## Mr. Kai

The Knowledge workspace has a Mr. Kai chat panel on its right side. The topbar microphone, the sidebar quick action, and the command palette open it; the X in its header closes it. The first time the Knowledge workspace is shown, the chat opens automatically; after that it uses the saved per-vault open or closed state. Drag the separator on its left edge, or focus it and press Left or Right, to resize; the width is remembered. It is the chatbox: voice, transcript, tool actions, and composer stay available beside the file tree, editor, and preview. Kai messages sit on the left as bubbles; your messages sit on the right. The chat header shows the active note. Open tools in the chat opens the tools panel; the command palette also lists Mr. Kai tools directly. The trash button in the chat header clears the saved conversation for the current vault after confirmation, leaving notes and files unchanged. The chat records speech in the browser, sends 16 kHz WAV to built-in Cohere Transcribe 2 first and DSH's built-in Voice Input as fallback, calls Gemini with vault tools, and plays the reply with built-in Kokoro or VieNeu. If built-in Cohere is unavailable, an explicitly configured speech endpoint is tried next. Setup shows the active voice input provider. Its **Speech language** control defaults to Auto for full sentences and can be set to Tiếng Việt or English for short clips. The chat replies in the language used in conversation and switches to the target language for practice. It can search and read notes, create notes and folders, rename or move files, and move files to trash; it deletes only when explicitly asked. A spoken idea can be captured as a note under `Inbox/`. Notes opened or changed by a tool keep a history copy in `.dsh-history/`. The chat stops listening and speaking while the tools modal is open. The tools panel has three tabs: Practice, Deployment, and Setup.

Setup has an Auto setup button. It scans the launch environment and the plugin `.env` for the Gemini key, model, and base URL, fills matching fields, and reports what was set and what is still empty. It never returns secret values to the browser.

- Practice builds a form from the open note or an existing form, runs prompts one at a time, checks answers with Mr. Kai, and advances target items in `deployment-ledger.md`.
- Deployment lists `captured`, `primed`, `rehearsed`, `deployed`, and `consolidated` items. The ledger is plain Markdown.
- Setup stores only the Gemini key, model, and base URL. The key is write-only from the browser. Setup installs built-in Cohere input, offers **Speaking voice** download and test controls for Kokoro and VieNeu with a DSH fallback, and provides browser-local Microphone and Speaker selectors. Click **Refresh devices** to allow microphone access and show device names. Speech input and output are built into DSH; no speech endpoints are shown. The fallback is the local DSH worker, never an OS voice.

Provider request shapes and the operational limits are in `docs/MR-KAI.md`.

## Safety

- A save checks the file's modification time first. If another editor changed the file, choose Reload or Overwrite. Overwrite copies the other version into `.dsh-kb-trash` first.
- Delete moves items to `.dsh-kb-trash` inside the vault. Restore or purge them from Trash.
- Overwrite keeps a backup under `.dsh-kb-trash/backups`.
- Mr. Kai edits, Practice Form link updates, and ledger updates keep a copy under `.dsh-history/`.
- Paths are checked against the vault root, including symlinks.
- The HTTP API requires a same-origin request with the plugin header for writes.

## Limits

No graph view or comments. Mr. Kai works on the local vault and cannot browse the web. Wikilinks open notes that already exist. SVG images are not served. The vault folder is the export; opening another folder is the import path. Text generation and speech are sequential at sentence level, not token level.

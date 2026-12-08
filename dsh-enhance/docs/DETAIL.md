# dsh-enhance

Seven additions to the Web/Desktop client:

1. **Global bar** — a bottom bar with persistent multi-shell terminals and a two-pane split. It stays mounted across sessions.
2. **Status bar** — a Neovim-style session line above the global bar, with configurable segments.
3. **Workspace browser with icons and badges** — replaces the shipped `sidebar.workspaces` browser with a compact list that reads `badges.json`. The focused session and its workspace are highlighted.
4. **Virtual groups** — group workspaces under named folders from `groups.json`.
5. **Editor tab** — a right-sidebar tab that runs Neovim through `ttyd`, or embeds any noVNC desktop.
6. **Review tab** — a right-sidebar tab listing every file written or edited this turn, and every image the turn captured.
7. **Git split** — when the Session folder is inside a Git repository, the conversation splits into a horizontal commit timeline with branch lanes, staged and working files, and diff on the left and the chat on the right. Files can be staged and unstaged, a commit message can be committed and pushed, a branch tip can be merged or its hash copied from the pane, and the header can fetch from the remote.

## Feature toggles

Open **Settings → dsh-enhance** and use the switches. They write `config.json` in the plugin directory:

```json
{
  "customLeftbar": true,
  "globalBar": true,
  "statusbar": true,
  "statusbarSegments": {
    "left": ["session"],
    "center": ["cwd"],
    "right": ["status", "time"]
  },
  "virtualGroups": true,
  "splitPanes": true,
  "rightbar": true,
  "flow": true,
  "editorTab": true,
  "gitSplit": true
}
```

- `customLeftbar: false` → shipped workspace browser returns.
- `globalBar: false` → no bottom global bar.
- `statusbar: false` → no status line.
- `virtualGroups: false` → flat workspace list.
- `splitPanes: false` → no split button.
- `rightbar: false` → no focus ring on the right sidebar.
- `flow: false` → no Flow conversation view.
- `editorTab: false` → no Editor tab in the right sidebar, `/enhance` hides its Editor option, and `/enhance editor` is refused.
- `gitSplit: false` → the conversation keeps its normal single-pane layout in every folder.

Reload the page after changing a switch.

## Status bar

- Sits above the global bar, full width, one line.
- Shows the focused session, its working directory, its status, and when it last changed.
- Segments are data. `statusbarSegments` maps each section to an ordered list of ids:
  - `session` — session title.
  - `cwd` — session working directory, a link that reveals the folder in the file manager.
  - `workspace` — workspace title or path.
  - `status` — running, waiting, done, or idle.
  - `time` — relative last update.
- Unknown ids are ignored. Empty sections collapse.
- Add a segment by extending `statusbarSegments` and the `segmentNodes` map in `src/client.ts`.
- The bar hides while a global panel (not a session) is active, because there is no focused session.

## Global bar

- Always mounted at the bottom (`shell.bottom`), across every session.
- `▾` / `▸` expands or collapses the bar; `×` collapses it.
- `◫` splits the bar into two panes, each with its own tab selector.
- `+` creates a new terminal tab.
- `⌘T` / `Ctrl+T` adds a tab from anywhere and expands the global bar.
- `⌘W` / `Ctrl+W` closes the active tab when focus is in the global bar.
- A terminal tab is an independent `ttyd` process. The font defaults to `'Hack Nerd Font Mono', 'JetBrains Mono', 'Fira Code', monospace`; override it with `fontFamily` in the plugin config.
- Tabs close with their `×`.
- When more than one tab exists, a small `⌄` button at the bottom-right of the pane switches tabs.
- Requires `ttyd` on `PATH` or at `/opt/homebrew/bin/ttyd`. Install with `brew install ttyd`.
- The terminal runs with your user permissions, not the Agent sandbox. It is bound to `127.0.0.1` and has no authentication; any local process can connect.

## Virtual groups

Edit `groups.json`:

```json
{
  "groups": [
    {
      "id": "work",
      "title": "Work",
      "icon": "briefcase",
      "workspaces": ["/Users/you/project-a", "/Users/you/project-b"]
    }
  ]
}
```

Group rows render above ungrouped workspaces, with a title and member count. Members indent under the group and are always visible. The header's `+` creates an empty group (it asks for a name and saves it to `groups.json`). A group's `+` opens a menu of ungrouped workspaces plus **Add folder…**, so a new group can be filled without editing the file. Empty groups stay visible.

Workspaces that belong to no group are not shown as rows: their sessions are listed flat under the groups. A workspace with no sessions keeps its row so it can still be managed.

## Workspace icons and badges

Edit `badges.json` in the plugin directory:

```json
{
  "shadowBrowser": true,
  "workspaces": {
    "/Users/you/project": { "icon": "rocket", "badge": "prod", "color": "#f07178" },
    "Design system": { "icon": "palette", "badge": "wip", "color": "#ffd479" }
  }
}
```

- Keys match a workspace by canonical path first, then by title.
- `icon` is a Lucide icon name (`folder`, `rocket`, `code`, `terminal`, `database`, `globe`, `package`, `palette`, `wrench`, `bug`, `zap`, `star`, `heart`, `home`, `layers`, `box`, `cpu`, `cloud`, `git-branch`, `file-code`, `flask-conical`, `shield`, `sparkles`, `target`, `trophy`, `coffee`, `music`, `camera`, `image`, `map`, `compass`, `key`, `lock`, `bell`, `calendar`, `clock`, `mail`, `message-square`, `users`, `user`, `settings`, `hammer`, `pen-tool`, `brush`, `graduation-cap`, `lightbulb`, `puzzle`, `gamepad-2`, `car`, `plane`, `leaf`, `sun`, `moon`). Any other string renders as text, so an emoji still works.
- `badge` is the pill text; `color` is any CSS color.
- `shadowBrowser: false` disables the replacement and restores the shipped browser without uninstalling.

## Tool decorators

Edit `decorators.json` to prefix Chat tool rows with a per-tool mark:

```json
{
  "tools": { "bash": ">", "read": "▤", "grep": "⌕" },
  "variants": { "bash": ">", "search": "⌕", "others": "•" }
}
```

- `tools` matches the wire tool name (`data-tool`).
- `variants` matches the classified row type (`data-variant`): `search`, `read`, `bash`, `write`, `edit`, `code`, `others`.
- A tool entry wins over its variant entry.
- Add a new tool by adding one key. No code change.

The decorator is a CSS `::before` on the Chat tool row. The Trajectory tab has no per-tool DOM attribute, so it cannot be decorated without forking the trajectory view.

## Shadow browser caveats

The replacement keeps workspace rows, new session, rename, delete, add by folder picker, search, and session rows. Click a workspace's folder icon or name to expand or collapse its sessions; an expanded folder is green. The header's `⊟` collapses every workspace except those with a running session. The header's `+` creates an empty group; the folder picker lives under each group's `+` menu. Each workspace row shows only `+` (new session) and `⋯` (more). More opens Change icon, Move to group, Remove from group (when grouped), Rename, and Delete. Each session row shows a trash icon on hover: it archives the session, which is DSH's only removal (the log is kept). A session with running work asks before stopping it. Change icon opens a Lucide icon grid and saves the choice to `badges.json`. It does **not** keep drag reordering, fork, pin, content search, or the session context menu. Those remain in the shipped browser, which returns when `shadowBrowser` is false or when the replacement throws.

A plugin cannot rewrite itself after a DSH upgrade. The replacement has an error boundary that disposes it and restores the shipped browser on a render failure; it does not auto-update its own code.

## Editor tab (right sidebar)

An **Editor** tab type in the right sidebar, next to Files, Terminal and Browser. The guide card opens a picker. Nothing starts on its own: the tab shows the picker until you click an editor, and only then does a process start.

### Discovery

At load the Host scans for these and lists every one it finds:

| Editor | How it runs | Needs |
|---|---|---|
| Neovim | `ttyd` running `nvim` | `ttyd`, `nvim` |
| VS Code | `code serve-web` behind a loopback proxy | VS Code CLI |
| Cursor | native app, opened on the desktop | Cursor.app |
| Sublime Text | native app, opened on the desktop | Sublime Text.app |
| Zed | native app, opened on the desktop | Zed.app |

Neovim loads your normal config: it runs with your `HOME`, `PATH` (Homebrew included), `TERM=xterm-256color` and `COLORTERM=truecolor`, so `~/.config/nvim`, plugins, LSP and clipboard behave as in a local terminal.

VS Code's web server sends `X-Frame-Options` and `frame-ancestors`, so the tab reaches it through a loopback proxy that strips those headers and carries the WebSocket. The first start downloads the VS Code web server once.

Cursor, Sublime Text and Zed have no web UI. They open on the desktop at the workspace folder. To embed them in the tab, point a `novnc` entry at a VNC desktop that serves noVNC.

### Configuration

```json
{
  "editors": [
    { "id": "nvim", "type": "ttyd", "label": "Neovim", "command": "/opt/homebrew/bin/nvim" },
    { "id": "sublime", "type": "novnc", "label": "Sublime Text", "url": "http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=scale" },
    { "id": "zed", "type": "novnc", "label": "Zed", "url": "http://127.0.0.1:6081/vnc.html?autoconnect=1&resize=scale" }
  ],
  "editorCwd": "/Users/you/project"
}
```

- Entries merge with the discovered defaults by `id`; a new `id` adds an editor.
- `type`: `ttyd`, `web`, `novnc`, or `native`.
- `editorCwd` is the fallback folder when the Session has no Workspace.

### Behaviour

- **Workspace folder.** The tab resolves the Session's Workspace path and starts the editor there. Neovim gets it as its working directory, VS Code as `--default-folder`, native apps as their open path.
- **Focus ring.** The right sidebar draws a green inset border while it contains keyboard focus.
- **Key pass-through.** While the IDE iframe owns focus, the plugin puts DSH's shortcut layer into recording mode, so every key reaches the editor instead of being intercepted. Leaving the iframe restores shortcuts.
- **On demand.** Opening the tab, reloading the page, or restoring the tab starts nothing. A process starts only when you click an editor card.
- **Kept on close.** Closing the tab leaves the editor running. Reopening the tab shows the picker with that card marked **Running**; clicking it re-attaches to the same process instead of starting another.
- **Shut down.** A running card shows a power button on hover (or keyboard focus) that stops that editor and its process group. The embedded view also carries **Switch editor** and **Shut down** in its header, so you can leave the iframe without killing it.
- **One process per editor id**, at most five, reused when the tab reopens, killed with its process group when the plugin unloads.

### About noVNC on macOS

noVNC is a VNC client, not a window server: it shows whatever a VNC server streams.

- Neovim needs no VNC.
- Sublime Text, Zed and Cursor are native macOS apps. macOS Screen Sharing streams the whole desktop, not one window. A VNC server alone does not isolate an app.
- For an isolated GUI editor, run it in a Linux desktop container that serves noVNC, then point a `novnc` entry at it:

```sh
docker run -d -p 6080:6080 \
  -v "$HOME/Projects:/workspace" \
  -e AUTOCONNECT=true \
  --name dsh-ide \
  theasp/novnc:latest
```

That image serves noVNC at `http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=scale` with a minimal Xfce desktop. Install Sublime Text or Zed inside it (`docker exec`), then open the URL from the picker.

## Review tab (right sidebar)

A **Review** tab beside Files, Terminal, Browser, and Editor. It collects what the current turn produced so it can be checked without opening each tool row:

- **Files** — every `write`, `edit`, `apply_patch`, or `str_replace_editor` result in the loaded turn. A write shows the captured file content, an edit shows the `- old / + new` replacement, and a patch lists every file it touched with the patch body. Repeated changes to one path collapse into one row with an edit count.
- **Images** — every image block in the turn: user attachments, `read_image` results, screenshots returned by tools, and assistant image output. Thumbnails use the shipped DSH gallery, so click opens the normal lightbox.
- Turns are grouped newest first. The tab is live: it reads the Trajectory snapshot, so rows and previews update while the turn runs.
- A file row opens the captured text in the pane; **Back** or Escape returns to the list. Previews stop at 120 KB and say so.
- Images load through the Host's authorized attachment URL; the tab starts no process of its own.

Open it from the right sidebar's guide card, or run `/enhance` and pick **Review**. `/enhance review` typed at the Host only points at the tab, because opening a client tab is a client action.

## Git split view

When the focused Session's folder sits inside a Git repository, the main area becomes two left-aligned panels: the repository view on the left, the conversation on the right. The repository view has a horizontal commit timeline with its branch lanes, then changed files beside the diff or the whole file.

- **Detection and auto refresh.** The client asks the Host for the repository root whenever the focused Session's `cwd` changes, and again after every action or manual refresh. A `/dsh-enhance/git?op=watch` SSE stream watches the Git directory and pushes as soon as a commit, checkout, or merge writes a ref, so the timeline and HEAD move without waiting. A 3-second poll while the window is visible stays as the fallback for working-tree edits made outside the pane; a hidden window pauses it, focus or visibility change refreshes at once, and the commit rail re-pins to its newest end whenever HEAD moves, even when the 32-commit window length is unchanged. A folder outside Git keeps the normal conversation.
- **Commit timeline.** The last 32 commits read oldest to newest, left to right, one 248 px card each. Each card carries its subject, short hash, author, and date. A dashed lane edge runs from the HEAD dot to the dashed `Working tree` card at the newest end, because uncommitted work is not a commit. `buildGraph` lanes draw as curves behind the dots, one status colour per lane, and a merge commit's dot is larger than the rest. The rail opens at the newest end, scrolls horizontally, and a click or Tab-and-Enter selects that revision.
- **Refs.** A commit shows `HEAD` when it is the current HEAD, plus chips for every local branch, remote branch, and tag pointing at it. Chip colour separates local (green), remote (blue), and tag (yellow).
- **Working tree card.** The last card on the rail, a muted block with a dashed dot joined to HEAD by a dashed lane edge, selects the uncommitted changes; selecting a commit lists that revision's changes instead.
- **Copy hash and merge.** `Copy hash` copies the selected commit's full hash. The merge picker lists every branch, remote branch, and tag except the checked-out branch; `Merge` runs `git merge --no-edit` for the chosen ref. Conflicts and other failures appear in the notice strip.
- **Changes.** The left column lists changed files for the selected revision with status `M`, `A`, `D`, `R`, `C`, `U`, `T`, `?` and `+additions −deletions` when Git reports them. On the working tree the list splits into tinted `Staged`, `Not staged`, and `Untracked` sections from the two porcelain columns; a file with both staged and unstaged edits appears in both. A status badge tints each row, `A`/`D` carry a plus/minus icon as well as the letter, and every staged row carries a green check so the added/not-added split is visible per file, not only per section. Each row carries `+` (add) or `↺` (reset). Above the commit message field, small `Add all` / `Reset all` text actions cover the whole list. The first non-deleted file is selected automatically.
- **Multi-select.** A click selects one file and shows its diff. Shift-click extends the range from the last click, Cmd/Ctrl-click toggles a row, and keyboard Enter/Space follows the same rules. Two or more selected rows show a bar with `Add N`, `Reset N`, and `Clear`; each action sends the whole path list to Git in one call.
- **Flat or tree.** A two-button toggle switches the changed-file list between a flat path list and a folder tree. The tree nests folders, collapses a folder on click or Enter, and opens fully expanded. A folder row carries its own `+`/`↺` action, so one click adds or resets every file under that folder.
- **Resize.** The divider between the changed files and the diff is draggable (pointer or arrow keys), clamped to 180–520 px.
- **Diff.** The right column renders the selected file's unified diff with old/new line numbers and coloured add/remove rows. The `File` tab shows the whole file instead; an untracked file opens there directly. Diffs cap at 512 KB, display at 2500 rows, and say when either limit was hit. Binary and oversized files are named, not dumped.
- **Syntax highlighting.** Shiki 4.6.1 colours the `File` tab and both sides of the diff. The CSS-variables theme reads the host's `--shiki-*` palette, so it follows the light and dark app themes; the language comes from the file name or extension, with every language Shiki bundles available, and unknown types stay plain. The diff highlights the old and new sides separately so multi-line strings and comments keep their context. Highlighting is skipped above 200 KB and past the 2500 displayed diff rows.
- **View and edit.** On the working tree, view and edit render in one shell: a 44 px line-number gutter beside a code surface, plus a bottom control bar that never overlays the text. The bar carries a `Wrap` / `No wrap` toggle that switches soft wrapping on the code surface and the editor; the gutter keeps one row per source line, so wrapped rows no longer line up with their numbers. View shows Shiki-coloured code and carries `Edit`; edit swaps only the bar to `Undo` / `Redo` / `Cancel` / `Save` and turns the same surface into a plain-textarea editor. In edit, gutter lines with no match left in the original take the added-line colour, and scroll stays synced. Undo history keeps the last 200 drafts and also answers Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z, and Cmd/Ctrl+Y. `Save` (or Cmd/Ctrl+S) writes the file back, `Cancel` drops the draft, and changing file or revision asks before discarding unsaved text. A save is refused when the file's mtime changed on disk since the draft opened, so an external edit is not clobbered. Commit revisions are read-only.
- **Commit and push.** On `Working tree` the footer holds a commit message field (Enter commits) and a `Commit` button; the header carries a labelled `Fetch`, `Push`, and `Refresh` group. Failures — nothing staged, no upstream, rejected push — appear in a notice strip under the header with Git's own message. Fetch, add, reset, commit, push, and merge each reload the pane on success.
- **Chat.** The right pane is the shipped Conversation body: messages and composer render as they do outside the split. Because the split owns the shell, it draws its own View tab row above the body, listing every `conversation.view` registration (Chat, Trajectory, Flow) and opening Chat first; the tab it picks is passed to the embedded body as a View override instead of the Session's stored preference.
- **Narrow frames.** Below 900 px of center width the repository pane hides and the chat keeps the room.
- **Safety.** `GET` on `/dsh-enhance/git` reads; `POST` stages, unstages, commits, fetches, pushes, merges, or writes one file. Every requested path resolves under the repository root and is refused when a symlink leaves it; revisions must be `current` or a hex object id. Writes run `git` without a shell, with no user-supplied flags; the commit message (non-empty, at most 2000 characters) and the edited file body (at most 512 KB, only when its mtime still matches the open draft) are the free text, and merge takes a ref name already read from the repository. A merge can conflict and leave the working tree in the merging state, so it is never undoable from the pane. The route is bound to `127.0.0.1` like the terminal route and has no authentication, so any local process can commit or push in the focused repository. `git commit` and `git merge` run the repository's own hooks, so a hostile repository can execute code when you press Commit or Merge.

## Slash command

`/enhance` is a Host command with a client-side subcommand picker.

- Bare `/enhance` (menu pick or Enter) opens a popup with **New terminal**, **Editor**, **Review**, **Status**, and **Config**. New terminal opens a shell tab in the global bar; Editor and Review open their right-sidebar tabs; Status and Config run on the Host.
- Typed `/enhance <sub>` skips the popup and goes straight to the Host handler:

| Subcommand | Effect |
|---|---|
| `status` | ttyd path, terminal count, available editors |
| `terminal [shell]` | starts a terminal, returns its URL |
| `editor [id]` | starts an editor, returns its URL or desktop-open note |
| `review` | points at the right-sidebar Review tab |
| `stop <terminal\|editor> <id>` | stops that process |
| `config` | prints the plugin configuration |

The Host half registers the command only when a command registry is mounted, so a headless composition still loads the plugin. The client half decorates the Host row; it never manufactures one.

## Development

Source is TypeScript in `src/`. Build both halves with Vite:

```sh
npm install
npm run build
```

Outputs: `dist/client.js` (browser module) and `dist/index.js` (Host half). `npm run typecheck` checks types.

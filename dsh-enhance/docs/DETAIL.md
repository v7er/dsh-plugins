# dsh-enhance

Eight additions to the Web/Desktop client:

1. **Global bar** — a bottom bar with persistent multi-shell terminals and a two-pane split. It stays mounted across sessions.
2. **Status bar** — a Neovim-style session line above the global bar, with configurable segments.
3. **Workspace browser with icons and badges** — replaces the shipped `sidebar.workspaces` browser with a compact list that reads `badges.json`. The focused session and its workspace are highlighted.
4. **Virtual groups** — group workspaces under named folders from `groups.json`.
5. **Editor tabs** — tabs beside the Git split's Code tab that run Neovim through `ttyd`, or embed a web/native editor.
6. **Git split** — when the Session folder is inside a Git repository, the conversation splits into a horizontal commit timeline with branch lanes, staged and working files, and diff on the left and the chat on the right. Files can be staged and unstaged, a commit message can be committed and pushed, a branch tip can be merged or its hash copied from the pane, and the header can fetch from the remote.

7. **Command palette** — `Cmd+K` opens a searchable list of recent sessions, workspaces, global panels, and actions: new chat, new terminal, both sidebars, the composer, and Voicing AI. It uses `cmdk` for filtering and listbox keys.

8. **Issues** — a permanent **Issues** tab beside the Git split's **Code** tab manages git-bug issues in the focused repository, as a kanban board or a list. If the repository has no git-bug identity, the Host creates one from the repository's `user.name` and `user.email`.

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
    "right": ["status", "running", "time"]
  },
  "virtualGroups": true,
  "splitPanes": true,
  "rightbar": true,
  "flow": true,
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
- `gitSplit: false` → the conversation keeps its normal single-pane layout in every folder.

Reload the page after changing a switch.

## Right sidebar guide

The right sidebar's Start guide shows **Files** only. The built-in browser and terminal tiles and the pin/More tools menu are hidden by a scoped stylesheet in `src/client.ts`; the underlying tabs, and the shortcuts that open them, still exist.

## Command palette

- `Cmd+K` (Desktop) opens it; arrows move, Enter runs, Escape closes.
- The command is `dsh-enhance.palette` in **Settings → Shortcuts**, so it can be rebound. Its shipped default is `Cmd+Shift+P`; on this profile the device keybindings file assigns `Cmd+K` to the palette and moves the host's *Search sessions* to `Cmd+Shift+K`.
- Results cover three groups: actions, registered global panels (read from `sidebar.panellist`), and recent sessions and workspaces.
- The peek is an overlay, not a panel: nothing about the conversation, selection, or layout changes when it closes without a selection.

## Status bar

- Sits above the global bar, full width, one line.
- Shows the focused session, its working directory, its status, and when it last changed.
- Segments are data. `statusbarSegments` maps each section to an ordered list of ids:
  - `session` — session title.
  - `cwd` — session working directory, a link that reveals the folder in the file manager.
  - `workspace` — workspace title or path.
  - `status` — running, waiting, done, or idle.
  - `running` — total number of sessions running, across all workspaces.
  - `jobs` — background jobs across every session and workspace. Clicking opens a body-portaled popover with the live count, a chevron per row that expands its retained output, and a two-press Stop control.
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

Group rows render above ungrouped workspaces, with an icon, title, and member count. Members indent under the group and are always visible. The header's `+` creates an empty group (it asks for a name and saves it to `groups.json`). A group's `+` opens a menu of ungrouped workspaces plus **Add folder…**, so a new group can be filled without editing the file. Empty groups stay visible. A group's `⋯` opens **Change icon**, the same Lucide grid plus **Upload logo…**; `icon` and `logo` are written to `groups.json`.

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
- `logo` is set by **Change icon → Upload logo…**, not by hand. PNG, JPEG, WebP, GIF, or SVG under 2 MB; the file lands in `logos/` and the entry stores its URL. Picking a Lucide icon clears the logo.
- The current workspace's logo also sits left of the composer card, absolute and outside the card. It hides while the conversation column is too narrow to keep it clear of the card.
- `shadowBrowser: false` disables the replacement and restores the shipped browser without uninstalling.

## Model pins

**Settings → Model pins** lists every model every provider offers. Checking a model pins it; pinned models sort first inside their own provider group in the composer picker and `/model`, and the rest keep their adapter order. The choice lives in `config.json` under `pinnedModels` as `provider/model` keys and is capped at 200. The Host wraps the LLM registry's `listModels` and restores it on unload; changing a pin pushes `llm/models-updated` so open pickers refresh.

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

The replacement keeps workspace rows, new session, rename, delete, add by folder picker, search, and session rows. Click a workspace's folder icon or name to expand or collapse its sessions; an expanded folder is green. The header's `⊟` collapses every workspace except those with a running session. The header's `+` creates an empty group; the folder picker lives under each group's `+` menu. Each workspace row shows only `+` (new session) and `⋯` (more). More opens **Focus**, Change icon, Move to group, Remove from group (when grouped), Rename, **Clear all sessions**, and Delete. Clear all sessions archives every non-running session in that workspace after confirmation; running sessions stay. A group's `⋯` menu has the same action and clears every non-running session across all workspaces in that group. Files and session logs stay. Focusing hides every other workspace and group and shows only the chosen workspace, with its sessions; its menu item then says **Unfocus**. Unfocus, the header `×`, and Escape show everything again and restore the previous search and collapse state. Focus is in memory only, so reload resets it. Each session row shows a trash icon on hover: it archives the session, which is DSH's only removal (the log is kept). A session with running work asks before stopping it. Change icon opens a Lucide icon grid and saves the choice to `badges.json`. It does **not** keep drag reordering, fork, pin, content search, or the session context menu. Those remain in the shipped browser, which returns when `shadowBrowser` is false or when the replacement throws.

A plugin cannot rewrite itself after a DSH upgrade. The replacement has an error boundary that disposes it and restores the shipped browser on a render failure; it does not auto-update its own code.

## Editor tabs (Git split)

The Git split's header has an **Editor** button. It opens a menu of discovered editors with their icons. Picking one starts it (unless it already runs) and adds a closable tab next to the permanent **Code** tab. The Code tab is the Git workbench and cannot close. Editor tabs keep their iframe mounted when inactive, so a `ttyd` session survives tab switches. The tab strip and the editor cover only the left pane; the conversation stays on the right.

### Discovery

At load the Host scans for these and lists every one it finds:

| Editor | How it runs | Needs |
|---|---|---|
| Neovim | `ttyd` running `nvim` | `ttyd`, `nvim` |
| VS Code | `code serve-web` behind a loopback proxy | VS Code CLI |

Neovim loads your normal config: it runs with your `HOME`, `PATH` (Homebrew included), `TERM=xterm-256color` and `COLORTERM=truecolor`, so `~/.config/nvim`, plugins, LSP and clipboard behave as in a local terminal.

VS Code's web server sends `X-Frame-Options` and `frame-ancestors`, so the tab reaches it through a loopback proxy that strips those headers and carries the WebSocket. The first start downloads the VS Code web server once.

A desktop-only editor has no web UI to embed. Point a `novnc` entry at a VNC desktop that serves noVNC.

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
- A native macOS app is not isolatable: macOS Screen Sharing streams the whole desktop, not one window. A VNC server alone does not isolate an app.
- For an isolated GUI editor, run it in a Linux desktop container that serves noVNC, then point a `novnc` entry at it:

```sh
docker run -d -p 6080:6080 \
  -v "$HOME/Projects:/workspace" \
  -e AUTOCONNECT=true \
  --name dsh-ide \
  theasp/novnc:latest
```

That image serves noVNC at `http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=scale` with a minimal Xfce desktop. Install Sublime Text or Zed inside it (`docker exec`), then open the URL from the picker.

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
- **Diff.** The right column renders the selected file's unified diff in `git diff` form: one line-number gutter (new line, or old line for a deletion), a `+`/`-`/space marker, tinted green and red rows with a 3 px edge, and a tinted number gutter. The `File` tab shows the whole file instead; an untracked file opens there directly. Diffs cap at 512 KB, display at 2500 rows, and say when either limit was hit. Binary and oversized files are named, not dumped.
- **Syntax highlighting.** Shiki 4.6.1 colours the `File` tab and both sides of the diff. The CSS-variables theme reads the host's `--shiki-*` palette, so it follows the light and dark app themes; the language comes from the file name or extension, with every language Shiki bundles available, and unknown types stay plain. The diff highlights the old and new sides separately so multi-line strings and comments keep their context. Highlighting is skipped above 200 KB and past the 2500 displayed diff rows.
- **View and edit.** On the working tree, view and edit render in one shell: a 44 px line-number gutter beside a code surface, plus a bottom control bar that never overlays the text. The bar carries a `Wrap` / `No wrap` toggle that switches soft wrapping on the code surface and the editor; the gutter keeps one row per source line, so wrapped rows no longer line up with their numbers. View shows Shiki-coloured code and carries `Edit`; edit swaps only the bar to `Undo` / `Redo` / `Cancel` / `Save` and turns the same surface into a plain-textarea editor. In edit, gutter lines with no match left in the original take the added-line colour, and scroll stays synced. Undo history keeps the last 200 drafts and also answers Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z, and Cmd/Ctrl+Y. `Save` (or Cmd/Ctrl+S) writes the file back, `Cancel` drops the draft, and changing file or revision asks before discarding unsaved text. A save is refused when the file's mtime changed on disk since the draft opened, so an external edit is not clobbered. Commit revisions are read-only.
- **Commit and push.** On `Working tree` the footer holds a commit message field (Enter commits) and a `Commit` button; the header carries a labelled `Fetch`, `Push`, and `Refresh` group. A push on a branch with no upstream is a warning, not a failure: the notice strip says so and offers `Set upstream and push`, which runs `git push --set-upstream origin <branch>`. Other failures — nothing staged, rejected push — appear in the notice strip with Git's own message. Fetch, add, reset, commit, push, and merge each reload the pane on success.
- **Issues.** A permanent **Issues** tab sits beside **Code**; like Code, it has no close control. The backlog fills the top and opens in **List**: one row per issue with its status word, short id, title, author, and its agent badge. One header button switches to **Kanban**: Open and Closed columns with a card per issue, and dragging a card to the other column closes or reopens it. A cycle filter beside it narrows either view to one cycle. A click opens the issue in a right-hand pane: the title, status, author, labels, and comments, with **Edit** on the title and on each comment, an add-label field that suggests every label already used, remove controls on non-cycle labels, an **Add comment** field, and **Close issue** / **Reopen issue**. The bottom is a composer: the first line is the title, the remaining lines are the description, a cycle picker, and **Create issue** (or Cmd/Ctrl+Enter), which files it and clears the field. Loads when the tab first shows; a header button refreshes.
- **Agent runs.** **Start AI** on an issue creates `.worktrees/issue-<short>` on branch `issue-<short>`, creates a Harness session there, and prompts it with the issue title and comments. The badge reads **Working** while the turn runs, **Review** when it ends with a clean worktree and a new commit, and **Blocked** with the reason when it ends dirty or without a commit; the pane polls every 5 s while anything is working. **Open session** jumps to that Session, and **Run AI again** reuses the same session and worktree. `.worktrees/` is added to `.git/info/exclude`. Merging the branch back is left to you: nothing is pushed or merged automatically.
- **Cycle label.** git-bug has no custom fields, so the cycle is a label: `cycle:<name>`. The composer lists every cycle found on the issues and offers **New cycle…** with a free name (letters, digits, `.`, `_`, `-`); the chosen cycle becomes the new issue's label. Adding a cycle label to an existing issue replaces its previous cycle, and the Host adds the current month (`cycle:<year>-<month>`) to any issue that has no cycle label when the list is read. Cycle chips therefore have no remove control — the next read would restore one. Labels are plain git-bug labels, so `git bug` sees them too.
- **Chat.** The right pane is the shipped Conversation body: messages and composer render as they do outside the split. Because the split owns the shell, it draws its own View tab row above the body, listing every `conversation.view` registration (Chat, Trajectory, Flow) and opening Chat first; the tab it picks is passed to the embedded body as a View override instead of the Session's stored preference.
- **Narrow frames.** Below 900 px of center width the repository pane hides and the chat keeps the room.
- **Safety.** `GET` on `/dsh-enhance/git` reads; `POST` stages, unstages, commits, fetches, pushes, merges, or writes one file. Every requested path resolves under the repository root and is refused when a symlink leaves it; revisions must be `current` or a hex object id. Writes run `git` without a shell, with no user-supplied flags; the commit message (non-empty, at most 2000 characters) and the edited file body (at most 512 KB, only when its mtime still matches the open draft) are the free text, and merge takes a ref name already read from the repository. `/dsh-enhance/issues` is narrower: the issue id must be hex, the status is `open` or `closed`, and the title (at most 200 characters) and message (at most 100 000 characters) are the only free text; `git-bug` always runs with `--non-interactive`, so it never opens an editor. A merge can conflict and leave the working tree in the merging state, so it is never undoable from the pane. The route is bound to `127.0.0.1` like the terminal route and has no authentication, so any local process can commit or push in the focused repository. `git commit` and `git merge` run the repository's own hooks, so a hostile repository can execute code when you press Commit or Merge.

## Slash command

`/enhance` is a Host command with a client-side subcommand picker.

- Bare `/enhance` (menu pick or Enter) opens a popup with **New terminal**, **Status**, and **Config**. New terminal opens a shell tab in the global bar; Status and Config run on the Host. `/enhance editor [id]` still starts an editor process from the typed form.
- Typed `/enhance <sub>` skips the popup and goes straight to the Host handler:

| Subcommand | Effect |
|---|---|
| `status` | ttyd path, terminal count, available editors |
| `terminal [shell]` | starts a terminal, returns its URL |
| `editor [id]` | starts an editor, returns its URL or desktop-open note |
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

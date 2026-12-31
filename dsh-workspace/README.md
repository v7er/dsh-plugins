# dsh-workspace

Git split, editor tabs, and a git-bug issue board in one self-contained plugin.

## Parts

- **Git split** (`src/git-view.ts`) — shadows `main.conversation` while the focused Session folder is inside a Git repository. Commit timeline with a taller, thicker lane graph, changed files, diff/file tabs with Shiki, stage/unstage/commit/push/fetch/rebase/merge, file edit, and the permanent **Issues** tab. Selecting a commit dims graph lines that are not on its history path.
- **Editor tabs** — beside the Code tab, Neovim through ttyd or VS Code through a loopback proxy. Editors and their commands live in `config.json` under `editors`.
- **Issues tab** — git-bug issues for the focused repository: list/kanban, labels, cycles as `cycle:<name>`, comments, and **Start AI**, which creates `.worktrees/issue-<short>` on `issue-<short>` and starts a Session there.
- **Board** (`src/board-host.ts`, `src/board-client.ts`) — the dsh-linear board UI on a git-bug data source: Review / Queue / Done / Archive, cycles, turns, per-task worktrees, review diffs, and the `workspace_task` agent tool.

An uploaded dsh-enhance workspace logo also renders in the Git split header and the board top bar (board: only when one workspace is selected, or the board has one).

## Data

- One board lists every scanned repository. Each workspace row's `path` is the repository; one git-bug store per repository.
- `cycle:<name>`, `points:<n>`, `milestone:<x>` are git-bug labels, so `git bug` sees the same values. Nothing else is invented: title, body, comments, labels and open/closed status come from git-bug.
- Tasks and turns live in `board.db` (SQLite). Settings live in `board.json`; both sit beside the plugin and are gitignored.

## Routes

| Route | Purpose |
|---|---|
| `GET /dsh-workspace/git?op=repo\|changes\|diff\|grep\|file\|watch&cwd=` | repository reads |
| `POST /dsh-workspace/git?op=stage\|unstage\|write\|commit\|push\|fetch\|rebase\|merge&cwd=` | working-tree writes |
| `GET\|POST /dsh-workspace/issues` | git-bug issues, comments, labels, status, Start AI |
| `GET\|POST /dsh-workspace/editors` | editor availability and launch |
| `GET\|POST /dsh-workspace/config` | plugin settings |
| `GET /dsh-workspace/board/board` | board snapshot |
| `POST /dsh-workspace/board/act` | every board action |
| `GET /dsh-workspace/board/connect` | repositories and viewer |
| `GET /dsh-workspace/board/diff?taskId=` | review diff |
| `GET /dsh-workspace/board/events` | board changes (SSE) |

## Setup

1. Restart the app after enabling the plugin: Host modules are not watched.
2. Open the board and press **Scan all workspaces**. Every git repository under a Desktop workspace lands on the single board and its git-bug issues are imported.
3. Open a Session in a Git repository: the conversation splits and the Issues tab uses the same repository.

## Verify

```bash
cd /Users/tuevo/.dsh/plugins/dsh-workspace
npx tsc --noEmit
npm run build
npm test
```

`board-host.ts` and `board-client.ts` are verbatim ports of dsh-linear and carry `@ts-nocheck` until their Linear-shaped types are tightened.

# Fashlight board

A self-contained task board — projects, cycles, issues — plus one agent session per issue.
There is no remote tracker and no API key: every row lives in `fashlight.db` beside the plugin.

## What it owns

- **Boards** — a named set of git workspaces, stored in `config.json`. A board is the top-level scope: issues, cycles, and projects carry its `board_id`.
- **Workspaces** — a directory plus an optional base branch. The Host runs one turn per worktree inside it. Workspaces are not tied to a project; an issue picks its workspace when created.
- **Projects** — local grouping rows (`projects` table). Create, rename, describe, and remove them in Settings. Removing a project keeps its issues and clears their `project_id`.
- **Cycles** — local rows with a name and a start/end window. A cycle starts on its first turn; there is no manual start. The cycle filter shows the cycle in progress and the next one.
- **Issues** — the `tasks` table. The board calls them issues in the UI; the internal name stays `tasks`. Each issue has an identifier (`F-1`, `F-2`, …), title, description, labels, points, priority, project, cycle, and workspace.

## Workflow

- **Create** — New issue asks for title, description, workspace, project, cycle, and milestone. A new issue enters `pending_approval`.
- **Approval gate** — Review › **Approve to work** moves an issue to Queue. Approval never starts work.
- **Queue and turns** — drag queued issues into the turn box, then **Start working**. One turn runs in one worktree and one branch; the bundle runs in sequence. Pause and resume act on the turn, not the running issue.
- **Review** — a turn-ending commit is auto-submitted when clean. Review shows the diff, changed files, the transcript, and Approve / Reject / Mark reviewed / Archive. Reject sends the same session a fix prompt.
- **Archive** — approved issues move to Done, then to Archive. Archiving keeps the row and takes the issue off the board.

## Data

SQLite (`fashlight.db`, override with `DSH_FASHLIGHT_DB` for tests):

| Table | Holds |
| --- | --- |
| `projects` | id, board_id, name, description |
| `tasks` | the issues, plus git fields (`branch`, `base_sha`, `commit_hash`, `diff_stat`, review state) |
| `cycles` | name, window, git state (`branch`, `worktree_path`, `base_sha`) |
| `turns` | one worktree per turn with its note and state |
| `milestones` | optional issue grouping from older data |
| `meta` | identifier counter |

`config.json` holds `boards` (with their workspaces) and `promptTemplate`. Bad values are rejected by `normalizeConfig` instead of being stored.

## Routes

| Route | Purpose |
| --- | --- |
| `GET /dsh-fashlight/board` | every row plus boards, projects, and config |
| `GET /dsh-fashlight/events` | server-sent events; every write pushes `changed` |
| `GET /dsh-fashlight/diff?taskId=…` | the issue's commit diff |
| `POST /dsh-fashlight/act` | every mutation: `createTask`, `move`, `createProject`, `createCycle`, `startWorking`, `approve`, `reject`, … |

The tool `fashlight_task` lets the agent report `submit`, `note`, or `blocked` for the issue linked to its session. The slash command is `/fashlight` with `status`, `projects`, `issues [status]`, `start <id>`, `done <id>`.

## Differences from dsh-linear

Same board, cycle, turn, and review machinery. Removed: Linear connections, API keys, GraphQL sync, polling. Added: local `projects` CRUD, local `createCycle`, and identifiers assigned on create.

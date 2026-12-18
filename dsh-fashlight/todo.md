# dsh-fashlight — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `docs/DETAIL.md` and the host source.

## Domains

- Boards and workspaces.
- Projects.
- Cycles.
- Issue workflow: approval, queue, turns, review, archive.
- Agent handoff per issue.

## Modules

- `index.ts` (TS) — Host: SQLite schema, board, turns, worktrees, routes, tool, command.
- `client.js` (JS) — client board UI.

## ✅ Done

- Self-contained SQLite board: `projects`, `tasks`, `cycles`, `turns`, `milestones`, `meta`.
- Boards with named git workspaces, stored in `config.json`.
- Workspaces with optional base branch; one turn per worktree.
- Local projects CRUD (create, rename, describe, remove while keeping tasks).
- Local cycles with start/end window; a cycle starts on its first turn.
- Issues with `F-<n>` identifiers, labels, points, priority, project, cycle, workspace.
- Workflow: create, approval gate, queue, turn box, start/pause/resume.
- Review with diff, changed files, transcript, Approve / Reject / Mark reviewed / Archive.
- Auto-submit of a clean turn-ending commit; reject sends a fix prompt to the same session.
- Routes (`/board`, `/events`, `/diff`, `/act`), `fashlight_task` tool and `/fashlight` command.

## ⏳ Waiting

- Decide whether parallel turns (and a merge queue) are needed; today one turn is in flight per cycle.
- Decide whether milestones get a board UI or the legacy `milestones` table is dropped.

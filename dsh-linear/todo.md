# dsh-linear — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `docs/DETAIL.md` and the host source.

## Domains

- Connections and boards.
- Linear sync.
- Issue workflow: approval, queue, turns, review, archive.
- Cycles and milestones.
- Agent handoff and session preview.
- Settings.

## Modules

- `index.ts` (TS) — Host: SQLite board, Linear GraphQL client, git worktrees, routes, tool, command.
- `client.js` (JS) — client board, review and settings UI.

## ✅ Done

- Connections with per-connection credential-store keys; boards bound to one connection.
- Workspace links with project id, optional base branch and Linear labels.
- Incremental sync every `pollIntervalMs`, force sync without duplicates, first-read import as backlog.
- Workspace auto-assignment by label and by word score, overridable until the task joins a turn.
- Cycles with auto-start on the first turn, local edit plus `cycleUpdate`, milestones, cycle filter.
- Inline edit of cycle, points and milestone, pushed with `issueUpdate`.
- Approval gate, Queue, turn box, Pause/Resume, Back to review.
- Review with diff modal, changed files, Approve / Reject / Mark reviewed / Archive.
- Turn notes and turn finish (branch pointer plus manual merge instructions, no auto-merge).
- Session status, session transcript preview, auto-submit fallback, blocked handling.
- Close cycle and merge cycle with the base-branch safety checks.
- Settings modal: connections and boards, workspaces, general settings, legacy config migration.
- Agent tool `linear_task` (`submit`, `status`, `blocked`, `note`).
- `/linear` command with `status`, `sync`, `tasks`, `start`, `done`.

## ⏳ Waiting

- Decide whether to build parallel turns with a merge queue; the current version runs one turn per cycle.
- Decide whether Linear webhooks replace polling, removing the up-to-one-interval delay.
- Decide how to represent Linear's missing "in review" state; it is local today.

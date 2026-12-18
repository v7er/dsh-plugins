# dsh-ai-assistant — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `docs/DETAIL.md` and the source.

## Domains

- Launcher and chatbox.
- Scheduled check-ins.
- Local files and agent tools.

## Modules

- `index.ts` (TS) — Host: state, routes, scheduler wiring, tools.
- `client.js` (JS) — client launcher, window, composer.

## ✅ Done

- Assistant launcher above the Voicing launcher, with an unread dot.
- Floating chatbox: header, message log, status row and composer; times under messages.
- Asynchronous replies: a user message waits for the next check-in.
- **Wake now** runs the next check-in immediately through `schedule.run`.
- Status dot and footer: Available, Queued, Working, Off, Offline plus next check-in time.
- **Start check-ins** arms three weekday schedules (09:00, 14:00, 17:30 local), idempotently.
- **Tasks** editor for `TASKS.md`; saved text is read at the next wake-up.
- Tools `assistant_post` and `assistant_tasks`.
- Files `PM.md`, `TASKS.md` and `chat.jsonl` (last 500 messages) under `~/.dsh/ai-assistant/`.
- Routes `state`, `send`, `tasks`, `arm`, `wake`, `clear`.

## ⏳ Waiting

- Decide the catch-up policy for a missed check-in: the Host must be awake at the time and only the latest missed occurrence is delivered after a restart.
- Decide whether a deleted check-in conversation should recreate its slot automatically; today delivery to it ends.

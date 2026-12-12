# AI Assistant

A teammate that does not run while it waits. A schedule wakes it, it reads the project notes and the chat, decides whether to say anything, then sleeps again.

## What it does

- **Launcher** — an *Assistant* pill stacked just above the Voicing launcher in the bottom-right. A dot appears when the assistant wrote something you have not opened yet.
- **Chatbox** — a floating window with the same shape as the Voicing window: header, scrolling message log, status row, and a composer. Your messages sit on the right in a tinted bubble, the assistant's on the left. Times are shown under each message.
- **Asynchronous by design** — a message you type is appended to the shared log and answered at the next check-in, not immediately. The composer says so after you send.
- **Wake now** — runs the next check-in task immediately through `schedule.run`, without waiting for its time or consuming the scheduled occurrence. Use it to see the teammate work now.
- **Status dot** — green *Available* when the check-ins are armed and nothing is waiting, amber *Queued* when your last message has not been read by a delivery yet, blue pulsing *Working* while a check-in runs, grey *Off* before the check-ins are started, red *Offline* when the service cannot be reached. The footer repeats the word beside the next check-in time.
- **Check-ins** — the empty window offers **Start check-ins**, which arms three weekday schedules through the Host scheduler: Morning 09:00, Midday 14:00, Evening 17:30 in your local time zone. Arming is idempotent: existing tasks with the same titles are reused, so pressing it twice does not duplicate them.
- **Tasks** — the **Tasks** button opens TASKS.md in a text area. Save writes it back; the next wake-up reads it.
- **Two tools** — `assistant_post` appends one message to the same log the window reads; `assistant_tasks` rewrites TASKS.md so a check-in can update the plan without touching the filesystem sandbox.

## Files

Everything lives in `~/.dsh/ai-assistant/` (`$DSH_HOME/ai-assistant` when set):

| File | Meaning |
| --- | --- |
| `PM.md` | The job description, seeded on first load. Edit it to change the teammate's voice and rules. |
| `TASKS.md` | Goals, tasks, deadlines. Seeded empty; the assistant may update it. |
| `chat.jsonl` | One JSON object per message: `{ id, role, text, at }`. Last 500 kept. |

## How a wake-up runs

1. The Host scheduler delivers the check-in prompt into a conversation reserved for that slot (a `new_once` target); each of the three slots keeps its own, and all three read the same log.
2. That agent reads `TASKS.md`, `chat.jsonl`, and `PM.md`, and calls `assistant_tasks` when the chat changed the plan.
3. It calls `assistant_post` with a short message, or answers `SILENT` and posts nothing.
4. The window polls `/dsh-ai-assistant/state`, so the message appears without a reload.
5. A reply you type lands in `chat.jsonl` before the next wake-up.

## Routes

- `GET /dsh-ai-assistant/state` — messages, TASKS.md, armed flag, next occurrence.
- `POST /dsh-ai-assistant/send` — `{ text }`, appends a user message.
- `POST /dsh-ai-assistant/tasks` — `{ tasks }`, overwrites TASKS.md.
- `POST /dsh-ai-assistant/arm` — creates any missing check-in tasks.
- `POST /dsh-ai-assistant/wake` — delivers the next check-in task now.
- `POST /dsh-ai-assistant/clear` — empties the chat log.

## Limits

- The Host must be running at check-in time; a laptop asleep at 09:00 skips that occurrence.
- Only the latest missed occurrence is delivered after a restart.
- Each check-in slot creates one conversation reused for its later check-ins. Deleting that conversation in the app ends delivery to it; the schedule task itself stays until removed from Automation tasks.
- The chatbox does not stream a live model turn; every assistant line comes from a scheduled wake-up or from the agent calling `assistant_post` in any conversation.

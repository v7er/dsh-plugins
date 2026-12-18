# dsh-inbox — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `docs/DETAIL.md` and the host source.

## Domains

- Message delivery from other plugins.
- Inbox panel and per-message actions.

## Modules

- `index.ts` (TS) — Host: `inbox` service, JSON store, routes, command.
- `client.js` (JS) — client panel and sidebar entry.

## ✅ Done

- Sidebar panel entry above Plugins, with an icon-only collapsed rail.
- Main-area Inbox view: newest first, unread count, mark all read, per-row dismiss.
- Actions on messages: plain buttons and select-plus-confirm choices.
- Durable list in `inbox.json`, capped at 200; dismiss removes, read keeps.
- Host `inbox` service (`send`, `onAction`) for other plugins.
- Routes `GET /dsh-inbox/list` and `POST /dsh-inbox/act`.
- `/inbox` slash command with `list`, `read <id|all>`, `dismiss <id>`.

## ⏳ Waiting

- Decide whether the 5-second poll becomes a push channel (SSE) for lower latency.
- Decide whether action handlers should survive a Host restart instead of reporting "this message has no handler".

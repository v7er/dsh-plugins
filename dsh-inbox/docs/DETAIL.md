# Inbox

A sidebar entry above Plugins that lists messages other plugins send, with a full Inbox view in the main area.

## What it does

- **Sidebar entry** — a global panel row (`sidebar.panellist`, id `inbox`, order `-10`, before Plugins at `0`); the collapsed rail shows the icon alone.
- **Panel** — the main-area view lists every message, newest first, with the unread count, "Mark all read", and one dismiss button per row.
- **Actions** — a message may carry plain buttons, or a choice: a select plus a confirm button. The plugin that sent the message decides what each action does; the browser only posts the click.
- **Durable list** — messages live in `inbox.json` beside the plugin, capped at 200. Dismissing removes a message; marking read keeps it.

## Host service

Other plugins send through the `inbox` service:

```js
const inbox = ctx.get('inbox')
const id = inbox.send({
  title: 'ENG-42 · Fix login',
  body: 'Added to the dsh workspace.',
  kind: 'linear',
  source: 'dsh-linear',
  actions: [{ id: 'open', label: 'Open board' }],
})
inbox.onAction(id, async (actionId, value) => {
  // Do the work. A thrown error is shown in the panel.
})
```

A choice message passes `options: [{ value, label }]` and `confirmLabel`; its handler receives `actionId === 'choose'` and the selected value.

## HTTP routes

The browser half reads and acts through two same-origin routes:

| Route | Method | Body |
|---|---|---|
| `/dsh-inbox/list` | GET | — |
| `/dsh-inbox/act` | POST | `{ op: 'read' \| 'readAll' \| 'dismiss', id }` or `{ id, actionId, value }` |

## Limitations

- The browser polls every 5 seconds; there is no push channel.
- A handler is registered in memory by the sending plugin. After a Host restart, a message whose plugin did not re-register its handler reports `this message has no handler` instead of acting.
- The list is a single JSON file, not a database. It is not meant for high volume.

## Slash command

`/inbox` reads the list from the composer:

| Subcommand | Effect |
|---|---|
| `list` (default) | unread count plus the first 10 titles |
| `read <id>` | marks one message read |
| `read all` | marks every message read |
| `dismiss <id>` | removes one message |

The Host registers it only when a command registry is mounted.

# Obsidian

Open Obsidian from the left sidebar, right after Linear, and embed a web vault in the right sidebar.

## What it does

- **Sidebar entry** — an Obsidian icon in the global panel list, order 25, so it sits directly after Linear (order 20). Selecting it opens the Obsidian panel.
- **Desktop launch** — opening the panel posts to the Host, which runs `open "obsidian://open?vault=<name>"` (or `open -a Obsidian` when no vault is known). Nothing is spawned when Obsidian is missing; the panel says so.
- **Vaults** — the Host reads `~/Library/Application Support/obsidian/obsidian.json`, so the panel knows every vault and defaults to the most recently opened one. `config.json` `vault` pins a different one.
- **Right sidebar tab** — the right sidebar's add menu lists **Obsidian** (guide order 30). Its tab shows the same panel, with the app's keyboard and focus behaviour unchanged.
- **Web vault** — set `config.json` `url` to a rendered vault (Obsidian Publish, a static Quartz site, or a self-hosted web vault). The panel and the tab then embed that URL in an iframe, with **Open on desktop** and **Open in browser** beside it. A site that sends `X-Frame-Options` will refuse the frame; the browser link still works.
- **Slash command** — `/obsidiant status` lists the app, vault names, the active vault, and the mode. `/obsidiant open [vault]` opens the app on that vault.

## Why not a live embed of the desktop app

Obsidian is a native Electron app with no web UI. It cannot be iframed. The two honest options are the desktop launch this plugin does by default, or streaming a virtual display through noVNC, which needs Xvfb, x11vnc and websockify and makes every keystroke lag. The configured `url` covers the real embed case when a web-rendered vault exists.

## Config

`config.json`, beside the Host entry:

```json
{
  "vault": "",
  "url": ""
}
```

- `vault` — vault name (folder name) to open. Empty uses the most recently opened vault.
- `url` — web vault to embed instead of launching the desktop app.

## Routes

- `GET /dsh-obsidiant/status` → `{ app, vaults: [{ name, path }], vault, url }`
- `POST /dsh-obsidiant/open` → `{ ok: true }`; body `{ vault?: string }`

The open route validates the requested vault against the discovered list before launching, so a request cannot ask `open` to run anything else.

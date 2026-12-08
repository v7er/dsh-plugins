# Obsidian

Obsidian runs in a Linux container on this Mac and streams into the right sidebar through noVNC. The desktop app is never launched.

## What it does

- **Sidebar entry** — an Obsidian icon in the global panel list, order 25, directly after Linear (order 20). Selecting it starts the stream if it is not up and shows the pane; the right sidebar tab starts it the same way.
- **Right sidebar tab** — the right sidebar's add menu lists **Obsidian** (guide order 30). The tab hosts the same stream in an iframe.
- **Container** — `dsh-obsidian:1.15.1` runs Debian, Xvfb at 900×1100, x11vnc on the container loopback, noVNC on port 6080, and the Obsidian arm64 build. Only `127.0.0.1:6080` is published.
- **Vault** — the most recently opened vault from `~/Library/Application Support/obsidian/obsidian.json` (or `config.json` `vault`) is bind-mounted read-write at `/vault/<name>` and registered for Obsidian at container start, so the app opens it instead of the first-run chooser. Container files are written as your Mac user.
- **State** — the app's config lives in `dsh-obsidiant/.data`, bind-mounted at `/data`. Stopping keeps it; `docker rm dsh-obsidiant` resets it.
- **Slash command** — `/obsidiant status`, `/obsidiant start`, `/obsidiant stop`.

## Build the image once

```bash
cd /Users/tuevo/.dsh/plugins/dsh-obsidiant/docker
docker build --platform linux/arm64 -t dsh-obsidian:1.15.1 .
```

The status card and the Host both name this command when the image is missing. Rebuild after changing `docker/Dockerfile`, `docker/entrypoint.sh`, or the Obsidian version.

## Why a container

Obsidian is a native Cocoa app on macOS; Xvfb hosts X11 programs only, so the Mac build cannot run inside noVNC. The Linux build in a container is the honest way to get Obsidian into a pane, and it keeps the Mac desktop untouched. A whole-desktop VNC into the Mac was the alternative: it needs Screen Sharing enabled and shows the entire desktop, not just Obsidian.

## Config

`config.json`, beside the Host entry:

```json
{
  "vault": "",
  "url": ""
}
```

- `vault` — vault name to open. Empty uses the most recently opened vault.
- `url` — optional `http(s)` web vault. When set, the pane embeds it instead of starting the container.

## Routes

- `GET /dsh-obsidiant/status` → `{ docker, image, running, mode, url, vault }`
- `POST /dsh-obsidiant/start` → `{ ok: true, url }`; starts or reuses the container and waits for port 6080
- `POST /dsh-obsidiant/stop` → `{ ok: true }`

## Limits

- Two Obsidian instances on one vault (the Mac app and this one) rewrite `.obsidian/workspace.json` independently; the last writer wins. Close one of them for heavy editing.
- Software rendering: fine for notes, not for large canvas views.
- The image is arm64-only because OrbStack on this Mac is arm64. An Intel Mac needs `linux/amd64` and the amd64 tarball.

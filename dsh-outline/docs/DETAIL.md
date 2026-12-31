# dsh-outline

Embeds a self-hosted [Outline](https://www.getoutline.com/) workspace in the DSH Web GUI and adds a small chat box inside the Outline tab.

## What it adds

- **Outline row in the left sidebar.** The row selects the `outline` main panel.
- **Persistent Outline webview.** The iframe lives in a `shell.overlay` entry, not in the main panel. The main panel only reserves its rectangle; the overlay reshapes the already-mounted iframe to fit. Selecting another panel hides the iframe with `display: none` without unmounting it, so Outline's current document, editing state, and SPA history survive navigation.
- **Outline chat inside the Outline tab.** The chat launcher and panel render inside the Outline panel rectangle, so they are visible only while that tab is selected.
- **Small chat engine with Outline tools.** The chat calls Outline's Streamable HTTP MCP server directly and exposes every tool that server lists, including document/collection reads, updates, deletion, attachments, and any plugin-provided tools. It also exposes `web_search` and `web_fetch` when `ctx.web` offers them. It does not create a DSH agent session or run the agent harness, so a reply stays quick. Chat state is persisted at `$DSH_HOME/dsh-outline/chat.json`.
- **Reload control.** A reload icon beside the chat button refreshes the Outline iframe. The chat also refreshes the iframe after a turn that changed Outline content.
- **Host slash command.** `/outline status`, `/outline chat <message>`, and `/outline clear`.

## Local Outline stack

`docker/compose.yml` starts Outline 1.13.0 with Postgres, Redis, and Caddy:

- Browser URL: `http://127.0.0.1:38433` (loopback only, non-default port).
- Backend services are not published; only Caddy's port is exposed.
- `docker/docker.env` is generated locally and gitignored. Copy `docker/docker.env.example` and set random `SECRET_KEY` and `UTILS_SECRET` values.
- Caddy serves as the frame origin. It strips `Content-Security-Policy` and `X-Frame-Options` from Outline responses. For non-`/mcp` requests it injects `Authorization: Bearer $OUTLINE_SESSION_TOKEN` so the embedded browser is signed in as the local admin without a login form. `/mcp` is left alone so the plugin can use the Outline API key.
- `OUTLINE_SESSION_TOKEN` is an Outline web session JWT for the admin. `docker/refresh-session.ts` mints a fresh 10-year token from the local `jwtSecret`, updates only that line in `docker.env`, and recreates only Caddy.

```bash
cd docker
cp docker.env.example docker.env
# edit SECRET_KEY, UTILS_SECRET
docker compose up -d
node --experimental-strip-types refresh-session.ts
```

Edit the Outline instance URL with the `url` plugin config below.

## Plugin config

Set fields on the plugin's row in the profile patch, or rely on defaults/env:

| Field | Default | Purpose |
| --- | --- | --- |
| `url` | `OUTLINE_URL` env, then `http://127.0.0.1:38433` | Outline base URL used for the iframe and `/mcp` |
| `apiKey` | `OUTLINE_API_KEY` env, then `.outline-key` in the plugin directory | Outline API key for MCP document tools |
| `apiKeyFile` | `.outline-key` | Path to the API key file when `apiKey` is omitted |
| `provider` / `model` | current `agentDefaultModel.currentSelection()` | Model used by the chat box |
| `systemPrompt` | built-in concise chat prompt | Optional prompt override |

Create the API key in Outline under Settings → API Keys. Save it to `.outline-key` (gitignored, mode 600). The browser route never returns the key.

Example profile patch:

```yaml
- id: dsh-outline
  name: '@local/dsh-outline'
  config:
    url: http://127.0.0.1:38433
```

## Routes

| Route | Method | Purpose |
| --- | --- | --- |
| `/dsh-outline/state` | GET | Outline URL, visible chat messages, readiness |
| `/dsh-outline/chat` | POST | Run one chat turn with `{ text }` and optional web tools |
| `/dsh-outline/clear` | POST | Clear the chat transcript |

POST routes require the `x-dsh-outline: 1` header and a same-origin request.

## Known limits

- The chat depends on the profile's LLM service, the default model, and the Outline API key. If any is missing, `/outline status` reports `not ready`.
- Web tools are exposed only when `ctx.web` provides `search` or `fetch`. Outline document tools still work without them.
- Outline tool access is only as broad as the API key's permissions; the plugin does not filter any tools the Outline MCP server returns.
- The Outline MCP server is called directly over HTTP. The plugin does not register it in the DSH MCP manager, so regular DSH agents do not automatically receive `mcp__outline__*` tools.
- The iframe points at Outline's real origin, so Outline's own login cookie still applies when a browser opens that URL directly. The Caddy `Authorization` header is the local auto-sign-in mechanism and is only appropriate for this loopback-only stack.
- Caddy overwrites `Authorization` on every non-`/mcp` Outline request with the local admin session. Do not expose port 38433 beyond loopback.
- The plugin's webview is an `iframe`. It relies on Caddy removing Outline's frame restrictions. A remote Outline URL must allow framing from the DSH origin; the bundled Caddy config only covers the local stack. On the Desktop build, a cross-origin iframe may need third-party cookies if you disable the Caddy auth header; the IPv4 loopback Web GUI is the tested path.
- The chat history shares one conversation and has no per-user isolation. It stores the model transcript (including reasoning/tool blocks needed for replay) and the visible messages.

## Verification

```bash
npx tsc --noEmit
npm run build
npm test
```

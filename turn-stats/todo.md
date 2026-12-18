# turn-stats — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `package.json`, `index.ts`, `client.js` and `locale/`.

## Domains

- Per-Turn usage record.
- Phase attribution and cost.
- Status bar and explanations.

## Modules

- `index.ts` (TS) — Host: fold session events into the `turnStats` wire view.
- `client.js` (JS) — status bar, record panel, Why and Ask AI.
- `locale/en.json`, `locale/zh.json` (JSON) — strings.

## ✅ Done

- Status bar under every finished reply: skill, tokens, context files, cost and phase split with cache hits.
- Phase attribution by the tools a Step called: think, plan, read, code, test, verify, run, delegate, other.
- Prompt-context growth against the previous Turn.
- Click for the full record; expand a phase for each tool and command with its own tokens, cost and duration.
- **Why so many tokens?** computes the reason a phase was expensive; **Ask AI** hands a compact prompt to the composer.
- Wire view `turnStats`, capped at 200 Turns, 120 calls per Turn and a 10-Turn per-call window.
- English and Chinese locale strings.

## ⏳ Waiting

- Decide whether the hard-coded `PRICE` table becomes provider-driven or user-configured pricing.
- Decide whether the retention caps (200 Turns, 120 calls, 10-Turn call window) should be configurable.

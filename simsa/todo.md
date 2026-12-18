# simsa — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `docs/DETAIL.md` and `index.js`.

## Domains

- Durable user memory.
- Prompt refinement gate.
- Cost and balance estimate.

## Modules

- `index.js` (JS) — Host: all three tools, the slash command and the JSONL store.

## ✅ Done

- `simsa_memory`: save, search, list, forget; lexical ranking by terms, tags, project, verification, importance and recency.
- `simsa_refine`: memory-backed brief (`Task`, `Project`, `Context`, `Acceptance`), gaps plus token and USD estimate.
- `simsa_costs`: run estimate plus DeepSeek balance when a key is configured.
- `/simsa` and `/s`: refine-and-submit, `show`, `compact`.
- File cap (`maxEntries`), value-first pruning, dedupe on compact.
- Configurable memory path, caps, snippet size, token defaults, prices and API key.
- System-prompt section that asks for `simsa_refine` before underspecified requests.

## ⏳ Waiting

- Decide whether search becomes semantic; today it is lexical and misses paraphrases.
- Decide the next slice: Linear or mobile notification (documented as not built).
- Decide when the full-file read needs an index (documented for roughly 10k entries).

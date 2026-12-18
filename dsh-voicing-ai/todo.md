# dsh-voicing-ai — todo

Legend: ✅ done · 🚧 WIP · ⏳ waiting on a decision

Status inferred from `docs/DETAIL.md` and the source.

## Domains

- Voice capture and transcript.
- Local model bridge (Ollama).
- Spoken replies.
- Floating window and status.

## Modules

- `index.ts` (TS) — Host: Ollama transcription, chat SSE, speech routes, command.
- `client.js` (JS) — client window, microphone, playback.

## ✅ Done

- Floating window beside the composer; collapse, close and reopen from the chip.
- Header status icons for Ollama and the microphone, speaker mute and clear.
- Hold Space (or the round button) to talk; ignored in text fields, collapsed window and with modifiers.
- Barge-in: Space during generation or speech stops playback and opens the microphone again.
- Live transcript on short phrase gaps via `/transcribe`.
- State strip: level wave, travelling dots, speaking wave.
- Noise-floor calibration with thresholds that reject room noise.
- Sentence-by-sentence speech through `/v1/audio/speech`; ears and mouth can be separate models.
- Typed fallback input; window history capped at 8 turns.
- SSE turn route plus `transcript`, `prompt`, `delta`, `done`, `error` events.
- `/voicing` command with `open` and `status`.

## ⏳ Waiting

- Decide whether long-answer quality needs a larger or cloud model; the local 2B audio model is weak at long reasoning.
- Decide whether speech-model selection (`phonon` vs the audio model voice) becomes a user-facing setting instead of config only.

# Voicing AI

A pinned window inside DeepSeek Harness that gives you a voice turn against a local audio model. Speech goes in, text streams back. Nothing leaves the machine.

## What it does

- **Window** — a floating panel in the bottom-right of the app. Collapse it to a title bar, or close it and reopen from the chip that replaces it.
- **Header status** — two icons carry the machine state and show their detail on hover or focus: the Ollama server (ready, model missing, unreachable) and the microphone (allowed, not asked, blocked, no device). A speaker button mutes replies and a Clear button empties the conversation.
- **Hold Space to talk** — press and hold Space, or hold the round microphone button. Words appear as you speak; releasing sends the turn. Space is ignored while you type in a field, when the window is collapsed, or combined with a modifier.
- **Interrupt** — pressing Space while the reply is still being generated or spoken stops it at once: playback ends, sentences already queued are dropped, and the turn stops generating. The partial reply stays in the transcript and the microphone opens immediately, so barge-in needs no second gesture.
- **Live transcript** — a quiet gap of about 0.65 s closes a phrase and sends it to `POST /dsh-voicing-ai/transcribe`, so the text paints while the key is still held.
- **State strip** — the line above the input animates: a level-reactive wave while you hold, three travelling dots while the reply is pending, a wave again while the reply is spoken.
- **Bubbles** — your words sit on the right in a tinted bubble, the assistant's on the left on the plain surface. A live line is dashed. The transcript area scrolls on its own.
- **Noise floor** — the first half second after the microphone opens is calibration: the second-quietest of six frames becomes the room's floor, capped at 0.02 so a voice heard during calibration cannot raise the gate above normal speech. Speech must exceed twice the floor, between 0.006 and 0.04, or a hard 0.06 for a loud voice. Audio heard during calibration is kept, not thrown away.
- **Spoken replies** — each finished sentence is synthesized through `/v1/audio/speech` and queued in sentence order, so speech starts before the reply ends. The speaker button mutes and stops playback.
- **Typed fallback** — the input accepts text, so a quiet room or a bad microphone is not a dead end.

## Requirements

- Ollama 0.40.13 or later, running on `127.0.0.1:11434`.
- The model: `ollama pull lfm3-audio`.
- A microphone, and permission for the page to use it.

## Configuration

Edit `config.json` beside `index.ts`. The plugin reloads it on every turn.

| Field | Default | Meaning |
| --- | --- | --- |
| `ollamaUrl` | `http://127.0.0.1:11434` | Ollama base URL. |
| `model` | `lfm3-audio` | Model name, as `ollama list` shows it. |
| `language` | `en` | Language hint passed to the transcription route. |
| `systemPrompt` | short spoken answers | Instructions for the chat turn. |
| `keepAlive` | `10m` | How long Ollama keeps the model loaded between turns. |
| `speechModel` | `phonon` | Model that speaks the reply. Leave empty to use the audio model. |
| `speechVoice` | `default` | Voice name for `speechModel`. |

## Routes

- `GET /dsh-voicing-ai/status` — Ollama reachability and whether the model is pulled.
- `POST /dsh-voicing-ai/transcribe` — one clip, `{ audio }` to `{ text }`. Used for live phrases.
- `POST /dsh-voicing-ai/speak` — one sentence, `{ text }` to raw 16-bit mono PCM plus `x-sample-rate`. The WAV header Ollama streams carries a placeholder length, so only its PCM payload is returned.
- `POST /dsh-voicing-ai/turn` — one turn, answered as server-sent events. Body: `{ audio?: base64 WAV, text?: string, history?: [{ role, content }] }`. Events: `transcript`, `prompt`, `delta`, `done`, `error`.
- `/voicing open` and `/voicing status` — the same state through a slash command.

## How it works

1. Holding Space opens the microphone. The browser records mono Float32 PCM, resamples it to 16 kHz, and posts each phrase as a base64 WAV to `/dsh-voicing-ai/transcribe`.
2. The Host sends the clip to Ollama's `POST /v1/audio/transcriptions` as multipart form data. That route chunks audio at pauses and is the accurate one; the chat route drops sentences past about twenty seconds.
3. Releasing the key flushes the last phrase, releases the device, and posts the assembled text to `/dsh-voicing-ai/turn`.
4. The Host calls `POST /api/chat` with the transcript plus the last eight turns, streaming.
5. The reply is relayed to the window as SSE `delta` events; each finished sentence is synthesized through `/v1/audio/speech` and queued for playback.

A phrase is sent only when it holds at least 0.25 s of audio, and at most three phrases wait in the queue, so a slow machine drops captions rather than falling minutes behind.

## Voice quality

The audio model hears well and speaks roughly: `lfm3-audio:latest` ships as a 4-bit (`nvfp4`) build, and its speech carries a codec hiss that a 4-bit audio codec cannot avoid. Ears and mouth are therefore separate models by default:

- **Ears** — `model` (`lfm3-audio`) for `/v1/audio/transcriptions`.
- **Mouth** — `speechModel` (`phonon`, 104 MB, Gradium 31M English) for `/v1/audio/speech`.

Phonon leaves a silence floor of ~15 LSB against the audio model's ~50, and speaks a 2.5 s sentence in about 170 ms. If `speechModel` is not installed the Host logs a warning and falls back to the audio model's own voice, so the window keeps talking. Set `speechModel` to an empty string to always use the audio model.

## Limits

- A phrase that never crossed the noise gate is discarded before it reaches the model, so background noise is not transcribed.
- If the device delivers nothing at all for 2.5 s the chip says **No sound from the microphone** instead of pretending to listen.
- The permission strip reads `navigator.permissions.query({ name: 'microphone' })`, which never prompts. Only the record button and **Check microphone** prompt. A browser without that permission name shows "Not asked yet" until the first capture attempt.
- One turn at a time per window; a second press is ignored while a turn runs.
- The clip is capped at 12 MB, about four minutes of 16 kHz mono WAV.
- Chat history is kept in the window and sent back each turn, capped at eight turns. It is not saved across reloads.
- Speech is half-duplex only in the sense that a held key stops it first: pressing Space interrupts, then records. Talking without pressing Space is not captured.
- An interrupt keeps whatever text had already streamed. The transcript shows a shorter reply, and the model is not told it was cut off.
- Holding Space while the previous turn is still running is ignored, so a second turn cannot overwrite the first.
- Speech is sentence-at-a-time. The first sentence can start about 0.1 s after it is generated, but the model must finish a sentence before it is queued.
- The model is a 2B audio model. Expect good short answers and weak long reasoning.

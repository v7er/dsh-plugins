# Voicing AI

A pinned window inside DeepSeek Harness that gives you a voice turn against a local audio model. Speech goes in, text streams back. Nothing leaves the machine.

## What it does

- **Window** — a floating panel in the bottom-right of the app. Collapse it to a title bar, or close it and reopen from the chip that replaces it.
- **Hold Space 0.5 s** — the microphone opens while the key is held; the chip counts the hold down. Releasing that same press does not send, so you can start talking at once. A press shorter than that only explains the hold.
- **Live talk** — once the microphone is open it stays open. Words appear as phrases land, 1.5 s of quiet sends the turn, and a tap of Space sends immediately. Nothing about noise feeds the send clock: only frames above the learned gate count as voice.
- **Auto-close** — 5 s of real quiet closes the microphone on its own, and the chip counts it down. The clock pauses for the whole turn and for the spoken reply, so thinking and talking never count as silence; it restarts the moment you speak again. One hold of Space is enough for any number of turns.
- **Hands-free** — press ● once. The microphone stays open, words appear as you speak, and 2 s of quiet sends the turn. Press ■ to stop listening; anything already on the line is sent first.
- **Clear chat** — the header button drops every turn and the live line, and aborts the turn in flight.
- **Spoken replies** — each finished sentence is synthesized through `/v1/audio/speech` and queued in sentence order, so speech starts before the reply ends. 🔊 mutes and stops playback.
- **Live transcript** — while recording, a quiet gap of about 0.85 s after speech closes a phrase and sends it to `POST /dsh-voicing-ai/transcribe`. The text appears under "You" as you keep talking, with a pulsing dot for the phrase still open.
- **Send** — 1.5 s without a voiced frame, a tap of Space, or ■ sends the accumulated text as one turn. Noise alone never resets that clock, because only frames above the learned threshold count as voice. The turn route is text-only in that path; the audio is not re-transcribed, so nothing is duplicated.
- **Level meter** — a thin bar at the bottom of the microphone strip moves with the input. A flat bar means the device is open but silent, which is the difference between "the microphone is not capturing" and "nothing was said".
- **Reply** — the model's answer streams in word by word under the transcript.
- **Typed fallback** — the same input box accepts text, so a quiet room or a bad microphone is not a dead end.
- **Status** — the dot and the line under the title report Ollama reachability and whether the model is pulled.
- **Activity chip** — a drawn icon plus words for every state: hold countdown, Listening, Hearing you, Sending in 2s, Sending, Thinking, Replying, Speaking, No sound. The icon is a shape, not a colour: microphone, clock, upward arrow, dots, speech bubble, speaker. The chip stays visible for the whole turn even after the microphone closes: Sending means the request is on its way, Thinking means the model has not produced a token yet, Replying means text is streaming. The countdown is the icon that the microphone has stopped hearing you and the turn is about to go.
- **Noise floor** — the first half second after the microphone opens is calibration: the second-quietest of six frames becomes the room's floor, capped at 0.02 so a voice heard during calibration cannot raise the gate above normal speech. Speech must exceed twice the floor, between 0.006 and 0.04, or a hard 0.06 for a loud voice. Audio heard during calibration is kept, not thrown away. The learned pair is logged as `[voicing] noise floor … threshold …` and shown when you hover the status chip. A fan, a street, or a fridge therefore no longer holds the turn open. The floor keeps drifting toward the quiet level while nothing is being said.
- **Microphone permission** — a strip under the status line names the current microphone state: Allowed, Not asked yet, Blocked, Not available in this client, Needs a secure origin, or No microphone found. When capture is blocked, the strip explains the fix and offers **Check microphone**, which asks for capture once and releases it. The record button is disabled while capture cannot work; typed input stays available.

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

1. The browser records mono Float32 PCM and resamples to 16 kHz.
2. It posts a base64 WAV to `/dsh-voicing-ai/turn`.
3. The Host sends the clip to Ollama's `POST /v1/audio/transcriptions` as multipart form data. That route chunks audio at pauses and is the accurate one; the chat route drops sentences past about twenty seconds.
4. The Host then calls `POST /api/chat` with the transcript plus the last eight turns, streaming.
5. The reply is relayed to the window as SSE `delta` events.

While the device is open, the same transcription route is called per phrase so text lands before the user stops talking. A phrase is sent only when it holds at least 0.35 s of audio, and at most three phrases wait in the queue, so a slow machine drops captions rather than falling minutes behind.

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
- Speech is half-duplex: while a reply is playing the microphone frames are ignored, so the model never hears itself. Talking over the reply is not supported yet; use headphones and mute if the room echoes.
- Speech is sentence-at-a-time. The first sentence can start about 0.1 s after it is generated, but the model must finish a sentence before it is queued.
- The model is a 2B audio model. Expect good short answers and weak long reasoning.

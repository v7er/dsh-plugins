# Mr. Kai provider contracts

The plugin keeps the vault, tool loop, Practice Forms, and deployment ledger in TypeScript and the browser. The Setup tab configures only the Gemini brain, plus local voice settings. Speech input runs built-in Cohere Transcribe 2 inside DSH through a managed Python worker; DSH's built-in Voice Input is the fallback. Speech output uses built-in Kokoro and VieNeu. The Gemini key is stored in the plugin's `config.json` with mode `0600`, and is never returned by `/dsh-kb/state` or `/dsh-kb/kai/state`.

The Knowledge workspace's right-side Mr. Kai chat panel is the chatbox. It renders the conversation only, receives the active note as a prop, stops listening and speaking while the tools modal is open, and refreshes clean open tabs after a tool edit. The trash button in the chat header clears the saved conversation for the current vault after confirmation. The tools panel (Practice, Deployment, Setup) is a modal opened from the chat's Open tools button or the Mr. Kai tools command.

## Auto setup

The Setup tab and the chat's not-configured hint have an Auto setup button. The Host scans the launch environment and `dsh-personal-knowledge-base/.env` (or a path named by `KAI_ENV_FILE`) for the Gemini brain settings: `GEMINI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GOOGLE_API_KEY`, `GEMINI_MODEL`, and `GEMINI_BASE_URL`. The response lists each applied field and its source and lists Gemini fields still empty. Secret values are written to the Host config and never returned by the action.

The source tree still contains older external speech and Notebook adapters as dormant compatibility code. Setup and the tools panel no longer expose them, and new feature work is local-only.

## Gemini

The Host calls:

```http
POST <geminiBaseUrl>/models/<geminiModel>:generateContent
x-goog-api-key: <geminiKey>
content-type: application/json
```

The body sends `contents`, `systemInstruction`, `tools.functionDeclarations`, and `generationConfig`. The tools are `search_notes`, `read_note`, `create_note`, `modify_note`, `create_folder`, `rename_path`, `delete_path`, `create_practice_form`, and `log_attempt`. The Host executes each function call, returns a `functionResponse`, then calls Gemini again until it answers without a tool call. Gemini is the only conversational brain wired today; there is no DeepSeek adapter.

The default base URL is `https://generativelanguage.googleapis.com/v1beta` and the default model is `gemini-2.5-flash`. Change both in Setup if the account uses another Gemini route.

## Voice pipeline

A voice turn is turn-based, not full-duplex streaming. The browser records with WebAudio and MediaRecorder, detects speech with RMS VAD, stops after about one second of silence, converts the clip to 16 kHz mono WAV, and sends it to the Host. The Host transcribes it, sends the text to Gemini with vault tools, and returns a reply. The browser plays reply sentences in order through Kokoro or VieNeu and stops playback when the user speaks over it.

No raw audio is kept. The chat history stores the transcript and reply. The model cannot browse the web; research reads the vault only. Built-in Cohere Transcribe 2 is tried first when installed. With **Speech language** set to **Auto**, the worker passes no language, so the model detects Vietnamese or English. Cohere's local UI notes that auto-detect is reliable for clips of about 4 seconds or more; for shorter clips choose **Tiếng Việt** or **English**. That choice is saved in local storage. If built-in Cohere is not installed or returns no text, an explicitly configured `sttUrl` is tried next, then DSH Voice Input with the selected language, or `auto` when none is selected. The Host does not scan local ports. Speech output routes Vietnamese-diacritic sentences to VieNeu and the rest to Kokoro; there is no manual engine switch yet. Setup shows the active voice input provider.

## Built-in Cohere input

Setup installs a plugin-owned venv under `.asr-venv` (about 1 GB) and a managed worker under `.asr/`. The worker runs `CohereLabs/cohere-transcribe-2.0-nano` from Hugging Face through `transformers`, using MPS, CUDA, or CPU. The packages are installed on demand by `kaiAsrInstall`; the model downloads on first speech into `.asr/models/hf` (about 930 MB). The worker speaks JSON lines over stdin and stdout, so no HTTP server, port, or separate app is involved. Setup shows installed state and exposes no speech endpoint fields.

## Audio devices

Setup lists `audioinput` and `audiooutput` devices from `navigator.mediaDevices.enumerateDevices()`. Device names require microphone permission; the **Refresh devices** button requests access, then stops the temporary stream. The chosen microphone and speaker IDs are stored in browser local storage. Recording requests the chosen input with `deviceId: { ideal: id }`, so an unavailable device falls back to the system default. Playback calls `HTMLMediaElement.setSinkId` when available; browsers without it use the system output.

## Cohere Transcribe endpoint fallback

The browser records audio with WebAudio and MediaRecorder, detects speech with a simple RMS VAD, and sends the clip to the Host. If an explicit `sttUrl` is configured, the Host forwards it as multipart form data:

```http
POST <sttUrl>
Authorization: Bearer <sttKey>   # optional
content-type: multipart/form-data

file: speech.webm
model: cohere-transcribe-03-2026
language: en
```

The response may use any of these shapes:

```json
{ "text": "..." }
{ "transcript": "..." }
{ "results": [{ "alternatives": [{ "transcript": "..." }] }] }
```

The default model name is `cohere-transcribe-03-2026`. Point `sttUrl` at an ONNX worker or a hosted endpoint that implements this shape.

## TTS

The built-in engines are tried first. The plugin installs `kokoro-onnx==0.6.1`, `vieneu==3.8.7`, and `tokenizers==0.23.3` into `dsh-personal-knowledge-base/.tts-venv`, launches a managed Python worker from `.tts/worker.py`, and exchanges JSON lines over stdin/stdout. The tokenizers pin is required because VieNeu calls `Tokenizer.encode`, which tokenizers 1.0 removed. A marker at `.tts/installed.json` reports the install. Model files go under `.tts/models`: Kokoro v1.0 int8 and voices from the kokoro-onnx GitHub release, and VieNeu v3 Turbo ONNX graphs from Hugging Face into `.tts/models/hf`. The worker returns 16-bit mono WAV as base64.

The Host routes each sentence by character set. Sentences with Vietnamese diacritics use VieNeu; everything else uses Kokoro. If the worker fails and a Kokoro or VieNeu URL is configured, the Host falls back to the external HTTP adapter.

Setup → **Speaking voice** shows **DSH fallback**, **Kokoro-82M**, and **VieNeu**. The DSH host exposes no separate speech-output service, so this fallback is the plugin's built-in local worker, never an operating-system voice. It downloads a missing model on first use. **Download** calls `kaiTtsPrepare` for that engine, **Test** calls `kaiSpeak` with an engine override for Kokoro or VieNeu, and the fallback test uses automatic routing. **Remove** calls `kaiTtsRemove`, deletes the cached model files, and restarts the worker on the next request. `kaiTtsInstall` installs the Python runtime itself. Readiness is reported per engine from `.tts/models` and the Hugging Face cache.

Kokoro request:

```json
{
  "model": "kokoro",
  "input": "Sentence text",
  "voice": "af_heart",
  "response_format": "mp3"
}
```

VieNeu request:

```json
{
  "model": "vieneu",
  "text": "Câu tiếng Việt.",
  "voice": "default",
  "language": "vi"
}
```

Both endpoints may return raw `audio/*` bytes, or JSON with one of `audioContent`, `audio_base64`, `audioBase64`, `audio`, `data`, or `output`. A `data:audio/...;base64,...` value also works. If one engine is not configured but the other is, the reply falls back to the configured engine.

Replies are split into sentences in the browser. Each sentence is synthesized and played before the next request, so first audio starts after the first sentence is synthesized. The Host still returns whole sentences from one request; true LLM token streaming is not implemented.

## Gemini Notebook

The adapter assumes this HTTP shape:

```http
POST <notebookUrl>/notebooks/<notebookId>/sources
Authorization: Bearer <notebookKey or geminiKey>
content-type: application/json
```

Source payloads:

```json
{ "title": "Note title", "content": "Markdown", "mimeType": "text/markdown", "sourceType": "text" }
{ "title": "YouTube title", "url": "https://youtube.com/watch?v=...", "sourceType": "url" }
{ "title": "File title", "fileName": "paper.pdf", "mimeType": "application/pdf", "dataBase64": "...", "sourceType": "file" }
```

The adapter sends `Authorization: Bearer <notebookKey>` when the Notebook key field is set, and falls back to the Gemini key. If the account uses OAuth, paste a fresh access token into the Notebook key field.

The adapter reads the source id from `sourceId`, `source_id`, `id`, `name`, or `source.sourceId` / `source.source_id` / `source.id` / `source.name`.

Generation:

```http
POST <notebookUrl>/notebooks/<notebookId>/generate
content-type: application/json

{ "prompt": "Turn this source into a clean Markdown study note...", "sourceIds": ["src_..."] }
```

The response must contain one of `markdown`, `text`, `output`, or `answer` as a string.

If Google's Notebook API uses different paths, authentication, or response fields, update `src/kai-providers.ts`. The vault-side behavior is independent of that adapter.

## Vault files

- `/notes/<slug>.md`: synced note or ingested source. Frontmatter records `notebook_id`, `notebook_source_id`, `content_sha256`, `last_synced_at`, `sync_status`, and `practice_form`.
- `/practice-forms/<slug>-practice.md`: shadowing, guided speaking, cloze, and roleplay prompts with `target_items`.
- `/inbox-sources/<file>`: staged PDF or image.
- `/inbox-sources/<slug>.md`: processing stub, updated to `ready` or `error`.
- `/deployment-ledger.md`: Markdown table with `id`, `item`, `stage`, `source`, `attempts`, `updated`, and `note`.
- `/.dsh-history/`: copies written before a Mr. Kai edit, a Practice Form link update, or a ledger update.

New source notes, Practice Forms, ingestion stubs, and staged files are created fresh, so they do not need a pre-edit history copy.

## Tools

- `search_notes`: full-text search, optional folder prefix, optional tags.
- `read_note`: reads frontmatter and body. Tool output is capped at 20,000 characters.
- `create_note`: creates a new `.md`. It errors if the path exists.
- `modify_note`: `append`, `replace_section`, or `patch`. Every edit writes a history copy and uses the mtime read at edit time.
- `create_folder`: creates a folder inside the vault, including missing parents.
- `rename_path`: renames or moves a note or folder. For notes, `updateBacklinks` rewrites links that point to the old path.
- `delete_path`: moves a note or folder to `.dsh-kb-trash`. The prompt tells the model to call it only when the user explicitly asks to delete.
- `create_practice_form`: builds the form, registers target items as `captured`, and adds `practice_form` to the source note.
- `log_attempt`: advances at most to the requested stage when the attempt succeeds. `advance` moves one stage at a time. Failures leave the stage unchanged.

`log_attempt` modes map to stages:

| Mode | Successful target stage |
| --- | --- |
| `review` | `primed` |
| `drill` | `rehearsed` |
| `conversation` | `deployed` |
| `spaced` | `consolidated` |

## Sync behavior

- A note is a sync candidate when it is under a configured folder or its frontmatter has `notebook_sync: true`.
- The Host hashes the Markdown body. A matching `content_sha256` plus a saved `notebook_source_id` skips the upload unless a sync is forced.
- Successful uploads write `notebook_id`, `notebook_source_id`, `content_sha256`, `last_synced_at`, and `sync_status`.
- The Host polls a watcher every minute and starts a sync after the configured interval has elapsed. `0` disables it.
- Uploads run one note at a time. A failed note leaves the other notes alone and appears in the sync result.

## Operational limits

- Ingestion jobs are held in memory for the plugin session. A DSH restart loses the queue view, but staged files and processing stubs remain in the vault.
- The PDF and image upload limit is 16 MB. The JSON action route accepts up to 24 MB because base64 expands the payload.
- Text generation and TTS are sequential. The streaming quality described in the feature request is sentence-level, not token-level.
- Closing the panel stops the microphone and playback. A provider request already sent to the Host can still finish there, but its result is ignored and no audio starts after close.
- The deployment ledger is plain Markdown. There is no separate database or hidden index.
- The watcher is a one-minute polling loop, not an OS file watcher. That keeps it portable and prevents duplicate listeners while the Host reloads.
- The `log_attempt` stage mapping intentionally allows a successful drill to skip from `captured` to `rehearsed`. A live use can skip to `deployed`. The ledger still records each attempt count.

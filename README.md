# THE CRAZY STUDIO

A website that turns a teacher's question-by-question video into one reel per question.
Everything runs **inside the viewer's browser, on their own device** — videos are never uploaded.

First module: **Question to Reel** (in progress).

| Phase | What | Status |
|---|---|---|
| W0 | Website, device check, open video + preview, saved projects | Done |
| W1 | Speech-to-text (Whisper in the browser, GPU or CPU, word timestamps) | Done — Hindi test pending |
| W2 | Voice note (record/upload/type) → clipping settings (offline rules, optional Claude) | Done — live Claude + Hindi voice test pending |
| W3 | Automatic question detection and timestamps (offline cues, optional Claude) | Done — real Hindi lecture test pending |
| W4 | Review screen (per-clip preview, approve/reject, drag or nudge boundaries) | Done — phone touch test pending |
| W5 | Export All: 1080×1920 MP4s (blurred fill, pause cuts, GPU or CPU encoder) + Premiere XML + clips.json, folder or ZIP | Done — Premiere import + folder save pending |

## Browsers

Chrome, Edge, Firefox and Safari on computers and phones. The app checks each device and picks the
fastest method it supports (open **Device check** in the site to see the result and copy a report).

| Speed level | When |
|---|---|
| Fast | WebGPU + hardware video encoder (most recent desktop Chrome/Edge/Safari) |
| Normal | Works fully, some steps on the CPU |
| Fallback | No WebCodecs (e.g. Firefox on Android): WebAssembly, much slower |

## Develop

```
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # type-check + production build into dist/
```

## Deploy

`.github/workflows/deploy.yml` publishes `dist/` to GitHub Pages on every push to `main`
(repo Settings → Pages → Source: GitHub Actions).

## Layout

```
src/
  capabilities/   device check: what this browser can do, and which speed level to use
  media/          reading video info and extracting 16 kHz audio (Mediabunny), picking files, blob URLs
  transcribe/     Whisper in a Web Worker (Transformers.js): models, 30 s windows, word-timed transcript
  settings/       clip settings schema, offline Hindi/Hinglish/English rule parser, optional Claude interpreter
  analysis/       question detection (spoken cues or Claude), intro/ending, clip boundaries, padding, pauses, limits
  project/        projects saved in the browser (IndexedDB)
  export/         timeline model, MP4 rendering in a worker (Mediabunny + WebCodecs), Premiere xmeml, folder/ZIP saving
  modules/question-to-reel/   the workflow screens
```

The earlier Electron desktop version is kept on the `desktop-electron` branch.
Errors and fixes are recorded in [ERROR_LOG.md](ERROR_LOG.md).

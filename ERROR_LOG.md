# Error Log

Every error hit while building THE CRAZY STUDIO, what caused it and how it was fixed.
Newest entries at the top of each phase.

Status: **Fixed** · **Workaround** · **Open** · **Note** (decision or risk, not a failure)

---

## W5 — Export All: MP4s + Premiere XML (2026-12-01)

Tested in Chrome 158 (RTX 3050 via hardware encoder) with ZIP output, files checked with FFmpeg 9 / ffprobe:
- **5 clips, 9:16:** 22 s in total (≈ 4 s per 20 s clip). Every file H.264 1080×1920 30 fps + AAC 48 kHz stereo, audio and video both start at 0, lengths match the clips (e.g. 21.29 s vs 21.27 s).
- **Audio position:** loudness-envelope correlation against the source → every clip starts exactly where planned (0 ms offset, correlation 1.0).
- **Pauses removed + square 1:1:** Q1 made of 3 ranges = 20.07 s (expected 20.06 s); the second range lines up with the source at 0 ms; the burnt-in source timer shows 00:00:15.567 at clip time 5 s (expected ≈ 15.54) → video stays in sync after cuts.
- **Frame:** whole 16:9 frame visible, blurred and darkened copy fills the rest.
- **Premiere XML:** parses with a strict XML parser (DTD on): xmeml v4, 1080×1080 sequence, 5 video + 5 audio clipitems back to back, 5 markers.
- **Cancel** during clip 2: stopped in 61 ms; the finished clip was still delivered with the XML.

**Not yet tested:** saving into a folder (needs a click in the folder picker), the CPU-encoder fallback path, Firefox's WebAssembly AAC encoder, Safari/phones, importing the XML into Premiere Pro itself, and a long real lecture.

No errors were found in this phase's browser tests; one unit-test expectation was off by one pixel of rounding (−1166.5 → −1166) and the test was corrected, not the code.

---

## W4 — Review: approve, reject, adjust (2026-12-01)

Tested in Chrome 158 with real mouse and keyboard input (CDP `Input.dispatch*`) on the 5-question test lecture:
- "Approve the sure ones (≥ 80 %)" approved 3 clips at once; Approve/Reject toggles; tally "4 approved · 1 rejected · 0 to review".
- Start −0.5 s nudge: 0:54.9 → 0:54.4 (snapped off words); "adjusted" badge and reason note shown.
- Dragging the end handle 3 s right stopped at 1:14.6 where Q4 starts (clips may not overlap). After rejecting Q4 the same drag moved exactly +3.0 s (1:13.7 → 1:16.7). Shift+← on the start handle moved −1 s.
- Statuses and edited boundaries survived a reload (IndexedDB); "Undo my changes" restored the detected boundaries.
- Layout checked at 1200 px and 390 px (phone) width.

No new errors in this phase. Touch dragging on a real phone is not yet tested (handles use pointer events with `touch-action: none`).

---

## W3 — Automatic question detection (2026-12-01)

Results:
- **English test lecture (2:06, 5 questions, real Whisper output in Chrome):** all 5 found; starts 0:11 / 0:33 / 0:55 / 1:15 / 1:39 against true 0:10 / 0:33 / 0:55 / 1:15 / 1:39; intro and ending removed; detection took ~0.1 s. Q3/Q4 get 75 % because the teacher never says "the answer is" there.
- **Real Hindi announcement video (7:55, no questions):** no question cues found → no false questions; the app says so and falls back to one low-confidence (30 %) clip.
- **"Play" on a clip** plays exactly its ranges and stops at its end (Q2: 0:33.4 → 0:52.8).
- **Not yet tested:** a real Hindi/Hinglish question-solving lecture (none available yet), and Claude detection live (only against a mocked endpoint).

### W-015 · Fixed · Neighbouring clips could share ~0.15 s of audio
- **Found by:** a Claude-detector test with questions one second apart.
- **Cause:** the end padding of one clip and the start padding of the next both reached into the same short silence.
- **Fix:** each side may use at most half of the silence (`src/analysis/refine.ts`). Applies to both detectors; test added.

### W-014 · Fixed (process) · A test script acted in the user's own browser tab
- **What happened:** the user was using the automated-test Chrome window to open the live site. A test script that fell back to "any open tab" dropped a test file into the user's tab, which showed "This file is not a video format…". No project or data was changed.
- **Fix:** tests now run in a separate Chrome profile on another debugging port, and the helper only attaches to `localhost:5173` tabs.
- **Data note:** the user's two transcripts of their Hindi announcement video sit in that test profile. They were used locally to check the detector and are **not** committed (the repo is public).

### W-013 · Fixed · A mid-video "bye" made the last 3 minutes count as the ending
- **Found by:** the real Hindi announcement transcript: a goodbye-like word at 5:00 of 7:55 marked 5:00–7:55 as the ending to remove.
- **Fix:** a goodbye only counts as the ending when at most 45 s of speech follow it. Now the ending is 7:08–7:55. Test added.

### W-012 · Fixed · The ending was detected a few words early, cutting the last answer
- **Found by:** unit test on the test lecture ("The answer is 6 hours. That is all for today" → ending started at "6").
- **Cause:** the goodbye cue was searched in 6-word chunks and the chunk's first word was used as the start.
- **Fix:** match on the full text and map to the exact word where the cue begins.

---

## W2 — Voice note → clip settings (2026-12-01)

Tested in Chrome 158 with Chrome's fake microphone playing a 17 s English TTS voice note: record → speech-to-text → settings worked; the same WAV via upload also worked and put "add background music" under "Not handled automatically". Typed/corrected Hinglish: all 8 settings read correctly. Claude interpretation tested only against a mocked Anthropic endpoint (no API key on this PC); **not yet tested live**. Hindi voice notes not yet tested with real speech.

### W-011 · Note · The Claude SDK added ~400 KB to the page
- **Fix:** the SDK is in its own file (`claudeInterpreter-*.js`, 86 KB gzipped) and only downloads when someone presses "Improve with Claude". Key storage lives in `src/settings/claudeKey.ts` without the SDK.

### W-010 · Fixed · A Claude refusal would have shown a confusing JSON error
- **Found by:** unit test with a mocked refusal response.
- **Cause:** the SDK's `messages.parse()` tries to parse the (empty) answer as JSON and throws before `stop_reason` can be checked.
- **Fix:** use `messages.create()` with the same structured-output format, check `stop_reason` (`refusal`, `max_tokens`) first, then validate the JSON with the Zod schema.
- **Also learned:** `@anthropic-ai/sdk` 1.15 sends the API key as `Authorization: Bearer …` (not `x-api-key`) and adds `anthropic-dangerous-direct-browser-access: true` for browser use.

### W-009 · Fixed · "subtitle lagana" was read as "no subtitles"
- **Found by:** the browser test with typed Hinglish.
- **Cause:** the negation "na" (as in "na lagana") matched inside "laga**na**".
- **Fix:** short words (na, mat, no, me, q…) now only match as whole words, with word edges that also work for Devanagari vowel signs. Tests added for "lagana", "mat lagana", "na lagana" and "time" ≠ "me".

---

## W1 — Speech to text (2026-12-01)

Measured in Chrome 158 on this PC (Intel Iris Xe via WebGPU — see W-002), 2:05 English TTS test lecture:

| Model | One-time download | Transcription | Speed |
|---|---|---|---|
| Whisper base (timestamped) | 113 MB, ~25 s | 31 s | 4.0× real time |
| Whisper large-v3-turbo (timestamped, q4f16) | ~540 MB, ~2 min | 82 s | 1.5× real time |

Both found all five "Question number …" lines at the right times (0:10, 0:33, 0:55, 1:15, 1:39). Cached model load: 2.7 s. Cancel: stops within ~2 s. **Not yet tested on real Hindi/Hinglish speech** (no Hindi TTS voice on this PC; waiting for a real lecture video).

### W-008 · Fixed · "Downloading speech model…" shown when the model came from the cache
- **Cause:** Transformers.js reports file progress for cached files too.
- **Fix:** the message now says "Loading speech model… (downloaded only the first time)".

### W-007 · Note · The speech engine adds a 25.6 MB WebAssembly file to the build
- `ort-wasm-simd-threaded.asyncify.wasm` (6.8 MB gzipped) is part of ONNX Runtime. It is only fetched when speech-to-text starts, not on page load. Within GitHub Pages limits.

---

## W0 — Website foundation (2026-12-01)

The project switched from an Electron desktop app to a website that runs entirely in the browser.
Entries E-001…E-013 below belong to the desktop version (kept on the `desktop-electron` branch); file paths in them refer to that branch.

### W-006 · Note · Dev server served a stale module after several quick edits
- **Symptom:** `ReferenceError: objectUrlFor is not defined` in `ProjectOverview`, although the file on disk imported it; Vite's dev transform had dropped the new imports.
- **Fix:** restarting the dev server. Dev-only; the production build (`npm run build`) was unaffected. If a "not defined" error contradicts the source, restart `npm run dev` first.

### W-005 · Fixed · `ERR_FILE_NOT_FOUND` from the video preview
- **Cause:** the preview's blob URL was revoked in a React effect cleanup; React dev mode runs effects twice, so the player was still loading a revoked URL.
- **Fix:** one blob URL per file (`src/media/objectUrl.ts`), released only after the player is detached when the project is closed. Chrome and Edge runs now show no console errors.

### W-004 · Fixed · An open tab blocked the project database from being upgraded or reset
- **Found by:** the browser test (`deleteDatabase` never completed while the app was open).
- **Fix:** the app closes its IndexedDB connection on `versionchange` and reconnects on next use (`src/project/projectDb.ts`); covered by a unit test. Matters when a new version of the site changes the database.

### W-003 · Note · Browser tests stalled in background windows
- **Cause:** Chrome throttles timers in windows that are not in front (a 4 s wait took 22 s).
- **Fix (tests only):** test browsers start with `--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows`.
- **Product impact:** the same throttling will slow real processing if the user switches tabs — later phases must run heavy work in Web Workers and warn the user (phones already get a "keep the screen on" note).

### W-002 · Workaround · WebGPU uses the Intel GPU even on a laptop with an NVIDIA RTX 3050
- **Seen in:** Chrome 158 and Edge 158 on this PC — `requestAdapter({ powerPreference: 'high-performance' })` still returned the Intel Iris Xe (gen-12lp).
- **Cause:** on Windows the browser runs on the GPU Windows assigns it; the page cannot switch.
- **Workaround:** the Device check tells Windows users with an Intel adapter how to set the browser to “High performance” (Settings → System → Display → Graphics). The app still requests the high-performance adapter where the browser honours it.
- **Applied on this PC (2026-12-01, at the user's request):** Chrome set to `GpuPreference=2;` under `HKCU\Software\Microsoft\DirectX\UserGpuPreferences` (the same value the Settings page writes). After a Chrome restart WebGPU reports "nvidia ampere".
- **Effect:** large-v3-turbo on the 2:05 English test went from 82 s (1.5× real time, Intel) to **21 s (5.9× real time, RTX 3050)** — about 4× faster. The first real Hindi video (7:55) took 12:58 on Intel (0.6× real time; Hindi needs ~3–4× more decoder steps than English).

### W-001 · Note · Browser support is uneven (checked 2026-12-01)
- Firefox: no AAC encoding in WebCodecs → WebAssembly AAC encoder planned.
- Firefox for Android: no WebCodecs, WebGPU behind a flag → slowest fallback path.
- Safari 26 (macOS/iOS): WebCodecs and WebGPU available; not testable from this Windows PC — needs the user's devices.
- The Device check page reports each device's tier so real devices can be verified once the site is online.

---

## Desktop Phase 0 — Foundation (Electron, superseded)

### E-013 · Fixed · `tsconfig.node.json` saved with a UTF-8 BOM
- **When:** 2026-12-01, renaming the Vitest config with a PowerShell `Set-Content -Encoding utf8` rewrite.
- **Cause:** Windows PowerShell 5.1 writes UTF-8 *with* BOM.
- **Fix:** stripped the BOM; scanned all project text files — none other has one. Rule: never rewrite project files with `Set-Content`.

### E-012 · Fixed · Second app instance started without DevTools / "Unable to move the cache: Access is denied"
- **When:** 2026-12-01, relaunching the app during testing.
- **Cause:** an earlier Electron process was stuck while exiting (~15 s, `taskkill` reported "no running instance") and still held the profile folder; the new instance could not create its cache.
- **Fix:** the app now takes a single-instance lock (`src/main/index.ts`): a second launch exits and focuses the existing window. Verified: second launch exits with code 0, one main process remains.

### E-011 · Workaround · Smart App Control blocked Rolldown's native module during build
- **When:** 2026-12-01 17:17, `npm run build`.
- **Message:** `An Application Control policy has blocked this file … rolldown-binding.win32-x64-msvc.node` (CodeIntegrity event 3077).
- **Effect:** transient, like E-004; the same build succeeded on retry a minute later. If it repeats, retry the build.

### E-010 · Fixed · Seeking in the preview took up to 7–9 s
- **When:** 2026-12-01, end-to-end test on a 12-min 1080p video (seek to 10:00 took 7,134 ms).
- **Attempts:**
  1. Node `createReadStream` to end-of-file per range request → stalls of 5–9 s; abandoned requests kept reading.
  2. Capping each range response at 4 MB → Chromium aborted the first chunk and never loaded metadata.
  3. `net.fetch` on a `file://` URL → ignores `Range`, returned the whole 360 MB (7.6 s to load metadata).
- **Fix:** a pull-based `ReadableStream` that reads 256 KB only when the player asks and closes the file on cancel (`src/main/media/mediaProtocol.ts`).
- **Result:** metadata 18–192 ms; seek to 10:00 = 227 ms. Seeks on a 2-s-keyframe video: 4–52 ms; on the 8.3-s-keyframe test file: 30–340 ms.
- **Also found:** part of the slow numbers was the test itself — Chromium throttles decoding for a `<video>` that is not on the page. The app's preview player is on the page.

### E-009 · Fixed · `fetch()` to `studio-media://` blocked by CORS
- **When:** 2026-12-01, end-to-end test.
- **Cause:** the page loads from `file://`; Chromium blocks cross-origin fetches to custom schemes unless the scheme is `corsEnabled`. The CSP also had no `connect-src` for it.
- **Fix:** registered the scheme with `corsEnabled`, added `Access-Control-Allow-Origin` and `connect-src studio-media:`. Access stays limited by the per-file random token.

### E-008 · Fixed · A job cancelled before it started never finished
- **When:** 2026-12-01, found by a unit test.
- **Cause:** the job body only listened for the abort signal once it ran; cancelling in between left it waiting forever.
- **Fix:** the job runner checks the signal before starting the work (`src/main/jobs/jobRunner.ts`); covered by a test.

### E-007 · Note · ffprobe-static ships a 2018 ffprobe
- **When:** 2026-12-01, installing `ffprobe-static@3.1.0` to read video info.
- **Problem:** the package contains ffprobe **4.0.2 (2018)** while the bundled FFmpeg is **6.1.1**, and it installs binaries for every OS (~350 MB in `node_modules`). An old prober can misread newer codecs/containers.
- **Fix:** uninstalled it. Video info is read by parsing `ffmpeg -i` output from the bundled FFmpeg 6.1.1 (`src/main/media/probe.ts`), covered by unit tests with real FFmpeg output.

---

## Initial setup (before Phase 0)

### E-006 · Note · npm warns about unapproved install scripts
- **When:** 2026-12-01, `npm install`.
- **Message:** `install scripts not yet covered by allowScripts: ffmpeg-static, electron-winstaller`.
- **Effect:** warning only; the scripts ran (`ffmpeg.exe` was downloaded). No change made.
- **Watch:** if a future npm version blocks unapproved scripts, a fresh clone will be missing `ffmpeg.exe`. Fix then with `npm install-scripts approve ffmpeg-static electron-winstaller`.

### E-005 · Fixed · Encoder detection reported NVENC as "Not available"
- **When:** 2026-12-01, first app launch.
- **Cause:** the file was written through a Bash heredoc, which turned `\\s` into `\s`; inside a JS template string that becomes a plain `s`, so the regex searched for `sh264_nvencs`.
- **Fix:** replaced the regex with token parsing of `ffmpeg -encoders` (`src/main/ffmpeg/hardware.ts`). Rule adopted: source files are written with the editor tools, not shell heredocs.

### E-004 · Workaround · Windows Smart App Control blocked Electron (`spawn UNKNOWN`)
- **When:** 2026-12-01, first `electron-vite preview`.
- **Cause:** Smart App Control blocked the newly downloaded `electron.exe` when launched by `node.exe` (CodeIntegrity event 3077).
- **Effect:** one-time; after Windows checked the binary's signature/reputation, launching through Node worked.
- **Watch:** other PCs may see the same on the first run of a fresh `node_modules`.

### E-003 · Fixed · `Error: Electron uninstall`
- **When:** 2026-12-01, first `electron-vite preview`.
- **Cause:** Electron 45 downloads its binary lazily; it had not been downloaded yet.
- **Fix:** ran `node node_modules/electron/install.js`.

### E-002 · Fixed · TS2882 cannot find module `./styles.css`
- **When:** 2026-12-01, first `npm run build`.
- **Cause:** TypeScript had no type declaration for CSS imports.
- **Fix:** added `src/renderer/src/env.d.ts` with `/// <reference types="vite/client" />`.

### E-001 · Note · `npm audit` reports 6 moderate advisories
- **When:** 2026-12-01, installing build tooling.
- **Effect:** in dev/build dependencies only; not investigated yet. `npm audit fix` deliberately not run.

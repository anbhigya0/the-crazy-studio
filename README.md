# THE CRAZY STUDIO

A local-first Windows desktop studio for making short-form video. Module 1 is the **Question to Reel Generator**.

- Every PC renders its own videos with a bundled FFmpeg. Nothing goes to a server.
- On startup the app tests which encoder works on this PC (NVIDIA NVENC, AMD AMF, Intel Quick Sync, or CPU x264) and uses the best one.
- AI is optional. The app works fully without an API key.
- Exports: MP4 and Premiere Pro compatible XML (Final Cut Pro 7 XML).

## Stack

Electron + React + TypeScript, built with electron-vite; installers built with electron-builder.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the app with hot reload |
| `npm run typecheck` | Type-check main, preload and renderer |
| `npm run build` | Type-check and build into `out/` |
| `npm run dist:dir` | Build an unpacked Windows app in `dist/` |
| `npm run dist:win` | Build the Windows installer in `dist/` |

## Layout

```
src/
  main/                 Electron main process (Node)
    ffmpeg/             Bundled FFmpeg path, runner, hardware/encoder detection
    render/             Encoder arguments per GPU vendor and quality
    export/             Timeline model, MP4 exporter, Premiere XML exporter
    ai/                 Optional AI provider interface (default: none)
    modules/question-to-reel/
  preload/              Safe bridge exposed to the UI as window.studio
  renderer/             React UI
    src/modules/question-to-reel/
  shared/               Types and IPC channel names used on both sides
```

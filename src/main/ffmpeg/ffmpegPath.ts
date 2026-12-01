import ffmpegStatic from 'ffmpeg-static'

/**
 * Absolute path to the bundled ffmpeg.exe.
 * In a packaged build the binary is unpacked next to app.asar, so the path
 * must point at app.asar.unpacked instead of inside the archive.
 */
export function getFfmpegPath(): string {
  const p = ffmpegStatic as unknown as string | null
  if (!p) throw new Error('Bundled FFmpeg binary not found for this platform.')
  return p.replace('app.asar', 'app.asar.unpacked')
}

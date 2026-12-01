import os from 'os'
import { app } from 'electron'
import type { EncoderProbe, HardwareReport, VideoEncoderId } from '@shared/types'
import { getFfmpegPath } from './ffmpegPath'
import { runFfmpeg } from './run'

/** Candidate encoders in order of preference. libx264 (CPU) always comes last as the fallback. */
const CANDIDATES: { id: VideoEncoderId; label: string }[] = [
  { id: 'h264_nvenc', label: 'NVIDIA NVENC' },
  { id: 'h264_amf', label: 'AMD AMF' },
  { id: 'h264_qsv', label: 'Intel Quick Sync' },
  { id: 'libx264', label: 'CPU (x264)' }
]

let cached: HardwareReport | null = null

/** Try a tiny real encode, because an encoder being compiled in does not mean this PC's GPU/driver supports it. */
async function testEncoder(id: VideoEncoderId): Promise<{ ok: boolean; error?: string }> {
  const args = [
    '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=30:d=0.5',
    '-frames:v', '10',
    '-c:v', id,
    '-f', 'null', '-'
  ]
  try {
    const r = await runFfmpeg(args, 20_000)
    if (r.code === 0) return { ok: true }
    return { ok: false, error: r.stderr.trim().split(/\r?\n/).slice(-2).join(' ') || `exit ${r.code}` }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

async function getGpuNames(): Promise<string[]> {
  try {
    const info = (await app.getGPUInfo('complete')) as {
      gpuDevice?: { description?: string; vendorString?: string; deviceString?: string }[]
    }
    const names = (info.gpuDevice ?? [])
      .map((g) => g.description || [g.vendorString, g.deviceString].filter(Boolean).join(' '))
      .filter((n): n is string => !!n)
    return [...new Set(names)]
  } catch {
    return []
  }
}

/** Detect CPU, RAM, GPUs and which video encoders actually work on this PC. Cached per app run. */
export async function detectHardware(force = false): Promise<HardwareReport> {
  if (cached && !force) return cached

  const versionRun = await runFfmpeg(['-hide_banner', '-version'])
  const ffmpegVersion = versionRun.stdout.split(/\r?\n/)[0] ?? 'unknown'

  const encList = await runFfmpeg(['-hide_banner', '-encoders'])
  // Each encoder line looks like " V....D h264_nvenc   NVIDIA NVENC H.264 encoder"; the 2nd token is the name.
  const compiledIds = new Set(
    encList.stdout.split(/\r?\n/).map((line) => line.trim().split(/\s+/)[1]).filter(Boolean)
  )
  const encoders: EncoderProbe[] = []
  for (const c of CANDIDATES) {
    const compiled = compiledIds.has(c.id)
    const test = compiled ? await testEncoder(c.id) : { ok: false, error: 'Not included in this FFmpeg build' }
    encoders.push({ ...c, compiled, working: test.ok, error: test.error })
  }

  const selected = encoders.find((e) => e.working)?.id ?? 'libx264'
  const cpus = os.cpus()

  cached = {
    cpuModel: cpus[0]?.model.trim() ?? 'unknown',
    cpuThreads: cpus.length,
    totalRamGb: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    gpus: await getGpuNames(),
    ffmpegPath: getFfmpegPath(),
    ffmpegVersion,
    encoders,
    selectedEncoder: selected
  }
  return cached
}

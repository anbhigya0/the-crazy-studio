import type { Timeline, TimelineClip } from './timeline'

/**
 * Final Cut Pro 7 XML (xmeml v4), which Premiere Pro imports with File → Import.
 * One sequence; each exported clip sits on video track 1 and audio track 1 back to back, with a marker per question.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

function rate(fps: number): string {
  const ntsc = Math.abs(fps - Math.round(fps)) > 0.001
  return `<rate><timebase>${Math.round(fps)}</timebase><ntsc>${ntsc ? 'TRUE' : 'FALSE'}</ntsc></rate>`
}

/** The media file block; written in full the first time a file appears, then referenced by id. */
function fileBlock(c: TimelineClip, t: Timeline, seen: Set<string>): string {
  const id = `file-${c.id}`
  if (seen.has(id)) return `<file id="${esc(id)}"/>`
  seen.add(id)
  const frames = c.mediaFrames ?? c.sourceOut
  return [
    `<file id="${esc(id)}">`,
    `<name>${esc(c.path)}</name>`,
    // Relative to the XML. Premiere looks next to the XML first and otherwise asks to locate the file once.
    `<pathurl>${esc(encodeURI(c.path))}</pathurl>`,
    rate(t.fps),
    `<duration>${frames}</duration>`,
    '<media>',
    `<video><samplecharacteristics>${rate(t.fps)}<width>${t.width}</width><height>${t.height}</height><pixelaspectratio>square</pixelaspectratio><anamorphic>FALSE</anamorphic></samplecharacteristics></video>`,
    '<audio><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics><channelcount>2</channelcount></audio>',
    '</media>',
    '</file>'
  ].join('')
}

function clipItem(c: TimelineClip, t: Timeline, kind: 'video' | 'audio', seen: Set<string>): string {
  return [
    `<clipitem id="${esc(`${kind}-${c.id}`)}">`,
    `<name>${esc(c.name ?? c.path)}</name>`,
    '<enabled>TRUE</enabled>',
    `<duration>${c.mediaFrames ?? c.sourceOut}</duration>`,
    rate(t.fps),
    `<start>${c.start}</start><end>${c.end}</end><in>${c.sourceIn}</in><out>${c.sourceOut}</out>`,
    fileBlock(c, t, seen),
    kind === 'audio' ? '<sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>' : '',
    '</clipitem>'
  ].join('')
}

export function timelineToXmeml(t: Timeline): string {
  const seen = new Set<string>()
  const video = t.videoTracks.map((track) => `<track>${track.map((c) => clipItem(c, t, 'video', seen)).join('')}</track>`).join('')
  const audio = t.audioTracks.map((track) => `<track>${track.map((c) => clipItem(c, t, 'audio', seen)).join('')}</track>`).join('')
  const markers = (t.markers ?? []).map((m) => `<marker><name>${esc(m.name)}</name><comment></comment><in>${m.frame}</in><out>-1</out></marker>`).join('')
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE xmeml>',
    '<xmeml version="4">',
    '<sequence id="sequence-1">',
    `<name>${esc(t.name)}</name>`,
    `<duration>${t.durationFrames}</duration>`,
    rate(t.fps),
    '<media>',
    `<video><format><samplecharacteristics>${rate(t.fps)}<width>${t.width}</width><height>${t.height}</height><pixelaspectratio>square</pixelaspectratio><anamorphic>FALSE</anamorphic><fielddominance>none</fielddominance></samplecharacteristics></format>${video}</video>`,
    `<audio><numOutputChannels>2</numOutputChannels><format><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics></format>${audio}</audio>`,
    '</media>',
    markers,
    '</sequence>',
    '</xmeml>',
    ''
  ].join('\n')
}

/** Build the timeline for a set of exported clip files placed back to back. */
export function timelineForClips(
  name: string,
  size: { width: number; height: number },
  fps: number,
  files: { id: string; fileName: string; title: string; durationSec: number }[]
): Timeline {
  let at = 0
  const clips: TimelineClip[] = []
  const markers: { name: string; frame: number }[] = []
  for (const f of files) {
    const frames = Math.max(1, Math.round(f.durationSec * fps))
    clips.push({ id: f.id, path: f.fileName, name: f.title, start: at, end: at + frames, sourceIn: 0, sourceOut: frames, mediaFrames: frames })
    markers.push({ name: f.title, frame: at })
    at += frames
  }
  return { name, width: size.width, height: size.height, fps, durationFrames: at, videoTracks: [clips], audioTracks: [clips], captions: [], markers }
}

/**
 * Format-neutral description of a finished reel. The MP4 exporter and the
 * Premiere XML exporter both read this, so the two exports always match.
 */
export interface Timeline {
  name: string
  width: number // 1080 for a 9:16 reel
  height: number // 1920 for a 9:16 reel
  fps: number
  durationFrames: number
  videoTracks: TimelineClip[][]
  audioTracks: TimelineClip[][]
  captions: TimelineCaption[]
}

export interface TimelineClip {
  id: string
  /** Absolute path to the media file on this PC. */
  path: string
  /** Position on the timeline, in frames. */
  start: number
  end: number
  /** Range used from the source media, in frames. */
  sourceIn: number
  sourceOut: number
}

export interface TimelineCaption {
  text: string
  start: number
  end: number
}

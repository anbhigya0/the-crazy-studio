/**
 * Format-neutral description of a finished export. The MP4 exporter and the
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
  /** Named points on the timeline, e.g. "Q3 – A train covers…". */
  markers?: TimelineMarker[]
}

export interface TimelineClip {
  id: string
  /**
   * Media file. In the browser the app cannot know absolute paths, so this is the file name
   * next to the XML; Premiere finds it there or asks once to locate it.
   */
  path: string
  /** Display name in the editor. */
  name?: string
  /** Position on the timeline, in frames. */
  start: number
  end: number
  /** Range used from the source media, in frames. */
  sourceIn: number
  sourceOut: number
  /** Length of the whole media file, in frames. */
  mediaFrames?: number
}

export interface TimelineCaption {
  text: string
  start: number
  end: number
}

export interface TimelineMarker {
  name: string
  frame: number
}

import type { Timeline } from './timeline'
import type { QualityPreset } from '../render/encoderArgs'

export interface Mp4ExportOptions {
  outputPath: string
  quality: QualityPreset
}

/** Renders a timeline to an MP4 with the bundled FFmpeg and this PC's best encoder. */
export async function exportMp4(_timeline: Timeline, _options: Mp4ExportOptions): Promise<void> {
  throw new Error('MP4 export is not implemented yet.')
}

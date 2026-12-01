import type { Timeline } from './timeline'

/**
 * Writes the timeline as Final Cut Pro 7 XML (xmeml v4), the format
 * Premiere Pro imports via File > Import, keeping tracks, clip timing and media links.
 */
export async function exportPremiereXml(_timeline: Timeline, _outputPath: string): Promise<void> {
  throw new Error('Premiere XML export is not implemented yet.')
}

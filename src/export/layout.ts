import type { ClipSettings } from '../settings/clipSettings'

export interface Size {
  width: number
  height: number
}
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export function outputSize(aspect: ClipSettings['aspectRatio']): Size {
  if (aspect === '1:1') return { width: 1080, height: 1080 }
  if (aspect === '16:9') return { width: 1920, height: 1080 }
  return { width: 1080, height: 1920 }
}

export type FrameMode = 'blur-fill' | 'crop'

/**
 * How a source frame is placed in the output frame.
 * - blur-fill: the whole frame is visible (teacher and board), with a blurred, darkened copy filling the rest.
 * - crop: the frame fills the output and the sides are cut off.
 * When shapes already match, the frame is simply scaled and no background is needed.
 */
export function framePlan(src: Size, out: Size, mode: FrameMode): { background: Rect | null; foreground: Rect } {
  const cover = Math.max(out.width / src.width, out.height / src.height)
  const contain = Math.min(out.width / src.width, out.height / src.height)
  const centred = (s: number): Rect => {
    const w = Math.round(src.width * s)
    const h = Math.round(src.height * s)
    return { x: Math.round((out.width - w) / 2), y: Math.round((out.height - h) / 2), w, h }
  }
  const sameShape = Math.abs(src.width / src.height - out.width / out.height) < 0.01
  if (sameShape || mode === 'crop') return { background: null, foreground: centred(cover) }
  return { background: centred(cover), foreground: centred(contain) }
}

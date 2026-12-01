import type { VideoEncoderId } from '@shared/types'

export type QualityPreset = 'draft' | 'standard' | 'high'

/**
 * FFmpeg video-encoder arguments for each encoder and quality level.
 * The render pipeline picks the encoder from hardware detection, so the same
 * project renders on NVIDIA, AMD, Intel or CPU-only PCs.
 */
export function videoEncoderArgs(encoder: VideoEncoderId, quality: QualityPreset): string[] {
  const q = { draft: 30, standard: 23, high: 19 }[quality]
  switch (encoder) {
    case 'h264_nvenc':
      return ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', String(q), '-b:v', '0']
    case 'h264_amf':
      return ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', String(q), '-qp_p', String(q)]
    case 'h264_qsv':
      return ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', String(q)]
    case 'libx264':
    default:
      return ['-c:v', 'libx264', '-preset', quality === 'draft' ? 'veryfast' : 'medium', '-crf', String(q)]
  }
}

/** Arguments every MP4 export shares: broadly compatible pixel format and fast-start for social upload. */
export const MP4_COMMON_ARGS = ['-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k']

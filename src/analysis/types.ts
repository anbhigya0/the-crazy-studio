import type { ClipSettings } from '../settings/clipSettings'

/** A time range in seconds of the source video. */
export interface Range {
  start: number
  end: number
}

/** One detected question, ready for review (W4) and export (W5). */
export interface ClipCandidate {
  id: string
  question_number: number
  question_title: string
  /** Outer bounds of the clip in the source video, seconds. */
  start_time: number
  end_time: number
  /** Length after removing long pauses (equals end - start when none are removed). */
  duration: number
  /** Parts of the source that are kept, in order. One range unless pauses are removed. */
  ranges: Range[]
  transcript: string
  /** 0..1. Never 1: detection is never certain. */
  confidence: number
  detection_reason: string
  warnings: string[]
  status: 'pending' | 'approved' | 'rejected'
  /** True once the user moved its start or end. */
  edited?: boolean
  /** The boundaries as detected, so the user can go back to them. */
  detected?: { start_time: number; end_time: number; ranges: Range[]; duration: number; transcript: string }
}

export interface Analysis {
  version: 1
  engine: 'rules' | 'claude'
  createdAt: string
  /** The settings the clips were cut with. */
  settings: ClipSettings
  intro: Range | null
  outro: Range | null
  clips: ClipCandidate[]
  /** Messages for the user about the run as a whole. */
  notes: string[]
}

export const MAX_CONFIDENCE = 0.95

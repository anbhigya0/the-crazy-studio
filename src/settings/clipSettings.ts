import { z } from 'zod/v4'

/**
 * How the teacher wants the video cut. Filled from the voice note (rules or Claude),
 * then shown as editable controls. Later phases (detection, export) read only this.
 */
export const ClipSettingsSchema = z.object({
  splitEachQuestion: z.boolean().describe('Make one clip per question'),
  includeFullSolution: z.boolean().describe('Keep the complete explanation/solution in each clip'),
  removeIntro: z.boolean().describe('Drop greetings and introductions before the first question'),
  removeOutro: z.boolean().describe('Drop goodbyes / subscribe requests after the last solution'),
  removeLongPauses: z.boolean().describe('Cut silent gaps inside clips'),
  pauseThresholdSec: z.number().min(0.5).max(10).describe('Pauses longer than this are cut when removeLongPauses is on'),
  keepTeacherVisible: z.boolean().describe('Frame the vertical video so the teacher stays visible'),
  subtitles: z.boolean().describe('Burn subtitles into the video'),
  maxClipSec: z.number().min(10).max(600).nullable().describe('Preferred maximum clip length in seconds, or null for no limit'),
  aspectRatio: z.enum(['9:16', '1:1', '16:9']),
  quality: z.enum(['draft', 'standard', 'high']),
  onlyQuestions: z.array(z.number().int().min(1).max(200)).nullable().describe('Only these question numbers, or null for all'),
  otherInstructions: z.array(z.string()).describe('Instructions the app cannot act on automatically, in the teacher’s words')
})

export type ClipSettings = z.infer<typeof ClipSettingsSchema>

export const DEFAULT_SETTINGS: ClipSettings = {
  splitEachQuestion: true,
  includeFullSolution: true,
  removeIntro: true,
  removeOutro: true,
  removeLongPauses: false,
  pauseThresholdSec: 2,
  keepTeacherVisible: true,
  subtitles: false,
  maxClipSec: null,
  aspectRatio: '9:16',
  quality: 'standard',
  onlyQuestions: null,
  otherInstructions: []
}

/** Why a setting has its value: which words of the voice note set it. Shown next to each control. */
export interface SettingReason {
  field: keyof ClipSettings
  value: unknown
  /** The words from the voice note that triggered it. */
  evidence: string
}

export interface InterpretedSettings {
  settings: ClipSettings
  reasons: SettingReason[]
  source: 'rules' | 'claude' | 'manual'
  /** The transcript the settings came from. */
  instruction: string
}

import type { VideoInfo } from '../media/videoInfo'
import type { Transcript } from '../transcribe/transcript'
import type { InterpretedSettings } from '../settings/clipSettings'
import type { Analysis } from '../analysis/types'

export const PROJECT_SCHEMA_VERSION = 1

/** Identifies the source video without storing it: browsers cannot keep a path, and copying 500 MB into storage is wasteful. */
export interface SourceRef {
  name: string
  sizeBytes: number
  lastModified: number
  type: string
  info: VideoInfo
}

/** One video being turned into reels. Stored in IndexedDB. Later phases fill the null sections. */
export interface Project {
  schemaVersion: number
  id: string
  name: string
  createdAt: string
  updatedAt: string
  source: SourceRef
  /**
   * Chrome/Edge desktop only: a handle that lets the app reopen the same file later (after asking permission).
   * Other browsers ask the user to pick the file again.
   */
  fileHandle?: FileSystemFileHandle
  /** Speech-to-text of the source video (W1). Missing in projects saved before W1. */
  transcript?: Transcript | null
  /** The teacher's spoken clipping instructions (W2). */
  voiceNote: VoiceNote | null
  /** Clipping settings interpreted from the voice note and adjusted by the user (W2). */
  settings: InterpretedSettings | null
  /** Detected question clips (W3), reviewed in W4. */
  analysis: Analysis | null
}

export interface VoiceNote {
  audio: Blob
  mimeType: string
  name: string
  source: 'recorded' | 'uploaded' | 'typed'
  createdAt: string
  /** What the teacher said, as recognised (and possibly corrected by hand). */
  text: string | null
}

/** File-name-safe slug; keeps letters of any script (Hindi included). */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKC')
    .replace(/\.[^.]+$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 48)
    .replace(/-+$/, '')
  return slug || 'video'
}

/** Sortable, readable id: `20261201-161530-lecture-1-x7k2`. The random tail avoids collisions. */
export function makeProjectId(fileName: string, now: Date, random = Math.random): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
  const tail = Math.floor(random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0')
  return `${stamp}-${slugify(fileName)}-${tail}`
}

export function newProject(file: { name: string; size: number; lastModified: number; type: string }, info: VideoInfo, now = new Date()): Project {
  const iso = now.toISOString()
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: makeProjectId(file.name, now),
    name: file.name.replace(/\.[^.]+$/, ''),
    createdAt: iso,
    updatedAt: iso,
    source: { name: file.name, sizeBytes: file.size, lastModified: file.lastModified, type: file.type, info },
    voiceNote: null,
    settings: null,
    analysis: null
  }
}

/** True when `file` is very likely the same file the project was made from. */
export function isSameSource(file: { name: string; size: number; lastModified: number }, source: SourceRef): boolean {
  return file.size === source.sizeBytes && file.name === source.name && file.lastModified === source.lastModified
}

/** Same check, but allowing a changed name/date (e.g. re-downloaded or picked from the phone gallery). */
export function isProbablySameSource(file: { size: number }, source: SourceRef): boolean {
  return file.size === source.sizeBytes
}

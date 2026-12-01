import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import type { VideoInfo } from '../media/videoInfo'
import { checkVideo } from '../media/videoInfo'
import { isProbablySameSource, isSameSource, makeProjectId, newProject, slugify } from './project'
import { ProjectDb } from './projectDb'

const info: VideoInfo = {
  container: 'MP4',
  durationSec: 754,
  hasVideo: true,
  hasAudio: true,
  width: 1920,
  height: 1080,
  rotation: 0,
  fps: 30,
  videoCodec: 'avc',
  audioCodec: 'aac',
  audioSampleRate: 48000,
  audioChannels: 2,
  canDecodeVideo: true,
  canDecodeAudio: true
}
const file = { name: 'Physics Class 10: Ch-3.mp4', size: 123_456_789, lastModified: 1_700_000_000_000, type: 'video/mp4' }

describe('ids', () => {
  it('slugifies safely and keeps Hindi letters', () => {
    expect(slugify('Physics Class 10: Ch-3 (Final)?.mp4')).toBe('physics-class-10-ch-3-final')
    expect(slugify('गणित प्रश्न.mp4')).toMatch(/^[\p{L}\p{N}-]+$/u)
    expect(slugify('???.mp4')).toBe('video')
  })

  it('makes sortable ids with a random tail', () => {
    const id = makeProjectId('Lecture 1.mp4', new Date(2026, 11, 1, 9, 5, 7), () => 0.5)
    expect(id).toMatch(/^20261201-090507-lecture-1-[0-9a-z]{4}$/)
  })
})

describe('source matching', () => {
  const p = newProject(file, info)
  it('exact match needs name, size and date', () => {
    expect(isSameSource(file, p.source)).toBe(true)
    expect(isSameSource({ ...file, lastModified: 1 }, p.source)).toBe(false)
  })
  it('probable match only needs the size (phone galleries rename files)', () => {
    expect(isProbablySameSource({ size: file.size }, p.source)).toBe(true)
    expect(isProbablySameSource({ size: 1 }, p.source)).toBe(false)
  })
})

describe('checkVideo', () => {
  it('accepts a normal lecture', () => {
    expect(checkVideo(info, file.size, false)).toEqual({ errors: [], warnings: [] })
  })
  it('rejects video without audio', () => {
    expect(checkVideo({ ...info, hasAudio: false }, 1, false).errors[0]).toMatch(/no audio/)
  })
  it('warns about decoders and big files on phones', () => {
    const r = checkVideo({ ...info, canDecodeVideo: false, videoCodec: 'hevc' }, 2 * 1024 ** 3, true)
    expect(r.errors).toEqual([])
    expect(r.warnings.join(' ')).toMatch(/hevc/)
    expect(r.warnings.join(' ')).toMatch(/1\.5 GB/)
  })
})

describe('ProjectDb', () => {
  it('saves, lists newest first, loads and deletes', async () => {
    const db = new ProjectDb(new IDBFactory(), 'test-db')
    const a = newProject(file, info, new Date(2026, 11, 1, 10))
    const b = newProject({ ...file, name: 'Second.mp4' }, info, new Date(2026, 11, 1, 11))
    await db.put(a)
    await db.put(b)

    const list = await db.list()
    expect(list.map((p) => p.name)).toEqual(['Second', 'Physics Class 10: Ch-3'])
    expect(list[0]).toMatchObject({ durationSec: 754, canReopenDirectly: false })

    const loaded = await db.get(a.id)
    expect(loaded?.source.info.width).toBe(1920)
    expect(loaded?.analysis).toBeNull()

    await db.delete(a.id)
    expect((await db.list()).map((p) => p.id)).toEqual([b.id])
    expect(await db.get('missing')).toBeNull()
    db.close()
  })

  it('does not block another tab from deleting or upgrading the database', async () => {
    const factory = new IDBFactory()
    const db = new ProjectDb(factory, 'test-db-3')
    await db.put(newProject(file, info))
    const result = await new Promise((resolve) => {
      const r = factory.deleteDatabase('test-db-3')
      r.onsuccess = () => resolve('deleted')
      r.onblocked = () => resolve('blocked')
    })
    expect(result).toBe('deleted')
    // The app reconnects on next use.
    expect(await db.list()).toEqual([])
    db.close()
  })

  it('refuses projects from a newer schema', async () => {
    const db = new ProjectDb(new IDBFactory(), 'test-db-2')
    await db.put({ ...newProject(file, info), id: 'future', schemaVersion: 99 })
    await expect(db.get('future')).rejects.toThrow(/newer version/)
    db.close()
  })
})

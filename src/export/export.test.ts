import { describe, expect, it } from 'vitest'
import { clipFileName, exportFolderName, uniqueNames } from './fileNames'
import { framePlan, outputSize } from './layout'
import { timelineForClips, timelineToXmeml } from './premiereXml'
import { makeTimeMap, totalLength } from './timeMap'

describe('makeTimeMap', () => {
  const map = makeTimeMap([
    { start: 10, end: 17 },
    { start: 18, end: 23 },
    { start: 24, end: 30 }
  ])
  it('shifts later ranges back by the removed gaps', () => {
    expect(map(10)).toBe(0)
    expect(map(16.5)).toBeCloseTo(6.5)
    expect(map(18)).toBe(7)
    expect(map(24)).toBe(12)
    expect(map(29.9)).toBeCloseTo(17.9)
  })
  it('drops time in gaps and outside the clip', () => {
    expect(map(17.5)).toBeNull()
    expect(map(9)).toBeNull()
    expect(map(30)).toBeNull()
  })
  it('totalLength', () => {
    expect(totalLength([{ start: 10, end: 17 }, { start: 18, end: 23 }])).toBe(12)
  })
})

describe('layout', () => {
  it('output sizes', () => {
    expect(outputSize('9:16')).toEqual({ width: 1080, height: 1920 })
    expect(outputSize('1:1')).toEqual({ width: 1080, height: 1080 })
    expect(outputSize('16:9')).toEqual({ width: 1920, height: 1080 })
  })
  it('16:9 lecture into a vertical reel: whole frame visible on a blurred fill', () => {
    const p = framePlan({ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, 'blur-fill')
    expect(p.foreground).toEqual({ x: 0, y: 656, w: 1080, h: 608 })
    expect(p.background).toEqual({ x: -1166, y: 0, w: 3413, h: 1920 }) // (1080 − 3413) / 2 = −1166.5, rounded
  })
  it('crop mode fills the frame and cuts the sides', () => {
    const p = framePlan({ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, 'crop')
    expect(p.background).toBeNull()
    expect(p.foreground.h).toBe(1920)
    expect(p.foreground.x).toBeLessThan(0)
  })
  it('same shape needs no background', () => {
    expect(framePlan({ width: 1920, height: 1080 }, { width: 1920, height: 1080 }, 'blur-fill')).toEqual({ background: null, foreground: { x: 0, y: 0, w: 1920, h: 1080 } })
  })
})

describe('file names', () => {
  it('sortable, safe names', () => {
    expect(clipFileName(3, 'A train: 300 km / 5 h?')).toBe('Q03 - A train 300 km 5 h.mp4')
    expect(clipFileName(12, 'प्रश्न: ट्रेन की चाल')).toBe('Q12 - प्रश्न ट्रेन की चाल.mp4')
    expect(clipFileName(1, '...')).toBe('Q01.mp4')
  })
  it('unique within one export', () => {
    expect(uniqueNames(['Q01.mp4', 'q01.mp4', 'Q02.mp4', 'Q01.mp4'])).toEqual(['Q01.mp4', 'q01.mp4 (2)'.replace('.mp4 (2)', ' (2).mp4'), 'Q02.mp4', 'Q01 (3).mp4'])
  })
  it('folder name has a date', () => {
    expect(exportFolderName('Lecture 1', new Date(2026, 11, 1, 9, 5))).toBe('Lecture 1 – reels 2026-12-01 09.05')
  })
})

describe('Premiere XML', () => {
  const t = timelineForClips('Physics <Class 10> & more', { width: 1080, height: 1920 }, 30, [
    { id: 'q1', fileName: 'Q01 - Train.mp4', title: 'Q1 – Train', durationSec: 21.27 },
    { id: 'q2', fileName: 'Q02 - Car & bus.mp4', title: 'Q2 – Car & bus', durationSec: 19.57 }
  ])
  const xml = timelineToXmeml(t)

  it('places clips back to back in frames', () => {
    expect(t.videoTracks[0].map((c) => [c.start, c.end])).toEqual([
      [0, 638],
      [638, 1225]
    ])
    expect(t.durationFrames).toBe(1225)
    expect(t.markers).toEqual([
      { name: 'Q1 – Train', frame: 0 },
      { name: 'Q2 – Car & bus', frame: 638 }
    ])
  })

  it('writes xmeml v4 with a vertical sequence, video+audio items and markers', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4">')).toBe(true)
    expect(xml).toContain('<width>1080</width><height>1920</height>')
    expect(xml.match(/<clipitem /g)).toHaveLength(4)
    expect(xml.match(/<marker>/g)).toHaveLength(2)
    expect(xml).toContain('<sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>')
  })

  it('describes each file once and references it afterwards', () => {
    expect(xml.match(/<file id="file-q1">/g)).toHaveLength(1)
    expect(xml).toContain('<file id="file-q1"/>')
  })

  it('escapes names and URL-encodes paths', () => {
    expect(xml).toContain('<name>Physics &lt;Class 10&gt; &amp; more</name>')
    expect(xml).toContain('<pathurl>Q02%20-%20Car%20&amp;%20bus.mp4</pathurl>')
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/)
  })
})

/** "Q03 - A train covers 300 km.mp4" — sorts in question order, safe on Windows, macOS, Android and iOS. */
export function clipFileName(questionNumber: number, title: string, ext = 'mp4'): string {
  const clean = title
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 60)
    .trim()
  const n = String(questionNumber).padStart(2, '0')
  return clean ? `Q${n} - ${clean}.${ext}` : `Q${n}.${ext}`
}

/** Make names unique within one export ("… (2).mp4"). */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((n) => {
    const key = n.toLowerCase()
    const count = seen.get(key) ?? 0
    seen.set(key, count + 1)
    if (!count) return n
    const dot = n.lastIndexOf('.')
    return `${n.slice(0, dot)} (${count + 1})${n.slice(dot)}`
  })
}

export function exportFolderName(projectName: string, when = new Date()): string {
  const p = (x: number) => String(x).padStart(2, '0')
  const stamp = `${when.getFullYear()}-${p(when.getMonth() + 1)}-${p(when.getDate())} ${p(when.getHours())}.${p(when.getMinutes())}`
  const base = projectName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().slice(0, 50) || 'export'
  return `${base} – reels ${stamp}`
}

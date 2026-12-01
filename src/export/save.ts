import { Zip, ZipPassThrough } from 'fflate'

/** Where exported files go: a folder the user picks (desktop Chrome/Edge) or one ZIP download (everywhere else). */
export interface ExportSink {
  kind: 'folder' | 'zip'
  label: string
  write(name: string, data: Blob | ArrayBuffer | string): Promise<void>
  /** Finish: closes the folder or downloads the ZIP. */
  finish(): Promise<void>
  /** Throw away a ZIP in progress (a folder keeps what was written). */
  abort(): void
}

type DirWindow = Window & { showDirectoryPicker?: (o?: { id?: string; mode?: 'readwrite'; startIn?: string }) => Promise<FileSystemDirectoryHandle> }

export function canPickFolder(): boolean {
  return typeof (window as DirWindow).showDirectoryPicker === 'function' && !/Mobi|Android|iPhone|iPad/.test(navigator.userAgent)
}

/** Ask for a folder, then create a sub-folder for this export. Returns null if the user cancelled. */
export async function folderSink(subfolder: string): Promise<ExportSink | null> {
  let root: FileSystemDirectoryHandle
  try {
    root = await (window as DirWindow).showDirectoryPicker!({ id: 'crazy-studio-exports', mode: 'readwrite', startIn: 'videos' })
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return null
    throw e
  }
  const dir = await root.getDirectoryHandle(subfolder, { create: true })
  return {
    kind: 'folder',
    label: `${root.name}/${subfolder}`,
    async write(name, data) {
      const fh = await dir.getFileHandle(name, { create: true })
      const w = await fh.createWritable()
      await w.write(data)
      await w.close()
    },
    async finish() {},
    abort() {}
  }
}

/** Files are stored uncompressed (videos do not compress further) and streamed into the ZIP as they finish. */
export function zipSink(zipName: string): ExportSink {
  const parts: Uint8Array[] = []
  let failed: Error | null = null
  const zip = new Zip((err, chunk) => {
    if (err) failed = err
    else parts.push(chunk)
  })
  return {
    kind: 'zip',
    label: zipName,
    async write(name, data) {
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : new Uint8Array(data)
      const entry = new ZipPassThrough(name)
      entry.mtime = new Date()
      zip.add(entry)
      entry.push(bytes, true)
      if (failed) throw failed
    },
    async finish() {
      zip.end()
      if (failed) throw failed
      const blob = new Blob(parts as BlobPart[], { type: 'application/zip' })
      downloadBlob(blob, zipName)
    },
    abort() {
      parts.length = 0
    }
  }
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Give the browser time to start the download before freeing the memory.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

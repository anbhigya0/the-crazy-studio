/** Picking files in every browser: the File System Access picker where it exists (keeps a reusable handle), a plain <input type=file> elsewhere. */

export interface PickedFile {
  file: File
  handle?: FileSystemFileHandle
}

type PickerWindow = Window & {
  showOpenFilePicker?: (options?: {
    types?: { description: string; accept: Record<string, string[]> }[]
    excludeAcceptAllOption?: boolean
    multiple?: boolean
  }) => Promise<FileSystemFileHandle[]>
}

const VIDEO_TYPES = {
  description: 'Videos',
  accept: { 'video/*': ['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi'] }
}

/** True on desktop Chrome/Edge, where the app can remember the picked file between visits. */
export function canRememberFiles(): boolean {
  const isMobile = /Mobi|Android|iPhone|iPad/.test(navigator.userAgent)
  return !isMobile && typeof (window as PickerWindow).showOpenFilePicker === 'function'
}

/** Returns null if the user cancelled. */
export async function pickVideo(): Promise<PickedFile | null> {
  const w = window as PickerWindow
  if (canRememberFiles()) {
    try {
      const [handle] = await w.showOpenFilePicker!({ types: [VIDEO_TYPES], multiple: false })
      return { file: await handle.getFile(), handle }
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return null
      // Some embedded browsers expose the API but block it; fall back to the input.
    }
  }
  return pickWithInput('video/*')
}

/** Classic file input. Resolves null on cancel where the browser reports it (`cancel` event); otherwise stays pending harmlessly. */
export function pickWithInput(accept: string): Promise<PickedFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.style.display = 'none'
    document.body.appendChild(input)
    const done = (r: PickedFile | null) => {
      input.remove()
      resolve(r)
    }
    input.addEventListener('change', () => done(input.files?.[0] ? { file: input.files[0] } : null), { once: true })
    input.addEventListener('cancel', () => done(null), { once: true })
    input.click()
  })
}

/** Reopen a remembered file. Returns null if permission was refused or the file is gone. */
export async function reopenHandle(handle: FileSystemFileHandle): Promise<File | null> {
  const h = handle as FileSystemFileHandle & {
    queryPermission?: (o: { mode: 'read' }) => Promise<PermissionState>
    requestPermission?: (o: { mode: 'read' }) => Promise<PermissionState>
  }
  try {
    let state = (await h.queryPermission?.({ mode: 'read' })) ?? 'granted'
    if (state !== 'granted') state = (await h.requestPermission?.({ mode: 'read' })) ?? 'denied'
    if (state !== 'granted') return null
    return await handle.getFile()
  } catch {
    return null
  }
}

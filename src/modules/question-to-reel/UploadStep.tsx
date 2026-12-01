import { useEffect, useState, type DragEvent } from 'react'
import { readVideoInfo, checkVideo } from '../../media/videoInfo'
import { canRememberFiles, pickVideo, pickWithInput, reopenHandle, type PickedFile } from '../../media/pickFile'
import { isProbablySameSource, isSameSource, newProject } from '../../project/project'
import type { ProjectDb, ProjectSummary } from '../../project/projectDb'
import { formatDuration } from '../../lib/format'
import type { OpenState } from './QuestionToReel'

interface Props {
  db: ProjectDb
  onOpen(state: OpenState): void
}

const isMobile = () => /Mobi|Android|iPhone|iPad/.test(navigator.userAgent)

export default function UploadStep({ db, onOpen }: Props) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [recent, setRecent] = useState<ProjectSummary[]>([])

  useEffect(() => {
    db.list().then(setRecent).catch(() => setRecent([]))
  }, [db])

  const createFrom = async (picked: PickedFile) => {
    setError(null)
    setBusy(`Reading “${picked.file.name}”…`)
    try {
      const info = await readVideoInfo(picked.file)
      const check = checkVideo(info, picked.file.size, isMobile())
      if (check.errors.length) throw new Error(check.errors.join(' '))
      const project = newProject(picked.file, info)
      if (picked.handle) project.fileHandle = picked.handle
      await db.put(project)
      onOpen({ project, file: picked.file })
    } catch (e) {
      setError((e as Error).message || String(e))
    } finally {
      setBusy(null)
    }
  }

  const choose = async () => {
    const picked = await pickVideo()
    if (picked) await createFrom(picked)
  }

  const onDrop = async (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (busy) return
    const item = e.dataTransfer.items?.[0] as (DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }) | undefined
    const file = e.dataTransfer.files[0]
    if (!file) return
    // Chrome/Edge can also give a handle for dropped files, so the project can be reopened later.
    let handle: FileSystemFileHandle | undefined
    if (canRememberFiles() && item?.getAsFileSystemHandle) {
      const h = await item.getAsFileSystemHandle().catch(() => null)
      if (h?.kind === 'file') handle = h as FileSystemFileHandle
    }
    await createFrom({ file, handle })
  }

  const reopen = async (summary: ProjectSummary) => {
    setError(null)
    try {
      const project = await db.get(summary.id)
      if (!project) throw new Error('This project no longer exists.')
      let file: File | null = null
      if (project.fileHandle) file = await reopenHandle(project.fileHandle)
      if (!file) {
        setBusy(`Select “${project.source.name}” again to continue.`)
        file = (await pickWithInput('video/*'))?.file ?? null
        setBusy(null)
        if (!file) return
      }
      if (!isSameSource(file, project.source) && !isProbablySameSource(file, project.source)) {
        throw new Error(`That is a different file. This project was made from “${project.source.name}”.`)
      }
      onOpen({ project, file })
    } catch (e) {
      setBusy(null)
      setError((e as Error).message)
    }
  }

  const remove = async (id: string) => {
    await db.delete(id)
    setRecent(await db.list())
  }

  return (
    <div className="upload">
      <div
        className={`dropzone${dragging ? ' dragging' : ''}${busy ? ' busy' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          if (!busy) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        {busy ? (
          <>
            <div className="spinner" aria-hidden />
            <p>{busy}</p>
          </>
        ) : (
          <>
            <p className="drop-title">Add a 10–15 minute teaching video</p>
            <p className="muted">
              <span className="desktop-only">Drop it here or choose it. </span>MP4, MOV, MKV or WebM. The video stays on this device.
            </p>
            <button className="primary" onClick={choose}>
              Choose video
            </button>
          </>
        )}
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {recent.length > 0 && (
        <div className="recent">
          <h2>Recent projects</h2>
          <ul>
            {recent.slice(0, 10).map((p) => (
              <li key={p.id}>
                <button className="row" onClick={() => reopen(p)} disabled={!!busy}>
                  <span className="row-title">{p.name}</span>
                  <span className="muted small">
                    {formatDuration(p.durationSec)} · {new Date(p.createdAt).toLocaleString()}
                  </span>
                </button>
                <button className="icon" title="Remove from list" aria-label={`Remove ${p.name}`} onClick={() => remove(p.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

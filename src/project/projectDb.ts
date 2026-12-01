import { PROJECT_SCHEMA_VERSION, type Project } from './project'

const DB_NAME = 'crazy-studio'
const DB_VERSION = 1
const STORE = 'projects'

export interface ProjectSummary {
  id: string
  name: string
  createdAt: string
  durationSec: number
  sourceName: string
  canReopenDirectly: boolean
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

/** Projects stored in the browser's IndexedDB. Nothing leaves the device. */
export class ProjectDb {
  private dbPromise: Promise<IDBDatabase> | null = null

  constructor(private readonly factory: IDBFactory = indexedDB, private readonly name = DB_NAME) {}

  private db(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise((resolve, reject) => {
      const open = this.factory.open(this.name, DB_VERSION)
      open.onupgradeneeded = () => {
        const db = open.result
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('createdAt', 'createdAt')
        }
      }
      open.onsuccess = () => {
        const db = open.result
        // Another tab (or a newer version of the site) needs to upgrade or delete the database:
        // let go of it instead of blocking that tab (ERROR_LOG W-004).
        db.onversionchange = () => {
          db.close()
          this.dbPromise = null
        }
        resolve(db)
      }
      open.onerror = () => reject(open.error)
      open.onblocked = () => reject(new Error('The project database is open in another tab with an older version. Close other tabs and reload.'))
    })
    return this.dbPromise
  }

  private async store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.db()).transaction(STORE, mode).objectStore(STORE)
  }

  async put(project: Project): Promise<void> {
    await req((await this.store('readwrite')).put({ ...project, updatedAt: new Date().toISOString() }))
  }

  async get(id: string): Promise<Project | null> {
    const p = (await req((await this.store('readonly')).get(id))) as Project | undefined
    if (!p) return null
    if (p.schemaVersion > PROJECT_SCHEMA_VERSION) throw new Error('This project was saved by a newer version of the site. Reload the page.')
    return p
  }

  async delete(id: string): Promise<void> {
    await req((await this.store('readwrite')).delete(id))
  }

  /** Newest first. */
  async list(): Promise<ProjectSummary[]> {
    const all = (await req((await this.store('readonly')).getAll())) as Project[]
    return all
      .filter((p) => p && typeof p.id === 'string' && p.source)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => ({
        id: p.id,
        name: p.name,
        createdAt: p.createdAt,
        durationSec: p.source.info.durationSec,
        sourceName: p.source.name,
        canReopenDirectly: !!p.fileHandle
      }))
  }

  close(): void {
    this.dbPromise?.then((db) => db.close())
    this.dbPromise = null
  }
}

import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc'
import type { StudioApi } from '@shared/types'

const api: StudioApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC.appInfo),
  detectHardware: () => ipcRenderer.invoke(IPC.detectHardware)
}

contextBridge.exposeInMainWorld('studio', api)

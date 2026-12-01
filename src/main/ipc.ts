import { app, ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type { AppInfo } from '@shared/types'
import { detectHardware } from './ffmpeg/hardware'

export function registerIpc(): void {
  ipcMain.handle(IPC.appInfo, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: `${process.platform} ${process.arch}`
  }))

  ipcMain.handle(IPC.detectHardware, (_e, force?: boolean) => detectHardware(!!force))
}

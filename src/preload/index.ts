import { contextBridge, ipcRenderer, webUtils } from 'electron'

const ALLOWED = /^(settings|shortcuts|app|win|search|plugins|ai|life|stash|ball|menu|qa):/

const api = {
  platform: process.platform,
  invoke: <T = unknown>(channel: string, ...args: unknown[]): Promise<T> => {
    if (!ALLOWED.test(channel)) return Promise.reject(new Error(`blocked channel ${channel}`))
    return ipcRenderer.invoke(channel, ...args) as Promise<T>
  },
  send: (channel: string, ...args: unknown[]): void => {
    if (ALLOWED.test(channel)) ipcRenderer.send(channel, ...args)
  },
  on: (channel: string, cb: (...args: any[]) => void): (() => void) => {
    const l = (_e: Electron.IpcRendererEvent, ...a: unknown[]): void => cb(...a)
    ipcRenderer.on(channel, l)
    return () => ipcRenderer.removeListener(channel, l)
  },
  pathForFile: (file: File): string => webUtils.getPathForFile(file)
}

contextBridge.exposeInMainWorld('orbit', api)

export type OrbitBridge = typeof api

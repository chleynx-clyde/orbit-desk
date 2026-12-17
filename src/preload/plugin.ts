import { contextBridge, ipcRenderer, webUtils } from 'electron'

type EnterCb = (e: { code: string; type: string; payload: unknown; pluginId: string }) => void

const call = (method: string, ...args: unknown[]): Promise<any> => ipcRenderer.invoke('plugin:api', method, ...args)

let enterCbs: EnterCb[] = []
let enterData: any = null
let subInputCb: ((text: string) => void) | null = null
let subKeyCb: ((key: string) => void) | null = null
const aiStreams = new Map<string, (t: string) => void>()

ipcRenderer.on('plugin:sub-input', (_e, text: string) => subInputCb?.(text))
ipcRenderer.on('plugin:sub-input-key', (_e, key: string) => subKeyCb?.(key))
ipcRenderer.on('plugin:ai-delta', (_e, id: string, d: string) => aiStreams.get(id)?.(d))

// 页面加载（包括插件内部跳转）后主动拉取进入参数
void call('getEnter').then((e) => {
  enterData = e
  for (const cb of enterCbs) cb(e)
})

const orbit = {
  /** 插件被打开时回调：{ code, type, payload } */
  onPluginEnter(cb: EnterCb): void {
    enterCbs.push(cb)
    if (enterData) cb(enterData)
  },
  /** 使用主搜索框作为插件输入框 */
  setSubInput(onChange: (text: string) => void, placeholder = '', onKey?: (key: string) => void): Promise<void> {
    subInputCb = onChange
    subKeyCb = onKey ?? null
    return call('setSubInput', placeholder)
  },
  removeSubInput: (): Promise<void> => {
    subInputCb = null
    return call('removeSubInput')
  },
  setSubInputValue: (v: string): Promise<void> => call('setSubInputValue', v),
  setHeight: (h: number): Promise<void> => call('setHeight', h),
  hideMainWindow: (): Promise<void> => call('hideMainWindow'),
  outPlugin: (): Promise<void> => call('outPlugin'),
  redirect: (pluginId: string, code: string, payload?: unknown): Promise<void> => call('redirect', pluginId, code, payload),

  copyText: (t: string): Promise<void> => call('copyText', t),
  copyImage: (img: string): Promise<void> => call('copyImage', img),
  readText: (): Promise<string> => call('readText'),
  readImage: (): Promise<string | null> => call('readImage'),
  pasteText: (t: string): Promise<void> => call('pasteText', t),

  notify: (title: string, body?: string): Promise<void> => call('notify', title, body),
  openExternal: (url: string): Promise<void> => call('openExternal', url),
  /** 打开 Orbit 设置（如 'ai' 模型配置页） */
  openSettings: (section?: string): Promise<void> => call('openSettings', section),
  openPath: (p: string): Promise<string> => call('openPath', p),
  showItemInFolder: (p: string): Promise<void> => call('showItemInFolder', p),
  getPath: (name: 'data' | 'plugin' | 'home' | 'downloads' | 'desktop' | 'documents' | 'temp'): Promise<string> => call('getPath', name),
  pathForFile: (f: File): string => webUtils.getPathForFile(f),

  /** 由主进程代发请求（无 CORS 限制） */
  http: (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<{ status: number; ok: boolean; headers: Record<string, string>; text: string }> =>
    call('http', url, init),

  ai: {
    available: (): Promise<boolean> => call('aiAvailable'),
    chat: async (
      opts: { messages: { role: string; content: string }[]; system?: string; temperature?: number; model?: string; providerId?: string },
      onDelta?: (t: string) => void
    ): Promise<string> => {
      const id = Math.random().toString(36).slice(2)
      if (onDelta) aiStreams.set(id, onDelta)
      try {
        return await ipcRenderer.invoke('plugin:ai-chat', id, opts)
      } finally {
        aiStreams.delete(id)
      }
    }
  },

  /** macOS 本地 OCR：image 可为 dataURL 或文件路径 */
  ocr: (image: string): Promise<{ text: string; lines: { text: string; confidence: number }[] }> => call('ocr', image),
  /** 交互式截图，返回 dataURL（取消返回 null） */
  screenCapture: (): Promise<string | null> => call('screenCapture'),

  db: {
    get: (k: string): Promise<any> => call('dbGet', k),
    set: (k: string, v: unknown): Promise<void> => call('dbSet', k, v),
    remove: (k: string): Promise<void> => call('dbRemove', k),
    all: (): Promise<Record<string, unknown>> => call('dbAll')
  },

  /** 调用插件 script.js 中 methods 导出的 Node 方法 */
  invoke: (name: string, ...args: unknown[]): Promise<any> => call('invoke', name, ...args)
}

contextBridge.exposeInMainWorld('orbit', orbit)

import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import { mkdirSync } from 'fs'

export const isDev = !app.isPackaged
export const isMac = process.platform === 'darwin'
/** 自检模式：不抢焦点、不注册全局快捷键、不读剪贴板 */
export const qaMode = !!process.env.ORBIT_QA

function ensure(dir: string): string {
  mkdirSync(dir, { recursive: true })
  return dir
}

export const paths = {
  get userData(): string {
    return app.getPath('userData')
  },
  get data(): string {
    return ensure(join(this.userData, 'data'))
  },
  get plugins(): string {
    return ensure(join(this.userData, 'plugins'))
  },
  get pluginData(): string {
    return ensure(join(this.userData, 'plugin-data'))
  },
  get iconCache(): string {
    return ensure(join(this.userData, 'cache', 'icons'))
  },
  get clipImages(): string {
    return ensure(join(this.userData, 'stash', 'images'))
  },
  get assets(): string {
    return ensure(join(this.userData, 'assets'))
  },
  get temp(): string {
    return ensure(join(app.getPath('temp'), 'orbit'))
  },
  /** 打包后 resources 被 asarUnpack 解出 */
  get resources(): string {
    return app.isPackaged
      ? join(process.resourcesPath, 'app.asar.unpacked', 'resources')
      : join(app.getAppPath(), 'resources')
  },
  get builtinPlugins(): string {
    return join(this.resources, 'plugins')
  },
  get helper(): string {
    return join(this.resources, 'bin', 'orbit-helper')
  },
  get docs(): string {
    return app.isPackaged ? join(process.resourcesPath, 'PLUGIN_GUIDE.md') : join(app.getAppPath(), 'docs', 'PLUGIN_GUIDE.md')
  },
  get preload(): string {
    return join(__dirname, '../preload/index.js')
  },
  get pluginPreload(): string {
    return join(__dirname, '../preload/plugin.js')
  }
}

export function loadPage(win: BrowserWindow, page: 'index' | 'ball', hash = ''): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (isDev && devUrl) {
    win.loadURL(`${devUrl}/${page}.html${hash ? '#' + hash : ''}`)
  } else {
    win.loadFile(join(__dirname, `../renderer/${page}.html`), { hash })
  }
}

export function broadcast(channel: string, ...args: unknown[]): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(channel, ...args)
  }
}

import { app, BrowserWindow } from 'electron'
import { getSettings } from '../settings'
import { isMac } from '../paths'

const normalWins = new Set<BrowserWindow>()
let current: boolean | null = null

/** 普通窗口（Life/设置/独立插件）打开时显示 Dock 图标，全部关闭后隐藏 */
export function trackNormalWindow(win: BrowserWindow): void {
  normalWins.add(win)
  const upd = (): void => updateDock()
  win.on('show', upd)
  win.on('hide', upd)
  win.on('closed', () => {
    normalWins.delete(win)
    updateDock()
  })
  updateDock()
}

export function updateDock(): void {
  if (!isMac || !app.dock) return
  const mode = getSettings().general.dockIcon
  const anyVisible = [...normalWins].some((w) => !w.isDestroyed() && w.isVisible())
  const want = mode === 'always' || (mode === 'auto' && anyVisible)
  if (want === current) return
  current = want
  if (want) void app.dock.show()
  else app.dock.hide()
}

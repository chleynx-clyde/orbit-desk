import { app, BrowserWindow, screen, shell } from 'electron'
import { isMac, loadPage, paths, qaMode } from '../paths'
import { rememberFrontmost, restoreFocus } from '../native/helper'
import { getBallCenter } from './ball'
import { trackNormalWindow } from './dock'
import { host } from '../host'

let life: BrowserWindow | null = null
let stash: BrowserWindow | null = null
let settings: BrowserWindow | null = null
let stashPinned = false

const quitting = (): boolean => !!(global as any).__orbitQuitting

function externalLinks(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:') && !url.startsWith(process.env['ELECTRON_RENDERER_URL'] ?? '__none__')) {
      e.preventDefault()
      void shell.openExternal(url)
    }
  })
}

function focusApp(win: BrowserWindow): void {
  if (qaMode) {
    win.showInactive()
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  if (isMac) app.focus({ steal: true })
}

// ---------------- Life ----------------

export function openLife(route?: string): void {
  host.hideSearch(false)
  if (!life || life.isDestroyed()) {
    life = new BrowserWindow({
      width: 1180,
      height: 780,
      minWidth: 900,
      minHeight: 580,
      show: false,
      title: 'Life',
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 18, y: 20 },
      vibrancy: isMac ? 'sidebar' : undefined,
      visualEffectState: 'followWindow',
      backgroundColor: isMac ? '#00000000' : '#ffffff',
      webPreferences: { preload: paths.preload, sandbox: false, spellcheck: false }
    })
    externalLinks(life)
    life.on('close', (e) => {
      if (!quitting()) {
        e.preventDefault()
        life?.hide()
      }
    })
    trackNormalWindow(life)
    // 首次创建时路由经 URL hash 传入（此时渲染进程尚未监听 IPC，事件会丢失）
    loadPage(life, 'index', route ? `life/${route}` : 'life')
    life.once('ready-to-show', () => focusApp(life!))
    return
  }
  focusApp(life)
  if (route) life.webContents.send('life:navigate', route)
}

export function toggleLife(): void {
  if (life && !life.isDestroyed() && life.isVisible() && life.isFocused()) life.hide()
  else openLife()
}

// ---------------- Stash ----------------

const STASH_W = 420
const STASH_H = 600

function stashPosition(): { x: number; y: number } {
  const c = getBallCenter()
  if (c) {
    const wa = screen.getDisplayNearestPoint({ x: Math.round(c.x), y: Math.round(c.y) }).workArea
    const right = c.x > wa.x + wa.width / 2
    let x = right ? c.x - 48 - STASH_W : c.x + 48
    let y = c.y - STASH_H / 2
    x = Math.min(Math.max(x, wa.x + 8), wa.x + wa.width - STASH_W - 8)
    y = Math.min(Math.max(y, wa.y + 8), wa.y + wa.height - STASH_H - 8)
    return { x: Math.round(x), y: Math.round(y) }
  }
  const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  return { x: Math.round(wa.x + (wa.width - STASH_W) / 2), y: Math.round(wa.y + (wa.height - STASH_H) / 2) }
}

export async function openStash(tab?: string): Promise<void> {
  host.hideSearch(false)
  if (!stash || stash.isDestroyed()) {
    stash = new BrowserWindow({
      width: STASH_W,
      height: STASH_H,
      show: false,
      frame: false,
      resizable: true,
      minWidth: 360,
      minHeight: 420,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: true,
      roundedCorners: true,
      vibrancy: isMac ? 'popover' : undefined,
      visualEffectState: 'active',
      backgroundColor: isMac ? '#00000000' : '#1c1c1f',
      webPreferences: { preload: paths.preload, sandbox: false, spellcheck: false }
    })
    stash.setAlwaysOnTop(true, 'floating')
    stash.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    externalLinks(stash)
    stash.on('blur', () => {
      if (!stashPinned && !stash?.webContents.isDevToolsOpened()) stash?.hide()
    })
    stash.on('close', (e) => {
      if (!quitting()) {
        e.preventDefault()
        stash?.hide()
      }
    })
    loadPage(stash, 'index', tab ? `stash/${tab}` : 'stash')
    await new Promise<void>((r) => stash!.once('ready-to-show', () => r()))
  }
  if (!stash.isVisible() && !qaMode) await Promise.race([rememberFrontmost(), new Promise((r) => setTimeout(r, 250))])
  const p = stashPosition()
  stash.setPosition(p.x, p.y)
  if (qaMode) stash.showInactive()
  else {
    stash.show()
    stash.focus()
  }
  stash.webContents.send('stash:show', tab ?? null)
}

export function toggleStash(): void {
  if (stash && !stash.isDestroyed() && stash.isVisible() && stash.isFocused()) hideStash(true)
  else void openStash()
}

export function hideStash(restore = false): void {
  if (!stash || !stash.isVisible()) return
  stash.hide()
  if (restore) setTimeout(() => void restoreFocus(), 20)
}

export function setStashPinned(v: boolean): void {
  stashPinned = v
}

// ---------------- Settings ----------------

export function openSettings(section?: string): void {
  host.hideSearch(false)
  if (!settings || settings.isDestroyed()) {
    settings = new BrowserWindow({
      width: 940,
      height: 680,
      minWidth: 820,
      minHeight: 560,
      show: false,
      title: 'Orbit 设置',
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 18, y: 20 },
      vibrancy: isMac ? 'sidebar' : undefined,
      visualEffectState: 'followWindow',
      backgroundColor: isMac ? '#00000000' : '#ffffff',
      webPreferences: { preload: paths.preload, sandbox: false, spellcheck: false }
    })
    externalLinks(settings)
    trackNormalWindow(settings)
    loadPage(settings, 'index', section ? `settings/${section}` : 'settings')
    settings.once('ready-to-show', () => focusApp(settings!))
    settings.on('closed', () => {
      settings = null
    })
  } else {
    focusApp(settings)
    if (section) settings.webContents.send('settings:navigate', section)
  }
}

export function allPanels(): BrowserWindow[] {
  return [life, stash, settings].filter((w): w is BrowserWindow => !!w && !w.isDestroyed())
}

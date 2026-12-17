import { BrowserWindow, Notification, WebContents, WebContentsView, nativeImage, screen, shell } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { extname, join } from 'path'
import type { PluginEnterPayload } from '@shared/types'
import { getSettings } from '../settings'
import { isMac, loadPage, paths, qaMode } from '../paths'
import { getFeature, getPlugin, getScript, createApi, resolveIcon } from '../plugins/manager'
import { rememberFrontmost, restoreFocus } from '../native/helper'
import { recentClipImage } from '../stash'
import { fileUrl } from '../protocol'
import { trackNormalWindow } from './dock'

export const SEARCH_WIDTH = 760
export const BAR_HEIGHT = 62

interface ActivePlugin {
  pluginId: string
  code: string
  mode: 'ui' | 'list'
  payload: unknown
  type: string
  view?: WebContentsView
  width: number
  height: number
  subInput: boolean
}

let win: BrowserWindow | null = null
let lastHiddenAt = 0
let rootHeight = BAR_HEIGHT
let active: ActivePlugin | null = null
let shownImagePath: string | null = null

/** 插件 webContents → 插件信息（用于 API 鉴权和获取进入参数） */
const owners = new Map<number, { pluginId: string; enter: PluginEnterPayload; view?: WebContentsView; win?: BrowserWindow }>()

export function pluginOwner(wc: WebContents) {
  return owners.get(wc.id)
}

export function getSearchWindow(): BrowserWindow | null {
  return win
}

export function getActivePlugin(): ActivePlugin | null {
  return active
}

export function createSearchWindow(): BrowserWindow {
  win = new BrowserWindow({
    width: SEARCH_WIDTH,
    height: BAR_HEIGHT,
    show: false,
    frame: false,
    resizable: false,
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
    webPreferences: { preload: paths.preload, sandbox: false, backgroundThrottling: false, spellcheck: false }
  })
  win.setAlwaysOnTop(true, 'floating')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  win.on('blur', () => {
    if (!getSettings().search.hideOnBlur) return
    if (win?.webContents.isDevToolsOpened()) return
    if (active?.view?.webContents.isDevToolsOpened()) return
    hideSearch(false)
  })
  win.on('close', (e) => {
    if (!(global as any).__orbitQuitting) {
      e.preventDefault()
      hideSearch(false)
    }
  })
  loadPage(win, 'index', 'search')
  return win
}

export function isSearchVisible(): boolean {
  return !!win?.isVisible()
}

export async function showSearch(opts: { query?: string } = {}): Promise<void> {
  if (!win) return
  if (!win.isVisible() && !qaMode) {
    await Promise.race([rememberFrontmost(), new Promise((r) => setTimeout(r, 250))])
  }
  const reset = Date.now() - lastHiddenAt > getSettings().search.keepQuerySeconds * 1000
  if (reset && active) exitPlugin()
  const cursor = screen.getCursorScreenPoint()
  const wa = screen.getDisplayNearestPoint(cursor).workArea
  const width = Math.min(active?.width ?? SEARCH_WIDTH, wa.width)
  const h = Math.min(active ? BAR_HEIGHT + active.height : rootHeight, wa.height)
  win.setBounds({
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: Math.round(wa.y + Math.min(wa.height * 0.18, wa.height - h)),
    width,
    height: h
  })
  active?.view?.setBounds({ x: 0, y: BAR_HEIGHT, width, height: h - BAR_HEIGHT })
  shownImagePath = recentClipImage()
  if (qaMode) win.showInactive()
  else {
    win.show()
    win.focus()
  }
  win.webContents.send('search:show', {
    reset: reset || opts.query !== undefined,
    query: opts.query,
    image: shownImagePath ? { path: shownImagePath, url: fileUrl(shownImagePath) } : null
  })
}

export function hideSearch(restore = false): void {
  if (!win || !win.isVisible()) return
  win.hide()
  lastHiddenAt = Date.now()
  win.webContents.send('search:hidden')
  if (restore) {
    const others = BrowserWindow.getAllWindows().some(
      (w) => w !== win && w.isVisible() && w.isFocusable() && !w.isDestroyed() && w.getTitle() !== '__orbit_panel'
    )
    if (!others) setTimeout(() => void restoreFocus(), 20)
  }
}

export function toggleSearch(): void {
  if (win?.isVisible() && win.isFocused()) hideSearch(true)
  else void showSearch()
}

export function setRootHeight(h: number): void {
  rootHeight = Math.max(BAR_HEIGHT, Math.min(Math.round(h), 640))
  if (!win || (active && active.mode === 'ui')) return
  const b = win.getBounds()
  if (b.height !== rootHeight) win.setBounds({ ...b, height: rootHeight })
}

function restoreSearchBounds(): void {
  if (!win) return
  const b = win.getBounds()
  const wa = screen.getDisplayMatching(b).workArea
  const width = Math.min(SEARCH_WIDTH, wa.width)
  const height = Math.min(rootHeight, wa.height)
  win.setBounds({
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: Math.min(Math.max(b.y, wa.y), wa.y + wa.height - height),
    width,
    height
  })
}

// ---------------- 插件 ----------------

function toDataUrl(p: string): string {
  if (p.startsWith('data:')) return p
  if (!existsSync(p)) return p
  const ext = extname(p).slice(1).toLowerCase() || 'png'
  return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${readFileSync(p).toString('base64')}`
}

function fillTemplate(entry: string, payload: unknown): string {
  const text = typeof payload === 'string' ? payload : payload == null ? '' : JSON.stringify(payload)
  return entry
    .replace(/\{\{payload\}\}/g, encodeURIComponent(text))
    .replace(/\{\{payload_base64\}\}/g, encodeURIComponent(Buffer.from(text, 'utf8').toString('base64')))
}

function loadEntry(wc: WebContents, dir: string, entry: string, payload: unknown): void {
  const filled = fillTemplate(entry, payload)
  if (/^https?:\/\//.test(filled)) {
    void wc.loadURL(filled)
    return
  }
  const [pathAndQuery, hash] = filled.split('#')
  const [file, search] = pathAndQuery.split('?')
  void wc.loadFile(join(dir, file), { hash, search })
}

function sendPluginState(): void {
  if (!win) return
  if (!active) {
    win.webContents.send('search:plugin', { active: false })
    return
  }
  const p = getPlugin(active.pluginId)!
  const f = getFeature(active.pluginId, active.code)!
  win.webContents.send('search:plugin', {
    active: true,
    mode: active.mode,
    pluginId: active.pluginId,
    code: active.code,
    name: p.manifest.name,
    icon: f.icon ?? resolveIcon(p.manifest.icon, p.dir),
    placeholder: f.placeholder ?? f.explain,
    subInput: active.subInput,
    initial: active.mode === 'list' && typeof active.payload === 'string' ? active.payload : ''
  })
}

export async function enterFeature(e: Omit<PluginEnterPayload, 'feature'>): Promise<void> {
  const p = getPlugin(e.pluginId)
  const f = getFeature(e.pluginId, e.code)
  if (!win || !p || !f) {
    new Notification({ title: 'Orbit', body: `找不到插件功能 ${e.pluginId}/${e.code}` }).show()
    return
  }
  let payload = e.payload
  if (e.type === 'img' && typeof payload === 'string') payload = toDataUrl(payload)

  if (f.mode === 'none' || f.mode === 'inline') {
    const sf = getScript(p)?.features?.[f.code]
    try {
      await sf?.enter?.(payload, createApi(p), { type: e.type, code: e.code })
    } catch (err) {
      new Notification({ title: p.manifest.name, body: String(err) }).show()
    }
    hideSearch(true)
    return
  }

  if (!win.isVisible()) await showSearch()
  exitPlugin(false)

  if (f.mode === 'list') {
    active = { pluginId: e.pluginId, code: e.code, mode: 'list', payload, type: e.type, width: SEARCH_WIDTH, height: 0, subInput: true }
    sendPluginState()
    return
  }

  const entry = f.entry ?? p.manifest.main
  if (!entry) {
    new Notification({ title: p.manifest.name, body: '该功能没有配置 UI 入口（main / entry）' }).show()
    return
  }
  const width = Math.max(SEARCH_WIDTH, Math.round(p.manifest.width ?? SEARCH_WIDTH))
  const height = Math.max(240, Math.round(p.manifest.height ?? 520))
  const b = win.getBounds()
  const wa = screen.getDisplayMatching(b).workArea
  const fittedWidth = Math.min(width, wa.width)
  const fittedHeight = Math.min(height, wa.height - BAR_HEIGHT)
  const view = new WebContentsView({
    webPreferences: {
      preload: paths.pluginPreload,
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  })
  view.setBackgroundColor('#00000000')
  win.contentView.addChildView(view)
  view.setBounds({ x: 0, y: BAR_HEIGHT, width: fittedWidth, height: fittedHeight })
  win.setBounds({
    x: Math.round(wa.x + (wa.width - fittedWidth) / 2),
    y: Math.min(Math.max(b.y, wa.y), wa.y + wa.height - BAR_HEIGHT - fittedHeight),
    width: fittedWidth,
    height: BAR_HEIGHT + fittedHeight
  })
  const enter: PluginEnterPayload = { pluginId: e.pluginId, code: e.code, type: e.type, payload, feature: f }
  owners.set(view.webContents.id, { pluginId: e.pluginId, enter, view })
  active = { pluginId: e.pluginId, code: e.code, mode: 'ui', payload, type: e.type, view, width, height, subInput: false }
  const wcId = view.webContents.id
  view.webContents.on('destroyed', () => owners.delete(wcId))
  view.webContents.on('before-input-event', (ev, input) => {
    if (input.type !== 'keyDown') return
    const owner = owners.get(wcId)
    if (input.key === 'Escape' && !owner?.win) {
      ev.preventDefault()
      exitPlugin()
      win?.webContents.focus()
    }
    if ((input.meta || input.control) && input.alt && input.key.toLowerCase() === 'i') {
      view.webContents.openDevTools({ mode: 'detach' })
    }
  })
  view.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  view.webContents.once('did-finish-load', () => {
    if (active?.view === view && !active.subInput) view.webContents.focus()
  })
  loadEntry(view.webContents, p.dir, entry, payload)
  sendPluginState()
}

export function exitPlugin(notify = true): void {
  if (!active) return
  const a = active
  active = null
  if (a.view && win) {
    try {
      win.contentView.removeChildView(a.view)
    } catch {
      /* ignore */
    }
    a.view.webContents.close()
  }
  restoreSearchBounds()
  if (notify) sendPluginState()
  else win?.webContents.send('search:plugin', { active: false, silent: true })
}

export function setSubInput(wc: WebContents, enabled: boolean, placeholder?: string): void {
  if (!active || active.view?.webContents !== wc) return
  active.subInput = enabled
  win?.webContents.send('search:sub-input', { enabled, placeholder })
  if (enabled) win?.webContents.focus()
}

export function setSubInputValue(wc: WebContents, value: string): void {
  if (!active || active.view?.webContents !== wc) return
  win?.webContents.send('search:sub-input-value', value)
}

export function forwardSubInput(text: string): void {
  active?.view?.webContents.send('plugin:sub-input', text)
}

export function forwardSubInputKey(key: string): void {
  active?.view?.webContents.send('plugin:sub-input-key', key)
}

export function setPluginHeight(wc: WebContents, h: number): void {
  if (!active || active.view?.webContents !== wc || !win) return
  active.height = Math.max(120, Math.round(h))
  const b = win.getBounds()
  const wa = screen.getDisplayMatching(b).workArea
  const height = Math.min(active.height, wa.height - BAR_HEIGHT)
  active.view.setBounds({ x: 0, y: BAR_HEIGHT, width: b.width, height })
  win.setBounds({ ...b, y: Math.min(b.y, wa.y + wa.height - BAR_HEIGHT - height), height: BAR_HEIGHT + height })
}

/** 分离为独立窗口：直接迁移 WebContentsView，保留插件状态 */
export function detachPlugin(): void {
  if (!active?.view || !win) return
  const a = active
  const p = getPlugin(a.pluginId)!
  const view = a.view!
  active = null
  win.contentView.removeChildView(view)
  const b = win.getBounds()
  const contentHeight = b.height - BAR_HEIGHT
  const w = new BrowserWindow({
    width: b.width,
    height: contentHeight + 28,
    minWidth: 420,
    minHeight: 260,
    title: p.manifest.name,
    show: false,
    backgroundColor: '#00000000',
    vibrancy: isMac ? 'under-window' : undefined,
    visualEffectState: 'active',
    webPreferences: { sandbox: false }
  })
  w.contentView.addChildView(view)
  const fit = (): void => {
    const [cw, ch] = w.getContentSize()
    view.setBounds({ x: 0, y: 0, width: cw, height: ch })
  }
  w.on('resize', fit)
  w.on('closed', () => {
    try {
      view.webContents.close()
    } catch {
      /* ignore */
    }
  })
  const owner = owners.get(view.webContents.id)
  if (owner) owner.win = w
  w.setBounds({ x: b.x, y: b.y + BAR_HEIGHT, width: b.width, height: contentHeight })
  fit()
  trackNormalWindow(w)
  w.show()
  view.webContents.focus()
  restoreSearchBounds()
  sendPluginState()
  hideSearch(false)
}

export function openPluginDevTools(): void {
  active?.view?.webContents.openDevTools({ mode: 'detach' })
}

export function pluginIconImage(): Electron.NativeImage {
  return nativeImage.createEmpty()
}

import { BrowserWindow, dialog, ipcMain, Menu, screen, Display } from 'electron'
import { copyFileSync } from 'fs'
import { extname, join } from 'path'
import type { ModuleId } from '@shared/types'
import { getSettings, setSettings, setSettingsSilently, settingsEvents } from '../settings'
import { loadPage, paths } from '../paths'
import { host } from '../host'
import { addToShelf } from '../stash'

const PAD = 14
const BUBBLE = 46
const LABEL_SPACE = 84
const DOCK_VISIBLE = 0.45

let ball: BrowserWindow | null = null
let menu: BrowserWindow | null = null
let center = { x: 0, y: 0 }
let docked: 'left' | 'right' | null = null
let expanded = false
let dragging = false
let dragOrigin: { mx: number; my: number; cx: number; cy: number } | null = null
let hoverTimer: NodeJS.Timeout | null = null
let collapseTimer: NodeJS.Timeout | null = null
let pollTimer: NodeJS.Timeout | null = null
let menuInteractive = false

const size = (): number => getSettings().ball.size
const ballDim = (): number => size() + PAD * 2
const radius = (): number => size() / 2 + 18 + BUBBLE / 2
const menuDim = (): number => Math.ceil((radius() + BUBBLE / 2 + LABEL_SPACE) * 2)

function displayFor(p: { x: number; y: number }): Display {
  return screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) })
}

function clampInside(p: { x: number; y: number }): { x: number; y: number } {
  const wa = displayFor(p).workArea
  const r = size() / 2 + 4
  return {
    x: Math.min(Math.max(p.x, wa.x + r), wa.x + wa.width - r),
    y: Math.min(Math.max(p.y, wa.y + r), wa.y + wa.height - r)
  }
}

/** 静止时球心（贴边时一半藏在屏幕外） */
function restCenter(): { x: number; y: number } {
  if (!docked) return center
  const wa = displayFor(center).workArea
  const s = size()
  const x = docked === 'left' ? wa.x - s / 2 + s * DOCK_VISIBLE : wa.x + wa.width + s / 2 - s * DOCK_VISIBLE
  return { x, y: Math.min(Math.max(center.y, wa.y + s / 2), wa.y + wa.height - s / 2) }
}

/** 展开时球心（贴边时滑出） */
function activeCenter(): { x: number; y: number } {
  if (!docked) return center
  const wa = displayFor(center).workArea
  const s = size()
  const x = docked === 'left' ? wa.x + s / 2 + 10 : wa.x + wa.width - s / 2 - 10
  return { x, y: restCenter().y }
}

function placeBall(c: { x: number; y: number }, animate = false): void {
  if (!ball) return
  const d = ballDim()
  ball.setBounds({ x: Math.round(c.x - d / 2), y: Math.round(c.y - d / 2), width: d, height: d }, animate)
}

function fanAngle(c: { x: number; y: number }): number {
  if (docked === 'left') return 0
  if (docked === 'right') return Math.PI
  const wa = displayFor(c).workArea
  const dx = wa.x + wa.width / 2 - c.x
  const dy = wa.y + wa.height / 2 - c.y
  const a = Math.atan2(dy, dx)
  const step = Math.PI / 4
  return Math.round(a / step) * step
}

function sendBallState(): void {
  ball?.webContents.send('ball:state', { expanded, docked, dragging })
}

// ---------------- 展开 / 收起 ----------------

function expand(): void {
  if (!ball || !menu || dragging || expanded) return
  expanded = true
  const c = activeCenter()
  if (docked) placeBall(c, false)
  const d = menuDim()
  menu.setBounds({ x: Math.round(c.x - d / 2), y: Math.round(c.y - d / 2), width: d, height: d })
  const s = getSettings()
  // macOS 会在显示时把超出屏幕的窗口推回屏幕内，所以轨道中心要用显示后的真实位置计算
  const layout = (): void => {
    if (!menu || menu.isDestroyed()) return
    const b = menu.getBounds()
    menu.webContents.send('menu:layout', {
      expanded: true,
      cx: c.x - b.x,
      cy: c.y - b.y,
      angle: fanAngle(c),
      radius: radius(),
      bubble: BUBBLE,
      ballSize: size(),
      docked,
      modules: s.modules.filter((m) => m.enabled),
      showLabels: s.ball.showLabels
    })
  }
  menu.setIgnoreMouseEvents(true)
  menuInteractive = false
  menu.showInactive()
  layout()
  setTimeout(() => expanded && layout(), 40)
  ball.moveTop()
  sendBallState()
  startPolling()
}

export function collapse(): void {
  if (!expanded) return
  expanded = false
  stopPolling()
  menu?.webContents.send('menu:layout', { expanded: false })
  setTimeout(() => {
    if (!expanded) menu?.hide()
  }, 160)
  if (docked) placeBall(restCenter(), false)
  sendBallState()
}

export function qaExpand(): void {
  expand()
  stopPolling()
}

function startPolling(): void {
  stopPolling()
  pollTimer = setInterval(() => {
    if (!expanded || !ball) return
    const p = screen.getCursorScreenPoint()
    const c = activeCenter()
    const dist = Math.hypot(p.x - c.x, p.y - c.y)
    const inBall = dist <= ballDim() / 2 + 2
    const inOrbit = dist <= radius() + BUBBLE / 2 + 10
    let inLabel = false
    if (!inOrbit && getSettings().ball.showLabels && menu) {
      const b = menu.getBounds()
      inLabel = p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height && dist <= radius() + BUBBLE / 2 + LABEL_SPACE - 6
    }
    const hovering = inBall || inOrbit || inLabel
    const wantInteractive = (inOrbit || inLabel) && !inBall
    if (wantInteractive !== menuInteractive) {
      menuInteractive = wantInteractive
      menu?.setIgnoreMouseEvents(!wantInteractive)
    }
    if (hovering) {
      if (collapseTimer) clearTimeout(collapseTimer)
      collapseTimer = null
    } else if (!collapseTimer) {
      collapseTimer = setTimeout(() => {
        collapseTimer = null
        collapse()
      }, 280)
    }
  }, 40)
}

function stopPolling(): void {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
  if (collapseTimer) clearTimeout(collapseTimer)
  collapseTimer = null
}

// ---------------- 创建 ----------------

function initialCenter(): { x: number; y: number } {
  const s = getSettings().ball
  if (s.position) {
    const onScreen = screen.getAllDisplays().some((d) => {
      const b = d.bounds
      return s.position!.x >= b.x - 40 && s.position!.x <= b.x + b.width + 40 && s.position!.y >= b.y && s.position!.y <= b.y + b.height
    })
    if (onScreen) return s.position
  }
  const wa = screen.getPrimaryDisplay().workArea
  return { x: wa.x + wa.width - size() / 2 - 28, y: wa.y + wa.height * 0.62 }
}

function commonOpts(): Electron.BrowserWindowConstructorOptions {
  return {
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    type: 'panel',
    backgroundColor: '#00000000',
    webPreferences: { preload: paths.preload, sandbox: false, backgroundThrottling: false }
  }
}

export function createBall(): void {
  const s = getSettings().ball
  center = initialCenter()
  docked = s.docked
  ball = new BrowserWindow({ ...commonOpts(), width: ballDim(), height: ballDim() })
  menu = new BrowserWindow({ ...commonOpts(), width: menuDim(), height: menuDim() })
  for (const [w, rel] of [[menu, 0], [ball, 1]] as const) {
    w.setAlwaysOnTop(true, 'floating', rel)
    w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    w.setHiddenInMissionControl?.(true)
  }
  menu.setIgnoreMouseEvents(true)
  loadPage(ball, 'ball', 'ball')
  loadPage(menu, 'ball', 'menu')
  placeBall(restCenter())
  ball.once('ready-to-show', () => {
    if (getSettings().ball.visible) ball?.showInactive()
  })
  screen.on('display-removed', () => resetIfOffscreen())
  screen.on('display-metrics-changed', () => resetIfOffscreen())

  settingsEvents.on('change', (next, prev) => {
    if (next.ball.size !== prev.ball.size) {
      collapse()
      placeBall(restCenter())
    }
    if (next.ball.visible !== prev.ball.visible) {
      if (next.ball.visible) showBall()
      else hideBall()
    }
    if (next.ball.edgeDock !== prev.ball.edgeDock && !next.ball.edgeDock && docked) {
      docked = null
      center = clampInside(center)
      persist()
      placeBall(restCenter())
    }
  })
  registerIpc()
}

function resetIfOffscreen(): void {
  const ok = screen.getAllDisplays().some((d) => {
    const b = d.bounds
    return center.x >= b.x - 40 && center.x <= b.x + b.width + 40 && center.y >= b.y && center.y <= b.y + b.height
  })
  if (!ok) {
    docked = null
    const wa = screen.getPrimaryDisplay().workArea
    center = { x: wa.x + wa.width - size() / 2 - 28, y: wa.y + wa.height * 0.62 }
    persist()
  }
  placeBall(restCenter())
}

function persist(): void {
  setSettingsSilently((s) => {
    s.ball.position = { x: Math.round(center.x), y: Math.round(center.y) }
    s.ball.docked = docked
  })
}

export function showBall(): void {
  if (!ball) return
  placeBall(restCenter())
  ball.showInactive()
}

export function hideBall(): void {
  collapse()
  ball?.hide()
}

export function toggleBall(): void {
  setSettings((s) => {
    s.ball.visible = !s.ball.visible
  })
}

export function getBallBounds(): Electron.Rectangle | null {
  if (!ball || !ball.isVisible()) return null
  return ball.getBounds()
}

export function getBallCenter(): { x: number; y: number } | null {
  if (!ball || !ball.isVisible()) return null
  return restCenter()
}

export function ballWebContentsIds(): number[] {
  return [ball, menu].filter(Boolean).map((w) => w!.webContents.id)
}

async function chooseImage(): Promise<void> {
  const r = await dialog.showOpenDialog({
    title: '选择悬浮球图片',
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] }]
  })
  if (r.canceled || !r.filePaths[0]) return
  const src = r.filePaths[0]
  const dest = join(paths.assets, `ball-${Date.now()}${extname(src).toLowerCase()}`)
  copyFileSync(src, dest)
  setSettings((s) => {
    s.ball.image = dest
  })
}

export { chooseImage as chooseBallImage }

function popupMenu(): void {
  const s = getSettings()
  const tpl: Electron.MenuItemConstructorOptions[] = [
    ...s.modules
      .filter((m) => m.enabled)
      .map((m) => ({
        label: `打开 ${m.name}`,
        accelerator: m.shortcut || undefined,
        registerAccelerator: false,
        click: () => host.openModule(m.id)
      })),
    { type: 'separator' },
    {
      label: '贴边自动隐藏',
      type: 'checkbox',
      checked: s.ball.edgeDock,
      click: () =>
        setSettings((x) => {
          x.ball.edgeDock = !x.ball.edgeDock
        })
    },
    { label: '更换悬浮球图片…', click: () => void chooseImage() },
    {
      label: '恢复默认外观',
      enabled: !!s.ball.image,
      click: () =>
        setSettings((x) => {
          x.ball.image = null
        })
    },
    {
      label: '隐藏悬浮球',
      accelerator: s.shortcuts.toggleBall || undefined,
      registerAccelerator: false,
      click: () => toggleBall()
    },
    { type: 'separator' },
    { label: '设置…', click: () => host.openSettings() },
    { label: '退出 Orbit', click: () => host.quit() }
  ]
  collapse()
  Menu.buildFromTemplate(tpl).popup({ window: ball! })
}

function registerIpc(): void {
  ipcMain.on('ball:hover', (_e, on: boolean) => {
    if (dragging) return
    if (hoverTimer) clearTimeout(hoverTimer)
    hoverTimer = null
    if (on) {
      hoverTimer = setTimeout(expand, getSettings().ball.hoverDelay)
    }
  })
  ipcMain.on('ball:drag-start', (_e, mx: number, my: number) => {
    const c = restCenter()
    dragOrigin = { mx, my, cx: c.x, cy: c.y }
  })
  ipcMain.on('ball:drag-move', (_e, mx: number, my: number) => {
    if (!dragOrigin) return
    if (!dragging) {
      dragging = true
      if (hoverTimer) clearTimeout(hoverTimer)
      collapse()
      docked = null
      sendBallState()
    }
    center = { x: dragOrigin.cx + (mx - dragOrigin.mx), y: dragOrigin.cy + (my - dragOrigin.my) }
    placeBall(center)
  })
  ipcMain.on('ball:drag-end', () => {
    const wasDragging = dragging
    dragOrigin = null
    dragging = false
    if (!wasDragging) return
    const wa = displayFor(center).workArea
    const s = size()
    const edgeDock = getSettings().ball.edgeDock
    if (edgeDock && center.x - s / 2 <= wa.x + 18) docked = 'left'
    else if (edgeDock && center.x + s / 2 >= wa.x + wa.width - 18) docked = 'right'
    else docked = null
    if (!docked) center = clampInside(center)
    else center = { x: center.x, y: Math.min(Math.max(center.y, wa.y + s / 2), wa.y + wa.height - s / 2) }
    placeBall(restCenter(), true)
    persist()
    sendBallState()
  })
  ipcMain.on('ball:click', () => {
    const action = getSettings().ball.clickAction
    collapse()
    if (action === 'menu') expand()
    else host.openModule(action as ModuleId)
  })
  ipcMain.on('ball:context-menu', () => popupMenu())
  ipcMain.on('ball:drop-files', (_e, files: string[]) => {
    if (files?.length) {
      addToShelf(files)
      ball?.webContents.send('ball:flash', files.length)
    }
  })
  ipcMain.on('menu:open', (_e, id: ModuleId) => {
    collapse()
    host.openModule(id)
  })
}

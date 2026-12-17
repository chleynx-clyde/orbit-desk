import { Menu, Tray, nativeImage } from 'electron'
import { join } from 'path'
import { getSettings, settingsEvents } from './settings'
import { host } from './host'
import { paths } from './paths'

let tray: Tray | null = null

function buildMenu(): Menu {
  const s = getSettings()
  return Menu.buildFromTemplate([
    ...s.modules
      .filter((m) => m.enabled)
      .map((m) => ({
        label: m.name,
        accelerator: m.shortcut || undefined,
        registerAccelerator: false,
        click: () => host.openModule(m.id)
      })),
    { type: 'separator' },
    {
      label: s.ball.visible ? '隐藏悬浮球' : '显示悬浮球',
      accelerator: s.shortcuts.toggleBall || undefined,
      registerAccelerator: false,
      click: () => host.toggleBall()
    },
    { label: '设置…', accelerator: 'Command+,', registerAccelerator: false, click: () => host.openSettings() },
    { type: 'separator' },
    { label: '退出 Orbit', click: () => host.quit() }
  ])
}

export function createTray(): void {
  const img = nativeImage.createFromPath(join(paths.resources, 'trayTemplate.png'))
  img.setTemplateImage(true)
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img)
  if (img.isEmpty()) tray.setTitle('◎')
  tray.setToolTip('Orbit')
  tray.setContextMenu(buildMenu())
  settingsEvents.on('change', () => tray?.setContextMenu(buildMenu()))
}

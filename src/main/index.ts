import { app, BrowserWindow, globalShortcut, nativeTheme, Notification } from 'electron'

// QA / 多实例调试时可指定独立的数据目录
if (process.env.ORBIT_USER_DATA) app.setPath('userData', process.env.ORBIT_USER_DATA)

import { registerSchemes, handleProtocol } from './protocol'
import { initSettings, getSettings } from './settings'
import { flushAllStores } from './store'
import { initUsage } from './search/usage'
import { initLifeStore } from './life/store'
import { initStash, shutdownStash, writeText, applyClipboardSetting } from './stash'
import { initApps } from './apps'
import { loadPlugins } from './plugins/manager'
import { host } from './host'
import { registerIpc } from './ipc'
import { createBall, toggleBall } from './windows/ball'
import { createSearchWindow, enterFeature, exitPlugin, hideSearch, showSearch, toggleSearch } from './windows/search'
import { hideStash, openLife, openSettings, openStash, toggleLife, toggleStash } from './windows/panels'
import { updateDock } from './windows/dock'
import { createTray } from './tray'
import { initShortcuts } from './shortcuts'
import { restoreFocus, simulatePaste } from './native/helper'
import { settingsEvents } from './settings'
import { isMac, qaMode } from './paths'
import { startQa } from './qa'

registerSchemes()

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => void showSearch())

  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

  async function pasteToFront(): Promise<void> {
    hideSearch(false)
    hideStash(false)
    await restoreFocus()
    await sleep(140)
    const trusted = await simulatePaste()
    if (!trusted) {
      new Notification({
        title: 'Orbit',
        body: '已复制到剪贴板。在「系统设置 → 隐私与安全性 → 辅助功能」中允许 Orbit 后可自动粘贴。'
      }).show()
    }
  }

  Object.assign(host, {
    hideSearch: (restore?: boolean) => hideSearch(!!restore),
    showSearch: (query?: string) => void showSearch({ query }),
    openModule: (id) => {
      if (id === 'search') toggleSearch()
      else if (id === 'life') toggleLife()
      else if (id === 'stash') toggleStash()
    },
    enterFeature: (e) => void enterFeature(e),
    exitPlugin: () => exitPlugin(),
    pasteText: async (text: string) => {
      await writeText(text)
      await pasteToFront()
    },
    pasteImage: async () => {
      await pasteToFront()
    },
    openSettings: (section?: string) => openSettings(section),
    toggleBall: () => toggleBall(),
    quit: () => app.quit()
  } satisfies Partial<typeof host>)

  app.whenReady().then(() => {
    if (isMac) app.setActivationPolicy('accessory')
    initSettings()
    handleProtocol()
    initUsage()
    initLifeStore()
    initStash()
    initApps()
    loadPlugins()
    registerIpc()
    createBall()
    createSearchWindow()
    createTray()
    if (!qaMode) initShortcuts()
    updateDock()

    const s = getSettings()
    nativeTheme.themeSource = s.general.theme
    if (s.general.launchAtLogin !== app.getLoginItemSettings().openAtLogin && app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: s.general.launchAtLogin })
    }
    settingsEvents.on('change', (next, prev) => {
      if (next.general.dockIcon !== prev.general.dockIcon) updateDock()
      if (next.general.theme !== prev.general.theme) nativeTheme.themeSource = next.general.theme
      if (next.stash.clipboardEnabled !== prev.stash.clipboardEnabled) applyClipboardSetting()
    })

    if (process.env.ORBIT_QA) void startQa()
    void openLife
    void openStash
  })

  app.on('activate', () => openLife())
  app.on('window-all-closed', () => {
    /* 常驻：不随窗口关闭退出 */
  })
  app.on('before-quit', () => {
    ;(global as any).__orbitQuitting = true
    flushAllStores()
    shutdownStash()
  })
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    for (const w of BrowserWindow.getAllWindows()) w.removeAllListeners('close')
  })
}

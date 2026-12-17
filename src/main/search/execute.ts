import { app, dialog, Notification, shell } from 'electron'
import type { ListItem, SearchResult } from '@shared/types'
import { launchApp, refreshApps } from '../apps'
import { host } from '../host'
import { createApi, getPlugin, getScript, importPlugin, loadPlugins, scaffoldPlugin } from '../plugins/manager'
import { getSnippet } from '../stash'
import { organize } from '../life/agent'
import { saveRecord } from '../life/store'
import { getActivePlugin, hideSearch, getSearchWindow } from '../windows/search'
import { recordUsage } from './usage'
import { paths } from '../paths'

function toast(msg: string): void {
  getSearchWindow()?.webContents.send('search:toast', msg)
}

function notify(body: string): void {
  new Notification({ title: 'Orbit', body }).show()
}

export async function runSelect(pluginId: string, code: string, item: ListItem, query: string): Promise<void> {
  const p = getPlugin(pluginId)
  if (!p) return
  const sf = getScript(p)?.features?.[code]
  const api = createApi(p)
  if (sf?.select) {
    const r = await sf.select(item, api, { query })
    if (r === false || (r && typeof r === 'object' && (r as any).keepOpen)) return
    hideSearch(true)
    return
  }
  // 默认：复制
  api.copyText(typeof item.data === 'string' ? item.data : item.title)
  hideSearch(true)
}

export async function execute(r: SearchResult, opts: { alt?: boolean; query?: string } = {}): Promise<void> {
  const a = r.action
  switch (a.type) {
    case 'app': {
      recordUsage(r)
      if (opts.alt) {
        shell.showItemInFolder(a.path)
        hideSearch(false)
        return
      }
      hideSearch(false)
      try {
        await launchApp(a.path)
      } catch (e) {
        notify(`无法打开：${String(e)}`)
      }
      return
    }
    case 'feature':
      recordUsage(r)
      await host.enterFeature({ pluginId: a.pluginId, code: a.code, payload: a.payload, type: a.cmdType })
      return
    case 'inline':
    case 'list-item':
      await runSelect(a.pluginId, a.code, a.item, opts.query ?? '')
      return
    case 'snippet': {
      const sn = getSnippet(a.id)
      if (!sn) return
      recordUsage(r)
      await host.pasteText(sn.content)
      return
    }
    case 'command':
      if (!a.id.startsWith('quick-note:')) recordUsage(r)
      await runCommand(a.id)
      return
  }
}

async function runCommand(id: string): Promise<void> {
  if (id.startsWith('quick-note:')) {
    const text = id.slice('quick-note:'.length)
    hideSearch(true)
    try {
      const o = await organize(text)
      saveRecord({ ...o, type: o.type as any }, 'quick')
      notify(`已记录到 Life：${o.title}`)
    } catch {
      saveRecord({ type: 'life', title: text.slice(0, 20), content: text }, 'quick')
      notify('已记录到 Life（未配置 AI，按原文保存）')
    }
    return
  }
  switch (id) {
    case 'open-life':
      hideSearch(false)
      host.openModule('life')
      return
    case 'open-stash':
      hideSearch(false)
      host.openModule('stash')
      return
    case 'quick-note':
      toast('输入「记 + 空格 + 内容」，回车即可保存')
      return
    case 'settings':
      hideSearch(false)
      host.openSettings()
      return
    case 'plugins':
      hideSearch(false)
      host.openSettings('plugins')
      return
    case 'plugin-new': {
      const dir = scaffoldPlugin('my-plugin')
      hideSearch(false)
      await shell.openPath(dir)
      notify('已生成插件模板，输入 “my-plugin” 即可试用')
      return
    }
    case 'plugin-import': {
      hideSearch(false)
      const res = await dialog.showOpenDialog({
        title: '导入 Orbit 插件',
        properties: ['openFile', 'openDirectory'],
        filters: [{ name: '插件', extensions: ['zip', 'orbit'] }]
      })
      if (res.canceled || !res.filePaths[0]) return
      try {
        const info = importPlugin(res.filePaths[0])
        notify(`已导入插件：${info.name}`)
      } catch (e) {
        notify(`导入失败：${String(e)}`)
      }
      return
    }
    case 'plugin-reload':
      loadPlugins()
      toast('插件已重新加载')
      return
    case 'rescan-apps':
      toast('正在重新扫描应用…')
      await refreshApps(true)
      toast('应用索引已更新')
      return
    case 'toggle-ball':
      host.toggleBall()
      hideSearch(true)
      return
    case 'quit':
      host.quit()
      return
  }
  void app
  void paths
  void getActivePlugin
}

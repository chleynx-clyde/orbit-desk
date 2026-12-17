import { app, BrowserWindow, dialog, ipcMain, nativeImage, Notification, shell } from 'electron'
import * as clip from './clip'
import { execFile } from 'child_process'
import { copyFileSync, existsSync, writeFileSync } from 'fs'
import { extname, join } from 'path'
import type { AIProvider, ChatAttachment, ModuleId, SearchContext, SearchResult } from '@shared/types'
import { getSettings, setSettings } from './settings'
import { paths, isMac } from './paths'
import { host } from './host'
import { search } from './search/engine'
import { execute, runSelect } from './search/execute'
import { forgetUsage, usageKey } from './search/usage'
import * as plugins from './plugins/manager'
import * as win from './windows/search'
import { chooseBallImage } from './windows/ball'
import { hideStash, setStashPinned, openLife } from './windows/panels'
import { getShortcutStatus, suspendShortcuts } from './shortcuts'
import { helperAvailable, isAccessibilityTrusted, ocr } from './native/helper'
import { chatOnce, listModels, resolveModel, testProvider } from './ai/client'
import * as life from './life/store'
import * as agent from './life/agent'
import { extractFileText } from './life/docs'
import * as stash from './stash'

function handle(channel: string, fn: (e: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown): void {
  ipcMain.handle(channel, async (e, ...args) => {
    try {
      return await fn(e, ...args)
    } catch (err: any) {
      // 统一把错误信息带回渲染进程
      throw new Error(err?.message ?? String(err))
    }
  })
}

async function pickImage(): Promise<string | null> {
  const r = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] }]
  })
  if (r.canceled || !r.filePaths[0]) return null
  const dest = join(paths.assets, `img-${Date.now()}${extname(r.filePaths[0]).toLowerCase()}`)
  copyFileSync(r.filePaths[0], dest)
  return dest
}

/** 截图：交互式框选，返回 PNG 路径 */
async function screenCapture(): Promise<string | null> {
  if (!isMac) return null
  const file = join(paths.temp, `capture-${Date.now()}.png`)
  await new Promise<void>((res) => execFile('screencapture', ['-i', '-x', file], () => res()))
  return existsSync(file) ? file : null
}

export function registerIpc(): void {
  // ---------------- 通用 ----------------
  handle('settings:get', () => getSettings())
  handle('settings:set', (_e, patch) => setSettings(patch))
  handle('settings:choose-ball-image', () => chooseBallImage())
  handle('settings:choose-image', () => pickImage())
  handle('shortcuts:status', () => getShortcutStatus())
  handle('shortcuts:suspend', (_e, on: boolean) => suspendShortcuts(on))
  handle('app:info', async () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: process.platform,
    userData: paths.userData,
    helper: helperAvailable(),
    accessibility: await isAccessibilityTrusted(false),
    loginItem: app.getLoginItemSettings().openAtLogin
  }))
  handle('app:request-accessibility', () => isAccessibilityTrusted(true))
  handle('app:set-login', (_e, on: boolean) => {
    app.setLoginItemSettings({ openAtLogin: on })
    setSettings((s) => {
      s.general.launchAtLogin = on
    })
  })
  handle('app:open-path', (_e, p: string) => shell.openPath(p))
  handle('app:open-external', (_e, url: string) => shell.openExternal(url))
  handle('app:show-item', (_e, p: string) => shell.showItemInFolder(p))
  handle('app:open-module', (_e, id: ModuleId) => host.openModule(id))
  handle('app:open-life', (_e, route?: string) => openLife(route))
  handle('app:open-settings', (_e, section?: string) => host.openSettings(section))
  handle('app:quit', () => host.quit())
  handle('app:copy', (_e, text: string) => stash.writeText(text))
  handle('win:hide', (e) => BrowserWindow.fromWebContents(e.sender)?.hide())
  handle('win:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close())

  // ---------------- 搜索 ----------------
  handle('search:query', (_e, ctx: SearchContext) => search(ctx))
  handle('search:list-query', async (_e, q: string) => {
    const a = win.getActivePlugin()
    if (!a || a.mode !== 'list') return []
    const p = plugins.getPlugin(a.pluginId)
    if (!p) return []
    const sf = plugins.getScript(p)?.features?.[a.code]
    if (!sf?.search) return [{ id: 'err', group: 'list', kind: 'list-item', title: p.scriptError ? `脚本错误：${p.scriptError}` : '该功能没有实现 search()', score: 0, action: { type: 'list-item', pluginId: a.pluginId, code: a.code, item: { title: '' } } }]
    const items = (await sf.search(q, plugins.createApi(p), { payload: a.payload, type: a.type })) ?? []
    const f = plugins.getFeature(a.pluginId, a.code)
    return items.slice(0, 100).map(
      (item, i): SearchResult => ({
        id: `list:${i}:${item.title}`,
        group: 'list',
        kind: 'list-item',
        title: item.title,
        subtitle: item.description,
        icon: item.icon ? plugins.resolveIcon(item.icon, p.dir) : f?.icon,
        badge: item.badge,
        score: 0,
        action: { type: 'list-item', pluginId: a.pluginId, code: a.code, item }
      })
    )
  })
  handle('search:execute', (_e, r: SearchResult, opts) => execute(r, opts))
  handle('search:resize', (_e, h: number) => win.setRootHeight(h))
  handle('search:hide', (_e, restore: boolean) => win.hideSearch(restore))
  handle('search:exit-plugin', () => win.exitPlugin())
  handle('search:detach', () => win.detachPlugin())
  handle('search:plugin-devtools', () => win.openPluginDevTools())
  handle('search:remove-recent', (_e, r: SearchResult) => {
    const k = usageKey(r)
    if (k) forgetUsage(k)
  })
  ipcMain.on('search:sub-input-change', (_e, text: string) => win.forwardSubInput(text))
  ipcMain.on('search:sub-input-key', (_e, key: string) => win.forwardSubInputKey(key))
  handle('search:files-from-clipboard', () => clip.readFiles())

  // ---------------- 插件管理 ----------------
  handle('plugins:list', () => plugins.listPlugins())
  handle('plugins:set-enabled', (_e, id: string, on: boolean) => plugins.setPluginEnabled(id, on))
  handle('plugins:reload', () => plugins.loadPlugins())
  handle('plugins:import', async () => {
    const r = await dialog.showOpenDialog({
      title: '导入插件（文件夹或 .zip）',
      properties: ['openFile', 'openDirectory'],
      filters: [{ name: '插件', extensions: ['zip', 'orbit'] }]
    })
    if (r.canceled || !r.filePaths[0]) return null
    return plugins.importPlugin(r.filePaths[0])
  })
  handle('plugins:import-path', (_e, p: string) => plugins.importPlugin(p))
  handle('plugins:add-dev', async () => {
    const r = await dialog.showOpenDialog({ title: '选择插件开发目录', properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    return plugins.addDevPlugin(r.filePaths[0])
  })
  handle('plugins:remove', (_e, id: string) => plugins.removePlugin(id))
  handle('plugins:scaffold', async (_e, name: string) => {
    const dir = plugins.scaffoldPlugin(name)
    await shell.openPath(dir)
    return dir
  })
  handle('plugins:open-dir', (_e, dir?: string) => shell.openPath(dir ?? paths.plugins))
  handle('plugins:open-guide', () => shell.openPath(paths.docs))
  handle('plugins:enter', (_e, pluginId: string, code: string, payload: unknown) =>
    host.enterFeature({ pluginId, code, payload: payload ?? '', type: 'text' })
  )

  // ---------------- 插件 API（来自插件页面） ----------------
  handle('plugin:api', async (e, method: string, ...args: any[]) => {
    const owner = win.pluginOwner(e.sender)
    if (!owner) throw new Error('未授权的调用')
    const p = plugins.getPlugin(owner.pluginId)
    if (!p) throw new Error('插件不存在')
    const api = plugins.createApi(p)
    switch (method) {
      case 'getEnter':
        return owner.enter
      case 'copyText':
        return api.copyText(args[0])
      case 'copyImage':
        return api.copyImage(args[0])
      case 'readText':
        return clip.readText()
      case 'readImage':
        return clip.readImageDataUrl()
      case 'pasteText':
        return host.pasteText(args[0])
      case 'hideMainWindow':
        return win.hideSearch(true)
      case 'outPlugin':
        return win.exitPlugin()
      case 'setSubInput':
        return win.setSubInput(e.sender, true, args[0])
      case 'removeSubInput':
        return win.setSubInput(e.sender, false)
      case 'setSubInputValue':
        return win.setSubInputValue(e.sender, args[0])
      case 'setHeight':
        return win.setPluginHeight(e.sender, args[0])
      case 'notify':
        return new Notification({ title: args[0] ?? p.manifest.name, body: args[1] ?? '' }).show()
      case 'openExternal':
        return shell.openExternal(args[0])
      case 'openPath':
        return shell.openPath(args[0])
      case 'showItemInFolder':
        return shell.showItemInFolder(args[0])
      case 'openSettings':
        win.hideSearch(false)
        return host.openSettings(args[0])
      case 'redirect':
        return host.enterFeature({ pluginId: args[0], code: args[1], payload: args[2] ?? '', type: 'redirect' })
      case 'http': {
        const [url, init] = args
        const res = await fetch(url, init)
        const headers: Record<string, string> = {}
        res.headers.forEach((v, k) => (headers[k] = v))
        return { status: res.status, ok: res.ok, headers, text: await res.text() }
      }
      case 'ocr':
        return ocr(args[0])
      case 'screenCapture': {
        win.hideSearch(false)
        await new Promise((r) => setTimeout(r, 150))
        const file = await screenCapture()
        await win.showSearch()
        if (!file) return null
        return nativeImage.createFromPath(file).toDataURL()
      }
      case 'dbGet':
        return api.db.get(args[0])
      case 'dbSet':
        return api.db.set(args[0], args[1])
      case 'dbRemove':
        return api.db.remove(args[0])
      case 'dbAll':
        return api.db.all()
      case 'invoke': {
        const [name, ...rest] = args
        const fn = plugins.getScript(p)?.methods?.[name]
        if (!fn) throw new Error(`script.js 中没有方法 ${name}`)
        return await fn(...rest, api)
      }
      case 'getPath':
        return args[0] === 'data' ? api.plugin.dataDir : args[0] === 'plugin' ? p.dir : app.getPath(args[0])
      case 'aiAvailable':
        try {
          resolveModel()
          return true
        } catch {
          return false
        }
      case 'select': {
        const [code, item, query] = args
        return runSelect(owner.pluginId, code, item, query)
      }
    }
    throw new Error(`未知 API：${method}`)
  })
  handle('plugin:ai-chat', async (e, reqId: string, opts: any) => {
    if (!win.pluginOwner(e.sender)) throw new Error('未授权的调用')
    const { provider, model } = resolveModel(opts.providerId, opts.model)
    const messages = opts.system ? [{ role: 'system', content: opts.system }, ...opts.messages] : opts.messages
    return chatOnce({ provider, model, messages, temperature: opts.temperature }, (d) => {
      if (!e.sender.isDestroyed()) e.sender.send('plugin:ai-delta', reqId, d)
    })
  })

  // ---------------- AI ----------------
  handle('ai:list-models', (_e, p: AIProvider) => listModels(p))
  handle('ai:test', (_e, p: AIProvider, model: string) => testProvider(p, model))
  handle('ai:available', () => {
    try {
      resolveModel()
      return true
    } catch {
      return false
    }
  })

  // ---------------- Life ----------------
  handle('life:records', (_e, f) => life.listRecords(f))
  handle('life:record-get', (_e, id: string) => life.getRecord(id))
  handle('life:record-save', (_e, r, source?: 'manual' | 'agent' | 'quick') => life.saveRecord(r, source))
  handle('life:record-delete', (_e, id: string) => life.deleteRecord(id))
  handle('life:record-restore', (_e, id: string, idx: number) => life.restoreVersion(id, idx))
  handle('life:tags', () => life.allTags())
  handle('life:stats', () => life.recordStats())
  handle('life:skills', () => life.listSkills())
  handle('life:skill-save', (_e, s) => life.saveSkill(s))
  handle('life:skill-delete', (_e, id: string) => life.deleteSkill(id))
  handle('life:reviews', () => life.listReviews())
  handle('life:review-save', (_e, r) => life.saveReview(r))
  handle('life:review-delete', (_e, id: string) => life.deleteReview(id))
  handle('life:review-generate', (_e, genId: string, opts) => agent.generateReview(genId, opts))
  handle('life:gen-stop', (_e, genId: string) => agent.stopGeneration(genId))
  handle('life:extract-skills', (_e, opts) => agent.extractSkills(opts))
  handle('life:organize', (_e, text: string) => agent.organize(text))
  handle('life:convs', () => life.listConversations())
  handle('life:conv-get', (_e, id: string) => life.getConversation(id))
  handle('life:conv-create', (_e, agentId: string) => life.createConversation(agentId))
  handle('life:conv-update', (_e, id: string, patch) => life.updateConversation(id, patch))
  handle('life:conv-delete', (_e, id: string) => {
    agent.stopConversation(id)
    life.deleteConversation(id)
  })
  handle('life:chat-send', (_e, id: string, content: string, atts?: ChatAttachment[]) => agent.sendMessage(id, content, atts))
  handle('life:chat-stop', (_e, id: string) => agent.stopConversation(id))
  handle('life:chat-edit', (_e, id: string, mid: string, content: string, regen: boolean) => agent.editMessage(id, mid, content, regen))
  handle('life:chat-regenerate', (_e, id: string, mid: string) => agent.regenerate(id, mid))
  handle('life:chat-delete-msg', (_e, id: string, mid: string) => agent.deleteMessage(id, mid))
  handle('life:chat-running', (_e, id: string) => agent.isRunning(id))
  handle('life:read-files', async (_e, files: string[]) => {
    const out: (ChatAttachment | { name: string; error: string })[] = []
    for (const f of files) {
      try {
        out.push(await extractFileText(f))
      } catch (err: any) {
        out.push({ name: f.split('/').pop() ?? f, error: err?.message ?? String(err) })
      }
    }
    return out
  })
  handle('life:pick-files', async () => {
    const r = await dialog.showOpenDialog({
      title: '选择要处理的文档',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '文档', extensions: ['txt', 'md', 'markdown', 'pdf', 'docx', 'json', 'csv', 'log', 'html', 'xml', 'yaml', 'yml'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    })
    return r.canceled ? [] : r.filePaths
  })
  handle('life:export', async () => {
    const r = await dialog.showSaveDialog({ title: '导出 Life 记录', defaultPath: `orbit-life-${Date.now()}.md` })
    if (r.canceled || !r.filePath) return null
    writeFileSync(r.filePath, life.exportMarkdown())
    shell.showItemInFolder(r.filePath)
    return r.filePath
  })

  // ---------------- Stash ----------------
  handle('stash:clips', (_e, q: string, kind?: string) => stash.listClips(q, kind))
  handle('stash:clip-use', async (_e, id: string, mode: 'copy' | 'paste') => {
    const c = await stash.writeClip(id)
    if (!c) return
    if (mode === 'paste' || getSettings().stash.pasteOnSelect) {
      if (c.kind === 'image' && c.image) await host.pasteImage(c.image)
      else await host.pasteText(c.kind === 'text' ? c.text! : (c.files ?? []).join('\n'))
    } else {
      hideStash(true)
    }
  })
  handle('stash:clip-pin', (_e, id: string) => stash.togglePin(id))
  handle('stash:clip-delete', (_e, id: string) => stash.deleteClip(id))
  handle('stash:clips-clear', () => stash.clearClips())
  handle('stash:shelf', () => stash.listShelf())
  handle('stash:shelf-add', (_e, files: string[]) => stash.addToShelf(files))
  handle('stash:shelf-remove', (_e, ids: string[]) => stash.removeFromShelf(ids))
  handle('stash:shelf-clear', () => stash.clearShelf())
  handle('stash:shelf-pick', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openFile', 'openDirectory', 'multiSelections'] })
    if (!r.canceled) stash.addToShelf(r.filePaths)
  })
  ipcMain.on('stash:shelf-drag', (e, files: string[]) => void stash.startDrag(e.sender, files))
  handle('stash:snippets', () => stash.listSnippets())
  handle('stash:snippet-save', (_e, s) => stash.saveSnippet(s))
  handle('stash:snippet-delete', (_e, id: string) => stash.deleteSnippet(id))
  handle('stash:snippet-use', async (_e, id: string, mode: 'copy' | 'paste') => {
    const s = stash.getSnippet(id)
    if (!s) return
    if (mode === 'paste') await host.pasteText(s.content)
    else {
      await stash.writeText(s.content)
      hideStash(true)
    }
  })
  handle('stash:pin-window', (_e, v: boolean) => setStashPinned(v))
  handle('stash:hide', (_e, restore: boolean) => hideStash(restore))
  handle('stash:ocr', (_e, imagePath: string) => ocr(imagePath))
}

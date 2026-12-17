import { Notification, shell } from 'electron'
import * as clip from '../clip'
import { execFile } from 'child_process'
import { createRequire } from 'module'
import { cpSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { basename, isAbsolute, join, resolve } from 'path'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import AdmZip from 'adm-zip'
import type { CmdSpec, ListItem, PluginFeature, PluginInfo, PluginManifest } from '@shared/types'
import { broadcast, paths } from '../paths'
import { getSettings, setSettings } from '../settings'
import { JsonStore } from '../store'
import { chatOnce, resolveModel, type OAMessage } from '../ai/client'
import { ocr } from '../native/helper'
import { host } from '../host'
import { fileUrl } from '../protocol'

const nodeRequire = createRequire(__filename)

export interface LoadedPlugin {
  manifest: PluginManifest
  info: PluginInfo
  dir: string
  script?: PluginScript | null
  scriptError?: string
}

export interface ScriptFeature {
  search?: (query: string, api: ScriptApi, ctx: { payload: unknown; type: string }) => ListItem[] | Promise<ListItem[]>
  select?: (item: ListItem, api: ScriptApi, ctx: { query: string }) => unknown
  enter?: (payload: unknown, api: ScriptApi, ctx: { type: string; code: string }) => unknown
}

export interface PluginScript {
  features?: Record<string, ScriptFeature>
  methods?: Record<string, (...args: any[]) => unknown>
  onLoad?: (api: ScriptApi) => void
}

const plugins = new Map<string, LoadedPlugin>()
const dbs = new Map<string, JsonStore<Record<string, unknown>>>()

function isRelativeFile(icon: string): boolean {
  return !!icon && !icon.includes(':') && /\.(png|jpe?g|svg|gif|webp|ico)$/i.test(icon)
}

export function resolveIcon(icon: string | undefined, dir: string, fallback = 'lucide:Puzzle'): string {
  if (!icon) return fallback
  if (isRelativeFile(icon)) return `url:${fileUrl(join(dir, icon))}`
  if (isAbsolute(icon)) return `url:${fileUrl(icon)}`
  if (/^(https?|orbit|data):/.test(icon)) return `url:${icon}`
  if (/^(lucide|emoji|url|img):/.test(icon)) return icon
  // 纯 emoji
  return `emoji:${icon}`
}

function readManifest(dir: string): PluginManifest {
  const file = join(dir, 'plugin.json')
  const m = JSON.parse(readFileSync(file, 'utf8')) as PluginManifest
  if (!m.id || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(m.id)) throw new Error('plugin.json 缺少合法的 id')
  if (!m.name) throw new Error('plugin.json 缺少 name')
  if (!Array.isArray(m.features) || !m.features.length) throw new Error('plugin.json 至少需要一个 feature')
  for (const f of m.features) {
    if (!f.code) throw new Error('feature 缺少 code')
    if (!Array.isArray(f.cmds)) f.cmds = []
    f.mode = f.mode ?? (m.main ? 'ui' : 'none')
  }
  return m
}

function load(dir: string, source: PluginInfo['source']): void {
  let manifest: PluginManifest
  try {
    manifest = readManifest(dir)
  } catch (e: any) {
    const id = `broken:${basename(dir)}`
    plugins.set(id, {
      manifest: { id, name: basename(dir), features: [] },
      dir,
      info: {
        id, name: basename(dir), version: '', description: '', author: '', icon: 'lucide:TriangleAlert', dir, source,
        enabled: false, hasUI: false, hasScript: false, features: [], error: e?.message ?? String(e)
      }
    })
    return
  }
  const disabled = getSettings().plugins.disabled
  const icon = resolveIcon(manifest.icon, dir)
  const features = manifest.features.map((f) => ({ ...f, icon: f.icon ? resolveIcon(f.icon, dir, icon) : icon }))
  // 用户/开发插件可覆盖同 id 的内置插件
  plugins.set(manifest.id, {
    manifest: { ...manifest, features },
    dir,
    info: {
      id: manifest.id,
      name: manifest.name,
      version: manifest.version ?? '0.0.0',
      description: manifest.description ?? '',
      author: manifest.author ?? '',
      icon,
      dir,
      source,
      enabled: !disabled.includes(manifest.id),
      hasUI: !!manifest.main || features.some((f) => !!f.entry),
      hasScript: !!manifest.script,
      features
    }
  })
}

function scanDir(root: string, source: PluginInfo['source']): void {
  if (!existsSync(root)) return
  for (const name of readdirSync(root)) {
    const dir = join(root, name)
    try {
      if (statSync(dir).isDirectory() && existsSync(join(dir, 'plugin.json'))) load(dir, source)
    } catch {
      /* ignore */
    }
  }
}

export function loadPlugins(): void {
  // 清理脚本缓存，支持热重载
  for (const p of plugins.values()) {
    if (p.manifest.script) {
      const f = join(p.dir, p.manifest.script)
      for (const k of Object.keys(nodeRequire.cache)) if (k.startsWith(p.dir)) delete nodeRequire.cache[k]
      void f
    }
  }
  plugins.clear()
  scanDir(paths.builtinPlugins, 'builtin')
  scanDir(paths.plugins, 'user')
  for (const d of getSettings().plugins.devPaths) {
    if (existsSync(join(d, 'plugin.json'))) load(d, 'dev')
  }
  broadcast('plugins:changed')
}

export function listPlugins(): PluginInfo[] {
  const order = { builtin: 0, user: 1, dev: 2 }
  return [...plugins.values()].map((p) => p.info).sort((a, b) => order[a.source] - order[b.source] || a.name.localeCompare(b.name))
}

export function enabledPlugins(): LoadedPlugin[] {
  return [...plugins.values()].filter((p) => p.info.enabled && !p.info.error)
}

export function getPlugin(id: string): LoadedPlugin | undefined {
  return plugins.get(id)
}

export function getFeature(id: string, code: string): PluginFeature | undefined {
  return plugins.get(id)?.manifest.features.find((f) => f.code === code)
}

export function getScript(p: LoadedPlugin): PluginScript | null {
  if (!p.manifest.script) return null
  if (p.script !== undefined) return p.script
  try {
    const mod = nodeRequire(resolve(p.dir, p.manifest.script))
    p.script = (mod?.default ?? mod) as PluginScript
    p.script.onLoad?.(createApi(p))
  } catch (e: any) {
    console.error(`[plugin:${p.manifest.id}] script error`, e)
    p.script = null
    p.scriptError = e?.message ?? String(e)
  }
  return p.script
}

export function setPluginEnabled(id: string, enabled: boolean): void {
  setSettings((s) => {
    s.plugins.disabled = s.plugins.disabled.filter((x) => x !== id)
    if (!enabled) s.plugins.disabled.push(id)
  })
  const p = plugins.get(id)
  if (p) p.info.enabled = enabled
  broadcast('plugins:changed')
}

// ---------------- 插件数据 ----------------

export function pluginDataDir(id: string): string {
  const d = join(paths.pluginData, id)
  mkdirSync(d, { recursive: true })
  return d
}

export function pluginDb(id: string): JsonStore<Record<string, unknown>> {
  let db = dbs.get(id)
  if (!db) {
    db = new JsonStore<Record<string, unknown>>(join(pluginDataDir(id), 'db.json'), () => ({}))
    dbs.set(id, db)
  }
  return db
}

// ---------------- 脚本侧 API ----------------

export type ScriptApi = ReturnType<typeof createApi>

export function createApi(p: LoadedPlugin) {
  const id = p.manifest.id
  return {
    plugin: { id, dir: p.dir, dataDir: pluginDataDir(id) },
    copyText: (text: string) => clip.writeText(String(text)),
    readText: () => clip.readText(),
    readImage: () => clip.readImageDataUrl(),
    copyImage: (img: string) => (img.startsWith('data:') ? clip.writeImageDataUrl(img) : clip.writeImageFile(img)),
    pasteText: (text: string) => host.pasteText(String(text)),
    openExternal: (url: string) => shell.openExternal(url),
    openPath: (path: string) => shell.openPath(path),
    showItemInFolder: (path: string) => shell.showItemInFolder(path),
    notify: (title: string, body = '') => new Notification({ title, body }).show(),
    hideMainWindow: () => host.hideSearch(true),
    redirect: (pluginId: string, code: string, payload: unknown = '') =>
      host.enterFeature({ pluginId, code, payload, type: 'redirect' }),
    fetch: (url: string, init?: RequestInit) => fetch(url, init),
    ai: {
      chat: async (opts: { messages: OAMessage[]; system?: string; temperature?: number; providerId?: string; model?: string }, onDelta?: (t: string) => void) => {
        const { provider, model } = resolveModel(opts.providerId, opts.model)
        const messages = opts.system ? [{ role: 'system' as const, content: opts.system }, ...opts.messages] : opts.messages
        return chatOnce({ provider, model, messages, temperature: opts.temperature }, onDelta)
      }
    },
    ocr: (image: string | Buffer) => ocr(image),
    exec: (cmd: string, args: string[] = [], opts: { timeout?: number } = {}) =>
      new Promise<{ stdout: string; stderr: string; code: number }>((res) => {
        execFile(cmd, args, { timeout: opts.timeout ?? 15000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) =>
          res({ stdout: String(stdout), stderr: String(stderr), code: err ? ((err as any).code ?? 1) : 0 })
        )
      }),
    download: async (url: string, dest: string, onProgress?: (received: number, total: number) => void) => {
      const res = await fetch(url, { redirect: 'follow' })
      if (!res.ok || !res.body) throw new Error(`下载失败 HTTP ${res.status}`)
      const total = Number(res.headers.get('content-length') ?? 0)
      let received = 0
      const body = Readable.fromWeb(res.body as any)
      body.on('data', (chunk: Buffer) => {
        received += chunk.length
        onProgress?.(received, total)
      })
      mkdirSync(resolve(dest, '..'), { recursive: true })
      await pipeline(body, createWriteStream(dest))
      return dest
    },
    unzip: (zipFile: string, destDir: string) => {
      new AdmZip(zipFile).extractAllTo(destDir, true)
      return destDir
    },
    db: {
      get: (key: string) => pluginDb(id).data[key],
      set: (key: string, value: unknown) => {
        const db = pluginDb(id)
        db.data[key] = value
        db.save()
      },
      remove: (key: string) => {
        const db = pluginDb(id)
        delete db.data[key]
        db.save()
      },
      all: () => ({ ...pluginDb(id).data })
    }
  }
}

// ---------------- 导入 / 创建 / 删除 ----------------

function findManifestDir(root: string, depth = 0): string | null {
  if (existsSync(join(root, 'plugin.json'))) return root
  if (depth > 1) return null
  for (const n of readdirSync(root)) {
    const d = join(root, n)
    if (n.startsWith('.') || n === '__MACOSX') continue
    try {
      if (statSync(d).isDirectory()) {
        const r = findManifestDir(d, depth + 1)
        if (r) return r
      }
    } catch {
      /* ignore */
    }
  }
  return null
}

export function importPlugin(src: string): PluginInfo {
  let dir = src
  let tmp: string | null = null
  if (src.toLowerCase().endsWith('.zip') || src.toLowerCase().endsWith('.orbit')) {
    tmp = join(paths.temp, `import-${Date.now()}`)
    new AdmZip(src).extractAllTo(tmp, true)
    dir = tmp
  }
  const found = findManifestDir(dir)
  if (!found) throw new Error('没有找到 plugin.json')
  const m = readManifest(found)
  const dest = join(paths.plugins, m.id)
  if (existsSync(dest)) rmSync(dest, { recursive: true, force: true })
  cpSync(found, dest, { recursive: true })
  if (tmp) rmSync(tmp, { recursive: true, force: true })
  loadPlugins()
  return plugins.get(m.id)!.info
}

export function addDevPlugin(dir: string): PluginInfo {
  const found = findManifestDir(dir)
  if (!found) throw new Error('没有找到 plugin.json')
  readManifest(found)
  setSettings((s) => {
    if (!s.plugins.devPaths.includes(found)) s.plugins.devPaths.push(found)
  })
  loadPlugins()
  const m = readManifest(found)
  return plugins.get(m.id)!.info
}

export function removePlugin(id: string): void {
  const p = plugins.get(id)
  if (!p) return
  if (p.info.source === 'builtin') throw new Error('内置插件不能删除，可以禁用')
  if (p.info.source === 'dev') {
    setSettings((s) => {
      s.plugins.devPaths = s.plugins.devPaths.filter((d) => d !== p.dir)
    })
  } else {
    rmSync(p.dir, { recursive: true, force: true })
  }
  loadPlugins()
}

export function scaffoldPlugin(name: string): string {
  const safe = name.trim() || 'my-plugin'
  let id = safe.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-plugin'
  let dir = join(paths.plugins, id)
  let i = 2
  while (existsSync(dir)) {
    dir = join(paths.plugins, `${id}-${i}`)
    i++
  }
  id = basename(dir)
  mkdirSync(dir, { recursive: true })
  const manifest = {
    id,
    name: safe,
    version: '0.1.0',
    description: '我的第一个 Orbit 插件',
    author: '',
    icon: 'emoji:🧩',
    main: 'index.html',
    script: 'script.js',
    features: [
      { code: 'ui', explain: `${safe}：打开界面`, mode: 'ui', cmds: [safe, id, { type: 'over', label: `用 ${safe} 处理`, minLength: 1, maxLength: 500 }] },
      { code: 'upper', explain: '把文字转成大写（列表模式示例）', mode: 'list', cmds: ['upper', '大写'] },
      { code: 'rand', explain: '随机数（内联结果示例）', mode: 'inline', match: '^rand\\s*\\d*$', cmds: [] }
    ]
  }
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify(manifest, null, 2))
  writeFileSync(
    join(dir, 'script.js'),
    `// 运行在 Orbit 主进程（Node.js）中，可使用 require 引入 Node 模块
module.exports = {
  features: {
    // 列表模式：在 Orbit 搜索框中输入，结果实时显示在列表里
    upper: {
      search(query) {
        if (!query) return [{ title: '输入任意文字…', description: '回车复制大写结果' }]
        return [{ title: query.toUpperCase(), description: '回车复制', data: query.toUpperCase() }]
      },
      select(item, orbit) {
        if (item.data) { orbit.copyText(item.data); orbit.notify('已复制', item.data); orbit.hideMainWindow() }
      }
    },
    // 内联模式：无需进入插件，直接在主搜索结果顶部给出答案
    rand: {
      search(query) {
        const max = Number(query.replace(/\\D/g, '')) || 100
        const n = Math.floor(Math.random() * max) + 1
        return [{ title: String(n), description: \`1 ~ \${max} 之间的随机数，回车复制\`, data: String(n) }]
      },
      select(item, orbit) { orbit.copyText(item.data); orbit.hideMainWindow() }
    }
  },
  // 供 UI 页面通过 orbit.invoke('hello', ...) 调用的 Node 方法
  methods: {
    hello(name) { return \`你好，\${name}！来自 Node 的问候 (\${process.version})\` }
  }
}
`
  )
  writeFileSync(
    join(dir, 'index.html'),
    `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  :root { color-scheme: light dark; font-family: -apple-system, "PingFang SC", sans-serif; }
  body { margin: 0; padding: 20px; background: transparent; }
  .card { padding: 16px; border-radius: 12px; background: rgba(127,127,127,.08); }
  textarea { width: 100%; height: 120px; box-sizing: border-box; border-radius: 8px; border: 1px solid rgba(127,127,127,.25); padding: 10px; background: transparent; font: inherit; }
  button { margin-top: 10px; padding: 6px 14px; border-radius: 8px; border: 0; background: #7B61FF; color: #fff; cursor: pointer; }
</style>
</head>
<body>
  <div class="card">
    <h3 style="margin-top:0">${safe}</h3>
    <p id="info">等待进入…</p>
    <textarea id="text" placeholder="也可以直接在上方 Orbit 搜索框中输入"></textarea>
    <button id="btn">调用 Node 方法</button>
    <p id="out"></p>
  </div>
<script>
  const text = document.getElementById('text')
  orbit.onPluginEnter(({ code, type, payload }) => {
    document.getElementById('info').textContent = '进入方式：' + type + '，功能：' + code
    if (typeof payload === 'string') text.value = payload
    // 使用主搜索框作为本插件的输入框
    orbit.setSubInput((v) => { text.value = v }, '在这里输入…')
  })
  document.getElementById('btn').onclick = async () => {
    document.getElementById('out').textContent = await orbit.invoke('hello', text.value || 'Orbit')
  }
</script>
</body>
</html>
`
  )
  writeFileSync(
    join(dir, 'README.md'),
    `# ${safe}\n\nOrbit 插件模板。编辑 plugin.json / script.js / index.html 后，在「设置 → 插件」点击“重新加载”即可生效。\n完整规则见 PLUGIN_GUIDE.md。\n`
  )
  loadPlugins()
  return dir
}

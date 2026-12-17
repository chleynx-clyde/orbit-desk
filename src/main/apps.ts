import { app, nativeImage, shell } from 'electron'
import { createHash } from 'crypto'
import { existsSync, readdirSync, statSync, writeFileSync } from 'fs'
import { homedir } from 'os'
import { basename, join } from 'path'
import { appInfo, helperAvailable } from './native/helper'
import { isMac, paths } from './paths'
import { JsonStore } from './store'

export interface AppEntry {
  path: string
  name: string
  englishName: string
  bundleId: string
  icon: string
  mtime: number
}

interface AppIndex {
  scannedAt: number
  apps: AppEntry[]
}

let store: JsonStore<AppIndex>
let scanning: Promise<void> | null = null

const SCAN_DIRS = [
  '/Applications',
  '/Applications/Utilities',
  '/System/Applications',
  '/System/Applications/Utilities',
  join(homedir(), 'Applications')
]
const EXTRA_APPS = ['/System/Library/CoreServices/Finder.app']

function collectApps(): { path: string; mtime: number }[] {
  const out = new Map<string, number>()
  const add = (p: string): void => {
    try {
      out.set(p, statSync(p).mtimeMs)
    } catch {
      /* ignore */
    }
  }
  for (const dir of SCAN_DIRS) {
    if (!existsSync(dir)) continue
    let entries: string[] = []
    try {
      entries = readdirSync(dir)
    } catch {
      continue
    }
    for (const name of entries) {
      if (name.startsWith('.')) continue
      const full = join(dir, name)
      if (name.endsWith('.app')) {
        add(full)
      } else {
        // 二级目录，如 /Applications/Adobe Photoshop/xxx.app
        try {
          if (!statSync(full).isDirectory()) continue
          for (const sub of readdirSync(full)) {
            if (sub.endsWith('.app')) add(join(full, sub))
          }
        } catch {
          /* ignore */
        }
      }
    }
  }
  for (const p of EXTRA_APPS) if (existsSync(p)) add(p)
  return [...out.entries()].map(([path, mtime]) => ({ path, mtime }))
}

function iconFile(path: string, mtime: number): string {
  const h = createHash('sha1').update(path + ':' + Math.floor(mtime)).digest('hex').slice(0, 16)
  return join(paths.iconCache, `${h}.png`)
}

async function scan(): Promise<void> {
  const found = collectApps()
  const old = new Map(store.data.apps.map((a) => [a.path, a]))
  const result: AppEntry[] = []
  const todo: { path: string; mtime: number; iconOut: string | null }[] = []
  for (const f of found) {
    const prev = old.get(f.path)
    const icon = iconFile(f.path, f.mtime)
    if (prev && prev.mtime === f.mtime && existsSync(icon)) {
      result.push(prev)
    } else {
      todo.push({ path: f.path, mtime: f.mtime, iconOut: existsSync(icon) ? null : icon })
    }
  }
  if (todo.length) {
    if (helperAvailable()) {
      const infos = await appInfo(todo.map((t) => ({ path: t.path, iconOut: t.iconOut })), 128)
      const byPath = new Map(infos.map((i) => [i.path, i]))
      for (const t of todo) {
        const info = byPath.get(t.path)
        const base = basename(t.path, '.app')
        result.push({
          path: t.path,
          name: info?.name || base,
          englishName: info?.englishName || base,
          bundleId: info?.bundleId || '',
          icon: `orbit://icon/${basename(iconFile(t.path, t.mtime))}`,
          mtime: t.mtime
        })
      }
    } else {
      for (const t of todo) {
        const base = basename(t.path, '.app')
        const out = iconFile(t.path, t.mtime)
        try {
          let img = nativeImage.createEmpty()
          if (isMac) img = await nativeImage.createThumbnailFromPath(t.path, { width: 128, height: 128 })
          if (img.isEmpty()) img = await app.getFileIcon(t.path, { size: 'large' })
          writeFileSync(out, img.toPNG())
        } catch {
          /* ignore */
        }
        result.push({
          path: t.path,
          name: base,
          englishName: base,
          bundleId: '',
          icon: `orbit://icon/${basename(out)}`,
          mtime: t.mtime
        })
      }
    }
  }
  result.sort((a, b) => a.name.localeCompare(b.name))
  store.data = { scannedAt: Date.now(), apps: result }
  store.save()
}

export function initApps(): void {
  store = new JsonStore<AppIndex>(join(paths.data, 'apps.json'), () => ({ scannedAt: 0, apps: [] }))
  refreshApps()
}

export function refreshApps(force = false): Promise<void> {
  if (scanning) return scanning
  if (!force && Date.now() - store.data.scannedAt < 60_000 && store.data.apps.length) return Promise.resolve()
  scanning = scan()
    .catch((e) => console.error('[apps] scan failed', e))
    .finally(() => {
      scanning = null
    })
  return scanning
}

export function getApps(): AppEntry[] {
  return store?.data.apps ?? []
}

export async function launchApp(path: string): Promise<void> {
  const err = await shell.openPath(path)
  if (err) throw new Error(err)
}

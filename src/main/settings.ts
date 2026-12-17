import { EventEmitter } from 'events'
import { join } from 'path'
import { BUILTIN_AGENTS, DEFAULT_MODULES, DEFAULT_SETTINGS } from '@shared/defaults'
import type { Settings } from '@shared/types'
import { JsonStore } from './store'
import { broadcast, paths } from './paths'

let store: JsonStore<Settings>
export const settingsEvents = new EventEmitter()

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function deepMerge<T>(base: T, patch: unknown): T {
  if (!isObj(base) || !isObj(patch)) return (patch === undefined ? base : patch) as T
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [k, v] of Object.entries(patch)) {
    out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : v
  }
  return out as T
}

function migrate(s: Settings): Settings {
  const merged = deepMerge(structuredClone(DEFAULT_SETTINGS), s)
  // 旧版自定义形状已由统一的唱片外观取代。
  delete (merged.ball as Settings['ball'] & { shape?: unknown }).shape
  // 保证三个模块都存在且顺序固定
  merged.modules = DEFAULT_MODULES.map((def) => ({
    ...def,
    ...(s?.modules?.find((m) => m.id === def.id) ?? {})
  }))
  // 补齐内置 Agent
  const agents = Array.isArray(s?.ai?.agents) ? s.ai.agents : []
  for (const a of BUILTIN_AGENTS) {
    if (!agents.find((x) => x.id === a.id)) agents.push(structuredClone(a))
  }
  merged.ai.agents = agents
  return merged
}

export function initSettings(): void {
  store = new JsonStore<Settings>(join(paths.userData, 'settings.json'), () =>
    structuredClone(DEFAULT_SETTINGS)
  )
  store.data = migrate(store.data)
  store.save()
}

export function getSettings(): Settings {
  return store.data
}

export function setSettings(patch: Partial<Settings> | ((s: Settings) => void)): Settings {
  const prev = structuredClone(store.data)
  if (typeof patch === 'function') {
    patch(store.data)
  } else {
    store.data = deepMerge(store.data, patch)
    // 数组字段整体替换
    for (const [k, v] of Object.entries(patch)) {
      if (Array.isArray(v)) (store.data as unknown as Record<string, unknown>)[k] = v
    }
  }
  store.save()
  settingsEvents.emit('change', store.data, prev)
  broadcast('settings:changed', store.data)
  return store.data
}

/** 静默更新（不广播，如位置保存） */
export function setSettingsSilently(fn: (s: Settings) => void): void {
  fn(store.data)
  store.save(800)
}

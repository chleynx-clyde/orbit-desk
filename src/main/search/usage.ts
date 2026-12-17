import { join } from 'path'
import type { SearchResult } from '@shared/types'
import { JsonStore } from '../store'
import { paths } from '../paths'

interface UsageItem {
  count: number
  last: number
  result: SearchResult
}

let store: JsonStore<Record<string, UsageItem>>

export function initUsage(): void {
  store = new JsonStore(join(paths.data, 'usage.json'), () => ({}))
}

export function usageKey(r: SearchResult): string | null {
  const a = r.action
  if (a.type === 'app') return `app:${a.path}`
  if (a.type === 'feature') return `feature:${a.pluginId}/${a.code}`
  if (a.type === 'command') return `command:${a.id}`
  if (a.type === 'snippet') return `snippet:${a.id}`
  return null
}

export function recordUsage(r: SearchResult): void {
  const key = usageKey(r)
  if (!key) return
  const prev = store.data[key]
  const clean: SearchResult = { ...r, highlight: undefined, group: 'recent' }
  if (clean.action.type === 'feature') clean.action = { ...clean.action, payload: '', cmdType: 'text' }
  store.data[key] = { count: (prev?.count ?? 0) + 1, last: Date.now(), result: clean }
  store.save()
}

export function usageBoost(key: string): number {
  const u = store.data[key]
  if (!u) return 0
  const hours = (Date.now() - u.last) / 3_600_000
  const recency = hours < 1 ? 8 : hours < 24 ? 5 : hours < 24 * 7 ? 2 : 0
  return Math.min(18, Math.log2(u.count + 1) * 4) + recency
}

export function recentResults(n = 8, valid?: (r: SearchResult) => boolean): SearchResult[] {
  return Object.values(store.data)
    .filter((u) => !valid || valid(u.result))
    .sort((a, b) => b.count * 0.3 + b.last / 3_600_000 - (a.count * 0.3 + a.last / 3_600_000))
    .slice(0, n)
    .map((u) => ({ ...u.result, group: 'recent' as const }))
}

export function forgetUsage(key: string): void {
  delete store.data[key]
  store.save()
}

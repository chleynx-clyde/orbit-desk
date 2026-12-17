import { useCallback, useEffect, useRef, useState } from 'react'
import type { Settings } from '@shared/types'

export const orbit = window.orbit
export const isMac = orbit.platform === 'darwin'

export function invoke<T = any>(channel: string, ...args: unknown[]): Promise<T> {
  return orbit.invoke<T>(channel, ...args)
}

export function errMsg(e: unknown): string {
  const m = (e as Error)?.message ?? String(e)
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

/** 订阅主进程事件 */
export function useIpc(channel: string, cb: (...args: any[]) => void, deps: unknown[] = []): void {
  const ref = useRef(cb)
  ref.current = cb
  useEffect(() => orbit.on(channel, (...a) => ref.current(...a)), [channel, ...deps])
}

let settingsCache: Settings | null = null
const settingsSubs = new Set<(s: Settings) => void>()
orbit.on('settings:changed', (s: Settings) => {
  settingsCache = s
  settingsSubs.forEach((f) => f(s))
})

export function useSettings(): [Settings | null, (patch: Partial<Settings> | ((s: Settings) => Settings)) => Promise<void>] {
  const [s, setS] = useState<Settings | null>(settingsCache)
  useEffect(() => {
    settingsSubs.add(setS)
    if (!settingsCache) {
      void invoke<Settings>('settings:get').then((x) => {
        settingsCache = x
        settingsSubs.forEach((f) => f(x))
      })
    }
    return () => {
      settingsSubs.delete(setS)
    }
  }, [])
  const update = useCallback(async (patch: Partial<Settings> | ((s: Settings) => Settings)) => {
    const next = typeof patch === 'function' ? patch(structuredClone(settingsCache!)) : patch
    // 乐观更新：避免受控输入框在 IPC 往返期间回退导致丢字/光标跳动
    if (settingsCache) {
      settingsCache = { ...settingsCache, ...next } as Settings
      settingsSubs.forEach((f) => f(settingsCache!))
    }
    await invoke('settings:set', next)
  }, [])
  return [s, update]
}

/** 跟随设置 / 系统切换暗色 */
export function useTheme(): boolean {
  const [settings] = useSettings()
  const [sysDark, setSysDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const f = (): void => setSysDark(mq.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [])
  const theme = settings?.general.theme ?? 'system'
  const dark = theme === 'dark' || (theme === 'system' && sysDark)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])
  return dark
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []): [T | undefined, () => void, boolean] {
  const [v, setV] = useState<T>()
  const [loading, setLoading] = useState(true)
  const [n, setN] = useState(0)
  useEffect(() => {
    let alive = true
    setLoading(true)
    fn()
      .then((x) => alive && setV(x))
      .catch(() => undefined)
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [...deps, n])
  return [v, () => setN((x) => x + 1), loading]
}

export function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v)
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms)
    return () => clearTimeout(t)
  }, [v, ms])
  return d
}

export function setAccent(color: string): void {
  document.documentElement.style.setProperty('--accent', color)
}

export function imgSrc(p: string): string {
  if (/^(https?|data|orbit|blob):/.test(p)) return p
  return `orbit://file/${encodeURIComponent(p)}`
}

export function fileIcon(p: string): string {
  return `orbit://fileicon/${encodeURIComponent(p)}`
}

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

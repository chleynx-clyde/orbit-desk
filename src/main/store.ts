import { existsSync, readFileSync, renameSync, writeFileSync, mkdirSync } from 'fs'
import { dirname } from 'path'

const all = new Set<JsonStore<unknown>>()

/** 简单可靠的 JSON 文件存储：防抖写入 + 原子替换 */
export class JsonStore<T> {
  data: T
  private timer: NodeJS.Timeout | null = null

  constructor(
    private file: string,
    defaults: () => T
  ) {
    let loaded: T | null = null
    try {
      if (existsSync(file)) loaded = JSON.parse(readFileSync(file, 'utf8'))
    } catch (e) {
      console.error('[store] failed to read', file, e)
      try {
        renameSync(file, file + '.broken-' + Date.now())
      } catch {
        /* ignore */
      }
    }
    this.data = loaded ?? defaults()
    all.add(this as JsonStore<unknown>)
  }

  save(delay = 300): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), delay)
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const tmp = this.file + '.tmp'
      writeFileSync(tmp, JSON.stringify(this.data, null, 2))
      renameSync(tmp, this.file)
    } catch (e) {
      console.error('[store] failed to write', this.file, e)
    }
  }
}

export function flushAllStores(): void {
  for (const s of all) s.flush()
}

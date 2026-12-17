export function uid(prefix = ''): string {
  const r = Math.random().toString(36).slice(2, 8)
  return `${prefix}${Date.now().toString(36)}${r}`
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

/** 本地时区的 YYYY-MM-DD */
export function toDateStr(d: Date | number = new Date()): string {
  const x = typeof d === 'number' ? new Date(d) : d
  return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`
}

export function parseDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function addDays(s: string, n: number): string {
  const d = parseDateStr(s)
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

/** 本周一 */
export function startOfWeek(s: string): string {
  const d = parseDateStr(s)
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  return toDateStr(d)
}

export function startOfMonth(s: string): string {
  const d = parseDateStr(s)
  return toDateStr(new Date(d.getFullYear(), d.getMonth(), 1))
}

export function endOfMonth(s: string): string {
  const d = parseDateStr(s)
  return toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0))
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
export function weekdayLabel(s: string): string {
  return WEEK[parseDateStr(s).getDay()]
}

export function formatTime(ts: number): string {
  const d = new Date(ts)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function relativeTime(ts: number): string {
  const diff = Date.now() - ts
  const m = Math.floor(diff / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${m} 分钟前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小时前`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d} 天前`
  return toDateStr(ts)
}

/** Electron accelerator → macOS 符号 */
export function prettyShortcut(acc: string, isMac = true): string[] {
  if (!acc) return []
  return acc.split('+').map((k) => {
    const key = k.trim()
    if (!isMac) return key
    switch (key) {
      case 'CommandOrControl':
      case 'CmdOrCtrl':
      case 'Command':
      case 'Cmd':
        return '⌘'
      case 'Control':
      case 'Ctrl':
        return '⌃'
      case 'Alt':
      case 'Option':
        return '⌥'
      case 'Shift':
        return '⇧'
      case 'Space':
        return 'Space'
      case 'Enter':
      case 'Return':
        return '↵'
      case 'Up':
        return '↑'
      case 'Down':
        return '↓'
      case 'Left':
        return '←'
      case 'Right':
        return '→'
      case 'Escape':
        return 'Esc'
      case 'Backspace':
        return '⌫'
      default:
        return key.length === 1 ? key.toUpperCase() : key
    }
  })
}

export function truncate(s: string, n: number): string {
  if (!s) return ''
  return s.length > n ? s.slice(0, n) + '…' : s
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

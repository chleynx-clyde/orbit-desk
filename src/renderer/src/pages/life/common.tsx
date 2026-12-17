import type { LifeRecord, RecordType } from '@shared/types'
import { RECORD_TYPES, MOODS } from '@shared/defaults'
import { toDateStr, addDays, weekdayLabel, formatTime, parseDateStr } from '@shared/utils'
import { Icon } from '../../components/Icon'
import { cn } from '../../components/ui'

export { RECORD_TYPES, MOODS }

export const typeMeta = (t: RecordType) => RECORD_TYPES.find((x) => x.id === t) ?? RECORD_TYPES[3]

export function TypeBadge({ type, className }: { type: RecordType; className?: string }) {
  const m = typeMeta(type)
  return (
    <span
      className={cn('inline-flex h-[20px] items-center gap-1 rounded-[6px] px-1.5 text-[11.5px] font-medium', className)}
      style={{ color: m.color, background: `color-mix(in srgb, ${m.color} 12%, transparent)` }}
    >
      <Icon spec={m.icon} size={11.5} strokeWidth={2.2} />
      {m.label}
    </span>
  )
}

export function dateLabel(d: string): string {
  const today = toDateStr()
  if (d === today) return '今天'
  if (d === addDays(today, -1)) return '昨天'
  if (d === addDays(today, -2)) return '前天'
  const dt = parseDateStr(d)
  const sameYear = dt.getFullYear() === new Date().getFullYear()
  return `${sameYear ? '' : dt.getFullYear() + '年'}${dt.getMonth() + 1}月${dt.getDate()}日`
}

export function fullDateLabel(d: string): string {
  return `${dateLabel(d)} · ${weekdayLabel(d)}`
}

export function plainPreview(md: string, n = 140): string {
  const t = md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~\-\[\]|]/g, ' ')
    .replace(/\(https?:[^)]+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return t.length > n ? t.slice(0, n) + '…' : t
}

export function groupByDate(list: LifeRecord[]): { date: string; items: LifeRecord[] }[] {
  const out: { date: string; items: LifeRecord[] }[] = []
  for (const r of list) {
    const g = out[out.length - 1]
    if (g && g.date === r.date) g.items.push(r)
    else out.push({ date: r.date, items: [r] })
  }
  return out
}

export function RecordCard({ r, onClick, compact }: { r: LifeRecord; onClick: () => void; compact?: boolean }) {
  const m = typeMeta(r.type)
  return (
    <div
      onClick={onClick}
      className="group relative cursor-default rounded-[12px] bg-card px-4 py-3 hairline transition-[box-shadow,transform] duration-150 hover:shadow-[0_4px_14px_rgba(0,0,0,.07)] dark:bg-white/[.04] dark:hover:bg-white/[.06]"
    >
      <span className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r-full" style={{ background: m.color }} />
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-fg">{r.title || '（无标题）'}</span>
        {r.mood ? <span className="text-[14px]">{MOODS[r.mood - 1]}</span> : null}
        {r.source === 'agent' && <span className="rounded-[5px] bg-field px-1.5 py-px text-[10.5px] font-medium text-fg-3">AI</span>}
        <span className="shrink-0 text-[11.5px] text-fg-4">{formatTime(r.createdAt)}</span>
      </div>
      {r.content && !compact && <div className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-fg-2">{plainPreview(r.content, 220)}</div>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <TypeBadge type={r.type} />
        {r.tags.slice(0, 5).map((t) => (
          <span key={t} className="text-[11.5px] text-fg-3">
            #{t}
          </span>
        ))}
      </div>
    </div>
  )
}

export function PageHeader({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="drag flex h-[60px] shrink-0 items-center justify-between gap-4 border-b border-line px-6">
      <div className="min-w-0">
        <div className="text-[15px] font-semibold tracking-[-0.01em] text-fg">{title}</div>
        {sub && <div className="truncate text-[11.5px] text-fg-3">{sub}</div>}
      </div>
      <div className="no-drag flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CalendarCheck, Flame, MessageCircleHeart, NotebookPen, Sparkles, Sprout, Wand2 } from 'lucide-react'
import type { LifeRecord, RecordType } from '@shared/types'
import { addDays, parseDateStr, startOfWeek, toDateStr, weekdayLabel } from '@shared/utils'
import { Button, Kbd, cn, toast } from '../../components/ui'
import { Icon } from '../../components/Icon'
import { errMsg, invoke, useIpc } from '../../lib/ipc'
import { MOODS, RECORD_TYPES, RecordCard } from './common'
import { RecordEditor, type Draft } from './RecordEditor'
import type { LifeRoute } from './LifeApp'

type Stats = { byDay: Record<string, number>; byType: Record<string, number>; total: number }

function greeting(): string {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 13) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

function streak(byDay: Record<string, number>): number {
  let d = toDateStr()
  if (!byDay[d]) d = addDays(d, -1)
  let n = 0
  while (byDay[d]) {
    n++
    d = addDays(d, -1)
  }
  return n
}

function Heatmap({ byDay }: { byDay: Record<string, number> }) {
  const WEEKS = 30
  const today = toDateStr()
  const start = addDays(startOfWeek(today), -7 * (WEEKS - 1))
  const days: string[] = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i))
  const level = (n: number): number => (n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4)
  const months: { i: number; label: string }[] = []
  for (let w = 0; w < WEEKS; w++) {
    const d = parseDateStr(days[w * 7])
    if (d.getDate() <= 7 && w < WEEKS - 1) months.push({ i: w, label: `${d.getMonth() + 1}月` })
  }
  const bg = (lv: number): string => (lv === 0 ? 'var(--field)' : `color-mix(in srgb, var(--accent) ${[0, 30, 55, 78, 100][lv]}%, transparent)`)
  return (
    <div>
      <div className="relative mb-1.5 h-3.5 text-[10.5px] text-fg-4">
        {months.map((m) => (
          <span key={m.i} className="absolute" style={{ left: `${(m.i / WEEKS) * 100}%` }}>
            {m.label}
          </span>
        ))}
      </div>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))`, gridTemplateRows: 'repeat(7, auto)', gridAutoFlow: 'column' }}>
        {days.map((d) => {
          const n = byDay[d] ?? 0
          const lv = level(n)
          const future = d > today
          return (
            <div
              key={d}
              title={`${d} · ${n} 条记录`}
              className="aspect-square rounded-[3px]"
              style={{
                background: future ? 'transparent' : bg(lv),
                boxShadow: d === today ? 'inset 0 0 0 1.2px var(--fg-3)' : lv === 0 && !future ? 'inset 0 0 0 0.5px var(--line)' : undefined
              }}
            />
          )
        })}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[10.5px] text-fg-4">
        少
        {[0, 1, 2, 3, 4].map((lv) => (
          <span key={lv} className="h-2.5 w-2.5 rounded-[2px]" style={{ background: bg(lv), boxShadow: lv === 0 ? 'inset 0 0 0 0.5px var(--line)' : undefined }} />
        ))}
        多
      </div>
    </div>
  )
}

export default function Today({ go, aiOk }: { go: (p: LifeRoute['page'], arg?: string) => void; aiOk: boolean }) {
  const today = toDateStr()
  const [records, setRecords] = useState<LifeRecord[]>([])
  const [stats, setStats] = useState<Stats>({ byDay: {}, byType: {}, total: 0 })
  const [skillCount, setSkillCount] = useState(0)
  const [text, setText] = useState('')
  const [type, setType] = useState<RecordType | 'auto'>('auto')
  const [mood, setMood] = useState<number | undefined>()
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)

  const load = (): void => {
    void invoke<LifeRecord[]>('life:records', { from: today, to: today }).then(setRecords)
    void invoke<Stats>('life:stats').then(setStats)
    void invoke<unknown[]>('life:skills').then((s) => setSkillCount(s.length))
  }
  useEffect(load, [])
  useIpc('life:changed', load)

  useEffect(() => {
    if (!aiOk && type === 'auto') setType('diary')
  }, [aiOk])

  const weekCount = useMemo(() => {
    const ws = startOfWeek(today)
    return Object.entries(stats.byDay).reduce((s, [d, n]) => (d >= ws && d <= today ? s + n : s), 0)
  }, [stats])

  const save = async (): Promise<void> => {
    const t = text.trim()
    if (!t) return
    setSaving(true)
    try {
      if (type === 'auto') {
        const o = await invoke<{ type: RecordType; title: string; tags: string[]; content: string; date: string; mood?: number }>('life:organize', t)
        const r = await invoke<LifeRecord>('life:record-save', { ...o, mood: mood ?? o.mood }, 'quick')
        toast(`已整理为「${RECORD_TYPES.find((x) => x.id === r.type)?.label} · ${r.title}」`)
      } else {
        const first = t.split('\n')[0]
        await invoke('life:record-save', { type, title: first.length > 30 ? first.slice(0, 30) + '…' : first, content: t, mood, date: today }, 'quick')
        toast('已记录')
      }
      setText('')
      setMood(undefined)
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setSaving(false)
    }
  }

  const chatWith = async (agentId: string, prompt: string): Promise<void> => {
    const c = await invoke<{ id: string }>('life:conv-create', agentId)
    await invoke('life:chat-send', c.id, prompt)
    go('chat', c.id)
  }

  const d = new Date()
  const days = streak(stats.byDay)

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="drag h-[38px]" />
      <div className="mx-auto max-w-[860px] px-8 pb-10">
        {/* 标题 */}
        <div className="anim-fade">
          <div className="text-[13px] font-medium text-fg-3">
            {greeting()} · {weekdayLabel(today)}
          </div>
          <div className="mt-0.5 text-[28px] font-semibold tracking-[-0.025em] text-fg">
            {d.getMonth() + 1}月{d.getDate()}日
          </div>
        </div>

        {/* 快速记录 */}
        <div className="mt-5 rounded-[14px] bg-card p-1 hairline shadow-[0_2px_10px_rgba(0,0,0,.04)] transition-shadow focus-within:shadow-[0_0_0_3px_var(--accent-soft),inset_0_0_0_1px_var(--accent)] dark:bg-white/[.04]">
          <textarea
            ref={taRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.metaKey) {
                e.preventDefault()
                void save()
              }
            }}
            rows={3}
            placeholder="记点什么…  今天做了什么、学到了什么、有什么想法？"
            className="block w-full resize-none bg-transparent px-4 pb-1 pt-3 text-[14px] leading-[1.7] text-fg outline-none placeholder:text-fg-4"
          />
          <div className="flex flex-wrap items-center gap-1 px-2.5 pb-2">
            {aiOk && (
              <button
                onClick={() => setType('auto')}
                className={cn('flex h-7 items-center gap-1 rounded-[7px] px-2 text-[12px] font-medium transition-colors', type === 'auto' ? 'bg-accent-soft text-accent' : 'text-fg-3 hover:bg-hover')}
              >
                <Wand2 size={13} /> AI 自动整理
              </button>
            )}
            {RECORD_TYPES.map((t) => (
              <button
                key={t.id}
                onClick={() => setType(t.id)}
                className={cn('flex h-7 items-center gap-1 rounded-[7px] px-2 text-[12px] font-medium transition-colors', type === t.id ? '' : 'text-fg-3 hover:bg-hover')}
                style={type === t.id ? { color: t.color, background: `color-mix(in srgb, ${t.color} 14%, transparent)` } : undefined}
              >
                <Icon spec={t.icon} size={12.5} strokeWidth={2.2} />
                {t.label}
              </button>
            ))}
            <div className="mx-1 h-4 w-px bg-line-2" />
            {MOODS.map((m, i) => (
              <button
                key={m}
                onClick={() => setMood(mood === i + 1 ? undefined : i + 1)}
                className={cn('flex h-7 w-7 items-center justify-center rounded-[7px] text-[14px] transition-all', mood === i + 1 ? 'scale-110 bg-accent-soft' : 'opacity-40 grayscale hover:opacity-100 hover:grayscale-0')}
              >
                {m}
              </button>
            ))}
            <div className="flex-1" />
            <span className="mr-1 hidden items-center gap-1 text-[11.5px] text-fg-4 sm:flex">
              <Kbd keys={['⌘', '↵']} />
            </span>
            <Button variant="primary" size="sm" loading={saving} disabled={!text.trim()} onClick={save}>
              {type === 'auto' ? '整理并保存' : '保存'}
            </Button>
          </div>
        </div>

        {/* 统计 */}
        <div className="mt-5 grid grid-cols-4 gap-3">
          {[
            { icon: NotebookPen, label: '本周记录', value: weekCount, unit: '条' },
            { icon: Flame, label: '连续记录', value: days, unit: '天' },
            { icon: CalendarCheck, label: '全部记录', value: stats.total, unit: '条' },
            { icon: Sprout, label: '技能点', value: skillCount, unit: '项' }
          ].map((s) => (
            <div key={s.label} className="rounded-[12px] bg-card px-4 py-3 hairline dark:bg-white/[.04]">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-fg-3">
                <s.icon size={13} /> {s.label}
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="text-[24px] font-semibold tracking-[-0.02em] text-fg">{s.value}</span>
                <span className="text-[12px] text-fg-3">{s.unit}</span>
              </div>
            </div>
          ))}
        </div>

        {/* 热力图 + 快捷动作 */}
        <div className="mt-3 grid grid-cols-[1fr_260px] gap-3">
          <div className="rounded-[12px] bg-card px-4 py-3.5 hairline dark:bg-white/[.04]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-semibold text-fg-2">记录热力图</span>
              <span className="text-[11px] text-fg-4">近半年</span>
            </div>
            <Heatmap byDay={stats.byDay} />
          </div>
          <div className="flex flex-col gap-2">
            {[
              { icon: Sparkles, label: '生成今日日报', desc: '基于今天的记录', onClick: () => go('reviews', 'daily') },
              {
                icon: MessageCircleHeart,
                label: '和日记伙伴聊聊今天',
                desc: '聊完帮你写成日记',
                onClick: () => (aiOk ? void chatWith('agent-diary', '我想聊聊今天。') : void invoke('app:open-settings', 'ai'))
              },
              { icon: Sprout, label: '提炼本周技能', desc: '从工作/学习记录中沉淀', onClick: () => go('skills') }
            ].map((a) => (
              <button
                key={a.label}
                onClick={a.onClick}
                className="group flex flex-1 items-center gap-3 rounded-[12px] bg-card px-3.5 text-left hairline transition-colors hover:bg-hover dark:bg-white/[.04]"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-accent-soft text-accent">
                  <a.icon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-fg">{a.label}</span>
                  <span className="block text-[11.5px] text-fg-3">{a.desc}</span>
                </span>
                <ArrowRight size={14} className="text-fg-4 transition-transform group-hover:translate-x-0.5" />
              </button>
            ))}
          </div>
        </div>

        {/* 今日记录 */}
        <div className="mb-3 mt-7 flex items-center justify-between">
          <div className="text-[14px] font-semibold text-fg">今天的记录 <span className="ml-1 text-[12px] font-normal text-fg-3">{records.length}</span></div>
          <Button variant="ghost" size="sm" onClick={() => go('records')}>
            全部记录 <ArrowRight size={13} />
          </Button>
        </div>
        {records.length ? (
          <div className="grid grid-cols-2 gap-3">
            {records.map((r) => (
              <RecordCard key={r.id} r={r} onClick={() => setDraft(r)} />
            ))}
          </div>
        ) : (
          <div className="rounded-[12px] border border-dashed border-line-2 py-9 text-center text-[12.5px] text-fg-3">
            今天还没有记录。在上面写一句，或者让 Agent 帮你整理。
          </div>
        )}
      </div>
      <RecordEditor draft={draft} onClose={() => setDraft(null)} aiOk={aiOk} />
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarRange, Copy, PencilLine, Plus, Sparkles, Square, Trash2 } from 'lucide-react'
import type { LifeRecord, Review, ReviewKind } from '@shared/types'
import { addDays, startOfMonth, startOfWeek, toDateStr, relativeTime } from '@shared/utils'
import { Button, Empty, Input, Segmented, Textarea, cn, toast } from '../../components/ui'
import { Markdown } from '../../components/Markdown'
import { errMsg, invoke, useIpc } from '../../lib/ipc'
import { PageHeader } from './common'

const KIND_LABEL: Record<ReviewKind, string> = { daily: '日报', weekly: '周报', monthly: '月报', custom: '自定义' }

function rangeFor(kind: ReviewKind): { from: string; to: string } {
  const t = toDateStr()
  if (kind === 'daily') return { from: t, to: t }
  if (kind === 'weekly') return { from: startOfWeek(t), to: t }
  if (kind === 'monthly') return { from: startOfMonth(t), to: t }
  return { from: addDays(t, -13), to: t }
}

function defaultTitle(kind: ReviewKind, from: string, to: string): string {
  if (kind === 'daily') return `${from} 日报`
  if (kind === 'weekly') return `${from} ~ ${to} 周报`
  if (kind === 'monthly') return `${from.slice(0, 7)} 月报`
  return `${from} ~ ${to} 回顾`
}

export default function Reviews({ preset, aiOk }: { preset?: string; aiOk: boolean }) {
  const [list, setList] = useState<Review[]>([])
  const [sel, setSel] = useState<string | 'new'>('new')
  const [kind, setKind] = useState<ReviewKind>((['daily', 'weekly', 'monthly', 'custom'].includes(preset ?? '') ? preset : 'weekly') as ReviewKind)
  const [range, setRange] = useState(rangeFor(kind))
  const [extra, setExtra] = useState('')
  const [count, setCount] = useState(0)
  const [gen, setGen] = useState<{ id: string; text: string; running: boolean; error?: string } | null>(null)
  const [title, setTitle] = useState('')
  const [editing, setEditing] = useState(false)
  const [editText, setEditText] = useState('')
  const autoStarted = useRef(false)

  const load = (): void => void invoke<Review[]>('life:reviews').then(setList)
  useEffect(load, [])
  useIpc('life:changed', (k: string) => k === 'reviews' && load())

  useEffect(() => {
    void invoke<LifeRecord[]>('life:records', { from: range.from, to: range.to }).then((r) => setCount(r.length))
    setTitle(defaultTitle(kind, range.from, range.to))
  }, [range, kind])

  useIpc(
    'life:gen-event',
    (e: { genId: string; type: string; content?: string; error?: string }) => {
      setGen((g) => {
        if (!g || g.id !== e.genId) return g
        if (e.type === 'delta') return { ...g, text: g.text + (e.content ?? '') }
        if (e.type === 'done') return { ...g, running: false }
        if (e.type === 'error') return { ...g, running: false, error: e.error }
        return g
      })
    },
    []
  )

  const generate = async (): Promise<void> => {
    if (!aiOk) {
      toast('请先配置 AI 模型', 'err')
      return
    }
    const id = Math.random().toString(36).slice(2)
    setGen({ id, text: '', running: true })
    try {
      await invoke('life:review-generate', id, { kind, from: range.from, to: range.to, instructions: extra || undefined })
    } catch (e) {
      setGen((g) => (g && g.id === id ? { ...g, running: false, error: errMsg(e) } : g))
    }
  }

  useEffect(() => {
    if (preset && !autoStarted.current && aiOk) {
      autoStarted.current = true
      void generate()
    }
  }, [aiOk])

  const save = async (): Promise<void> => {
    if (!gen?.text) return
    const r = await invoke<Review>('life:review-save', { kind, title, from: range.from, to: range.to, content: gen.text })
    toast('已保存回顾')
    setGen(null)
    setSel(r.id)
  }

  const current = list.find((r) => r.id === sel)
  const grouped = useMemo(() => {
    const m = new Map<ReviewKind, Review[]>()
    for (const r of list) m.set(r.kind, [...(m.get(r.kind) ?? []), r])
    return [...m.entries()]
  }, [list])

  return (
    <div className="flex min-h-0 flex-1">
      {/* 列表 */}
      <div className="flex w-[248px] shrink-0 flex-col border-r border-line">
        <div className="drag flex h-[60px] shrink-0 items-center justify-between px-4">
          <span className="text-[15px] font-semibold tracking-[-0.01em]">回顾</span>
          <Button className="no-drag" size="sm" icon={<Plus size={13} />} onClick={() => (setSel('new'), setEditing(false))}>
            生成
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {grouped.map(([k, items]) => (
            <div key={k} className="mb-2">
              <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold text-fg-3">{KIND_LABEL[k]}</div>
              {items.map((r) => (
                <button
                  key={r.id}
                  onClick={() => (setSel(r.id), setEditing(false))}
                  className={cn('mb-0.5 w-full rounded-[9px] px-2.5 py-2 text-left', sel === r.id ? 'bg-sel' : 'hover:bg-hover')}
                >
                  <div className="truncate text-[12.5px] font-medium text-fg">{r.title}</div>
                  <div className="text-[11px] text-fg-3">
                    {r.from === r.to ? r.from : `${r.from.slice(5)} ~ ${r.to.slice(5)}`} · {relativeTime(r.updatedAt)}
                  </div>
                </button>
              ))}
            </div>
          ))}
          {!list.length && <div className="px-3 py-8 text-center text-[12px] text-fg-4">生成的回顾会保存在这里</div>}
        </div>
      </div>

      {/* 主区 */}
      <div className="flex min-w-0 flex-1 flex-col">
        {sel === 'new' || !current ? (
          <>
            <PageHeader title="生成回顾" sub="基于所选时间段内的记录，由 AI 归纳成果、问题与下一步" />
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto max-w-[760px] px-8 py-6">
                <div className="rounded-[14px] bg-card p-4 hairline dark:bg-white/[.04]">
                  <div className="flex flex-wrap items-center gap-3">
                    <Segmented
                      value={kind}
                      onChange={(k) => {
                        setKind(k)
                        setRange(rangeFor(k))
                      }}
                      options={(Object.keys(KIND_LABEL) as ReviewKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
                    />
                    <div className="flex items-center gap-1.5 text-[12.5px] text-fg-3">
                      <input
                        type="date"
                        value={range.from}
                        onChange={(e) => (setKind('custom'), setRange((r) => ({ ...r, from: e.target.value })))}
                        className="h-8 rounded-[8px] bg-field px-2 text-[12.5px] text-fg outline-none hairline"
                      />
                      至
                      <input
                        type="date"
                        value={range.to}
                        onChange={(e) => (setKind('custom'), setRange((r) => ({ ...r, to: e.target.value })))}
                        className="h-8 rounded-[8px] bg-field px-2 text-[12.5px] text-fg outline-none hairline"
                      />
                    </div>
                    <span className="text-[12px] text-fg-3">
                      范围内 <b className="font-semibold text-fg">{count}</b> 条记录
                    </span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Input className="flex-1" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="额外要求（可选），如：突出项目进展、语气正式、控制在 300 字内" />
                    {gen?.running ? (
                      <Button icon={<Square size={11} fill="currentColor" />} onClick={() => void invoke('life:gen-stop', gen.id)}>
                        停止
                      </Button>
                    ) : (
                      <Button variant="primary" icon={<Sparkles size={14} />} onClick={generate} disabled={!aiOk}>
                        {gen ? '重新生成' : '生成'}
                      </Button>
                    )}
                  </div>
                  {!aiOk && (
                    <button className="mt-2 text-[12px] text-accent hover:underline" onClick={() => void invoke('app:open-settings', 'ai')}>
                      需要先配置 AI 模型 →
                    </button>
                  )}
                </div>

                {gen && (
                  <div className="mt-5 anim-fade">
                    <div className="mb-3 flex items-center gap-2">
                      <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="min-w-0 flex-1 bg-transparent text-[20px] font-semibold tracking-[-0.015em] text-fg outline-none"
                      />
                      {!gen.running && gen.text && (
                        <>
                          <Button size="sm" variant="ghost" icon={<Copy size={13} />} onClick={() => (void invoke('app:copy', gen.text), toast('已复制'))}>
                            复制
                          </Button>
                          <Button size="sm" variant="primary" onClick={save}>
                            保存
                          </Button>
                        </>
                      )}
                    </div>
                    <div className="rounded-[14px] bg-card px-6 py-5 hairline dark:bg-white/[.03]">
                      {gen.text ? <Markdown text={gen.text} /> : gen.running ? <div className="text-[12.5px] text-fg-3">正在阅读 {count} 条记录并撰写…</div> : null}
                      {gen.error && <div className="mt-2 text-[12.5px] text-danger">{gen.error}</div>}
                    </div>
                  </div>
                )}
                {!gen && (
                  <Empty
                    icon={<CalendarRange size={30} strokeWidth={1.5} />}
                    title="选择时间范围后点击「生成」"
                    desc="日报适合每天收尾；周报会对比本周目标与进展；月报会总结阶段成果与成长。生成后可编辑再保存。"
                  />
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <PageHeader title={current.title} sub={`${KIND_LABEL[current.kind]} · ${current.from === current.to ? current.from : `${current.from} ~ ${current.to}`}`}>
              <Button size="sm" variant="ghost" icon={<Copy size={13} />} onClick={() => (void invoke('app:copy', current.content), toast('已复制 Markdown'))}>
                复制
              </Button>
              {editing ? (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={async () => {
                    await invoke('life:review-save', { ...current, content: editText })
                    setEditing(false)
                    toast('已保存')
                  }}
                >
                  保存
                </Button>
              ) : (
                <Button size="sm" icon={<PencilLine size={13} />} onClick={() => (setEditText(current.content), setEditing(true))}>
                  编辑
                </Button>
              )}
              <Button
                size="sm"
                variant="danger"
                icon={<Trash2 size={13} />}
                onClick={async () => {
                  if (!window.confirm('删除这份回顾？')) return
                  await invoke('life:review-delete', current.id)
                  setSel('new')
                }}
              />
            </PageHeader>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto max-w-[760px] px-8 py-6">
                {editing ? (
                  <Textarea value={editText} onChange={(e) => setEditText(e.target.value)} className="min-h-[520px] font-mono text-[13px]" />
                ) : (
                  <Markdown text={current.content} />
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

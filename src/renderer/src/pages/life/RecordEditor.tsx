import { useEffect, useMemo, useRef, useState } from 'react'
import { History, Sparkles, Trash2, Eye, PencilLine, RotateCcw } from 'lucide-react'
import type { LifeRecord, RecordType } from '@shared/types'
import { toDateStr, relativeTime } from '@shared/utils'
import { Button, Modal, Tag, cn, toast, Segmented } from '../../components/ui'
import { Icon } from '../../components/Icon'
import { Markdown } from '../../components/Markdown'
import { errMsg, invoke } from '../../lib/ipc'
import { MOODS, RECORD_TYPES } from './common'

export type Draft = Partial<LifeRecord>

/** 逐行 LCS 对比：返回带增删标记的行 */
function diffLines(a: string, b: string): { t: 'same' | 'add' | 'del'; s: string }[] {
  const x = a.split('\n')
  const y = b.split('\n')
  if (x.length * y.length > 400000) return [...x.map((s) => ({ t: 'del' as const, s })), ...y.map((s) => ({ t: 'add' as const, s }))]
  const dp: number[][] = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0))
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: { t: 'same' | 'add' | 'del'; s: string }[] = []
  let i = 0
  let j = 0
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      out.push({ t: 'same', s: x[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ t: 'del', s: x[i++] })
    else out.push({ t: 'add', s: y[j++] })
  }
  while (i < x.length) out.push({ t: 'del', s: x[i++] })
  while (j < y.length) out.push({ t: 'add', s: y[j++] })
  return out
}

function DiffView({ from, to }: { from: string; to: string }) {
  const lines = diffLines(from, to)
  const changed = lines.filter((l) => l.t !== 'same').length
  return (
    <div className="selectable font-mono text-[12.5px] leading-[1.7]">
      {!changed && <div className="text-fg-3">与当前内容一致</div>}
      {lines.map((l, k) => (
        <div
          key={k}
          className={cn('whitespace-pre-wrap break-all rounded-[3px] px-2', l.t === 'add' && 'bg-[color-mix(in_srgb,var(--color-ok)_14%,transparent)]', l.t === 'del' && 'bg-[color-mix(in_srgb,var(--color-danger)_12%,transparent)] text-fg-3 line-through decoration-fg-4')}
        >
          <span className="mr-2 inline-block w-3 select-none text-fg-4">{l.t === 'add' ? '+' : l.t === 'del' ? '−' : ' '}</span>
          {l.s || ' '}
        </div>
      ))}
    </div>
  )
}

export function RecordEditor({ draft, onClose, aiOk = true }: { draft: Draft | null; onClose: () => void; aiOk?: boolean }) {
  const [r, setR] = useState<Draft>({})
  const [view, setView] = useState<'edit' | 'preview'>('edit')
  const [tagInput, setTagInput] = useState('')
  const [allTags, setAllTags] = useState<{ tag: string; count: number }[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [historyIdx, setHistoryIdx] = useState<number | null>(null)
  const [diffMode, setDiffMode] = useState(true)
  const [saving, setSaving] = useState(false)
  const [organizing, setOrganizing] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const dirty = useRef(false)

  useEffect(() => {
    if (!draft) return
    setR({ type: 'life', date: toDateStr(), tags: [], title: '', content: '', ...draft })
    setView(draft.id && draft.content ? 'preview' : 'edit')
    setShowHistory(false)
    setHistoryIdx(null)
    dirty.current = false
    void invoke('life:tags').then(setAllTags)
    if (!draft.id) setTimeout(() => titleRef.current?.focus(), 60)
  }, [draft])

  const set = (p: Draft): void => {
    dirty.current = true
    setR((x) => ({ ...x, ...p }))
  }

  const save = async (): Promise<void> => {
    if (!r.title?.trim() && !r.content?.trim()) {
      toast('写点内容再保存吧', 'err')
      return
    }
    setSaving(true)
    try {
      await invoke('life:record-save', { ...r, title: r.title?.trim(), snapshot: true })
      dirty.current = false
      toast('已保存')
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const close = (): void => {
    if (dirty.current && !window.confirm('有未保存的修改，确定放弃吗？')) return
    onClose()
  }

  useEffect(() => {
    if (!draft) return
    const f = (e: KeyboardEvent): void => {
      if (e.metaKey && e.key === 's') {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  })

  const organize = async (): Promise<void> => {
    const text = [r.title, r.content].filter(Boolean).join('\n')
    if (!text.trim()) return
    setOrganizing(true)
    try {
      const o = await invoke<{ type: RecordType; title: string; tags: string[]; content: string; date: string; mood?: number }>('life:organize', text)
      set({ type: o.type, title: o.title, tags: [...new Set([...(r.tags ?? []), ...o.tags])], content: o.content, mood: o.mood ?? r.mood })
      setView('preview')
      toast('AI 已整理，可继续修改后保存')
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setOrganizing(false)
    }
  }

  const addTag = (t: string): void => {
    const v = t.trim().replace(/^#/, '')
    if (!v) return
    if (!(r.tags ?? []).includes(v)) set({ tags: [...(r.tags ?? []), v] })
    setTagInput('')
  }

  const suggestions = useMemo(() => {
    const q = tagInput.trim().toLowerCase()
    return allTags.filter((t) => !(r.tags ?? []).includes(t.tag) && (!q || t.tag.toLowerCase().includes(q))).slice(0, 6)
  }, [allTags, tagInput, r.tags])

  const versions = (r.versions ?? []).map((v, i) => ({ ...v, i })).reverse()
  const viewing = historyIdx !== null ? r.versions?.[historyIdx] : null

  return (
    <Modal open={!!draft} onClose={close} width={780} bare>
      <div className="flex h-[min(680px,82vh)] flex-col">
        {/* 顶部：类型、日期、心情 */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-5 py-3">
          <div className="flex items-center gap-1">
            {RECORD_TYPES.map((t) => (
              <button
                key={t.id}
                onClick={() => set({ type: t.id })}
                className={cn('flex h-7 items-center gap-1 rounded-[7px] px-2 text-[12px] font-medium transition-colors', r.type === t.id ? '' : 'text-fg-3 hover:bg-hover')}
                style={r.type === t.id ? { color: t.color, background: `color-mix(in srgb, ${t.color} 14%, transparent)` } : undefined}
              >
                <Icon spec={t.icon} size={13} strokeWidth={2.2} />
                {t.label}
              </button>
            ))}
          </div>
          <div className="mx-1 h-4 w-px bg-line-2" />
          <input
            type="date"
            value={r.date ?? ''}
            onChange={(e) => set({ date: e.target.value })}
            className="h-7 rounded-[7px] bg-field px-2 text-[12px] text-fg outline-none hairline"
          />
          <div className="flex items-center gap-0.5">
            {MOODS.map((m, i) => (
              <button
                key={m}
                title={['很糟', '不太好', '一般', '不错', '很棒'][i]}
                onClick={() => set({ mood: r.mood === i + 1 ? undefined : i + 1 })}
                className={cn('flex h-7 w-7 items-center justify-center rounded-[7px] text-[15px] transition-all', r.mood === i + 1 ? 'scale-110 bg-accent-soft' : 'opacity-45 grayscale hover:opacity-100 hover:grayscale-0')}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <Segmented
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: 'edit', label: <><PencilLine size={12} />编辑</> },
              { value: 'preview', label: <><Eye size={12} />预览</> }
            ]}
          />
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col px-6 pt-4">
            <input
              ref={titleRef}
              value={r.title ?? ''}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="标题"
              className="w-full bg-transparent text-[22px] font-semibold tracking-[-0.015em] text-fg outline-none placeholder:text-fg-4"
            />
            {/* 标签 */}
            <div className="relative mt-2 flex flex-wrap items-center gap-1.5">
              {(r.tags ?? []).map((t) => (
                <Tag key={t} onRemove={() => set({ tags: (r.tags ?? []).filter((x) => x !== t) })}>
                  #{t}
                </Tag>
              ))}
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ',' || e.key === ' ') && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    addTag(tagInput)
                  } else if (e.key === 'Backspace' && !tagInput && r.tags?.length) set({ tags: r.tags.slice(0, -1) })
                }}
                placeholder="+ 标签"
                className="h-[22px] w-24 bg-transparent text-[12px] text-fg outline-none placeholder:text-fg-4"
              />
              {tagInput && suggestions.length > 0 && (
                <div className="absolute left-0 top-7 z-10 flex gap-1 rounded-[8px] bg-pop p-1 pop-shadow">
                  {suggestions.map((s) => (
                    <button key={s.tag} onMouseDown={(e) => (e.preventDefault(), addTag(s.tag))} className="rounded-[6px] px-2 py-0.5 text-[12px] text-fg-2 hover:bg-hover">
                      #{s.tag}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto pb-4">
              {viewing ? (
                <div className="rounded-[10px] bg-field p-4 hairline">
                  <div className="mb-2 flex items-center justify-between text-[12px] text-fg-3">
                    <span>历史版本 · {new Date(viewing.savedAt).toLocaleString('zh-CN')}</span>
                    <div className="ml-auto mr-2 flex rounded-[7px] bg-field p-0.5 text-[11.5px]">
                      {[
                        [false, '内容'],
                        [true, '与当前对比']
                      ].map(([v, l]) => (
                        <button
                          key={String(v)}
                          onClick={() => setDiffMode(v as boolean)}
                          className={cn('rounded-[5px] px-2 py-0.5', diffMode === v ? 'bg-pop text-fg shadow-sm' : 'text-fg-3')}
                        >
                          {l as string}
                        </button>
                      ))}
                    </div>
                    <Button
                      size="sm"
                      icon={<RotateCcw size={12} />}
                      onClick={async () => {
                        const nr = await invoke<LifeRecord>('life:record-restore', r.id, historyIdx)
                        setR(nr)
                        setHistoryIdx(null)
                        toast('已恢复到该版本')
                      }}
                    >
                      恢复此版本
                    </Button>
                  </div>
                  {diffMode ? (
                    <DiffView from={`# ${viewing.title}\n\n${viewing.content}`} to={`# ${r.title ?? ''}\n\n${r.content ?? ''}`} />
                  ) : (
                    <>
                      <div className="mb-2 text-[15px] font-semibold">{viewing.title}</div>
                      <Markdown text={viewing.content} />
                    </>
                  )}
                </div>
              ) : view === 'edit' ? (
                <textarea
                  value={r.content ?? ''}
                  onChange={(e) => set({ content: e.target.value })}
                  placeholder={'写下内容，支持 Markdown\n\n- [ ] 待办事项\n- **重点**'}
                  className="h-full min-h-[300px] w-full resize-none bg-transparent text-[14px] leading-[1.75] text-fg outline-none placeholder:text-fg-4"
                />
              ) : r.content ? (
                <div onDoubleClick={() => setView('edit')}>
                  <Markdown text={r.content} />
                </div>
              ) : (
                <div className="py-10 text-center text-[12.5px] text-fg-4">暂无内容，双击开始编辑</div>
              )}
            </div>
          </div>

          {showHistory && (
            <div className="w-[220px] shrink-0 overflow-y-auto border-l border-line px-2 py-3 anim-fade">
              <div className="px-2 pb-2 text-[11.5px] font-semibold text-fg-3">历史版本（{versions.length}）</div>
              <button
                onClick={() => setHistoryIdx(null)}
                className={cn('mb-0.5 w-full rounded-[8px] px-2.5 py-2 text-left text-[12px]', historyIdx === null ? 'bg-sel' : 'hover:bg-hover')}
              >
                <div className="font-medium text-fg">当前版本</div>
                <div className="text-fg-3">{r.updatedAt ? relativeTime(r.updatedAt) : '未保存'}</div>
              </button>
              {versions.map((v) => (
                <button
                  key={v.i}
                  onClick={() => setHistoryIdx(v.i)}
                  className={cn('mb-0.5 w-full rounded-[8px] px-2.5 py-2 text-left text-[12px]', historyIdx === v.i ? 'bg-sel' : 'hover:bg-hover')}
                >
                  <div className="truncate font-medium text-fg">{v.title || '（无标题）'}</div>
                  <div className="text-fg-3">{new Date(v.savedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
                </button>
              ))}
              {!versions.length && <div className="px-2.5 py-2 text-[12px] text-fg-4">每次保存修改都会自动生成历史版本</div>}
            </div>
          )}
        </div>

        {/* 底栏 */}
        <div className="flex shrink-0 items-center gap-2 border-t border-line px-5 py-3">
          {r.id && (
            <>
              <Button variant="ghost" size="sm" icon={<History size={13} />} onClick={() => setShowHistory((s) => !s)}>
                历史 {r.versions?.length ? `(${r.versions.length})` : ''}
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={<Trash2 size={13} />}
                onClick={async () => {
                  if (!window.confirm('确定删除这条记录吗？')) return
                  await invoke('life:record-delete', r.id)
                  toast('已删除')
                  onClose()
                }}
              >
                删除
              </Button>
            </>
          )}
          <div className="flex-1" />
          {aiOk && (
            <Button variant="ghost" size="sm" icon={<Sparkles size={13} />} loading={organizing} onClick={organize} title="让 AI 补全标题、分类、标签并整理排版">
              AI 整理
            </Button>
          )}
          <Button variant="secondary" onClick={close}>
            取消
          </Button>
          <Button variant="primary" loading={saving} onClick={save}>
            保存 <span className="font-mono text-[11px] opacity-70">⌘S</span>
          </Button>
        </div>
      </div>
    </Modal>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { Hash, NotebookPen, Plus, Search } from 'lucide-react'
import type { LifeRecord, RecordType } from '@shared/types'
import { Button, Empty, cn } from '../../components/ui'
import { Icon } from '../../components/Icon'
import { invoke, useDebounced, useIpc } from '../../lib/ipc'
import { PageHeader, RECORD_TYPES, RecordCard, fullDateLabel, groupByDate } from './common'
import { RecordEditor, type Draft } from './RecordEditor'

export default function Records({ initialId }: { initialId?: string }) {
  const [list, setList] = useState<LifeRecord[]>([])
  const [query, setQuery] = useState('')
  const [type, setType] = useState<RecordType | 'all'>('all')
  const [tag, setTag] = useState<string>('')
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [aiOk, setAiOk] = useState(false)
  const q = useDebounced(query, 150)

  const load = (): void => {
    void invoke<LifeRecord[]>('life:records', { query: q || undefined, type: type === 'all' ? undefined : type, tag: tag || undefined }).then(setList)
    void invoke('life:tags').then(setTags)
  }
  useEffect(load, [q, type, tag])
  useIpc('life:changed', (k: string) => k === 'records' && load(), [q, type, tag])
  useEffect(() => {
    void invoke<boolean>('ai:available').then(setAiOk)
    if (initialId) void invoke<LifeRecord>('life:record-get', initialId).then((r) => r && setDraft(r))
  }, [])

  const groups = useMemo(() => groupByDate(list), [list])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="记录" sub={`共 ${list.length} 条${tag ? ` · #${tag}` : ''}`}>
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-4" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索标题、内容、标签"
            className="h-8 w-[220px] rounded-[8px] bg-field pl-7 pr-2 text-[12.5px] text-fg outline-none hairline placeholder:text-fg-4 focus:shadow-[0_0_0_3px_var(--accent-soft)]"
          />
        </div>
        <Button variant="primary" size="md" icon={<Plus size={14} />} onClick={() => setDraft({})}>
          新建
        </Button>
      </PageHeader>
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-6 py-2">
        <button
          onClick={() => setType('all')}
          className={cn('h-7 rounded-[7px] px-2.5 text-[12px] font-medium', type === 'all' ? 'bg-sel text-fg' : 'text-fg-3 hover:bg-hover')}
        >
          全部
        </button>
        {RECORD_TYPES.map((t) => (
          <button
            key={t.id}
            onClick={() => setType(t.id)}
            className={cn('flex h-7 items-center gap-1 rounded-[7px] px-2.5 text-[12px] font-medium', type === t.id ? '' : 'text-fg-3 hover:bg-hover')}
            style={type === t.id ? { color: t.color, background: `color-mix(in srgb, ${t.color} 14%, transparent)` } : undefined}
          >
            <Icon spec={t.icon} size={12.5} strokeWidth={2.2} />
            {t.label}
          </button>
        ))}
        <div className="flex-1" />
        {tags.length > 0 && (
          <div className="flex items-center gap-1 overflow-hidden">
            <Hash size={12} className="text-fg-4" />
            {tags.slice(0, 8).map((t) => (
              <button
                key={t.tag}
                onClick={() => setTag(tag === t.tag ? '' : t.tag)}
                className={cn('h-6 rounded-[6px] px-1.5 text-[11.5px]', tag === t.tag ? 'bg-accent-soft font-medium text-accent' : 'text-fg-3 hover:bg-hover')}
              >
                {t.tag}
                <span className="ml-0.5 text-fg-4">{t.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!list.length ? (
          <Empty
            icon={<NotebookPen size={32} strokeWidth={1.5} />}
            title={q || type !== 'all' || tag ? '没有符合条件的记录' : '还没有任何记录'}
            desc="在「今天」页快速记一笔，或在 Search 中输入「记 内容」；也可以让 Agent 在对话中帮你整理。"
            action={
              <Button variant="primary" icon={<Plus size={14} />} onClick={() => setDraft({})}>
                写第一条
              </Button>
            }
          />
        ) : (
          <div className="mx-auto max-w-[860px] px-6 pb-10">
            {groups.map((g) => (
              <div key={g.date}>
                <div className="sticky top-0 z-[1] -mx-2 bg-content/90 px-2 pb-2 pt-5 text-[12px] font-semibold text-fg-2 backdrop-blur-md">
                  {fullDateLabel(g.date)}
                  <span className="ml-2 font-normal text-fg-4">{g.items.length} 条</span>
                </div>
                <div className="flex flex-col gap-2">
                  {g.items.map((r) => (
                    <RecordCard key={r.id} r={r} onClick={() => setDraft(r)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <RecordEditor draft={draft} onClose={() => setDraft(null)} aiOk={aiOk} />
    </div>
  )
}

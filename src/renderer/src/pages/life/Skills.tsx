import { useEffect, useMemo, useState } from 'react'
import { Plus, Sparkles, Sprout, Trash2 } from 'lucide-react'
import type { LifeRecord, Skill } from '@shared/types'
import { addDays, toDateStr } from '@shared/utils'
import { Button, Empty, Input, Modal, Select, Textarea, cn, toast } from '../../components/ui'
import { errMsg, invoke, useIpc } from '../../lib/ipc'
import { PageHeader, RecordCard } from './common'
import { RecordEditor, type Draft } from './RecordEditor'

const LEVELS = ['入门', '熟悉', '熟练', '精通', '专家']

function LevelBar({ level, onChange }: { level: number; onChange?: (n: number) => void }) {
  return (
    <div className="flex items-center gap-[3px]">
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          onClick={onChange ? () => onChange(i) : undefined}
          className={cn('h-[6px] rounded-full transition-colors', onChange ? 'w-7 cursor-pointer' : 'w-5')}
          style={{ background: i <= level ? `color-mix(in srgb, var(--accent) ${45 + i * 11}%, transparent)` : 'var(--field)', boxShadow: i > level ? 'inset 0 0 0 0.5px var(--line-2)' : undefined }}
        />
      ))}
    </div>
  )
}

export default function Skills({ aiOk }: { aiOk: boolean }) {
  const [skills, setSkills] = useState<Skill[]>([])
  const [edit, setEdit] = useState<Partial<Skill> | null>(null)
  const [evidence, setEvidence] = useState<{ skill: Skill; records: LifeRecord[] } | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [range, setRange] = useState('30')
  const [extracting, setExtracting] = useState(false)
  const [highlight, setHighlight] = useState<Set<string>>(new Set())

  const load = (): void => void invoke<Skill[]>('life:skills').then(setSkills)
  useEffect(load, [])
  useIpc('life:changed', (k: string) => k === 'skills' && load())

  const groups = useMemo(() => {
    const m = new Map<string, Skill[]>()
    for (const s of skills) m.set(s.category || '通用', [...(m.get(s.category || '通用') ?? []), s])
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length)
  }, [skills])
  const categories = groups.map((g) => g[0])
  const avg = skills.length ? skills.reduce((s, x) => s + x.level, 0) / skills.length : 0

  const extract = async (): Promise<void> => {
    setExtracting(true)
    try {
      const from = range === 'all' ? undefined : addDays(toDateStr(), -Number(range))
      const r = await invoke<{ name: string; level: number; isNew: boolean }[]>('life:extract-skills', { from, to: toDateStr() })
      const nNew = r.filter((x) => x.isNew).length
      toast(r.length ? `新增 ${nNew} 项，更新 ${r.length - nNew} 项技能` : '没有发现新的技能点')
      setHighlight(new Set(r.map((x) => x.name.toLowerCase())))
      setTimeout(() => setHighlight(new Set()), 6000)
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setExtracting(false)
    }
  }

  const openEvidence = async (s: Skill): Promise<void> => {
    const recs = (await Promise.all(s.evidence.map((id) => invoke<LifeRecord | undefined>('life:record-get', id)))).filter(Boolean) as LifeRecord[]
    setEvidence({ skill: s, records: recs })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="技能树" sub="从工作与学习记录中持续沉淀的能力画像">
        <Select
          value={range}
          onChange={setRange}
          options={[
            { value: '7', label: '近 7 天' },
            { value: '30', label: '近 30 天' },
            { value: '90', label: '近 90 天' },
            { value: 'all', label: '全部记录' }
          ]}
        />
        <Button icon={<Sparkles size={14} />} loading={extracting} disabled={!aiOk} onClick={extract} title={aiOk ? '' : '需要先配置 AI 模型'}>
          AI 提炼
        </Button>
        <Button variant="primary" icon={<Plus size={14} />} onClick={() => setEdit({ level: 1, category: categories[0] ?? '通用' })}>
          添加
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!skills.length ? (
          <Empty
            icon={<Sprout size={32} strokeWidth={1.5} />}
            title="技能树还是空的"
            desc="写下工作/学习记录后，点击「AI 提炼」自动识别技能并评估等级；也可以和工作助理聊天时让它帮你更新。"
            action={
              aiOk ? (
                <Button variant="primary" icon={<Sparkles size={14} />} loading={extracting} onClick={extract}>
                  从记录中提炼
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="mx-auto max-w-[920px] px-6 pb-10 pt-5">
            <div className="mb-5 grid grid-cols-3 gap-3">
              {[
                ['技能总数', skills.length, '项'],
                ['领域', groups.length, '个'],
                ['平均等级', avg.toFixed(1), '/ 5']
              ].map(([l, v, u]) => (
                <div key={l as string} className="rounded-[12px] bg-card px-4 py-3 hairline dark:bg-white/[.04]">
                  <div className="text-[11.5px] font-medium text-fg-3">{l}</div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="text-[22px] font-semibold tracking-[-0.02em]">{v}</span>
                    <span className="text-[12px] text-fg-3">{u}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="columns-2 gap-3">
              {groups.map(([cat, items]) => {
                const a = items.reduce((t, x) => t + x.level, 0) / items.length
                return (
                  <div key={cat} className="mb-3 break-inside-avoid rounded-[14px] bg-card hairline dark:bg-white/[.04]">
                    <div className="flex items-center gap-2 px-4 pb-1.5 pt-3.5">
                      <span className="text-[13px] font-semibold text-fg">{cat}</span>
                      <span className="rounded-full bg-field px-1.5 text-[10.5px] font-medium text-fg-3">{items.length}</span>
                      <span className="ml-auto text-[11px] text-fg-4">平均 {a.toFixed(1)}</span>
                    </div>
                    <div className="px-1.5 pb-1.5">
                      {[...items]
                        .sort((x, y) => y.level - x.level)
                        .map((s) => (
                          <div
                            key={s.id}
                            onClick={() => setEdit(s)}
                            className={cn(
                              'group cursor-default rounded-[10px] px-2.5 py-2 transition-colors hover:bg-hover',
                              highlight.has(s.name.toLowerCase()) && 'bg-accent-soft'
                            )}
                          >
                            <div className="flex items-center gap-3">
                              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">{s.name}</span>
                              <LevelBar level={s.level} />
                              <span className="w-7 shrink-0 text-right text-[11px] font-medium text-accent">{LEVELS[s.level - 1]}</span>
                            </div>
                            {(s.note || s.evidence.length > 0) && (
                              <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-fg-3">
                                {s.note && <span className="min-w-0 flex-1 truncate">{s.note}</span>}
                                {s.evidence.length > 0 && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      void openEvidence(s)
                                    }}
                                    className="ml-auto shrink-0 hover:text-accent"
                                  >
                                    依据 {s.evidence.length} 条 →
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* 编辑技能 */}
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? '编辑技能' : '添加技能'}
        width={460}
        footer={
          <>
            {edit?.id && (
              <Button
                variant="danger"
                icon={<Trash2 size={13} />}
                className="mr-auto"
                onClick={async () => {
                  await invoke('life:skill-delete', edit.id)
                  setEdit(null)
                }}
              >
                删除
              </Button>
            )}
            <Button onClick={() => setEdit(null)}>取消</Button>
            <Button
              variant="primary"
              disabled={!edit?.name?.trim()}
              onClick={async () => {
                await invoke('life:skill-save', edit)
                setEdit(null)
                toast('已保存')
              }}
            >
              保存
            </Button>
          </>
        }
      >
        {edit && (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-fg-2">
              名称
              <Input autoFocus value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="如：React、需求分析、英语口语" />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-fg-2">
              分类
              <Input value={edit.category ?? ''} onChange={(e) => setEdit({ ...edit, category: e.target.value })} list="skill-cats" placeholder="如：前端、沟通、语言" />
              <datalist id="skill-cats">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
            <div className="flex flex-col gap-1.5 text-[12px] font-medium text-fg-2">
              等级 · <span className="text-accent">{LEVELS[(edit.level ?? 1) - 1]}</span>
              <LevelBar level={edit.level ?? 1} onChange={(n) => setEdit({ ...edit, level: n })} />
            </div>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-fg-2">
              说明
              <Textarea rows={3} value={edit.note ?? ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} placeholder="掌握程度、代表性成果、待提升点…" />
            </label>
          </div>
        )}
      </Modal>

      {/* 证据 */}
      <Modal open={!!evidence} onClose={() => setEvidence(null)} title={evidence ? `「${evidence.skill.name}」的依据` : ''} width={560}>
        <div className="flex flex-col gap-2">
          {evidence?.records.map((r) => (
            <RecordCard key={r.id} r={r} onClick={() => (setEvidence(null), setDraft(r))} />
          ))}
          {evidence && !evidence.records.length && <div className="py-6 text-center text-[12.5px] text-fg-3">相关记录已被删除</div>}
        </div>
      </Modal>
      <RecordEditor draft={draft} onClose={() => setDraft(null)} aiOk={aiOk} />
    </div>
  )
}

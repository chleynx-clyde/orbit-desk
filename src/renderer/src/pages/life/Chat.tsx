import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp, Brain, Check, ChevronDown, Copy, FileText, Paperclip, PencilLine, Pin, Plus, RefreshCw, Search, Square, Trash2, Wrench, X, CircleAlert
} from 'lucide-react'
import type { Agent, ChatAttachment, ChatMessage, ChatStreamEvent, Conversation, ToolCallInfo } from '@shared/types'
import { relativeTime } from '@shared/utils'
import { Button, Dots, IconButton, cn, toast } from '../../components/ui'
import { Markdown } from '../../components/Markdown'
import { errMsg, invoke, orbit, useIpc, useSettings } from '../../lib/ipc'

const TOOL_LABEL: Record<string, string> = {
  search_records: '检索记录',
  get_record: '读取记录',
  create_record: '新建记录',
  update_record: '更新记录',
  list_skills: '查看技能树',
  upsert_skill: '更新技能',
  save_review: '保存回顾'
}

const SUGGESTIONS: Record<string, string[]> = {
  'agent-work': ['帮我把今天的工作整理成日报', '我今天做了：修复登录 bug、评审了两个 PR、和产品对齐了需求', '回顾一下我这周的工作重点', '最近我在哪些技能上有进步？'],
  'agent-diary': ['我想聊聊今天', '今天有点累，但也挺有收获的', '帮我回顾一下这周的心情变化', '把我们刚才聊的写成今天的日记'],
  'agent-doc': ['总结这份文档的要点', '提取文档里的待办事项', '把这段内容改写得更正式', '翻译成英文并保持格式']
}

function toolSummary(t: ToolCallInfo): string {
  try {
    const a = JSON.parse(t.arguments || '{}')
    return a.title || a.name || a.query || a.id || ''
  } catch {
    return ''
  }
}

function ToolChip({ t }: { t: ToolCallInfo }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="my-1">
      <button
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-[8px] bg-field px-2.5 text-[12px] text-fg-2 hairline hover:bg-sel"
      >
        {t.status === 'running' ? <Dots /> : t.status === 'error' ? <CircleAlert size={13} className="text-danger" /> : <Check size={13} className="text-ok" />}
        <Wrench size={12} className="text-fg-3" />
        <span className="font-medium">{TOOL_LABEL[t.name] ?? t.name}</span>
        {toolSummary(t) && <span className="truncate text-fg-3">· {toolSummary(t)}</span>}
        <ChevronDown size={12} className={cn('text-fg-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <pre className="selectable mt-1.5 max-h-56 overflow-auto rounded-[8px] bg-field p-2.5 font-mono text-[11px] leading-relaxed text-fg-2 hairline">
          {`参数 ${t.arguments}\n\n结果 ${t.result ?? '…'}`}
        </pre>
      )}
    </div>
  )
}

function MessageView({
  m,
  agent,
  running,
  isLast,
  onEdit,
  onRegenerate,
  onDelete
}: {
  m: ChatMessage
  agent?: Agent
  running: boolean
  isLast: boolean
  onEdit: (content: string, regen: boolean) => void
  onRegenerate: () => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState(m.content)
  const [showReason, setShowReason] = useState(false)
  const isUser = m.role === 'user'
  const streaming = running && isLast && !isUser

  if (editing) {
    return (
      <div className={cn('flex', isUser ? 'justify-end' : 'justify-start pl-10')}>
        <div className="w-full max-w-[640px] rounded-[12px] bg-card p-2 hairline shadow-[0_2px_10px_rgba(0,0,0,.05)] dark:bg-white/[.05]">
          <textarea
            autoFocus
            value={val}
            onChange={(e) => setVal(e.target.value)}
            rows={Math.min(14, Math.max(3, val.split('\n').length + 1))}
            className="w-full resize-none bg-transparent px-2 py-1.5 text-[13.5px] leading-relaxed text-fg outline-none"
          />
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => (setEditing(false), setVal(m.content))}>
              取消
            </Button>
            <Button size="sm" variant={isUser ? 'secondary' : 'primary'} onClick={() => (onEdit(val, false), setEditing(false))}>
              仅保存
            </Button>
            {isUser && (
              <Button size="sm" variant="primary" onClick={() => (onEdit(val, true), setEditing(false))}>
                保存并重新生成
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const actions = (
    <div className={cn('mt-1 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100', isUser && 'justify-end')}>
      <IconButton size={24} title="复制" onClick={() => (orbit.invoke('app:copy', m.content), toast('已复制'))}>
        <Copy size={13} />
      </IconButton>
      {!running && (
        <IconButton size={24} title="编辑" onClick={() => (setVal(m.content), setEditing(true))}>
          <PencilLine size={13} />
        </IconButton>
      )}
      {!isUser && !running && (
        <IconButton size={24} title="重新生成" onClick={onRegenerate}>
          <RefreshCw size={13} />
        </IconButton>
      )}
      {!running && (
        <IconButton size={24} title="删除" onClick={onDelete}>
          <Trash2 size={13} />
        </IconButton>
      )}
      {m.editedAt && <span className="px-1 text-[11px] text-fg-4">已编辑</span>}
    </div>
  )

  if (isUser) {
    return (
      <div className="group flex flex-col items-end anim-fade">
        {m.attachments?.length ? (
          <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
            {m.attachments.map((a) => (
              <span key={a.name} className="inline-flex h-7 items-center gap-1.5 rounded-[8px] bg-field px-2.5 text-[12px] text-fg-2 hairline">
                <FileText size={13} className="text-accent" />
                {a.name}
                <span className="text-fg-4">{(a.chars / 1000).toFixed(1)}k 字</span>
              </span>
            ))}
          </div>
        ) : null}
        <div className="selectable max-w-[78%] whitespace-pre-wrap break-words rounded-[16px] rounded-br-[5px] bg-accent-soft px-3.5 py-2 text-[13.5px] leading-relaxed text-fg">
          {m.content}
        </div>
        {actions}
      </div>
    )
  }

  return (
    <div className="group flex gap-3 anim-fade">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-field text-[15px] hairline">{agent?.avatar ?? '🤖'}</div>
      <div className="min-w-0 flex-1 pt-0.5">
        {m.reasoning && (
          <div className="mb-1.5">
            <button onClick={() => setShowReason((s) => !s)} className="inline-flex items-center gap-1 text-[12px] text-fg-3 hover:text-fg">
              <Brain size={13} /> {streaming && !m.content ? '思考中…' : '思考过程'}
              <ChevronDown size={12} className={cn('transition-transform', showReason && 'rotate-180')} />
            </button>
            {showReason && <div className="selectable mt-1 whitespace-pre-wrap border-l-2 border-line-2 pl-3 text-[12.5px] leading-relaxed text-fg-3">{m.reasoning}</div>}
          </div>
        )}
        {m.toolCalls?.map((t) => <ToolChip key={t.id} t={t} />)}
        {m.content ? <Markdown text={m.content} /> : streaming && !m.toolCalls?.some((t) => t.status === 'running') ? <div className="py-1.5"><Dots /></div> : null}
        {m.error && (
          <div className="mt-2 flex items-start gap-2 rounded-[9px] bg-danger/10 px-3 py-2 text-[12.5px] text-danger">
            <CircleAlert size={14} className="mt-0.5 shrink-0" />
            <span className="selectable break-all">{m.error}</span>
          </div>
        )}
        {!streaming && actions}
      </div>
    </div>
  )
}

export default function Chat({ initialId, aiOk }: { initialId?: string; aiOk: boolean }) {
  const [settings] = useSettings()
  const agents = settings?.ai.agents ?? []
  const [convs, setConvs] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<string | undefined>(initialId)
  const [conv, setConv] = useState<Conversation | null>(null)
  const [running, setRunning] = useState(false)
  const [filter, setFilter] = useState('')
  const [input, setInput] = useState('')
  const [atts, setAtts] = useState<ChatAttachment[]>([])
  const [attLoading, setAttLoading] = useState(false)
  const [newMenu, setNewMenu] = useState(false)
  const [dropping, setDropping] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const stick = useRef(true)

  const loadConvs = useCallback(() => void invoke<Conversation[]>('life:convs').then(setConvs), [])
  const loadConv = useCallback(async (id?: string) => {
    if (!id) return setConv(null)
    const c = await invoke<Conversation | undefined>('life:conv-get', id)
    setConv(c ?? null)
    setRunning(await invoke<boolean>('life:chat-running', id))
  }, [])

  useEffect(loadConvs, [])
  useEffect(() => {
    void loadConv(activeId)
    stick.current = true
  }, [activeId])

  useIpc('life:changed', (kind: string) => {
    if (kind === 'chats') loadConvs()
  })

  useIpc(
    'life:chat-event',
    (e: ChatStreamEvent & { type: string }) => {
      if (e.conversationId !== activeId) return
      if (e.type === 'start') {
        setRunning(true)
        void loadConv(activeId)
        return
      }
      if (e.type === 'done') {
        setRunning(false)
        void loadConv(activeId)
        return
      }
      setConv((c) => {
        if (!c) return c
        const messages = c.messages.map((m) => {
          if (m.id !== e.messageId) return m
          if (e.type === 'delta') return { ...m, content: m.content + (e.content ?? '') }
          if (e.type === 'reasoning') return { ...m, reasoning: (m.reasoning ?? '') + (e.content ?? '') }
          if ((e.type === 'tool-start' || e.type === 'tool-end') && e.tool) {
            const list = [...(m.toolCalls ?? [])]
            const i = list.findIndex((t) => t.id === e.tool!.id)
            if (i >= 0) list[i] = e.tool
            else list.push(e.tool)
            return { ...m, toolCalls: list }
          }
          if (e.type === 'error') return { ...m, error: e.error }
          return m
        })
        return { ...c, messages }
      })
    },
    [activeId]
  )

  // 自动滚动到底部（用户上滑时暂停）
  useEffect(() => {
    const el = scrollRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [conv])

  const agent = agents.find((a) => a.id === conv?.agentId)

  const create = async (agentId: string, prompt?: string): Promise<void> => {
    setNewMenu(false)
    const c = await invoke<Conversation>('life:conv-create', agentId)
    loadConvs()
    setActiveId(c.id)
    if (prompt) {
      await invoke('life:chat-send', c.id, prompt)
    }
    setTimeout(() => taRef.current?.focus(), 50)
  }

  const send = async (): Promise<void> => {
    const t = input.trim()
    if ((!t && !atts.length) || !conv || running) return
    if (!aiOk) {
      toast('请先在设置中配置 AI 模型', 'err')
      return
    }
    setInput('')
    const a = atts
    setAtts([])
    stick.current = true
    await invoke('life:chat-send', conv.id, t || '请处理这些文档', a.length ? a : undefined)
  }

  const addFiles = async (files: string[]): Promise<void> => {
    if (!files.length) return
    setAttLoading(true)
    try {
      const r = await invoke<(ChatAttachment | { name: string; error: string })[]>('life:read-files', files)
      const ok = r.filter((x): x is ChatAttachment => !('error' in x))
      r.filter((x) => 'error' in x).forEach((x: any) => toast(`${x.name}：${x.error}`, 'err'))
      setAtts((s) => [...s, ...ok])
    } finally {
      setAttLoading(false)
    }
  }

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const list = q ? convs.filter((c) => c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q))) : convs
    return [...list].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt)
  }, [convs, filter])

  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(200, ta.scrollHeight) + 'px'
  }, [input])

  return (
    <div className="flex min-h-0 flex-1">
      {/* 会话列表 */}
      <div className="flex w-[256px] shrink-0 flex-col border-r border-line">
        <div className="drag flex h-[60px] shrink-0 items-center justify-between px-4">
          <span className="text-[15px] font-semibold tracking-[-0.01em]">对话</span>
          <div className="no-drag relative">
            <Button size="sm" variant="secondary" icon={<Plus size={13} />} onClick={() => setNewMenu((s) => !s)}>
              新对话
            </Button>
            {newMenu && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setNewMenu(false)} />
                <div className="absolute right-0 top-9 z-30 w-[260px] rounded-[12px] bg-pop p-1.5 pop-shadow anim-scale">
                  {agents.map((a) => (
                    <button key={a.id} onClick={() => void create(a.id)} className="flex w-full items-start gap-2.5 rounded-[8px] px-2.5 py-2 text-left hover:bg-hover">
                      <span className="text-[18px] leading-none">{a.avatar}</span>
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium text-fg">{a.name}</span>
                        <span className="block text-[11.5px] leading-snug text-fg-3">{a.description}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="px-3 pb-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-4" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="搜索对话"
              className="h-7 w-full rounded-[7px] bg-field pl-7 pr-2 text-[12.5px] text-fg outline-none hairline placeholder:text-fg-4"
            />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {filtered.map((c) => {
            const a = agents.find((x) => x.id === c.agentId)
            const last = [...c.messages].reverse().find((m) => m.content)
            return (
              <div
                key={c.id}
                onClick={() => setActiveId(c.id)}
                className={cn('group relative mb-0.5 flex gap-2.5 rounded-[9px] px-2.5 py-2', activeId === c.id ? 'bg-sel' : 'hover:bg-hover')}
              >
                <span className="mt-0.5 text-[16px] leading-none">{a?.avatar ?? '💬'}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    {c.pinned && <Pin size={11} className="shrink-0 text-accent" />}
                    <span className="truncate text-[13px] font-medium text-fg">{c.title}</span>
                  </div>
                  <div className="truncate text-[11.5px] text-fg-3">{last ? last.content.replace(/[*_`#>~]|\[(.*?)\]\(.*?\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, 40) : a?.name}</div>
                </div>
                <span className="shrink-0 text-[10.5px] text-fg-4 group-hover:hidden">{relativeTime(c.updatedAt)}</span>
                <div className="hidden shrink-0 items-start gap-0.5 group-hover:flex">
                  <IconButton
                    size={22}
                    title={c.pinned ? '取消置顶' : '置顶'}
                    onClick={(e) => {
                      e.stopPropagation()
                      void invoke('life:conv-update', c.id, { pinned: !c.pinned })
                    }}
                  >
                    <Pin size={12} />
                  </IconButton>
                  <IconButton
                    size={22}
                    title="删除"
                    onClick={async (e) => {
                      e.stopPropagation()
                      if (!window.confirm(`删除对话「${c.title}」？`)) return
                      await invoke('life:conv-delete', c.id)
                      if (activeId === c.id) setActiveId(undefined)
                    }}
                  >
                    <Trash2 size={12} />
                  </IconButton>
                </div>
              </div>
            )
          })}
          {!filtered.length && <div className="px-3 py-8 text-center text-[12px] text-fg-4">{filter ? '没有匹配的对话' : '还没有对话'}</div>}
        </div>
      </div>

      {/* 对话区 */}
      {!conv ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="drag h-[60px] shrink-0" />
          <div className="flex flex-1 flex-col items-center justify-center px-10 pb-16">
            <div className="text-[20px] font-semibold tracking-[-0.02em] text-fg">选择一位助手开始</div>
            <div className="mt-1 text-[12.5px] text-fg-3">它们可以读写你的记录、沉淀技能、生成回顾。可在设置中自定义 Agent。</div>
            <div className="mt-6 grid w-full max-w-[640px] grid-cols-3 gap-3">
              {agents.map((a) => (
                <button
                  key={a.id}
                  onClick={() => void create(a.id)}
                  className="group flex flex-col items-start rounded-[14px] bg-card p-4 text-left hairline transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(0,0,0,.08)] dark:bg-white/[.04]"
                >
                  <span className="text-[26px] leading-none">{a.avatar}</span>
                  <span className="mt-3 text-[13.5px] font-semibold text-fg">{a.name}</span>
                  <span className="mt-1 text-[12px] leading-relaxed text-fg-3">{a.description}</span>
                </button>
              ))}
            </div>
            {!aiOk && (
              <button className="mt-6 text-[12.5px] text-accent hover:underline" onClick={() => void invoke('app:open-settings', 'ai')}>
                尚未配置 AI 模型，点此前往设置 →
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          className="relative flex min-w-0 flex-1 flex-col"
          onDragOver={(e) => (e.preventDefault(), setDropping(true))}
          onDragLeave={(e) => e.currentTarget === e.target && setDropping(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDropping(false)
            void addFiles([...e.dataTransfer.files].map((f) => orbit.pathForFile(f)).filter(Boolean))
          }}
        >
          <div className="drag flex h-[60px] shrink-0 items-center gap-3 border-b border-line px-5">
            <span className="text-[20px] leading-none">{agent?.avatar}</span>
            <div className="min-w-0 flex-1">
              {renaming ? (
                <input
                  autoFocus
                  defaultValue={conv.title}
                  onBlur={(e) => {
                    setRenaming(false)
                    void invoke('life:conv-update', conv.id, { title: e.target.value.trim() || conv.title }).then(() => loadConv(conv.id))
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  className="no-drag h-6 w-full rounded-[6px] bg-field px-1.5 text-[14px] font-semibold outline-none"
                />
              ) : (
                <div className="no-drag truncate text-[14px] font-semibold text-fg" onDoubleClick={() => setRenaming(true)} title="双击重命名">
                  {conv.title}
                </div>
              )}
              <div className="truncate text-[11.5px] text-fg-3">
                {agent?.name ?? '未知 Agent'}
                {agent?.model ? ` · ${agent.model}` : ''}
              </div>
            </div>
            <div className="no-drag flex items-center gap-1">
              <IconButton title="重命名" onClick={() => setRenaming(true)}>
                <PencilLine size={15} />
              </IconButton>
            </div>
          </div>

          <div
            ref={scrollRef}
            onScroll={(e) => {
              const el = e.currentTarget
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
            }}
            className="min-h-0 flex-1 overflow-y-auto"
          >
            <div className="mx-auto flex max-w-[760px] flex-col gap-5 px-6 py-6">
              {!conv.messages.length && (
                <div className="flex flex-col items-center pt-10 text-center anim-fade">
                  <span className="text-[40px] leading-none">{agent?.avatar}</span>
                  <div className="mt-3 text-[17px] font-semibold text-fg">{agent?.name}</div>
                  <div className="mt-1 max-w-[420px] text-[12.5px] leading-relaxed text-fg-3">{agent?.description}</div>
                  <div className="mt-6 grid w-full max-w-[560px] grid-cols-2 gap-2">
                    {(SUGGESTIONS[conv.agentId] ?? SUGGESTIONS['agent-work']).map((s) => (
                      <button
                        key={s}
                        onClick={() => (setInput(s), taRef.current?.focus())}
                        className="rounded-[10px] bg-field px-3 py-2.5 text-left text-[12.5px] text-fg-2 hairline transition-colors hover:bg-sel hover:text-fg"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {conv.messages.map((m, i) => (
                <MessageView
                  key={m.id}
                  m={m}
                  agent={agent}
                  running={running}
                  isLast={i === conv.messages.length - 1}
                  onEdit={(content, regen) => void invoke('life:chat-edit', conv.id, m.id, content, regen).then(() => loadConv(conv.id))}
                  onRegenerate={() => void invoke('life:chat-regenerate', conv.id, m.id)}
                  onDelete={() => void invoke('life:chat-delete-msg', conv.id, m.id).then(() => loadConv(conv.id))}
                />
              ))}
            </div>
          </div>

          {/* 输入区 */}
          <div className="shrink-0 px-6 pb-5">
            <div className="mx-auto max-w-[760px] rounded-[16px] bg-card p-1.5 hairline shadow-[0_4px_18px_rgba(0,0,0,.06)] transition-shadow focus-within:shadow-[0_0_0_3px_var(--accent-soft),inset_0_0_0_1px_var(--accent)] dark:bg-white/[.05]">
              {(atts.length > 0 || attLoading) && (
                <div className="flex flex-wrap gap-1.5 px-2 pt-1.5">
                  {atts.map((a, i) => (
                    <span key={i} className="inline-flex h-7 items-center gap-1.5 rounded-[8px] bg-field px-2.5 text-[12px] text-fg-2 hairline">
                      <FileText size={13} className="text-accent" />
                      <span className="max-w-[180px] truncate">{a.name}</span>
                      <span className="text-fg-4">{(a.chars / 1000).toFixed(1)}k 字</span>
                      <X size={12} className="cursor-pointer text-fg-4 hover:text-fg" onClick={() => setAtts((s) => s.filter((_, j) => j !== i))} />
                    </span>
                  ))}
                  {attLoading && (
                    <span className="inline-flex h-7 items-center gap-1.5 px-2 text-[12px] text-fg-3">
                      <Dots /> 解析文档…
                    </span>
                  )}
                </div>
              )}
              <textarea
                ref={taRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    void send()
                  }
                }}
                rows={1}
                placeholder={`给 ${agent?.name ?? 'Agent'} 发消息…（Shift+Enter 换行，可拖入文档）`}
                className="block max-h-[200px] w-full resize-none bg-transparent px-2.5 py-2 text-[13.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4"
              />
              <div className="flex items-center gap-1 px-1">
                <IconButton
                  title="添加文档（txt / md / pdf / docx …）"
                  onClick={async () => {
                    const files = await invoke<string[]>('life:pick-files')
                    void addFiles(files)
                  }}
                >
                  <Paperclip size={15} />
                </IconButton>
                <span className="text-[11px] text-fg-4">
                  {agent?.tools.writeRecords ? '可读写记录' : agent?.tools.readRecords ? '可读取记录' : '不访问记录'}
                  {agent?.contextDays ? ` · 自动参考近 ${agent.contextDays} 天` : ''}
                </span>
                <div className="flex-1" />
                {running ? (
                  <button
                    onClick={() => void invoke('life:chat-stop', conv.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-fg text-content transition-transform active:scale-95"
                    title="停止"
                  >
                    <Square size={11} fill="currentColor" />
                  </button>
                ) : (
                  <button
                    onClick={() => void send()}
                    disabled={!input.trim() && !atts.length}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white transition-all active:scale-95 disabled:opacity-30"
                    title="发送 (Enter)"
                  >
                    <ArrowUp size={16} strokeWidth={2.4} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {dropping && (
            <div className="pointer-events-none absolute inset-3 z-10 flex items-center justify-center rounded-[16px] border-2 border-dashed border-accent bg-accent-soft text-[13px] font-medium text-accent">
              松开以添加文档
            </div>
          )}
        </div>
      )}
    </div>
  )
}

void errMsg

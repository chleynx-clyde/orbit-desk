import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ClipboardList, Copy, File, FolderOpen, Image as ImageIcon, Layers, Pin, PinOff, Plus, ScanText, Search, Trash2, X, Type, Files, Quote, ExternalLink
} from 'lucide-react'
import type { ClipItem, ShelfItem, Snippet } from '@shared/types'
import { relativeTime } from '@shared/utils'
import { Button, IconButton, Input, Kbd, Modal, Textarea, cn, toast } from '../../components/ui'
import { errMsg, fileIcon, formatSize, imgSrc, invoke, orbit, setAccent, useDebounced, useIpc, useSettings } from '../../lib/ipc'

type Tab = 'clips' | 'shelf' | 'snippets'
const TABS: { id: Tab; label: string; icon: typeof ClipboardList }[] = [
  { id: 'clips', label: '剪贴板', icon: ClipboardList },
  { id: 'shelf', label: '文件架', icon: Layers },
  { id: 'snippets', label: '片段', icon: Quote }
]
const KINDS = [
  { id: 'all', label: '全部' },
  { id: 'text', label: '文本' },
  { id: 'image', label: '图片' },
  { id: 'files', label: '文件' },
  { id: 'pinned', label: '置顶' }
]

const base = (p: string): string => p.split('/').pop() || p

function ClipRow({ c, active, onUse, onHover }: { c: ClipItem; active: boolean; onUse: (mode: 'copy' | 'paste') => void; onHover: () => void }) {
  const looksCode = c.kind === 'text' && /[{};<>=]|^\s{2,}/m.test(c.text ?? '') && (c.text?.split('\n').length ?? 0) > 1
  return (
    <div
      data-active={active || undefined}
      onMouseMove={onHover}
      onClick={() => onUse('paste')}
      className={cn('group relative flex cursor-default gap-2.5 rounded-[10px] px-2.5 py-2', active ? 'bg-sel' : '')}
    >
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-field text-fg-3 hairline">
        {c.kind === 'text' ? <Type size={14} /> : c.kind === 'image' ? <ImageIcon size={14} /> : <Files size={14} />}
      </div>
      <div className="min-w-0 flex-1">
        {c.kind === 'text' && (
          <div className={cn('line-clamp-3 whitespace-pre-wrap break-all text-[12.5px] leading-[1.55] text-fg', looksCode && 'font-mono text-[11.5px]')}>{c.text}</div>
        )}
        {c.kind === 'image' && c.image && (
          <img src={imgSrc(c.image)} className="max-h-[120px] max-w-full rounded-[6px] object-contain hairline" draggable={false} />
        )}
        {c.kind === 'files' && (
          <div className="flex flex-col gap-0.5">
            {(c.files ?? []).slice(0, 3).map((f) => (
              <div key={f} className="flex items-center gap-1.5 text-[12.5px] text-fg">
                <img src={fileIcon(f)} className="h-4 w-4" draggable={false} />
                <span className="truncate">{base(f)}</span>
              </div>
            ))}
            {(c.files?.length ?? 0) > 3 && <div className="text-[11.5px] text-fg-3">等 {c.files!.length} 个文件</div>}
          </div>
        )}
        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-fg-4">
          {c.pinned && <Pin size={10} className="text-accent" />}
          <span>{relativeTime(c.createdAt)}</span>
          {c.app && <span className="truncate">· {c.app}</span>}
          {c.kind === 'text' && <span>· {c.text!.length} 字</span>}
          {c.kind === 'image' && c.size && (
            <span>
              · {c.size.width}×{c.size.height}
            </span>
          )}
        </div>
      </div>
      <div className={cn('absolute right-2 top-1.5 hidden items-center gap-0.5 rounded-[8px] bg-pop p-0.5 pop-shadow', 'group-hover:flex')} onClick={(e) => e.stopPropagation()}>
        {c.kind === 'image' && c.image && (
          <IconButton
            size={24}
            title="识别文字 (OCR) 并复制"
            onClick={async () => {
              try {
                const r = await invoke<{ text: string }>('stash:ocr', c.image)
                await invoke('app:copy', r.text)
                toast(r.text ? `已识别 ${r.text.length} 字并复制` : '未识别到文字')
              } catch (e) {
                toast(errMsg(e), 'err')
              }
            }}
          >
            <ScanText size={13} />
          </IconButton>
        )}
        <IconButton size={24} title="仅复制 (⌘↵)" onClick={() => onUse('copy')}>
          <Copy size={13} />
        </IconButton>
        <IconButton size={24} title={c.pinned ? '取消置顶' : '置顶 (⌘P)'} onClick={() => void invoke('stash:clip-pin', c.id)}>
          {c.pinned ? <PinOff size={13} /> : <Pin size={13} />}
        </IconButton>
        <IconButton size={24} title="删除 (⌘⌫)" onClick={() => void invoke('stash:clip-delete', c.id)}>
          <Trash2 size={13} />
        </IconButton>
      </div>
    </div>
  )
}

export default function StashApp({ initial }: { initial?: string }) {
  const [settings] = useSettings()
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => t.id === initial) ? (initial as Tab) : 'clips'))
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('all')
  const [clips, setClips] = useState<ClipItem[]>([])
  const [shelf, setShelf] = useState<ShelfItem[]>([])
  const [snippets, setSnippets] = useState<Snippet[]>([])
  const [sel, setSel] = useState(0)
  const [shelfSel, setShelfSel] = useState<Set<string>>(new Set())
  const [pinned, setPinned] = useState(false)
  const [editSnip, setEditSnip] = useState<Partial<Snippet> | null>(null)
  const [dropping, setDropping] = useState(false)
  const q = useDebounced(query, 80)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const color = settings?.modules.find((m) => m.id === 'stash')?.color ?? '#1FB784'
  useEffect(() => setAccent(color), [color])

  const loadClips = (): void => void invoke<ClipItem[]>('stash:clips', q, kind).then(setClips)
  const loadShelf = (): void => void invoke<ShelfItem[]>('stash:shelf').then(setShelf)
  const loadSnips = (): void => void invoke<Snippet[]>('stash:snippets').then(setSnippets)
  useEffect(loadClips, [q, kind])
  useEffect(() => (loadShelf(), loadSnips()), [])
  useEffect(() => setSel(0), [q, kind, tab])

  useIpc('stash:changed', (k: string) => (k === 'clips' ? loadClips() : k === 'shelf' ? loadShelf() : loadSnips()), [q, kind])
  useIpc('stash:show', (t: Tab | null) => {
    if (t) setTab(t)
    setSel(0)
    loadClips()
    loadShelf()
    loadSnips()
    setTimeout(() => inputRef.current?.focus(), 30)
  })

  const snipList = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? snippets.filter((x) => x.title.toLowerCase().includes(s) || x.keyword.toLowerCase().includes(s) || x.content.toLowerCase().includes(s)) : snippets
  }, [snippets, q])

  const count = tab === 'clips' ? clips.length : tab === 'snippets' ? snipList.length : shelf.length

  const useClip = (c: ClipItem, mode: 'copy' | 'paste'): void => {
    void invoke('stash:clip-use', c.id, mode)
    if (mode === 'copy') toast('已复制')
  }
  const useSnip = (s: Snippet, mode: 'copy' | 'paste'): void => {
    void invoke('stash:snippet-use', s.id, mode)
    if (mode === 'copy') toast('已复制')
  }

  useEffect(() => {
    listRef.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const onKey = (e: React.KeyboardEvent): void => {
    if (editSnip) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (query) setQuery('')
      else void invoke('stash:hide', true)
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      const i = TABS.findIndex((t) => t.id === tab)
      setTab(TABS[(i + (e.shiftKey ? 2 : 1)) % 3].id)
      return
    }
    if (e.metaKey && ['1', '2', '3'].includes(e.key)) {
      e.preventDefault()
      setTab(TABS[Number(e.key) - 1].id)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((s) => Math.min(count - 1, s + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((s) => Math.max(0, s - 1))
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      const mode = e.metaKey ? 'copy' : 'paste'
      if (tab === 'clips' && clips[sel]) useClip(clips[sel], mode)
      if (tab === 'snippets' && snipList[sel]) useSnip(snipList[sel], mode)
      if (tab === 'shelf' && shelf[sel]) void invoke('app:open-path', shelf[sel].path)
    } else if (tab === 'clips' && e.metaKey && e.key.toLowerCase() === 'p' && clips[sel]) {
      e.preventDefault()
      void invoke('stash:clip-pin', clips[sel].id)
    } else if (tab === 'clips' && e.metaKey && e.key === 'Backspace' && clips[sel]) {
      e.preventDefault()
      void invoke('stash:clip-delete', clips[sel].id)
    }
  }

  const dragOut = (e: React.DragEvent, item: ShelfItem): void => {
    e.preventDefault()
    const paths = shelfSel.has(item.id) ? shelf.filter((x) => shelfSel.has(x.id)).map((x) => x.path) : [item.path]
    orbit.send('stash:shelf-drag', paths)
  }

  return (
    <div
      className="flex h-full flex-col overflow-hidden rounded-[14px] bg-pop/40 text-fg"
      onKeyDown={onKey}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDropping(true)
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDropping(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDropping(false)
        const files = [...e.dataTransfer.files].map((f) => orbit.pathForFile(f)).filter(Boolean)
        if (files.length) {
          void invoke<number>('stash:shelf-add', files).then((n) => toast(`已暂存 ${n} 个文件`))
          setTab('shelf')
        }
      }}
    >
      {/* 头部 */}
      <div className="drag flex h-[46px] shrink-0 items-center gap-2 px-3">
        <div className="no-drag flex items-center rounded-[9px] bg-field p-[2px] hairline">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              title={`⌘${i + 1}`}
              className={cn(
                'flex h-[26px] items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-medium transition-all',
                tab === t.id ? 'bg-card text-fg shadow-[0_1px_2px_rgba(0,0,0,.12)] dark:bg-white/[.12]' : 'text-fg-3 hover:text-fg'
              )}
            >
              <t.icon size={13} className={tab === t.id ? 'text-accent' : ''} />
              {t.label}
              {t.id === 'shelf' && shelf.length > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] leading-[15px] text-white">{shelf.length}</span>}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <div className="no-drag flex items-center gap-0.5">
          <IconButton
            active={pinned}
            title={pinned ? '取消固定（失焦自动隐藏）' : '固定窗口'}
            onClick={() => {
              const v = !pinned
              setPinned(v)
              void invoke('stash:pin-window', v)
            }}
          >
            <Pin size={14} className={pinned ? 'text-accent' : ''} />
          </IconButton>
          <IconButton title="关闭 (Esc)" onClick={() => void invoke('stash:hide', true)}>
            <X size={15} />
          </IconButton>
        </div>
      </div>

      {/* 搜索 */}
      {tab !== 'shelf' && (
        <div className="shrink-0 px-3 pb-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-4" />
            <input
              ref={inputRef}
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === 'clips' ? '搜索剪贴板历史' : '搜索片段标题 / 关键词 / 内容'}
              className="h-8 w-full rounded-[9px] bg-field pl-8 pr-2 text-[13px] text-fg outline-none hairline placeholder:text-fg-4 focus:shadow-[0_0_0_3px_var(--accent-soft)]"
            />
          </div>
          {tab === 'clips' && (
            <div className="mt-2 flex items-center gap-1">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  onClick={() => setKind(k.id)}
                  className={cn('h-6 rounded-[6px] px-2 text-[11.5px] font-medium', kind === k.id ? 'bg-accent-soft text-accent' : 'text-fg-3 hover:bg-hover')}
                >
                  {k.label}
                </button>
              ))}
              {!settings?.stash.clipboardEnabled && (
                <button className="ml-auto text-[11px] text-warn hover:underline" onClick={() => void invoke('app:open-settings', 'stash')}>
                  剪贴板记录已关闭
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 列表 */}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {tab === 'clips' &&
          (clips.length ? (
            clips.map((c, i) => <ClipRow key={c.id} c={c} active={i === sel} onUse={(m) => useClip(c, m)} onHover={() => setSel(i)} />)
          ) : (
            <div className="flex flex-col items-center px-8 pt-16 text-center text-fg-3">
              <ClipboardList size={30} strokeWidth={1.5} className="text-fg-4" />
              <div className="mt-3 text-[13px] font-medium text-fg-2">{q ? '没有匹配的内容' : '剪贴板历史为空'}</div>
              <div className="mt-1 text-[12px] leading-relaxed">复制的文本、图片和文件会自动出现在这里，回车即可粘贴回原应用。</div>
            </div>
          ))}

        {tab === 'shelf' && (
          <div className="px-1.5 pt-1">
            {shelf.length ? (
              <>
                <div className="mb-1 flex items-center justify-between px-1 text-[11.5px] text-fg-3">
                  <span>{shelfSel.size ? `已选 ${shelfSel.size} 项，拖出可一起移动` : '拖出到任意应用 · 点击选择多个'}</span>
                  <span className="flex gap-1">
                    {shelfSel.size > 0 && (
                      <button className="hover:text-fg" onClick={() => (void invoke('stash:shelf-remove', [...shelfSel]), setShelfSel(new Set()))}>
                        移除所选
                      </button>
                    )}
                  </span>
                </div>
                {shelf.map((f, i) => (
                  <div
                    key={f.id}
                    draggable
                    onDragStart={(e) => dragOut(e, f)}
                    onMouseMove={() => setSel(i)}
                    onClick={(e) => {
                      const multi = e.metaKey || e.shiftKey
                      setShelfSel((s) => {
                        if (multi) {
                          const n = new Set(s)
                          if (n.has(f.id)) n.delete(f.id)
                          else n.add(f.id)
                          return n
                        }
                        return s.has(f.id) && s.size === 1 ? new Set() : new Set([f.id])
                      })
                    }}
                    onDoubleClick={() => void invoke('app:open-path', f.path)}
                    data-active={i === sel || undefined}
                    className={cn(
                      'group flex cursor-grab items-center gap-2.5 rounded-[10px] px-2 py-1.5 active:cursor-grabbing',
                      shelfSel.has(f.id) ? 'bg-accent-soft' : i === sel ? 'bg-sel' : ''
                    )}
                  >
                    <img src={fileIcon(f.path)} className="h-8 w-8 shrink-0" draggable={false} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-fg">{f.name}</div>
                      <div className="truncate text-[11px] text-fg-4">
                        {f.isDir ? '文件夹' : formatSize(f.size)} · {f.path.replace(/^\/Users\/[^/]+/, '~')}
                      </div>
                    </div>
                    <div className="hidden items-center gap-0.5 group-hover:flex" onClick={(e) => e.stopPropagation()}>
                      <IconButton size={24} title="打开" onClick={() => void invoke('app:open-path', f.path)}>
                        <ExternalLink size={13} />
                      </IconButton>
                      <IconButton size={24} title="在 Finder 中显示" onClick={() => void invoke('app:show-item', f.path)}>
                        <FolderOpen size={13} />
                      </IconButton>
                      <IconButton size={24} title="移出文件架" onClick={() => void invoke('stash:shelf-remove', [f.id])}>
                        <X size={13} />
                      </IconButton>
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <button
                onClick={() => void invoke('stash:shelf-pick')}
                className="mt-2 flex w-full flex-col items-center rounded-[14px] border-2 border-dashed border-line-2 px-8 py-14 text-center text-fg-3 transition-colors hover:border-accent hover:text-accent"
              >
                <Layers size={30} strokeWidth={1.5} />
                <div className="mt-3 text-[13px] font-medium text-fg-2">把文件拖到这里暂存</div>
                <div className="mt-1 text-[12px] leading-relaxed">也可以直接拖到桌面悬浮球上。暂存后再拖到任意应用或文件夹，跨桌面、跨应用搬运文件更轻松。</div>
              </button>
            )}
          </div>
        )}

        {tab === 'snippets' &&
          (snipList.length ? (
            snipList.map((s, i) => (
              <div
                key={s.id}
                data-active={i === sel || undefined}
                onMouseMove={() => setSel(i)}
                onClick={() => useSnip(s, 'paste')}
                className={cn('group relative cursor-default rounded-[10px] px-3 py-2', i === sel ? 'bg-sel' : '')}
              >
                <div className="flex items-center gap-2">
                  <span className="truncate text-[12.5px] font-semibold text-fg">{s.title}</span>
                  {s.keyword && <span className="rounded-[5px] bg-field px-1.5 font-mono text-[10.5px] text-fg-3 hairline">{s.keyword}</span>}
                </div>
                <div className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-all text-[12px] text-fg-3">{s.content}</div>
                <div className="absolute right-2 top-1.5 hidden items-center gap-0.5 rounded-[8px] bg-pop p-0.5 pop-shadow group-hover:flex" onClick={(e) => e.stopPropagation()}>
                  <IconButton size={24} title="仅复制" onClick={() => useSnip(s, 'copy')}>
                    <Copy size={13} />
                  </IconButton>
                  <IconButton size={24} title="编辑" onClick={() => setEditSnip(s)}>
                    <File size={13} />
                  </IconButton>
                  <IconButton size={24} title="删除" onClick={() => void invoke('stash:snippet-delete', s.id)}>
                    <Trash2 size={13} />
                  </IconButton>
                </div>
              </div>
            ))
          ) : (
            <div className="flex flex-col items-center px-8 pt-16 text-center text-fg-3">
              <Quote size={30} strokeWidth={1.5} className="text-fg-4" />
              <div className="mt-3 text-[13px] font-medium text-fg-2">{q ? '没有匹配的片段' : '还没有文本片段'}</div>
              <div className="mt-1 text-[12px] leading-relaxed">保存常用的回复、地址、代码模板。设置关键词后，在 Search 中输入关键词即可快速粘贴。</div>
            </div>
          ))}
      </div>

      {/* 底栏 */}
      <div className="flex h-[38px] shrink-0 items-center gap-3 border-t border-line px-3 text-[11px] text-fg-3">
        {tab === 'clips' && (
          <>
            <span className="flex items-center gap-1">
              <Kbd keys={['↵']} /> 粘贴
            </span>
            <span className="flex items-center gap-1">
              <Kbd keys={['⌘', '↵']} /> 复制
            </span>
            <span className="flex items-center gap-1">
              <Kbd keys={['⌘', 'P']} /> 置顶
            </span>
            <div className="flex-1" />
            <button
              className="hover:text-danger"
              onClick={() => window.confirm('清空所有未置顶的剪贴板记录？') && void invoke('stash:clips-clear')}
            >
              清空
            </button>
          </>
        )}
        {tab === 'shelf' && (
          <>
            <span>双击打开 · 拖出移动/复制</span>
            <div className="flex-1" />
            <button className="flex items-center gap-1 hover:text-fg" onClick={() => void invoke('stash:shelf-pick')}>
              <Plus size={12} /> 添加
            </button>
            {shelf.length > 0 && (
              <button className="hover:text-danger" onClick={() => (void invoke('stash:shelf-clear'), setShelfSel(new Set()))}>
                清空
              </button>
            )}
          </>
        )}
        {tab === 'snippets' && (
          <>
            <span className="flex items-center gap-1">
              <Kbd keys={['↵']} /> 粘贴
            </span>
            <div className="flex-1" />
            <button className="flex items-center gap-1 font-medium text-accent hover:underline" onClick={() => setEditSnip({})}>
              <Plus size={12} /> 新建片段
            </button>
          </>
        )}
      </div>

      {dropping && (
        <div className="pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center rounded-[14px] border-2 border-dashed border-accent bg-accent-soft text-accent backdrop-blur-sm">
          <Layers size={28} />
          <div className="mt-2 text-[13px] font-semibold">松开放入文件架</div>
        </div>
      )}

      <Modal
        open={!!editSnip}
        onClose={() => setEditSnip(null)}
        title={editSnip?.id ? '编辑片段' : '新建片段'}
        width={380}
        footer={
          <>
            <Button onClick={() => setEditSnip(null)}>取消</Button>
            <Button
              variant="primary"
              disabled={!editSnip?.content?.trim()}
              onClick={async () => {
                await invoke('stash:snippet-save', editSnip)
                setEditSnip(null)
                toast('已保存')
              }}
            >
              保存
            </Button>
          </>
        }
      >
        {editSnip && (
          <div className="flex flex-col gap-2.5">
            <Input autoFocus value={editSnip.title ?? ''} onChange={(e) => setEditSnip({ ...editSnip, title: e.target.value })} placeholder="标题，如：公司地址" />
            <Input value={editSnip.keyword ?? ''} onChange={(e) => setEditSnip({ ...editSnip, keyword: e.target.value })} placeholder="关键词（可选），如：addr" />
            <Textarea rows={7} value={editSnip.content ?? ''} onChange={(e) => setEditSnip({ ...editSnip, content: e.target.value })} placeholder="片段内容" />
          </div>
        )}
      </Modal>
    </div>
  )
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CornerDownLeft, ExternalLink, Image as ImageIcon, Search, SquareArrowOutUpRight, Bug, X } from 'lucide-react'
import type { SearchResult } from '@shared/types'
import { Icon, IconTile } from '../../components/Icon'
import { Kbd, Spinner, cn } from '../../components/ui'
import { invoke, orbit, setAccent, useIpc, useSettings } from '../../lib/ipc'

const BAR = 62
const ROW = 46
const MAX_LIST = 432

interface PluginState {
  active: boolean
  mode?: 'ui' | 'list'
  pluginId?: string
  code?: string
  name?: string
  icon?: string
  placeholder?: string
  subInput?: boolean
  initial?: string
}

const GROUP_LABEL: Record<string, string> = {
  recent: '最近使用',
  best: '结果',
  actions: '对输入内容执行',
  snippets: '片段',
  list: ''
}

const EXAMPLES = [
  { q: 'fy hello world', label: '翻译' },
  { q: '12*(3+4)', label: '计算' },
  { q: 'ocr', label: '截图识字' },
  { q: 'cyberchef', label: 'CyberChef' },
  { q: '记 下午和设计评审了首页改版', label: '记一笔' },
  { q: 'json', label: 'JSON 格式化' }
]

function Highlight({ text, idx }: { text: string; idx?: number[] }) {
  if (!idx?.length) return <>{text}</>
  const set = new Set(idx)
  return (
    <>
      {[...text].map((ch, i) =>
        set.has(i) ? (
          <span key={i} className="text-accent">
            {ch}
          </span>
        ) : (
          <span key={i}>{ch}</span>
        )
      )}
    </>
  )
}

function primaryLabel(r?: SearchResult): string {
  if (!r) return '打开'
  switch (r.action.type) {
    case 'app':
      return '打开应用'
    case 'feature':
      return '进入'
    case 'inline':
      return '复制结果'
    case 'snippet':
      return '粘贴片段'
    case 'command':
      return '执行'
    case 'list-item':
      return '选择'
  }
}

export default function SearchApp() {
  const [settings] = useSettings()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [sel, setSel] = useState(0)
  // 窗口在静止的鼠标下弹出 / 列表重排时，Chromium 会派发合成 mousemove，需忽略
  const lastPt = useRef<{ x: number; y: number } | null>(null)
  const hoverSel = (i: number, e: React.MouseEvent): void => {
    const p = { x: e.screenX, y: e.screenY }
    const prev = lastPt.current
    lastPt.current = p
    if (!prev || (prev.x === p.x && prev.y === p.y)) return
    setSel(i)
  }
  const [loading, setLoading] = useState(false)
  const [plugin, setPlugin] = useState<PluginState>({ active: false })
  const [subPlaceholder, setSubPlaceholder] = useState('')
  const [image, setImage] = useState<{ path: string; url: string } | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [cmdHeld, setCmdHeld] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const seq = useRef(0)

  const searchColor = settings?.modules.find((m) => m.id === 'search')?.color ?? '#4F7CFF'
  useEffect(() => setAccent(searchColor), [searchColor])

  const isList = plugin.active && plugin.mode === 'list'
  const isUi = plugin.active && plugin.mode === 'ui'
  const subActive = isUi && !!plugin.subInput

  // ---------- 查询 ----------
  const runQuery = useCallback(
    async (q: string, img: typeof image, mode: 'root' | 'list') => {
      const my = ++seq.current
      setLoading(true)
      try {
        const r =
          mode === 'list'
            ? await invoke<SearchResult[]>('search:list-query', q)
            : await invoke<SearchResult[]>('search:query', { query: q, image: img?.path ?? null })
        if (my !== seq.current) return
        setResults(r)
        setSel(0)
      } finally {
        if (my === seq.current) setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    if (isUi) return
    const t = setTimeout(() => void runQuery(query, image, isList ? 'list' : 'root'), isList ? 90 : 16)
    return () => clearTimeout(t)
  }, [query, image, isList, isUi, runQuery])

  useEffect(() => {
    if (subActive) orbit.send('search:sub-input-change', query)
  }, [query, subActive])

  // ---------- 主进程事件 ----------
  useIpc('search:show', (p: { reset: boolean; query?: string; image: { path: string; url: string } | null }) => {
    lastPt.current = null
    if (p.reset) {
      setQuery(p.query ?? '')
      setSel(0)
    } else if (p.query !== undefined) setQuery(p.query)
    setImage(p.image)
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
  })
  useIpc('search:plugin', (p: PluginState & { silent?: boolean }) => {
    setPlugin(p)
    if (p.active) {
      setQuery(p.initial ?? '')
      setResults([])
      setSubPlaceholder('')
      if (p.mode === 'list') requestAnimationFrame(() => inputRef.current?.focus())
    } else if (!p.silent) {
      setQuery('')
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  })
  useIpc('search:sub-input', (p: { enabled: boolean; placeholder?: string }) => {
    setPlugin((s) => ({ ...s, subInput: p.enabled }))
    setSubPlaceholder(p.placeholder ?? '')
    if (p.enabled) requestAnimationFrame(() => inputRef.current?.focus())
  })
  useIpc('search:sub-input-value', (v: string) => setQuery(v))
  useIpc('search:toast', (m: string) => {
    setToastMsg(m)
    setTimeout(() => setToastMsg(null), 2000)
  })
  useIpc('plugins:changed', () => {
    if (!plugin.active) void runQuery(query, image, 'root')
  })

  // ---------- 高度自适应 ----------
  useLayoutEffect(() => {
    if (isUi) return
    const el = rootRef.current
    if (!el) return
    const ro = new ResizeObserver(() => void invoke('search:resize', el.scrollHeight))
    ro.observe(el)
    void invoke('search:resize', el.scrollHeight)
    return () => ro.disconnect()
  }, [isUi])

  // 选中项滚动可见
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${sel}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const execute = useCallback(
    async (r: SearchResult | undefined, alt = false) => {
      if (!r) return
      await invoke('search:execute', r, { alt, query })
    },
    [query]
  )

  // ---------- 键盘 ----------
  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      if (e.key === 'Meta') setCmdHeld(true)
    }
    const up = (e: KeyboardEvent): void => {
      if (e.key === 'Meta') setCmdHeld(false)
    }
    const blur = (): void => setCmdHeld(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.nativeEvent.isComposing) return
    if (subActive) {
      if (e.key === 'Escape') {
        e.preventDefault()
        void invoke('search:exit-plugin')
        return
      }
      if (['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) {
        e.preventDefault()
        orbit.send('search:sub-input-key', e.key)
      }
      return
    }
    const n = results.length
    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
      e.preventDefault()
      if (n) setSel((s) => (s + 1) % n)
    } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
      e.preventDefault()
      if (n) setSel((s) => (s - 1 + n) % n)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      void execute(results[sel], e.metaKey)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (plugin.active) void invoke('search:exit-plugin')
      else if (query) setQuery('')
      else void invoke('search:hide', true)
    } else if (e.key === 'Backspace' && !query) {
      if (plugin.active) {
        e.preventDefault()
        void invoke('search:exit-plugin')
      } else if (image) {
        e.preventDefault()
        setImage(null)
      }
    } else if (e.metaKey && /^[1-9]$/.test(e.key)) {
      e.preventDefault()
      void execute(results[Number(e.key) - 1])
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const r = results[sel]
      if (r?.action.type === 'feature' && typeof r.action.payload === 'string' && !r.action.payload) {
        void execute(r)
      }
    }
  }

  // ---------- 分组 ----------
  const groups = useMemo(() => {
    const out: { key: string; label: string; items: { r: SearchResult; i: number }[] }[] = []
    results.forEach((r, i) => {
      const key = r.group
      let g = out[out.length - 1]
      if (!g || g.key !== key) {
        g = { key, label: GROUP_LABEL[key] ?? '', items: [] }
        out.push(g)
      }
      g.items.push({ r, i })
    })
    return out
  }, [results])

  const current = results[sel]
  const showEmptyTips = !plugin.active && !query && !image && results.length === 0 && !loading
  const showNoResult = !plugin.active && (query || image) && results.length === 0 && !loading
  const placeholder = isList
    ? plugin.placeholder || `在 ${plugin.name} 中搜索…`
    : isUi
      ? subActive
        ? subPlaceholder || plugin.placeholder || '输入…'
        : `${plugin.name} · 按 Esc 返回`
      : image
        ? '对剪贴板图片执行…（或继续输入搜索）'
        : '搜索应用、插件和命令…'

  const hasList = !isUi && (results.length > 0 || showEmptyTips || showNoResult)

  return (
    <div ref={rootRef} className="flex flex-col" style={{ maxHeight: isUi ? BAR : undefined }}>
      {/* ---------- 输入栏 ---------- */}
      <div className={cn('drag flex shrink-0 items-center gap-3 px-[18px]', (hasList || isUi) && 'border-b border-line')} style={{ height: BAR }}>
        {plugin.active ? (
          <button
            className="no-drag flex h-8 items-center gap-1.5 rounded-[8px] bg-field py-1 pl-1.5 pr-2.5 text-[13px] font-medium text-fg hairline hover:bg-sel"
            onClick={() => void invoke('search:exit-plugin')}
            title="返回 (Esc)"
          >
            <ArrowLeft size={14} className="text-fg-3" />
            <Icon spec={plugin.icon} size={18} rounded={5} />
            <span className="max-w-[160px] truncate">{plugin.name}</span>
          </button>
        ) : (
          <Search size={20} strokeWidth={2} className="shrink-0 text-fg-3" />
        )}
        {image && !plugin.active && (
          <div className="no-drag group relative flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] bg-field p-1 pr-2 hairline">
            <img src={image.url} className="h-7 w-7 rounded-[5px] object-cover" />
            <span className="text-[12px] text-fg-2">剪贴板图片</span>
            <button className="text-fg-4 hover:text-fg" onClick={() => setImage(null)}>
              <X size={12} />
            </button>
          </div>
        )}
        <input
          ref={inputRef}
          autoFocus
          spellCheck={false}
          value={query}
          readOnly={isUi && !subActive}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          className="no-drag h-full min-w-0 flex-1 bg-transparent text-[19px] font-normal tracking-[-0.01em] text-fg outline-none placeholder:text-fg-4"
        />
        {loading && !isUi && <Spinner size={15} />}
        {isUi && (
          <div className="no-drag flex items-center gap-1">
            <button className="rounded-[7px] p-1.5 text-fg-3 hover:bg-hover hover:text-fg" title="开发者工具" onClick={() => void invoke('search:plugin-devtools')}>
              <Bug size={15} />
            </button>
            <button className="rounded-[7px] p-1.5 text-fg-3 hover:bg-hover hover:text-fg" title="分离为独立窗口" onClick={() => void invoke('search:detach')}>
              <SquareArrowOutUpRight size={15} />
            </button>
          </div>
        )}
        {!plugin.active && !query && (
          <div className="no-drag flex items-center gap-1.5 text-[11.5px] text-fg-4">
            <Icon spec="lucide:Orbit" size={14} className="text-fg-4" />
            Orbit
          </div>
        )}
      </div>

      {/* ---------- 结果列表 ---------- */}
      {hasList && (
        <>
          <div ref={listRef} className="overflow-y-auto px-2 py-1.5" style={{ maxHeight: MAX_LIST }}>
            {showEmptyTips && (
              <div className="px-3 pb-3 pt-2.5 anim-fade">
                <div className="mb-2.5 text-[11.5px] font-medium text-fg-3">试试这些</div>
                <div className="flex flex-wrap gap-2">
                  {EXAMPLES.map((x) => (
                    <button
                      key={x.q}
                      onClick={() => {
                        setQuery(x.q)
                        inputRef.current?.focus()
                      }}
                      className="flex h-8 items-center gap-2 rounded-[9px] bg-field px-3 text-[12.5px] text-fg-2 hairline transition-colors hover:bg-sel hover:text-fg"
                    >
                      <span className="font-medium text-fg">{x.label}</span>
                      <span className="font-mono text-[11.5px] text-fg-3">{x.q}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {showNoResult && (
              <div className="flex h-[92px] flex-col items-center justify-center gap-1 text-[13px] text-fg-3 anim-fade">
                <span>没有找到「{query}」相关的结果</span>
                <span className="text-[12px] text-fg-4">可以在设置中导入插件，或输入「新建插件」自己写一个</span>
              </div>
            )}
            {groups.map((g) => (
              <div key={g.key + g.items[0].i}>
                {g.label && g.key !== 'answer' && <div className="px-3 pb-1 pt-2 text-[11.5px] font-medium text-fg-3">{g.label}</div>}
                {g.items.map(({ r, i }) =>
                  r.group === 'answer' ? (
                    <AnswerCard key={r.id} r={r} selected={i === sel} onHover={(e) => hoverSel(i, e)} onClick={() => void execute(r)} />
                  ) : (
                    <Row
                      key={r.id}
                      r={r}
                      idx={i}
                      selected={i === sel}
                      showNum={cmdHeld && i < 9}
                      onHover={(e) => hoverSel(i, e)}
                      onClick={() => void execute(r)}
                    />
                  )
                )}
              </div>
            ))}
          </div>
          {/* ---------- 底栏 ---------- */}
          <div className="flex h-[38px] shrink-0 items-center justify-between border-t border-line px-4 text-[12px] text-fg-3">
            <div className="flex min-w-0 items-center gap-2 truncate">
              {toastMsg ? (
                <span className="font-medium text-accent anim-fade">{toastMsg}</span>
              ) : isList ? (
                <span>{plugin.name}</span>
              ) : current ? (
                <span className="truncate">{current.badge ?? ''}</span>
              ) : (
                <span>Orbit Search</span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {current?.action.type === 'app' && (
                <span className="flex items-center gap-1.5">
                  显示位置 <Kbd keys={['⌘', '↵']} />
                </span>
              )}
              {current && (
                <span className="flex items-center gap-1.5 font-medium text-fg-2">
                  {primaryLabel(current)} <Kbd keys={['↵']} />
                </span>
              )}
              {!current && (
                <span className="flex items-center gap-1.5">
                  关闭 <Kbd keys={['Esc']} />
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function Row({
  r,
  idx,
  selected,
  showNum,
  onHover,
  onClick
}: {
  r: SearchResult
  idx: number
  selected: boolean
  showNum: boolean
  onHover: (e: React.MouseEvent) => void
  onClick: () => void
}) {
  const isApp = r.action.type === 'app'
  return (
    <div
      data-idx={idx}
      onMouseMove={onHover}
      onClick={onClick}
      className={cn('flex items-center gap-3 rounded-[9px] px-3 transition-colors duration-75', selected ? 'bg-sel' : '')}
      style={{ height: ROW }}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center">
        {isApp ? (
          <Icon spec={r.icon} size={28} rounded={6} />
        ) : r.icon?.startsWith('lucide:') ? (
          <IconTile spec={r.icon} size={26} color={r.kind === 'command' ? '#8e8e93' : undefined} />
        ) : (
          <Icon spec={r.icon} size={26} rounded={6} />
        )}
      </span>
      <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
        <span className="shrink-0 truncate text-[14px] font-medium text-fg" style={{ maxWidth: '62%' }}>
          <Highlight text={r.title} idx={r.highlight} />
        </span>
        {r.subtitle && <span className="truncate text-[12.5px] text-fg-3">{r.subtitle}</span>}
      </div>
      {showNum ? (
        <Kbd keys={['⌘', String(idx + 1)]} />
      ) : selected ? (
        <CornerDownLeft size={14} className="shrink-0 text-fg-3" />
      ) : (
        r.badge && <span className="shrink-0 text-[11.5px] text-fg-4">{r.badge}</span>
      )}
    </div>
  )
}

function AnswerCard({ r, selected, onHover, onClick }: { r: SearchResult; selected: boolean; onHover: (e: React.MouseEvent) => void; onClick: () => void }) {
  return (
    <div
      onMouseMove={onHover}
      onClick={onClick}
      className={cn(
        'mx-1 my-1.5 flex items-center gap-4 rounded-[12px] px-4 py-3.5 transition-colors anim-fade',
        selected ? 'bg-accent-soft shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_45%,transparent)]' : 'bg-field'
      )}
    >
      <IconTile spec={r.icon} size={34} />
      <div className="min-w-0 flex-1">
        <div className="selectable truncate text-[22px] font-semibold tracking-[-0.02em] text-fg">{r.title}</div>
        {r.subtitle && <div className="mt-0.5 truncate text-[12.5px] text-fg-3">{r.subtitle}</div>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {r.badge && <span className="text-[11.5px] text-fg-3">{r.badge}</span>}
        {selected && (
          <span className="flex items-center gap-1 text-[11.5px] text-fg-2">
            复制 <Kbd keys={['↵']} />
          </span>
        )}
      </div>
    </div>
  )
}

void ExternalLink
void ImageIcon

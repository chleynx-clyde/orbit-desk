import { useEffect, useState } from 'react'
import { CalendarRange, Download, MessagesSquare, NotebookPen, Settings2, Sprout, Sun } from 'lucide-react'
import { invoke, setAccent, useIpc, useSettings } from '../../lib/ipc'
import { Icon } from '../../components/Icon'
import { cn, toast } from '../../components/ui'
import Today from './Today'
import Chat from './Chat'
import Records from './Records'
import Reviews from './Reviews'
import Skills from './Skills'

export type LifeRoute = { page: 'today' | 'chat' | 'records' | 'reviews' | 'skills'; arg?: string }

function parse(r: string): LifeRoute {
  const [page, arg] = r.split('/')
  if (['today', 'chat', 'records', 'reviews', 'skills'].includes(page)) return { page: page as LifeRoute['page'], arg }
  return { page: 'today' }
}

const NAV = [
  { page: 'today', label: '今天', icon: Sun },
  { page: 'chat', label: '对话', icon: MessagesSquare },
  { page: 'records', label: '记录', icon: NotebookPen },
  { page: 'reviews', label: '回顾', icon: CalendarRange },
  { page: 'skills', label: '技能树', icon: Sprout }
] as const

export default function LifeApp({ initial }: { initial?: string }) {
  const [settings] = useSettings()
  const [route, setRoute] = useState<LifeRoute>(() => parse(initial ?? 'today'))
  const [aiOk, setAiOk] = useState<boolean | null>(null)

  const color = settings?.modules.find((m) => m.id === 'life')?.color ?? '#FF7A45'
  useEffect(() => setAccent(color), [color])
  useEffect(() => {
    void invoke<boolean>('ai:available').then(setAiOk)
  }, [settings?.ai])

  useIpc('life:navigate', (r: string) => setRoute(parse(r)))

  const go = (page: LifeRoute['page'], arg?: string): void => setRoute({ page, arg })
  const provider = settings?.ai.providers.find((p) => p.id === settings.ai.defaultProviderId) ?? settings?.ai.providers[0]

  return (
    <div className="flex h-full">
      {/* 侧边栏（透出 sidebar 毛玻璃） */}
      <aside className="drag flex w-[208px] shrink-0 flex-col px-3 pb-3 pt-[52px]">
        <div className="no-drag mb-4 flex items-center gap-2 px-2.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-[7px] text-white" style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${color} 80%, white), ${color})` }}>
            <Icon spec={settings?.modules.find((m) => m.id === 'life')?.icon ?? 'lucide:Sun'} size={14} strokeWidth={2.4} />
          </span>
          <span className="text-[14px] font-semibold tracking-[-0.01em]">{settings?.modules.find((m) => m.id === 'life')?.name ?? 'Life'}</span>
        </div>
        <nav className="no-drag flex flex-col gap-0.5">
          {NAV.map((n) => (
            <button
              key={n.page}
              onClick={() => go(n.page)}
              className={cn(
                'flex h-8 items-center gap-2.5 rounded-[8px] px-2.5 text-[13px] font-medium transition-colors',
                route.page === n.page ? 'bg-sel text-fg' : 'text-fg-2 hover:bg-hover hover:text-fg'
              )}
            >
              <n.icon size={16} strokeWidth={2} className={route.page === n.page ? 'text-accent' : 'text-fg-3'} />
              {n.label}
            </button>
          ))}
        </nav>
        <div className="flex-1" />
        <div className="no-drag flex flex-col gap-0.5">
          <button
            onClick={async () => {
              const f = await invoke<string | null>('life:export')
              if (f) toast('已导出 Markdown')
            }}
            className="flex h-8 items-center gap-2.5 rounded-[8px] px-2.5 text-[12.5px] text-fg-3 hover:bg-hover hover:text-fg"
          >
            <Download size={15} /> 导出全部记录
          </button>
          <button
            onClick={() => void invoke('app:open-settings', 'agents')}
            className="flex h-8 items-center gap-2.5 rounded-[8px] px-2.5 text-[12.5px] text-fg-3 hover:bg-hover hover:text-fg"
          >
            <Settings2 size={15} /> Agent 与模型
          </button>
          <div className="mt-2 flex items-center gap-2 rounded-[9px] bg-field px-2.5 py-2 text-[11.5px] hairline">
            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', aiOk ? 'bg-ok' : 'bg-warn')} />
            {aiOk ? (
              <span className="truncate text-fg-2">
                {provider?.name} · {provider?.defaultModel}
              </span>
            ) : (
              <button className="truncate text-left text-fg-2 hover:text-accent" onClick={() => void invoke('app:open-settings', 'ai')}>
                未配置 AI 模型，去设置 →
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* 内容区 */}
      <main className="flex min-w-0 flex-1 flex-col bg-content shadow-[-0.5px_0_0_var(--line-2)]">
        {route.page === 'today' && <Today go={go} aiOk={!!aiOk} />}
        {route.page === 'chat' && <Chat initialId={route.arg} aiOk={!!aiOk} key={route.arg ?? 'chat'} />}
        {route.page === 'records' && <Records initialId={route.arg} />}
        {route.page === 'reviews' && <Reviews preset={route.arg} aiOk={!!aiOk} key={route.arg ?? 'rv'} />}
        {route.page === 'skills' && <Skills aiOk={!!aiOk} />}
      </main>
    </div>
  )
}

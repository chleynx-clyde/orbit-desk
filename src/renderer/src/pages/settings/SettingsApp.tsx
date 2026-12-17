import { useEffect, useState } from 'react'
import {
  Bot, Circle, ClipboardList, Cpu, Info, Keyboard, LayoutGrid, Puzzle, Search as SearchIcon, Settings as Cog, Trash2, Plus, ShieldCheck, ShieldAlert, RotateCcw
} from 'lucide-react'
import type { ModuleConfig, Settings } from '@shared/types'
import { Button, Input, Segmented, Select, ShortcutInput, Slider, Switch, cn, toast } from '../../components/ui'
import { Icon } from '../../components/Icon'
import { invoke, setAccent, useIpc, useSettings } from '../../lib/ipc'
import { RecordDisc } from '../ball/Ball'
import { IconPicker, Row, Rows, Section } from './parts'
import Plugins from './Plugins'
import { Providers, Agents } from './AI'

type SectionId = 'general' | 'ball' | 'modules' | 'search' | 'plugins' | 'ai' | 'agents' | 'stash' | 'about'
const NAV: { id: SectionId; label: string; icon: typeof Cog }[] = [
  { id: 'general', label: '通用', icon: Cog },
  { id: 'ball', label: '悬浮球', icon: Circle },
  { id: 'modules', label: '模块与快捷键', icon: LayoutGrid },
  { id: 'search', label: 'Search', icon: SearchIcon },
  { id: 'plugins', label: '插件', icon: Puzzle },
  { id: 'ai', label: 'AI 模型', icon: Cpu },
  { id: 'agents', label: 'Agent', icon: Bot },
  { id: 'stash', label: 'Stash', icon: ClipboardList },
  { id: 'about', label: '关于', icon: Info }
]

type Status = { key: string; accelerator: string; ok: boolean }

export default function SettingsApp({ initial }: { initial?: string }) {
  const [s, update] = useSettings()
  const [sec, setSec] = useState<SectionId>((NAV.find((n) => n.id === initial)?.id ?? 'general') as SectionId)
  const [status, setStatus] = useState<Status[]>([])
  const [info, setInfo] = useState<any>(null)

  useEffect(() => setAccent('#4F7CFF'), [])
  useIpc('settings:navigate', (x: string) => NAV.some((n) => n.id === x) && setSec(x as SectionId))
  useIpc('shortcuts:status', setStatus)
  useEffect(() => {
    void invoke<Status[]>('shortcuts:status').then(setStatus)
    void invoke('app:info').then(setInfo)
  }, [sec])

  if (!s) return null
  const set = (fn: (d: Settings) => void): void =>
    void update((d) => {
      fn(d)
      return d
    })
  const scBad = (key: string): boolean => status.some((x) => x.key === key && !x.ok)

  return (
    <div className="flex h-full">
      <aside className="drag flex w-[196px] shrink-0 flex-col px-3 pb-3 pt-[52px]">
        <div className="no-drag mb-3 px-2.5 text-[11.5px] font-semibold text-fg-3">设置</div>
        <nav className="no-drag flex flex-col gap-0.5">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => setSec(n.id)}
              className={cn(
                'flex h-8 items-center gap-2.5 rounded-[8px] px-2.5 text-[13px] font-medium transition-colors',
                sec === n.id ? 'bg-sel text-fg' : 'text-fg-2 hover:bg-hover hover:text-fg'
              )}
            >
              <n.icon size={15} className={sec === n.id ? 'text-accent' : 'text-fg-3'} />
              {n.label}
            </button>
          ))}
        </nav>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col bg-content shadow-[-0.5px_0_0_var(--line-2)]">
        <div className="drag flex h-[52px] shrink-0 items-center px-8">
          <span className="text-[15px] font-semibold tracking-[-0.01em]">{NAV.find((n) => n.id === sec)?.label}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[720px] px-8 pb-12 pt-2">
            {sec === 'general' && (
              <>
                <Section title="启动与外观">
                  <Rows>
                    <Row label="开机自动启动">
                      <Switch checked={s.general.launchAtLogin} onChange={(v) => void invoke('app:set-login', v)} />
                    </Row>
                    <Row label="程序坞图标" desc="自动：仅在打开 Life / 设置等窗口时显示">
                      <Segmented
                        size="sm"
                        value={s.general.dockIcon}
                        onChange={(v) => set((d) => (d.general.dockIcon = v))}
                        options={[
                          { value: 'auto', label: '自动' },
                          { value: 'always', label: '始终' },
                          { value: 'never', label: '隐藏' }
                        ]}
                      />
                    </Row>
                    <Row label="外观">
                      <Segmented
                        size="sm"
                        value={s.general.theme}
                        onChange={(v) => set((d) => (d.general.theme = v))}
                        options={[
                          { value: 'system', label: '跟随系统' },
                          { value: 'light', label: '浅色' },
                          { value: 'dark', label: '深色' }
                        ]}
                      />
                    </Row>
                  </Rows>
                </Section>
                <Section title="系统权限" desc="自动粘贴（剪贴板 / 片段 / 插件结果回填）需要「辅助功能」权限">
                  <Rows>
                    <Row
                      label={
                        <span className="flex items-center gap-1.5">
                          {info?.accessibility ? <ShieldCheck size={15} className="text-ok" /> : <ShieldAlert size={15} className="text-warn" />}
                          辅助功能
                        </span>
                      }
                      desc={info?.accessibility ? '已授权' : '未授权：选择剪贴板条目时只会复制，不会自动粘贴'}
                    >
                      {!info?.accessibility && (
                        <Button
                          size="sm"
                          onClick={async () => {
                            await invoke('app:request-accessibility')
                            setTimeout(() => void invoke('app:info').then(setInfo), 1500)
                          }}
                        >
                          去授权
                        </Button>
                      )}
                    </Row>
                    <Row label="屏幕录制" desc="截图 OCR 需要；首次截图时系统会弹窗申请">
                      <Button size="sm" variant="ghost" onClick={() => void invoke('app:open-external', 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture')}>
                        打开系统设置
                      </Button>
                    </Row>
                  </Rows>
                </Section>
                <Section title="数据">
                  <Rows>
                    <Row label="数据目录" desc={<span className="font-mono">{info?.userData}</span>}>
                      <Button size="sm" onClick={() => void invoke('app:open-path', info?.userData)}>
                        打开
                      </Button>
                    </Row>
                  </Rows>
                </Section>
              </>
            )}

            {sec === 'ball' && (
              <>
                <div className="mb-6 flex items-center gap-6 rounded-[14px] bg-card p-5 hairline dark:bg-white/[.035]">
                  <div
                    className="flex h-[120px] w-[120px] shrink-0 items-center justify-center rounded-[14px]"
                    style={{ background: 'repeating-conic-gradient(var(--field) 0 25%, transparent 0 50%) 0 0/16px 16px' }}
                  >
                    <div style={{ width: s.ball.size, height: s.ball.size, opacity: Math.max(s.ball.idleOpacity, 0.35) }}>
                      <RecordDisc size={s.ball.size} image={s.ball.image} colors={s.modules.map((m) => m.color)} />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-semibold">旋转唱片悬浮球</div>
                    <div className="mt-1 text-[12px] leading-relaxed text-fg-3">选一张 PNG / JPG / GIF / WebP / SVG 图片作为唱片封面；图片会随唱片缓慢旋转。</div>
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" variant="primary" onClick={() => void invoke('settings:choose-ball-image')}>
                        选择图片…
                      </Button>
                      {s.ball.image && (
                        <Button size="sm" icon={<RotateCcw size={12} />} onClick={() => set((d) => (d.ball.image = null))}>
                          恢复默认
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
                <Section title="外观">
                  <Rows>
                    <Row label="显示悬浮球" desc="隐藏后仍可通过快捷键或菜单栏图标唤起">
                      <Switch checked={s.ball.visible} onChange={(v) => set((d) => (d.ball.visible = v))} />
                    </Row>
                    <Row label="大小">
                      <div className="w-[220px]">
                        <Slider value={s.ball.size} min={36} max={96} onChange={(v) => set((d) => (d.ball.size = v))} format={(v) => `${v}px`} />
                      </div>
                    </Row>
                    <Row label="闲置透明度" desc="鼠标离开一段时间后的透明度">
                      <div className="w-[220px]">
                        <Slider value={Math.round(s.ball.idleOpacity * 100)} min={20} max={100} step={5} onChange={(v) => set((d) => (d.ball.idleOpacity = v / 100))} format={(v) => `${v}%`} />
                      </div>
                    </Row>
                  </Rows>
                </Section>
                <Section title="行为">
                  <Rows>
                    <Row label="贴边自动收起" desc="拖到屏幕左右边缘时半隐藏，悬停时滑出">
                      <Switch checked={s.ball.edgeDock} onChange={(v) => set((d) => (d.ball.edgeDock = v))} />
                    </Row>
                    <Row label="悬停展开延迟" desc="鼠标停留多久后展开三个模块">
                      <div className="w-[220px]">
                        <Slider value={s.ball.hoverDelay} min={0} max={800} step={50} onChange={(v) => set((d) => (d.ball.hoverDelay = v))} format={(v) => `${v}ms`} />
                      </div>
                    </Row>
                    <Row label="单击悬浮球">
                      <Select
                        value={s.ball.clickAction}
                        onChange={(v) => set((d) => (d.ball.clickAction = v))}
                        options={[{ value: 'menu', label: '展开/收起菜单' }, ...s.modules.map((m) => ({ value: m.id, label: `打开 ${m.name}` }))]}
                      />
                    </Row>
                    <Row label="展开时显示模块名称">
                      <Switch checked={s.ball.showLabels} onChange={(v) => set((d) => (d.ball.showLabels = v))} />
                    </Row>
                    <Row label="位置">
                      <Button size="sm" onClick={() => set((d) => ((d.ball.position = null), (d.ball.docked = null)))}>
                        重置到默认位置
                      </Button>
                    </Row>
                  </Rows>
                </Section>
              </>
            )}

            {sec === 'modules' && (
              <>
                <Section title="三个模块" desc="悬浮球展开后的三个入口，可重命名、换图标、换颜色并设置全局快捷键">
                  <div className="flex flex-col gap-3">
                    {s.modules.map((m, i) => (
                      <ModuleCard
                        key={m.id}
                        m={m}
                        bad={scBad(`module:${m.id}`)}
                        onChange={(p) => set((d) => Object.assign(d.modules[i], p))}
                      />
                    ))}
                  </div>
                </Section>
                <Section title="全局快捷键">
                  <Rows>
                    <Row label="显示 / 隐藏悬浮球">
                      <ShortcutInput value={s.shortcuts.toggleBall} error={scBad('toggleBall')} onChange={(v) => set((d) => (d.shortcuts.toggleBall = v))} />
                    </Row>
                  </Rows>
                  {status.some((x) => !x.ok) && (
                    <div className="mt-2 px-1 text-[12px] text-danger">红色标记的快捷键注册失败，可能已被其他应用占用，请更换。</div>
                  )}
                </Section>
              </>
            )}

            {sec === 'search' && <SearchSection s={s} set={set} scBad={scBad} />}
            {sec === 'plugins' && <Plugins />}
            {sec === 'ai' && <Providers />}
            {sec === 'agents' && <Agents />}

            {sec === 'stash' && (
              <>
                <Section title="剪贴板历史">
                  <Rows>
                    <Row label="记录剪贴板" desc="文本、图片与文件会保存在本机，不会上传">
                      <Switch checked={s.stash.clipboardEnabled} onChange={(v) => set((d) => (d.stash.clipboardEnabled = v))} />
                    </Row>
                    <Row label="最多保留条数" desc="置顶条目不受限制">
                      <Select
                        value={String(s.stash.maxItems)}
                        onChange={(v) => set((d) => (d.stash.maxItems = Number(v)))}
                        options={['100', '300', '500', '1000', '2000'].map((x) => ({ value: x, label: `${x} 条` }))}
                      />
                    </Row>
                    <Row label="选择后自动粘贴" desc="关闭则只复制到剪贴板（需要辅助功能权限）">
                      <Switch checked={s.stash.pasteOnSelect} onChange={(v) => set((d) => (d.stash.pasteOnSelect = v))} />
                    </Row>
                  </Rows>
                </Section>
                <Section title="忽略的应用" desc="来自这些应用（Bundle ID）的复制不会被记录，例如密码管理器">
                  <Rows>
                    {s.stash.ignoreApps.map((a, i) => (
                      <Row key={a + i} label={<span className="font-mono text-[12.5px]">{a}</span>}>
                        <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => set((d) => d.stash.ignoreApps.splice(i, 1))} />
                      </Row>
                    ))}
                    <AddLine placeholder="com.example.app" onAdd={(v) => set((d) => d.stash.ignoreApps.push(v))} />
                  </Rows>
                </Section>
              </>
            )}

            {sec === 'about' && (
              <div className="flex flex-col items-center pt-10 text-center">
                <div style={{ width: 72, height: 72 }}>
                  <RecordDisc size={72} image={s.ball.image} colors={s.modules.map((m) => m.color)} />
                </div>
                <div className="mt-4 text-[20px] font-semibold tracking-[-0.02em]">Orbit</div>
                <div className="mt-1 text-[12.5px] text-fg-3">桌面悬浮效率中枢 · Search / Life / Stash</div>
                <div className="mt-4 font-mono text-[11.5px] text-fg-4">
                  v{info?.version} · Electron {info?.electron} · {info?.helper ? '原生助手已就绪' : '原生助手不可用'}
                </div>
                <div className="mt-6 flex gap-2">
                  <Button size="sm" onClick={() => void invoke('plugins:open-guide')}>
                    插件开发文档
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void invoke('app:quit')}>
                    退出 Orbit
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

function ModuleCard({ m, bad, onChange }: { m: ModuleConfig; bad: boolean; onChange: (p: Partial<ModuleConfig>) => void }) {
  const DESC: Record<string, string> = {
    search: '启动应用、运行插件（翻译 / OCR / CyberChef / 计算 …）',
    life: 'Agent 对话、日记与工作记录、回顾、技能树',
    stash: '剪贴板历史、文件中转架、常用文本片段'
  }
  return (
    <div className={cn('flex items-center gap-3 rounded-[12px] bg-card px-4 py-3 hairline dark:bg-white/[.035]', !m.enabled && 'opacity-60')}>
      <IconPicker value={m.icon} color={m.color} onChange={(icon) => onChange({ icon })} />
      <label className="relative h-6 w-6 shrink-0 cursor-pointer overflow-hidden rounded-full hairline" style={{ background: m.color }} title="模块颜色">
        <input type="color" value={m.color} onChange={(e) => onChange({ color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <div className="min-w-0 flex-1">
        <Input value={m.name} onChange={(e) => onChange({ name: e.target.value })} className="h-7 w-[160px] font-medium" />
        <div className="mt-1 truncate text-[11.5px] text-fg-3">{DESC[m.id]}</div>
      </div>
      <ShortcutInput value={m.shortcut} error={bad} onChange={(shortcut) => onChange({ shortcut })} />
      <Switch checked={m.enabled} onChange={(enabled) => onChange({ enabled })} />
    </div>
  )
}

function AddLine({ placeholder, onAdd }: { placeholder: string; onAdd: (v: string) => void }) {
  const [v, setV] = useState('')
  return (
    <div className="flex items-center gap-2 py-2.5">
      <Input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} className="h-8 flex-1 font-mono text-[12.5px]" />
      <Button
        size="sm"
        icon={<Plus size={13} />}
        disabled={!v.trim()}
        onClick={() => {
          onAdd(v.trim())
          setV('')
        }}
      >
        添加
      </Button>
    </div>
  )
}

function SearchSection({ s, set, scBad }: { s: Settings; set: (fn: (d: Settings) => void) => void; scBad: (k: string) => boolean }) {
  const [plugins, setPlugins] = useState<{ id: string; name: string; icon: string; features: { code: string; explain: string }[] }[]>([])
  const [pick, setPick] = useState('')
  useEffect(() => void invoke('plugins:list').then(setPlugins), [])
  const options = plugins.flatMap((p) => p.features.map((f) => ({ value: `${p.id}/${f.code}`, label: `${p.name} · ${f.explain}`, icon: p.icon })))
  return (
    <>
      <Section title="搜索行为">
        <Rows>
          <Row label="失去焦点时隐藏">
            <Switch checked={s.search.hideOnBlur} onChange={(v) => set((d) => (d.search.hideOnBlur = v))} />
          </Row>
          <Row label="空输入时显示最近使用">
            <Switch checked={s.search.showRecent} onChange={(v) => set((d) => (d.search.showRecent = v))} />
          </Row>
          <Row label="保留上次输入" desc="在该时间内重新打开会保留上次的输入内容">
            <Select
              value={String(s.search.keepQuerySeconds)}
              onChange={(v) => set((d) => (d.search.keepQuerySeconds = Number(v)))}
              options={[
                { value: '0', label: '不保留' },
                { value: '30', label: '30 秒' },
                { value: '60', label: '60 秒' },
                { value: '300', label: '5 分钟' }
              ]}
            />
          </Row>
          <Row label="最多显示结果">
            <Select
              value={String(s.search.maxResults)}
              onChange={(v) => set((d) => (d.search.maxResults = Number(v)))}
              options={['20', '30', '50', '100'].map((x) => ({ value: x, label: `${x} 条` }))}
            />
          </Row>
        </Rows>
      </Section>
      <Section title="功能快捷键" desc="为任意插件功能绑定全局快捷键，按下即直接进入该功能（如截图 OCR、划词翻译）">
        <Rows>
          {s.featureHotkeys.map((h, i) => {
            const p = plugins.find((x) => x.id === h.pluginId)
            return (
              <Row
                key={h.pluginId + h.code}
                label={
                  <span className="flex items-center gap-2">
                    <Icon spec={p?.icon} size={18} />
                    {h.label || `${p?.name ?? h.pluginId} · ${h.code}`}
                  </span>
                }
              >
                <ShortcutInput value={h.shortcut} error={scBad(`feature:${h.pluginId}/${h.code}`)} onChange={(v) => set((d) => (d.featureHotkeys[i].shortcut = v))} />
                <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => set((d) => d.featureHotkeys.splice(i, 1))} />
              </Row>
            )
          })}
          <div className="flex items-center gap-2 py-2.5">
            <Keyboard size={15} className="text-fg-3" />
            <Select className="min-w-0 flex-1" value={pick} onChange={setPick} options={[{ value: '', label: '选择插件功能…' }, ...options]} />
            <Button
              size="sm"
              icon={<Plus size={13} />}
              disabled={!pick}
              onClick={() => {
                const [pluginId, code] = pick.split('/')
                const o = options.find((x) => x.value === pick)
                if (s.featureHotkeys.some((h) => h.pluginId === pluginId && h.code === code)) return toast('已存在', 'err')
                set((d) => d.featureHotkeys.push({ pluginId, code, shortcut: '', label: o?.label ?? code }))
                setPick('')
              }}
            >
              添加
            </Button>
          </div>
        </Rows>
      </Section>
    </>
  )
}

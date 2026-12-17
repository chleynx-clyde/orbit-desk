import { useEffect, useState } from 'react'
import { BookOpen, ChevronDown, FolderOpen, FolderPlus, Import, RefreshCw, Sparkles, Trash2, CircleAlert } from 'lucide-react'
import type { PluginInfo } from '@shared/types'
import { Button, Input, Modal, Switch, cn, toast } from '../../components/ui'
import { Icon } from '../../components/Icon'
import { errMsg, invoke, useIpc } from '../../lib/ipc'
import { Section } from './parts'

const SOURCE_LABEL = { builtin: '内置', user: '已安装', dev: '开发中' }

function cmdText(c: unknown): string {
  if (typeof c === 'string') return c
  const o = c as { type: string; label: string }
  return `${o.label}（${{ regex: '正则匹配', over: '任意文本', img: '图片', files: '文件' }[o.type] ?? o.type}）`
}

export default function Plugins() {
  const [list, setList] = useState<PluginInfo[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [scaffold, setScaffold] = useState(false)
  const [name, setName] = useState('')
  const load = (): void => void invoke<PluginInfo[]>('plugins:list').then(setList)
  useEffect(load, [])
  useIpc('plugins:changed', load)

  const groups = (['dev', 'user', 'builtin'] as const).map((src) => ({ src, items: list.filter((p) => p.source === src) })).filter((g) => g.items.length)

  return (
    <>
      <div className="mb-6 grid grid-cols-4 gap-2">
        {[
          {
            icon: Import,
            label: '导入插件',
            desc: '文件夹或 .zip',
            onClick: async () => {
              try {
                const r = await invoke<PluginInfo | null>('plugins:import')
                if (r) toast(`已导入「${r.name}」`)
              } catch (e) {
                toast(errMsg(e), 'err')
              }
            }
          },
          { icon: Sparkles, label: '新建插件', desc: '从模板生成', onClick: () => setScaffold(true) },
          {
            icon: FolderPlus,
            label: '开发目录',
            desc: '实时加载本地插件',
            onClick: async () => {
              try {
                const r = await invoke<PluginInfo | null>('plugins:add-dev')
                if (r) toast(`已加载开发插件「${r.name}」`)
              } catch (e) {
                toast(errMsg(e), 'err')
              }
            }
          },
          { icon: BookOpen, label: '开发文档', desc: '插件规则与 API', onClick: () => void invoke('plugins:open-guide') }
        ].map((a) => (
          <button key={a.label} onClick={a.onClick} className="flex flex-col items-start rounded-[12px] bg-card px-3.5 py-3 text-left hairline transition-colors hover:bg-hover dark:bg-white/[.035]">
            <a.icon size={17} className="text-accent" />
            <span className="mt-2 text-[12.5px] font-semibold text-fg">{a.label}</span>
            <span className="text-[11.5px] text-fg-3">{a.desc}</span>
          </button>
        ))}
      </div>

      {groups.map((g) => (
        <Section
          key={g.src}
          title={`${SOURCE_LABEL[g.src]}插件`}
          extra={
            g.src === 'builtin' ? (
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" icon={<RefreshCw size={12} />} onClick={async () => (await invoke('plugins:reload'), toast('已重新加载'))}>
                  重新加载
                </Button>
                <Button size="sm" variant="ghost" icon={<FolderOpen size={12} />} onClick={() => void invoke('plugins:open-dir')}>
                  插件目录
                </Button>
              </div>
            ) : undefined
          }
        >
          <div className="divide-y divide-line rounded-[12px] bg-card hairline dark:bg-white/[.035]">
            {g.items.map((p) => (
              <div key={p.id} className={cn(!p.enabled && 'opacity-60')}>
                <div className="flex items-center gap-3 px-4 py-3">
                  <Icon spec={p.icon} size={32} rounded={8} />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === p.id ? null : p.id)}>
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-semibold text-fg">{p.name}</span>
                      <span className="font-mono text-[10.5px] text-fg-4">v{p.version}</span>
                      {p.hasUI && <span className="rounded-[4px] bg-field px-1 text-[10px] text-fg-3">UI</span>}
                      {p.hasScript && <span className="rounded-[4px] bg-field px-1 text-[10px] text-fg-3">脚本</span>}
                      <ChevronDown size={13} className={cn('text-fg-4 transition-transform', open === p.id && 'rotate-180')} />
                    </div>
                    <div className="truncate text-[11.5px] text-fg-3">{p.error ? <span className="text-danger">{p.error}</span> : p.description}</div>
                  </button>
                  {p.source !== 'builtin' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 size={13} />}
                      title={p.source === 'dev' ? '移除开发目录（不会删除文件）' : '卸载'}
                      onClick={async () => {
                        if (!window.confirm(`${p.source === 'dev' ? '移除' : '卸载'}插件「${p.name}」？`)) return
                        await invoke('plugins:remove', p.id)
                      }}
                    />
                  )}
                  <Switch checked={p.enabled} onChange={(v) => void invoke('plugins:set-enabled', p.id, v)} />
                </div>
                {open === p.id && (
                  <div className="border-t border-line bg-field/50 px-4 py-3 anim-fade">
                    <div className="mb-2 flex items-center gap-3 text-[11.5px] text-fg-3">
                      <span>ID：<span className="font-mono">{p.id}</span></span>
                      {p.author && <span>作者：{p.author}</span>}
                      <button className="ml-auto flex items-center gap-1 hover:text-fg" onClick={() => void invoke('plugins:open-dir', p.dir)}>
                        <FolderOpen size={12} /> 打开目录
                      </button>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {p.features.map((f) => (
                        <div key={f.code} className="flex items-start gap-2 text-[12px]">
                          <Icon spec={f.icon ?? p.icon} size={16} rounded={4} />
                          <div className="min-w-0">
                            <span className="font-medium text-fg">{f.explain}</span>
                            <span className="ml-1.5 text-fg-4">{f.mode ?? 'ui'}</span>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {f.cmds.map((c, i) => (
                                <span key={i} className="rounded-[5px] bg-card px-1.5 py-px text-[11px] text-fg-2 hairline dark:bg-white/[.06]">
                                  {cmdText(c)}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Section>
      ))}
      {list.some((p) => p.error) && (
        <div className="flex items-center gap-1.5 px-1 text-[12px] text-danger">
          <CircleAlert size={13} /> 部分插件加载失败，展开查看原因
        </div>
      )}

      <Modal
        open={scaffold}
        onClose={() => setScaffold(false)}
        title="新建插件"
        width={420}
        footer={
          <>
            <Button onClick={() => setScaffold(false)}>取消</Button>
            <Button
              variant="primary"
              disabled={!name.trim()}
              onClick={async () => {
                try {
                  await invoke('plugins:scaffold', name.trim())
                  toast('已生成插件模板并打开目录')
                  setScaffold(false)
                  setName('')
                } catch (e) {
                  toast(errMsg(e), 'err')
                }
              }}
            >
              生成
            </Button>
          </>
        }
      >
        <div className="text-[12.5px] leading-relaxed text-fg-3">
          会在用户插件目录生成包含 <code className="font-mono">plugin.json</code>、<code className="font-mono">index.html</code>、<code className="font-mono">script.js</code> 的模板，修改后点击「重新加载」即可生效。
        </div>
        <Input autoFocus className="mt-3" value={name} onChange={(e) => setName(e.target.value)} placeholder="插件名称，如：我的工具箱" />
      </Modal>
    </>
  )
}

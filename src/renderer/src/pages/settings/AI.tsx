import { useState } from 'react'
import { Check, Copy, Eye, EyeOff, Plus, RefreshCw, Trash2, Zap, RotateCcw } from 'lucide-react'
import type { Agent, AIProvider } from '@shared/types'
import { BUILTIN_AGENTS, PROVIDER_PRESETS } from '@shared/defaults'
import { uid } from '@shared/utils'
import { Button, Input, Select, Slider, Switch, Textarea, cn, toast } from '../../components/ui'
import { errMsg, invoke, useSettings } from '../../lib/ipc'
import { Row, Rows, Section } from './parts'

export function Providers() {
  const [s, update] = useSettings()
  const [sel, setSel] = useState<string | null>(null)
  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [preset, setPreset] = useState('0')
  if (!s) return null
  const providers = s.ai.providers
  const cur = providers.find((p) => p.id === (sel ?? s.ai.defaultProviderId)) ?? providers[0]

  const patch = (id: string, p: Partial<AIProvider>): void =>
    void update((d) => {
      Object.assign(d.ai.providers.find((x) => x.id === id)!, p)
      return d
    })

  const add = (): void => {
    const pr = PROVIDER_PRESETS[Number(preset)]
    const np: AIProvider = { id: uid('p_'), apiKey: '', ...pr, models: [...pr.models] }
    void update((d) => {
      d.ai.providers.push(np)
      if (!d.ai.defaultProviderId) d.ai.defaultProviderId = np.id
      return d
    })
    setSel(np.id)
  }

  return (
    <>
      <Section title="模型服务" desc="兼容 OpenAI 接口的任意服务：DeepSeek、通义千问、Kimi、智谱、硅基流动、OpenRouter、本地 Ollama 等">
        <div className="flex gap-2">
          <Select className="flex-1" value={preset} onChange={setPreset} options={PROVIDER_PRESETS.map((p, i) => ({ value: String(i), label: p.name }))} />
          <Button variant="primary" icon={<Plus size={14} />} onClick={add}>
            添加服务
          </Button>
        </div>
      </Section>

      {providers.length > 0 && (
        <div className="flex gap-4">
          <div className="flex w-[180px] shrink-0 flex-col gap-0.5">
            {providers.map((p) => (
              <button
                key={p.id}
                onClick={() => setSel(p.id)}
                className={cn('flex items-center gap-2 rounded-[9px] px-3 py-2 text-left', cur?.id === p.id ? 'bg-sel' : 'hover:bg-hover')}
              >
                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', p.apiKey || p.baseURL.includes('localhost') ? 'bg-ok' : 'bg-fg-4')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium text-fg">{p.name}</span>
                  <span className="block truncate text-[11px] text-fg-3">{p.defaultModel || '未选择模型'}</span>
                </span>
                {s.ai.defaultProviderId === p.id && <Check size={13} className="shrink-0 text-accent" />}
              </button>
            ))}
          </div>
          {cur && (
            <div className="min-w-0 flex-1">
              <Rows>
                <Row label="名称">
                  <Input className="w-[260px]" value={cur.name} onChange={(e) => patch(cur.id, { name: e.target.value })} />
                </Row>
                <Row label="Base URL" desc="通常以 /v1 结尾">
                  <Input className="w-[260px] font-mono text-[12px]" value={cur.baseURL} onChange={(e) => patch(cur.id, { baseURL: e.target.value.trim() })} placeholder="https://api.example.com/v1" />
                </Row>
                <Row label="API Key" desc="仅保存在本机">
                  <div className="relative">
                    <Input
                      className="w-[260px] pr-8 font-mono text-[12px]"
                      type={showKey ? 'text' : 'password'}
                      value={cur.apiKey}
                      onChange={(e) => patch(cur.id, { apiKey: e.target.value.trim() })}
                      placeholder="sk-..."
                    />
                    <button className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-4 hover:text-fg" onClick={() => setShowKey((x) => !x)}>
                      {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </Row>
                <Row label="默认模型">
                  <Input
                    className="w-[200px] font-mono text-[12px]"
                    list={`models-${cur.id}`}
                    value={cur.defaultModel}
                    onChange={(e) => patch(cur.id, { defaultModel: e.target.value.trim() })}
                    placeholder="模型 ID"
                  />
                  <datalist id={`models-${cur.id}`}>
                    {cur.models.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={fetching}
                    icon={<RefreshCw size={12} />}
                    title="从服务端获取模型列表"
                    onClick={async () => {
                      setFetching(true)
                      try {
                        const models = await invoke<string[]>('ai:list-models', cur)
                        patch(cur.id, { models, defaultModel: cur.defaultModel || models[0] || '' })
                        toast(`获取到 ${models.length} 个模型`)
                      } catch (e) {
                        toast(errMsg(e), 'err')
                      } finally {
                        setFetching(false)
                      }
                    }}
                  />
                </Row>
                <Row label="设为默认服务" desc="Agent 未单独指定时使用；插件中的 AI 能力也使用它">
                  <Switch
                    checked={s.ai.defaultProviderId === cur.id}
                    onChange={(v) =>
                      v &&
                      void update((d) => {
                        d.ai.defaultProviderId = cur.id
                        return d
                      })
                    }
                  />
                </Row>
              </Rows>
              <div className="mt-3 flex gap-2">
                <Button
                  variant="primary"
                  icon={<Zap size={13} />}
                  loading={testing}
                  disabled={!cur.defaultModel}
                  onClick={async () => {
                    setTesting(true)
                    try {
                      const r = await invoke<string>('ai:test', cur, cur.defaultModel)
                      toast(`连接成功：${r.slice(0, 40)}`)
                    } catch (e) {
                      toast(errMsg(e), 'err')
                    } finally {
                      setTesting(false)
                    }
                  }}
                >
                  测试连接
                </Button>
                <div className="flex-1" />
                <Button
                  variant="danger"
                  icon={<Trash2 size={13} />}
                  onClick={() => {
                    if (!window.confirm(`删除「${cur.name}」？`)) return
                    void update((d) => {
                      d.ai.providers = d.ai.providers.filter((x) => x.id !== cur.id)
                      if (d.ai.defaultProviderId === cur.id) d.ai.defaultProviderId = d.ai.providers[0]?.id ?? ''
                      return d
                    })
                    setSel(null)
                  }}
                >
                  删除
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      {!providers.length && (
        <div className="rounded-[12px] border border-dashed border-line-2 px-6 py-8 text-center text-[12.5px] leading-relaxed text-fg-3">
          还没有模型服务。选择一个预设并添加，填入 API Key 即可。
          <br />
          配置后 Life 的 Agent 对话、回顾生成、技能提炼与 AI 整理，以及插件中的 AI 功能就能使用了。
        </div>
      )}
    </>
  )
}

export function Agents() {
  const [s, update] = useSettings()
  const [sel, setSel] = useState<string | null>(null)
  if (!s) return null
  const agents = s.ai.agents
  const cur = agents.find((a) => a.id === sel) ?? agents[0]
  const provider = s.ai.providers.find((p) => p.id === cur?.providerId)

  const patch = (p: Partial<Agent>): void =>
    void update((d) => {
      Object.assign(d.ai.agents.find((x) => x.id === cur.id)!, p)
      return d
    })

  const create = (base?: Agent): void => {
    const a: Agent = base
      ? { ...structuredClone(base), id: uid('agent-'), name: `${base.name} 副本`, builtin: false }
      : {
          id: uid('agent-'),
          name: '新 Agent',
          avatar: '🤖',
          description: '',
          systemPrompt: '你是我的私人助理。',
          providerId: '',
          model: '',
          temperature: 0.7,
          tools: { readRecords: true, writeRecords: false, skills: false, reviews: false },
          contextDays: 0
        }
    void update((d) => {
      d.ai.agents.push(a)
      return d
    })
    setSel(a.id)
  }

  return (
    <>
      <Section title="Agent" desc="每个 Agent 有独立的人设、模型与工具权限。Life 对话中可随时切换。">
        <div className="flex gap-4">
          <div className="flex w-[180px] shrink-0 flex-col gap-0.5">
            {agents.map((a) => (
              <button key={a.id} onClick={() => setSel(a.id)} className={cn('flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-left', cur?.id === a.id ? 'bg-sel' : 'hover:bg-hover')}>
                <span className="text-[17px] leading-none">{a.avatar}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium text-fg">{a.name}</span>
                  <span className="block truncate text-[11px] text-fg-3">{a.builtin ? '内置' : '自定义'}</span>
                </span>
                {s.ai.defaultAgentId === a.id && <Check size={13} className="shrink-0 text-accent" />}
              </button>
            ))}
            <Button className="mt-1" size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => create()}>
              新建 Agent
            </Button>
          </div>
          {cur && (
            <div className="min-w-0 flex-1">
              <Rows>
                <Row label="头像与名称">
                  <Input className="w-[52px] text-center text-[16px]" value={cur.avatar} onChange={(e) => patch({ avatar: e.target.value })} />
                  <Input className="w-[200px]" value={cur.name} onChange={(e) => patch({ name: e.target.value })} />
                </Row>
                <Row label="简介">
                  <Input className="w-[260px]" value={cur.description} onChange={(e) => patch({ description: e.target.value })} />
                </Row>
                <Row label="模型服务" desc="留空则使用默认服务">
                  <Select
                    value={cur.providerId}
                    onChange={(v) => patch({ providerId: v, model: '' })}
                    options={[{ value: '', label: '默认服务' }, ...s.ai.providers.map((p) => ({ value: p.id, label: p.name }))]}
                  />
                  <Input
                    className="w-[150px] font-mono text-[12px]"
                    list="agent-models"
                    value={cur.model}
                    onChange={(e) => patch({ model: e.target.value.trim() })}
                    placeholder="默认模型"
                  />
                  <datalist id="agent-models">
                    {(provider ?? s.ai.providers.find((p) => p.id === s.ai.defaultProviderId))?.models.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </Row>
                <Row label="温度" desc="越低越严谨，越高越发散">
                  <div className="w-[200px]">
                    <Slider value={cur.temperature} min={0} max={1.5} step={0.1} onChange={(v) => patch({ temperature: Math.round(v * 10) / 10 })} />
                  </div>
                </Row>
                <Row label="自动参考近期记录" desc="对话时把最近 N 天的记录摘要放进上下文">
                  <Select
                    value={String(cur.contextDays)}
                    onChange={(v) => patch({ contextDays: Number(v) })}
                    options={[
                      { value: '0', label: '不参考' },
                      { value: '1', label: '今天' },
                      { value: '3', label: '近 3 天' },
                      { value: '7', label: '近 7 天' },
                      { value: '30', label: '近 30 天' }
                    ]}
                  />
                </Row>
              </Rows>

              <div className="mb-2 mt-5 px-1 text-[12px] font-semibold text-fg-2">工具权限</div>
              <Rows>
                {(
                  [
                    ['readRecords', '读取记录', '检索与阅读你的日记、工作、学习记录'],
                    ['writeRecords', '写入记录', '新建或更新记录（如把对话整理成日记）'],
                    ['skills', '技能树', '查看并更新技能点与等级'],
                    ['reviews', '保存回顾', '把生成的日报 / 周报保存到回顾']
                  ] as const
                ).map(([k, l, d]) => (
                  <Row key={k} label={l} desc={d}>
                    <Switch checked={cur.tools[k]} onChange={(v) => patch({ tools: { ...cur.tools, [k]: v } })} />
                  </Row>
                ))}
              </Rows>

              <div className="mb-2 mt-5 flex items-center justify-between px-1">
                <span className="text-[12px] font-semibold text-fg-2">系统提示词</span>
                {cur.builtin && (
                  <button
                    className="flex items-center gap-1 text-[11.5px] text-fg-3 hover:text-fg"
                    onClick={() => {
                      const b = BUILTIN_AGENTS.find((x) => x.id === cur.id)
                      if (b) patch({ systemPrompt: b.systemPrompt })
                    }}
                  >
                    <RotateCcw size={11} /> 恢复默认
                  </button>
                )}
              </div>
              <Textarea rows={10} className="font-mono text-[12.5px] leading-relaxed" value={cur.systemPrompt} onChange={(e) => patch({ systemPrompt: e.target.value })} />

              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  disabled={s.ai.defaultAgentId === cur.id}
                  onClick={() =>
                    void update((d) => {
                      d.ai.defaultAgentId = cur.id
                      return d
                    })
                  }
                >
                  设为默认
                </Button>
                <Button size="sm" icon={<Copy size={12} />} onClick={() => create(cur)}>
                  复制
                </Button>
                <div className="flex-1" />
                {!cur.builtin && (
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<Trash2 size={12} />}
                    onClick={() => {
                      if (!window.confirm(`删除 Agent「${cur.name}」？`)) return
                      void update((d) => {
                        d.ai.agents = d.ai.agents.filter((x) => x.id !== cur.id)
                        if (d.ai.defaultAgentId === cur.id) d.ai.defaultAgentId = d.ai.agents[0]?.id ?? ''
                        return d
                      })
                      setSel(null)
                    }}
                  >
                    删除
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </Section>
    </>
  )
}

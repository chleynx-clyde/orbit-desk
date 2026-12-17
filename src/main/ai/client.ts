import type { AIProvider } from '@shared/types'
import { getSettings } from '../settings'

export interface OAMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: OAToolCall[]
  tool_call_id?: string
  name?: string
}

export interface OAToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export interface OATool {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export interface ChatRequest {
  provider: AIProvider
  model: string
  messages: OAMessage[]
  tools?: OATool[]
  temperature?: number
  signal?: AbortSignal
  jsonMode?: boolean
}

export type StreamChunk =
  | { type: 'delta'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'tool_calls'; calls: OAToolCall[] }
  | { type: 'finish'; reason: string }

export class AIConfigError extends Error {}

/** 根据 providerId / model 解析出可用的服务配置 */
export function resolveModel(providerId?: string, model?: string): { provider: AIProvider; model: string } {
  const s = getSettings()
  const providers = s.ai.providers.filter((p) => p.baseURL)
  let provider =
    providers.find((p) => p.id === providerId) ??
    providers.find((p) => p.id === s.ai.defaultProviderId) ??
    providers[0]
  if (!provider) {
    throw new AIConfigError('还没有配置 AI 模型服务。请到「设置 → AI 模型」添加一个 OpenAI 兼容的服务（如 DeepSeek / 通义 / Ollama）。')
  }
  // 若 agent 指定了 provider 但该 provider 已不存在，回退默认
  if (providerId && provider.id !== providerId) provider = provider
  const m = model || provider.defaultModel || provider.models[0]
  if (!m) throw new AIConfigError(`模型服务「${provider.name}」没有设置默认模型。`)
  return { provider, model: m }
}

function endpoint(base: string, path: string): string {
  return base.replace(/\/+$/, '') + path
}

function headers(p: AIProvider): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (p.apiKey) h['Authorization'] = `Bearer ${p.apiKey}`
  if (p.baseURL.includes('openrouter.ai')) {
    h['HTTP-Referer'] = 'https://github.com/chleynx/orbit'
    h['X-Title'] = 'Orbit'
  }
  return h
}

export async function* streamChat(req: ChatRequest): AsyncGenerator<StreamChunk> {
  const body: Record<string, unknown> = {
    model: req.model,
    messages: req.messages,
    stream: true
  }
  if (req.temperature !== undefined) body.temperature = req.temperature
  if (req.tools?.length) body.tools = req.tools
  if (req.jsonMode) body.response_format = { type: 'json_object' }

  const res = await fetch(endpoint(req.provider.baseURL, '/chat/completions'), {
    method: 'POST',
    headers: headers(req.provider),
    body: JSON.stringify(body),
    signal: req.signal
  })
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '')
    throw new Error(`模型服务返回 HTTP ${res.status}：${text.slice(0, 400)}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  const calls: OAToolCall[] = []
  let finish = ''

  const handleData = function* (data: string): Generator<StreamChunk> {
    if (data === '[DONE]') return
    let json: any
    try {
      json = JSON.parse(data)
    } catch {
      return
    }
    if (json.error) throw new Error(json.error.message || JSON.stringify(json.error))
    const choice = json.choices?.[0]
    if (!choice) return
    const d = choice.delta ?? choice.message ?? {}
    const reasoning = d.reasoning_content ?? d.reasoning
    if (reasoning) yield { type: 'reasoning', text: reasoning }
    if (d.content) yield { type: 'delta', text: d.content }
    if (Array.isArray(d.tool_calls)) {
      for (const tc of d.tool_calls) {
        const i = tc.index ?? calls.length
        if (!calls[i]) calls[i] = { id: tc.id || `call_${i}_${Date.now()}`, type: 'function', function: { name: '', arguments: '' } }
        if (tc.id) calls[i].id = tc.id
        if (tc.function?.name) calls[i].function.name += tc.function.name
        if (tc.function?.arguments) calls[i].function.arguments += tc.function.arguments
      }
    }
    if (choice.finish_reason) finish = choice.finish_reason
  }

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let idx: number
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim()
      buf = buf.slice(idx + 1)
      if (!line.startsWith('data:')) continue
      yield* handleData(line.slice(5).trim())
    }
  }
  if (buf.trim().startsWith('data:')) yield* handleData(buf.trim().slice(5).trim())

  const valid = calls.filter((c) => c && c.function.name)
  if (valid.length) yield { type: 'tool_calls', calls: valid }
  yield { type: 'finish', reason: finish || (valid.length ? 'tool_calls' : 'stop') }
}

/** 一次性对话：返回完整文本 */
export async function chatOnce(
  req: Omit<ChatRequest, 'tools'>,
  onDelta?: (t: string) => void
): Promise<string> {
  let out = ''
  for await (const c of streamChat(req)) {
    if (c.type === 'delta') {
      out += c.text
      onDelta?.(c.text)
    }
  }
  return out
}

export async function listModels(p: AIProvider): Promise<string[]> {
  const res = await fetch(endpoint(p.baseURL, '/models'), { headers: headers(p) })
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const json: any = await res.json()
  const list: any[] = json.data ?? json.models ?? []
  return list.map((m) => (typeof m === 'string' ? m : m.id ?? m.name)).filter(Boolean).sort()
}

export async function testProvider(p: AIProvider, model: string): Promise<string> {
  const text = await chatOnce({
    provider: p,
    model,
    messages: [{ role: 'user', content: '用一句话回复：你好，连接测试成功。' }],
    temperature: 0
  })
  return text.trim()
}

/** 从模型输出中稳健地解析 JSON */
export function parseJsonLoose<T = unknown>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const raw = fenced ? fenced[1] : text
  const start = raw.search(/[[{]/)
  if (start < 0) throw new Error('模型没有返回 JSON')
  const open = raw[start]
  const close = open === '{' ? '}' : ']'
  const end = raw.lastIndexOf(close)
  return JSON.parse(raw.slice(start, end + 1)) as T
}

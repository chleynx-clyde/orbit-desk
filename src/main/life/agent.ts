import type { Agent, ChatAttachment, ChatMessage, ReviewKind, ToolCallInfo } from '@shared/types'
import { toDateStr, truncate, uid, weekdayLabel, addDays, pad2 } from '@shared/utils'
import { RECORD_TYPES } from '@shared/defaults'
import { chatOnce, parseJsonLoose, resolveModel, streamChat, type OAMessage } from '../ai/client'
import { executeTool, toolsFor } from '../ai/tools'
import { getSettings } from '../settings'
import { broadcast } from '../paths'
import * as store from './store'

const running = new Map<string, AbortController>()

function nowLine(): string {
  const d = new Date()
  const ds = toDateStr(d)
  return `${ds}（${weekdayLabel(ds)}）${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function typeLabel(t: string): string {
  return RECORD_TYPES.find((x) => x.id === t)?.label ?? t
}

export function getAgent(id?: string): Agent {
  const s = getSettings()
  return s.ai.agents.find((a) => a.id === id) ?? s.ai.agents.find((a) => a.id === s.ai.defaultAgentId) ?? s.ai.agents[0]
}

function buildSystemPrompt(agent: Agent): string {
  const parts = [agent.systemPrompt.trim(), '', `当前时间：${nowLine()}。`]
  const anyTool = Object.values(agent.tools).some(Boolean)
  if (anyTool) {
    parts.push(
      '你可以调用工具读写用户在 Orbit Life 中的数据。记录类型：diary 日记 / work 工作 / learn 学习 / life 生活 / idea 灵感。',
      '需要事实时先检索，不要凭空编造；保存或修改数据后，用一句话告诉用户你做了什么。'
    )
  }
  if (agent.contextDays > 0) {
    const from = addDays(toDateStr(), -(agent.contextDays - 1))
    const recent = store.listRecords({ from, limit: 80 })
    if (recent.length) {
      parts.push('', `以下是用户最近 ${agent.contextDays} 天的记录摘要（供参考）：`)
      for (const r of recent) {
        parts.push(`- ${r.date} [${typeLabel(r.type)}] ${r.title || '(无标题)'}：${truncate(r.content.replace(/\s+/g, ' '), 120)}  (id=${r.id})`)
      }
    }
  }
  return parts.join('\n')
}

function attachmentsText(atts?: ChatAttachment[]): string {
  if (!atts?.length) return ''
  return '\n\n' + atts.map((a) => `【附件：${a.name}】\n${a.text}`).join('\n\n')
}

function historyToOA(messages: ChatMessage[]): OAMessage[] {
  const out: OAMessage[] = []
  for (const m of messages) {
    if (m.role === 'user') {
      out.push({ role: 'user', content: m.content + attachmentsText(m.attachments) })
    } else {
      if (!m.content && !m.toolCalls?.length) continue
      let content = m.content
      if (m.toolCalls?.length) {
        const summary = m.toolCalls.map((t) => `${t.name} → ${truncate(t.result ?? '', 160)}`).join('；')
        content = `（本轮已调用工具：${summary}）\n\n${content}`
      }
      out.push({ role: 'assistant', content })
    }
  }
  return out
}

function emit(e: Record<string, unknown>): void {
  broadcast('life:chat-event', e)
}

export async function runConversation(conversationId: string): Promise<void> {
  const conv = store.getConversation(conversationId)
  if (!conv) throw new Error('对话不存在')
  stopConversation(conversationId)
  const agent = getAgent(conv.agentId)
  const ac = new AbortController()
  running.set(conversationId, ac)

  const msg: ChatMessage = { id: uid('m_'), role: 'assistant', content: '', toolCalls: [], createdAt: Date.now() }
  conv.messages.push(msg)
  store.updateConversation(conversationId, { messages: conv.messages })
  emit({ conversationId, messageId: msg.id, type: 'start' })

  try {
    const { provider, model } = resolveModel(agent.providerId, agent.model)
    const tools = toolsFor(agent.tools)
    const messages: OAMessage[] = [
      { role: 'system', content: buildSystemPrompt(agent) },
      ...historyToOA(conv.messages.slice(0, -1))
    ]
    for (let round = 0; round < 8; round++) {
      let text = ''
      let calls: { id: string; function: { name: string; arguments: string } }[] = []
      for await (const c of streamChat({ provider, model, messages, tools, temperature: agent.temperature, signal: ac.signal })) {
        if (c.type === 'delta') {
          text += c.text
          msg.content += c.text
          emit({ conversationId, messageId: msg.id, type: 'delta', content: c.text })
        } else if (c.type === 'reasoning') {
          msg.reasoning = (msg.reasoning ?? '') + c.text
          emit({ conversationId, messageId: msg.id, type: 'reasoning', content: c.text })
        } else if (c.type === 'tool_calls') {
          calls = c.calls
        }
      }
      if (!calls.length) break
      messages.push({ role: 'assistant', content: text || null, tool_calls: calls.map((c) => ({ ...c, type: 'function' as const })) })
      for (const call of calls) {
        const info: ToolCallInfo = { id: call.id, name: call.function.name, arguments: call.function.arguments, status: 'running' }
        msg.toolCalls!.push(info)
        emit({ conversationId, messageId: msg.id, type: 'tool-start', tool: info })
        let result: unknown
        try {
          result = executeTool(call.function.name, call.function.arguments, agent.tools)
          info.status = (result as any)?.error ? 'error' : 'done'
        } catch (e) {
          result = { error: String(e) }
          info.status = 'error'
        }
        info.result = JSON.stringify(result)
        emit({ conversationId, messageId: msg.id, type: 'tool-end', tool: info })
        messages.push({ role: 'tool', tool_call_id: call.id, content: info.result })
      }
      if (text && !msg.content.endsWith('\n')) msg.content += '\n\n'
    }
    msg.content = msg.content.trim()
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      msg.content = msg.content.trim()
    } else {
      msg.error = e?.message ?? String(e)
      emit({ conversationId, messageId: msg.id, type: 'error', error: msg.error })
    }
  } finally {
    running.delete(conversationId)
    const firstUser = conv.messages.find((m) => m.role === 'user')
    const patch: any = { messages: conv.messages }
    if (conv.title === '新对话' && firstUser) patch.title = truncate(firstUser.content.replace(/\s+/g, ' '), 24) || '新对话'
    store.updateConversation(conversationId, patch)
    emit({ conversationId, messageId: msg.id, type: 'done' })
  }
}

export function stopConversation(id: string): void {
  running.get(id)?.abort()
  running.delete(id)
}

export function isRunning(id: string): boolean {
  return running.has(id)
}

export async function sendMessage(conversationId: string, content: string, attachments?: ChatAttachment[]): Promise<void> {
  const conv = store.getConversation(conversationId)
  if (!conv) throw new Error('对话不存在')
  conv.messages.push({ id: uid('m_'), role: 'user', content, attachments, createdAt: Date.now() })
  store.updateConversation(conversationId, { messages: conv.messages })
  void runConversation(conversationId)
}

/** 编辑消息：用户消息可选择从此处重新生成 */
export async function editMessage(conversationId: string, messageId: string, content: string, regenerate: boolean): Promise<void> {
  const conv = store.getConversation(conversationId)
  if (!conv) return
  const idx = conv.messages.findIndex((m) => m.id === messageId)
  if (idx < 0) return
  const m = conv.messages[idx]
  m.content = content
  m.editedAt = Date.now()
  if (regenerate && m.role === 'user') {
    conv.messages = conv.messages.slice(0, idx + 1)
    store.updateConversation(conversationId, { messages: conv.messages })
    void runConversation(conversationId)
  } else {
    store.updateConversation(conversationId, { messages: conv.messages })
  }
}

export async function regenerate(conversationId: string, messageId: string): Promise<void> {
  const conv = store.getConversation(conversationId)
  if (!conv) return
  const idx = conv.messages.findIndex((m) => m.id === messageId)
  if (idx < 0) return
  conv.messages = conv.messages.slice(0, idx)
  store.updateConversation(conversationId, { messages: conv.messages })
  void runConversation(conversationId)
}

export function deleteMessage(conversationId: string, messageId: string): void {
  const conv = store.getConversation(conversationId)
  if (!conv) return
  store.updateConversation(conversationId, { messages: conv.messages.filter((m) => m.id !== messageId) })
}

// ---------------- 一句话整理 ----------------

export async function organize(text: string): Promise<{ type: string; title: string; tags: string[]; content: string; date: string; mood?: number }> {
  const { provider, model } = resolveModel()
  const out = await chatOnce({
    provider,
    model,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content: [
          `你是记录整理助手。今天是 ${nowLine()}。把用户输入整理为一条结构化记录，只输出 JSON，不要解释。`,
          '格式：{"type":"diary|work|learn|life|idea","title":"不超过20字","tags":["≤4个"],"content":"整理后的 Markdown，保留事实与语气，不编造","date":"YYYY-MM-DD，若提到昨天/前天等按今天推算","mood":1-5或null}',
          '分类规则：工作任务/会议/项目→work；看书/课程/技术学习→learn；感受/心情/一天回顾→diary；吃喝玩乐/家务/健康→life；想法/点子→idea。'
        ].join('\n')
      },
      { role: 'user', content: text }
    ]
  })
  const j = parseJsonLoose<any>(out)
  return {
    type: ['diary', 'work', 'learn', 'life', 'idea'].includes(j.type) ? j.type : 'life',
    title: String(j.title ?? '').slice(0, 40),
    tags: Array.isArray(j.tags) ? j.tags.slice(0, 6).map(String) : [],
    content: String(j.content ?? text),
    date: /^\d{4}-\d{2}-\d{2}$/.test(j.date) ? j.date : toDateStr(),
    mood: typeof j.mood === 'number' ? j.mood : undefined
  }
}

// ---------------- 回顾生成 ----------------

const REVIEW_TEMPLATES: Record<ReviewKind, string> = {
  daily: '## 今日概览\n## 完成事项\n## 进行中 / 阻塞\n## 思考与收获\n## 明日计划\n## 状态与心情',
  weekly: '## 本周亮点\n## 工作成果（按项目/主题归类）\n## 学习与成长\n## 问题与风险\n## 下周计划\n## 生活与状态',
  monthly: '## 月度总结（3 句话）\n## 关键成果\n## 能力成长与技能点\n## 数据概览（各类记录数量）\n## 反思：做得好 / 待改进\n## 下月目标',
  custom: '## 概览\n## 主要内容\n## 收获与问题\n## 后续行动'
}

const gens = new Map<string, AbortController>()

export async function generateReview(
  genId: string,
  opts: { kind: ReviewKind; from: string; to: string; instructions?: string }
): Promise<string> {
  const records = store.listRecords({ from: opts.from, to: opts.to }).reverse()
  const ac = new AbortController()
  gens.set(genId, ac)
  try {
    const { provider, model } = resolveModel()
    const body = records.length
      ? records
          .map((r) => `### ${r.date} [${typeLabel(r.type)}] ${r.title}\n${truncate(r.content, 1500)}${r.tags.length ? `\n标签：${r.tags.join(', ')}` : ''}`)
          .join('\n\n')
      : '（该时间段没有记录）'
    const text = await chatOnce(
      {
        provider,
        model,
        temperature: 0.5,
        signal: ac.signal,
        messages: [
          {
            role: 'system',
            content: `你是用户的个人复盘助手。基于用户在 ${opts.from} 至 ${opts.to} 的记录，生成一份中文 Markdown 回顾。只依据记录中的事实，不编造；内容精炼，有洞察。参考结构：\n${REVIEW_TEMPLATES[opts.kind]}${opts.instructions ? `\n用户额外要求：${opts.instructions}` : ''}`
          },
          { role: 'user', content: body }
        ]
      },
      (d) => broadcast('life:gen-event', { genId, type: 'delta', content: d })
    )
    broadcast('life:gen-event', { genId, type: 'done' })
    return text
  } catch (e: any) {
    broadcast('life:gen-event', { genId, type: 'error', error: e?.message ?? String(e) })
    throw e
  } finally {
    gens.delete(genId)
  }
}

export function stopGeneration(genId: string): void {
  gens.get(genId)?.abort()
}

// ---------------- 技能提炼 ----------------

export async function extractSkills(opts: { from?: string; to?: string }): Promise<{ name: string; level: number; isNew: boolean }[]> {
  const records = store.listRecords({ type: ['work', 'learn', 'idea'], from: opts.from, to: opts.to, limit: 200 })
  if (!records.length) throw new Error('所选时间段内没有工作/学习记录可供分析')
  const existing = store.listSkills()
  const { provider, model } = resolveModel()
  const out = await chatOnce({
    provider,
    model,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content: [
          '你是职业成长教练。根据用户的工作与学习记录，提炼其展现出的技能点（硬技能与软技能），评估等级 1-5（1 入门、2 了解、3 熟练、4 精通、5 专家），等级要保守、有依据。',
          '若已有同名技能，结合新证据给出更新后的等级。只输出 JSON：{"skills":[{"name":"","category":"","level":3,"note":"一句话依据","evidence":["记录id"]}]}，最多 20 个。'
        ].join('\n')
      },
      {
        role: 'user',
        content: `已有技能：${existing.map((s) => `${s.name}(${s.category},L${s.level})`).join('、') || '无'}\n\n记录：\n${records
          .map((r) => `- id=${r.id} ${r.date} [${typeLabel(r.type)}] ${r.title}：${truncate(r.content.replace(/\s+/g, ' '), 300)}`)
          .join('\n')}`
      }
    ]
  })
  const j = parseJsonLoose<any>(out)
  const list: any[] = Array.isArray(j) ? j : j.skills ?? []
  const result: { name: string; level: number; isNew: boolean }[] = []
  for (const s of list) {
    if (!s?.name) continue
    const isNew = !existing.find((e) => e.name.toLowerCase() === String(s.name).toLowerCase())
    const saved = store.saveSkill({
      name: String(s.name),
      category: s.category ? String(s.category) : undefined,
      level: Number(s.level) || 1,
      note: s.note ? String(s.note) : undefined,
      evidence: Array.isArray(s.evidence) ? s.evidence.map(String) : []
    })
    result.push({ name: saved.name, level: saved.level, isNew })
  }
  return result
}

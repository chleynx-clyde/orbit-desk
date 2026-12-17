import { join } from 'path'
import type { Conversation, LifeRecord, RecordType, Review, Skill } from '@shared/types'
import { uid, toDateStr } from '@shared/utils'
import { JsonStore } from '../store'
import { broadcast, paths } from '../paths'

interface LifeData {
  records: LifeRecord[]
  skills: Skill[]
  reviews: Review[]
}
interface ChatData {
  conversations: Conversation[]
}

let life: JsonStore<LifeData>
let chats: JsonStore<ChatData>

export function initLifeStore(): void {
  life = new JsonStore<LifeData>(join(paths.data, 'life.json'), () => ({ records: [], skills: [], reviews: [] }))
  chats = new JsonStore<ChatData>(join(paths.data, 'chats.json'), () => ({ conversations: [] }))
}

function changed(kind: 'records' | 'skills' | 'reviews' | 'chats'): void {
  broadcast('life:changed', kind)
}

// ---------------- 记录 ----------------

export interface RecordFilter {
  type?: RecordType | RecordType[]
  from?: string
  to?: string
  tag?: string
  query?: string
  limit?: number
}

export function listRecords(f: RecordFilter = {}): LifeRecord[] {
  const types = f.type ? (Array.isArray(f.type) ? f.type : [f.type]) : null
  const q = f.query?.trim().toLowerCase()
  let list = life.data.records.filter((r) => {
    if (types && !types.includes(r.type)) return false
    if (f.from && r.date < f.from) return false
    if (f.to && r.date > f.to) return false
    if (f.tag && !r.tags.includes(f.tag)) return false
    if (q) {
      const hay = `${r.title}\n${r.content}\n${r.tags.join(' ')}`.toLowerCase()
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false
    }
    return true
  })
  list = list.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))
  return f.limit ? list.slice(0, f.limit) : list
}

export function getRecord(id: string): LifeRecord | undefined {
  return life.data.records.find((r) => r.id === id)
}

export function saveRecord(
  input: Partial<LifeRecord> & { snapshot?: boolean },
  source: LifeRecord['source'] = 'manual'
): LifeRecord {
  const now = Date.now()
  // versions / createdAt / updatedAt / source 由数据层维护，忽略调用方传入的旧值（编辑器会回传整条记录）
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { snapshot, versions: _v, createdAt: _c, updatedAt: _u, source: _s, ...patch } = input
  if (patch.id) {
    const r = getRecord(patch.id)
    if (r) {
      const contentChanged = (patch.content !== undefined && patch.content !== r.content) || (patch.title !== undefined && patch.title !== r.title)
      const lastV = r.versions[r.versions.length - 1]
      if (contentChanged && (snapshot || !lastV || now - lastV.savedAt > 10 * 60 * 1000)) {
        r.versions.push({ title: r.title, content: r.content, savedAt: r.updatedAt })
        if (r.versions.length > 50) r.versions.splice(0, r.versions.length - 50)
      }
      Object.assign(r, patch, { updatedAt: now })
      r.tags = normalizeTags(r.tags)
      life.save()
      changed('records')
      return r
    }
  }
  const rec: LifeRecord = {
    id: uid('r_'),
    type: patch.type ?? 'life',
    title: patch.title?.trim() || '',
    content: patch.content ?? '',
    tags: normalizeTags(patch.tags ?? []),
    date: patch.date || toDateStr(),
    mood: patch.mood,
    createdAt: now,
    updatedAt: now,
    versions: [],
    source
  }
  life.data.records.push(rec)
  life.save()
  changed('records')
  return rec
}

export function restoreVersion(id: string, index: number): LifeRecord | undefined {
  const r = getRecord(id)
  if (!r || !r.versions[index]) return r
  const v = r.versions[index]
  return saveRecord({ id, title: v.title, content: v.content, snapshot: true })
}

export function deleteRecord(id: string): void {
  life.data.records = life.data.records.filter((r) => r.id !== id)
  life.save()
  changed('records')
}

function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((t) => t.replace(/^#/, '').trim()).filter(Boolean))]
}

export function allTags(): { tag: string; count: number }[] {
  const m = new Map<string, number>()
  for (const r of life.data.records) for (const t of r.tags) m.set(t, (m.get(t) ?? 0) + 1)
  return [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count)
}

export function recordStats(): { byDay: Record<string, number>; byType: Record<string, number>; total: number } {
  const byDay: Record<string, number> = {}
  const byType: Record<string, number> = {}
  for (const r of life.data.records) {
    byDay[r.date] = (byDay[r.date] ?? 0) + 1
    byType[r.type] = (byType[r.type] ?? 0) + 1
  }
  return { byDay, byType, total: life.data.records.length }
}

// ---------------- 技能 ----------------

export function listSkills(): Skill[] {
  return [...life.data.skills].sort((a, b) => a.category.localeCompare(b.category) || b.level - a.level)
}

export function saveSkill(input: Partial<Skill> & { name: string }): Skill {
  const now = Date.now()
  let s = input.id
    ? life.data.skills.find((x) => x.id === input.id)
    : life.data.skills.find((x) => x.name.toLowerCase() === input.name.trim().toLowerCase())
  if (s) {
    const evidence = [...new Set([...(s.evidence ?? []), ...(input.evidence ?? [])])]
    Object.assign(s, input, { evidence, updatedAt: now })
    s.level = Math.max(1, Math.min(5, Math.round(s.level)))
  } else {
    s = {
      id: uid('s_'),
      name: input.name.trim(),
      category: input.category?.trim() || '通用',
      level: Math.max(1, Math.min(5, Math.round(input.level ?? 1))),
      note: input.note ?? '',
      evidence: input.evidence ?? [],
      updatedAt: now
    }
    life.data.skills.push(s)
  }
  life.save()
  changed('skills')
  return s
}

export function deleteSkill(id: string): void {
  life.data.skills = life.data.skills.filter((s) => s.id !== id)
  life.save()
  changed('skills')
}

// ---------------- 回顾 ----------------

export function listReviews(): Review[] {
  return [...life.data.reviews].sort((a, b) => b.createdAt - a.createdAt)
}

export function saveReview(input: Partial<Review>): Review {
  const now = Date.now()
  if (input.id) {
    const r = life.data.reviews.find((x) => x.id === input.id)
    if (r) {
      Object.assign(r, input, { updatedAt: now })
      life.save()
      changed('reviews')
      return r
    }
  }
  const r: Review = {
    id: uid('v_'),
    kind: input.kind ?? 'custom',
    title: input.title ?? '回顾',
    from: input.from ?? toDateStr(),
    to: input.to ?? toDateStr(),
    content: input.content ?? '',
    createdAt: now,
    updatedAt: now
  }
  life.data.reviews.push(r)
  life.save()
  changed('reviews')
  return r
}

export function deleteReview(id: string): void {
  life.data.reviews = life.data.reviews.filter((r) => r.id !== id)
  life.save()
  changed('reviews')
}

// ---------------- 对话 ----------------

export function listConversations(): Conversation[] {
  return [...chats.data.conversations].sort(
    (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt
  )
}

export function getConversation(id: string): Conversation | undefined {
  return chats.data.conversations.find((c) => c.id === id)
}

export function createConversation(agentId: string): Conversation {
  const now = Date.now()
  const c: Conversation = { id: uid('c_'), title: '新对话', agentId, messages: [], createdAt: now, updatedAt: now }
  chats.data.conversations.push(c)
  chats.save()
  changed('chats')
  return c
}

export function updateConversation(id: string, patch: Partial<Conversation>, notify = true): Conversation | undefined {
  const c = getConversation(id)
  if (!c) return
  Object.assign(c, patch, { updatedAt: Date.now() })
  chats.save()
  if (notify) changed('chats')
  return c
}

export function deleteConversation(id: string): void {
  chats.data.conversations = chats.data.conversations.filter((c) => c.id !== id)
  chats.save()
  changed('chats')
}

export function saveChats(): void {
  chats.save()
}

/** 导出全部 Life 数据（Markdown） */
export function exportMarkdown(): string {
  const lines: string[] = ['# Orbit Life 导出', '']
  for (const r of listRecords()) {
    lines.push(`## ${r.date} · ${r.title || '(无标题)'}`, '', `类型：${r.type}　标签：${r.tags.join(', ')}`, '', r.content, '')
  }
  return lines.join('\n')
}

import type { AgentToolPermissions, RecordType } from '@shared/types'
import { toDateStr, truncate } from '@shared/utils'
import type { OATool } from './client'
import * as store from '../life/store'

const TYPES = ['diary', 'work', 'learn', 'life', 'idea']

const DEFS: { perm: keyof AgentToolPermissions; tool: OATool }[] = [
  {
    perm: 'readRecords',
    tool: {
      type: 'function',
      function: {
        name: 'search_records',
        description: '检索用户的记录（日记/工作/学习/生活/灵感）。返回摘要列表，需要全文时再调用 get_record。',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: '关键词，可空' },
            type: { type: 'string', enum: TYPES, description: '记录类型，可空' },
            from: { type: 'string', description: '起始日期 YYYY-MM-DD，可空' },
            to: { type: 'string', description: '结束日期 YYYY-MM-DD，可空' },
            tag: { type: 'string', description: '标签，可空' },
            limit: { type: 'number', description: '最多返回条数，默认 20' }
          }
        }
      }
    }
  },
  {
    perm: 'readRecords',
    tool: {
      type: 'function',
      function: {
        name: 'get_record',
        description: '读取某条记录的完整内容',
        parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }
      }
    }
  },
  {
    perm: 'writeRecords',
    tool: {
      type: 'function',
      function: {
        name: 'create_record',
        description: '新建一条记录。content 使用 Markdown；工作记录建议包含“完成/进行中/问题/下一步”。',
        parameters: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: TYPES },
            title: { type: 'string' },
            content: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
            date: { type: 'string', description: 'YYYY-MM-DD，默认今天' },
            mood: { type: 'number', description: '心情 1-5，仅日记' }
          },
          required: ['type', 'title', 'content']
        }
      }
    }
  },
  {
    perm: 'writeRecords',
    tool: {
      type: 'function',
      function: {
        name: 'update_record',
        description: '修改已有记录。append=true 时把 content 追加到原文末尾。修改前会自动保存历史版本。',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            content: { type: 'string' },
            append: { type: 'boolean' },
            tags: { type: 'array', items: { type: 'string' } },
            type: { type: 'string', enum: TYPES },
            date: { type: 'string' }
          },
          required: ['id']
        }
      }
    }
  },
  {
    perm: 'skills',
    tool: {
      type: 'function',
      function: {
        name: 'list_skills',
        description: '列出用户技能库中的技能点',
        parameters: { type: 'object', properties: {} }
      }
    }
  },
  {
    perm: 'skills',
    tool: {
      type: 'function',
      function: {
        name: 'upsert_skill',
        description: '新增或更新技能点（按名称合并）。level 1-5：1 入门、2 了解、3 熟练、4 精通、5 专家。',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            category: { type: 'string', description: '分类，如 前端 / 后端 / 沟通 / 管理' },
            level: { type: 'number' },
            note: { type: 'string', description: '依据或说明' },
            evidence_record_ids: { type: 'array', items: { type: 'string' } }
          },
          required: ['name', 'level']
        }
      }
    }
  },
  {
    perm: 'reviews',
    tool: {
      type: 'function',
      function: {
        name: 'save_review',
        description: '保存一份回顾/总结（日报、周报、月报或自定义）',
        parameters: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'custom'] },
            title: { type: 'string' },
            from: { type: 'string' },
            to: { type: 'string' },
            content: { type: 'string', description: 'Markdown' }
          },
          required: ['kind', 'title', 'content']
        }
      }
    }
  }
]

export function toolsFor(perms: AgentToolPermissions): OATool[] {
  return DEFS.filter((d) => perms[d.perm]).map((d) => d.tool)
}

export const TOOL_LABELS: Record<string, string> = {
  search_records: '检索记录',
  get_record: '读取记录',
  create_record: '新建记录',
  update_record: '修改记录',
  list_skills: '查看技能',
  upsert_skill: '更新技能',
  save_review: '保存回顾'
}

export function executeTool(name: string, argsJson: string, perms: AgentToolPermissions): unknown {
  let a: any = {}
  try {
    a = argsJson ? JSON.parse(argsJson) : {}
  } catch {
    return { error: '参数不是合法 JSON' }
  }
  const allowed = DEFS.find((d) => d.tool.function.name === name)
  if (!allowed || !perms[allowed.perm]) return { error: `没有权限调用 ${name}` }

  switch (name) {
    case 'search_records': {
      const list = store.listRecords({
        query: a.query,
        type: a.type as RecordType,
        from: a.from,
        to: a.to,
        tag: a.tag,
        limit: Math.min(a.limit ?? 20, 60)
      })
      return {
        count: list.length,
        records: list.map((r) => ({
          id: r.id,
          type: r.type,
          date: r.date,
          title: r.title,
          tags: r.tags,
          preview: truncate(r.content.replace(/\s+/g, ' '), 160)
        }))
      }
    }
    case 'get_record': {
      const r = store.getRecord(a.id)
      if (!r) return { error: '记录不存在' }
      const { versions, ...rest } = r
      return { ...rest, versionCount: versions.length }
    }
    case 'create_record': {
      const r = store.saveRecord(
        {
          type: TYPES.includes(a.type) ? a.type : 'life',
          title: a.title,
          content: a.content,
          tags: a.tags ?? [],
          date: a.date || toDateStr(),
          mood: a.mood
        },
        'agent'
      )
      return { ok: true, id: r.id, date: r.date, title: r.title }
    }
    case 'update_record': {
      const r = store.getRecord(a.id)
      if (!r) return { error: '记录不存在' }
      const patch: any = { id: a.id, snapshot: true }
      if (a.title !== undefined) patch.title = a.title
      if (a.content !== undefined) patch.content = a.append ? `${r.content}\n\n${a.content}` : a.content
      if (a.tags) patch.tags = a.tags
      if (a.type && TYPES.includes(a.type)) patch.type = a.type
      if (a.date) patch.date = a.date
      const u = store.saveRecord(patch, 'agent')
      return { ok: true, id: u.id, title: u.title }
    }
    case 'list_skills':
      return store.listSkills().map((s) => ({ name: s.name, category: s.category, level: s.level, note: s.note }))
    case 'upsert_skill': {
      const s = store.saveSkill({
        name: a.name,
        category: a.category,
        level: a.level,
        note: a.note,
        evidence: a.evidence_record_ids ?? []
      })
      return { ok: true, id: s.id, name: s.name, level: s.level }
    }
    case 'save_review': {
      const r = store.saveReview({
        kind: a.kind,
        title: a.title,
        from: a.from ?? toDateStr(),
        to: a.to ?? toDateStr(),
        content: a.content
      })
      return { ok: true, id: r.id }
    }
  }
  return { error: `未知工具 ${name}` }
}

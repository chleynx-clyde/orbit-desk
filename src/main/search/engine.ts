import { match as pinyinMatch } from 'pinyin-pro'
import { basename, extname } from 'path'
import { existsSync, statSync } from 'fs'
import type { CmdSpec, ListItem, ModuleId, SearchContext, SearchResult } from '@shared/types'
import { truncate } from '@shared/utils'
import { getApps } from '../apps'
import { enabledPlugins, getScript, createApi, getPlugin } from '../plugins/manager'
import { listSnippets } from '../stash'
import { getSettings } from '../settings'
import { recentResults, usageBoost, usageKey } from './usage'

interface Hit {
  score: number
  idx: number[]
}

const CJK = /[\u4e00-\u9fa5]/

function range(start: number, len: number): number[] {
  return Array.from({ length: len }, (_, i) => start + i)
}

/** 文本匹配打分：完全 > 前缀 > 单词首字母 > 包含 > 拼音 > 模糊 */
export function matchText(q: string, text: string): Hit | null {
  if (!q || !text) return null
  const t = text.toLowerCase()
  const ql = q.toLowerCase()
  if (t === ql) return { score: 100, idx: range(0, text.length) }
  if (t.startsWith(ql)) return { score: 88 + (ql.length / t.length) * 8, idx: range(0, ql.length) }
  // 单词首字母：Visual Studio Code → vsc
  const words: { w: string; i: number }[] = []
  text.replace(/[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])|[^\sA-Za-z0-9]+/g, (w, i: number) => {
    words.push({ w, i })
    return w
  })
  if (words.length > 1 && /^[a-z0-9]+$/i.test(ql)) {
    const initials = words.map((x) => x.w[0].toLowerCase()).join('')
    if (initials.startsWith(ql)) return { score: 82, idx: words.slice(0, ql.length).map((x) => x.i) }
  }
  const i = t.indexOf(ql)
  if (i >= 0) {
    const boundary = i === 0 || /[\s\-_.]/.test(t[i - 1])
    return { score: (boundary ? 76 : 66) - Math.min(i, 10) * 0.5, idx: range(i, ql.length) }
  }
  if (CJK.test(text) && /^[a-z]+$/i.test(ql)) {
    const m = pinyinMatch(text, ql)
    if (m && m.length) return { score: (m[0] === 0 ? 80 : 68) + Math.min(ql.length, 6) * 0.5, idx: m }
  }
  // 模糊子序列
  if (ql.length >= 2 && !CJK.test(ql)) {
    const idx: number[] = []
    let ti = 0
    for (const ch of ql) {
      if (ch === ' ') continue
      ti = t.indexOf(ch, ti)
      if (ti < 0) return null
      idx.push(ti++)
    }
    const spread = idx[idx.length - 1] - idx[0] + 1
    if (spread > ql.length * 4) return null
    return { score: 45 - (spread - ql.length) * 1.5 + (idx[0] === 0 ? 6 : 0), idx }
  }
  return null
}

function bestOf(q: string, texts: string[]): (Hit & { text: string }) | null {
  let best: (Hit & { text: string }) | null = null
  for (const t of texts) {
    const h = matchText(q, t)
    if (h && (!best || h.score > best.score)) best = { ...h, text: t }
  }
  return best
}

// ---------------- 内置命令 ----------------

interface Command {
  id: string
  title: string
  subtitle: string
  icon: string
  keywords: string[]
}

function commands(): Command[] {
  const s = getSettings()
  const mod = (id: ModuleId) => s.modules.find((m) => m.id === id)!
  const life = mod('life')
  const stash = mod('stash')
  return [
    { id: 'open-life', title: `打开 ${life.name}`, subtitle: '日记 · 工作记录 · Agent 助手', icon: life.icon, keywords: ['life', '日记', '工作', '记录', 'agent', 'riji'] },
    { id: 'open-stash', title: `打开 ${stash.name}`, subtitle: '剪贴板历史 · 文件中转 · 片段', icon: stash.icon, keywords: ['stash', '剪贴板', 'clipboard', '中转', '片段', 'snippet'] },
    { id: 'quick-note', title: '快速记一笔', subtitle: '把输入内容存为 Life 记录（输入：记 内容）', icon: 'lucide:PenLine', keywords: ['记', 'note', 'jot', '记一笔', '记录'] },
    { id: 'settings', title: 'Orbit 设置', subtitle: '悬浮球、模块、快捷键、AI 模型', icon: 'lucide:Settings', keywords: ['settings', '设置', 'preferences', 'config'] },
    { id: 'plugins', title: '插件管理', subtitle: '启用/禁用、导入、开发插件', icon: 'lucide:Puzzle', keywords: ['plugins', '插件', 'extensions'] },
    { id: 'plugin-new', title: '新建插件', subtitle: '生成插件模板并打开目录', icon: 'lucide:FilePlus', keywords: ['new plugin', '新建插件', 'create plugin', 'xinjian'] },
    { id: 'plugin-import', title: '导入插件', subtitle: '从文件夹或 .zip 导入', icon: 'lucide:Download', keywords: ['import plugin', '导入插件'] },
    { id: 'plugin-reload', title: '重新加载插件', subtitle: '修改插件后刷新', icon: 'lucide:RefreshCw', keywords: ['reload plugins', '重载插件', '刷新插件'] },
    { id: 'rescan-apps', title: '重新扫描应用', subtitle: '安装了新应用但搜不到时使用', icon: 'lucide:RotateCcw', keywords: ['rescan', '刷新应用', '扫描应用'] },
    { id: 'toggle-ball', title: s.ball.visible ? '隐藏悬浮球' : '显示悬浮球', subtitle: '也可以使用快捷键', icon: 'lucide:Circle', keywords: ['ball', '悬浮球', 'hide ball', '显示悬浮球'] },
    { id: 'quit', title: '退出 Orbit', subtitle: '', icon: 'lucide:Power', keywords: ['quit', '退出', 'exit'] }
  ]
}

export function commandById(id: string): Command | undefined {
  return commands().find((c) => c.id === id)
}

// ---------------- 搜索 ----------------

function primaryName(cmds: CmdSpec[], fallback: string): string {
  const s = cmds.find((c) => typeof c === 'string' && CJK.test(c)) ?? cmds.find((c) => typeof c === 'string')
  return (s as string) ?? fallback
}

function withTimeout<T>(p: Promise<T> | T, ms: number, fallback: T): Promise<T> {
  return Promise.race([Promise.resolve(p), new Promise<T>((r) => setTimeout(() => r(fallback), ms))])
}

function fileMatches(files: string[], cmd: Extract<CmdSpec, { type: 'files' }>): boolean {
  return files.every((f) => {
    if (!existsSync(f)) return false
    const isDir = statSync(f).isDirectory()
    if (cmd.fileType === 'directory' && !isDir) return false
    if (cmd.fileType === 'file' && isDir) return false
    if (cmd.extensions?.length && !isDir) return cmd.extensions.map((e) => e.toLowerCase().replace(/^\./, '')).includes(extname(f).slice(1).toLowerCase())
    return true
  })
}

export async function search(ctx: SearchContext): Promise<SearchResult[]> {
  const q = ctx.query.trim()
  const s = getSettings()
  const out: SearchResult[] = []

  if (!q && !ctx.image && !ctx.files?.length) {
    if (!s.search.showRecent) return []
    return recentResults(16, (r) => {
      if (r.action.type === 'app') return existsSync(r.action.path)
      if (r.action.type === 'feature') return !!getPlugin(r.action.pluginId)?.info.enabled
      return true
    }).slice(0, 8)
  }

  // 应用
  if (q) {
    for (const a of getApps()) {
      const h = bestOf(q, [a.name, a.englishName, basename(a.path, '.app')])
      if (!h) continue
      const r: SearchResult = {
        id: `app:${a.path}`,
        group: 'best',
        kind: 'app',
        title: a.name,
        subtitle: a.englishName !== a.name ? `${a.englishName} · ${a.path}` : a.path,
        icon: `url:${a.icon}`,
        badge: '应用',
        score: h.score,
        highlight: h.text === a.name ? h.idx : undefined,
        action: { type: 'app', path: a.path }
      }
      r.score += usageBoost(usageKey(r)!)
      out.push(r)
    }
  }

  // 插件功能
  const inlineJobs: Promise<void>[] = []
  const firstSpace = q.indexOf(' ')
  const head = firstSpace > 0 ? q.slice(0, firstSpace).toLowerCase() : ''
  const tail = firstSpace > 0 ? q.slice(firstSpace + 1).trim() : ''

  for (const p of enabledPlugins()) {
    for (const f of p.manifest.features) {
      const name = primaryName(f.cmds, p.manifest.name)
      const base = {
        icon: f.icon,
        subtitle: f.explain || p.manifest.name,
        badge: p.manifest.name
      }
      if (f.mode === 'inline') {
        if (!q || !f.match) continue
        let re: RegExp
        try {
          re = new RegExp(f.match, 'i')
        } catch {
          continue
        }
        if (!re.test(q)) continue
        const script = getScript(p)
        const sf = script?.features?.[f.code]
        if (!sf?.search) continue
        inlineJobs.push(
          withTimeout(
            Promise.resolve()
              .then(() => sf.search!(q, createApi(p), { payload: q, type: 'inline' }))
              .catch(() => [] as ListItem[]),
            600,
            [] as ListItem[]
          ).then((items) => {
            ;(items ?? []).slice(0, 3).forEach((item, i) => {
              out.push({
                id: `inline:${p.manifest.id}/${f.code}/${i}`,
                group: 'answer',
                kind: 'inline',
                title: item.title,
                subtitle: item.description ?? f.explain,
                icon: item.icon ?? f.icon,
                badge: item.badge ?? p.manifest.name,
                score: 1000 - i,
                action: { type: 'inline', pluginId: p.manifest.id, code: f.code, item }
              })
            })
          })
        )
        continue
      }

      let best: (Hit & { cmd: string; payload: string }) | null = null
      for (const cmd of f.cmds) {
        if (typeof cmd === 'string') {
          if (!q) continue
          if (head && head === cmd.toLowerCase() && tail) {
            const h = { score: 99, idx: [], cmd, payload: tail }
            if (!best || h.score > best.score) best = h
            continue
          }
          const h = matchText(q, cmd)
          if (h && (!best || h.score > best.score)) best = { ...h, cmd, payload: '' }
          continue
        }
        // 匹配型指令
        if (cmd.type === 'regex' || cmd.type === 'over') {
          if (!q) continue
          if (cmd.minLength && q.length < cmd.minLength) continue
          if (cmd.maxLength && q.length > cmd.maxLength) continue
          let ok = false
          try {
            if (cmd.type === 'regex') {
              const m = cmd.match.match(/^\/(.*)\/([a-z]*)$/)
              ok = (m ? new RegExp(m[1], m[2]) : new RegExp(cmd.match)).test(q)
            } else {
              ok = !(cmd.exclude && new RegExp(cmd.exclude).test(q))
            }
          } catch {
            ok = false
          }
          if (!ok) continue
          out.push({
            id: `action:${p.manifest.id}/${f.code}/${cmd.label}`,
            group: 'actions',
            kind: 'feature',
            title: cmd.label,
            subtitle: `${p.manifest.name} · ${f.explain}`,
            icon: f.icon,
            badge: cmd.type === 'regex' ? '匹配' : '文本',
            score: (cmd.type === 'regex' ? 60 : 30) + usageBoost(`feature:${p.manifest.id}/${f.code}`),
            action: { type: 'feature', pluginId: p.manifest.id, code: f.code, payload: q, cmdType: cmd.type }
          })
        } else if (cmd.type === 'img' && ctx.image) {
          out.push({
            id: `action:${p.manifest.id}/${f.code}/img`,
            group: 'actions',
            kind: 'feature',
            title: cmd.label,
            subtitle: `${p.manifest.name} · 使用剪贴板中的图片`,
            icon: f.icon,
            badge: '图片',
            score: 80 + usageBoost(`feature:${p.manifest.id}/${f.code}`),
            action: { type: 'feature', pluginId: p.manifest.id, code: f.code, payload: ctx.image, cmdType: 'img' }
          })
        } else if (cmd.type === 'files' && ctx.files?.length && fileMatches(ctx.files, cmd)) {
          out.push({
            id: `action:${p.manifest.id}/${f.code}/files`,
            group: 'actions',
            kind: 'feature',
            title: cmd.label,
            subtitle: `${p.manifest.name} · ${ctx.files.length} 个文件`,
            icon: f.icon,
            badge: '文件',
            score: 80,
            action: { type: 'feature', pluginId: p.manifest.id, code: f.code, payload: ctx.files, cmdType: 'files' }
          })
        }
      }
      if (best) {
        const r: SearchResult = {
          id: `feature:${p.manifest.id}/${f.code}`,
          group: 'best',
          kind: 'feature',
          title: best.payload ? `${name}：${truncate(best.payload, 40)}` : name,
          ...base,
          score: best.score + 2,
          highlight: best.cmd === name && !best.payload ? best.idx : undefined,
          action: { type: 'feature', pluginId: p.manifest.id, code: f.code, payload: best.payload, cmdType: 'text' }
        }
        r.score += usageBoost(usageKey(r)!)
        out.push(r)
      }
    }
  }

  // 内置命令
  if (q) {
    for (const c of commands()) {
      if (c.id === 'quick-note' && head === '记' && tail) {
        out.push({
          id: 'command:quick-note',
          group: 'best',
          kind: 'command',
          title: `记一笔：${truncate(tail, 40)}`,
          subtitle: '回车保存到 Life（AI 自动分类，未配置 AI 时存为生活记录）',
          icon: c.icon,
          badge: '命令',
          score: 99,
          action: { type: 'command', id: `quick-note:${tail}` }
        })
        continue
      }
      const h = bestOf(q, [c.title, ...c.keywords])
      if (!h) continue
      const r: SearchResult = {
        id: `command:${c.id}`,
        group: 'best',
        kind: 'command',
        title: c.title,
        subtitle: c.subtitle,
        icon: c.icon,
        badge: '命令',
        score: h.score - 4,
        highlight: h.text === c.title ? h.idx : undefined,
        action: { type: 'command', id: c.id }
      }
      r.score += usageBoost(usageKey(r)!)
      out.push(r)
    }

    // 片段
    for (const sn of listSnippets()) {
      const h = bestOf(q, [sn.keyword, sn.title].filter(Boolean))
      if (!h) continue
      out.push({
        id: `snippet:${sn.id}`,
        group: 'snippets',
        kind: 'snippet',
        title: sn.title,
        subtitle: truncate(sn.content.replace(/\s+/g, ' '), 80),
        icon: 'lucide:Type',
        badge: sn.keyword || '片段',
        score: h.score,
        action: { type: 'snippet', id: sn.id }
      })
    }
  }

  await Promise.all(inlineJobs)

  // 同一功能已作为「结果」命中时，不再在「对输入内容执行」里重复出现
  const featKey = (r: SearchResult): string | null =>
    r.action.type === 'feature' ? `${(r.action as { pluginId: string }).pluginId}/${(r.action as { code: string }).code}` : null
  const bestFeatures = new Set(out.filter((r) => r.group === 'best').map(featKey).filter(Boolean))
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i].group === 'actions' && bestFeatures.has(featKey(out[i]))) out.splice(i, 1)
  }

  const order = { answer: 0, best: 1, actions: 2, snippets: 3, recent: 4, list: 5 }
  out.sort((a, b) => order[a.group] - order[b.group] || b.score - a.score)
  // 去掉过低的模糊匹配，保持列表干净
  const filtered = out.filter((r) => r.group !== 'best' || r.score >= 30)
  return filtered.slice(0, s.search.maxResults)
}

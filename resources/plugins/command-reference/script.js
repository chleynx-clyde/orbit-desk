const fs = require('fs')
const path = require('path')

const readCorpus = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', `${name}.json`), 'utf8'))
const curated = require('./commands.js').map((card, index) => ({
  ...card,
  id: `curated/${index}`,
  group: 'CTF',
  kind: 'curated',
  source: 'Orbit 自编示例',
  body: ''
}))
const entries = [...curated, ...readCorpus('linux'), ...readCorpus('python')]
const byId = new Map(entries.map((entry) => [entry.id, entry]))
const indexed = entries.map((entry) => ({
  entry,
  name: entry.name.toLocaleLowerCase(),
  summary: entry.summary.toLocaleLowerCase(),
  definitions: entry.group === 'Python' ? new Set(
    [...entry.body.matchAll(/(?:^|\n)\s*(?:class|async def|def|exception)\s+([A-Za-z_][\w.]*)/g)]
      .map((match) => match[1].toLocaleLowerCase().split('.').pop())
  ) : null,
  search: [entry.name, entry.summary, entry.keywords, entry.body, entry.note, ...(entry.examples || []).flatMap((example) => [example.label, example.code])]
    .filter(Boolean).join('\n').toLocaleLowerCase()
}))
const counts = Object.fromEntries(['CTF', 'Linux', 'Python'].map((group) => [group, entries.filter((entry) => entry.group === group).length]))

module.exports = {
  methods: {
    stats() {
      return { total: entries.length, counts }
    },
    search(query, group = '全部', offset = 0) {
      const terms = String(query || '').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
      const results = []
      for (const item of indexed) {
        const { entry, search, name, summary, definitions } = item
        if (group !== '全部' && entry.group !== group) continue
        if (!terms.every((term) => search.includes(term))) continue
        const score = !terms.length ? 0 :
          terms.reduce((sum, term) => sum + (name === term ? 100 : name.startsWith(term) ? 70 : name.includes(term) ? 45 : summary.includes(term) ? 20 : 2) + (definitions?.has(term) ? 80 : 0), 0)
          + (entry.kind === 'curated' ? 40 : 0)
        results.push({ entry, score })
      }
      if (terms.length) results.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
      const start = Math.min(Math.max(0, Number(offset) || 0), results.length)
      return {
        total: results.length,
        items: results.slice(start, start + 80).map(({ entry }) => ({
          id: entry.id,
          group: entry.group,
          name: entry.name,
          summary: entry.summary,
          source: entry.source,
          kind: entry.kind || (entry.group === 'Python' ? 'python' : 'tldr'),
          examples: entry.examples?.length || 0
        }))
      }
    },
    page(id) {
      const entry = byId.get(id)
      if (!entry) throw new Error('该文档不存在')
      return entry
    }
  }
}

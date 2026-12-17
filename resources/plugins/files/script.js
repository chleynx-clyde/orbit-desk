const os = require('os')
const path = require('path')

const HOME = os.homedir()
const tilde = (p) => (p.startsWith(HOME) ? '~' + p.slice(HOME.length) : p)
const NOISE = /\/(node_modules|\.git|Library\/Caches|Library\/Containers|\.Trash|DerivedData)\//

module.exports = {
  features: {
    find: {
      async search(q, orbit) {
        const t = q.trim()
        if (t.length < 2) return [{ title: '输入至少 2 个字符', description: '使用 Spotlight 索引搜索文件与文件夹名', data: '' }]
        const r = await orbit.exec('mdfind', ['-name', t], { timeout: 4000 })
        const files = r.stdout
          .split('\n')
          .filter((f) => f && !NOISE.test(f))
          .sort((a, b) => {
            const ah = a.startsWith(HOME) ? 0 : 1
            const bh = b.startsWith(HOME) ? 0 : 1
            if (ah !== bh) return ah - bh
            const an = path.basename(a).toLowerCase().startsWith(t.toLowerCase()) ? 0 : 1
            const bn = path.basename(b).toLowerCase().startsWith(t.toLowerCase()) ? 0 : 1
            return an - bn || a.length - b.length
          })
          .slice(0, 40)
        if (!files.length) return [{ title: '没有找到匹配的文件', description: `“${t}”`, data: '' }]
        return files.map((f) => ({
          title: path.basename(f),
          description: tilde(path.dirname(f)),
          icon: 'url:orbit://fileicon/' + encodeURIComponent(f),
          data: f
        }))
      },
      select(it, orbit) {
        if (!it.data) return
        orbit.openPath(it.data)
        orbit.hideMainWindow()
      }
    }
  }
}

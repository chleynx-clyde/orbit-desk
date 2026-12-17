const fs = require('fs')
const path = require('path')

const FALLBACK = {
  tag: 'v11.5.0',
  url: 'https://github.com/gchq/CyberChef/releases/download/v11.5.0/CyberChef_8cd426dd4f40f1423912d5fad91b578a86a65112.zip',
  size: 83125922
}

let progress = { phase: 'idle', received: 0, total: 0, error: '' }

function installDir(orbit) {
  return path.join(orbit.plugin.dataDir, 'app')
}

function findHtml(dir, depth = 0) {
  if (!fs.existsSync(dir) || depth > 2) return null
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n)
    if (/^CyberChef.*\.html$/i.test(n)) return p
    if (fs.statSync(p).isDirectory()) {
      const r = findHtml(p, depth + 1)
      if (r) return r
    }
  }
  return null
}

async function latest() {
  try {
    const r = await fetch('https://api.github.com/repos/gchq/CyberChef/releases/latest', { signal: AbortSignal.timeout(6000) })
    const j = await r.json()
    const a = (j.assets || []).find((x) => x.name.endsWith('.zip'))
    if (a) return { tag: j.tag_name, url: a.browser_download_url, size: a.size }
  } catch {
    /* 使用内置版本信息 */
  }
  return FALLBACK
}

function install(zip, orbit) {
  const dir = installDir(orbit)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  progress.phase = 'unzip'
  orbit.unzip(zip, dir)
  const html = findHtml(dir)
  if (!html) throw new Error('压缩包中没有找到 CyberChef_*.html')
  return html
}

module.exports = {
  methods: {
    status(orbit) {
      const html = findHtml(installDir(orbit))
      return { installed: !!html, html, version: html ? (path.basename(html).match(/v[\d.]+/) || [''])[0] : '' }
    },
    async info() {
      return latest()
    },
    progress() {
      return progress
    },
    async download(prefix, orbit) {
      if (progress.phase === 'download' || progress.phase === 'unzip') return
      progress = { phase: 'download', received: 0, total: 0, error: '' }
      try {
        const rel = await latest()
        const url = (prefix || '') + rel.url
        const zip = path.join(orbit.plugin.dataDir, 'cyberchef.zip')
        await orbit.download(url, zip, (received, total) => {
          progress.received = received
          progress.total = total || rel.size
        })
        const html = install(zip, orbit)
        fs.rmSync(zip, { force: true })
        progress.phase = 'done'
        return html
      } catch (e) {
        progress.phase = 'error'
        progress.error = e.message || String(e)
        throw e
      }
    },
    importZip(file, orbit) {
      progress = { phase: 'unzip', received: 0, total: 0, error: '' }
      const html = install(file, orbit)
      progress.phase = 'done'
      return html
    },
    uninstall(orbit) {
      fs.rmSync(installDir(orbit), { recursive: true, force: true })
      return true
    }
  }
}

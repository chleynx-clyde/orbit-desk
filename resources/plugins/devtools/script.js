const crypto = require('crypto')

const item = (title, description, data, badge) => ({ title: String(title), description, data: data ?? String(title), badge })
const short = (s, n = 90) => (s.length > n ? s.slice(0, n) + '…' : s)

function tryB64Decode(s) {
  const t = s.trim().replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]+=*$/.test(t) || t.length < 4) return null
  try {
    const out = Buffer.from(t, 'base64').toString('utf8')
    if (/[\uFFFD\x00-\x08\x0E-\x1F]/.test(out)) return null
    return out
  } catch {
    return null
  }
}

function jwt(s) {
  const parts = s.trim().split('.')
  if (parts.length !== 3) return null
  try {
    const dec = (p) => JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
    return { header: dec(parts[0]), payload: dec(parts[1]) }
  } catch {
    return null
  }
}

function fmtDate(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function rel(ms) {
  const diff = ms - Date.now()
  const abs = Math.abs(diff)
  const units = [
    [86400000 * 365, '年'],
    [86400000 * 30, '个月'],
    [86400000, '天'],
    [3600000, '小时'],
    [60000, '分钟']
  ]
  for (const [u, n] of units) if (abs >= u) return `${Math.floor(abs / u)} ${n}${diff < 0 ? '前' : '后'}`
  return '刚刚'
}

function encodeList(q) {
  const s = q
  if (!s) return [item('输入要转换的文本', '支持 Base64、URL、MD5/SHA、Unicode、HTML 实体、JWT 等', '')]
  const out = []
  const b64d = tryB64Decode(s)
  const j = jwt(s)
  if (j) out.push(item(short(JSON.stringify(j.payload)), 'JWT 解码 · payload', JSON.stringify(j, null, 2), 'JWT'))
  if (b64d !== null) out.push(item(short(b64d), 'Base64 解码', b64d, 'Base64'))
  try {
    const u = decodeURIComponent(s)
    if (u !== s) out.push(item(short(u), 'URL 解码', u, 'URL'))
  } catch {
    /* ignore */
  }
  if (/\\u[0-9a-fA-F]{4}/.test(s)) {
    const u = s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    out.push(item(short(u), 'Unicode 反转义', u, 'Unicode'))
  }
  if (/&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(s)) {
    const map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
    const u = s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e) =>
      e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1))) : map[e.toLowerCase()] ?? m
    )
    out.push(item(short(u), 'HTML 实体解码', u, 'HTML'))
  }
  if (/^[0-9a-fA-F\s]+$/.test(s) && s.replace(/\s/g, '').length % 2 === 0 && s.length >= 4) {
    const u = Buffer.from(s.replace(/\s/g, ''), 'hex').toString('utf8')
    if (!/[\uFFFD\x00-\x08]/.test(u)) out.push(item(short(u), 'Hex 解码', u, 'Hex'))
  }
  const b64 = Buffer.from(s, 'utf8').toString('base64')
  out.push(item(short(b64), 'Base64 编码', b64, 'Base64'))
  out.push(item(short(encodeURIComponent(s)), 'URL 编码 (encodeURIComponent)', encodeURIComponent(s), 'URL'))
  for (const alg of ['md5', 'sha1', 'sha256', 'sha512']) {
    const h = crypto.createHash(alg).update(s).digest('hex')
    out.push(item(short(h, 72), alg.toUpperCase(), h, 'Hash'))
  }
  const uni = [...s].map((c) => (c.charCodeAt(0) > 127 ? '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0') : c)).join('')
  if (uni !== s) out.push(item(short(uni), 'Unicode 转义', uni, 'Unicode'))
  const hex = Buffer.from(s, 'utf8').toString('hex')
  out.push(item(short(hex), 'Hex 编码', hex, 'Hex'))
  const html = s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  if (html !== s) out.push(item(short(html), 'HTML 实体编码', html, 'HTML'))
  if (/[a-z]/i.test(s)) {
    out.push(item(short(s.toUpperCase()), '转大写', s.toUpperCase(), '文本'))
    out.push(item(short(s.toLowerCase()), '转小写', s.toLowerCase(), '文本'))
    const words = s.trim().split(/[\s_\-]+|(?=[A-Z])/).filter(Boolean).map((w) => w.toLowerCase())
    if (words.length > 1) {
      const camel = words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join('')
      out.push(item(camel, '驼峰 camelCase', camel, '文本'))
      out.push(item(words.join('_'), '下划线 snake_case', words.join('_'), '文本'))
      out.push(item(words.join('-'), '短横线 kebab-case', words.join('-'), '文本'))
    }
  }
  out.push(item(`${[...s].length} 字符 · ${Buffer.byteLength(s)} 字节 · ${s.split(/\n/).length} 行`, '统计', String([...s].length), '统计'))
  return out
}

module.exports = {
  features: {
    encode: {
      search: (q) => encodeList(q),
      select(it, orbit) {
        if (!it.data) return
        orbit.copyText(it.data)
        orbit.notify('已复制', it.description)
      }
    },
    timestamp: {
      search(q) {
        const t = q.trim()
        if (/^(now|ts|时间戳)$/.test(t)) {
          const now = Date.now()
          return [{ title: String(Math.floor(now / 1000)), description: `当前时间戳（秒）· ${fmtDate(new Date(now))}`, badge: '时间戳', data: String(Math.floor(now / 1000)) }]
        }
        if (/^\d{10}$|^\d{13}$/.test(t)) {
          const ms = t.length === 10 ? Number(t) * 1000 : Number(t)
          const d = new Date(ms)
          if (d.getFullYear() < 1990 || d.getFullYear() > 2100) return []
          return [{ title: fmtDate(d), description: `时间戳 ${t} · ${rel(ms)}`, badge: '时间戳', data: fmtDate(d) }]
        }
        const d = new Date(t.replace(' ', 'T'))
        if (isNaN(d.getTime())) return []
        const s = String(Math.floor(d.getTime() / 1000))
        return [{ title: s, description: `${t} 的时间戳（秒）· 毫秒 ${d.getTime()}`, badge: '时间戳', data: s }]
      },
      select(it, orbit) {
        orbit.copyText(it.data)
      }
    },
    radix: {
      search(q) {
        const n = BigInt(q.trim())
        const all = `十进制 ${n.toString(10)} · 十六进制 0x${n.toString(16).toUpperCase()} · 二进制 0b${n.toString(2)}`
        return [{ title: n.toString(10), description: all, badge: '进制', data: n.toString(10) }]
      },
      select(it, orbit) {
        orbit.copyText(it.data)
      }
    },
    uuid: {
      search() {
        return Array.from({ length: 6 }, (_, i) => {
          const u = crypto.randomUUID()
          return item(i % 2 ? u.toUpperCase() : u, i % 2 ? 'UUID v4（大写）' : 'UUID v4', i % 2 ? u.toUpperCase() : u)
        })
      },
      select(it, orbit) {
        orbit.copyText(it.data)
        orbit.hideMainWindow()
      }
    },
    password: {
      search(q) {
        const len = Math.min(128, Math.max(4, parseInt(q) || 16))
        const sets = [
          ['字母 + 数字 + 符号', 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+'],
          ['字母 + 数字', 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'],
          ['纯数字', '0123456789'],
          ['十六进制', '0123456789abcdef']
        ]
        return sets.map(([name, chars]) => {
          const bytes = crypto.randomBytes(len)
          const pw = [...bytes].map((b) => chars[b % chars.length]).join('')
          return item(pw, `${len} 位 · ${name}`, pw)
        })
      },
      select(it, orbit) {
        orbit.copyText(it.data)
        orbit.hideMainWindow()
      }
    }
  }
}

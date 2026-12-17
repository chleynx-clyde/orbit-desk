// 颜色工具示例插件
// - convert（inline）：在主搜索框输入 #4f7cff / rgb(79,124,255) 等，直接显示转换结果
// - palette（list）：输入「色板」进入，列表展示色值，回车复制

function parse(input) {
  const s = input.trim().toLowerCase()
  let m = s.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (m) {
    let h = m[1]
    if (h.length === 3) h = h.split('').map((c) => c + c).join('')
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  }
  m = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/)
  if (m) return [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)))
  return null
}

const hex = ([r, g, b]) => '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')

function hsl([r, g, b]) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h /= 6
  }
  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`
}

// 用 SVG 色块作为图标
const swatch = (c) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="8" fill="${c}"/></svg>`)

const PALETTE = {
  slate: ['#f8fafc', '#e2e8f0', '#94a3b8', '#475569', '#1e293b'],
  blue: ['#eff6ff', '#bfdbfe', '#60a5fa', '#2563eb', '#1e3a8a'],
  emerald: ['#ecfdf5', '#a7f3d0', '#34d399', '#059669', '#064e3b'],
  amber: ['#fffbeb', '#fde68a', '#fbbf24', '#d97706', '#78350f'],
  rose: ['#fff1f2', '#fecdd3', '#fb7185', '#e11d48', '#881337']
}
const STEPS = [50, 200, 400, 600, 900]

module.exports = {
  features: {
    convert: {
      search(query) {
        const rgb = parse(query)
        if (!rgb) return []
        const h = hex(rgb)
        return [
          { title: h, description: `RGB ${rgb.join(', ')} · ${hsl(rgb)}`, icon: swatch(h), badge: '颜色', data: h }
        ]
      }
      // 未实现 select：回车默认复制 data
    },
    palette: {
      search(query) {
        const q = query.trim().toLowerCase()
        const items = []
        for (const [name, colors] of Object.entries(PALETTE)) {
          colors.forEach((c, i) => {
            const label = `${name}-${STEPS[i]}`
            if (!q || label.includes(q)) items.push({ title: label, description: c, icon: swatch(c), data: c })
          })
        }
        return items
      },
      select(item, api) {
        api.copyText(item.data)
        api.notify('已复制', `${item.title}  ${item.data}`)
      }
    }
  }
}

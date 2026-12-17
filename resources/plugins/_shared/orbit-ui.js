// Orbit 内置插件共享前端工具
window.ui = {
  toast(msg, ms = 1600) {
    let el = document.querySelector('.toast')
    if (!el) {
      el = document.createElement('div')
      el.className = 'toast'
      document.body.appendChild(el)
    }
    el.textContent = msg
    el.classList.add('show')
    clearTimeout(el._t)
    el._t = setTimeout(() => el.classList.remove('show'), ms)
  },
  async copy(text, msg = '已复制') {
    await orbit.copyText(text)
    ui.toast(msg)
  },
  esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  },
  /** 极简 Markdown → HTML（标题/列表/代码/粗体/行内代码/链接） */
  md(src) {
    const esc = ui.esc
    const lines = String(src).split('\n')
    let html = ''
    let inCode = false
    let list = null
    const inline = (t) =>
      esc(t)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank">$1</a>')
    const closeList = () => {
      if (list) html += `</${list}>`
      list = null
    }
    for (const line of lines) {
      if (line.startsWith('```')) {
        closeList()
        html += inCode ? '</code></pre>' : '<pre><code>'
        inCode = !inCode
        continue
      }
      if (inCode) {
        html += esc(line) + '\n'
        continue
      }
      const h = line.match(/^(#{1,4})\s+(.*)/)
      const ul = line.match(/^\s*[-*]\s+(.*)/)
      const ol = line.match(/^\s*\d+\.\s+(.*)/)
      if (h) {
        closeList()
        html += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`
      } else if (ul || ol) {
        const t = ul ? 'ul' : 'ol'
        if (list !== t) {
          closeList()
          html += `<${t}>`
          list = t
        }
        html += `<li>${inline((ul || ol)[1])}</li>`
      } else if (!line.trim()) {
        closeList()
      } else {
        closeList()
        html += `<p>${inline(line)}</p>`
      }
    }
    closeList()
    if (inCode) html += '</code></pre>'
    return html
  }
}

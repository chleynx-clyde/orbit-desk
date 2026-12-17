const os = require('os')

const osa = (orbit, script) => orbit.exec('osascript', ['-e', script])

module.exports = {
  features: {
    lock: { enter: (_p, orbit) => orbit.exec('pmset', ['displaysleepnow']) },
    sleep: { enter: (_p, orbit) => orbit.exec('pmset', ['sleepnow']) },
    trash: {
      async enter(_p, orbit) {
        const r = await osa(orbit, 'tell application "Finder" to empty trash')
        orbit.notify(r.code === 0 ? '废纸篓已清空' : '清空失败', r.code === 0 ? '' : r.stderr.slice(0, 120))
      }
    },
    dark: { enter: (_p, orbit) => osa(orbit, 'tell application "System Events" to tell appearance preferences to set dark mode to not dark mode') },
    saver: { enter: (_p, orbit) => orbit.exec('open', ['-a', 'ScreenSaverEngine']) },
    finder: { enter: (_p, orbit) => orbit.exec('killall', ['Finder']) },
    hidden: {
      async enter(_p, orbit) {
        const r = await orbit.exec('defaults', ['read', 'com.apple.finder', 'AppleShowAllFiles'])
        const on = /1|true|yes/i.test(r.stdout.trim())
        await orbit.exec('defaults', ['write', 'com.apple.finder', 'AppleShowAllFiles', on ? 'false' : 'true'])
        await orbit.exec('killall', ['Finder'])
        orbit.notify(on ? '已隐藏隐藏文件' : '已显示隐藏文件')
      }
    },
    ip: {
      async search(_q, orbit) {
        const items = []
        for (const [name, list] of Object.entries(os.networkInterfaces())) {
          for (const a of list || []) {
            if (a.internal || a.family !== 'IPv4') continue
            items.push({ title: a.address, description: `局域网 IP · ${name}`, data: a.address })
          }
        }
        try {
          const r = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(4000) })
          const j = await r.json()
          items.unshift({ title: j.ip, description: '公网 IP', data: j.ip })
        } catch {
          items.push({ title: '公网 IP 获取失败', description: '请检查网络', data: '' })
        }
        return items
      },
      select(it, orbit) {
        if (!it.data) return
        orbit.copyText(it.data)
        orbit.hideMainWindow()
      }
    }
  }
}

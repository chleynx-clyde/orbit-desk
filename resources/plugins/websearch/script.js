const ENGINES = {
  google: ['https://www.google.com/search?q=', 'https://www.google.com'],
  baidu: ['https://www.baidu.com/s?wd=', 'https://www.baidu.com'],
  bing: ['https://www.bing.com/search?q=', 'https://www.bing.com'],
  github: ['https://github.com/search?type=repositories&q=', 'https://github.com']
}

function search(code) {
  return {
    enter(payload, orbit) {
      const q = typeof payload === 'string' ? payload.trim() : ''
      const [url, home] = ENGINES[code]
      orbit.openExternal(q ? url + encodeURIComponent(q) : home)
    }
  }
}

module.exports = {
  features: {
    google: search('google'),
    baidu: search('baidu'),
    bing: search('bing'),
    github: search('github'),
    url: {
      enter(payload, orbit) {
        const q = String(payload || '').trim()
        orbit.openExternal(/^https?:\/\//.test(q) ? q : 'https://' + q)
      }
    }
  }
}

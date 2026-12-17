// 在线翻译引擎（在主进程中请求，避免跨域）
const LANG = { zh: 'zh-CN', en: 'en', ja: 'ja', ko: 'ko' }

async function google(text, to) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${LANG[to] || to}&dt=t&q=${encodeURIComponent(text)}`
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) })
  if (!r.ok) throw new Error('Google HTTP ' + r.status)
  const j = await r.json()
  return j[0].map((x) => x[0]).join('')
}

async function mymemory(text, to) {
  const from = /[\u4e00-\u9fa5]/.test(text) ? 'zh-CN' : 'en'
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 500))}&langpair=${from}|${LANG[to] || to}`
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
  const j = await r.json()
  if (j.responseStatus !== 200) throw new Error(j.responseDetails || 'MyMemory 失败')
  return j.responseData.translatedText
}

module.exports = {
  methods: {
    async translate(text, to, engine) {
      const order = engine === 'mymemory' ? [mymemory, google] : [google, mymemory]
      let last
      for (const fn of order) {
        try {
          return { text: await fn(text, to), engine: fn.name }
        } catch (e) {
          last = e
        }
      }
      throw last
    }
  }
}

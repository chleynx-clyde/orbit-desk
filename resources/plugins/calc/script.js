// 安全的表达式求值（递归下降，不使用 eval）
function evaluate(src) {
  const s = src
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .toLowerCase()
  let i = 0
  const peek = () => s[i]
  const fns = {
    sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
    log: Math.log10, lg: Math.log10, ln: Math.log, log2: Math.log2, abs: Math.abs, round: Math.round,
    floor: Math.floor, ceil: Math.ceil, exp: Math.exp, cbrt: Math.cbrt
  }
  const consts = { pi: Math.PI, e: Math.E }

  function expr() {
    let v = term()
    while (peek() === '+' || peek() === '-') {
      const op = s[i++]
      const r = term()
      v = op === '+' ? v + r : v - r
    }
    return v
  }
  function term() {
    let v = power()
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      if (peek() === '*' && s[i + 1] === '*') break
      const op = s[i++]
      const r = power()
      v = op === '*' ? v * r : op === '/' ? v / r : v % r
    }
    return v
  }
  function power() {
    const v = unary()
    if (peek() === '^' || (peek() === '*' && s[i + 1] === '*')) {
      i += peek() === '^' ? 1 : 2
      return Math.pow(v, power())
    }
    return v
  }
  function unary() {
    if (peek() === '-') {
      i++
      return -unary()
    }
    if (peek() === '+') {
      i++
      return unary()
    }
    return primary()
  }
  function primary() {
    if (peek() === '(') {
      i++
      const v = expr()
      if (s[i++] !== ')') throw new Error('括号不匹配')
      return postfix(v)
    }
    const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/)
    if (m) {
      i += m[0].length
      return postfix(parseFloat(m[0]))
    }
    const w = s.slice(i).match(/^[a-z]+\d?/)
    if (w) {
      const name = w[0]
      i += name.length
      if (name in consts) return postfix(consts[name])
      if (name in fns) {
        if (s[i++] !== '(') throw new Error('缺少括号')
        const v = expr()
        if (s[i++] !== ')') throw new Error('括号不匹配')
        return postfix(fns[name](v))
      }
      throw new Error('未知标识 ' + name)
    }
    throw new Error('语法错误')
  }
  function postfix(v) {
    for (;;) {
      if (peek() === '!') {
        i++
        if (v < 0 || v > 170 || !Number.isInteger(v)) throw new Error('阶乘参数无效')
        let r = 1
        for (let k = 2; k <= v; k++) r *= k
        v = r
      } else if (peek() === '%' && !/[\d(.a-z]/.test(s[i + 1] || '')) {
        i++
        v = v / 100
      } else return v
    }
  }
  const v = expr()
  if (i < s.length) throw new Error('语法错误')
  return v
}

function format(v) {
  if (!Number.isFinite(v)) return String(v)
  if (Number.isInteger(v) && Math.abs(v) < 1e21) return v.toLocaleString('en-US')
  const r = Number(v.toPrecision(12))
  return Math.abs(r) >= 1e-6 && Math.abs(r) < 1e15 ? r.toLocaleString('en-US', { maximumFractionDigits: 10 }) : r.toExponential(8)
}

module.exports = {
  evaluate,
  features: {
    calc: {
      search(query) {
        let v
        try {
          v = evaluate(query)
        } catch {
          return []
        }
        if (typeof v !== 'number' || Number.isNaN(v)) return []
        const text = format(v)
        const raw = Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(15)))
        return [{ title: text, description: `${query.trim()} =`, badge: '计算器', data: raw }]
      },
      select(item, orbit) {
        orbit.copyText(item.data)
        orbit.notify('已复制计算结果', item.data)
      }
    }
  }
}

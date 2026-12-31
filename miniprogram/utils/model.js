const { games, validateHistory } = require('./history')

function ruleFor(game) {
  if (game !== 'ssq' && game !== 'dlt') throw new RangeError('未知彩种')
  return games[game]
}

// x = 1 对应窗口中最早一期，x = n 对应最近一期。只计算窗口内的值。
function fitTotals(actual) {
  const n = actual.length
  const center = (n + 1) / 2
  const mean = actual.reduce((sum, y) => sum + y, 0) / n
  let xx = 0
  let xy = 0
  let yy = 0
  actual.forEach((y, index) => {
    const dx = index + 1 - center
    const dy = y - mean
    xx += dx * dx
    xy += dx * dy
    yy += dy * dy
  })
  const slope = xx ? xy / xx : 0
  const intercept = mean - slope * center
  const fitted = actual.map((_, index) => slope * (index + 1) + intercept)
  const mae = actual.reduce((sum, y, i) => sum + Math.abs(y - fitted[i]), 0) / n
  // 含截距的一元回归，R² 等于相关系数的平方。恒定序列没有可解释的波动。
  const r2 = xx && yy ? Math.min(1, (xy * xy) / (xx * yy)) : 0
  const formula = 'ŷ = ' + slope.toFixed(4) + 'x ' +
    (intercept < 0 ? '− ' : '+ ') + Math.abs(intercept).toFixed(2)
  return { actual, fitted, slope, intercept, formula, r2, mae, mean }
}

function summarizeZone(rows, zone, size) {
  const n = rows.length
  const stats = Array.from({ length: size }, (_, i) => ({
    num: i + 1, count: 0, miss: n, rate: 0
  }))
  const actual = rows.map((row, index) => {
    let sum = 0
    row[zone].forEach(num => {
      const entry = stats[num - 1]
      // 按新到旧遍历，第一次遇见的下标即当前遗漏。未出现则只能确定至少遗漏 n 期。
      if (entry.count === 0) entry.miss = index
      entry.count++
      sum += num
    })
    return sum
  }).reverse()
  stats.forEach(entry => { entry.rate = entry.count / n })
  return { stats, fit: fitTotals(actual) }
}

function summarize(game, draws, windowSize = 30) {
  const rules = ruleFor(game)
  if (!Number.isInteger(windowSize) || windowSize < 1) throw new RangeError('期数须为正整数')
  if (!Array.isArray(draws)) throw new TypeError('缺少开奖数据')
  const rows = validateHistory(game, draws.slice(0, windowSize))
  return {
    game,
    n: rows.length,
    front: summarizeZone(rows, 'front', rules.front[1]),
    back: summarizeZone(rows, 'back', rules.back[1])
  }
}

function combinations(n, k) {
  let result = 1
  for (let i = 1; i <= k; i++) result = result * (n - i + 1) / i
  return result
}

function countBets(game, frontCount, backCount) {
  const { front, back } = ruleFor(game)
  if (!Number.isInteger(frontCount) || frontCount < front[0] || frontCount > front[1] ||
      !Number.isInteger(backCount) || backCount < back[0] || backCount > back[1]) {
    throw new RangeError('所选号码数量超出范围')
  }
  return combinations(frontCount, front[0]) * combinations(backCount, back[0])
}

// 每区前 k 个号码组成单式，后续号码依次用于扩充各类复式。
function buildPlans(game, frontPool, backPool) {
  const rules = ruleFor(game)
  const f = rules.front[0]
  const b = rules.back[0]
  const names = game === 'ssq'
    ? ['红球复式', '蓝球复式', '全复式']
    : ['前区复式', '后区复式', '双区复式']
  const formats = [
    ['单式', f, b],
    [names[0], f + 1, b],
    [names[1], f, b + 1],
    [names[2], f + 1, b + 1],
    [names[0], f + 2, b]
  ]
  const ascending = (a, b) => a - b
  return formats.map(([name, fc, bc]) => ({
    name,
    label: fc + '+' + bc,
    front: frontPool.slice(0, fc).sort(ascending),
    back: backPool.slice(0, bc).sort(ascending),
    bets: countBets(game, fc, bc)
  }))
}

// Fisher–Yates 局部洗牌，等概率、不放回。此处只读取彩种规则。
function sample(size, count, random) {
  const pool = Array.from({ length: size }, (_, i) => i + 1)
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (size - i))
    const picked = pool[j]
    pool[j] = pool[i]
    pool[i] = picked
  }
  return pool.slice(0, count)
}

function recommend({ game }, random = Math.random) {
  const { front, back } = ruleFor(game)
  return buildPlans(game, sample(front[1], front[0] + 2, random), sample(back[1], back[0] + 1, random))
}

// Select an observed draw, never extrapolate. Scale by each zone's possible
// sum range so a one-unit difference on a blue ball is not drowned out.
function replay(summary, rows) {
  const { game, n } = summary
  const rules = ruleFor(game)
  const residual = (zone, i) => {
    const { actual, fitted } = summary[zone].fit
    const [k, m] = rules[zone]
    return Math.abs(actual[i] - fitted[i]) / (k * (m - k))
  }
  let best = n - 1
  let least = Infinity
  for (let i = n - 1; i >= 0; i--) {
    const score = residual('front', i) + residual('back', i)
    if (score < least - 1e-12) {
      best = i
      least = score
    }
  }
  const row = rows[n - 1 - best]
  // Only extend the observed example with distinct values from its own zone.
  const extend = zone => row[zone].concat(summary[zone].stats
    .filter(item => !row[zone].includes(item.num))
    .sort((a, b) => b.count - a.count || a.num - b.num)
    .slice(0, 2).map(item => item.num))
  return {
    issue: row.issue, date: row.date,
    frontFit: summary.front.fit.fitted[best].toFixed(1),
    backFit: summary.back.fit.fitted[best].toFixed(1),
    plans: buildPlans(game, extend('front'), extend('back'))
  }
}

function analyze(game, draws, windowSize = 30) {
  const analysis = summarize(game, draws, windowSize)
  analysis.plans = recommend(analysis)
  return analysis
}

module.exports = { analyze, recommend, countBets, summarize, buildPlans, replay }

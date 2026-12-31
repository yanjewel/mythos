const games = {
  ssq: { title: '双色球', front: '红球', back: '蓝球', source: '中国福彩网',
    rule: '红球从 01–33 选 6 个，蓝球从 01–16 选 1 个。' },
  dlt: { title: '大乐透', front: '前区', back: '后区', source: '中国体彩网',
    rule: '前区从 01–35 选 5 个，后区从 01–12 选 2 个。' }
}
const pad = x => ('0' + x).slice(-2)
const sum = numbers => numbers.reduce((s, x) => s + x, 0)

function metrics(front) {
  const odd = front.filter(n => n % 2).length
  return {
    total: sum(front),
    parity: odd + ' : ' + (front.length - odd),
    span: front[front.length - 1] - front[0]
  }
}

function balls(row) {
  return row.front.map(n => ({ key: 'f' + n, type: 'red', value: pad(n) }))
    .concat(row.back.map(n => ({ key: 'b' + n, type: 'blue', value: pad(n) })))
}

function drawView(row) {
  const week = '日一二三四五六'[new Date(row.date + 'T12:00:00+08:00').getUTCDay()]
  return Object.assign({ issue: row.issue, date: row.date, week, balls: balls(row) }, metrics(row.front))
}

function archiveView(rows, query, limit) {
  const term = query.trim().replace(/[.\-\/]/g, '')
  const hits = rows.filter(r => r.issue.includes(term) || r.date.replace(/-/g, '').includes(term))
  return { history: hits.slice(0, limit).map(drawView), matches: hits.length, more: hits.length > limit }
}

function statsView(zone, mode, n) {
  const peak = Math.max(1, ...zone.stats.map(item => item[mode]))
  return zone.stats.map(({ num, count, miss, rate }) => {
    const gap = (miss === n ? '≥' : '') + miss
    const value = mode === 'count' ? count : miss
    return {
      number: pad(num), count, gap, rate: (rate * 100).toFixed(1),
      value: mode === 'count' ? count : gap,
      level: Math.round(4 * value / peak)
    }
  })
}

function fitView(fit) {
  return {
    formula: fit.formula,
    mean: fit.mean.toFixed(1),
    r2: fit.r2.toFixed(4),
    mae: fit.mae.toFixed(2),
    range: Math.min(...fit.actual) + '–' + Math.max(...fit.actual)
  }
}

function planView(game, plans, analysis) {
  const base = plans[0]
  const options = plans.slice(1).map(p => {
    const front = p.front.length
    const back = p.back.length
    const count = 'C(' + front + ', ' + base.front.length + ') × C(' + back + ', ' + base.back.length + ')'
    const extra = balls({
      front: p.front.filter(x => !base.front.includes(x)),
      back: p.back.filter(x => !base.back.includes(x))
    })
    const added = extra.map(b => games[game][b.type === 'red' ? 'front' : 'back'] + ' ' + b.value)
    return { label: p.label, name: p.name, bets: p.bets, balls: balls(p), count, added: added.join('、') }
  })
  return {
    single: Object.assign({ balls: balls(base), label: base.label }, metrics(base.front)),
    options,
    sampleComparison: {
      first: sum(base.front),
      last: sum(base.back),
      frontMean: analysis.front.fit.mean.toFixed(1),
      backMean: analysis.back.fit.mean.toFixed(1)
    }
  }
}

module.exports = { games, drawView, archiveView, statsView, fitView, planView }

const test = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { analyze, summarize, recommend, countBets } = require('../miniprogram/utils/model')
const history = require('../miniprogram/data/history')
const { matchHistory } = require('../scripts/fit-picks')

// 手算测试数据。红球和值从旧到新为 21、24、27，蓝球为 9、7、5。
const rows = [
  { issue: '2024022', date: '2024-03-03', front: [2, 3, 4, 5, 6, 7], back: [5] },
  { issue: '2024021', date: '2024-02-29', front: [1, 2, 3, 4, 5, 9], back: [7] },
  { issue: '2024020', date: '2024-02-27', front: [1, 2, 3, 4, 5, 6], back: [9] }
]

test('两区独立回归，按从旧到新方向拟合，不外推', () => {
  const { front, back, n } = analyze('ssq', rows, 30)
  assert.equal(n, 3)
  assert.deepEqual(front.fit, {
    actual: [21, 24, 27], fitted: [21, 24, 27], slope: 3, intercept: 18,
    formula: 'ŷ = 3.0000x + 18.00', r2: 1, mae: 0, mean: 24
  })
  assert.deepEqual(back.fit.fitted, [9, 7, 5])
  assert.equal(back.fit.slope, -2)
  assert.equal(back.fit.intercept, 11)
  assert.equal(back.fit.r2, 1)
})

test('非线性和恒定序列的拟合指标可复核', () => {
  // 蓝球按时间为 1、1、4。回归直线取值为 0.5、2、3.5。
  const sample = rows.map((row, i) => ({ ...row, front: rows[0].front, back: [i === 0 ? 4 : 1] }))
  const { front, back } = summarize('ssq', sample)
  assert.equal(front.fit.r2, 0)
  assert.equal(front.fit.mae, 0)
  assert.deepEqual(back.fit.fitted, [0.5, 2, 3.5])
  assert.equal(back.fit.formula, 'ŷ = 1.5000x − 1.00')
  assert.equal(back.fit.mae, 2 / 3)
  assert.equal(back.fit.r2, 0.75)
  assert.equal(summarize('ssq', sample, 1).front.fit.slope, 0)
})

test('遗漏在当前窗口截断，最近一期出现记 0，没出现记窗口大小', () => {
  const { front, back } = summarize('ssq', rows, 2)
  assert.deepEqual(front.stats[0], { num: 1, count: 1, miss: 1, rate: 0.5 })
  assert.deepEqual(front.stats[1], { num: 2, count: 2, miss: 0, rate: 1 })
  assert.deepEqual(back.stats[8], { num: 9, count: 0, miss: 2, rate: 0 })
  assert.deepEqual(front.fit.actual, [24, 27])
  assert.equal(rows[0].issue, '2024022')
})

test('拒绝错误的历史记录、彩种、期数、复式选取数量', () => {
  assert.throws(() => analyze('ssq', [], 30))
  assert.throws(() => analyze('ssq', rows.slice().reverse()))
  assert.throws(() => analyze('ssq', rows, 0))
  assert.throws(() => analyze('other', rows))
  assert.throws(() => countBets('ssq', 5, 1))
  assert.throws(() => countBets('dlt', 5, 13))
  assert.throws(() => countBets('dlt', 6.5, 2))
  assert.equal(countBets('ssq', 33, 16), 17721088)
  assert.equal(countBets('dlt', 35, 12), 21425712)
})

const rules = {
  ssq: { limits: [33, 16], labels: ['6+1', '7+1', '6+2', '7+2', '8+1'], bets: [1, 7, 2, 14, 28] },
  dlt: { limits: [35, 12], labels: ['5+2', '6+2', '5+3', '6+3', '7+2'], bets: [1, 6, 3, 18, 21] }
}

function checkPlans(game, plans) {
  const { limits, labels, bets } = rules[game]
  assert.deepEqual(plans.map(item => item.label), labels)
  assert.deepEqual(plans.map(item => item.bets), bets)
  for (const plan of plans) {
    assert.equal(plan.label, plan.front.length + '+' + plan.back.length)
    for (const [i, zone] of ['front', 'back'].entries()) {
      const values = plan[zone]
      assert.ok(values.every((x, j) => Number.isInteger(x) && x >= 1 && x <= limits[i] &&
        (j === 0 || x > values[j - 1])))
      assert.ok(plans[0][zone].every(num => values.includes(num)))
    }
  }
}

for (const game of ['ssq', 'dlt']) {
  test(game + ' 随机样例不需要历史数据，两端抽样及注数正确', () => {
    const first = recommend({ game }, () => 0)
    const last = recommend({ game }, () => 1 - Number.EPSILON)
    assert.notDeepEqual(first, last)
    checkPlans(game, first)
    checkPlans(game, last)
    for (const window of [30, 60, 100]) {
      const summary = analyze(game, history[game], window)
      checkPlans(game, summary.plans)
      assert.deepEqual(recommend(summary, () => 0), first)
      assert.equal(summary.front.fit.actual.length, window)
      assert.equal(summary.back.fit.fitted.length, window)
      assert.equal(summary.front.stats.reduce((n, s) => n + s.count, 0), window * first[0].front.length)
    }
  })

  test(game + ' 本地历史匹配结果可复算，单式和值贴近窗口末端拟合值', () => {
    const result = matchHistory(game, history[game], 30)
    checkPlans(game, result.plans)
    assert.deepEqual(result.plans, matchHistory(game, history[game], 30).plans)
    for (const zone of ['front', 'back']) {
      const actual = result.plans[0][zone].reduce((sum, num) => sum + num, 0)
      const fitted = result[zone].fit.fitted[29]
      assert.ok(Math.abs(actual - fitted) <= 0.5 + 1e-9)
    }
  })
}

test('本地单式在同和值候选中优先匹配高频号码，复式再按频数和号码顺序补充', () => {
  const sample = rows.map(row => ({ ...row, front: rows[0].front }))
  const { plans } = matchHistory('ssq', sample)
  assert.deepEqual(plans[0].front, [2, 3, 4, 5, 6, 7])
  assert.deepEqual(plans[4].front, [1, 2, 3, 4, 5, 6, 7, 8])
  assert.deepEqual(plans[2].back, [5, 7])
})

test('命令行默认展示两种彩票的历史样本，拒绝无效参数', () => {
  const file = require.resolve('../scripts/fit-picks')
  const run = (...args) => spawnSync(process.execPath, [file, ...args], { encoding: 'utf8' })
  const output = run()
  assert.equal(output.status, 0)
  assert.match(output.stdout, /双色球 · 近 30 期/)
  assert.match(output.stdout, /超级大乐透 · 近 30 期/)
  assert.match(output.stdout, /不预测开奖/)
  assert.notEqual(run('dlt', 'NaN').status, 0)
  assert.notEqual(run('all', '500000').status, 0)
  assert.notEqual(run('other').status, 0)
})

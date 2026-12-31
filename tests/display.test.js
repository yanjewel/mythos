const test = require('node:test')
const assert = require('node:assert/strict')
const history = require('../miniprogram/data/history')
const { games } = require('../miniprogram/utils/history')
const { summarize, replay } = require('../miniprogram/utils/model')
const { scale, closest } = require('../miniprogram/utils/chart')
const { archiveView, drawView, planView, statsView } = require('../miniprogram/utils/display')

for (const game of ['ssq', 'dlt']) {
  const rows = history[game]
  test(game + ' 复盘单式确为历史实开，所选两区的标准化偏差之和最小', () => {
    for (const n of [30, 60, 100]) {
      const summary = summarize(game, rows, n)
      const sample = replay(summary, rows)
      const pos = rows.findIndex(row => row.issue === sample.issue)
      assert.ok(pos >= 0 && pos < n)
      const base = sample.plans[0]
      assert.deepEqual(base.front, rows[pos].front)
      assert.deepEqual(base.back, rows[pos].back)
      const scores = rows.slice(0, n).map((r, i) =>
        ['front', 'back'].reduce((total, z) => {
          const { slope, intercept } = summary[z].fit
          const [k, m] = games[game][z]
          const sum = r[z].reduce((a, b) => a + b)
          return total + Math.abs(sum - (slope * (n - i) + intercept)) / (k * (m - k))
        }, 0))
      assert.ok(Math.abs(scores[pos] - Math.min(...scores)) < 1e-10)
      const view = planView(game, sample.plans, summary)
      assert.equal(view.options.length, 4)
      for (const p of view.options) {
        assert.ok(p.added.length)
        assert.equal(p.balls.length, new Set(p.balls.map(b => b.key)).size)
        for (const b of view.single.balls) assert.ok(p.balls.some(x => x.key === b.key))
      }
    }
  })

  test(game + ' 两区各窗口中坐标和点选期号一致，数据与拟合线都在可见范围', () => {
    for (const n of [30, 60, 100]) {
      const summary = summarize(game, rows, n)
      for (const zone of [summary.front, summary.back]) {
        const { fit } = zone
        for (const width of [260, 320, 380]) {
          const chart = scale(fit, width, 156)
          fit.actual.forEach((v, i) => {
            assert.equal(closest(fit, width, chart.x(i)), i)
            for (const value of [v, fit.fitted[i]]) {
              assert.ok(value >= chart.min && value <= chart.max)
            }
          })
          assert.equal(closest(fit, width, -12), 0)
          assert.equal(closest(fit, width, width + 10), n - 1)
        }
        const stats = statsView(zone, 'miss', n)
        assert.ok(stats.every(item => item.level >= 0 && item.level <= 4))
      }
    }
  })

  test(game + ' 历史可按日期和期号检索，翻页保持新到旧顺序', () => {
    const first = drawView(rows[0])
    assert.equal(first.balls.length, 7)
    assert.equal(archiveView(rows, rows[0].issue, 20).history[0].issue, first.issue)
    assert.equal(archiveView(rows, rows[0].date.replaceAll('-', '/'), 20).history[0].date, first.date)
    assert.equal(archiveView(rows, '1999-01-01', 20).matches, 0)
    const view = archiveView(rows, '', 20)
    assert.equal(view.history.length, 20)
    assert.equal(view.history[19].issue, rows[19].issue)
    assert.equal(view.more, true)
    assert.equal(archiveView(rows, '', rows.length).more, false)
  })
}

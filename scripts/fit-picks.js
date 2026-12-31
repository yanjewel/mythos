// 仅供本地复核历史特征，与小程序中的随机样例分开。
const { games } = require('../miniprogram/utils/history')
const { summarize, buildPlans } = require('../miniprogram/utils/model')

// 枚举所有单区单式组合。先比较末期拟合和值偏差，再比较号码累计出现次数。
// 号码从小到大遍历，条件相同时保留首个组合，以保证结果可复算。
function matchZone({ stats, fit }, take, extra) {
  const target = fit.fitted[fit.fitted.length - 1]
  const chosen = []
  let best
  let minGap = Infinity
  let maxCount = -1
  function visit(start, left, sum, count) {
    if (left === 0) {
      const gap = Math.abs(sum - target)
      const tied = Math.abs(gap - minGap) < 1e-9
      if ((tied && count > maxCount) || (!tied && gap < minGap)) {
        best = chosen.slice()
        minGap = gap
        maxCount = count
      }
      return
    }
    for (let i = start; i <= stats.length - left; i++) {
      const entry = stats[i]
      chosen.push(entry.num)
      visit(i + 1, left - 1, sum + entry.num, count + entry.count)
      chosen.pop()
    }
  }
  visit(0, take, 0, 0)
  const additions = stats
    .filter(entry => !best.includes(entry.num))
    .sort((a, b) => b.count - a.count || a.num - b.num)
    .slice(0, extra)
    .map(entry => entry.num)
  return best.concat(additions)
}

function matchHistory(game, draws, windowSize = 30) {
  const summary = summarize(game, draws, windowSize)
  const rules = games[game]
  const front = matchZone(summary.front, rules.front[0], 2)
  const back = matchZone(summary.back, rules.back[0], 1)
  summary.plans = buildPlans(game, front, back)
  return summary
}

function display(game, rows, n) {
  const { front, back, plans } = matchHistory(game, rows, n)
  const labels = game === 'ssq' ? ['红球', '蓝球'] : ['前区', '后区']
  const balls = numbers => numbers.map(num => String(num).padStart(2, '0')).join(' ')
  console.log(`\n${games[game].name} · 近 ${n} 期（${rows[n - 1].issue} 至 ${rows[0].issue}）`)
  const zones = [front, back]
  zones.forEach(({ fit }, i) => {
    console.log(`${labels[i]}和值  ${fit.formula}，R² = ${fit.r2.toFixed(4)}，末期拟合值 ${fit.fitted[n - 1].toFixed(2)}`)
  })
  for (const plan of plans) {
    console.log(`${plan.name} ${plan.label}（${plan.bets} 注）  ${balls(plan.front)}  +  ${balls(plan.back)}`)
  }
}

function main([game = 'all', windowSize = '30', ...extra]) {
  const history = require('../miniprogram/data/history')
  const keys = game === 'all' ? ['ssq', 'dlt'] : [game]
  const n = Number(windowSize)
  if (extra.length || !['ssq', 'dlt', 'all'].includes(game) ||
      !Number.isInteger(n) || n < 2 || keys.some(key => n > history[key].length)) {
    throw new Error('用法  node scripts/fit-picks.js [ssq|dlt|all] [期数]，期数从 2 到已有记录数，默认 30。')
  }
  console.log('历史特征匹配，仅回顾样本，不预测开奖，也不提高单注中奖概率。')
  console.log('x 从最早一期的 1 到最近一期的 n。单式先匹配末期拟合和值，偏差相同时选累计出现次数较高的组合。')
  console.log('复式按频次从高到低补号，同分时先取较小号码。')
  keys.forEach(key => display(key, history[key], n))
}

if (require.main === module) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

module.exports = { matchHistory }

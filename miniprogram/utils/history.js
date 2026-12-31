// Node 刷新脚本与微信端共用同一套来源和校验规则。
const PAGE_SIZE = 100
const HISTORY_SIZE = 200

const games = {
  ssq: { name: '双色球', front: [6, 33], back: [1, 16], days: [0, 2, 4] },
  dlt: { name: '超级大乐透', front: [5, 35], back: [2, 12], days: [1, 3, 6] }
}

function check(ok, message) {
  if (!ok) throw new Error(message)
}

function historyUrl(game, page = 1) {
  check(Number.isInteger(page) && page >= 1 && page <= HISTORY_SIZE / PAGE_SIZE, '无效的开奖页码')
  if (game === 'ssq') {
    return 'https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice' +
      '?name=ssq&issueCount=' + HISTORY_SIZE + '&pageNo=' + page + '&pageSize=' + PAGE_SIZE + '&systemType=PC'
  }
  check(game === 'dlt', '未知彩种')
  return 'https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry' +
    '?gameNo=85&provinceId=0&pageSize=' + PAGE_SIZE + '&isVerify=1&pageNo=' + page
}

function validBalls(balls, limits) {
  return Array.isArray(balls) && balls.length === limits[0] &&
    balls.every((n, i) => Number.isInteger(n) && n >= 1 && n <= limits[1] && (!i || n > balls[i - 1]))
}

function parseBall(value) {
  check(typeof value === 'string' && /^\d{1,2}$/.test(value), '开奖号码格式异常')
  return Number(value)
}

function validateHistory(game, rows) {
  check(game === 'ssq' || game === 'dlt', '未知彩种')
  check(Array.isArray(rows) && rows.length > 0, '未获取到开奖记录')
  const rule = games[game]
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
  let newerDay
  rows.forEach((row, i) => {
    check(row && typeof row.issue === 'string' && typeof row.date === 'string', '开奖记录格式错误')
    const { issue, date, front, back } = row
    const year = date.slice(0, 4)
    const seq = Number(issue.slice(-3))
    const prefix = game === 'ssq' ? year : year.slice(2)
    const label = rule.name + '第' + issue + '期'
    check(/^20\d{2}-\d{2}-\d{2}$/.test(date) && date <= today, label + '日期错误')
    const day = new Date(Date.UTC(Number(year), Number(date.slice(5, 7)) - 1, Number(date.slice(8))))
    check(day.toISOString().slice(0, 10) === date && rule.days.indexOf(day.getUTCDay()) >= 0, label + '开奖日异常')
    check(issue.slice(0, -3) === prefix && /^\d+$/.test(issue) && seq >= 1 && seq <= 158, label + '期号错误')
    check(validBalls(front, rule.front) && validBalls(back, rule.back), label + '号码异常')
    if (i > 0) {
      const newer = rows[i - 1]
      check(newer.date > date, label + '日期重复或顺序错误')
      const newerSeq = Number(newer.issue.slice(-3))
      const newerYear = newer.date.slice(0, 4)
      // 跨年后期号重置为 001。按现行开奖日安排，元旦前后相邻两期最多相隔三天。
      const next = newerYear === year
        ? newerSeq === seq + 1
        : newerSeq === 1 && newerDay - day <= 3 * 86400000
      check(next, label + '期号重复或不连续')
    }
    newerDay = day
  })
  return rows
}

function parsePage(game, data) {
  let list
  if (game === 'ssq') {
    check(data && data.state === 0, '中国福彩网未返回有效开奖信息')
    list = data.result
  } else {
    check(game === 'dlt' && data && data.success && data.value, '中国体彩网未返回有效开奖信息')
    list = data.value.list
  }
  check(Array.isArray(list) && list.length === PAGE_SIZE, '开奖数据页不完整')
  const rows = list.map(item => {
    if (game === 'ssq') {
      check(item && item.name === games.ssq.name, '双色球来源不匹配')
      return {
        issue: item.code,
        date: item.date.replace(/\([日一二三四五六]\)$/, ''),
        front: item.red.split(',').map(parseBall),
        back: [parseBall(item.blue)]
      }
    }
    check(item && item.lotteryGameName === games.dlt.name && String(item.lotteryGameNum) === '85', '大乐透来源不匹配')
    const balls = item.lotteryDrawResult.trim().split(/\s+/).map(parseBall)
    return {
      issue: item.lotteryDrawNum,
      date: item.lotteryDrawTime,
      front: balls.slice(0, 5),
      back: balls.slice(5)
    }
  })
  return validateHistory(game, rows)
}

module.exports = { games, historyUrl, parsePage, validateHistory, PAGE_SIZE, HISTORY_SIZE }

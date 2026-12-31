const test = require('node:test')
const assert = require('node:assert/strict')
const history = require('../miniprogram/data/history')
const { historyUrl, validateHistory, parsePage, HISTORY_SIZE, PAGE_SIZE } =
  require('../miniprogram/utils/history')

function toResponse(game, rows) {
  const twoDigits = n => String(n).padStart(2, '0')
  if (game === 'ssq') {
    const result = rows.map(row => ({
      name: '双色球',
      code: row.issue,
      date: row.date + '(' + '日一二三四五六'[new Date(row.date).getUTCDay()] + ')',
      red: row.front.map(twoDigits).join(','),
      blue: twoDigits(row.back[0])
    }))
    return { state: 0, result }
  }
  const list = rows.map(row => ({
    lotteryGameName: '超级大乐透',
    lotteryGameNum: '85',
    lotteryDrawTime: row.date,
    lotteryDrawNum: row.issue,
    lotteryDrawResult: row.front.concat(row.back).map(twoDigits).join(' ')
  }))
  return { success: true, value: { list } }
}

for (const game of ['ssq', 'dlt']) {
  const rows = history[game]
  test(game + ' 官方分页格式可还原内置快照', () => {
    assert.equal(rows.length, HISTORY_SIZE)
    assert.equal(validateHistory(game, rows), rows)
    for (let offset = 0; offset < HISTORY_SIZE; offset += PAGE_SIZE) {
      const url = new URL(historyUrl(game, 1 + offset / PAGE_SIZE))
      assert.equal(url.origin, game === 'ssq' ? 'https://www.cwl.gov.cn' : 'https://webapi.sporttery.cn')
      assert.equal(Number(url.searchParams.get('pageNo')), 1 + offset / PAGE_SIZE)
      assert.equal(Number(url.searchParams.get('pageSize')), PAGE_SIZE)
      const page = rows.slice(offset, offset + PAGE_SIZE)
      assert.deepEqual(parsePage(game, toResponse(game, page)), page)
    }
  })

  test(game + ' 拒绝错误来源、不完整页、缺期和乱序', () => {
    const other = game === 'ssq' ? 'dlt' : 'ssq'
    assert.throws(() => parsePage(game, toResponse(other, history[other].slice(0, PAGE_SIZE))))
    assert.throws(() => parsePage(game, toResponse(game, rows.slice(0, PAGE_SIZE - 1))))
    assert.throws(() => validateHistory(game, [rows[0], rows[0]]))
    assert.throws(() => validateHistory(game, [rows[1], rows[0]]))
    assert.throws(() => validateHistory(game, [rows[0], rows[2]]))
    const atYearStart = rows.findIndex(r => r.issue.endsWith('001'))
    if (atYearStart >= 0 && rows[atYearStart + 2]) {
      assert.throws(() => validateHistory(game, [rows[atYearStart], rows[atYearStart + 2]]))
    }
  })

  test(game + ' 拒绝不合法日期、期号、区域号码和重复号码', () => {
    const first = rows[0]
    const bad = [
      { date: first.date.slice(0, 4) + '-02-31' },
      { issue: first.issue.slice(0, -3) + '000' },
      { front: [first.front[1], ...first.front.slice(1)] },
      { front: first.front.slice(1) },
      { back: [0, ...first.back.slice(1)] },
      { back: [...first.back.slice(0, -1), game === 'ssq' ? 17 : 13] }
    ]
    for (const values of bad) {
      assert.throws(() => validateHistory(game, [{ ...first, ...values }]))
    }
  })
}

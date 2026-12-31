const snapshot = require('../data/history')
const { historyUrl, parsePage, validateHistory, HISTORY_SIZE, PAGE_SIZE } = require('./history')

const key = game => 'history-v1-' + game

function load(game, wxApi) {
  try {
    const rows = wxApi.getStorageSync(key(game))
    if (Array.isArray(rows) && rows.length === HISTORY_SIZE && rows[0].date >= snapshot[game][0].date) {
      return validateHistory(game, rows)
    }
  } catch (_) {
    // Invalid or unavailable storage must never prevent an offline launch.
  }
  return snapshot[game]
}

function getPage(game, page, wxApi) {
  return new Promise((resolve, reject) => {
    wxApi.request({
      url: historyUrl(game, page),
      timeout: 12000,
      success(res) {
        try {
          if (res.statusCode !== 200) throw new Error('开奖接口暂时不可用')
          resolve(parsePage(game, res.data))
        } catch (error) { reject(error) }
      },
      fail: reject
    })
  })
}

// Only replace the snapshot when all pages form one valid, continuous series.
// A draw published between requests must not result in a missing/duplicate row.
async function refresh(game, current, wxApi) {
  const jobs = []
  for (let i = 1; i <= HISTORY_SIZE / PAGE_SIZE; i++) jobs.push(getPage(game, i, wxApi))
  const rows = validateHistory(game, [].concat(...(await Promise.all(jobs))))
  if (rows.length !== HISTORY_SIZE || rows[0].date < current[0].date) throw new Error('数据不完整或已过期')
  let saved = true
  try { wxApi.setStorageSync(key(game), rows) } catch (_) { saved = false }
  return { rows, saved }
}

module.exports = { load, refresh }

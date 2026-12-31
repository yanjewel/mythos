// Node.js 18+，仅依赖内置模块。所有页面通过校验后才替换快照。
const fs = require('node:fs')
const path = require('node:path')
const { historyUrl, parsePage, validateHistory, PAGE_SIZE, HISTORY_SIZE } =
  require('../miniprogram/utils/history')

const target = path.join(__dirname, '../miniprogram/data/history.js')
const games = ['ssq', 'dlt']

async function download(game) {
  const rows = []
  for (let page = 1; page <= HISTORY_SIZE / PAGE_SIZE; page += 1) {
    const url = historyUrl(game, page)
    const response = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'error' })
    if (!response.ok) throw new Error(game + ' 第 ' + page + ' 页 HTTP ' + response.status)
    rows.push(...parsePage(game, await response.json()))
  }
  return validateHistory(game, rows)
}

function checkSnapshot(snapshot) {
  for (const game of games) {
    const rows = validateHistory(game, snapshot[game])
    if (rows.length !== HISTORY_SIZE) throw new Error(game + ' 记录数不符')
    const first = rows[0]
    const last = rows[rows.length - 1]
    console.log(game, rows.length + ' 期', last.date, last.issue, '至', first.date, first.issue)
  }
}

function save(snapshot) {
  const groups = games.map(game => {
    const rows = snapshot[game].map(row => '    ' + JSON.stringify(row))
    return '  "' + game + '": [\n' + rows.join(',\n') + '\n  ]'
  })
  const file = 'module.exports = {\n' + groups.join(',\n') + '\n}\n'
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const temp = target + '.' + process.pid + '.tmp'
  try {
    fs.writeFileSync(temp, file, { flag: 'wx' })
    fs.renameSync(temp, target)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}

async function main() {
  const args = process.argv.slice(2)
  if (args.length === 1 && args[0] === '--check') return checkSnapshot(require(target))
  if (args.length) throw new Error('用法：node scripts/update-history.js [--check]')
  const snapshot = {}
  const previous = fs.existsSync(target) ? require(target) : null
  for (const game of games) {
    snapshot[game] = await download(game)
    if (previous && previous[game][0].date > snapshot[game][0].date) {
      throw new Error(game + ' 接口数据早于当前快照，已放弃更新')
    }
  }
  checkSnapshot(snapshot)
  save(snapshot)
}

main().catch(err => {
  console.error('开奖数据校验或下载失败：', err.message, err.cause?.message || '')
  process.exitCode = 1
})

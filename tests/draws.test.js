const test = require('node:test')
const assert = require('node:assert/strict')
const { load, refresh } = require('../miniprogram/utils/draws')
const { PAGE_SIZE, historyUrl, parsePage } = require('../miniprogram/utils/history')
const snapshot = require('../miniprogram/data/history')

function response(game, rows) {
  const pad = n => String(n).padStart(2, '0')
  if (game === 'ssq') {
    const result = rows.map(row => ({
      name: '双色球', code: row.issue, date: row.date,
      red: row.front.map(pad).join(','), blue: pad(row.back[0])
    }))
    return { statusCode: 200, data: { state: 0, result } }
  }
  const list = rows.map(row => ({
    lotteryGameName: '超级大乐透', lotteryGameNum: '85',
    lotteryDrawTime: row.date, lotteryDrawNum: row.issue,
    lotteryDrawResult: row.front.concat(row.back).map(pad).join(' ')
  }))
  return { statusCode: 200, data: { success: true, value: { list } } }
}

// 手动触发微信回调，便于控制网络请求完成的顺序。
function mockWx() {
  const cache = new Map()
  const pages = {}
  const api = {
    getStorageSync: key => cache.get(key),
    setStorageSync: (key, value) => cache.set(key, value),
    request(options) {
      const page = new URL(options.url).searchParams.get('pageNo')
      pages[page] = options
    }
  }
  return { api, cache, pages }
}

for (const game of ['ssq', 'dlt']) {
  const rows = snapshot[game]
  const key = 'history-v1-' + game
  const first = response(game, rows.slice(0, PAGE_SIZE))
  const second = response(game, rows.slice(PAGE_SIZE))

  test(game + ' 两页逆序返回时，合并校验后一次性缓存，重启可读取', async () => {
    const { api, cache, pages } = mockWx()
    const result = refresh(game, rows, api)
    assert.equal(pages[1].url, historyUrl(game, 1))
    assert.equal(pages[2].url, historyUrl(game, 2))
    pages[2].success(second)
    await Promise.resolve()
    assert.equal(cache.size, 0)
    pages[1].success(first)
    const updated = await result
    assert.deepEqual(updated, { saved: true, rows })
    assert.equal(cache.size, 1)
    assert.equal(cache.get(key), updated.rows)
    assert.notEqual(updated.rows, rows)
    assert.equal(load(game, api), updated.rows)
  })

  test(game + ' 缓存缺失、过期、残缺、损坏或读取失败时回退至内置数据', () => {
    const { api, cache } = mockWx()
    assert.equal(load(game, api), rows)
    for (const bad of [
      [{ ...rows[0], date: rows[1].date }, ...rows.slice(1)],
      rows.slice(1),
      [rows[0], rows[0], ...rows.slice(2)],
      [null, ...rows.slice(1)]
    ]) {
      cache.set(key, bad)
      assert.equal(load(game, api), rows)
    }
    api.getStorageSync = () => { throw new Error('读取失败') }
    assert.equal(load(game, api), rows)
  })

  test(game + ' 断网、HTTP 错误和页面不完整时保留旧缓存', async () => {
    for (const [fail, expected] of [
      [request => request.fail(new Error('断网')), /断网/],
      [request => request.success({ statusCode: 503 }), /暂时不可用/],
      [request => request.success(response(game, rows.slice(PAGE_SIZE + 1))), /页不完整/]
    ]) {
      const { api, cache, pages } = mockWx()
      const previous = rows.slice()
      cache.set(key, previous)
      const result = refresh(game, previous, api)
      pages[1].success(first)
      fail(pages[2])
      await assert.rejects(result, expected)
      assert.equal(load(game, api), previous)
    }
  })

  test(game + ' 单页各自有效但翻页错位重复一期时拒绝覆盖', async () => {
    const { api, cache, pages } = mockWx()
    const shifted = response(game, rows.slice(PAGE_SIZE - 1, -1))
    assert.equal(parsePage(game, shifted.data).length, PAGE_SIZE)
    const result = refresh(game, rows, api)
    pages[1].success(first)
    pages[2].success(shifted)
    await assert.rejects(result, /日期重复/)
    assert.equal(cache.size, 0)
  })

  test(game + ' 接口最新日期早于当前记录时拒绝回退', async () => {
    const { api, cache, pages } = mockWx()
    const result = refresh(game, [{ date: '2099-12-31' }], api)
    pages[1].success(first)
    pages[2].success(second)
    await assert.rejects(result, /已过期/)
    assert.equal(cache.size, 0)
  })

  test(game + ' 缓存写入失败时仍返回校验通过的最新数据', async () => {
    const { api, pages } = mockWx()
    api.setStorageSync = () => { throw new Error('空间不足') }
    const result = refresh(game, rows, api)
    pages[1].success(first)
    pages[2].success(second)
    assert.deepEqual(await result, { rows, saved: false })
  })
}

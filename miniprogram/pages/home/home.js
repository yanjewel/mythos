const { summarize, recommend, replay } = require('../../utils/model')
const { games, drawView, archiveView, statsView, fitView, planView } = require('../../utils/display')
const draws = require('../../utils/draws')
const chart = require('../../utils/chart')

const tabs = [
  { id: 'trend', title: '走势分析' },
  { id: 'picks', title: '选号参考' },
  { id: 'archive', title: '开奖历史' }
]
const info = () => wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
const top = () => wx.pageScrollTo({ scrollTop: 0, duration: 0 })
const notify = title => wx.showToast({ title, icon: 'none' })

Page({
  data: {
    tabs, tab: 'trend', game: 'ssq', titleBar: 44, status: 20, periods: [30, 60, 100],
    zone: 'front', period: 30, mode: 'count', selected: -1, formulaOpen: false,
    busy: false, chartError: false, point: null, query: '', openIssue: '', openPlan: '', kind: 'sample'
  },

  onLoad() {
    const status = info().statusBarHeight || 0
    const capsule = wx.getMenuButtonBoundingClientRect()
    const titleBar = capsule && capsule.height && capsule.top >= status
      ? 2 * (capsule.top - status) + capsule.height : 44
    this.setData({ status, titleBar })
    this.savedPlans = {}
    this.records = { ssq: draws.load('ssq', wx), dlt: draws.load('dlt', wx) }
    this.showGame('ssq')
  },

  onReady() {
    this.ready = true
    this.paint()
  },

  onResize() { this.paint() },

  onUnload() { this.ready = false },

  showGame(game) {
    this.rows = this.records[game]
    this.limit = 20
    this.summary = summarize(game, this.rows, this.data.period)
    if (!this.savedPlans[game]) this.savedPlans[game] = recommend(this.summary)
    this.setData(Object.assign({
      game, config: games[game], total: this.rows.length,
      latest: drawView(this.rows[0]), query: '', openIssue: '', openPlan: '',
      formulaOpen: false
    }, this.analysisView(), this.plansView(),
    archiveView(this.rows, '', this.limit)), () => this.paint())
  },

  analysisView(zone = this.data.zone, mode = this.data.mode) {
    const s = this.summary[zone]
    return {
      mode, zone, selected: -1, point: null, period: this.summary.n,
      fit: fitView(s.fit), stats: statsView(s, mode, this.summary.n), chartError: false
    }
  },

  plansView(kind = this.data.kind) {
    const example = replay(this.summary, this.rows)
    const game = this.summary.game
    const plans = kind === 'sample' ? example.plans : this.savedPlans[game]
    return Object.assign({ kind, example, openPlan: '' }, planView(game, plans, this.summary))
  },

  changeKind(e) {
    this.setData(this.plansView(e.currentTarget.dataset.kind))
  },

  changeGame(e) {
    const game = e.currentTarget.dataset.game
    if (game === this.data.game) return
    this.showGame(game)
    top()
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (tab !== this.data.tab) this.setData({ tab }, () => this.paint())
    top()
  },

  changePeriod(e) {
    const period = Number(e.currentTarget.dataset.period)
    const game = this.data.game
    if (period === this.data.period) return
    this.summary = summarize(game, this.rows, period)
    this.setData(Object.assign(this.analysisView(), this.plansView()),
      () => this.paint())
  },

  changeZone() {
    const zone = this.data.zone === 'front' ? 'back' : 'front'
    this.setData(this.analysisView(zone), () => this.paint())
  },

  changeMode(e) {
    const mode = e.currentTarget.dataset.mode
    this.setData({ mode, selected: -1, stats: statsView(this.summary[this.data.zone], mode, this.summary.n) })
  },

  chooseNumber(e) {
    const i = Number(e.currentTarget.dataset.index)
    this.setData({ selected: i === this.data.selected ? -1 : i })
  },

  toggleFormula() { this.setData({ formulaOpen: !this.data.formulaOpen }) },

  paint() {
    if (!this.ready || this.data.tab !== 'trend') return
    wx.createSelectorQuery().in(this).select('#trend').fields({ node: true, size: true, rect: true })
      .exec(result => {
        if (!this.ready || this.data.tab !== 'trend') return
        const box = result[0]
        if (!box || !box.node || !box.width || !box.height) {
          this.setData({ chartError: true })
          return
        }
        this.canvasBox = box
        const point = this.data.point
        chart.draw(box.node, box.width, box.height, info().pixelRatio || 1,
          this.summary[this.data.zone].fit, this.rows, point ? point.index : -1)
      })
  },

  pickPoint(e) {
    if (!this.canvasBox) return
    const fit = this.summary[this.data.zone].fit
    const touch = e.changedTouches && e.changedTouches[0]
    const clientX = touch && typeof touch.clientX === 'number' ? touch.clientX : e.detail.x
    if (!Number.isFinite(clientX)) return
    const i = chart.closest(fit, this.canvasBox.width, clientX - this.canvasBox.left)
    const point = this.data.point && this.data.point.index === i ? null : {
      index: i, issue: this.rows[this.summary.n - 1 - i].issue,
      actual: fit.actual[i], fitted: fit.fitted[i].toFixed(1)
    }
    this.setData({ point }, () => this.paint())
  },

  shuffle() {
    const game = this.data.game
    this.savedPlans[game] = recommend(this.summary)
    this.setData(this.plansView('random'))
  },

  toggleOption(e) {
    const label = e.currentTarget.dataset.label
    this.setData({ openPlan: this.data.openPlan === label ? '' : label })
  },

  search(e) {
    const query = e.detail.value
    this.limit = 20
    this.setData(Object.assign({ query, openIssue: '' }, archiveView(this.rows, query, this.limit)))
  },

  moreDraws() {
    this.limit += 20
    this.setData(archiveView(this.rows, this.data.query, this.limit))
  },

  toggleDraw(e) {
    const issue = String(e.currentTarget.dataset.issue)
    this.setData({ openIssue: this.data.openIssue === issue ? '' : issue })
  },

  async update() {
    if (this.data.busy) return
    this.setData({ busy: true })
    const game = this.data.game
    const name = games[game].title
    try {
      const before = this.records[game]
      const { rows, saved } = await draws.refresh(game, before, wx)
      if (!this.ready) return
      this.records[game] = rows
      if (this.data.game === game) this.showGame(game)
      const message = rows[0].issue === before[0].issue ? '已核对至 ' : '已更新至 '
      notify(saved ? name + message + rows[0].issue + ' 期' : '更新成功，本次未能保存到本机')
    } catch (error) {
      if (this.ready) notify(error.offline ? '请在小程序内联网更新' : name + '更新失败，已保留本地数据')
    } finally {
      if (this.ready) this.setData({ busy: false })
    }
  }
})

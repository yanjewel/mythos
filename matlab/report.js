// Builds an offline comparison from the .m function's output, with no JS refitting.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const file = name => path.resolve(__dirname, name)
const read = name => fs.readFileSync(file(name), 'utf8').trim()

function prepare() {
  const { validateHistory } = require('../miniprogram/utils/history')
  const rows = validateHistory('dlt', require('../miniprogram/data/history').dlt)
  const data = rows.slice().reverse().map(r => [r.issue, r.date, ...r.back].join(','))
  fs.writeFileSync(file('dlt_history.csv'), ['issue,date,b1,b2', ...data, ''].join('\n'))
  console.log('已导出 ' + rows.length + ' 期。请重新运行 dlt_back 后再生成报告。')
}

function csv(name, header) {
  const [head, ...rows] = read(name).split(/\r?\n/)
  assert.equal(head, header)
  return rows.map(row => {
    const values = row.split(',')
    assert.equal(values.length, header.split(',').length)
    assert.ok(values.every(x => x && Number.isFinite(Number(x))))
    return values.map(Number)
  })
}

function build() {
  const [head, ...lines] = read('dlt_history.csv').split(/\r?\n/)
  assert.equal(head, 'issue,date,b1,b2')
  const draws = lines.map(line => {
    const [issue,date,a,b] = line.split(',')
    assert.match(issue,/^\d{5}$/)
    assert.match(date,/^\d{4}-\d{2}-\d{2}$/)
    assert.ok(+a >= 1 && +b <= 12 && +a < +b)
    return { issue, date, back:[+a,+b] }
  })
  const scores = csv('results/scores.csv', 'a,b,probability')
  const tests = csv('results/backtest.csv', 'issue,ma,mb,ha,hb,a,b,p_actual,p_top')
  const [beta] = csv('results/coefficients.csv','w10,w30,gap,pair')
  assert.equal(tests.length,draws.length-100)
  assert.ok(tests.length > 0)
  tests.forEach(([issue,ma,mb,ha,hb,a,b,actual,top],i)=>{
    assert.equal(issue,+draws[100+i].issue,'期号不一致，请重新执行 dlt_back')
    assert.deepEqual([a,b],draws[100+i].back)
    assert.ok(actual>0 && top<=1 && top>=actual-1e-12)
  })
  assert.equal(scores.length,66)
  assert.equal(new Set(scores.map(([a,b])=>a+','+b)).size,66)
  assert.ok(scores.every(([a,b,p])=>a>=1 && b<=12 && a<b && p>0 && p<1))
  assert.ok(Math.abs(scores.reduce((sum,s)=>sum+s[2],0)-1)<1e-10)
  const art = fs.readFileSync(file('../miniprogram/assets/koi.svg')).toString('base64')
  const html = read('report.tpl').replace('ARTDATA','data:image/svg+xml;base64,'+art)
    .replace('/*RESULTS*/',()=>JSON.stringify({draws,scores,tests,beta}))
  fs.mkdirSync(file('../dist'),{recursive:true})
  fs.writeFileSync(file('../dist/dlt-back.html'),html)
  console.log('dist/dlt-back.html  截至第 '+draws.at(-1).issue+' 期，已核对 '+tests.length+' 期回测记录。')
}
if (process.argv[2]==='--prepare') prepare()
else build()

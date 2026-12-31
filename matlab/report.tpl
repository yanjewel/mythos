<!doctype html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>彩球笔记 · 大乐透后区</title>
<style>
*{box-sizing:border-box}body{background:#f8f1e7;font:15px/1.65 "PingFang SC","Microsoft YaHei",sans-serif;color:#45261e;margin:0;font-variant-numeric:tabular-nums}main{max-width:510px;margin:auto;padding-bottom:24px}
header{background:#c9282a url(ARTDATA) no-repeat center/100% 100%;aspect-ratio:750/390;color:#ffecc2;padding:5% 6%}
h1{font:clamp(30px,9.7vw,52px)/1.4 STXingkai,KaiTi,serif;margin:4% 0 1%}header div{font-size:15px;letter-spacing:1px}section{background:#fffefa;border-radius:18px;padding:18px;margin:14px;box-shadow:0 7px 16px #63280608}
section:first-of-type{margin-top:-9%;position:relative}h2{font-size:17px;margin:0 0 9px}h2:before{content:"";display:inline-block;vertical-align:middle;width:4px;height:16px;background:#bd3525;margin:-3px 8px 0 0;border-radius:3px}p{margin:8px 0 0}small,footer{display:block;color:#815d51;font-size:13px}
nav,.balls,.actions,.row{display:flex;align-items:center;justify-content:space-between;gap:6px}nav{padding:4px;border-radius:14px;background:#f7ede2;margin-bottom:16px}nav button{flex:1;font-weight:600;color:#805847;background:transparent;padding:9px 4px}
nav button[aria-pressed=true]{background:#bd3525;color:white;box-shadow:0 2px 7px #962e1a26}
.balls{justify-content:center;gap:23px;margin:14px 0;text-align:center}
.ball{width:61px;height:61px;border-radius:99px;color:white;background:radial-gradient(ellipse at 35% 10%,#8bcfff,#3c86fb 40%,#2455bc);font:bold 30px/61px Arial;box-shadow:0 4px 9px #3863ca26}
.choice{border-top:1px dashed #e6d4c7;padding-top:10px;font-size:14px}
button,select{font:inherit;font-size:14px;border:none;padding:9px 12px;border-radius:10px;background:#f6eadf;color:#963224;cursor:pointer}select{flex:1;min-width:0}button:disabled{opacity:.4;cursor:default}
.actions{margin:12px 0}summary{cursor:pointer;font-weight:bold;color:#a43127;margin-top:12px;font-size:14px}footer{text-align:center;padding:0 14px}a{color:#994332}.tip{border-radius:10px;background:#f8eee5;color:#882d20;padding:10px 12px;font-size:14px}.row{margin-top:7px}.row b{font-family:Arial}.row span{color:#846557}
table{border-collapse:collapse;width:100%;font-size:14px;margin:10px 0;text-align:center}td,th{padding:8px 2px;border-bottom:1px solid #efe7df}th{color:#865e50;font-weight:500;font-size:13px}td:first-child,th:first-child{text-align:left;padding-left:4px}tr.hit{color:#a3281a;background:#fff1e6;font-weight:600}
details p{font-size:14px}#rank{max-height:296px;overflow:auto}code{display:block;word-break:break-word;background:#f7efe6;border-radius:10px;padding:10px;margin-top:8px;font-size:13px}button:focus-visible,summary:focus-visible,select:focus-visible{outline:2px solid #b34f2c}
@media(max-width:365px){section{padding:14px;margin:10px}table{font-size:13px}td,th{padding:6px 1px}nav button{font-size:13px}header div{font-size:13px}}
</style></head>
<body><main>
<header><div>彩球笔记 · 大乐透</div><h1>后区参考</h1><div>锦鲤迎福 · 往期复盘</div></header>
<section>
<nav aria-label="选号模式"><button id="simple">简单 · 近 30 期</button><button id="advanced">高级 · MATLAB</button></nav>
<div aria-live="polite"><h2 id="title"></h2><small id="range"></small><div class="balls" id="balls"></div><div class="choice" id="explain"></div></div>
<details><summary id="more"></summary><div id="rank"></div></details>
</section>
<section>
<h2>同一段历史，哪种方法表现更好？</h2>
<small id="scope"></small>
<table><thead><tr><th>选法</th><th>对 2 个</th><th>对 1 个</th><th>对 0 个</th></tr></thead><tbody id="counts"></tbody></table>
<p class="tip" id="verdict"></p>
<small>随机一行是理论期望，可能有小数。只统计后区的两个球，不代表整注中奖。</small>
<details><summary>模型怎么算？</summary>
<p>模型同时给 66 种组合打分。每个组合都有四项记录，分别是两个号码最近 10 期、30 期的出现总次数，两者当前遗漏期数之和，以及近 30 期同期开出的次数。遗漏最多计 30 期。</p>
<code id="formula"></code>
<p>条件 Logit 模型用带 L2 正则的最大似然估计拟合四个系数，惩罚强度固定为 2。分数经过 Softmax 归一化后合计为 100%。这里的模型权重不代表真实中奖概率。</p>
<p id="loss"></p></details>
</section>
<section><h2>逐期对照</h2><small>选中一期，看看当时只用此前的数据会选出什么。</small>
<div class="actions"><button id="older">早一期</button><select id="issue" aria-label="回测期号"></select><button id="newer">晚一期</button></div>
<small id="seen"></small><div id="review"></div>
</section>
<footer>中国体彩网公开数据 · <a href="https://static.sporttery.cn/res_1_0/cmsv2/upload/docfile/202601/1511220935li.pdf#page=6">开奖规则</a><br>仅供统计研究，历史拟合无法可靠预测下一期开奖。</footer>
</main>
<script>
const {draws,scores,tests,beta}=/*RESULTS*/
const el=id=>document.getElementById(id)
const pad=x=>String(x).padStart(2,'0')
const pair=v=>v.slice(0,2).map(pad).join('　')
const pct=x=>(100*x).toFixed(3)+'%'
const latest=draws.at(-1)
const sample=draws.slice(-30).reverse()
const hot=Array.from({length:12},(_,i)=>{
  const num=i+1, chosen=sample.filter(d=>d.back.includes(num))
  return {num,count:chosen.length,miss:chosen.length?sample.indexOf(chosen[0]):30}
}).sort((a,b)=>b.count-a.count || a.miss-b.miss || a.num-b.num)
const ranked=scores.sort((a,b)=>Math.abs(b[2]-a[2])<1e-12?0:b[2]-a[2])
const hit=(row,start)=>row.slice(start,start+2).filter(n=>row.slice(5,7).includes(n)).length
const stats=start=>[2,1,0].map(n=>tests.filter(r=>hit(r,start)===n).length)
const count=tests.length, random=[1,20,45].map(n=>(count*n/66).toFixed(2))
const model=stats(1),freq=stats(3)
function tr(cells,on=false){return '<tr class="'+(on?'hit':'')+'">'+cells.map(v=>'<td>'+v+'</td>').join('')+'</tr>'}
function mode(advanced) {
  el('advanced').setAttribute('aria-pressed',advanced)
  el('simple').setAttribute('aria-pressed',!advanced)
  el('title').textContent=advanced?'下一期 · 模型排名第一的组合':'最近 30 期出现最多的两个号'
  el('range').textContent='截至第 '+latest.issue+' 期 · '+latest.date+' · '+(advanced?draws.length+' 期数据':'近 30 期')
  const chosen=advanced?ranked[0].slice(0,2):hot.slice(0,2).map(x=>x.num).sort((a,b)=>a-b)
  el('balls').innerHTML=chosen.map(x=>'<div class="ball">'+pad(x)+'</div>').join('')
  el('explain').textContent=advanced?
    '模型给这组的权重为 '+pct(ranked[0][2])+'，与平均分配的 '+pct(1/66)+' 很接近。排名第一不代表下期更容易开出。':
    hot.slice(0,2).map(x=>pad(x.num)+' 出现 '+x.count+' 次').join('，')+'。次数相同优先选最近开过的，再选小号。'
  el('more').textContent=advanced?'查看 66 组拟合排名':'查看 12 个号码的次数和遗漏'
  el('rank').innerHTML='<table>'+(advanced?tr(['排名','组合','模型权重'])+ranked.map((r,i)=>tr([i+1,pair(r),pct(r[2])],i===0)).join(''):
    tr(['号码','出现次数','遗漏期数'])+hot.map((r,i)=>tr([pad(r.num),r.count,(r.miss===30?'≥':'')+r.miss],i<2)).join(''))+'</table>'
  el('rank').scrollTop=0
  el('counts').innerHTML=tr(['MATLAB',...model],advanced)+tr(['近 30 期',...freq],!advanced)+tr(['随机期望',...random])
}
el('scope').textContent='第 '+tests[0][0]+' 至 '+tests.at(-1)[0]+' 期，共 '+count+' 期。每次仅使用目标期之前的数据，重新拟合。'
el('verdict').textContent='两球全对，模型有 '+model[0]+' 期，频次法有 '+freq[0]+' 期。单次回测不能证明哪种方法能提高命中率。'
el('formula').textContent='s = '+beta.map((w,i)=>(i && w>=0?'+ ':'')+w.toFixed(5)+' × '+['10期次数/10','30期次数/30','遗漏和/60','同开次数/30'][i]).join(' ')+'。权重 = exp(s) / Σ exp(s)'
const loss=-tests.reduce((s,x)=>s+Math.log(x[7]),0)/count
el('loss').textContent='平均对数损失越低，模型给实际开奖组合分配的权重整体越高。模型为 '+loss.toFixed(5)+'，均匀分配为 '+Math.log(66).toFixed(5)+'。'
el('simple').onclick=()=>mode(false)
el('advanced').onclick=()=>mode(true)
mode(true)
const issue=el('issue')
tests.slice().reverse().forEach((x,i)=>issue.add(new Option('第 '+x[0]+' 期',count-i-1)))
const line=(k,v)=>'<div class="row"><span>'+k+'</span><b>'+v+'</b></div>'
function show(i) {
  const t=tests[i]
  issue.value=i
  el('older').disabled=i===0
  el('newer').disabled=i===count-1
  el('seen').textContent='当时已知 '+(100+i)+' 期，最新是第 '+draws[i+99].issue+' 期'
  const result=j=>pair(t.slice(j))+'（对 '+hit(t,j)+' 个）'
  el('review').innerHTML=line('实际开出',pair(t.slice(5)))+line('MATLAB 模型',result(1))+line('近 30 期',result(3))
}
issue.onchange=()=>show(+issue.value)
el('older').onclick=()=>show(+issue.value-1)
el('newer').onclick=()=>show(+issue.value+1)
show(count-1)
</script></body></html>

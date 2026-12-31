// Offline smoke test for the home page. Only the WXML features used here are mapped.
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../miniprogram')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const pagePath = JSON.parse(read('app.json')).pages[0]
const assets = Object.fromEntries(fs.readdirSync(path.join(root, 'assets')).filter(n => n.endsWith('.svg'))
  .map(n => ['/assets/' + n, 'data:image/svg+xml;base64,' + Buffer.from(read('assets/' + n)).toString('base64')]))

// Bundle the page's own static requires, without a browser-side JS evaluator.
const modules = {}
function bundle(id) {
  if (!Object.hasOwn(modules, id)) {
    modules[id] = ''
    modules[id] = read(id + '.js').replace(/\brequire\(['"](\.[^'"]+)['"]\)/g, (_, rel) => {
      const next = path.posix.join(path.posix.dirname(id), rel).replace(/\.js$/, '')
      return 'require(' + JSON.stringify(bundle(next)) + ')'
    })
  }
  return id
}
bundle(pagePath)

// Compile trusted template expressions at build time. Display data is always passed
// as text or a DOM property, never interpolated into markup or executable code.
function compile(wxml) {
  const names = new Set()
  function expr(value) {
    const parts = value.split(/\{\{([\s\S]*?)\}\}/)
    const terms = parts.map((s, i) => {
      if (!(i % 2)) return s ? JSON.stringify(s) : ''
      for (const id of s.replace(/'(?:\\.|[^'])*'/g, '').match(/(?<![\w$.])[a-zA-Z_$][\w$]*/g) || []) {
        if (!['true', 'false', 'null', 'undefined'].includes(id)) names.add(id)
      }
      return '(' + s + ')'
    }).filter(Boolean)
    return terms.length > 1 ? '[' + terms.join(',') + '].join("")' : terms[0] || '""'
  }
  const stack = [{ children: [] }]
  function close(tag) {
    const node = stack.pop()
    if (!node || node.tag !== tag) throw new Error('WXML 标签不匹配 ' + tag)
    const a = node.attrs
    const props = Object.keys(a).filter(k => !k.startsWith('wx:')).map(k => JSON.stringify(k) + ':' + expr(a[k]))
    let out = '[' + node.children.join(',') + ']'
    if (tag !== 'block') out = '{tag:"' + (tag === 'image' ? 'img' : tag) + '",props:{' + props + '},children:' + out + '}'
    if (a['wx:if']) out = '(' + expr(a['wx:if']) + '?' + out + ':null)'
    if (a['wx:for']) {
      const args = [a['wx:for-item'] || 'item', a['wx:for-index'] || 'index']
      out = '(' + expr(a['wx:for']) + '||[]).map((' + args.join(',') + ')=>(' + out + '))'
    }
    stack.at(-1).children.push(out)
  }
  for (const [part] of wxml.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(?:[^">]|"[^"]*")*>|[^<]+/g)) {
    if (part.startsWith('</')) close(part.slice(2, -1).trim())
    else if (part.startsWith('<')) {
      const tag = part.match(/^<([\w-]+)/)[1]
      const attrs = Object.fromEntries(Array.from(part.matchAll(/([\w:-]+)="([^"]*)"/g), m => [m[1], m[2]]))
      stack.push({ tag, attrs, children: [] })
      if (part.endsWith('/>')) close(tag)
    } else if (part.trim()) stack.at(-1).children.push(expr(part.trim()))
  }
  if (stack.length !== 1) throw new Error('WXML 未闭合')
  return '({ ' + [...names].join(',') + ' }) => [' + stack[0].children.join(',') + ']'
}

function run(entry, factories, images, template) {
  const phone = document.querySelector('#phone')
  const host = document.querySelector('page')
  const toast = document.querySelector('#toast')
  let page, timer
  const cache = {}
  function require(id) {
    if (!cache[id]) {
      const module = cache[id] = { exports: {} }
      factories[id](module, module.exports, require, wx, Page)
    }
    return cache[id].exports
  }
  const wx = {
    getWindowInfo: () => ({ statusBarHeight: 8, pixelRatio: devicePixelRatio, windowWidth: host.clientWidth }),
    getMenuButtonBoundingClientRect: () => ({ top: 14, height: 32, bottom: 46, left: host.clientWidth - 98 }),
    getStorageSync: key => JSON.parse(localStorage.getItem(key)),
    setStorageSync: (key, val) => localStorage.setItem(key, JSON.stringify(val)),
    pageScrollTo: ({ scrollTop }) => { host.scrollTop = scrollTop },
    request: opts => opts.fail({ offline: true, errMsg: '请在小程序内联网更新' }),
    showToast({ title, duration = 2000 }) {
      clearTimeout(timer)
      toast.textContent = title
      timer = setTimeout(() => { toast.textContent = '' }, duration)
    },
    createSelectorQuery() {
      return {
        in() { return this },
        select(sel) { this.sel = sel; return this },
        fields() { return this },
        exec(callback) {
          const node = host.querySelector(this.sel)
          if (!node) return callback([null])
          const { left, top, width, height } = node.getBoundingClientRect()
          callback([{ node, left: left - phone.getBoundingClientRect().left, top, width, height }])
        }
      }
    }
  }
  // Reuse DOM nodes across setData calls to preserve focus, scroll and canvas pixels.
  function patch(parent, children) {
    const list = children.flat(Infinity)
    list.forEach((v, i) => {
      let el = parent.childNodes[i]
      const tag = v?.tag
      if (!el || el.localName !== (tag || undefined)) {
        const next = tag ? document.createElement(tag) : document.createTextNode('')
        if (el) el.replaceWith(next)
        else parent.appendChild(next)
        el = next
      }
      if (!tag) {
        el.nodeValue = String(v ?? '')
        return
      }
      const a = v.props
      const dataset = {}
      el.className = a.class || ''
      el.style.cssText = String(a.style || '').replace(/(-?[\d.]+)rpx/g, 'calc(var(--rpx) * $1)')
      el.id = a.id || ''
      for (const k in a) {
        if (k.startsWith('data-')) {
          dataset[k.slice(5)] = a[k]
          el.setAttribute(k, a[k])
        }
      }
      if (tag === 'img' && images[a.src] && el.src !== images[a.src]) el.src = images[a.src]
      if (tag === 'input') {
        el.placeholder = a.placeholder || ''
        if (a.maxlength) el.maxLength = Number(a.maxlength)
        if ('value' in a && el.value !== a.value) el.value = a.value ?? ''
        el.oninput = () => page[a.bindinput]({ currentTarget: { dataset }, detail: { value: el.value } })
      }
      el.onclick = a.bindtap ? e => page[a.bindtap]({
        currentTarget: { dataset }, detail: { x: e.clientX - phone.getBoundingClientRect().left, y: e.clientY }
      }) : null
      if (a.bindtap) el.style.cursor = 'pointer'
      patch(el, v.children)
    })
    while (parent.childNodes.length > list.length) parent.lastChild.remove()
  }
  function Page(options) {
    page = options
    let loaded = false
    page.setData = (changes, callback) => {
      Object.assign(page.data, changes)
      if (loaded) patch(host, template(page.data))
      callback?.call(page)
    }
    page.onLoad?.({})
    loaded = true
    page.setData({})
    page.onReady?.()
    window.addEventListener('resize', () => page.onResize?.({ size: wx.getWindowInfo() }))
    window.addEventListener('pagehide', () => page.onUnload?.())
  }
  require(entry)
}

const css = (read('app.wxss') + '\n' + read(pagePath + '.wxss'))
  .replace(/\bimage(?=\s*[,{}])/g, 'img').replace(/(-?[\d.]+)rpx/g, 'calc(var(--rpx) * $1)')
const sources = Object.entries(modules).map(([id, js]) =>
  JSON.stringify(id) + ':(module,exports,require,wx,Page)=>{\n' + js + '\n}')
const app = '(' + run + ')(' + JSON.stringify(pagePath) + ',{' + sources.join(',') + '},' +
  JSON.stringify(assets) + ',' + compile(read(pagePath + '.wxml')) + ')'

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>彩球笔记 · 离线预览</title>
<style>
body{margin:0;background:#e9edec}
#phone{--rpx:calc(min(100vw,430px)/750);width:min(100vw,430px);margin:auto;height:100vh;height:100dvh;overflow:hidden;transform:translateZ(0)}
page,view{display:block}
page{height:100%;overflow:auto;scrollbar-width:none}
page::-webkit-scrollbar{display:none}
input{font:inherit;color:inherit;border:0;outline:0;background:transparent;padding:0}
#menu{position:absolute;top:14px;right:10px;display:flex;align-items:center;justify-content:space-evenly;width:86px;height:30px;border:1px solid #1112;border-radius:18px;background:#ffffffad;pointer-events:none;z-index:999}
#menu::before{content:"";width:5px;height:5px;background:#111;border-radius:100%;box-shadow:-7px 0 0 -0.7px #111,7px 0 0 -0.7px #111;margin:0 6px}
#menu i{width:1px;height:16px;background:#1112}
#menu::after{content:"";width:14px;height:14px;background:radial-gradient(#111 0 3px,transparent 3.5px);border:2px solid #111;border-radius:100%}
#toast:not(:empty){position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);pointer-events:none;padding:12px 18px;border-radius:8px;background:#222e;color:white;text-align:center;font:14px/1.5 sans-serif;z-index:1000}
${css}
</style></head><body><main id="phone"><page></page><aside id="menu"><i></i></aside><div id="toast"></div></main>
<script>${app.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
const output = path.resolve(root, '../dist/preview.html')
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, html)
console.log(output)

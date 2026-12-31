// Geometry is in CSS pixels. Only the backing store is scaled for retina screens.
function scale(fit, width, height) {
  const all = fit.actual.concat(fit.fitted)
  const lo = Math.min(...all)
  const hi = Math.max(...all)
  const step = [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 40, 50, 60].find(s =>
    (Math.floor(lo / s) + 4) * s >= hi) || 65
  const min = Math.floor(lo / step) * step
  const max = min + 4 * step
  const left = 27
  const right = width - 11
  const top = 12
  const bottom = height - 25
  const x = i => left + (right - left) * i / Math.max(1, fit.actual.length - 1)
  const y = v => bottom - (bottom - top) * (v - min) / (max - min)
  return { x, y, left, right, top, bottom, min, max, step }
}

function closest(fit, width, horizontal) {
  const { left, right } = scale(fit, width, 160)
  const last = fit.actual.length - 1
  return Math.max(0, Math.min(last, Math.round((horizontal - left) * last / (right - left))))
}

function draw(canvas, width, height, dpr, fit, rows, selected) {
  const { x, y, left, right, top, bottom, min, step } = scale(fit, width, height)
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  const ctx = canvas.getContext('2d')
  ctx.scale(dpr, dpr)
  const vals = fit.actual
  const last = vals.length - 1

  function stroke(points, color, weight, dash) {
    ctx.beginPath()
    ctx.setLineDash(dash || [])
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.moveTo(points[0][0], points[0][1])
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
    ctx.stroke()
  }

  function spot(i, radius, color) {
    ctx.beginPath()
    ctx.arc(x(i), y(vals[i]), radius, 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill()
  }

  ctx.font = '11px sans-serif'
  ctx.textAlign = 'right'
  ctx.fillStyle = '#728883'
  ctx.textBaseline = 'middle'
  for (let i = 0; i <= 4; i++) {
    const v = min + step * i
    stroke([[left, y(v)], [right, y(v)]], '#dce7e3', .8, i ? [3, 3] : [])
    ctx.fillText(String(v), left - 6, y(v))
    const idx = Math.round(i * last / 4)
    ctx.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center'
    ctx.fillText(rows[last - idx].issue.slice(-3), x(idx), bottom + 15)
    ctx.textAlign = 'right'
  }

  const points = vals.map((v, i) => [x(i), y(v)])
  const shade = ctx.createLinearGradient(0, top, 0, bottom)
  shade.addColorStop(0, 'rgba(3,169,136,.23)')
  shade.addColorStop(1, 'rgba(3,169,136,.015)')
  ctx.lineJoin = 'round'
  stroke(points, '#00997e', vals.length <= 30 ? 1.9 : 1.4)
  ctx.lineTo(right, bottom)
  ctx.lineTo(left, bottom)
  ctx.closePath()
  ctx.fillStyle = shade
  ctx.fill()
  stroke([[left, y(fit.fitted[0])], [right, y(fit.fitted[last])]], '#f19d35', 1.9, [5, 4])
  if (vals.length <= 30) {
    vals.forEach((_, i) => {
      spot(i, 2.5, '#00997e')
      spot(i, 1.1, '#ffffff')
    })
  }
  if (selected >= 0) stroke([[x(selected), top], [x(selected), bottom]], '#6a9489', 1, [3, 3])
  const pin = selected >= 0 ? selected : last
  spot(pin, 7, 'rgba(0,148,116,.15)')
  spot(pin, 4.7, '#ffffff')
  spot(pin, 3.4, '#007b64')
}

module.exports = { draw, closest, scale }

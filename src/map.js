import {
  scale,
  point,
  sites,
  roads,
  paths,
  lake,
  park,
  souk,
  buildings,
  burj,
  fixtures,
  forecourt,
  forecourtRadius,
} from './layout.js'
import { directions } from './rules.js'
const centre = point(512, 390)
export function line(c, nodes, color, width, fill = false) {
  c.beginPath()
  for (const p of nodes) c.lineTo(p.x, p.z)
  if (fill) {
    c.closePath()
    c.fillStyle = color
    c.fill()
  } else {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
}
export function dot(c, x, z, r, col) {
  c.fillStyle = col
  c.beginPath()
  c.arc(x, z, r, 0, Math.PI * 2)
  c.fill()
}
export function base(c, terrain = false) {
  c.lineCap = c.lineJoin = 'round'
  c.fillStyle = terrain ? '#c08c7e' : '#33324b'
  c.fillRect(-120, -120, 1000, 820)
  for (const b of buildings) {
    c.save()
    c.translate(b.x, b.z)
    c.rotate(-b.angle)
    c.fillStyle = terrain ? '#976975' : '#27263e'
    c.fillRect(-b.w * 0.5 - 5, -b.d * 0.5 - 5, b.w + 10, b.d + 10)
    c.restore()
  }
  if (terrain) {
    for (const b of buildings) {
      c.save()
      c.translate(b.x, b.z)
      c.rotate(-b.angle)
      c.fillStyle = '#65734e'
      c.fillRect(-b.w * 0.5 - 6, -b.d * 0.5 - 6, b.w + 12, b.d + 12)
      c.fillStyle = '#f8b989'
      c.fillRect(-b.w * 0.5 - 3, -b.d * 0.5 - 3, b.w + 6, b.d + 6)
      c.fillStyle = '#a5635c'
      c.fillRect(-b.w * 0.5 - 1, -b.d * 0.5 - 1, b.w + 2, b.d + 2)
      c.restore()
    }
    for (const [x, z, a, b, rotation] of [
      [576, 315, 88, 22, 0.24],
      [687, 322, 35, 19, -0.7],
      [715, 446, 12, 74, 0.1],
      [226, 333, 35, 15, 0.24],
      [203, 572, 58, 14, 0.2],
      [164, 292, 40, 16, 0.21],
      [237, 479, 27, 15, 0.3],
      [149, 383, 44, 12, 0.3],
      [843, 668, 52, 10, 0],
      [591, 140, 41, 11, -0.5],
      [241, 92, 50, 12, 0.22],
      [311, 159, 70, 21, -0.13],
      [517, 695, 20, 34, 0.4],
      [233, 628, 44, 17, 0.6],
      [386, 380, 14, 30, 0.1],
      [96, 455, 20, 64, -0.33],
    ]) {
      c.save()
      c.translate(x * scale, z * scale)
      c.rotate(rotation)
      for (const [ratio, color] of [
        [1, '#ffcb94'],
        [0.93, '#6f764f'],
        [0.64, '#82905b'],
      ]) {
        c.fillStyle = color
        c.beginPath()
        c.ellipse(0, 0, a * scale * ratio, b * scale * ratio, 0, 0, Math.PI * 2)
        c.fill()
      }
      c.restore()
    }
  }
  dot(c, burj.x, burj.z, 55, terrain ? '#637258' : '#335457')
  for (const r of [45, 37, 29, 25])
    dot(
      c,
      burj.x,
      burj.z,
      r,
      terrain
        ? r % 2 && r !== 37 && r !== 25
          ? '#d8a282'
          : '#778360'
        : r === 37 || r === 25
          ? '#37605b'
          : '#676178',
    )
  if (terrain) {
    // Wide stone promenade and inset paving bands at the lake edge.
    line(c, lake, '#977c71', 13)
    line(c, lake, '#efbf90', 12)
    line(c, lake, '#d79677', 7)
    line(c, lake, '#fac998', 6)
  }
  line(c, lake, terrain ? '#238bad' : '#286184', 0, true)
  line(c, lake, terrain ? '#ffe2b0' : '#6aa8bb', terrain ? 1 : 1.55)
  for (const island of [park, souk]) {
    line(
      c,
      island,
      island === park ? (terrain ? '#6f8753' : '#34776b') : terrain ? '#dfa273' : '#4a4057',
      0,
      true,
    )
    line(c, island, terrain ? '#fed198' : '#79abb3', 1.45)
  }
  if (terrain) {
    for (const centre of [
      point(236, 488),
      point(504, 300),
      point(684, 374),
      point(605, 626),
      point(386, 273),
    ]) {
      for (const [r, col] of [
        [6.5, '#bc816c'],
        [6.1, '#ffcb94'],
        [4.4, '#db9472'],
        [4, '#748559'],
      ])
        dot(c, centre.x, centre.z, r, col)
    }
  }
  for (const p of paths) line(c, p, terrain ? '#f0c196' : '#a19a98', terrain ? 3 : 2)
  for (const [extra, color] of [
    [3, terrain ? '#f4b77d' : '#292942'],
    [2.62, terrain ? '#c88a7b' : '#aaa0a3'],
    [0, terrain ? '#463f59' : '#756f85'],
  ]) {
    dot(c, forecourt.x, forecourt.z, forecourtRadius + extra, color)
    for (const { line: p, width } of roads) line(c, p, color, 2 * (width + extra))
  }
  if (terrain) return
  for (const { line: p } of roads) line(c, p, '#e1c3a5', 1.25)
  for (const b of buildings) {
    if (b.type === 'burj') continue
    c.save()
    c.translate(b.x, b.z)
    c.rotate(-b.angle)
    c.fillStyle = b.type === 'mall' ? '#685173' : '#544963'
    c.fillRect(-b.w / 2, -b.d / 2, b.w, b.d)
    c.fillStyle = '#ffcb981d'
    c.fillRect(-b.w / 2, -b.d / 2, Math.min(3, b.w / 4), b.d)
    c.restore()
  }
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3
    line(c, [burj, { x: burj.x + Math.sin(a) * 26, z: burj.z - Math.cos(a) * 26 }], '#e9ad67', 10)
  }
  for (const f of fixtures) if (!f.lamp) dot(c, f.x, f.z, 1.75, '#80a494')
}
let cached
export function paint(canvas, focus, angle, car, route, done, full = false) {
  const c = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height,
    s = full ? w / 808 : 2.55
  c.save()
  c.fillStyle = '#292842'
  c.fillRect(0, 0, w, h)
  c.translate(w * 0.5, h * 0.5)
  c.scale(s, s)
  const origin = full ? centre : focus
  c.translate(-origin.x, -origin.z)
  if (!cached) {
    cached = document.createElement('canvas')
    cached.width = 3000
    cached.height = 2460
    const p = cached.getContext('2d')
    p.scale(3, 3)
    p.translate(120, 120)
    base(p)
  }
  c.drawImage(cached, -120, -120, 1000, 820)
  if (full) {
    c.fillStyle = '#8cc8df'
    c.font = 'italic 16px Georgia'
    c.textAlign = 'center'
    c.fillText('Burj Lake', 365, 284)
    c.fillStyle = '#ffecc7'
    c.font = 'bold 14px Arial'
    c.fillText('Dubai Mall', 626, 315)
    c.fillText('Old Town', 329, 464)
    c.fillText('Burj Khalifa', 430, 101)
    c.save()
    c.translate(88, 65)
    c.rotate(-0.43)
    c.fillStyle = '#ccb8bc'
    c.font = '12px Arial'
    c.fillText('Emaar Boulevard', 70, 0)
    c.restore()
  }
  if (route) {
    const path = [focus, ...directions(focus, route)]
    line(c, path, '#282039', 7 / s)
    line(c, path, '#ffc056', 4 / s)
  }
  const size = full ? 16 : 9
  sites.forEach((v, i) => {
    dot(c, v.x, v.z, size * 1.16, '#1b1835')
    dot(c, v.x, v.z, size, v === route ? '#ffbf57' : done.has(v) ? '#72ddbc' : '#ffe6b5')
    c.fillStyle = '#211c33'
    c.font = 'bold ' + size * 1.32 + 'px Arial'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(done.has(v) ? '✓' : String(i + 1), v.x, v.z + 0.35)
  })
  if (focus !== car) {
    c.save()
    c.translate(car.x, car.z)
    c.rotate(car.angle)
    c.fillStyle = '#fff7dd'
    c.fillRect(-5 / s, -9 / s, 10 / s, 18 / s)
    c.fillStyle = '#292035'
    c.fillRect(-4 / s, -5 / s, 8 / s, 4 / s)
    c.restore()
  }
  c.translate(focus.x, focus.z)
  c.rotate(angle)
  c.scale(1 / s, 1 / s)
  const a = full ? 17 : 24
  c.beginPath()
  c.moveTo(0, -a)
  c.lineTo(a * 0.7, a * 0.73)
  c.lineTo(0, a * 0.43)
  c.lineTo(-a * 0.7, a * 0.73)
  c.closePath()
  c.lineWidth = 6
  c.lineJoin = 'round'
  c.strokeStyle = '#1a1837'
  c.stroke()
  c.fillStyle = '#ffc157'
  c.fill()
  c.restore()
}
export function pinAt(u, v) {
  return sites.find(
    (p) => Math.hypot((u - 0.5) * 808 + centre.x - p.x, (v - 0.5) * 808 * 0.78 + centre.z - p.z) < 22,
  )
}

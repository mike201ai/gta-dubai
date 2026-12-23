// Plan coordinates follow the supplied 1024 × 766 map. One drawing unit is 0.7 game metres.
import { clamp, distance, random } from './math.js'
export const scale = 0.7
export const point = (x, z) => ({ x: x * scale, z: z * scale })
export const points = (a) => a.map(([x, z]) => point(x, z))
export const spawn = point(246, 537),
  burj = point(615, 203)
export const extent = { x0: -35, z0: -47, x1: 1070, z1: 840 }
export const sites = [
  [615, 229, 'Burj Khalifa', 'Naar het uitzichtpunt', 'Uitzicht over Downtown Dubai.'],
  [752, 373, 'Dubai Mall', 'Campagne shooten', 'Campagnefoto’s gemaakt voor 201.'],
  [390, 251, 'Burj Park', 'Koffie halen', 'Iced latte gehaald in Burj Park.'],
  [558, 474, 'Souk Al Bahar', 'Klant ontmoeten', 'Deal gesloten met een nieuwe klant.'],
  [689, 664, 'Address Downtown', 'Naar de lounge', 'Tijd voor een drankje op het dakterras.'],
  [205, 520, '201 Studio', 'AI-agent starten', 'Je AI-agent draait. De eerste campagne is live.'],
].map(([x, z, name, action, done]) => ({ ...point(x, z), name, action, done }))
export function smooth(nodes, loop = true, gap = 7) {
  const line = points(nodes),
    out = []
  const at = (i) => line[loop ? (i + line.length) % line.length : clamp(i, 0, line.length - 1)]
  for (let i = 0; i < line.length - (loop ? 0 : 1); i++) {
    const a = at(i - 1),
      b = at(i),
      c = at(i + 1),
      d = at(i + 2),
      n = Math.max(2, Math.ceil(distance(b, c) / gap))
    for (let j = 0; j < n; j++) {
      const t = j / n
      const f = (k) =>
        b[k] +
        0.5 *
          t *
          (c[k] -
            a[k] +
            t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * b[k] - a[k] - 3 * c[k] + d[k])))
      out.push({ x: f('x'), z: f('z') })
    }
  }
  out.push(loop ? out[0] : line.at(-1))
  return out
}
export const lake = smooth(
  [
    [135, 239],
    [156, 187],
    [231, 211],
    [309, 207],
    [409, 178],
    [471, 128],
    [508, 86],
    [493, 74],
    [524, 6],
    [572, 13],
    [522, 72],
    [498, 134],
    [457, 187],
    [463, 278],
    [491, 322],
    [545, 346],
    [627, 355],
    [650, 380],
    [641, 415],
    [677, 428],
    [690, 453],
    [677, 484],
    [678, 518],
    [621, 526],
    [621, 535],
    [678, 532],
    [702, 566],
    [699, 637],
    [679, 633],
    [641, 603],
    [616, 612],
    [596, 698],
    [588, 698],
    [598, 578],
    [529, 551],
    [475, 537],
    [470, 500],
    [516, 453],
    [503, 441],
    [462, 465],
    [452, 430],
    [428, 435],
    [419, 466],
    [390, 486],
    [361, 523],
    [324, 550],
    [330, 570],
    [351, 548],
    [386, 568],
    [367, 597],
    [301, 615],
    [269, 653],
    [245, 643],
    [285, 585],
    [314, 553],
    [330, 499],
    [364, 470],
    [350, 454],
    [314, 497],
    [282, 448],
    [277, 386],
    [294, 319],
    [272, 278],
    [222, 257],
    [212, 266],
  ],
  true,
  4,
)
export const park = smooth(
  [
    [319, 253],
    [355, 214],
    [406, 202],
    [436, 225],
    [432, 268],
    [408, 314],
    [412, 366],
    [393, 388],
    [396, 407],
    [367, 414],
    [350, 458],
    [314, 428],
    [299, 376],
    [302, 309],
  ],
  true,
  4,
)
export const souk = points([
  [508, 530],
  [534, 455],
  [608, 473],
  [623, 549],
  [601, 561],
])
export const islands = [park, souk]
export const roads = []
const road = (nodes, width = 6.9, loop = false) => roads.push({ line: smooth(nodes, loop, 4), width })
// The outer boulevard continues around the east side beyond the crop.
road(
  [
    [113, 570],
    [60, 464],
    [44, 310],
    [82, 167],
    [173, 58],
    [315, -14],
    [489, -30],
    [623, -15],
    [770, 76],
    [926, 159],
    [1025, 198],
    [1042, 369],
    [1037, 656],
    [924, 758],
    [731, 798],
    [532, 788],
    [309, 731],
    [210, 673],
  ],
  9,
  true,
)
road([
  [173, 58],
  [246, 110],
  [356, 81],
  [450, 31],
  [489, -30],
])
road([
  [44, 310],
  [130, 337],
  [166, 410],
  [183, 501],
  [157, 548],
  [113, 570],
])
road(
  [
    [113, 570],
    [157, 548],
    [202, 537],
    [246, 537],
    [267, 537],
    [279, 528],
    [279, 515],
    [265, 508],
    [245, 513],
    [225, 527],
    [202, 537],
  ],
  5.8,
)
road([
  [926, 159],
  [864, 208],
  [818, 193],
  [788, 217],
  [776, 289],
  [733, 339],
  [733, 418],
  [732, 514],
  [727, 613],
  [729, 725],
  [731, 798],
])
road([
  [864, 208],
  [951, 244],
  [1025, 253],
  [1042, 369],
])
road([
  [770, 76],
  [708, 109],
  [628, 105],
  [556, 127],
  [513, 184],
  [509, 244],
  [546, 277],
  [615, 281],
  [692, 263],
  [723, 190],
  [708, 109],
])
road([
  [776, 289],
  [723, 277],
  [692, 263],
])
road(
  [
    [615, 281],
    [615, 260],
  ],
  5.6,
)
road(
  [
    [615, 260],
    [602, 248],
    [615, 236],
    [628, 248],
  ],
  5.1,
  true,
)
road(
  [
    [532, 788],
    [505, 721],
    [413, 705],
    [435, 665],
    [509, 634],
    [550, 601],
    [566, 561],
    [565, 495],
  ],
  5.6,
)
// Short in-game causeway to the park, with a connection to the tower forecourt.
road(
  [
    [267, 537],
    [301, 517],
    [340, 485],
    [369, 436],
    [370, 362],
    [377, 305],
    [396, 265],
    [445, 240],
    [509, 244],
  ],
  5.5,
)
road(
  [
    [413, 705],
    [351, 681],
    [313, 647],
    [347, 622],
    [401, 610],
    [443, 559],
  ],
  5.7,
)
road(
  [
    [166, 410],
    [201, 410],
    [217, 397],
  ],
  5.4,
)
export const paths = [
  [
    [229, 495],
    [249, 493],
    [271, 494],
    [293, 499],
    [305, 491],
  ],
  [
    [322, 401],
    [324, 304],
    [346, 251],
    [382, 222],
    [413, 227],
    [417, 260],
    [397, 326],
    [397, 365],
    [382, 391],
    [349, 424],
    [322, 401],
  ],
  [
    [276, 536],
    [318, 493],
    [349, 470],
    [374, 479],
    [402, 505],
    [449, 526],
    [477, 579],
    [531, 587],
    [561, 544],
  ],
  [
    [616, 236],
    [654, 251],
    [699, 220],
    [685, 165],
    [630, 133],
    [556, 168],
    [534, 215],
    [575, 247],
    [616, 236],
  ],
  [
    [477, 198],
    [490, 273],
    [536, 314],
    [624, 330],
    [694, 360],
    [707, 418],
    [703, 490],
    [662, 523],
    [609, 531],
    [556, 525],
  ],
  [
    [768, 298],
    [759, 402],
    [762, 552],
    [746, 689],
  ],
].map((a) => smooth(a, false, 4))
export function inside(x, z, line) {
  let hit = false
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const a = line[i],
      b = line[j]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) hit = !hit
  }
  return hit
}
export function water(x, z) {
  return inside(x, z, lake) && !islands.some((i) => inside(x, z, i))
}
export function project(p, a, b) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const u = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1)
  return { x: a.x + dx * u, z: a.z + dz * u }
}
export const forecourt = point(245, 543)
export const forecourtRadius = 12
export const segments = roads.flatMap(({ line, width }) =>
  line.slice(1).map((b, i) => ({ a: line[i], b, width })),
)
const index = new Map()
const cell = (x, z) => Math.floor(x / 16) + Math.floor(z / 16) * 1000
for (const s of segments) {
  for (
    let i = Math.floor((Math.min(s.a.x, s.b.x) - 15) / 16);
    i <= Math.floor((Math.max(s.a.x, s.b.x) + 15) / 16);
    i++
  )
    for (
      let j = Math.floor((Math.min(s.a.z, s.b.z) - 15) / 16);
      j <= Math.floor((Math.max(s.a.z, s.b.z) + 15) / 16);
      j++
    ) {
      const k = i + j * 1000
      if (!index.has(k)) index.set(k, [])
      index.get(k).push(s)
    }
}
export function onRoad(x, z, extra = 0) {
  const p = { x, z }
  if (distance(p, forecourt) < forecourtRadius + extra) return true
  return index.get(cell(x, z))?.some((s) => distance(p, project(p, s.a, s.b)) <= s.width + extra) ?? false
}
export const buildings = []
function building(x, z, w, d, h, type = 'tower', angle = 0) {
  buildings.push({ ...point(x, z), w: w * scale, d: d * scale, h, type, angle })
}
building(615, 203, 32, 32, 110, 'burj')
building(401, 150, 51, 26, 12, 'opera', 0.32)
building(560, 205, 29, 25, 7, 'terrace', -0.25)
building(665, 202, 31, 26, 8, 'terrace', 0.22)
building(891, 428, 225, 249, 12, 'mall')
building(904, 605, 225, 109, 9, 'mall')
building(898, 320, 200, 76, 15, 'mall')
building(960, 267, 72, 28, 54, 'tower')
building(668, 733, 78, 78, 65, 'address')
export const skyView = { a: point(765, 126), b: point(807, 159), angle: -Math.atan2(33, 42) }
building(765, 126, 22, 25, 53, 'skyview', skyView.angle)
building(807, 159, 22, 25, 53, 'skyview', skyView.angle)
building(592, 513, 25, 55, 9, 'souk', -0.16)
building(535, 516, 21, 32, 7, 'souk', 0.23)
building(390, 566, 35, 54, 10, 'palace', 0.22)
building(437, 505, 52, 55, 12, 'palace', -0.25)
building(480, 591, 63, 45, 11, 'palace', 0.23)
building(542, 679, 59, 68, 10, 'palace', 0.24)
building(348, 650, 23, 24, 7, 'souk')
building(212, 498, 30, 27, 11, 'studio')
building(363, 258, 16, 21, 5, 'souk', -0.3)
for (const [x, z, w, h] of [
  [114, 272, 37, 43],
  [232, 298, 23, 35],
  [96, 374, 27, 42],
  [120, 427, 30, 49],
  [138, 488, 23, 28],
  [225, 456, 30, 31],
  [238, 358, 25, 32],
  [174, 168, 26, 21],
  [280, 155, 39, 39],
  [345, 149, 58, 43],
  [405, 116, 42, 37],
  [267, 42, 66, 34],
  [430, 56, 21, 28],
  [616, 46, 43, 29],
  [678, 64, 28, 22],
  [754, 196, 21, 29],
  [845, 243, 37, 35],
  [262, 681, 24, 22],
  [215, 619, 25, 29],
  [169, 591, 24, 27],
  [379, 728, 30, 32],
  [102, 680, 43, 44],
  [44, 552, 32, 34],
  [7, 231, 53, 43],
  [51, 82, 44, 55],
  [809, 40, 43, 45],
  [925, 88, 69, 21],
  [822, 694, 56, 24],
  [946, 702, 82, 40],
  [599, 775, 26, 22],
]) {
  if (!onRoad(x * scale, z * scale, w * 0.46)) building(x, z, w, w * 0.84, h, 'tower', Math.sin(x) * 0.32)
}
// Low-rise clusters, with open space for the promenades.
for (const [x, z, w, d, h] of [
  [463, 659, 40, 22, 6],
  [397, 530, 16, 30, 7],
  [410, 480, 23, 20, 6],
  [528, 615, 20, 20, 6],
  [386, 633, 26, 18, 6],
  [578, 731, 22, 16, 8],
  [632, 649, 26, 31, 8],
  [647, 567, 25, 18, 7],
  [241, 413, 31, 33, 8],
  [220, 179, 35, 17, 7],
  [125, 204, 21, 29, 9],
  [103, 323, 25, 18, 8],
  [182, 355, 20, 20, 8],
  [135, 524, 26, 20, 7],
  [460, 705, 23, 17, 6],
  [810, 245, 26, 26, 8],
  [742, 94, 23, 23, 9],
]) {
  if (!water(x * scale, z * scale) && !onRoad(x * scale, z * scale, Math.max(w, d) * 0.51))
    building(x, z, w, d, h, 'souk', Math.sin(x) * 0.2)
}
export const solid = (x, z) =>
  buildings.some((b) => {
    const dx = x - b.x,
      dz = z - b.z
    if (b.type === 'opera' || b.type === 'terrace') {
      const c = Math.cos(b.angle),
        s = Math.sin(b.angle)
      return ((dx * c - dz * s) / (b.w * 0.5 + 0.52)) ** 2 + ((dz * c + dx * s) / (b.d * 0.5 + 0.52)) ** 2 < 1
    }
    if (b.type === 'burj') {
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3,
          l = dx * Math.sin(a) - dz * Math.cos(a),
          r = dx * Math.cos(a) + dz * Math.sin(a)
        if (Math.hypot(l - clamp(l, 0, 13), r) < 5.4) return true
      }
      return false
    }
    if (Math.abs(dx) + Math.abs(dz) > b.w + b.d + 4) return false
    return (
      Math.abs(dx * Math.cos(b.angle) - dz * Math.sin(b.angle)) < b.w / 2 + 0.5 &&
      Math.abs(dz * Math.cos(b.angle) + dx * Math.sin(b.angle)) < b.d / 2 + 0.5
    )
  })
// Infill follows the local street grid. Leave room around each parcel for
// pavements and keep the sightline across Burj Park open.
function neighbourhoods() {
  const rand = random(721)
  const occupied = buildings.map((b) => ({ ...b, r: Math.hypot(b.w, b.d) / 2 }))
  const pathsAndSites = paths.flat().concat(sites)
  for (const [cx, cz, cols, rows, step, angle, high] of [
    [471, 608, 11, 8, 24, 0.29, false],
    [556, 705, 10, 5, 21, 0.19, false],
    [376, 672, 7, 5, 22, 0.59, false],
    [245, 597, 7, 5, 23, 0.39, false],
    [227, 380, 4, 8, 23, -0.27, false],
    [152, 351, 3, 7, 24, -0.26, false],
    [280, 139, 8, 3, 30, -0.24, true],
    [178, 237, 3, 8, 32, 0.28, true],
    [142, 433, 3, 4, 35, -0.3, true],
    [440, 48, 8, 3, 36, -0.31, true],
    [643, 41, 5, 2, 37, 0.28, true],
    [907, 706, 6, 2, 37, -0.07, true],
    [86, 243, 3, 5, 34, 0.2, true],
    [849, 204, 6, 3, 29, 0.28, true],
    [910, 51, 9, 3, 39, 0.33, true],
    [254, 773, 7, 3, 37, 0.51, true],
    [0, 492, 4, 7, 37, -0.17, true],
    [419, -54, 11, 2, 38, -0.16, true],
    [670, 852, 11, 2, 39, 0, true],
    [1063, 464, 2, 11, 35, 0, true],
  ]) {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const u = (i - (cols - 1) / 2) * step,
          v = (j - (rows - 1) / 2) * step
        const x = cx + u * c - v * s,
          z = cz + u * s + v * c,
          p = point(x, z)
        const w = step * (0.47 + rand() * 0.21),
          d = step * (0.46 + rand() * 0.2),
          r = Math.hypot(w, d) * scale * 0.5
        if (
          occupied.some((b) => distance(b, p) < b.r + r + 1) ||
          pathsAndSites.some((a) => distance(a, p) < r + 2)
        )
          continue
        if (onRoad(p.x, p.z, r + 2.6) || water(p.x, p.z) || distance(p, spawn) < 33) continue
        if ([-1, 1].some((a) => [-1, 1].some((b) => water(p.x + a * r * 0.82, p.z + b * r * 0.82)))) continue
        const h = high ? 16 + rand() ** 1.45 * 41 : 5 + Math.floor(rand() * 5) * 1.25
        building(x, z, w, d, h, high ? 'residence' : 'quarter', -angle)
        occupied.push({ ...p, r })
      }
  }
}
neighbourhoods()
export const fixtures = []
for (const { line, width } of roads) {
  let travelled = 0
  for (let i = 1; i < line.length; i++) {
    const p = line[i],
      q = line[i - 1],
      len = distance(p, q)
    travelled += len
    if (travelled < 28) continue
    travelled = 0
    for (const s of [-1, 1]) {
      const x = p.x + ((p.z - q.z) / len) * s * (width + 2),
        z = p.z - ((p.x - q.x) / len) * s * (width + 2)
      if (
        solid(x, z) ||
        water(x, z) ||
        onRoad(x, z, 1.3) ||
        distance(spawn, { x, z }) < 14 ||
        sites.some((site) => distance(site, { x, z }) < 4)
      )
        continue
      const lamp = (i + (s > 0 ? 1 : 0)) % 3 === 0
      fixtures.push({ x, z, r: lamp ? 0.39 : 0.98, lamp })
    }
  }
}

// Signed distance to the local road edge, with the inward normal. Take the
// widest available margin at intersections so a crossing has no internal curb.
export function roadEdge(x, z) {
  let dx = forecourt.x - x,
    dz = forecourt.z - z,
    len = Math.hypot(dx, dz),
    margin = forecourtRadius - len
  for (const { a, b, width } of index.get(cell(x, z)) ?? []) {
    const ux = b.x - a.x,
      uz = b.z - a.z
    const u = clamp(((x - a.x) * ux + (z - a.z) * uz) / (ux * ux + uz * uz || 1), 0, 1)
    const vx = a.x + u * ux - x,
      vz = a.z + u * uz - z,
      d = Math.sqrt(vx * vx + vz * vz)
    if (width - d > margin) {
      dx = vx
      dz = vz
      len = d
      margin = width - d
    }
  }
  return { margin, nx: dx / (len || 1), nz: dz / (len || 1) }
}

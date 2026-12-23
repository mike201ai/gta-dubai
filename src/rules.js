import { distance } from './math.js'
import { sites, fixtures, solid, onRoad, water, roads, extent, scale } from './layout.js'
export { sites, fixtures }
export function clear(x, z, driving) {
  if (
    x < extent.x0 * scale ||
    x > extent.x1 * scale ||
    z < extent.z0 * scale ||
    z > extent.z1 * scale ||
    solid(x, z)
  )
    return false
  if (driving) return onRoad(x, z)
  return onRoad(x, z, 2.1) || !water(x, z)
}
export function local(point, car) {
  let x = point.x - car.x,
    z = point.z - car.z,
    c = Math.cos(car.angle),
    s = Math.sin(car.angle)
  return [x * c + z * s, x * s - z * c]
}
export function canWalk(point, car, traffic) {
  const [x, z] = local(point, car)
  return (
    clear(point.x, point.z, false) &&
    !traffic?.blockedOnFoot(point) &&
    !fixtures.some((f) => (f.x - point.x) ** 2 + (f.z - point.z) ** 2 < f.r * f.r) &&
    (Math.abs(x) > 1.38 || Math.abs(z) > 3.14)
  )
}
export function exitPoint(car, traffic) {
  for (const a of [-1, 1])
    for (const offset of [0, -1.7, 1.7]) {
      const p = {
        x: car.x + a * 1.94 * Math.cos(car.angle) + offset * Math.sin(car.angle),
        z: car.z + a * 1.94 * Math.sin(car.angle) - offset * Math.cos(car.angle),
      }
      if (canWalk(p, car, traffic)) return p
    }
}
export { drive } from './driving.js'
export function getAction(player, car, driving) {
  if (driving) return Math.abs(car.speed) < 1.5 ? 'Uitstappen' : ''
  const near = sites.find((s) => distance(player, s) < 4.4)
  if (near && distance(player, near) < distance(player, car)) return near.action
  if (distance(player, car) < 4.25) return 'Instappen'
  return near?.action || ''
}

// Join shared road nodes exactly, including the branches and the two roundabouts.
const nodes = new Map()
function junction(p) {
  const key = p.x.toFixed(3) + ',' + p.z.toFixed(3)
  if (!nodes.has(key)) nodes.set(key, { ...p, edges: [] })
  return nodes.get(key)
}
for (const { line } of roads) {
  const path = line.map(junction)
  path.slice(1).forEach((b, i) => {
    const a = path[i]
    a.edges.push(b)
    b.edges.push(a)
  })
}
function nearest(p) {
  let best,
    score = Infinity
  for (const n of nodes.values()) {
    const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2
    if (d < score) {
      score = d
      best = n
    }
  }
  return best
}
let cachedTarget, next
function routeTo(target) {
  if (cachedTarget === target) return
  cachedTarget = target
  next = new Map()
  const costs = new Map([[target, 0]]),
    queue = new Set([target])
  while (queue.size) {
    let a
    for (const p of queue) if (!a || costs.get(p) < costs.get(a)) a = p
    queue.delete(a)
    for (const b of a.edges) {
      const c = costs.get(a) + distance(a, b)
      if (c >= (costs.get(b) ?? Infinity)) continue
      costs.set(b, c)
      next.set(b, a)
      queue.add(b)
    }
  }
}
export function directions(start, end) {
  if (distance(start, end) < 9) return [end]
  const target = nearest(end)
  routeTo(target)
  const way = []
  for (let a = nearest(start); a; a = next.get(a)) {
    if (distance(start, a) > 5) way.push({ x: a.x, z: a.z })
  }
  return way.concat(end)
}

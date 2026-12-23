import { clamp, distance, lerp, turn, random } from './math.js'
import { roads, paths, point, roadEdge, solid, water, fixtures, spawn } from './layout.js'

// Sample a lane by travelled distance, independent of how the original road was drawn.
function track(line, closed = false) {
  const arc = [0]
  for (let i = 1; i < line.length; i++) arc.push(arc.at(-1) + distance(line[i - 1], line[i]))
  const length = arc.at(-1)
  function at(m) {
    m = closed ? ((m % length) + length) % length : clamp(m, 0, length)
    let a = 0,
      b = line.length - 1
    while (b - a > 1) {
      const i = (a + b) >> 1
      if (arc[i] <= m) a = i
      else b = i
    }
    const f = (m - arc[a]) / (arc[b] - arc[a] || 1)
    return { x: lerp(line[a].x, line[b].x, f), z: lerp(line[a].z, line[b].z, f) }
  }
  function pose(m, dir = 1) {
    const a = at(m - 0.85 * dir),
      b = at(m + 0.85 * dir)
    return { ...at(m), angle: Math.atan2(b.x - a.x, a.z - b.z) }
  }
  return { length, pose, at }
}
function offset(p, r) {
  return { x: p.x + Math.cos(p.angle) * r, z: p.z + Math.sin(p.angle) * r }
}
function section(id, from, to) {
  const line = roads[id].line
  const index = (coords) => line.findIndex((p) => distance(point(...coords), p) < 0.01)
  const a = from ? index(from) : 0,
    b = to ? index(to) : line.length - 1
  if (a < 0 || b < 0) throw Error('Missing road junction')
  return a < b ? line.slice(a, b + 1) : line.slice(b, a + 1).reverse()
}
function lane(points, side) {
  const line = points.filter((p, i) => !i || distance(p, points[i - 1]) > 0.01)
  if (distance(line[0], line.at(-1)) > 0.01) line.push(line[0])
  const path = track(line, true),
    samples = []
  for (let i = 0; i < Math.floor(path.length); i++) {
    const p = path.pose(i)
    samples.push(offset(p, side))
  }
  // Round the joins of the connecting roads before taking any vehicle bearings.
  for (let k = 0; k < 4; k++) {
    const next = samples.map((p, i) => {
      const a = samples[(i + samples.length - 2) % samples.length],
        b = samples[(i + 2) % samples.length]
      return { x: (a.x + 2 * p.x + b.x) / 4, z: (a.z + 2 * p.z + b.z) / 4 }
    })
    samples.splice(0, samples.length, ...next)
  }
  return track([...samples, samples[0]], true)
}
function circuits() {
  const outer = roads[0].line
  const downtown = [
    ...section(3, null, [202, 537]),
    ...section(3, [279, 515]).reverse(),
    point(279, 520),
    point(286, 523),
    ...section(11).slice(6),
    ...section(6, [509, 244], [692, 263]),
    ...section(7).reverse(),
    ...section(4, [776, 289]),
    ...section(0, [731, 798]),
  ]
  const tower = section(6, [708, 109])
  return [
    [outer, 5.55, 24, 13.3],
    [downtown, 2.33, 21, 9.1],
    [tower, 2.33, 6, 7.7],
  ]
}

function canStroll(p) {
  const edge = roadEdge(p.x, p.z)
  if (edge.margin > -0.42 || solid(p.x, p.z) || water(p.x, p.z)) return false
  return !fixtures.some((f) => (f.x - p.x) ** 2 + (f.z - p.z) ** 2 < (f.r + 0.1) ** 2)
}
function promenades() {
  const routes = []
  function add(line, side) {
    const path = track(line)
    let part = []
    function finish() {
      if (part.length >= 20) routes.push({ ...track(part), group: [] })
      part = []
    }
    for (let i = 0; i < path.length; i++) {
      const p = path.pose(i),
        q = offset(p, side)
      const clear = canStroll(q)
      if (!clear || (part.length && distance(part.at(-1), q) > 1.65)) finish()
      if (clear) part.push(q)
    }
    finish()
  }
  for (const { line, width } of roads) for (const dir of [-1, 1]) add(line, dir * (width + 0.81))
  for (const line of paths) add(line, 0)
  return routes
}
const heading = (p) => [Math.sin(p.angle), -Math.cos(p.angle)]
export function touching(a, b, pad = 0.08) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  if (dx * dx + dz * dz > (6.6 + pad) ** 2) return false
  const [ax, az] = heading(a),
    [bx, bz] = heading(b)
  const c = Math.abs(ax * bx + az * bz),
    s = Math.abs(az * bx - ax * bz)
  const al = a.half ?? 2.92,
    aw = a.width ?? 1.12,
    bl = b.half ?? 2.92,
    bw = b.width ?? 1.12
  return (
    Math.abs(dx * ax + dz * az) < al + bl * c + bw * s + pad &&
    Math.abs(dz * ax - dx * az) < aw + bw * c + bl * s + pad &&
    Math.abs(dx * bx + dz * bz) < bl + al * c + aw * s + pad &&
    Math.abs(dz * bx - dx * bz) < bw + aw * c + al * s + pad
  )
}
export function nearVehicle(p, v, pad = 0.38) {
  const dx = p.x - v.x,
    dz = p.z - v.z
  if (dx * dx + dz * dz > 18) return false
  const [x, z] = heading(v)
  return (
    Math.abs(dx * x + dz * z) < (v.half ?? 2.92) + pad && Math.abs(dz * x - dx * z) < (v.width ?? 1.12) + pad
  )
}
const styles = ['taxi', 'coupe', 'sedan', 'suv', 'sedan', 'taxi', 'suv', 'coupe']
export function createTraffic() {
  let randomNumber
  const cars = [],
    walkers = []
  const junctions = [
    [731, 798],
    [113, 570],
    [509, 244],
    [692, 263],
    [279, 523],
    [776, 289],
  ].map((a) => point(...a))
  const routes = circuitRoutes(),
    walks = promenades()
  function circuitRoutes() {
    const routes = []
    for (const [path, r, count, cruise] of circuits())
      for (const dir of [1, -1]) {
        const route = lane(dir > 0 ? path : [...path].reverse(), r)
        routes.push({ route, count, cruise })
      }
    return routes
  }
  function reset() {
    randomNumber = random(414)
    for (const j of junctions) j.owner = null
    cars.length = walkers.length = 0
    const rand = random(805)
    for (const [j, { route, count, cruise }] of routes.entries()) {
      for (let i = 0; i < count; i++) {
        let m =
          (((i + (j === 2 ? 0.077 : 0.18) + rand() * 0.28) * route.length) / count +
            (j === 2 ? 106 : j === 3 ? -115 : 0) +
            route.length) %
          route.length
        if (j === 2 && i === 0) m -= 26
        const p = route.pose(m)
        if (
          cars.some((c) => distance(c, p) < 10) ||
          junctions.some((j) => distance(j, p) < 12 && cars.some((c) => distance(c, j) < 12))
        )
          continue
        const style = j === 2 && i === 0 ? 'taxi' : styles[(i + 2 * j) % styles.length]
        const desired = cruise * (0.89 + rand() * 0.2)
        cars.push({
          ...p,
          m,
          laneId: j,
          route,
          desired,
          speed: desired,
          style,
          variant: Math.floor(rand() * 6),
          width: 0.97,
          half: 2.34,
          braking: false,
        })
      }
    }
    for (const route of walks) {
      route.group.length = 0
      const n = Math.max(
        1,
        Math.floor(route.length / (distance(route.at(route.length / 2), spawn) < 39 ? 9 : 26)),
      )
      for (let i = 0; i < n; i++) {
        const m = ((i + 0.17 + rand() * 0.64) * route.length) / n
        const dir = rand() > 0.5 ? 1 : -1
        const p = route.pose(m, dir)
        if (walkers.some((w) => distance(w, p) < 1.4)) continue
        walkers.push({
          ...p,
          route,
          m,
          dir,
          side: 0,
          desired: 1.04 + rand() * 0.51,
          speed: 1,
          phase: rand() * 6.28,
          variant: Math.floor(rand() * 12),
          wait: 0,
        })
        route.group.push(walkers.at(-1))
      }
    }
  }
  reset()
  const blocked = (p) => cars.some((c) => touching(p, c)) || walkers.some((w) => nearVehicle(w, p, 0.36))
  const blockedOnFoot = (p) =>
    cars.some((c) => nearVehicle(p, c)) ||
    walkers.some((w) => (w.x - p.x) ** 2 + (w.z - p.z) ** 2 < 0.54 ** 2)
  // Assist on a closing gap, but leave room to steer around stationary cars.
  function brakeAssist(p) {
    const v = Math.abs(p.speed)
    if (v < 1) return false
    const [sx, sz] = heading(p),
      dir = Math.sign(p.speed)
    return cars.some((c) => {
      const x = c.x - p.x,
        z = c.z - p.z,
        along = dir * (x * sx + z * sz)
      if (along <= 0 || along > 24 || Math.abs(x * sz - z * sx) > 1.96) return false
      const parallel = dir * Math.cos(p.angle - c.angle)
      if (Math.abs(parallel) < 0.65) return false
      const closing = v - Math.max(0, parallel * c.speed)
      return closing > 0 && along < 5.68 + (closing * closing) / 17
    })
  }
  function step(dt, parked, pedestrian) {
    // Spatial buckets keep the cost local even with both sides of the boulevard busy.
    const grid = new Map()
    const cell = (p) => Math.floor(p.x / 24) + Math.floor(p.z / 24) * 128
    function insert(p) {
      const k = cell(p)
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(p)
    }
    for (const c of cars) insert(c)
    insert(parked)
    for (const j of junctions) {
      if (j.owner && distance(j.owner, j) < 14 && cars.includes(j.owner)) continue
      let best = 21
      j.owner = null
      for (const c of cars) {
        const d = distance(j, c)
        const approaching = (j.x - c.x) * Math.sin(c.angle) - (j.z - c.z) * Math.cos(c.angle) > 0
        if (d < best && (approaching || d < 14)) {
          best = d
          j.owner = c
        }
      }
    }
    function red(j, c) {
      if (!j.owner || j.owner === c || j.owner.laneId === c.laneId) return false
      return !(j.owner.laneId < 2 && c.laneId < 2)
    }
    for (const car of cars) {
      const ahead = car.route.pose(car.m + 7)
      const bend = Math.abs(Math.sin(ahead.angle - car.angle))
      let target = Math.min(car.desired, Math.sqrt(19 / (bend + 0.03)))
      const [ux, uz] = heading(car)
      for (const j of junctions) {
        if (!red(j, car)) continue
        const dx = j.x - car.x,
          dz = j.z - car.z
        if (dx * ux + dz * uz <= 0) continue
        const d = Math.hypot(dx, dz)
        if (d > 36 || d < 14) continue
        target = Math.min(target, Math.sqrt(Math.max(0, d - 14.42) * 10))
      }
      const k = cell(car),
        near = []
      for (const d of [-129, -128, -127, -1, 0, 1, 127, 128, 129]) {
        const group = grid.get(k + d)
        if (!group) continue
        for (const other of group) {
          if (other === car) continue
          const x = other.x - car.x,
            z = other.z - car.z
          if (x * x + z * z > 24 * 24) continue
          near.push(other)
          const along = x * ux + z * uz,
            lateral = Math.abs(x * uz - z * ux)
          if (along <= 0 || lateral > 2.32) continue
          const closing = Math.cos(other.angle - car.angle)
          if (other !== parked && closing < 0.72) continue
          const leader = Math.max(0, closing * other.speed)
          const gap = Math.max(0, along - (other === parked ? 6.7 : 5.95))
          target = Math.min(target, Math.sqrt(leader * leader + 8 * gap), gap * 1.25)
        }
      }
      if (pedestrian) {
        const x = pedestrian.x - car.x,
          z = pedestrian.z - car.z,
          along = x * ux + z * uz
        if (along > 0 && Math.abs(x * uz - z * ux) < 1.65)
          target = Math.min(target, Math.sqrt(9 * Math.max(0, along - 4.3)))
      }
      const speed = car.speed + clamp(target - car.speed, -6.8 * dt, 2.85 * dt)
      const m = (car.m + speed * dt) % car.route.length
      const next = { ...car.route.pose(m), width: car.width, half: car.half }
      car.braking = speed < car.speed - 0.01 || speed < 0.5
      if (
        junctions.some((j) => red(j, car) && distance(j, car) >= 14 && distance(j, next) < 14) ||
        near.some((o) => touching(next, o, 0.16)) ||
        (pedestrian && nearVehicle(pedestrian, next, 0.52))
      ) {
        car.speed = 0
        car.braking = true
      } else Object.assign(car, next, { m, speed })
    }
    for (const w of walkers) {
      w.wait -= dt
      if (w.wait > 0) {
        w.speed = 0
        continue
      }
      let speed = w.desired,
        side = 0
      for (const other of w.route.group) {
        if (other === w) continue
        const ahead = (other.m - w.m) * w.dir
        if (other.dir === w.dir && ahead > 0) speed = Math.min(speed, Math.max(0, (ahead - 0.82) * 2))
        else if (other.dir !== w.dir && ahead > -0.85 && ahead < 2.1) side = 0.319
      }
      const m = clamp(w.m + w.dir * dt * speed, 0, w.route.length)
      const p = w.route.pose(m, w.dir)
      w.side = lerp(w.side, side, 1 - Math.exp(-dt * 8))
      if (w.side > 0.002) Object.assign(p, offset(p, w.side))
      const obstructed = nearVehicle(p, parked, 0.46) || (pedestrian && distance(p, pedestrian) < 0.64)
      if (obstructed || m === 0 || m === w.route.length) {
        w.dir *= -1
        w.wait = 0.38 + randomNumber() * 1.55
        w.speed = 0
        continue
      }
      w.m = m
      w.speed = speed
      w.x = p.x
      w.z = p.z
      w.angle = turn(w.angle, p.angle, 1 - Math.exp(-dt * 9))
      w.phase += w.speed * dt * 4.55
    }
  }
  return { cars, walkers, reset, step, blocked, blockedOnFoot, brakeAssist, routes, walks }
}

import { clamp, lerp } from './math.js'
import { roadEdge, solid } from './layout.js'

const wheelbase = 3.518
const ease = (v, target, rate, dt) => lerp(v || 0, target, 1 - Math.exp(-rate * dt))
export function resetDynamics(car) {
  Object.assign(car, {
    speed: 0,
    steering: 0,
    load: 0,
    shiftDelay: 0,
    gear: 1,
    braking: false,
    pitch: 0,
    roll: 0,
    compression: 0,
    travel: 0,
    rpm: 740,
  })
}

function powertrain(car, pedal, brake, dt) {
  const v = car.speed,
    abs = Math.abs(v),
    dir = Math.sign(v)
  const opposite = pedal * v < 0
  car.braking = brake || opposite
  car.shiftDelay = Math.max(0, (car.shiftDelay || 0) - dt)
  const accelerating = pedal && !car.braking && !car.shiftDelay
  car.load = ease(car.load, accelerating ? 1 : 0, accelerating ? 5.4 : 15, dt)
  if (car.braking) {
    car.speed = dir * Math.max(0, abs - (brake ? 10.4 : 7.6) * dt)
    if (opposite && !car.speed) car.shiftDelay = 0.24
  } else if (accelerating) {
    const force = pedal > 0 ? 5.15 / (1 + 0.00185 * abs * abs) : 3.3
    car.speed = pedal * clamp(abs + dt * (force * car.load - 0.0018 * abs * abs), 0, pedal > 0 ? 29 : 7)
  } else {
    const drag = 0.86 + 0.0025 * abs * abs + (abs < 2 ? 0.92 : 0)
    car.speed = dir * Math.max(0, abs - drag * dt)
  }
  // Automatic gearbox with hysteresis. Downshifts occur below upshift speeds.
  const thresholds = [0, 7.8, 14.4, 21.5, 26.8]
  let gear = car.gear || 1
  if (car.speed < 0) gear = -1
  else if (car.speed >= 0) {
    gear = Math.max(gear, 1)
    if (abs > thresholds[gear]) gear++
    if (gear > 1 && abs < thresholds[gear - 1] - 1.7) gear--
  }
  car.gear = gear
  const ratio = gear < 0 ? 300 : [0, 395, 223, 157, 120, 98][gear]
  car.rpm = ease(car.rpm || 740, 740 + abs * ratio + car.load * 410, 8, dt)
}

const corners = [-2.67, -1.7, 0, 1.7, 2.67]
function contact(p, tolerance = 0) {
  const s = Math.sin(p.angle),
    c = Math.cos(p.angle)
  let deepest = null
  for (const along of corners)
    for (const side of [-1, 1]) {
      const x = p.x + s * along + c * side * 1.065,
        z = p.z - c * along + s * side * 1.065
      const edge = roadEdge(x, z)
      if (edge.margin < tolerance && (!deepest || edge.margin < deepest.margin)) deepest = edge
    }
  return deepest
}
function overlapsBuilding(p) {
  const s = Math.sin(p.angle),
    c = Math.cos(p.angle)
  for (const along of corners)
    for (const side of [-1, 1]) {
      if (solid(p.x + s * along + c * side * 1.065, p.z - c * along + s * side * 1.065)) return true
    }
  return false
}

function followCurb(car, p, dt) {
  const hit = contact(p, 0.0021)
  if (!hit) return
  const dir = Math.sign(car.speed)
  const approach = -dir * (Math.sin(p.angle) * hit.nx - Math.cos(p.angle) * hit.nz)
  if (approach > 0) {
    const cross = dir * (Math.cos(p.angle) * hit.nx + Math.sin(p.angle) * hit.nz)
    // Scrubbing a sidewall dissipates energy. A frontal impact still stops the car.
    if (approach > 0.91) {
      car.speed = 0
      car.load = 0
      car.braking = true
      if (hit.margin >= 0) Object.assign(p, { x: car.x, z: car.z, angle: car.angle })
    } else {
      const yaw = Math.min(1.95, Math.abs(car.speed) * 0.41) * dt
      p.angle += Math.sign(cross) * Math.min(Math.asin(approach), yaw)
      car.speed *= Math.exp(-dt * (0.24 + 4.4 * approach * approach))
    }
    car.compression = Math.max(car.compression || 0, Math.min(0.035, approach * Math.abs(car.speed) * 0.006))
  }
  // Project back onto the asphalt. Iterating handles a second wheel touching
  // another segment of a bend, without snapping the whole car to the centre.
  for (let i = 0; i < 5; i++) {
    const h = contact(p)
    if (!h) break
    p.x += h.nx * (0.002 - h.margin)
    p.z += h.nz * (0.002 - h.margin)
  }
}
export function drive(car, throttle, steer, stop, dt, traffic) {
  const prev = car.speed
  powertrain(car, throttle, stop || !!traffic?.brakeAssist?.(car), dt)
  const speed = car.speed,
    abs = Math.abs(speed)
  // Bicycle model, with the steering lock limited by available tyre grip.
  const lock = Math.min(0.681, Math.atan((9.4 * wheelbase) / (abs * abs + 0.1)))
  car.steering = ease(car.steering, steer * lock, steer ? 7.2 : 10.4, dt)
  const beta = Math.atan(0.5 * Math.tan(car.steering))
  const yaw = (speed * Math.sin(beta) * 2) / wheelbase
  const heading = car.angle + yaw * dt * 0.5 + beta
  const p = {
    x: car.x + speed * dt * Math.sin(heading),
    z: car.z - speed * dt * Math.cos(heading),
    angle: car.angle + yaw * dt,
  }
  if (speed !== 0) {
    followCurb(car, p, dt)
    if (overlapsBuilding(p) || contact(p) || traffic?.blocked(p)) {
      car.speed = 0
      car.load = 0
      car.braking = true
    } else {
      car.travel = (car.travel || 0) + Math.sign(speed) * Math.hypot(p.x - car.x, p.z - car.z)
      Object.assign(car, p)
    }
  }
  const accel = clamp((car.speed - prev) / dt, -10, 10)
  car.pitch = ease(car.pitch, -0.0034 * accel, 7.7, dt)
  car.roll = ease(car.roll, -0.0048 * speed * yaw, 6.6, dt)
  car.compression = ease(car.compression, 0, 12, dt)
}

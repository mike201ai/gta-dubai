import test from 'node:test'
import assert from 'node:assert/strict'
import { drive, resetDynamics } from '../src/driving.js'
import { spawn, point, roadEdge, solid, water } from '../src/layout.js'
import { canWalk, exitPoint } from '../src/rules.js'
import { createTraffic, touching, nearVehicle } from '../src/traffic.js'
import { distance } from '../src/math.js'

const dt = 1 / 90
function carAt(angle, speed) {
  const car = { ...point(733, 403), angle }
  resetDynamics(car)
  car.speed = speed
  return car
}
test('A grazing impact follows the curb and keeps all four corners on the road', () => {
  const car = carAt(0.48, 13)
  for (let i = 0; i < 180; i++) {
    const prior = { ...car }
    drive(car, 0, 0, false, dt)
    assert.ok(distance(car, prior) < 0.16)
    for (const a of [-2.67, 2.67])
      for (const b of [-1.065, 1.065]) {
        const s = Math.sin(car.angle),
          c = Math.cos(car.angle)
        assert.ok(roadEdge(car.x + a * s + b * c, car.z - a * c + b * s).margin >= 0)
      }
  }
  assert.ok(car.travel > 19 && car.speed > 7 && Math.abs(car.angle) < 0.11)
})
test('A perpendicular impact stops the car and allows it to reverse', () => {
  const car = carAt(Math.PI / 2, 13)
  for (let i = 0; i < 70; i++) drive(car, 1, 0, false, dt)
  assert.equal(car.speed, 0)
  const x = car.x
  for (let i = 0; i < 90; i++) drive(car, -1, 0, false, dt)
  assert.ok(car.x < x - 1 && car.gear === -1)
})
test('Steering has less lock at speed and self-centres when released', () => {
  const slow = carAt(0, 3),
    fast = carAt(0, 19)
  for (const c of [slow, fast]) for (let i = 0; i < 18; i++) drive(c, 0, 1, false, dt)
  assert.ok(slow.steering > fast.steering * 5)
  assert.ok(fast.gear > 1 && fast.rpm > slow.rpm)
  for (let i = 0; i < 50; i++) drive(slow, 0, 0, false, dt)
  assert.ok(Math.abs(slow.steering) < 0.005)
})
test('Changing direction brakes first and waits briefly before reversing', () => {
  const car = carAt(0, 7)
  for (let i = 0; i < 90; i++) drive(car, -1, 0, false, dt)
  assert.ok(car.speed === 0 && car.shiftDelay > 0)
  for (let i = 0; i < 45; i++) drive(car, -1, 0, false, dt)
  assert.ok(car.speed < 0 && car.gear === -1)
})
test('Vehicle lanes stay on asphalt and pedestrian routes stay on land', () => {
  const traffic = createTraffic()
  for (const { route } of traffic.routes)
    for (let m = 0; m < route.length; m += 0.5) {
      const { x, z } = route.at(m)
      assert.ok(roadEdge(x, z).margin >= 1.3 && !solid(x, z))
    }
  for (const route of traffic.walks)
    for (let m = 0; m < route.length; m += 0.5) {
      const { x, z } = route.at(m)
      assert.ok(roadEdge(x, z).margin < 0 && !solid(x, z) && !water(x, z))
    }
})
test('Traffic keeps moving, yields to a parked car and respects safe exits', () => {
  const t = createTraffic(),
    car = { ...spawn, speed: 0, angle: -Math.PI / 2 }
  const initial = t.cars.map((c) => c.m),
    walkers = t.walkers.map((w) => w.m)
  const pedestrian = exitPoint(car, t)
  assert.ok(pedestrian && canWalk(pedestrian, car, t))
  assert.ok(!canWalk(t.cars[0], car, t))
  for (let i = 0; i < 2400; i++) {
    t.step(0.05, car, pedestrian)
    if (i % 20 !== 0) continue
    for (const [j, c] of t.cars.entries()) {
      assert.ok(!touching(c, car, 0) && !nearVehicle(pedestrian, c))
      for (let k = 0; k < j; k++) assert.ok(!touching(c, t.cars[k], 0))
    }
  }
  assert.ok(t.cars.every((c, i) => Math.abs(c.m - initial[i]) > 1))
  assert.ok(t.walkers.some((w, i) => Math.abs(w.m - walkers[i]) > 3))
  t.reset()
  assert.deepEqual(
    t.cars.map((c) => c.m),
    initial,
  )
  assert.deepEqual(
    t.walkers.map((w) => w.m),
    walkers,
  )
})
test('The car brakes for a stationary leader without a bumper overlap', () => {
  const t = createTraffic(),
    car = carAt(0, 11)
  const other = { x: car.x, z: car.z - 14, angle: 0, width: 0.97, half: 2.34, speed: 0 }
  t.cars.splice(0, t.cars.length, other)
  let braking = false
  for (let i = 0; i < 180; i++) {
    drive(car, 0, 0, false, dt, t)
    braking ||= car.braking
    assert.equal(touching(car, other, 0), false)
  }
  assert.ok(braking && car.speed < 1.5)
})

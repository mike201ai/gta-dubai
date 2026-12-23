import test from 'node:test'
import assert from 'node:assert/strict'
import { canWalk, clear, directions, drive, exitPoint, getAction, sites } from '../src/rules.js'
import { spawn, burj, segments, solid, point, water, fixtures } from '../src/layout.js'
import { distance } from '../src/math.js'
const start = () => ({ ...spawn, speed: 0, angle: -Math.PI / 2 })
const run = (car, seconds, throttle, steer = 0, stop = false) => {
  for (let i = 0; i < seconds * 90; i++) drive(car, throttle, steer, stop, 1 / 90)
}
test('Start on foot, enter, accelerate, brake, reverse and exit', () => {
  const car = start()
  assert.equal(getAction({ x: spawn.x - 4.024, z: spawn.z + 0.06 }, car, false), 'Instappen')
  run(car, 1, 1)
  assert.ok(car.x < spawn.x - 1.6 && car.x > spawn.x - 2 && car.speed > 4 && car.speed < 4.5)
  assert.equal(getAction(null, car, true), '')
  run(car, 1, 0, 0, true)
  assert.equal(car.speed, 0)
  run(car, 1, -1)
  assert.ok(car.speed < 0)
  run(car, 1, 0, 0, true)
  const p = exitPoint(car)
  assert.ok(canWalk(p, car))
  assert.equal(getAction(null, car, true), 'Uitstappen')
  assert.equal(getAction(p, car, false), 'Instappen')
})
test('Drive and park at all six locations, including the bridge to Burj Park', () => {
  for (const site of sites) {
    const car = start(),
      path = directions(car, site)
    assert.equal(path.pop(), site)
    const end = path.at(-1)
    let i = 0
    // Steer with the same left/right, accelerator and brake inputs as the keyboard.
    for (let k = 0; k < 20000 && distance(car, end) > 2.1; k++) {
      while (i < path.length - 1 && distance(car, path[i]) < 5) i++
      const target = path[i]
      const a = Math.atan2(target.x - car.x, car.z - target.z) - car.angle
      const diff = Math.atan2(Math.sin(a), Math.cos(a))
      drive(car, Math.abs(car.speed) < 6 ? 1 : 0, Math.abs(diff) < 0.03 ? 0 : Math.sign(diff), false, 1 / 90)
      assert.notEqual(car.speed, 0, site.name)
    }
    run(car, 0.5, 0, 0, true)
    assert.ok(distance(car, end) < 3, site.name)
    assert.ok(exitPoint(car), site.name)
    for (let j = 0; j <= 100; j++) {
      const p = { x: end.x + ((site.x - end.x) * j) / 100, z: end.z + ((site.z - end.z) * j) / 100 }
      assert.ok(canWalk(p, start()), site.name)
    }
    assert.equal(getAction(site, start(), false), site.action)
  }
})
test('Keep the road centre and both wheel tracks clear of buildings', () => {
  for (const { a, b } of segments) {
    const l = distance(a, b)
    for (const side of [-2, 0, 2])
      assert.equal(solid(a.x + (side * (b.z - a.z)) / l, a.z - (side * (b.x - a.x)) / l), false)
  }
})
test('Tower, lake, palms and parked SUV are solid', () => {
  const lake = point(510, 395)
  assert.ok(water(lake.x, lake.z))
  for (const p of [lake, burj, fixtures[0], spawn]) assert.equal(canWalk(p, start()), false)
  assert.ok(clear(spawn.x, spawn.z, true))
  assert.equal(clear(lake.x, lake.z, true), false)
})
test('All destinations share the same connected road network', () => {
  for (const start of sites)
    for (const end of sites) {
      if (start === end) continue
      const path = directions(start, end)
      assert.ok(path.length > 2)
      assert.equal(path.at(-1), end)
      for (let i = 1; i < path.length - 1; i++) {
        assert.ok(distance(path[i - 1], path[i]) < 15)
        assert.ok(clear(path[i].x, path[i].z, true))
      }
    }
})

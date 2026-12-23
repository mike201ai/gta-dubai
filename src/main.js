import './style.css'
import { createTraffic } from './traffic.js'
import { streetLife } from './streetlife.js'
import { resetDynamics } from './driving.js'
import * as T from 'three'
import { makeAtmosphere } from './render/atmosphere.js'
import { makeSun, bakeSkyVisibility, shared } from './render/light.js'
import { makePipeline } from './render/pipeline.js'
import { makeProbe } from './render/probe.js'
import { makeWater } from './render/water.js'
import { makeCar } from './models.js'
import { makePlayer } from './player.js'
import { makeCity } from './city.js'
import { sites, canWalk, exitPoint, drive, getAction, directions, local } from './rules.js'
import { lerp, clamp, distance, turn } from './math.js'
import { spawn, burj, solid } from './layout.js'
import { paint, pinAt } from './map.js'
const $ = (q) => document.querySelector(q)
const paths = {
  view: '<path d="M12 3 2 9l10 6 10-6-10-6Zm-10 11 10 6 10-6" />',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  pause: '<path d="M8.5 5.5v13m7-13v13" stroke-width="4"/>',
  mute: '<path d="M4 9h3l5-4v14l-5-4H4zM16 10l5 5m0-5-5 5"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 3.8 2.2Q12 12 12 13.5m0 3v.1"/>',
  close: '<path d="M6 6l12 12M6 18 18 6"/>',
}
function icon(el, name) {
  el.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    paths[name] +
    '</svg>'
}
document.querySelectorAll('[data-icon]').forEach((e) => icon(e, e.dataset.icon))
const canvas = $('#world'),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(43, 1, 0.085, 2400)
const renderer = new T.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' })
renderer.outputColorSpace = T.LinearSRGBColorSpace
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
// Layer 1 holds traffic and people, layer 2 the grass. The lake mirrors neither.
camera.layers.enable(1)
camera.layers.enable(2)
const { map: skyMap } = makeAtmosphere(renderer, scene),
  moveSun = makeSun(scene),
  pipeline = makePipeline(renderer, skyMap),
  water = makeWater(renderer, scene, skyMap)
let sharpness = Math.min(1.7, devicePixelRatio)
const cityReady = makeCity(scene)
let hero
const traffic = createTraffic(),
  renderStreet = streetLife(scene, traffic)
const player = {},
  car = {},
  keys = new Set(),
  done = new Set(),
  dialog = $('dialog')
let updateCity,
  probe,
  vehicle,
  driving,
  route,
  t = 0,
  yaw,
  pitch,
  zoom,
  opening,
  follow,
  pace,
  drag,
  noticeUntil = 0
let ctx,
  sound = false,
  gain,
  motor
let view = '',
  orbit = 0.39,
  elevation = 0.62,
  radius = 510
function selectView(mode = '') {
  view = mode
  drag = null
  keys.clear()
  document.body.classList.toggle('aerial', !!view)
  $('#return').hidden = !view
  $('#view').setAttribute('aria-pressed', String(!!view))
  if (view === 'deck') {
    orbit = 3.54
    elevation = 0.66
    radius = 0
  } else if (view === 'lounge') {
    orbit = -0.103
    elevation = 0.182
    radius = 0
  } else if (view) {
    orbit = -0.55
    elevation = 0.635
    radius = 525
  }
}
$('#view').onclick = () => selectView(view ? '' : 'city')
$('#return').onclick = () => selectView()
$('#large').onclick = (e) => {
  const rect = e.target.getBoundingClientRect()
  const p = pinAt((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height)
  if (p) {
    route = route === p ? null : p
    dialog.close()
    selectView()
  }
}
function reset() {
  selectView()
  Object.assign(player, { x: spawn.x - 4.024, z: spawn.z + 0.06, angle: 3.37 })
  Object.assign(car, { ...spawn, speed: 0, angle: -Math.PI / 2 })
  resetDynamics(car)
  if (vehicle) traffic.reset()
  driving = false
  route = null
  yaw = 0.8
  pitch = 0.047
  zoom = 1
  opening = 1
  follow = 0
  pace = 0
  keys.clear()
  $('#notice').hidden = true
}
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.fov = 43
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(sharpness)
  renderer.setSize(innerWidth, innerHeight, false)
  pipeline.size(canvas.width, canvas.height)
  water.resize(canvas.width, canvas.height)
}
resize()
reset()
addEventListener('resize', resize)
const current = () => (driving ? car : player)
function alertGame(text) {
  $('#notice').textContent = text
  $('#notice').hidden = false
  noticeUntil = t + 3.5
}
function showMenu(map = false, help = false) {
  if (dialog.open) {
    dialog.close()
    return
  }
  keys.clear()
  drag = null
  $('#menu').hidden = map
  $('#atlas').hidden = !map
  $('#menu h1').textContent = help ? 'Besturing' : 'Pauze'
  if (map) {
    $('#places').replaceChildren()
    const choices = [...sites]
    if (!driving) choices.push(car)
    choices.forEach((v, i) => {
      const b = document.createElement('button')
      b.innerHTML =
        '<b>' +
        (done.has(v) ? '✓' : v === car ? '◆' : i + 1) +
        '</b> ' +
        (route === v ? 'Annuleer route' : v.name || 'Cullinan')
      b.onclick = () => {
        route = route === v ? null : v
        selectView()
        dialog.close()
      }
      $('#places').append(b)
    })
    $('#count').textContent = done.size + ' VAN ' + sites.length + ' ACTIVITEITEN'
    paint($('#large'), current(), driving ? car.angle : yaw, car, route, done, true)
  }
  dialog.showModal()
}
$('#pause').onclick = () => showMenu()
$('#help').onclick = () => showMenu(false, true)
$('#resume').onclick = $('#close').onclick = () => dialog.close()
$('#reset').onclick = () => {
  reset()
  dialog.close()
}
$('#map').onclick = $('#radar').onclick = () => showMenu(true)
$('#audio').onclick = () => {
  if (!ctx) {
    ctx = new AudioContext()
    gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(ctx.destination)
    motor = [0.5, 1, 2].map((ratio, i) => {
      const o = ctx.createOscillator(),
        level = ctx.createGain()
      o.type = i === 1 ? 'triangle' : 'sine'
      level.gain.value = [0.52, 0.38, 0.1][i]
      o.connect(level).connect(gain)
      o.start()
      return { o, ratio }
    })
  }
  ctx.resume()
  sound = !sound
  icon($('#audio'), sound ? 'sound' : 'mute')
  $('#audio').setAttribute('aria-label', sound ? 'Geluid uit' : 'Geluid aan')
  if (sound) chime()
}
function chime() {
  if (!sound) return
  const o = ctx.createOscillator(),
    v = ctx.createGain()
  o.connect(v)
  v.connect(ctx.destination)
  o.frequency.value = 587
  v.gain.value = 0.07
  v.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.36)
  o.start()
  o.stop(ctx.currentTime + 0.4)
}
function interact() {
  const action = getAction(player, car, driving)
  if (!action) return
  if (driving) {
    const p = exitPoint(car, traffic)
    if (!p) {
      alertGame('Parkeer iets verder van de stoeprand.')
      return
    }
    Object.assign(player, p, { angle: car.angle })
    resetDynamics(car)
    driving = false
  } else if (action === 'Instappen') {
    driving = true
    opening = 0
    follow = 0
    zoom = 1
    pitch = 0.225
    if (route === car) route = null
  } else {
    const site = sites.find((v) => v.action === action)
    done.add(site)
    if (site === sites[0]) selectView('deck')
    if (site === sites[4]) selectView('lounge')
    alertGame(site.done + '  ·  ' + done.size + '/' + sites.length)
    if (route === site) route = null
  }
  chime()
}
$('#interact').onclick = interact
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (view && !dialog.open) {
      selectView()
      return
    }
    if (!dialog.open) {
      e.preventDefault()
      showMenu()
    }
    return
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return
  if (e.code === 'KeyM' && !e.repeat) {
    showMenu(true)
    return
  }
  if (dialog.open) return
  if (e.code === 'KeyV' && !e.repeat) {
    selectView(view ? '' : 'city')
    return
  }
  if (view) return
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
  if (e.code === 'KeyE' && !e.repeat) interact()
  keys.add(e.code)
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => {
  keys.clear()
  drag = null
})
for (const el of document.querySelectorAll('[data-key]')) {
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId)
    keys.add(el.dataset.key)
  }
  el.onlostpointercapture = () => keys.delete(el.dataset.key)
}
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY }
}
canvas.onpointermove = (e) => {
  if (!drag) return
  if (view) {
    orbit -= (e.clientX - drag.x) * 0.006
    elevation = clamp(elevation + (e.clientY - drag.y) * 0.004, view !== 'city' ? -0.4 : 0.08, 1.48)
    drag = { x: e.clientX, y: e.clientY }
    return
  }
  yaw -= (e.clientX - drag.x) * 0.006
  pitch = clamp(pitch + (e.clientY - drag.y) * 0.004, driving ? 0.01 : -1.42, 1.22)
  follow = t + 2.25
  drag = { x: e.clientX, y: e.clientY }
}
canvas.onlostpointercapture = () => (drag = null)
canvas.onwheel = (e) => {
  if (view === 'city') radius = clamp(radius * Math.exp(e.deltaY * 0.00085), 120, 905)
  else if (!view) zoom = clamp(zoom * Math.exp(e.deltaY * 0.00085), 0.48, 1.95)
}
const held = (a, b) => Number(keys.has(a) || keys.has(b))
function simulate(dt) {
  t += dt
  traffic.step(dt, car, driving ? null : player)
  if (view) return
  const up = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'),
    right = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft')
  if (driving) {
    drive(car, up, right, keys.has('Space'), dt, traffic)
    if (!drag && t > follow)
      yaw = turn(
        yaw,
        car.angle + car.steering * clamp(car.speed * 0.052, -0.32, 0.42),
        1 - Math.exp(-dt * 5.2),
      )
  } else {
    const speed = held('ShiftLeft', 'ShiftRight') ? 5.8 : 3.1
    let moving = 0
    if (up || right) {
      opening = Math.max(0, opening - dt * 1.65)
      let dir = yaw + Math.atan2(right, up)
      player.angle = turn(player.angle, dir, 1 - Math.exp(-14 * dt))
      let a = { ...player, x: player.x + Math.sin(dir) * dt * speed }
      if (Math.abs(a.x - player.x) > 1e-7 && canWalk(a, car, traffic)) {
        player.x = a.x
        moving = 1
      }
      a = { ...player, z: player.z - Math.cos(dir) * dt * speed }
      if (Math.abs(a.z - player.z) > 1e-7 && canWalk(a, car, traffic)) {
        player.z = a.z
        moving = 1
      }
    }
    pace = lerp(pace, moving * (speed > 4 ? 1.32 : 1), 1 - Math.exp(-dt * 14))
    hero.animate(dt, t, pace)
  }
}
function draw() {
  const v = current(),
    wide = Math.max(1, 1.43 / camera.aspect)
  hero.root.visible = !driving && (pitch > -0.38 || !!view)
  hero.root.position.set(player.x, 0, player.z)
  hero.root.rotation.y = Math.PI - player.angle
  vehicle.root.position.set(car.x, 0.004, car.z)
  vehicle.root.rotation.y = Math.PI - car.angle
  vehicle.pose(car)
  const motion = driving ? clamp(Math.abs(car.speed) / 26, 0, 1) : 0
  const portrait = wide - 1
  const spread = 1 + portrait * 0.22 * opening
  camera.near = view ? 2 : 0.085
  const fov = view
    ? view === 'deck'
      ? 65
      : 54
    : T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(21.5 + motion * 2.7)) * spread))
  if (camera.fov !== fov) {
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
  const x = lerp(v.x, spawn.x - 1.12 + Math.min(0.18, portrait * 0.19), opening),
    z = lerp(v.z, spawn.z - 0.36, opening)
  const aim = driving ? 1.25 : lerp(1.14, 1.79, opening)
  const length =
    ((driving ? 8.6 + motion * 1.35 : lerp(5.35, 8.48, opening)) *
      zoom *
      (1 + (wide - 1) * (0.22 + 0.29 * opening))) /
    spread
  let r = length * Math.cos(pitch)
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  for (let j = 0.1; j < r; j += 0.14) {
    if (!driving && !opening && j > 1.1) {
      const [dx, dz] = local({ x: x - s * j, z: z + c * j }, car)
      if (Math.abs(dx) < 1.17 && Math.abs(dz) < 2.97 && aim + j * Math.tan(pitch) < 2.05) {
        r = Math.min(r, Math.max(1.1, j - 0.12))
        break
      }
    }
    if (solid(x - s * j, z + c * j)) {
      r = j
      break
    }
  }
  if (view === 'city') {
    const d = radius * Math.max(1, Math.min(1.7, 1 / camera.aspect))
    const centreX = burj.x - 60,
      centreZ = burj.z + 126
    camera.position.set(
      centreX - Math.sin(orbit) * Math.cos(elevation) * d,
      18 + d * Math.sin(elevation),
      centreZ + Math.cos(orbit) * Math.cos(elevation) * d,
    )
    camera.lookAt(centreX, 18, centreZ)
  } else if (view === 'deck') {
    camera.position.set(burj.x + Math.sin(orbit) * 9, 72, burj.z - Math.cos(orbit) * 9)
    camera.lookAt(
      camera.position.x + Math.sin(orbit),
      72 - Math.tan(elevation),
      camera.position.z - Math.cos(orbit),
    )
  } else if (view === 'lounge') {
    const { x, z } = sites[4]
    camera.position.set(x - 14.7, 63, z + 30)
    camera.lookAt(
      camera.position.x + Math.sin(orbit),
      63 - Math.tan(elevation),
      camera.position.z - Math.cos(orbit),
    )
  } else if (pitch < 0) {
    const lean = clamp(-pitch / 0.4, 0, 1)
    const standOff = Math.max(0.12, r * (1 - lean))
    const y = lerp(aim, 1.77, lean)
    camera.position.set(x - s * standOff, y, z + c * standOff)
    camera.lookAt(x, y - standOff * Math.tan(pitch), z)
  } else {
    camera.position.set(
      x - s * r,
      aim + Math.sin(pitch) * length + Math.min(1.2, (length * Math.cos(pitch) - r) * 0.4),
      z + c * r,
    )
    camera.lookAt(x, aim, z)
  }
  shared.clock.value = t
  if (view) moveSun(burj.x - 60, burj.z + 126, true)
  else moveSun(v.x, v.z, false)
  updateCity(camera.position, v)
  renderStreet(camera.position, v, !!view)
  mirrorSurroundings()
  water.reflect(camera)
  const jumped = view !== lastView
  lastView = view
  pipeline.render(scene, camera, {
    time: t,
    exposure: view === 'city' ? 1.35 : view ? 1.05 : 0.86,
    haze: view === 'city' ? 0.0003 : view ? 0.0007 : 0.0012,
    blur: view || jumped || !driving ? 0 : 0.55,
  })
  const action = getAction(player, car, driving)
  $('#interact').hidden = !action
  if ($('#interact strong').textContent !== action) $('#interact strong').textContent = action
  $('#speed').hidden = !driving
  $('#brake').hidden = !driving
  if (driving) $('#gear').textContent = car.gear < 0 ? 'R' : 'D' + car.gear
  if (driving) $('#speed b').textContent = Math.round(Math.abs(car.speed) * 3.6)
  $('#verb').textContent = driving ? 'Rijden' : 'Lopen'
  $('#district').textContent =
    view === 'deck' ? 'Burj Khalifa' : view === 'lounge' ? 'Address Downtown' : 'Downtown Dubai'
  if (t > noticeUntil) $('#notice').hidden = true
  $('#goal').hidden = !route
  const marker = $('#marker')
  marker.hidden = true
  if (route) {
    const way = directions(v, route),
      next = way[0]
    const remaining = way.reduce((sum, p, i) => sum + distance(i ? way[i - 1] : v, p), 0)
    const angle = Math.atan2(next.x - v.x, v.z - next.z) - yaw
    const location = new T.Vector3(route.x, 2.1 + 0.095 * Math.sin(t * 3), route.z).project(camera)
    if (location.z < 1 && location.z > 0 && Math.abs(location.x) < 0.94 && Math.abs(location.y) < 0.8) {
      marker.hidden = false
      marker.style.left = (location.x + 1) * 50 + '%'
      marker.style.top = (1 - location.y) * 50 + '%'
    }
    $('#goal').innerHTML =
      '<span style="display:inline-block;color:#ffc673;transform:rotate(' +
      angle +
      'rad)">↑</span> &nbsp;' +
      (route.name || 'Cullinan') +
      ' · ' +
      Math.round(remaining) +
      ' m'
  }
  paint($('#mini'), v, driving ? car.angle : yaw, car, route, done)
}
let lastView = ''
// Film the street around the car, one side of the cube per frame.
function mirrorSurroundings() {
  const { visible } = vehicle.root,
    person = hero.root.visible
  vehicle.root.visible = hero.root.visible = false
  const map = probe.next(car.x, 1.1, car.z)
  vehicle.root.visible = visible
  hero.root.visible = person
  if (map) vehicle.reflect(map)
}
// Lower the resolution on a slow graphics card, raise it again when there is room.
let pace60 = 1 / 60,
  settled = 0
function adapt(dt, now) {
  if (dt > 0 && dt < 0.1) pace60 = lerp(pace60, dt, 0.04)
  if (now - settled < 1500) return
  const limit = Math.min(1.7, devicePixelRatio)
  const next = pace60 > 1 / 44 ? sharpness * 0.86 : pace60 < 1 / 57 ? sharpness * 1.06 : sharpness
  const value = clamp(next, Math.min(0.6, limit), limit)
  if (Math.abs(value - sharpness) < 0.01) return
  settled = now
  sharpness = value
  resize()
}
let last = performance.now()
function frame(now) {
  let dt = clamp((now - last) / 1000, 0, 0.1)
  last = now
  if (ctx) {
    for (const { o, ratio } of motor)
      o.frequency.setTargetAtTime((car.rpm * ratio) / 10, ctx.currentTime, 0.045)
    gain.gain.setTargetAtTime(
      sound && driving && !dialog.open && !view ? 0.038 + 0.054 * car.load : 0,
      ctx.currentTime,
      0.055,
    )
  }
  adapt(dt, now)
  if (!dialog.open) {
    while (dt > 0) {
      const step = Math.min(1 / 90, dt)
      simulate(step)
      dt -= step
    }
    draw()
  }
  requestAnimationFrame(frame)
}
const mark = (n) => import.meta.env.DEV && performance.mark(n)
mark('start')
Promise.all([makeCar(scene), cityReady, makePlayer(scene)])
  .then(([v, city, avatar]) => {
    hero = avatar
    updateCity = city
    vehicle = v
    vehicle.root.position.set(car.x, 0, car.z)
    vehicle.root.visible = hero.root.visible = false
    // Light the city in two rounds: first by the sky alone, then by the sky
    // and the sunlit walls and streets.
    mark('models')
    scene.environment = makeProbe(renderer, scene, 128).take(spawn.x + 60, 24, spawn.z - 90)
    mark('probe1')
    bakeSkyVisibility(renderer, scene)
    mark('visibility')
    moveSun(burj.x - 60, burj.z + 126, true)
    scene.environment = makeProbe(renderer, scene, 256).take(spawn.x + 60, 24, spawn.z - 90)
    mark('probe2')
    vehicle.root.visible = true
    probe = makeProbe(renderer, scene, 192)
    probe.include(1)
    vehicle.reflect(scene.environment)
    draw()
    mark('drawn')
    $('#load').remove()
    requestAnimationFrame(frame)
  })
  .catch((e) => {
    console.error(e)
    $('#load').textContent = 'De spelwereld kon niet laden. Heropen het spel.'
  })
// Hooks for test shots, only in the development version.
if (import.meta.env.DEV)
  window.game = { T, scene, camera, renderer, pipeline, car, player, draw, simulate, selectView, set: (f) => f({ drive: (v) => (driving = v), look: (y, p, z = 1) => ((yaw = y), (pitch = p), (zoom = z), (opening = 0), (follow = 1e9)) }), sharp: (v) => ((sharpness = v), (settled = 1e12), resize()) }

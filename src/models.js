import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import carURL from './midnight.glb?url'
import { dress, surface } from './render/surfaces.js'

export function add(g, obj, x = 0, y = 0, z = 0) {
  g.add(obj)
  obj.position.set(x, y, z)
  return obj
}
export const cellOf = (x, z, size) => Math.floor(x / size) + '/' + Math.floor(z / size)
export const group = (g, ...pos) => add(g, new T.Group(), ...pos)
export function mesh(g, shape, c, ...pos) {
  const m = add(g, new T.Mesh(shape, surface(c)), ...pos)
  m.castShadow = m.receiveShadow = true
  return m
}
const cube = new T.BoxGeometry()
export function box(g, c, x, y, z, w, h, d, r = 0) {
  const o = mesh(g, r ? new RoundedBoxGeometry(w, h, d, 2, r) : cube, c, x, y, z)
  if (!r) o.scale.set(w, h, d)
  return o
}
export function ball(g, c, x, y, z, w, h, d, n = 12) {
  const m = mesh(g, new T.SphereGeometry(1, n, 9), c, x, y, z)
  m.scale.set(w, h, d)
  return m
}
export function rod(g, c, a, b, r, s = r, n = 8) {
  const start = new T.Vector3(...a),
    end = new T.Vector3(...b),
    v = end.clone().sub(start)
  const o = mesh(g, new T.CylinderGeometry(s, r, v.length(), n), c, ...start.lerp(end, 0.5).toArray())
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize())
  return o
}
const tau = 2 * Math.PI

// Horizontal sections specified by height, half width, depth at the front
// and depth at the back. The optional gap cuts the fade at the temples.
export function form(parent, material, sections, { n = 24, round = 1, shape, uv } = {}) {
  const positions = [],
    indices = [],
    coords = []
  const pow = (v) => Math.sign(v) * Math.pow(Math.abs(v), round)
  sections.forEach(([y, w, front, back, gap = 0], i) => {
    for (let j = 0; j <= n; j++) {
      const u = j / n,
        a = gap + (tau - gap * 2) * u
      const x = w * pow(Math.sin(a)),
        z = (front + back + (front - back) * pow(Math.cos(a))) / 2
      positions.push(...(shape ? shape(x, y, z, a, i) : [x, y, z]))
      if (uv) coords.push(...uv(u, y))
      if (i && j) {
        const k = i * (n + 1) + j
        indices.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1)
      }
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return mesh(parent, g, material)
}
// With a cell size, parts far apart stay separate, so the renderer can skip
// the districts that are out of view.
export function bake(root, cell = 0) {
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert(),
    batches = new Map()
  root.traverse((o) => {
    if (!o.isMesh || o.material.map) return
    const { elements: e } = o.matrixWorld
    const key = o.material.uuid + (cell ? cellOf(e[12], e[14], cell) : '')
    if (!batches.has(key)) batches.set(key, { material: o.material, parts: [] })
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    geo.deleteAttribute('uv')
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld))
    batches.get(key).parts.push(geo)
  })
  root.clear()
  for (const { material, parts } of batches.values()) mesh(root, mergeGeometries(parts), material)
  return root
}
export function canvasMap(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
// Lacquer, glass, metal and rubber for the Cullinan, by material name in the GLB.
// Glass keeps its full reflection however little it tints what lies behind it.
const clear = (opacity) => ({
  transparent: true,
  opacity,
  depthWrite: false,
  blending: T.CustomBlending,
  blendSrc: T.OneFactor,
  blendDst: T.OneMinusSrcAlphaFactor,
})
function finish(name, old) {
  const [color, roughness, metalness, more] = {
    Midnight: ['#050607', 0.32, 0.3, { clearcoat: 1, clearcoatRoughness: 0.02 }],
    Obsidian: ['#0a0a0b', 0.3, 0],
    Platinum: ['#c4c6c8', 0.12, 1],
    Chrome: ['#8c8e92', 0.16, 1],
    Brushed: ['#54565a', 0.32, 1],
    Smoke: ['#020303', 0.03, 0, clear(0.62)],
    Lens: ['#000000', 0.03, 0, clear(0.06)],
    Rubber: ['#0f0f0f', 0.82, 0],
    Seam: ['#020202', 0.9, 0],
    Leather: ['#a8927a', 0.5, 0],
    Cabin: ['#141416', 0.6, 0],
    Holder: ['#8a8780', 0.5, 0],
    Light: ['#fff4e2', 0.2, 0, { emissive: '#fff0d8', emissiveIntensity: 7 }],
    Stop: ['#5c0509', 0.15, 0, { emissive: '#ff1a10', emissiveIntensity: 1.6 }],
  }[name] ?? [old.color, 0.5, 0]
  const m = new (more?.clearcoat ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)({
    color,
    roughness,
    metalness,
    side: T.DoubleSide,
    ...more,
  })
  if (more?.transparent) return dress(m, 'car-glass')
  if (name === 'Seam') return dress(Object.assign(m, { envMapIntensity: 0 }), 'car-seam')
  // A thin film of road dust low on the body.
  const dust = `{ float low=1.-smoothstep(.15,.85,oPos.y); float k=low*(.25+.6*texture2D(detailMap,oPos.xz*.7+oPos.y).r)*.07;
    albedo=mix(albedo,vec3(.3,.25,.19),k); rough=mix(rough,.7,k); }`
  return dress(m, 'car-' + (more?.clearcoat ? 'coat' : 'bare'), dust)
}
export async function makeCar(scene) {
  const { scene: model } = await new GLTFLoader().loadAsync(carURL)
  const root = group(scene)
  root.add(model)
  const colors = {}
  model.traverse((o) => {
    if (!o.isMesh) return
    const k = o.material.name
    colors[k] ??= finish(k, o.material)
    o.material = colors[k]
  })
  const wheels = []
  for (const name of ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR']) {
    const pivot = group(root, name.endsWith('L') ? -1.03 : 1.03, 0.515, name[5] === 'F' ? 1.77 : -1.748)
    const hub = group(pivot),
      still = group(pivot)
    const parts = []
    model.traverse((o) => {
      if (o.isMesh && /^(Wheel|Caliper)/.test(o.name) && o.name.includes(name.slice(5))) parts.push(o)
    })
    for (const part of parts) (part.name.startsWith('Wheel') ? hub : still).attach(part)
    bake(hub)
    bake(still)
    wheels.push({ pivot, hub })
  }
  bake(model)
  const plate = canvasMap(512, 160, (p) => {
    p.fillStyle = '#ffefd7'
    p.fillRect(0, 0, 512, 160)
    p.fillStyle = '#1e1b34'
    p.font = 'bold 45px Arial'
    p.fillText('DUBAI', 21, 95)
    p.font = 'bold 108px Arial'
    p.textAlign = 'center'
    p.fillText('201', 340, 119)
  })
  const plateMaterial = dress(new T.MeshStandardMaterial({ map: plate, roughness: 0.35 }), 'plate')
  for (const s of [-1, 1]) {
    let m = add(
      model,
      new T.Mesh(new T.PlaneGeometry(0.479, 0.139), plateMaterial),
      0,
      s > 0 ? 0.487 : 0.8,
      s > 0 ? 2.9075 : -2.6915,
    )
    m.rotation.y = s > 0 ? 0 : Math.PI
  }
  return {
    root,

    // Everything on the car mirrors its own surroundings.
    reflect(map) {
      for (const m of [...Object.values(colors), plateMaterial]) m.envMap = map
    },
    pose(car) {
      colors.Stop.emissiveIntensity = car.braking ? 10 : 1.6
      model.rotation.set(car.pitch, 0, car.roll)
      model.position.y = -car.compression
      wheels.forEach(({ pivot, hub }, i) => {
        hub.rotation.x = car.travel / 0.515
        if (i < 2) pivot.rotation.y = -car.steering
      })
    },
  }
}

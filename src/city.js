import * as T from 'three'
import { downtown, mallRoof, fountains } from './downtown.js'
import { box, ball, rod, group, bake, mesh, canvasMap, add, cellOf } from './models.js'
import { random } from './math.js'
import {
  fixtures,
  buildings,
  burj,
  point,
  roads,
  lake,
  solid,
  onRoad,
  water,
  forecourt,
  forecourtRadius,
} from './layout.js'
import { dress } from './render/surfaces.js'
import { facadeBatch, looks } from './render/facade.js'
import { makeGround } from './render/ground.js'
import { loadScans } from './render/scans.js'
import {
  palmParts,
  frondMaterial,
  trunkMaterial,
  crownGeometry,
  branchGeometry,
  sprigMaterial,
  makeGrass,
} from './render/plants.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import towerURL from './burj.glb?url'
const ink = 'darkMetal',
  trim = 'bronze',
  lit = 'lamp',
  gold = 'bronze'
const rnd = random(1870)

function lamp() {
  const l = new T.Group()
  rod(l, ink, [0, 0, 0], [0, 3.54, 0], 0.078, 0.043)
  rod(l, ink, [0, 0, 0], [0, 0.54, 0], 0.147, 0.091)
  for (const y of [0.5, 3.31, 3.48]) rod(l, trim, [0, y, 0], [0, y + 0.04, 0], 0.083)
  rod(l, ink, [0, 3.51, 0], [0, 3.65, 0], 0.089, 0.209, 6)
  rod(l, lit, [0, 3.65, 0], [0, 4.14, 0], 0.169, 0.232, 6)
  rod(l, ink, [0, 4.14, 0], [0, 4.33, 0], 0.304, 0.058, 6)
  rod(l, ink, [0, 4.29, 0], [0, 4.47, 0], 0.067, 0.008)
  for (let i = 0; i < 6; i++) {
    const x = Math.sin((i * Math.PI) / 3),
      z = Math.cos((i * Math.PI) / 3)
    rod(l, ink, [x * 0.17, 3.64, z * 0.17], [x * 0.233, 4.16, z * 0.233], 0.014)
  }
  return bake(l)
}
function sign(g, text, x, y, z, width) {
  const map = canvasMap(1024, 180, (p) => {
    p.fillStyle = '#000'
    p.fillRect(0, 0, 1024, 180)
    p.fillStyle = '#fff'
    p.textBaseline = 'middle'
    p.textAlign = 'center'
    p.font = '600 96px Arial'
    p.fillText(text, 512, 99, 960)
  })
  const o = add(
    g,
    new T.Mesh(
      new T.PlaneGeometry(width, width * 0.176),
      dress(
        new T.MeshStandardMaterial({
          color: '#3a2f26',
          roughness: 0.4,
          metalness: 0.7,
          emissive: '#ffe3b8',
          emissiveMap: map,
          emissiveIntensity: 5,
        }),
        'sign',
      ),
    ),
    x,
    y,
    z,
  )
  o.rotation.y = Math.PI
  return o
}
function districts(items, at) {
  const cells = new Map()
  for (const item of items) {
    const { x, z } = at(item),
      key = cellOf(x, z, 130)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(item)
  }
  return [...cells.values()]
}
export async function makeCity(scene) {
  await loadScans()
  const ground = group(scene),
    structures = group(scene)
  const { cover } = makeGround(scene)
  const grass = makeGrass(scene, cover)
  markings(ground)
  fountains(scene)
  waterfront(ground)
  await architecture(scene, structures)
  const lampModel = lamp()
  const palmModel = new T.Group()
  const parts = palmParts(4)
  for (const [geometry, material] of [
    [parts.trunk, trunkMaterial],
    [parts.crown, frondMaterial],
  ])
    palmModel.add(new T.Mesh(geometry, material))
  const shrubs = []
  function plant(x, z, size) {
    const t = add(scene, palmModel.clone(), x, 0, z)
    t.scale.setScalar(size)
    t.rotation.y = rnd() * 6.28
    rod(ground, 'limestone', [x, -0.02, z], [x, 0.3, z], 0.86, 0.86, 28)
    rod(ground, 'soil', [x, 0.3, z], [x, 0.31, z], 0.74, 0.74, 20)
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257 + rnd()
      shrubs.push([x + 0.47 * Math.sin(a), 0.42, z + 0.47 * Math.cos(a), 0.26 + rnd() * 0.1])
    }
  }
  for (const { x, z, lamp } of fixtures) {
    if (lamp) add(scene, lampModel.clone(), x, 0, z)
    else
      plant(
        x,
        z,
        z < 0 ? 0.84 + rnd() * 0.38 : z === 105 ? 1.13 : Math.abs(x) === 105 ? 1.28 : 0.93 + rnd() * 0.35,
      )
  }
  greenery(scene, shrubs)
  bake(ground, 260)
  bake(structures, 260)
  // Reuse static geometry and keep the number of draw calls independent of tree count.
  scene.updateMatrixWorld(true)
  const scenery = []
  for (const template of [palmModel, lampModel]) {
    const copies = scene.children.filter((g) => g.children[0]?.geometry === template.children[0].geometry)
    for (const near of districts(copies, (g) => g.position)) {
      const batches = template.children.map((m, k) => {
        const batch = new T.InstancedMesh(m.geometry, m.material, near.length)
        near.forEach((g, i) => batch.setMatrixAt(i, g.children[k].matrixWorld))
        batch.castShadow = batch.receiveShadow = true
        batch.userData.noSkyShade = template === palmModel
        scene.add(batch)
        return batch
      })
      scenery.push({ copies: near, batches, palms: template === palmModel })
    }
    scene.remove(...copies)
  }
  const hidden = new T.Matrix4().makeTranslation(0, -50, 0)
  return (camera, focus) => {
    grass(focus.x, camera.y, focus.z)
    // Move obstructing props out of view while orbiting on narrow streets.
    const dx = camera.x - focus.x,
      dz = camera.z - focus.z
    for (const { copies, batches, palms } of scenery)
      copies.forEach((g, i) => {
        const x = g.position.x - focus.x,
          z = g.position.z - focus.z
        const u = (x * dx + z * dz) / (dx * dx + dz * dz)
        if (camera.y > 35) return
        const radius = palms && camera.y > 3.1 ? 2.9 : 0.54
        const hide = u > 0.035 && u < 1.17 && Math.hypot(x - u * dx, z - u * dz) < radius
        if (hide === !!g.userData.hidden) return
        g.userData.hidden = hide
        batches.forEach((batch, k) => {
          batch.setMatrixAt(i, hide ? hidden : g.children[k].matrixWorld)
          batch.instanceMatrix.needsUpdate = true
        })
      })
  }
}

function waterfront(ground) {
  const lights = 'strip'
  for (let i = 0; i < lake.length - 1; i++) {
    const a = lake[i],
      b = lake[i + 1],
      dx = b.x - a.x,
      dz = b.z - a.z
    const len = Math.hypot(dx, dz),
      x = (a.x + b.x) / 2,
      z = (a.z + b.z) / 2
    if (len < 0.1 || onRoad(x, z, 3) || solid(x, z)) continue
    const angle = Math.atan2(-dz, dx)
    box(ground, 'limestone', x, 0.06, z, len + 0.08, 0.14, 0.43).rotation.y = angle
        if (i % 3 === 0) {
      rod(ground, ink, [x, 0.04, z], [x, 0.63, z], 0.05)
      rod(ground, lights, [x, 0.63, z], [x, 0.72, z], 0.05)
      rod(ground, ink, [x, 0.72, z], [x, 0.75, z], 0.058)
    }
  }
}
// Lane paint, kerbs and bridge railings, as continuous ribbons along the road.
function markings(ground) {
  const paint = [],
    curb = []
  // profile: [distance from the road axis, height] from the road outwards
  const ribbon = (out, a, b, profile) => {
    for (let i = 1; i < profile.length; i++) {
      const [w0, y0] = profile[i - 1],
        [w1, y1] = profile[i]
      const at = (p, w, y) => [p.x + p.nx * w, y, p.z + p.nz * w]
      out.push(...at(a, w0, y0), ...at(b, w0, y0), ...at(b, w1, y1), ...at(a, w0, y0), ...at(b, w1, y1), ...at(a, w1, y1))
    }
  }
  roads.forEach(({ line, width }, id) => {
    const others = roads.filter((_, i) => i !== id)
    const crossing = (x, z) =>
      Math.hypot(x - forecourt.x, z - forecourt.z) < forecourtRadius ||
      others.some((r) => r.line.some((p) => Math.hypot(p.x - x, p.z - z) < r.width))
    for (const side of [1, -1]) {
      const steps = []
      line.forEach((p, i) => {
        const o = line[Math.max(i - 1, 0)],
          q = line[Math.min(i + 1, line.length - 1)],
          n = Math.hypot(q.x - o.x, q.z - o.z) || 1
        const next = { x: p.x, z: p.z, nx: (side * (q.z - o.z)) / n, nz: (-side * (q.x - o.x)) / n }
        const last = steps.at(-1)
        if (last)
          for (let k = 1; k < 5; k++) {
            const t = k / 5,
              mix = (key) => last[key] + (next[key] - last[key]) * t
            steps.push({ x: mix('x'), z: mix('z'), nx: mix('nx'), nz: mix('nz') })
          }
        steps.push(next)
      })
      let m = 0
      for (let i = 1; i < steps.length; i++) {
        const a = steps[i - 1],
          b = steps[i],
          len = Math.hypot(a.x - b.x, a.z - b.z)
        m += len
        if (len < 1e-3) continue
        if (side > 0 && m % 7 < 3 && !crossing(b.x, b.z))
          ribbon(paint, a, b, [
            [-0.06, 0.003],
            [0.06, 0.003],
          ])
        if (onRoad(b.x + b.nx * (width + 0.12), b.z + b.nz * (width + 0.12), 0.02)) continue
        ribbon(paint, a, b, [
          [width - 0.4, 0.003],
          [width - 0.28, 0.003],
        ])
        ribbon(curb, a, b, [
          [width, -0.03],
          [width + 0.02, 0.1],
          [width + 0.2, 0.11],
          [width + 0.21, -0.03],
        ])
        if (!water(b.x, b.z)) continue
        const out = width + 2.3,
          angle = Math.atan2(-(b.z - a.z), b.x - a.x)
        for (const y of [0.32, 0.62, 1.02])
          box(ground, 'steel', b.x + b.nx * out, y, b.z + b.nz * out, len + 0.12, y > 1 ? 0.06 : 0.03, y > 1 ? 0.09 : 0.03).rotation.y = angle
        if (i % 3 === 0) box(ground, ink, b.x + b.nx * out, 0.5, b.z + b.nz * out, 0.07, 1.04, 0.07)
      }
    }
  })
  for (const [list, name] of [
    [paint, 'paint'],
    [curb, 'curb'],
  ]) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(list, 3))
    g.computeVertexNormals()
    mesh(ground, g, name)
  }
}
const arch = (() => {
  const s = new T.Shape()
  s.moveTo(-1.22, 1.24)
  s.lineTo(1.22, 1.24)
  s.lineTo(1.22, 0)
  s.lineTo(1, 0)
  s.quadraticCurveTo(0.96, 0.7, 0, 1.06)
  s.quadraticCurveTo(-0.96, 0.7, -1, 0)
  s.lineTo(-1.22, 0)
  s.closePath()
  return new T.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false, curveSegments: 10 })
})()
async function architecture(scene, structures) {
  const { scene: tower } = await new GLTFLoader().loadAsync(towerURL)
  tower.name = 'Burj Khalifa'
  const palette = new Map()
  tower.traverse((o) => {
    if (!o.isMesh) return
    const m = o.material
    if (!palette.has(m.name)) palette.set(m.name, cladding(m.name))
    o.material = palette.get(m.name)
  })
  bake(tower)
  add(scene, tower, burj.x, 0, burj.z)
  const marble = 'limestone',
    stone = 'sandstone',
    glazing = 'glassDark'
  const walls = facadeBatch()
  surroundings(scene)
  const base = group(structures, burj.x, 0, burj.z)
  for (let j = 0; j < 3; j++) {
    const wing = group(base)
    wing.rotation.y = (j * Math.PI * 2) / 3
    rod(wing, glazing, [0, 0, -12], [0, 2.1, -12], 5.05, 5, 32)
    rod(wing, gold, [0, 2.08, -12], [0, 2.22, -12], 5.1, 5.1, 32)
    for (let k = 0; k < 24; k++) {
      let a = (k * Math.PI) / 12
      box(wing, marble, Math.cos(a) * 5.02, 1.04, -12 + Math.sin(a) * 5.02, 0.16, 2.1, 0.16)
    }
  }
  box(base, ink, 0, 2.64, 11.1, 12, 0.45, 5)
  box(base, gold, 0, 2.42, 13.6, 12, 0.075, 0.08)
  for (let x of [-5, -3, 3, 5]) box(base, marble, x, 1.23, 12.2, 0.23, 2.46, 0.23)
  sign(scene, 'B U R J   K H A L I F A', burj.x, 3.17, burj.z + 13.64, 9).rotation.y = 0
  const district = downtown(scene, structures)
  for (const b of buildings) {
    if (b.type === 'burj') continue
    const { x, z, type, w, d, h, angle } = b,
      g = group(structures, x, 0, z)
    g.rotation.y = angle
    if (district.build(g, b, walls)) {
      if (type === 'address') sign(scene, 'A D D R E S S', x, h + 3, z - d * 0.216, 12)
      continue
    }
    if (type === 'tower') {
      const f = rnd(),
        storey = 3.24,
        look = f < 0.4 ? looks.curtain : f < 0.72 ? looks.grid : looks.punched
      const floors = Math.max(3, Math.round((h - 5) / storey)),
        top = 5 + floors * storey
      walls.add(x, 5 + (floors * storey) / 2, z, w, floors * storey, d, angle, storey, look)
      // Tall lobby behind stone piers.
      box(g, glazing, 0, 2.5, 0, w - 1.1, 5, d - 1.1)
      box(g, marble, 0, 5.02, 0, w + 0.5, 0.62, d + 0.5)
      const piers = Math.max(3, Math.round(w / 4.6)),
        deepPiers = Math.max(3, Math.round(d / 4.6))
      for (const s of [-1, 1]) {
        for (let i = 0; i <= piers; i++)
          box(g, marble, (i / piers - 0.5) * (w - 0.5), 2.4, s * (d / 2 - 0.25), 0.62, 4.8, 0.62)
        for (let i = 1; i < deepPiers; i++)
          box(g, marble, s * (w / 2 - 0.25), 2.4, (i / deepPiers - 0.5) * (d - 0.5), 0.62, 4.8, 0.62)
      }
      if (look === looks.curtain) {
        // Fins that catch the low sun.
        for (let i = 0; i <= 8; i++)
          for (const s of [-1, 1])
            box(g, 'steel', (i / 8 - 0.5) * w, (top + 5.4) / 2, s * (d / 2 + 0.13), 0.09, top - 5.4, 0.3)
      } else balconies(g, w, d, floors, storey, f)
      box(g, look === looks.curtain ? 'darkMetal' : marble, 0, top + 0.45, 0, w + 0.4, 0.95, d + 0.4)
      box(g, 'roofing', 0, top + 0.94, 0, w - 0.4, 0.04, d - 0.4)
      box(g, 'concrete', w * 0.08, top + 2.1, 0, w * 0.42, 2.4, d * 0.46)
      for (let i = 0; i < 5; i++)
        box(g, 'steel', (rnd() - 0.5) * w * 0.7, top + 1.45, (rnd() < 0.5 ? -1 : 1) * d * 0.34, 1.7, 1.1, 1.3)
      continue
    }
    const mall = type === 'mall',
      palace = type === 'palace',
      studio = type === 'studio'
    box(g, mall ? marble : palace ? 'plasterPale' : 'plaster', 0, h / 2, 0, w, h, d)
    box(g, marble, 0, h, 0, w + 0.58, 0.46, d + 0.58)
    box(g, 'roofing', 0, h + 0.24, 0, w * 0.92, 0.1, d * 0.92)
    for (let i = 0; i < 4; i++) {
      const wall = group(g)
      wall.rotation.y = (Math.PI * i) / 2
      const width = i % 2 ? d : w,
        depth = i % 2 ? w : d,
        front = -depth * 0.5
      const count = Math.floor(width / (mall ? 5 : 3.1)),
        bay = width / count
      box(wall, glazing, 0, 2.2, front, width - 0.15, 4.4, 0.15)
      for (let j = 0; j < count; j++) {
        const u = (j + 0.5) * bay - width / 2
        box(wall, j % 4 === 0 ? 'timber' : 'glass', u, 1.94, front - 0.13, bay * 0.83, 3.5, 0.18)
        box(wall, marble, u - bay * 0.5, 2.21, front - 0.22, 0.39, 4.41, 0.7)
        box(wall, gold, u, 3.82, front - 0.26, bay * 0.82, 0.105, 0.05)
        if (!mall && !studio) {
          // Pointed arch in front of the shop window, framed windows above.
          mesh(wall, arch, marble, u, 2.35, front - 0.3).scale.set(bay * 0.41, 1.35, 1)
          box(wall, glazing, u, h * 0.755, front - 0.04, bay * 0.44, h * 0.21, 0.1)
          for (const s of [-1, 1]) {
            box(wall, marble, u + s * bay * 0.235, h * 0.755, front - 0.12, 0.12, h * 0.235, 0.26)
            box(wall, marble, u, h * (0.755 + s * 0.112), front - 0.14, bay * 0.54, 0.13, 0.32)
          }
          box(wall, 'timber', u, h * 0.755, front - 0.1, 0.05, h * 0.21, 0.05)
          box(wall, 'timber', u, h * 0.755, front - 0.1, bay * 0.44, 0.05, 0.05)
        }
      }
      box(wall, ink, 0, 4.56, front - 0.26, width + 0.58, 0.255, 0.86)
      box(wall, gold, 0, 4.69, front - 0.26, width + 0.62, 0.086, 0.89)
      if (mall || studio) {
        box(wall, glazing, 0, h * 0.71, front - 0.05, width, h * 0.26, 0.16)
        for (let k = -width / 2; k < width / 2; k += 2.5)
          box(wall, trim, k, h * 0.71, front - 0.21, 0.09, h * 0.26, 0.1)
      }
    }
    if (mall) {
      sign(scene, 'D U B A I    M A L L', x - w / 2 - 0.46, h * 0.71, z, 19).rotation.y = -Math.PI / 2
      mallRoof(g, b)
    } else if (studio) {
      sign(scene, '1 8 7 N   /   S T U D I O', x, 5.28, z + d * 0.5 + 0.8, 12).rotation.y = 0
      walls.add(x, h + 3, z, w * 0.69, 6, d * 0.78, 0, 3, looks.curtain)
    } else {
      for (let sx of [-1, 1])
        for (let sz of [-1, 1]) {
          const a = sx * (w / 2 - 1.42),
            v = sz * (d / 2 - 1.4)
          box(g, marble, a, h + 0.9, v, 2.63, 2.25, 2.63)
          box(g, stone, a, h + 2.03, v, 2.93, 0.19, 2.93)
          box(g, glazing, a, h + 2.25, v, 2.26, 0.28, 2.26)
        }
      if (palace) {
        for (const s of [-1, 1]) {
          const wing = group(g, s * w * 0.326, h + 0.28, 0)
          box(wing, marble, 0, 1.43, 0, w * 0.22, 2.86, d * 0.72)
          box(wing, stone, 0, 2.84, 0, w * 0.235, 0.28, d * 0.74)
          box(wing, glazing, 0, 2.99, 0, w * 0.18, 0.12, d * 0.65)
          for (let k = -2; k <= 2; k++)
            box(wing, k % 2 === 0 ? 'timber' : glazing, s * w * 0.11, 1.42, k * d * 0.132, 0.12, 1.67, d * 0.076)
          box(g, marble, 0, h + 1.05, s * d * 0.37, w * 0.45, 1.95, d * 0.127)
          box(g, trim, 0, h + 2.03, s * d * 0.37, w * 0.46, 0.17, d * 0.133)
        }
        ball(g, 'plasterPale', 0, h + 0.2, 0, w * 0.19, 4.1, w * 0.19, 40)
        rod(g, gold, [0, h + 4, 0], [0, h + 6.2, 0], 0.17, 0.026)
      }
    }
  }
  walls.build(scene)
}

// Slabs with glass railings along the long sides.
function balconies(g, w, d, floors, storey, f) {
  const wide = 0.32 + 0.14 * Math.round(f * 3)
  for (let i = 1; i < floors; i++) {
    const y = 5 + i * storey
    for (const s of [-1, 1]) {
      box(g, 'concrete', s * w * wide * 0.5, y, d / 2 + 0.62, w * wide * 0.84, 0.2, 1.3)
      box(g, 'concrete', s * w * wide * 0.5, y, -d / 2 - 0.62, w * wide * 0.84, 0.2, 1.3)
      for (const t of [-1, 1]) {
        box(g, 'railing', s * w * wide * 0.5, y + 0.58, t * (d / 2 + 1.23), w * wide * 0.83, 0.92, 0.03)
        box(g, 'steel', s * w * wide * 0.5, y + 1.07, t * (d / 2 + 1.23), w * wide * 0.84, 0.05, 0.07)
      }
    }
  }
}

// The Burj Khalifa: reflective glass, steel spandrels and vertical fins.
function cladding(name) {
  const metal = ['Edge', 'Steel', 'Louvre', 'Rose', 'Sunset'].includes(name)
  const [color, roughness] = {
    Edge: ['#c9cbca', 0.24],
    Steel: ['#9fa6aa', 0.28],
    Louvre: ['#6d7579', 0.36],
    Rose: ['#8f979b', 0.3],
    Sunset: ['#b3b6b5', 0.26],
    Light: ['#ffe8c4', 0.4],
    Deck: ['#4a4c4d', 0.7],
  }[name] ?? ['#51646f', 0.08]
  const m = new T.MeshStandardMaterial({ color, roughness, metalness: name === 'Deck' ? 0.1 : 0.95, side: T.DoubleSide })
  const storey = `{ vec2 q=vec2(atan(oPos.x,oPos.z)*46.,oPos.y/.92); vec2 w=vec2(.06,fwidth(q.y));
    float line=stripe(q.y,0.,.24,w.y); vec2 id=floor(vec2(q.x*.7,q.y));
    vec2 r=vec2(hash1(id),hash1(id+4.))-.5; float near=1.-smoothstep(.3,1.2,w.y);`
  return dress(
    m,
    'burj-' + (metal ? 'metal' : 'glass'),
    metal
      ? storey + ' albedo*=1.-.3*line; rough+=.08*r.x*near; }'
      : storey +
          ' albedo=mix(albedo,vec3(.42,.44,.45),line); rough=mix(rough,.3,line); albedo*=1.+.3*r.x*near;' +
          ' wN=normalize(wN+.03*near*vec3(r.x,r.y,r.x*.6)); glow+=vec3(1.,.66,.36)*.9*step(.94,hash1(id+11.))*(1.-line)*near; }',
  )
}

// Skyline beyond the drivable boundary.
function surroundings(scene) {
  const roll = random(605),
    far = facadeBatch()
  const flatParts = new Map()
  const boxes = (name, ...a) => {
    if (!flatParts.has(name)) flatParts.set(name, [])
    const [x, y, z, w, h, d] = a
    flatParts.get(name).push(new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z))
  }
  for (let i = -17; i <= 17; i++)
    for (let j = -17; j <= 17; j++) {
      const x = i * 74 + 375,
        z = j * 74 + 273
      if (x > -60 && x < 799 && z > -76 && z < 638) continue
      const out = Math.hypot(i, j)
      boxes('asphaltFar', x, -0.5, z, 74, 0.16, 74)
      boxes('terracotta', x, -0.42, z, 64, 0.15, 63)
      for (const dx of [-16, 16])
        for (const dz of [-16, 16]) {
          if (roll() < 0.2 + out * 0.022) continue
          const fx = x + dx + roll() * 5 - 2.5,
            fz = z + dz + roll() * 5 - 2.5,
            w = 12 + roll() * 14,
            d = 12 + roll() * 13
          const h = 9 + roll() ** 2.4 * (out < 9 ? 48 : 92),
            r = roll()
          const look = h > 34 ? (r < 0.6 ? looks.curtain : looks.grid) : r < 0.25 ? looks.grid : looks.punched
          far.add(fx, h / 2 - 0.4, fz, w, h, d, 0, 3.2, look)
          far.add(fx, h + 0.9, fz, w * 0.5, 2.6, d * 0.52, 0, 3.2, looks.curtain)
          if (h > 46 && r > 0.4) far.add(fx, h + 4, fz, w * 0.72, 8, d * 0.72, 0, 3.2, look)
        }
    }
  far.build(scene, false).userData.noSkyShade = true
  for (const [name, items] of flatParts) {
    const block = new T.InstancedMesh(
      new T.BoxGeometry(),
      dress(new T.MeshStandardMaterial({ color: name === 'asphaltFar' ? '#4b4844' : '#a8927a', roughness: 0.95 }), 'far'),
      items.length,
    )
    items.forEach((m, i) => block.setMatrixAt(i, m))
    block.receiveShadow = true
    block.userData.noSkyShade = true
    scene.add(block)
  }
}

function greenery(scene, shrubs) {
  const roll = random(606)
  // Rounded shade trees around the park and the plaza.
  const trees = []
  for (const [x, z, w, d, n] of [
    [340, 341, 32, 104, 75],
    [400, 251, 28, 44, 25],
    [572, 313, 90, 18, 45],
    [683, 321, 25, 20, 17],
    [710, 441, 10, 52, 24],
    [210, 579, 51, 13, 22],
    [160, 292, 34, 11, 19],
    [229, 476, 21, 13, 16],
    [315, 155, 66, 15, 19],
    [225, 630, 39, 13, 25],
    [550, 160, 20, 24, 12],
    [647, 159, 32, 20, 19],
    [720, 515, 16, 146, 69],
    [249, 486, 32, 8, 11],
    [607, 298, 79, 6, 47],
    [507, 295, 26, 12, 25],
    [443, 199, 26, 8, 15],
    [306, 350, 8, 75, 27],
    [132, 258, 58, 14, 32],
    [453, 616, 52, 15, 33],
    [388, 691, 28, 8, 14],
    [864, 671, 94, 5, 39],
    [640, 466, 21, 6, 12],
    [426, 561, 10, 27, 17],
    [639, 681, 31, 9, 24],
    [315, 571, 28, 6, 14],
    [680, 138, 27, 11, 15],
    [522, 151, 15, 22, 12],
    [832, 274, 35, 6, 15],
    [906, 744, 61, 9, 23],
  ]) {
    for (let i = 0; i < n; i++) {
      const a = roll() * Math.PI * 2,
        l = Math.sqrt(roll()),
        p = point(x + w * l * Math.cos(a), z + d * l * Math.sin(a))
      if (water(p.x, p.z) || onRoad(p.x, p.z, 3.8) || solid(p.x, p.z)) continue
      trees.push([p.x, p.z, 1.35 + roll() * 1.25, roll() * 6.28])
    }
  }
  const spin = new T.Matrix4(),
    size = new T.Vector3(),
    tint = new T.Color()
  const kinds = [31, 38, 45].map((seed, i) => [crownGeometry(seed, 150), branchGeometry(8 + i)]),
    ball = new T.IcosahedronGeometry(0.8, 1)
  districts(trees, ([x, z]) => ({ x, z })).forEach((set, k) => {
    const [leaf, stem] = kinds[k % kinds.length]
    const crown = new T.InstancedMesh(leaf, sprigMaterial, set.length),
      wood = new T.InstancedMesh(stem, trunkMaterial, set.length)
    // A plain ball stands in for the crown when the sky visibility is baked.
    const shade = new T.InstancedMesh(ball, sprigMaterial, set.length)
    set.forEach(([x, z, r, a], i) => {
      spin.makeRotationY(a).scale(size.set(r, r, r))
      wood.setMatrixAt(i, spin.setPosition(x, -0.02, z))
      crown.setMatrixAt(i, spin.setPosition(x, r * 1.85, z))
      shade.setMatrixAt(i, spin)
      crown.setColorAt(i, tint.setRGB(0.72 + roll() * 0.5, 0.78 + roll() * 0.3, 0.7 + roll() * 0.3))
    })
    for (const m of [crown, wood]) {
      m.castShadow = m.receiveShadow = true
      scene.add(m)
    }
    crown.userData.noSkyShade = true
    shade.visible = false
    shade.userData.onlySkyShade = true
    scene.add(shade)
  })
  const bush = new T.InstancedMesh(crownGeometry(90, 26, 0.9), sprigMaterial, shrubs.length)
  shrubs.forEach(([x, y, z, r], i) => {
    spin.makeRotationY(roll() * 6.28).scale(size.set(r, r, r))
    bush.setMatrixAt(i, spin.setPosition(x, y, z))
    bush.setColorAt(i, tint.setRGB(0.7 + roll() * 0.3, 0.8 + roll() * 0.4, 0.7))
  })
  bush.castShadow = bush.receiveShadow = true
  bush.frustumCulled = false
  bush.userData.noSkyShade = true
  scene.add(bush)
}

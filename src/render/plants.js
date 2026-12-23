import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from '../math.js'
import { dress } from './surfaces.js'
import { bounds } from './ground.js'

// Keep the coverage of cut-out leaves stable when the texture shrinks.
function leafTexture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const p = c.getContext('2d')
  draw(p)
  // Give the transparent border the leaf colour, against dark fringes.
  const img = p.getImageData(0, 0, w, h),
    d = img.data
  let sum = [0, 0, 0],
    n = 0
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3] > 200) {
      sum = sum.map((v, k) => v + d[i + k])
      n++
    }
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3] < 24) {
      for (let k = 0; k < 3; k++) d[i + k] = sum[k] / n
      d[i + 3] = 0
    }
  const t = new T.DataTexture(new Uint8Array(d.buffer), w, h)
  t.colorSpace = T.SRGBColorSpace
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}
const wind = (k) => ({
  move: `{
    vec3 o=vec3(0.);
    #ifdef USE_INSTANCING
    o=instanceMatrix[3].xyz;
    #endif
    float t=clock*1.3+o.x*.31+o.z*.23, free=uv.y*uv.y;
    transformed+=${k.toFixed(3)}*free*vec3(sin(t+position.y*2.),.35*sin(t*1.7+position.x*3.),cos(t*.83+position.z*2.));
  }`,
  declare: 'uniform float clock;\n',
})
function leaves(map, key, { sway = 0.05, color = '#ffffff', alpha = 0.42, surface = '' } = {}) {
  const m = new T.MeshStandardMaterial({
    map,
    color,
    side: T.DoubleSide,
    roughness: 0.62,
    alphaTest: alpha,
    vertexColors: true,
  })
  m.defines = { ...m.defines, FOLIAGE: '' }
  return dress(m, key, surface, { vertex: wind(sway) })
}
function strip(positions, uvs, colors, normals, index) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  if (normals) g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  g.setIndex(index)
  if (!normals) g.computeVertexNormals()
  return g
}

// Date palm: grey-green arching fronds, folded along the midrib, on a trunk
// with the stubs of old leaves.
export function palmParts(seed) {
  const rnd = random(seed),
    height = 6.1
  const pos = [],
    uvs = [],
    cols = [],
    idx = []
  const lean = (t) => 0.26 * t * t
  const count = 46
  for (let i = 0; i < count; i++) {
    const age = i / count,
      a = i * 2.39996 + rnd() * 0.3
    const lift = 1.32 - age * 1.75 + (rnd() - 0.5) * 0.18,
      len = 2.7 + 0.75 * Math.sin(age * 3) + rnd() * 0.4,
      bend = 0.95 + rnd() * 0.45
    let x = 0,
      y = 0,
      e = lift
    const segs = 9,
      half = 0.46 + rnd() * 0.08,
      tint = age > 0.9 ? [0.95, 0.72, 0.42] : [0.7 + rnd() * 0.24, 0.72 + rnd() * 0.2, 0.7 + rnd() * 0.25]
    const ca = Math.cos(a),
      sa = Math.sin(a),
      twist = (rnd() - 0.5) * 0.7
    for (let j = 0; j <= segs; j++) {
      const t = j / segs
      const shade = (0.42 + 0.58 * Math.min(1, t * 2.4)) * (1 - age * 0.18)
      for (const s of [-1, 0, 1]) {
        const w = s * half * Math.cos(0.55),
          // Leaflets stand up from the midrib and hang down near the tip.
          fold = Math.abs(s) * half * (0.42 - t * 0.75) + s * twist * t * 0.4
        const px = x + 0.1 - Math.sin(e) * fold,
          py = y + Math.cos(e) * fold
        pos.push(lean(1) + ca * px - sa * w, height + py, sa * px + ca * w)
        uvs.push(s * 0.5 + 0.5, t)
        cols.push(...tint.map((v) => v * shade))
      }
      if (j < segs) {
        const k = (pos.length / 3 - 3) | 0
        for (const o of [0, 1]) idx.push(k + o, k + o + 1, k + o + 3, k + o + 1, k + o + 4, k + o + 3)
      }
      x += (Math.cos(e) * len) / segs
      y += (Math.sin(e) * len) / segs
      e -= (bend * (0.5 + t)) / segs
    }
  }
  const crown = strip(pos, uvs, cols, null, idx)
  const p2 = [],
    c2 = [],
    i2 = [],
    rings = 40,
    n = 9
  for (let i = 0; i <= rings; i++) {
    const t = i / rings,
      foot = Math.exp(-t * 22) * 0.09,
      head = Math.max(0, t - 0.88) * 0.95
    for (let j = 0; j <= n; j++) {
      const a = (j / n) * Math.PI * 2,
        stub = ((i % 2 ? 0.5 : 0) + (j / n) * 7) % 1
      const r = 0.165 - t * 0.025 + foot + head + (i % 2 ? 0.024 : 0) * (0.5 + stub)
      p2.push(lean(t) + Math.cos(a) * r, t * height, Math.sin(a) * r)
      const v = (i % 2 ? 1 : 0.55) * (0.8 + stub * 0.35)
      c2.push(v, v * 0.96, v * 0.9)
      if (i && j) {
        const k = i * (n + 1) + j
        i2.push(k - n - 2, k - 1, k, k - n - 2, k, k - n - 1)
      }
    }
  }
  const trunk = new T.BufferGeometry()
  trunk.setAttribute('position', new T.Float32BufferAttribute(p2, 3))
  trunk.setAttribute('color', new T.Float32BufferAttribute(c2, 3))
  trunk.setIndex(i2)
  trunk.computeVertexNormals()
  return { crown, trunk }
}
const frond = leafTexture(256, 1024, (p) => {
  const rnd = random(12)
  p.lineCap = 'round'
  for (let i = 0; i < 92; i++) {
    const t = i / 92,
      y = 26 + t * 965
    const reach = 124 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.93)), 0.55)
    for (const s of [-1, 1]) {
      const l = reach * (0.86 + rnd() * 0.16),
        rise = 46 + 34 * t + rnd() * 12
      const g = 92 + rnd() * 46
      p.fillStyle = `rgb(${g * 0.8},${g * 0.92},${g * 0.6})`
      p.beginPath()
      p.moveTo(128, y - 4)
      p.quadraticCurveTo(128 + s * l * 0.5, y + rise * 0.35 - 7, 128 + s * l, y + rise)
      p.quadraticCurveTo(128 + s * l * 0.5, y + rise * 0.35 + 6, 128, y + 5)
      p.fill()
    }
  }
  p.strokeStyle = '#a59a62'
  p.lineWidth = 7
  p.beginPath()
  p.moveTo(128, 0)
  p.lineTo(128, 985)
  p.stroke()
})
export const frondMaterial = leaves(frond, 'frond', { sway: 0.09 })
export const trunkMaterial = dress(
  new T.MeshStandardMaterial({ color: '#8a7560', roughness: 0.95, vertexColors: true }),
  'trunk',
  `{ vec2 q=vec2(atan(oPos.x,oPos.z)*.6,oPos.y*.5); vec4 a=texture2D(detailMap,q*vec2(1.,3.)); albedo*=.6+.8*a.g;
     wN=relief(wN,(a.ba-.5)*2.,.6*(1.-smoothstep(10.,40.,far))); }`,
)

// Broad crowns, built from sprigs that follow the outline of the tree.
const sprig = leafTexture(512, 512, (p) => {
  const rnd = random(77)
  for (let k = 0; k < 9; k++) {
    const a = -Math.PI / 2 + (k - 4) * 0.36 + (rnd() - 0.5) * 0.2,
      l = 175 + rnd() * 65
    const x0 = 256,
      y0 = 490
    const x1 = x0 + Math.cos(a) * l * 1.35,
      y1 = y0 + Math.sin(a) * l * 1.75
    p.strokeStyle = '#584a35'
    p.lineWidth = 4
    p.beginPath()
    p.moveTo(x0, y0)
    p.lineTo(x1, y1)
    p.stroke()
    for (let i = 0; i < 26; i++) {
      const t = 0.16 + (i / 26) * 0.86,
        s = i % 2 ? 1 : -1
      const x = x0 + (x1 - x0) * t,
        y = y0 + (y1 - y0) * t,
        r = a + s * (0.75 + rnd() * 0.55)
      const g = 78 + rnd() * 72,
        size = 19 + rnd() * 15
      p.save()
      p.translate(x, y)
      p.rotate(r)
      p.fillStyle = `rgb(${g * 0.72},${g},${g * 0.36})`
      p.beginPath()
      p.moveTo(0, 0)
      p.quadraticCurveTo(size * 0.5, -size * 0.36, size * 1.25, 0)
      p.quadraticCurveTo(size * 0.5, size * 0.36, 0, 0)
      p.fill()
      p.restore()
    }
  }
})
export const sprigMaterial = leaves(sprig, 'sprig', { sway: 0.05 })
export function crownGeometry(seed, cards = 130, flatten = 0.8) {
  const rnd = random(seed),
    pos = [],
    uvs = [],
    cols = [],
    nor = [],
    idx = []
  const lobes = Array.from({ length: 7 }, (_, i) => {
    const a = i * 2.4 + rnd(),
      r = i ? 0.34 + rnd() * 0.22 : 0
    return [Math.cos(a) * r, (rnd() - 0.35) * 0.42, Math.sin(a) * r, 0.44 + rnd() * 0.17]
  })
  const u = new T.Vector3(),
    v = new T.Vector3(),
    n = new T.Vector3(),
    c = new T.Vector3()
  for (let i = 0; i < cards; i++) {
    const lobe = lobes[i % lobes.length],
      y = 1 - 2 * ((i + 0.5) / cards) + (rnd() - 0.5) * 0.15,
      a = i * 2.39996
    const s = Math.sqrt(Math.max(0, 1 - y * y))
    n.set(Math.cos(a) * s, y, Math.sin(a) * s).normalize()
    c.copy(n)
      .multiplyScalar(lobe[3] * (0.68 + rnd() * 0.36))
      .add(u.set(lobe[0], lobe[1], lobe[2]))
    v.set(rnd() - 0.5, 0.35 + rnd() * 0.7, rnd() - 0.5)
      .addScaledVector(n, 0.9)
      .normalize()
    u.crossVectors(v, n)
    if (u.lengthSq() < 0.02) u.set(1, 0, 0.3)
    u.normalize()
    const size = 0.27 + rnd() * 0.14,
      k = pos.length / 3
    const deep = Math.min(1, 0.32 + 0.75 * c.length()) * (0.72 + 0.28 * Math.min(1, c.y + 0.7))
    const hue = 0.88 + rnd() * 0.24
    for (const [p, q] of [
      [-1, -0.35],
      [1, -0.35],
      [1, 1.55],
      [-1, 1.55],
    ]) {
      pos.push(
        c.x + (u.x * p + v.x * q) * size,
        (c.y + (u.y * p + v.y * q) * size) * flatten,
        c.z + (u.z * p + v.z * q) * size,
      )
      uvs.push(p / 2 + 0.5, q > 0 ? 0 : 1)
      nor.push(n.x * 0.8 + c.x, n.y * 0.7 + c.y + 0.3, n.z * 0.8 + c.z)
      cols.push(deep * hue, deep, deep * 0.9)
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  const g = strip(pos, uvs, cols, nor, idx)
  g.normalizeNormals()
  return g
}
export function branchGeometry(seed) {
  const rnd = random(seed),
    parts = []
  const limb = (a, b, r, s) => {
    const d = new T.Vector3().subVectors(b, a),
      g = new T.CylinderGeometry(s, r, d.length(), 7, 1)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()))
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    parts.push(g)
  }
  const fork = new T.Vector3(0.03, 0.95, -0.02)
  limb(new T.Vector3(), fork, 0.075, 0.055)
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + rnd() * 0.5
    const end = new T.Vector3(Math.cos(a) * 0.48, 1.55 + rnd() * 0.35, Math.sin(a) * 0.48)
    limb(fork, end, 0.043, 0.014)
  }
  const g = mergeGeometries(parts)
  g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3))
  return g
}

// Blades of grass in a square that travels along with the camera. The
// vertex shader looks up in the ground map whether there is a lawn below.
export function makeGrass(scene, cover) {
  const rnd = random(5),
    field = 34,
    count = 26000
  const pos = [],
    uvs = [],
    idx = []
  for (let b = 0; b < 5; b++) {
    const a = b * 1.256 + 0.4,
      x = Math.cos(b * 2.4) * 0.035,
      z = Math.sin(b * 2.4) * 0.035,
      w = 0.0065
    const lean = 0.03 + b * 0.008,
      h = 0.062 + (b % 3) * 0.016,
      k = pos.length / 3
    const c = Math.cos(a),
      s = Math.sin(a)
    pos.push(x - s * w, 0, z + c * w, x + s * w, 0, z - c * w)
    pos.push(x + c * lean * 0.4 - s * w * 0.7, h * 0.62, z + s * lean * 0.4 + c * w * 0.7)
    pos.push(x + c * lean * 0.4 + s * w * 0.7, h * 0.62, z + s * lean * 0.4 - c * w * 0.7)
    pos.push(x + c * lean, h, z + s * lean)
    uvs.push(0, 0, 1, 0, 0, 0.6, 1, 0.6, 0.5, 1)
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4)
  }
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.setAttribute(
    'spot',
    new T.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => rnd() * (i % 4 < 2 ? field : 1)), 4),
  )
  g.setIndex(idx)
  g.instanceCount = count
  const focus = { value: new T.Vector3() }
  const m = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.7 })
  m.defines = { ...m.defines, FOLIAGE: '' }
  dress(m, 'grass', 'albedo=mix(vec3(.05,.075,.016),mix(vec3(.12,.17,.035),vec3(.24,.21,.09),blade.x),blade.y);', {
    declare: 'varying vec2 blade;\n',
    uniforms: { cover, focus },
    vertex: {
      declare: `attribute vec4 spot; varying vec2 blade; uniform sampler2D cover, detailMap; uniform vec3 focus; uniform float clock;\n`,
      move: `{
        float size=${field.toFixed(1)}; vec2 at=spot.xy+size*floor((focus.xz-spot.xy)/size+.5);
        vec2 g=(at-vec2(${bounds.x.toFixed(1)},${bounds.z.toFixed(1)}))/vec2(${bounds.w.toFixed(1)},${bounds.d.toFixed(1)});
        float lawn=smoothstep(.55,.8,textureLod(cover,g,0.).g), away=distance(at,focus.xz)/(size*.5);
        float k=lawn*(1.-smoothstep(.65,1.,away))*(.7+.7*spot.z);
        float r=spot.w*6.283; mat2 turn=mat2(cos(r),-sin(r),sin(r),cos(r));
        transformed.xz=turn*transformed.xz*1.5; transformed*=k;
        transformed.xz+=at+.018*uv.y*uv.y*k*vec2(sin(clock*1.9+at.x*.7),cos(clock*1.6+at.y*.6));
        transformed.y-=.012+step(k,.01)*2.;
        blade=vec2(spot.z*textureLod(detailMap,at*.05,0.).r*1.6,uv.y);
      }`,
    },
  })
  const mesh = new T.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.userData.noSkyShade = true
  mesh.layers.set(2)
  scene.add(mesh)
  return (x, y, z) => {
    mesh.visible = y < 14
    focus.value.set(x, y, z)
  }
}

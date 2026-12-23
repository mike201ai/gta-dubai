import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ball, box, form, rod, mesh } from './models.js'
import { dress } from './render/surfaces.js'
import { clamp } from './math.js'

// "paint" takes the colour of the instance. The rest keeps its own finish.
const plain = (color, roughness, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness })
const paint = plain('#ffffff', 0.3, 0),
  cloth = plain('#ffffff', 0.92),
  glass = plain('#07090a', 0.04),
  rubber = plain('#101010', 0.88),
  rim = plain('#a4a7aa', 0.24, 1),
  black = plain('#0b0b0c', 0.5),
  chrome = plain('#b9bcbf', 0.14, 1),
  plate = plain('#d8d6cc', 0.4),
  well = plain('#020202', 1),
  shoe = plain('#2a2522', 0.7)
const lacquer = ['#e4e3df', '#23384d', '#8b8d8f', '#15161a', '#c9c5bb', '#5a1a1c']
const clothes = [
  '#e6e2d8',
  '#8d5a48',
  '#5f7f7a',
  '#26282e',
  '#cbbfa8',
  '#3d5570',
  '#a98b55',
  '#0d0d0f',
  '#49616b',
  '#dcdad5',
  '#5d4a5c',
  '#8a8b7d',
]
const skin = ['#8a5a3f', '#a87353', '#5b3a28', '#c08b6c']

// Combine a rigid part into a single draw. Colour, roughness and metalness
// travel with the vertices. "part" marks panels that the shader finishes:
// 1 bodywork with doors and wheel arches, 2 cabin with windows.
function batch(scene, capacity, make, { glow = 0, key = 'street' } = {}) {
  const model = new T.Group()
  make(model)
  model.updateMatrixWorld(true)
  const parts = []
  model.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    g.applyMatrix4(o.matrixWorld)
    const n = g.attributes.position.count,
      m = o.material
    const livery = new Float32Array(n * 4),
      finish = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      m.color.toArray(livery, i * 4)
      livery[i * 4 + 3] = m === paint || m === cloth ? 1 : 0
      finish.set([m.roughness, m.metalness, o.userData.part ?? 0], i * 3)
    }
    g.setAttribute('livery', new T.BufferAttribute(livery, 4))
    g.setAttribute('finish', new T.BufferAttribute(finish, 3))
    if (!g.attributes.cabin) g.setAttribute('cabin', new T.BufferAttribute(new Float32Array(n * 2), 2))
    g.deleteAttribute('uv')
    parts.push(g)
  })
  const mat = dress(
    new T.MeshPhysicalMaterial({ side: T.DoubleSide, clearcoat: key === 'car' ? 1 : 0, clearcoatRoughness: 0.03 }),
    key + (glow ? '-glow' : ''),
    glow
      ? `glow+=albedo*${glow.toFixed(1)};`
      : key === 'car'
        ? carCode
        : `rough=vFinish.x; metal=vFinish.y; { vec4 a=texture2D(detailMap,planar(oPos,wN)*4.); albedo*=1.+.25*(a.g-.5)+.2*(a.r-.5); wN=relief(wN,(a.ba-.5)*2.,.3*(1.-smoothstep(4.,16.,far))); }`,
    {
      declare: 'varying vec3 vFinish; varying vec2 vCabin; varying float vTint;\n',
      vertex: {
        declare:
          'attribute vec4 livery; attribute vec3 finish; attribute vec2 cabin; varying vec3 vFinish; varying vec2 vCabin; varying float vTint;\n',
        color: 'vColor.xyz=mix(livery.rgb,vColor.xyz,livery.w); vFinish=finish; vCabin=cabin; vTint=livery.w;',
      },
    },
  )
  const instances = new T.InstancedMesh(mergeGeometries(parts), mat, capacity)
  instances.frustumCulled = false
  instances.castShadow = !glow
  instances.receiveShadow = !glow
  instances.instanceMatrix.setUsage(T.DynamicDrawUsage)
  instances.count = 0
  instances.setColorAt(0, new T.Color())
  instances.userData.noSkyShade = true
  // Small moving things stay out of the mirror image in the lake.
  instances.layers.set(1)
  scene.add(instances)
  return instances
}
const carCode = `
  rough=vFinish.x; metal=vFinish.y; float coat=vTint;
  if(vFinish.z>.5&&vFinish.z<1.5){
    vec2 w=vec2(oPos.z,oPos.y-.365); float wheel=min(length(w-vec2(1.4,0.)),length(w+vec2(1.4,0.)));
    if(wheel<.425&&abs(oPos.x)>.55) discard;
    float px=fwidth(oPos.z)+fwidth(oPos.y), side=smoothstep(.75,.9,abs(oPos.x));
    float lip=1.-smoothstep(.43,.445+px,wheel);
    float doors=0.; vec3 at=vec3(.86,-.24,-1.16);
    for(int i=0;i<3;i++){ float x=oPos.z-at[i]+(i==2?.35*max(0.,.62-oPos.y):0.); doors=max(doors,1.-smoothstep(.004,.007+px,abs(x))); }
    doors*=step(.33,oPos.y)*side*(1.-smoothstep(.01,.03,px));
    float hood=(1.-smoothstep(.004,.008+px,abs(oPos.z-2.02)))*step(.6,wN.y)*(1.-smoothstep(.01,.03,px));
    float sill=1.-smoothstep(.27,.275+px,oPos.y);
    albedo*=1.-.85*max(max(doors,hood),lip*.5); albedo=mix(albedo,vec3(.012),sill); coat*=1.-sill; rough=mix(rough,.7,sill);
    float dust=(1.-smoothstep(.2,.8,oPos.y))*(.2+.5*texture2D(detailMap,oPos.zy*.8).r)*.25; albedo=mix(albedo,vec3(.32,.26,.2),dust); rough+=dust;
  } else if(vFinish.z>1.5){
    vec2 c=vCabin, px=fwidth(c)+.002; bool side=abs(normalize(cross(dFdx(oPos),dFdy(oPos))).x)>.55;
    if(vTint<.5) albedo=mix(vec3(.61,.53,.34),albedo,smoothstep(.86,.87,c.y));
    float up=smoothstep(.05,.05+px.y,c.y)*(1.-smoothstep(.87,.87+px.y,c.y)), pane;
    if(side){
      pane=up*smoothstep(.09,.09+px.x,c.x)*(1.-smoothstep(.9,.9+px.x,c.x));
      float post=1.-smoothstep(.018,.018+px.x,abs(c.x-.5));
      albedo=mix(albedo,vec3(.006,.007,.008),pane); rough=mix(rough,.035,pane); rough=mix(rough,.4,post*pane); coat*=1.-pane*post;
    } else if(c.y<.93){
      pane=up*(1.-smoothstep(.56,.6,abs(oPos.x)+.16*c.y)); albedo=mix(albedo,vec3(.006,.007,.008),pane); rough=mix(rough,.035,pane);
    }
  }
  material_coat=max(coat,vFinish.z>.5?1.-vTint:0.);`
const color = new T.Color()
function put(b, m, tint = paint) {
  b.setMatrixAt(b.count, m)
  b.setColorAt(b.count++, color.set(tint))
}
const curve = (points) => (z) => {
  let i = 1
  while (i < points.length - 1 && z > points[i][0]) i++
  const [a, u] = points[i - 1],
    [b, v] = points[i],
    before = points[i - 2] ?? points[i - 1],
    after = points[i + 1] ?? points[i]
  const t = clamp((z - a) / (b - a), 0, 1),
    m = ((v - before[1]) / (b - before[0])) * (b - a),
    n = ((after[1] - u) / (after[0] - a)) * (b - a)
  const tt = t * t,
    ttt = tt * t
  return (2 * ttt - 3 * tt + 1) * u + (ttt - 2 * tt + t) * m + (3 * tt - 2 * ttt) * v + (ttt - tt) * n
}
// Bodywork as cross sections along the length of the car.
function shell(g, { top, low, wide }) {
  const heights = curve(top),
    floor = curve(low),
    widths = curve(wide)
  const verts = [],
    indices = [],
    steps = 64
  const z0 = top[0][0],
    z1 = top.at(-1)[0]
  let n
  for (let i = 0; i <= steps; i++) {
    // More sections towards both bumpers, where the shape turns fastest.
    const z = (z0 + z1) / 2 - ((z1 - z0) / 2) * Math.cos((Math.PI * i) / steps)
    const h = heights(z),
      l = floor(z),
      w = widths(z),
      d = h - l
    const half = [
      [0, l],
      [w * 0.86, l],
      [w * 0.955, l + d * 0.1],
      [w * 0.985, l + d * 0.28],
      [w, l + d * 0.5],
      [w * 0.992, l + d * 0.7],
      [w * 0.975, l + d * 0.8],
      [w * 0.968, l + d * 0.86],
      [w * 0.93, l + d * 0.945],
      [w * 0.84, l + d * 0.99],
      [w * 0.6, h + 0.012],
      [w * 0.3, h + 0.025],
      [0, h + 0.03],
    ]
    const ring = [
      ...half,
      ...half
        .slice(1, -1)
        .reverse()
        .map(([x, y]) => [-x, y]),
    ]
    n = ring.length
    for (const [x, y] of ring) verts.push(x, y, z)
  }
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < n; j++) {
      const a = i * n + j,
        b = i * n + ((j + 1) % n)
      indices.push(a, b, a + n, b, b + n, a + n)
    }
  const last = steps * n
  for (let j = 1; j < n - 1; j++) {
    indices.push(0, j + 1, j)
    indices.push(last, last + j, last + j + 1)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  mesh(g, geometry, paint).userData.part = 1
}
// Glasshouse as horizontal sections: [height, half width, rear z, front z, radius]
function cabin(g, sections, c) {
  const verts = [],
    indices = [],
    place = [],
    n = 32,
    y0 = sections[0][0],
    y1 = sections.at(-1)[0]
  for (const [y, x, z0, z1, r] of sections)
    for (let j = 0; j < n; j++) {
      const side = Math.floor(j / 8),
        a = Math.PI + (side * Math.PI) / 2 + ((j % 8) * Math.PI) / 14
      const z = (side < 2 ? z0 + r : z1 - r) + Math.sin(a) * r
      verts.push((side === 0 || side === 3 ? -x + r : x - r) + Math.cos(a) * r, y, z)
      place.push((z - z0) / (z1 - z0), (y - y0) / (y1 - y0))
    }
  for (let i = 1; i < sections.length; i++)
    for (let j = 0; j < n; j++) {
      const k = (i - 1) * n + j,
        l = (i - 1) * n + ((j + 1) % n)
      indices.push(k, k + n, l, l, k + n, l + n)
    }
  const top = (sections.length - 1) * n
  for (let j = 1; j < n - 1; j++) indices.push(top, top + j + 1, top + j)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geometry.setAttribute('cabin', new T.Float32BufferAttribute(place, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  mesh(g, geometry, c).userData.part = 2
}
const shapes = {
  sedan: { belt: 0.94, roof: 1.45, nose: 0.8, tail: 0.98, cab: [-1.98, 1.22, -1.12, 0.28] },
  taxi: { belt: 0.94, roof: 1.46, nose: 0.8, tail: 0.98, cab: [-1.95, 1.22, -1.16, 0.28] },
  coupe: { belt: 0.86, roof: 1.27, nose: 0.68, tail: 0.92, cab: [-1.95, 0.98, -0.82, 0.08] },
  suv: { belt: 1.1, roof: 1.76, nose: 0.97, tail: 1.12, cab: [-2.2, 1.18, -1.92, 0.42] },
}
const lampHeight = (style) => shapes[style].nose * 0.86
function coach(g, style) {
  const { belt, roof, nose, tail, cab } = shapes[style],
    taxi = style === 'taxi'
  shell(g, {
    top: [
      [-2.3, tail * 0.74],
      [-2.25, tail * 0.95],
      [-2.05, tail],
      [-1.3, belt + 0.02],
      [0.2, belt],
      [1.1, belt - 0.01],
      [1.75, nose + 0.05],
      [2.12, nose - 0.04],
      [2.27, nose * 0.8],
      [2.33, nose * 0.6],
    ],
    low: [
      [-2.3, 0.46],
      [-2.2, 0.32],
      [-1.8, 0.22],
      [1.7, 0.2],
      [2.2, 0.2],
      [2.33, 0.3],
    ],
    wide: [
      [-2.3, 0.7],
      [-2.22, 0.83],
      [-1.95, 0.915],
      [-1.2, 0.945],
      [0.9, 0.945],
      [1.75, 0.925],
      [2.08, 0.85],
      [2.25, 0.7],
      [2.33, 0.5],
    ],
  })
  const [r0, f0, r1, f1] = cab,
    h = roof - belt
  const at = (t, w, r) => [belt - 0.03 + (h + 0.03) * t, w, r0 + (r1 - r0) * t, f0 + (f1 - f0) * t, r]
  cabin(
    g,
    [
      at(0, 0.875, 0.2),
      at(0.3, 0.828, 0.2),
      at(0.62, 0.765, 0.2),
      at(0.84, 0.705, 0.2),
      [roof - 0.035, 0.655, r1 + 0.03, f1 - 0.05, 0.2],
      [roof - 0.008, 0.58, r1 + 0.13, f1 - 0.16, 0.2],
      [roof, 0.42, r1 + 0.35, f1 - 0.4, 0.2],
    ],
    taxi ? plain('#8e1517', 0.3) : paint,
  )
  // Dark wells behind the open arches and a flat underbody.
  for (const z of [-1.4, 1.4]) box(g, well, 0, 0.45, z, 1.62, 0.76, 0.88)
  box(g, well, 0, 0.27, 0, 1.6, 0.1, 4)
  const y = lampHeight(style)
  for (const s of [-1, 1]) {
    box(g, paint, s * 0.99, belt + 0.09, 0.8, 0.2, 0.13, 0.1, 0.03)
    box(g, black, s * 0.9, belt + 0.03, 0.84, 0.12, 0.04, 0.06)
    box(g, black, s * 0.62, y, 2.13, 0.4, 0.13, 0.2, 0.03).rotation.y = s * 0.42
    box(g, plain('#4a0608', 0.12), s * 0.62, tail * 0.84, -2.22, 0.42, 0.13, 0.12, 0.03).rotation.y = -s * 0.24
    for (const z of [0.0, -1.0]) box(g, paint, s * 0.945, belt * 0.86, z, 0.03, 0.03, 0.2, 0.01)
    if (style === 'suv') rod(g, rim, [s * 0.6, roof + 0.02, -1.6], [s * 0.6, roof + 0.02, 0.05], 0.018)
  }
  box(g, black, 0, nose * 0.58, 2.29, 0.86, nose * 0.24, 0.07, 0.02)
  for (let i = -2; i <= 2; i++) box(g, chrome, 0, nose * 0.58 + i * 0.034, 2.33, 0.82, 0.008, 0.012)
  box(g, black, 0, 0.29, 2.27, 1.1, 0.13, 0.08, 0.02)
  box(g, black, 0, 0.36, -2.25, 1.24, 0.16, 0.08, 0.02)
  box(g, plate, 0, 0.42, 2.345, 0.52, 0.11, 0.012)
  box(g, plate, 0, tail * 0.63, -2.315, 0.52, 0.11, 0.012)
  if (taxi) {
    box(g, black, 0, roof + 0.02, -0.3, 0.44, 0.05, 0.16)
    box(g, plain('#d9a02c', 0.4), 0, roof + 0.09, -0.3, 0.5, 0.13, 0.17, 0.03)
  }
}
function wheel(g) {
  const tyre = new T.LatheGeometry(
    [
      [0.235, -0.09],
      [0.3, -0.108],
      [0.35, -0.1],
      [0.364, -0.07],
      [0.366, 0],
      [0.364, 0.07],
      [0.35, 0.1],
      [0.3, 0.108],
      [0.235, 0.09],
    ].map(([x, y]) => new T.Vector2(x, y)),
    30,
  )
  mesh(g, tyre, rubber).rotation.z = Math.PI / 2
  rod(g, black, [-0.07, 0, 0], [0.07, 0, 0], 0.236, 0.236, 24)
  const lip = mesh(g, new T.CylinderGeometry(0.244, 0.244, 0.19, 30, 1, true), rim)
  lip.rotation.z = Math.PI / 2
  for (let i = 0; i < 5; i++) {
    const spoke = box(g, rim, 0, 0, 0, 0.186, 0.045, 0.24)
    const a = (i * Math.PI * 2) / 5
    spoke.position.set(0, -Math.sin(a) * 0.12, Math.cos(a) * 0.12)
    spoke.rotation.x = a
  }
  rod(g, rim, [-0.1, 0, 0], [0.1, 0, 0], 0.055, 0.055, 14)
}
function person(g, v) {
  const hair = plain(['#1a1210', '#2e1d14', '#0f0c0b'][v % 3], 0.6),
    face = plain(skin[v % 4], 0.55)
  const long = [1, 4, 7, 10].includes(v),
    robe = v === 0 || v === 3 || v === 9,
    abaya = v === 7
  const slim = long ? 0.87 : 1
  form(
    g,
    cloth,
    [
      [0.86, 0.155, 0.105, -0.125],
      [0.95, 0.162 * (long ? 1.03 : 1), 0.108, -0.13],
      [1.08, 0.142 * slim, 0.1, -0.1],
      [1.2, 0.158 * slim, 0.115, -0.105],
      [1.32, 0.178 * slim, 0.12, -0.112],
      [1.41, 0.176 * slim, 0.095, -0.1],
      [1.455, 0.12 * slim, 0.07, -0.08],
      [1.475, 0.055, 0.052, -0.062],
    ],
    { n: 14, round: 0.88 },
  )
  if (robe || abaya || long)
    form(
      g,
      cloth,
      [
        [robe || abaya ? 0.07 : 0.5, robe ? 0.205 : abaya ? 0.235 : 0.2, 0.17, -0.18],
        [robe || abaya ? 0.45 : 0.68, 0.185, 0.145, -0.16],
        [0.92, 0.168, 0.115, -0.135],
        [1.06, 0.146 * slim, 0.103, -0.103],
      ],
      { n: 14, shape: (x, y, z, a) => [x * (1 + 0.05 * Math.sin(a * 5) * (1.05 - y)), y, z * (1 + 0.07 * Math.sin(a * 5) * (1.05 - y))] },
    )
  rod(g, face, [0, 1.44, -0.008], [0, 1.56, 0.004], 0.05, 0.047, 10)
  form(
    g,
    face,
    [
      [1.515, 0.018, 0.075, 0.03],
      [1.54, 0.045, 0.092, -0.02],
      [1.58, 0.063, 0.094, -0.062],
      [1.625, 0.071, 0.093, -0.082],
      [1.67, 0.074, 0.092, -0.09],
      [1.715, 0.066, 0.076, -0.082],
      [1.75, 0.035, 0.035, -0.045],
    ],
    { n: 14 },
  )
  ball(g, face, 0, 1.612, 0.099, 0.012, 0.023, 0.014, 6)
  for (const s of [-1, 1]) ball(g, face, s * 0.075, 1.622, -0.002, 0.01, 0.026, 0.017, 6)
  if (v === 0 || v === 9) {
    // Ghutra with its black cord.
    form(
      g,
      plain(v ? '#e9e6de' : '#dedad0', 0.9),
      [
        [1.36, 0.17, -0.02, -0.15],
        [1.5, 0.125, 0.0, -0.13],
        [1.6, 0.095, 0.045, -0.11],
        [1.7, 0.09, 0.098, -0.102],
        [1.76, 0.062, 0.062, -0.075],
        [1.78, 0, -0.005, -0.005],
      ],
      { n: 14 },
    )
    const cord = mesh(g, new T.TorusGeometry(0.089, 0.011, 6, 20), black, 0, 1.727, -0.003)
    cord.rotation.x = Math.PI / 2 - 0.08
  } else if (abaya) {
    form(
      g,
      cloth,
      [
        [1.38, 0.16, 0.1, -0.13],
        [1.48, 0.1, 0.085, -0.1],
        [1.56, 0.082, 0.07, -0.1],
        [1.66, 0.09, 0.075, -0.105],
        [1.74, 0.066, 0.078, -0.085],
        [1.775, 0, -0.005, -0.005],
      ],
      { n: 14 },
    )
  } else {
    form(
      g,
      hair,
      [
        [long ? 1.42 : 1.585, long ? 0.085 : 0.066, -0.045, long ? -0.105 : -0.09],
        [1.6, 0.079, -0.012, -0.1],
        [1.66, 0.082, 0.03, -0.104],
        [1.7, 0.08, 0.094, -0.1],
        [1.745, 0.055, 0.062, -0.074],
        [1.772, 0, -0.004, -0.004],
      ],
      { n: 14 },
    )
  }
  if (v % 4 === 2) box(g, black, 0, 1.2, -0.17, 0.27, 0.4, 0.13, 0.04)
  if (long && !abaya) box(g, shoe, 0.2, 0.92, 0.02, 0.09, 0.2, 0.26, 0.03)
}
export function streetLife(scene, traffic) {
  const batches = []
  const make = (count, fn, options) => {
    const b = batch(scene, count, fn, options)
    batches.push(b)
    return b
  }
  const n = traffic.cars.length,
    m = traffic.walkers.length
  const fleet = {},
    heads = {},
    tails = {}
  for (const style of ['taxi', 'coupe', 'sedan', 'suv']) {
    fleet[style] = make(n, (g) => coach(g, style), { key: 'car' })
    const y = lampHeight(style),
      tail = shapes[style].tail * 0.84
    heads[style] = make(
      n,
      (g) => {
        for (const s of [-1, 1]) box(g, paint, s * 0.63, y + 0.02, 2.2, 0.32, 0.035, 0.08, 0.01).rotation.y = s * 0.42
      },
      { glow: 5 },
    )
    tails[style] = make(
      n,
      (g) => {
        for (const s of [-1, 1]) box(g, paint, s * 0.62, tail, -2.262, 0.36, 0.035, 0.07, 0.01).rotation.y = -s * 0.24
      },
      { glow: 3 },
    )
  }
  const rims = make(n * 4, wheel)
  const people = clothes.map((c, i) => make(m, (g) => person(g, i)))
  const limbs = (list) => (g) => form(g, cloth, list, { n: 9 })
  const sleeves = make(
    m * 2,
    limbs([
      [-0.3, 0.043, 0.046, -0.046],
      [-0.15, 0.052, 0.055, -0.055],
      [-0.03, 0.058, 0.062, -0.062],
      [0.025, 0.04, 0.045, -0.045],
      [0.04, 0, 0, 0],
    ]),
  )
  const arms = make(m * 2, (g) => {
    limbs([
      [-0.25, 0.026, 0.03, -0.024],
      [-0.12, 0.037, 0.04, -0.036],
      [0.01, 0.041, 0.043, -0.041],
    ])(g)
    ball(g, cloth, 0, -0.3, 0.008, 0.024, 0.07, 0.04, 7)
  })
  const thighs = make(
    m * 2,
    limbs([
      [-0.44, 0.058, 0.066, -0.06],
      [-0.25, 0.073, 0.08, -0.078],
      [-0.04, 0.086, 0.092, -0.1],
      [0.05, 0.06, 0.06, -0.07],
    ]),
  )
  const calves = make(m * 2, (g) => {
    limbs([
      [-0.41, 0.049, 0.055, -0.058],
      [-0.2, 0.056, 0.055, -0.07],
      [0.02, 0.058, 0.064, -0.06],
    ])(g)
    form(
      g,
      shoe,
      [
        [-0.46, 0.043, 0.18, -0.07],
        [-0.43, 0.046, 0.178, -0.074],
        [-0.4, 0.042, 0.11, -0.068],
        [-0.375, 0.036, 0.05, -0.055],
      ],
      { n: 10, round: 0.8 },
    )
  })
  const origin = new T.Matrix4(),
    joint = new T.Matrix4(),
    tip = new T.Matrix4(),
    mat = new T.Matrix4(),
    size = new T.Vector3()
  function limb(parent, target, x, y, z, angle) {
    mat.makeRotationX(angle).setPosition(x, y, z)
    return target.multiplyMatrices(parent, mat)
  }
  return (camera, focus, aerial) => {
    for (const b of batches) b.count = 0
    for (const c of traffic.cars) {
      const dist = Math.hypot(c.x - focus.x, c.z - focus.z)
      if (!aerial && dist > 280) continue
      origin.makeRotationY(Math.PI - c.angle).setPosition(c.x, 0, c.z)
      put(fleet[c.style], origin, c.style === 'taxi' ? '#cdbf9c' : lacquer[c.variant])
      put(heads[c.style], origin, '#fff0d4')
      put(tails[c.style], origin, c.braking ? '#ff1c0c' : '#7a0a06')
      if (camera.y < 145 && (aerial || dist < 132))
        for (const x of [-0.896, 0.896])
          for (const z of [-1.4, 1.4]) {
            put(rims, limb(origin, joint, x, 0.365, z, c.m / 0.365))
          }
    }
    if (camera.y < 165)
      for (const w of traffic.walkers) {
        const dist = Math.hypot(w.x - focus.x, w.z - focus.z)
        if (!aerial && dist > 139) continue
        if (!aerial && Math.hypot(camera.x - w.x, camera.z - w.z) < 0.88) continue
        const v = w.variant,
          h = 0.93 + (v % 5) * 0.028,
          cloth = clothes[v],
          pants = ['#1d2026', '#3a3630', '#5a5346'][v % 3]
        const slim = [1, 4, 7, 10].includes(v),
          robe = [0, 3, 7, 9].includes(v),
          covered = robe || v % 4 === 3
        const step = w.speed ? Math.sin(w.phase) : 0
        origin
          .makeRotationY(Math.PI - w.angle)
          .scale(size.set(h, h, h))
          .setPosition(w.x, 0.002 + 0.02 * Math.abs(Math.cos(w.phase)) * (w.speed ? 1 : 0), w.z)
        put(people[v], origin, cloth)
        for (const s of [-1, 1]) {
          const swing = step * s
          put(sleeves, limb(origin, joint, s * (slim ? 0.172 : 0.196), 1.405, 0, -swing * 0.4), cloth)
          put(arms, limb(joint, tip, 0, -0.29, 0, -0.22), covered ? cloth : skin[v % 4])
          put(thighs, limb(origin, joint, s * 0.082, 0.885, 0, swing * (robe ? 0.26 : 0.44)), robe ? cloth : pants)
          const flex = w.speed ? Math.max(0, Math.cos(w.phase) * s) * 0.58 : 0
          put(calves, limb(joint, tip, 0, -0.42, 0, flex), robe ? cloth : pants)
        }
      }
    for (const b of batches) {
      b.visible = !!b.count
      b.instanceMatrix.needsUpdate = true
      if (b.instanceColor) b.instanceColor.needsUpdate = true
    }
  }
}

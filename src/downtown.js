import * as T from 'three'
import { box, rod, group, mesh } from './models.js'
import { random, distance } from './math.js'
import { looks } from './render/facade.js'
import { detailMap } from './render/surfaces.js'
import { shared, sunColor } from './render/light.js'
import { sunDirection } from './render/atmosphere.js'
import { waterLevel } from './render/ground.js'
import { skyView, point } from './layout.js'

const ivory = 'limestone',
  copper = 'bronze',
  glass = 'glass',
  stone = 'sandstone',
  light = 'strip',
  pool = 'pool',
  jade = 'hedge'

// Rounded curtain walls and projecting balcony slabs.
function oval(g, color, y, h, w, d, x = 0, z = 0) {
  const o = rod(g, color, [x, y, z], [x, y + h, z], 1, 1, 56)
  o.scale.set(w / 2, 1, d / 2)
  return o
}
function address(g, { w, d, h }) {
  box(g, stone, 0, 2.4, 0, w, 4.8, d)
  for (let y = 1; y <= 5; y += 1.25) {
    box(g, glass, 0, y, 0, w + 0.12, 0.83, d + 0.12)
    box(g, light, 0, y + 0.46, 0, w + 0.25, 0.1, d + 0.25)
  }
  oval(g, ivory, 5.5, 0.4, w * 0.97, d * 0.89)
  oval(g, glass, 5.9, h - 6, w * 0.55, d * 0.47)
  for (let i = 0; i < 38; i++) {
    const a = (i / 38) * Math.PI * 2
    const x = Math.sin(a) * w * 0.278,
      z = Math.cos(a) * d * 0.238
    box(g, i % 4 === 0 ? light : ivory, x, h / 2 + 3, z, 0.32, h - 6, 0.33)
  }
  for (let i = 0; i < 36; i++) {
    const f = i < 4 ? 1 + (4 - i) * 0.085 : i > 28 ? 1 - (i - 28) * 0.028 : 1
    const y = 6 + (i * (h - 6)) / 36
    oval(g, i % 7 === 0 ? light : ivory, y, 0.22, w * 0.59 * f, d * 0.51 * f)
    if (i % 7 === 0) oval(g, glass, y + 0.23, 0.62, w * 0.59 * f, d * 0.51 * f)
  }
  // The crown steps back asymmetrically into the curved sail and twin masts.
  for (let i = 0; i < 7; i++) {
    const f = 1 - i * 0.058
    oval(g, glass, h + i * 1.17, 1.18, w * 0.56 * f, d * 0.47 * f, i * 0.42)
    oval(g, light, h + i * 1.17, 0.15, w * 0.57 * f, d * 0.48 * f, i * 0.42)
  }
  const sail = new T.Shape()
  sail.moveTo(-7, 0)
  sail.quadraticCurveTo(-3, 6, 9, 7)
  sail.lineTo(9, 0)
  sail.closePath()
  mesh(g, new T.ExtrudeGeometry(sail, { depth: 3.5, bevelEnabled: false }), glass, 0, h + 8, -1.75)
  for (const x of [6.8, 8.4]) rod(g, ivory, [x, h + 7, 0], [x, h + 23, 0], 0.25, 0.12)
}
function skyBridge(root) {
  const { a, b, angle } = skyView
  const g = group(root, (a.x + b.x) / 2, 0, (a.z + b.z) / 2)
  g.rotation.y = angle
  const len = distance(a, b) + 22
  box(g, glass, 0, 52.7, 0, len, 3.8, 13)
  for (const y of [50.8, 51.25, 54.66]) box(g, y === 51.25 ? light : ivory, 0, y, 0, len + 0.2, 0.27, 13.3)
  box(g, pool, 0, 54.82, 0, len * 0.76, 0.12, 7.5)
  for (let i = -16; i <= 16; i++)
    for (const s of [-1, 1])
      box(g, ivory, i * 1.76, 53, s * 6.53, 0.1, 3.1, 0.13).rotation.z = i % 2 ? 0.48 : -0.48
}
function podium(g, { w, d, h, type }) {
  const opera = type === 'opera'
  oval(g, glass, 0, h, w, d)
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2
    const x = w * 0.5 * Math.sin(a),
      z = d * 0.5 * Math.cos(a)
    rod(g, i % 6 === 0 ? light : stone, [x, 0, z], [x, h, z], 0.086)
  }
  for (let i = 0; i < 5; i++) {
    const y = (h * (i + 1)) / 5,
      shift = opera ? 0 : Math.sin(i * 1.25) * 1.45
    oval(g, i === 4 ? ivory : stone, y, 0.36, w + 1.6, d + 1.6, shift)
    oval(g, light, y - 0.1, 0.1, w + 1.6, d + 1.6, shift)
  }
  if (opera) {
    const roof = group(g, 0, h + 0.5, 0)
    roof.rotation.z = 0.12
    oval(roof, glass, -1, 2.4, w + 2, d + 1)
    oval(roof, ivory, 1.4, 0.28, w + 2.2, d + 1.25)
    oval(roof, 'roofing', 1.68, 0.22, w * 0.91, d * 0.87)
    for (let i = -9; i <= 9; i++) {
      const x = w * 0.044 * i
      box(roof, ivory, x, 1.92, 0, 0.15, 0.13, d * 0.84 * Math.sqrt(1 - (i / 10) ** 2))
    }
  } else {
    oval(g, 'hedge', h + 0.36, 0.18, w * 0.76, d * 0.73)
    oval(g, pool, h + 0.55, 0.1, w * 0.5, d * 0.39)
  }
}
export function downtown(scene, root) {
  const rnd = random(63)
  skyBridge(root)
  function build(g, b, walls) {
    const { x: bx, z: bz, angle, w, d, h, type } = b
    const wall = (w, d, h, y, storey, look) => walls.add(bx, y + h / 2, bz, w, h, d, angle, storey, look)
    if (type === 'terrace' || type === 'opera') podium(g, b)
    else if (type === 'address') address(g, b)
    else if (type === 'skyview') {
      wall(w, d, h, 0, 3.8, looks.curtain)
      for (const s of [-1, 1])
        for (const t of [-1, 1]) box(g, ivory, s * (w / 2 - 0.38), h / 2, (t * d) / 2, 0.84, h, 0.66)
      for (let i = 1; i < 14; i++) box(g, 'steel', 0, 3.8 * i, 0, w + 0.41, 0.12, d + 0.41)
      box(g, glass, 0, 55.7, 0, w * 0.71, 2, d * 0.58)
      box(g, light, 0, 56.72, 0, w * 0.74, 0.17, d * 0.59)
    } else if (type === 'residence') {
      const f = rnd(),
        rw = w * 0.84,
        rd = d * 0.81,
        storey = 3.2,
        look = f < 0.3 ? looks.grid : f < 0.62 ? looks.curtain : looks.punched
      const floors = Math.max(2, Math.round((h - 3.8) / storey)),
        top = 3.8 + floors * storey
      wall(rw, rd, floors * storey, 3.8, storey, look)
      box(g, ivory, 0, 3.62, 0, w + 0.18, 0.36, d + 0.18)
      box(g, glass, 0, 1.7, 0, w - 0.8, 3.4, d - 0.8)
      const bays = Math.max(2, Math.round(w / 3.4))
      for (const s of [-1, 1])
        for (let i = 0; i <= bays; i++) box(g, stone, (i / bays - 0.5) * (w - 0.4), 1.72, s * (d / 2 - 0.2), 0.42, 3.44, 0.42)
      for (let i = 1; i < floors; i++) {
        const y = 3.8 + i * storey
        if (look === looks.curtain) box(g, 'steel', 0, y, 0, rw + 0.24, 0.1, rd + 0.24)
        else
          for (const s of [-1, 1]) {
            box(g, 'concrete', 0, y, s * (rd / 2 + 0.5), rw * 0.62, 0.18, 1.05)
            box(g, 'railing', 0, y + 0.56, s * (rd / 2 + 1), rw * 0.61, 0.9, 0.03)
            box(g, 'steel', 0, y + 1.03, s * (rd / 2 + 1), rw * 0.62, 0.05, 0.06)
          }
      }
      box(g, ivory, 0, top + 0.3, 0, rw + 0.3, 0.7, rd + 0.3)
      box(g, 'roofing', 0, top + 0.66, 0, rw - 0.3, 0.04, rd - 0.3)
      for (let i = 0; i < (f > 0.67 ? 3 : 1); i++) {
        const a = 0.6 - i * 0.14
        box(g, i % 2 ? glass : 'concrete', 0, top + 1.6 + i * 1.9, 0, w * a, 1.99, d * a)
        box(g, ivory, 0, top + 2.6 + i * 1.9, 0, w * a + 0.16, 0.14, d * a + 0.16)
      }
      if (f > 0.8) rod(g, 'steel', [0, top + 6, 0], [0, top + 15, 0], 0.14, 0.03)
    } else if (type === 'quarter') {
      wall(w, d, h, 0, h / Math.max(2, Math.round(h / 3)), looks.oldTown)
      box(g, ivory, 0, h, 0, w + 0.3, 0.31, d + 0.3)
      box(g, 'roofing', 0, h + 0.17, 0, w - 0.88, 0.07, d - 0.88)
      box(g, 'plaster', -w * 0.22, h + 0.86, 0, w * 0.43, 1.7, d * 0.64)
      box(g, ivory, -w * 0.22, h + 1.74, 0, w * 0.45, 0.21, d * 0.66)
      // Barjeel wind towers and recessed roof terraces.
      const x = w * 0.29,
        z = d * 0.28
      box(g, 'plaster', x, h + 1.22, z, 2.19, 2.6, 2.19)
      box(g, 'timber', x, h + 2, z, 2.22, 1.21, 2.22)
      for (const a of [-1, 1])
        for (const b of [-1, 1]) box(g, ivory, x + a, h + 1.95, z + b, 0.28, 1.36, 0.28)
      box(g, ivory, x, h + 2.7, z, 2.5, 0.21, 2.5)
    } else return false
    return true
  }
  return { build }
}

export function mallRoof(g, { w, d, h }) {
  const y = h + 0.36
  for (const s of [-1, 1]) {
    box(g, jade, s * w * 0.454, y, 0, 0.58, 0.14, d * 0.91)
    box(g, jade, 0, y, s * d * 0.453, w * 0.91, 0.14, 0.56)
    const gallery = group(g, s * w * 0.33, y, 0)
    mesh(
      gallery,
      new T.CylinderGeometry(6.6, 6.6, d * 0.75, 16, 1, true, Math.PI / 2, Math.PI),
      'glass',
    ).rotation.x = Math.PI / 2
    for (let j = -5; j <= 5; j++) {
      const frame = mesh(gallery, new T.TorusGeometry(6.62, 0.16, 4, 20, Math.PI), ivory, 0, 0, j * d * 0.072)
      frame.scale.y = 1.01
    }
    for (const t of [-1, 1]) {
      const x = s * w * 0.42,
        z = t * d * 0.4
      oval(g, ivory, y, 1.26, 20, 19, x, z)
      oval(g, glass, y + 1.26, 0.49, 17, 16, x, z)
      oval(g, ivory, y + 1.75, 0.13, 14, 13, x, z)
    }
  }
  for (let i = -3; i <= 3; i++)
    for (let j = -2; j <= 2; j++) {
      const x = i * w * 0.062,
        z = j * d * 0.14
      oval(g, copper, y, 0.33, 5.6, 5.6, x, z)
      oval(g, glass, y + 0.33, 0.14, 4.5, 4.5, x, z)
    }
  if (d > 100) {
    oval(g, ivory, y, 0.72, 66, 54)
    oval(g, glass, y + 0.72, 0.42, 58, 47)
    for (let j = 0; j < 20; j++) {
      const a = (j * Math.PI) / 10
      rod(g, stone, [0, y + 3.9, 0], [29 * Math.cos(a), y + 1.18, 23.5 * Math.sin(a)], 0.165)
    }
    oval(g, 'steel', y + 3.75, 0.21, 9, 9)
  }
}

// A travelling pulse along the spine sets off successive circles of jets.
export function fountains(scene) {
  const jets = []
  const spine = (u) => point(438 + u * 194, 376 + Math.sin(u * 6.28 - 0.53) * 23 + u * 18)
  for (let i = 0; i < 142; i++) jets.push({ ...spine(i / 141), phase: i * 0.066, ring: false })
  for (let i = 0; i < 5; i++) {
    const p = spine(0.083 + i * 0.21),
      r = [8, 13, 16, 12, 8][i]
    for (let j = 0; j < 52; j++) {
      const a = (j * Math.PI) / 26
      jets.push({ x: p.x + r * Math.sin(a), z: p.z + r * Math.cos(a), phase: i * 1.72 + a * 2, ring: true })
    }
  }
  // Every jet is an upright sheet turned to the camera. Falling noise tears it
  // into drops, and the low sun shines through the spray.
  const sheet = new T.PlaneGeometry(1, 1, 1, 8).translate(0, 0.5, 0)
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = sheet.index
  geometry.attributes = { ...sheet.attributes }
  geometry.instanceCount = jets.length
  geometry.setAttribute(
    'jet',
    new T.InstancedBufferAttribute(new Float32Array(jets.flatMap((j) => [j.x, j.z, j.phase, j.ring ? 1 : 0])), 4),
  )
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    uniforms: { clock: shared.clock, detailMap: { value: detailMap }, sun: { value: sunDirection }, sunColor: { value: sunColor } },
    vertexShader: `attribute vec4 jet; uniform float clock; varying vec2 vUv; varying vec3 wPos; varying vec2 vJet;
      void main(){
        float t=clock, pulse=.5+.5*sin(jet.z-t*2.15), rise=.5+.5*cos(t*1.2-jet.z*.26);
        float h=.9+mix(3.6,1.7,jet.w)+pulse*pulse*mix(15.,7.,jet.w)*(.21+.79*rise);
        vec3 base=vec3(jet.x,${waterLevel.toFixed(2)},jet.y), side=normalize(vec3(cameraPosition.z-base.z,0.,base.x-cameraPosition.x));
        float wide=.16+.085*h*pow(uv.y,1.4)+.35*exp(-uv.y*16.);
        vec3 p=base+side*(uv.x-.5)*2.*wide; p.y+=uv.y*h; p.x+=sin(jet.z-t)*.18*h*uv.y*uv.y;
        vUv=uv; wPos=p; vJet=vec2(h,fract(jet.z*3.7)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `uniform sampler2D detailMap; uniform vec3 sun, sunColor; uniform float clock; varying vec2 vUv, vJet; varying vec3 wPos;
      void main(){
        float x=abs(vUv.x-.5)*2., y=vUv.y;
        float a=texture2D(detailMap,vec2(vUv.x*.16+vJet.y,y*vJet.x*.06-clock*.55)).g, b=texture2D(detailMap,vec2(vUv.x*.5+vJet.y,y*vJet.x*.16+clock*.4)).g;
        float body=exp(-x*x*mix(9.,3.,y))*(1.-smoothstep(.72,1.,y+.25*(b-.5)));
        float k=body*mix(1.,smoothstep(.34,.72,a*.6+b*.4),.35+.6*y)*mix(.95,.42,y);
        vec3 ray=normalize(wPos-cameraPosition); float c=max(dot(ray,sun),0.);
        vec3 light=sunColor*(.05+.5*pow(c,10.)+.09*pow(c,3.))+vec3(.62,.72,.86)*.75;
        gl_FragColor=vec4(light*k,k*.85);
      }`,
  })
  const spray = new T.Mesh(geometry, material)
  spray.frustumCulled = false
  spray.userData.noSkyShade = true
  scene.add(spray)
}

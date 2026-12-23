import * as T from 'three'
import {
  scale,
  point,
  roads,
  paths,
  lake,
  park,
  souk,
  buildings,
  burj,
  forecourt,
  forecourtRadius,
  water,
} from '../layout.js'
import { line, dot } from '../map.js'
import { dress, surface } from './surfaces.js'
import { mesh } from '../models.js'

export const bounds = { x: -120, z: -120, w: 1000, d: 820 }
const lawns = [
  [576, 315, 88, 22, 0.24],
  [687, 322, 35, 19, -0.7],
  [715, 446, 12, 74, 0.1],
  [226, 333, 35, 15, 0.24],
  [203, 572, 58, 14, 0.2],
  [164, 292, 40, 16, 0.21],
  [237, 479, 27, 15, 0.3],
  [149, 383, 44, 12, 0.3],
  [843, 668, 52, 10, 0],
  [591, 140, 41, 11, -0.5],
  [241, 92, 50, 12, 0.22],
  [311, 159, 70, 21, -0.13],
  [517, 695, 20, 34, 0.4],
  [233, 628, 44, 17, 0.6],
  [386, 380, 14, 30, 0.1],
  [96, 455, 20, 64, -0.33],
]
function canvas(size, draw) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const p = c.getContext('2d', { willReadFrequently: false })
  p.scale(size / bounds.w, size / bounds.d)
  p.translate(-bounds.x, -bounds.z)
  p.lineCap = p.lineJoin = 'round'
  draw(p)
  const t = new T.CanvasTexture(c)
  t.flipY = false
  t.anisotropy = 8
  t.colorSpace = T.NoColorSpace
  return t
}
function plot(c, b, extra) {
  c.save()
  c.translate(b.x, b.z)
  c.rotate(-b.angle)
  c.fillRect(-b.w / 2 - extra, -b.d / 2 - extra, b.w + extra * 2, b.d + extra * 2)
  c.restore()
}
// red asphalt, green lawn, blue pale stone, black interlocking pavers
const asphalt = '#f00',
  lawn = '#0f0',
  stone = '#00f',
  pavers = '#000'
function cover(c) {
  c.fillStyle = pavers
  c.fillRect(bounds.x, bounds.z, bounds.w, bounds.d)
  c.fillStyle = lawn
  for (const b of buildings) plot(c, b, 6)
  c.fillStyle = stone
  for (const b of buildings) plot(c, b, 3)
  for (const [x, z, a, b, rotation] of lawns) {
    c.save()
    c.translate(x * scale, z * scale)
    c.rotate(rotation)
    for (const [extra, color] of [
      [0, stone],
      [-0.6, lawn],
    ]) {
      c.fillStyle = color
      c.beginPath()
      c.ellipse(0, 0, a * scale + extra, b * scale + extra, 0, 0, Math.PI * 2)
      c.fill()
    }
    c.restore()
  }
  dot(c, burj.x, burj.z, 55, lawn)
  for (const [r, color] of [
    [45, stone],
    [37, lawn],
    [29, stone],
  ])
    dot(c, burj.x, burj.z, r, color)
  line(c, lake, stone, 12.5)
  for (const island of [park, souk]) line(c, island, island === park ? lawn : stone, 0, true)
  line(c, park, stone, 5)
  for (const p of [point(236, 488), point(504, 300), point(684, 374), point(605, 626), point(386, 273)]) {
    dot(c, p.x, p.z, 6.3, stone)
    dot(c, p.x, p.z, 4.2, lawn)
  }
  for (const p of paths) line(c, p, stone, 3)
  for (const [extra, color] of [
    [3, pavers],
    [0, asphalt],
  ]) {
    dot(c, forecourt.x, forecourt.z, forecourtRadius + extra, color)
    for (const { line: p, width } of roads) line(c, p, color, 2 * (width + extra))
  }
}
// red water, green tyre tracks
function extra(c) {
  c.fillStyle = '#000'
  c.fillRect(bounds.x, bounds.z, bounds.w, bounds.d)
  line(c, lake, '#f00', 0, true)
  for (const island of [park, souk]) line(c, island, '#000', 0, true)
  for (const { line: p, width } of roads) line(c, p, '#000', 2 * (width + 2.6))
  dot(c, forecourt.x, forecourt.z, forecourtRadius + 3, '#000')
  c.globalCompositeOperation = 'lighter'
  for (const { line: p, width } of roads)
      for (const side of [-1, 1])
        for (const tyre of [-0.8, 0.8]) {
          const shift = (side * width) / 2 + tyre
          const track = p.map((a, i) => {
            const b = p[Math.min(i + 1, p.length - 1)],
              o = p[Math.max(i - 1, 0)],
              l = Math.hypot(b.x - o.x, b.z - o.z) || 1
            return { x: a.x - ((b.z - o.z) / l) * shift, z: a.z + ((b.x - o.x) / l) * shift }
          })
          for (const w of [1, 0.55]) line(c, track, '#004800', w)
        }
}

const code = `
  vec2 g=(wPos.xz-vec2(${bounds.x.toFixed(1)},${bounds.z.toFixed(1)}))/vec2(${bounds.w.toFixed(1)},${bounds.d.toFixed(1)});
  vec4 k=texture2D(cover,g), e=texture2D(extra,g);
  if(e.r>.5) discard;
  vec2 p=wPos.xz;
  vec4 a=texture2D(detailMap,p*.9), b=texture2D(detailMap,p*.083), c=texture2D(detailMap,p*.013+.4);
  float ragged=(a.r-.5)*.3;
  float road=smoothstep(.42,.58,k.r), green=smoothstep(.36,.64,k.g+ragged), pale=smoothstep(.45,.55,k.b);
  float near=1.-smoothstep(18.,70.,far);

  // Asphalt from a photo, laid twice at different angles so no pattern repeats.
  // On top: polished tracks, patches and sealed cracks.
  vec2 t0=p/2.08, t1=mat2(.602,.799,-.799,.602)*p/2.9+.37; float swap=smoothstep(.4,.6,b.r);
  vec3 photo=mix(scan(t0,0),scan(t1,0),swap); vec2 tarSlope=mix(scanSlope(t0,0),mat2(.602,-.799,.799,.602)*scanSlope(t1,0),swap);
  float stoneBit=smoothstep(1.1,1.9,photo.g)*near;
  vec3 tar=vec3(.062,.060,.058)*mix(vec3(dot(photo,vec3(.33))),photo,.35)*(.78+.44*b.r)*(.86+.28*c.r);
  tar=mix(tar,tar*1.28+.004,e.g*.55);
  float crack=abs(b.r-.5+.1*(a.r-.5)); crack=(1.-smoothstep(.0,.007+far*.0002,crack))*smoothstep(.56,.7,c.r);
  tar*=1.-.55*crack;
  float oil=smoothstep(.71,.86,texture2D(detailMap,p*.21+.7).r); tar*=1.-.3*oil;
  // Fine sand gathers where no tyres pass.
  float sand=smoothstep(.45,.75,b.r)*(1.-e.g)*.05; tar=mix(tar,vec3(.36,.28,.19),sand);
  float tarRough=.83-.17*e.g-.03*oil+.12*sand-.08*stoneBit;

  // Concrete pavers from a photo, with larger stains across them.
  vec2 pq=p/2.; vec3 pave=vec3(.42,.325,.245)*scan(pq,1); vec2 paveSlope=scanSlope(pq,1);
  pave=mix(pave,pave*vec3(.74,.76,.8),.6*step(.86,hash1(floor(p/3.)))); pave*=(.78+.42*b.r)*(1.+.16*(a.g-.5));

  // Honed limestone slabs of 60 by 60 cm.
  vec2 sq=p/.6, sw=fwidth(sq); float slabs=1.-smoothstep(.3,1.,max(sw.x,sw.y)); vec2 sid=floor(sq);
  float seam=max(stripe(sq.x,0.,.013,sw.x),stripe(sq.y,0.,.013,sw.y));
  vec3 slab=vec3(.55,.485,.395)*(1.+.16*slabs*(hash1(sid)-.5))*(.84+.32*b.r)*(1.+.1*(a.g-.5))*mix(vec3(1.),scan(p/1.7,3),.9);
  float inlay=stripe(p.x/7.2,0.,.0833,sw.x/12.)+stripe(p.y/7.2,0.,.0833,sw.y/12.);
  slab=mix(slab,vec3(.31,.27,.23),.5*min(inlay,1.)); slab*=1.-.5*seam;

  vec3 turf=mix(vec3(.052,.083,.018),vec3(.125,.135,.038),.65*b.r+.35*a.r)*(.7+.6*a.g)*mix(vec3(1.),vec3(dot(scan(p/2.5,2),vec3(.33))),.85);
  turf=mix(turf,vec3(.22,.17,.095),smoothstep(.62,.85,c.r*.5+b.r*.5)*.6);

  vec3 grime=vec3(.92,.88,.82);
  albedo=mix(mix(pave,slab,pale),turf,green); albedo=mix(albedo,tar,road);
  rough=mix(mix(.86,.56+.2*b.r,pale),.97,green); rough=mix(rough,tarRough,road);
  // Dirt along the edges of every surface.
  float edge=max(4.*k.r*(1.-k.r),4.*k.g*(1.-k.g)); albedo*=mix(vec3(1.),grime*.8,edge*.6);
  vec2 slope=mix(mix(-paveSlope*1.1,-scanSlope(p/1.7,3)*.5+(a.ba-.5)*.1,pale),-scanSlope(p/2.5,2)*1.3+(a.ba-.5),green);
  slope=mix(slope,-tarSlope*mix(.9,.6,e.g),road);
  wN=relief(wN,slope,1.-smoothstep(14.,60.,far));
  wN=normalize(wN+vec3(hash1(sid)-.5,0.,hash1(sid+9.)-.5)*.02*pale*slabs*(1.-road)*(1.-green));`

export const waterLevel = -0.62
export function makeGround(scene) {
  const maps = { cover: { value: canvas(4096, cover) }, extra: { value: canvas(2048, extra) } }
  const material = dress(new T.MeshStandardMaterial({ color: '#ffffff' }), 'ground', code, {
    declare: 'uniform sampler2D cover, extra;\n',
    uniforms: maps,
  })
  const land = mesh(scene, new T.PlaneGeometry(bounds.w, bounds.d), material, 380, -0.015, 290)
  land.rotation.x = -Math.PI / 2
  land.castShadow = false
  const plain = dress(
    new T.MeshStandardMaterial({ color: '#b39a78', roughness: 0.95 }),
    'plain-land',
    `{ vec4 a=texture2D(detailMap,wPos.xz*.004), b=texture2D(detailMap,wPos.xz*.05); albedo*=.62+.5*a.r+.24*b.r; }`,
  )
  const skirt = mesh(scene, new T.PlaneGeometry(5200, 5200), plain, 380, -0.9, 290)
  skirt.rotation.x = -Math.PI / 2
  skirt.castShadow = false
  quay(scene)
  return maps
}

// Stone wall from the promenade down into the water.
function quay(scene) {
  const verts = []
  const wall = (p, q) => {
    const top = 0.02,
      low = waterLevel - 0.7
    verts.push(p.x, top, p.z, q.x, low, q.z, p.x, low, p.z, p.x, top, p.z, q.x, top, q.z, q.x, low, q.z)
  }
  for (const l of [lake, [...park], [...souk, souk[0]]])
    for (let i = 1; i < l.length; i++) wall(l[i - 1], l[i])
  // Bridge decks and the edges of roads that border the lake.
  for (const { line: l, width } of roads)
    for (const s of [-1, 1]) {
      const side = l.map((a, i) => {
        const b = l[Math.min(i + 1, l.length - 1)],
          o = l[Math.max(i - 1, 0)],
          n = Math.hypot(b.x - o.x, b.z - o.z) || 1,
          w = s * (width + 2.6)
        return { x: a.x + ((b.z - o.z) / n) * w, z: a.z - ((b.x - o.x) / n) * w }
      })
      for (let i = 1; i < side.length; i++) {
        const p = side[i - 1],
          q = side[i]
        if (water(p.x, p.z) || water(q.x, q.z)) wall(p, q)
      }
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  g.computeVertexNormals()
  mesh(scene, g, surface('limestone')).castShadow = false
}

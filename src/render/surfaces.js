import * as T from 'three'
import { shared } from './light.js'
import { scans, scanCode } from './scans.js'

// Tileable detail: r broad stains, g fine grain, ba slope of the fine relief.
function detail(size = 512) {
  let seed = 91
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const layer = (cells) => {
    const g = Float32Array.from({ length: cells * cells }, rand),
      out = new Float32Array(size * size)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = (x / size) * cells,
          v = (y / size) * cells,
          i = Math.floor(u),
          j = Math.floor(v)
        let a = u - i,
          b = v - j
        a = a * a * (3 - 2 * a)
        b = b * b * (3 - 2 * b)
        const at = (p, q) => g[(p % cells) + (q % cells) * cells]
        out[x + y * size] =
          (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
      }
    return out
  }
  const mixLayers = (list) => {
    const out = new Float32Array(size * size)
    for (const [cells, w] of list) layer(cells).forEach((v, i) => (out[i] += v * w))
    return out
  }
  const broad = mixLayers([
    [4, 0.36],
    [9, 0.28],
    [21, 0.2],
    [53, 0.16],
  ])
  const fine = mixLayers([
    [37, 0.22],
    [83, 0.26],
    [171, 0.3],
    [256, 0.22],
  ])
  const data = new Uint8Array(size * size * 4),
    byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)))
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = x + y * size,
        at = (a, b) => fine[((x + a + size) % size) + ((y + b + size) % size) * size]
      data[i * 4] = byte((broad[i] - 0.5) * 1.9 + 0.5)
      data[i * 4 + 1] = byte((fine[i] - 0.5) * 1.7 + 0.5)
      data[i * 4 + 2] = byte((at(1, 0) - at(-1, 0)) * 1.4 + 0.5)
      data[i * 4 + 3] = byte((at(0, 1) - at(0, -1)) * 1.4 + 0.5)
    }
  const t = new T.DataTexture(data, size, size)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}
export const detailMap = detail()

const common = `
  uniform sampler2D detailMap, skyVisible; uniform vec4 skyBounds; uniform float clock;
  varying vec3 wPos; varying vec3 oPos;
  float hash1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  // Share of a pixel covered by the stripe a..b of a repeating pattern.
  float stripe(float x,float a,float b,float w){
    w=max(w,1e-4); float p=x-.5*w, q=x+.5*w;
    return clamp((floor(q)*(b-a)+clamp(fract(q)-a,0.,b-a)-floor(p)*(b-a)-clamp(fract(p)-a,0.,b-a))/w,0.,1.);
  }
  // Projection along the dominant axis, enough for walls, roofs and floors.
  vec2 planar(vec3 p,vec3 n){ vec3 a=abs(n); return a.y>max(a.x,a.z)?p.xz:a.x>a.z?p.zy:p.xy; }
  vec3 relief(vec3 n,vec2 slope,float k){
    vec3 a=abs(n);
    vec3 s=a.y>max(a.x,a.z)?vec3(slope.x,0.,slope.y):a.x>a.z?vec3(0.,slope.y,slope.x):vec3(slope,0.);
    return normalize(n-k*(s-n*dot(s,n)));
  }
  float openSky(vec3 p,vec3 n){
    vec3 q=p+n*1.6;
    vec2 uv=(q.xz-skyBounds.xy)/skyBounds.zw;
    if(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1)))) return 1.;
    vec4 v=texture2D(skyVisible,uv);
    float y=q.y;
    float s=y<7.?mix(v.x,v.y,clamp((y-1.2)/5.8,0.,1.)):y<20.?mix(v.y,v.z,(y-7.)/13.):mix(v.z,v.w,clamp((y-20.)/30.,0.,1.));
    return mix(s,1.,smoothstep(50.,90.,y));
  }`

// Gives a standard material access to world space, sky visibility and an
// optional piece of surface code. That code may change albedo, rough, metal,
// glow and wN (the world normal).
export function dress(m, key, surface = '', { vertex = '', declare = '', uniforms = {} } = {}) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, scans, { detailMap: { value: detailMap } }, uniforms)
    s.vertexShader =
      'varying vec3 wPos; varying vec3 oPos;\n' +
      (vertex.declare ?? '') +
      s.vertexShader
        .replace('#include <color_vertex>', '#include <color_vertex>\n' + (vertex.color ?? ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (vertex.move ?? ''))
        .replace(
          '#include <fog_vertex>',
          `vec4 wide=vec4(transformed,1.);
          #ifdef USE_INSTANCING
          wide=instanceMatrix*wide;
          #endif
          wPos=(modelMatrix*wide).xyz; oPos=position;
          ${vertex.end ?? ''}`,
        )
    s.fragmentShader = s.fragmentShader
      .replace('#include <packing>', '#include <packing>\n' + common + scanCode + declare)
      .replace(
        '#include <lights_physical_fragment>',
        `float material_coat=1.;
        {
          vec3 albedo=diffuseColor.rgb, glow=totalEmissiveRadiance, wN=inverseTransformDirection(normal,viewMatrix);
          float rough=roughnessFactor, metal=metalnessFactor;
          vec3 ray=normalize(wPos-cameraPosition); float far=distance(wPos,cameraPosition);
          ${surface}
          diffuseColor.rgb=albedo; totalEmissiveRadiance=glow; roughnessFactor=clamp(rough,.03,1.); metalnessFactor=metal;
          normal=normalize((viewMatrix*vec4(wN,0.)).xyz);
        }
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat*=material_coat;
        #endif`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        {
          float open=openSky(wPos,inverseTransformDirection(geometryNormal,viewMatrix));
          // Walls that block the sky send back a little warm light.
          iblIrradiance*=mix(vec3(.30,.245,.20),vec3(1.),open);
          float gloss=mix(.42,1.,smoothstep(0.,.75,open));
          radiance*=gloss;
          #ifdef USE_CLEARCOAT
          clearcoatRadiance*=gloss;
          #endif
        }`,
      )
      // Limit the peaks so that multisampling can still smooth bright edges.
      .replace('#include <opaque_fragment>', 'outgoingLight=min(outgoingLight,vec3(60.));\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => 'dress-' + key
  return m
}

const grain = (scale, tint, bump, wear = 0.12) => `
  { vec2 q=planar(wPos,wN)*${scale.toFixed(3)};
    vec4 a=texture2D(detailMap,q), b=texture2D(detailMap,q*.137+.31);
    albedo*=1.+${tint.toFixed(3)}*(a.g-.5)+${(tint * 1.3).toFixed(3)}*(b.r-.5);
    rough+=${wear.toFixed(3)}*(b.r-.5)+.08*(a.g-.5);
    wN=relief(wN,(a.ba-.5)*2.,${bump.toFixed(3)}*(1.-smoothstep(12.,60.,far)));
  }`
// Dust runs down from ledges, and splashes stain the first half metre.
const weather = `
  { float wall=1.-smoothstep(.3,.7,abs(wN.y));
    vec2 q=planar(wPos,wN);
    float run=texture2D(detailMap,vec2(q.x*.21,q.y*.012)).r;
    albedo*=1.-wall*.2*smoothstep(.5,.85,run);
    albedo*=mix(vec3(1.),vec3(.8,.76,.7),wall*(1.-smoothstep(.05,.7,wPos.y))*.7);
  }`
const panels = (w, h, depth = 0.5) => `
  { float wall=1.-smoothstep(.3,.7,abs(wN.y));
    vec2 q=planar(wPos,wN)/vec2(${w.toFixed(2)},${h.toFixed(2)}); vec2 fw=fwidth(q);
    float shift=floor(q.y)*.5; vec2 id=vec2(floor(q.x+shift),floor(q.y));
    float near=1.-smoothstep(.25,.9,max(fw.x,fw.y));
    float joint=max(stripe(q.x+shift,0.,${(0.012 / w).toFixed(4)},fw.x),stripe(q.y,0.,${(0.012 / h).toFixed(4)},fw.y));
    albedo*=1.+wall*near*.13*(hash1(id)-.5);
    albedo*=1.-wall*joint*${depth.toFixed(2)};
  }`

const stoneCode =
  panels(1.2, 0.6) +
  '{ vec2 q=planar(wPos,wN)/1.4; albedo*=mix(vec3(1.),scan(q,3),.9); wN=relief(wN,-scanSlope(q,3),.6*(1.-smoothstep(14.,60.,far))); }' +
  grain(0.9, 0.18, 0.08) +
  weather
const plasterCode =
  `{ vec2 q=planar(wPos,wN)/2.2; float near=1.-smoothstep(14.,60.,far);
     albedo*=mix(vec3(1.),scan(q,3),.8); wN=relief(wN,-scanSlope(q,3),.9*near); }` +
  grain(1.3, 0.14, 0.1) +
  weather
const glassCode = `
  { // Every pane sits at a slightly different angle.
    vec2 q=planar(wPos,wN);
    vec2 id=floor(q/vec2(1.5,3.1));
    vec2 tilt=vec2(hash1(id),hash1(id+7.))-.5;
    wN=relief(wN,tilt*step(abs(wN.y),.5)+(textureLod(detailMap,q*.03,5.).ba-.5)*9.,.012);
  }`
const glowCode = (k) => `glow+=albedo*${k.toFixed(2)}; albedo*=.5;`

// name: [colour, roughness, metalness, surface code]
const library = {
  limestone: ['#cdbda2', 0.78, 0, stoneCode],
  sandstone: ['#b9a07c', 0.86, 0, stoneCode],
  plaster: ['#cbb08a', 0.93, 0, plasterCode],
  plasterPale: ['#d8c6a6', 0.92, 0, plasterCode],
  terracotta: ['#a2826a', 0.88, 0, plasterCode],
  concrete: ['#a09a90', 0.9, 0, grain(0.7, 0.24, 0.2) + weather],
  roofing: ['#8d877d', 0.95, 0, grain(0.6, 0.3, 0.3)],
  timber: ['#4a3323', 0.6, 0, grain(2.2, 0.3, 0.12)],
  bronze: ['#7a6248', 0.38, 0.85, grain(1.5, 0.1, 0.02, 0.2)],
  darkMetal: ['#2b2b2d', 0.42, 0.7, grain(1.5, 0.1, 0.02, 0.2)],
  steel: ['#a9adb1', 0.3, 1, grain(1.2, 0.06, 0.01, 0.14)],
  gold: ['#c79b56', 0.32, 1, grain(1.2, 0.06, 0.01, 0.14)],
  glass: ['#56666e', 0.06, 1, glassCode],
  railing: ['#5f6d70', 0.08, 0.9, ''],
  glassDark: ['#30383d', 0.07, 1, glassCode],
  lamp: ['#ffd49a', 0.5, 0, glowCode(9)],
  strip: ['#ffc37d', 0.5, 0, glowCode(3.4)],
  sign: ['#ffe9c8', 0.5, 0, glowCode(6)],
  pool: ['#1d8d95', 0.05, 0, glowCode(0.2)],
  soil: ['#4a3828', 0.97, 0, grain(1.4, 0.5, 0.5)],
  hedge: ['#4d5a2c', 0.9, 0, grain(2, 0.8, 1.2)],
  paint: ['#d9d6cc', 0.62, 0, grain(1.4, 0.36, 0.06)],
  curb: ['#a8a196', 0.85, 0, grain(1.1, 0.3, 0.16)],
}
const cache = new Map()
export function surface(name) {
  if (name.isMaterial) return name
  if (!cache.has(name)) {
    const [color, roughness, metalness, code] = library[name] ?? [name, 0.8, 0, '']
    const m = new T.MeshStandardMaterial({ color, roughness, metalness, side: T.DoubleSide })
    m.name = name
    cache.set(name, dress(m, library[name] ? name : 'plain', code))
  }
  return cache.get(name)
}

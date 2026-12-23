import * as T from 'three'
import { sunDirection, sunlight } from './atmosphere.js'
import { extent } from '../layout.js'
import { pass } from './pass.js'

// One sun, three shadow maps. Every map follows the player, so the choice of
// map depends on position and also holds for the mirrored and probe cameras.
const cascades = [
  { reach: 13, size: 2048, every: 1 },
  { reach: 62, size: 2048, every: 2 },
  { reach: 330, size: 4096, every: 24 },
]
const chunk = T.ShaderChunk.lights_fragment_begin,
  from = chunk.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'),
  to = chunk.indexOf('#if ( NUM_RECT_AREA_LIGHTS')
const fragment = (i) => `
  if(rest>0.){
    vec3 c=vDirectionalShadowCoord[${i}].xyz;
    vec2 e=min(c.xy,1.-c.xy);
    float inside=c.z<1.?smoothstep(0.,.07,min(e.x,e.y)):0.;
    if(inside>0.){
      DirectionalLightShadow s=directionalLightShadows[${i}];
      lit+=rest*inside*getShadow(directionalShadowMap[${i}],s.shadowMapSize,1.,s.shadowBias,s.shadowRadius,vDirectionalShadowCoord[${i}]);
      rest*=1.-inside;
    }
  }`
T.ShaderChunk.lights_fragment_begin =
  chunk.slice(0, from) +
  `#if NUM_DIR_LIGHTS > 0
  float sunVisible=1.;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 3
  if(receiveShadow){ float lit=0., rest=1.; ${[0, 1, 2].map(fragment).join('')} sunVisible=lit+rest; }
  #endif
  getDirectionalLightInfo(directionalLights[0],directLight);
  directLight.color*=sunVisible;
  RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  #ifdef FOLIAGE
  // Sun through a leaf, brightest when you look towards the light.
  float through=pow(saturate(dot(-geometryViewDir,directLight.direction)*.5+.5),2.5);
  reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vec3(1.05,1.08,.5)*(.06+.3*through);
  #endif
  #endif
  ` +
  chunk.slice(to)

export const shared = {
  skyVisible: { value: null },
  skyBounds: { value: new T.Vector4() },
  clock: { value: 0 },
}
export const sunColor = new T.Vector3(...sunlight()).multiplyScalar(20)

export function makeSun(scene) {
  const lights = cascades.map(({ reach, size }, i) => {
    const l = new T.DirectionalLight()
    // Only the first light shines. The others exist for their shadow map.
    if (i) l.intensity = 0
    else l.color.setRGB(sunColor.x, sunColor.y, sunColor.z)
    l.castShadow = true
    l.shadow.mapSize.set(size, size)
    Object.assign(l.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 900 })
    l.shadow.normalBias = [0.014, 0.05, 0.22][i]
    l.shadow.bias = [-0.00004, -0.00009, -0.00022][i]
    l.shadow.autoUpdate = false
    scene.add(l, l.target)
    return l
  })
  const right = new T.Vector3().crossVectors(sunDirection, new T.Vector3(0, 1, 0)).normalize(),
    up = new T.Vector3().crossVectors(right, sunDirection).normalize(),
    centre = new T.Vector3()
  let frame = 0,
    wasWide
  return (x, z, wide) => {
    if (wide !== wasWide) frame = 0
    wasWide = wide
    lights.forEach((l, i) => {
      const { reach, size, every } = cascades[i]
      if (frame % every !== 0 && frame > 2) return
      const texel = (2 * reach) / size
      centre.set(x, 0, z)
      // Move in whole texels, otherwise shadow edges shimmer while driving.
      const a = Math.round(centre.dot(right) / texel) * texel,
        b = Math.round(centre.dot(up) / texel) * texel,
        c = centre.dot(sunDirection)
      l.target.position.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(sunDirection, c)
      l.position.copy(l.target.position).addScaledVector(sunDirection, 450)
      l.target.updateMatrixWorld()
      l.updateMatrixWorld()
      l.shadow.needsUpdate = true
    })
    frame++
  }
}

// How much open sky each spot sees, at four heights. Rendered once from many
// directions, so streets, arcades and tree shade receive less blue light.
export const levels = [1.2, 7, 20, 50]
export function bakeSkyVisibility(renderer, scene, directions = 72) {
  const w = 1024,
    h = 832,
    x0 = extent.x0 - 25,
    z0 = extent.z0 - 25,
    sx = 850,
    sz = 690
  const options = { type: T.HalfFloatType, depthBuffer: false }
  const result = new T.WebGLRenderTarget(w, h, options)
  const depth = new T.WebGLRenderTarget(2048, 2048, { depthTexture: new T.DepthTexture(2048, 2048, T.UnsignedIntType) })
  const camera = new T.OrthographicCamera(-560, 560, 560, -560, 1, 1600)
  const blank = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false })
  const matrix = new T.Matrix4()
  const add = pass(
    `varying vec2 vUv; uniform sampler2D depth; uniform mat4 view; uniform vec4 bounds; uniform float weight;
    float seen(float y){
      vec4 p=view*vec4(bounds.x+vUv.x*bounds.z,y,bounds.y+vUv.y*bounds.w,1.);
      vec3 c=p.xyz*.5+.5;
      return step(c.z-.0009,texture2D(depth,c.xy).r);
    }
    void main(){ gl_FragColor=weight*vec4(seen(${levels.map((v) => v.toFixed(1)).join('),seen(')})); }`,
    {
      depth: { value: depth.depthTexture },
      view: { value: matrix },
      bounds: { value: new T.Vector4(x0, z0, sx, sz) },
      weight: { value: 1 / directions },
    },
    { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, transparent: true },
  )
  const hidden = scene.children.filter((o) => o.userData.noSkyShade && o.visible)
  const standIns = scene.children.filter((o) => o.userData.onlySkyShade)
  hidden.forEach((o) => (o.visible = false))
  standIns.forEach((o) => (o.visible = true))
  const { autoClear } = renderer
  const shadows = renderer.shadowMap.enabled
  renderer.shadowMap.autoUpdate = false
  renderer.setRenderTarget(result)
  renderer.setClearColor(0, 0)
  renderer.clear()
  scene.overrideMaterial = blank
  for (let i = 0; i < directions; i++) {
    // Cosine weighted spiral over the hemisphere.
    const r = Math.sqrt((i + 0.5) / directions) * 0.985,
      a = i * 2.39996,
      y = Math.sqrt(1 - r * r)
    camera.position.set(x0 + sx / 2 + Math.cos(a) * r * 800, y * 800, z0 + sz / 2 + Math.sin(a) * r * 800)
    camera.up.set(0, r < 0.1 ? 0 : 1, r < 0.1 ? 1 : 0)
    camera.lookAt(x0 + sx / 2, 0, z0 + sz / 2)
    camera.updateMatrixWorld()
    renderer.autoClear = true
    renderer.setRenderTarget(depth)
    renderer.render(scene, camera)
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    renderer.autoClear = false
    add.render(renderer, result)
  }
  scene.overrideMaterial = null
  renderer.autoClear = autoClear
  renderer.shadowMap.autoUpdate = shadows
  renderer.setRenderTarget(null)
  hidden.forEach((o) => (o.visible = true))
  standIns.forEach((o) => (o.visible = false))
  depth.dispose()
  shared.skyVisible.value = result.texture
  shared.skyBounds.value.set(x0, z0, sx, sz)
}

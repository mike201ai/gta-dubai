import * as T from 'three'
import { lake } from '../layout.js'
import { waterLevel } from './ground.js'
import { detailMap } from './surfaces.js'
import { shared, sunColor } from './light.js'
import { sunDirection } from './atmosphere.js'

// The lake mirrors the city. A second camera below the surface draws the
// reflection at reduced size, only while water is in view.
export function makeWater(renderer, scene, skyMap) {
  const box = new T.Box3()
  lake.forEach((p) => box.expandByPoint(new T.Vector3(p.x, waterLevel, p.z)))
  const size = box.getSize(new T.Vector3()),
    middle = box.getCenter(new T.Vector3())
  const target = new T.WebGLRenderTarget(1024, 640, { type: T.HalfFloatType, samples: 2 })
  const mirror = new T.Matrix4()
  const material = new T.ShaderMaterial({
    uniforms: {
      image: { value: target.texture },
      sky: { value: skyMap },
      detailMap: { value: detailMap },
      mirror: { value: mirror },
      sun: { value: sunDirection },
      sunColor: { value: sunColor },
      clock: shared.clock,
      skyVisible: shared.skyVisible,
      skyBounds: shared.skyBounds,
    },
    vertexShader: `uniform mat4 mirror; varying vec4 vImage; varying vec3 wPos;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); wPos=w.xyz; vImage=mirror*w; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D image, sky, detailMap, skyVisible; uniform vec4 skyBounds; uniform vec3 sun, sunColor; uniform float clock;
      varying vec4 vImage; varying vec3 wPos;
      vec2 slope(vec2 p,vec2 v,float s){ return texture2D(detailMap,p*s+v*clock).ba-.5; }
      void main(){
        vec2 p=wPos.xz; float d=distance(cameraPosition,wPos); vec3 V=normalize(cameraPosition-wPos);
        vec2 n=slope(p,vec2(.012,.007),.021)*1.5+slope(p.yx,vec2(-.02,.013),.058)*1.2+slope(p,vec2(.031,-.026),.17)*.8;
        n+=slope(p.yx,vec2(.05,.04),.46)*.5*(1.-smoothstep(10.,60.,d));
        float calm=.55+.6*texture2D(detailMap,p*.006+clock*.0007).r;
        vec3 N=normalize(vec3(-n.x*.42*calm,1.,-n.y*.42*calm));
        float c=max(dot(N,V),.02), F=.02+.98*pow(1.-c,5.);
        vec2 uv=vImage.xy/vImage.w+N.xz*vec2(.16,.3)/(1.+d*.012);
        vec3 seen=texture2D(image,clamp(uv,.002,.998)).rgb;
        vec2 at=(p-skyBounds.xy)/skyBounds.zw; float open=texture2D(skyVisible,at).r;
        vec3 above=textureLod(sky,vec2(.5,.9),6.).rgb;
        float depth=.75+.5*texture2D(detailMap,p*.017).r;
        // Light that enters the pool and comes back from its pale floor.
        vec3 body=vec3(.018,.115,.125)*depth*(above*open*1.5+sunColor*sun.y*.34)*(1.-F);
        vec3 H=normalize(V+sun); float s=pow(max(dot(N,H),0.),900.)*46.;
        vec3 col=mix(body,seen,F)+sunColor*s*F*open;
        gl_FragColor=vec4(min(col,vec3(40.)),1.);
      }`,
  })
  const surface = new T.Mesh(new T.PlaneGeometry(size.x, size.z).rotateX(-Math.PI / 2), material)
  surface.position.set(middle.x, waterLevel, middle.z)
  surface.userData.noSkyShade = true
  scene.add(surface)
  const eye = new T.PerspectiveCamera(),
    frustum = new T.Frustum(),
    m = new T.Matrix4(),
    plane = new T.Plane(),
    clip = new T.Vector4(),
    q = new T.Vector4(),
    look = new T.Vector3()
  box.max.y += 0.1
  return {
    surface,
    resize(w, h) {
      target.setSize(Math.max(2, Math.round(w * 0.5)), Math.max(2, Math.round(h * 0.5)))
    },
    reflect(camera) {
      camera.updateMatrixWorld()
      frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      if (!frustum.intersectsBox(box) || camera.position.y < waterLevel) return
      camera.getWorldDirection(look)
      eye.position.set(camera.position.x, 2 * waterLevel - camera.position.y, camera.position.z)
      eye.up.set(0, 1, 0)
      eye.lookAt(eye.position.x + look.x, eye.position.y - look.y, eye.position.z + look.z)
      eye.near = camera.near
      eye.far = camera.far
      eye.updateMatrixWorld()
      eye.projectionMatrix.copy(camera.projectionMatrix)
      mirror.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      mirror.multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse)
      // Cut away everything below the surface with a slanted near plane.
      plane.setFromNormalAndCoplanarPoint(new T.Vector3(0, 1, 0), new T.Vector3(0, waterLevel - 0.05, 0))
      plane.applyMatrix4(eye.matrixWorldInverse)
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
      const e = eye.projectionMatrix.elements
      q.x = (Math.sign(clip.x) + e[8]) / e[0]
      q.y = (Math.sign(clip.y) + e[9]) / e[5]
      q.z = -1
      q.w = (1 + e[10]) / e[14]
      clip.multiplyScalar(2 / clip.dot(q))
      e[2] = clip.x
      e[6] = clip.y
      e[10] = clip.z + 1
      e[14] = clip.w
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
      surface.visible = false
      const auto = renderer.shadowMap.autoUpdate
      renderer.shadowMap.autoUpdate = false
      renderer.setRenderTarget(target)
      renderer.render(scene, eye)
      renderer.shadowMap.autoUpdate = auto
      surface.visible = true
    },
  }
}

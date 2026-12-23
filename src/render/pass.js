import * as T from 'three'

const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
const triangle = new T.BufferGeometry()
triangle.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
triangle.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
const vertexShader = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }'

export function pass(fragmentShader, uniforms, options = {}) {
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    ...options,
  })
  const quad = new T.Mesh(triangle, material)
  quad.frustumCulled = false
  return {
    uniforms,
    material,
    render(renderer, target) {
      renderer.setRenderTarget(target)
      renderer.render(quad, camera)
    },
  }
}
export function fullscreen(renderer, fragmentShader, uniforms, target) {
  const p = pass(fragmentShader, uniforms)
  p.render(renderer, target)
  renderer.setRenderTarget(null)
  p.material.dispose()
}

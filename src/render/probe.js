import * as T from 'three'

// Reflection probe. The whole surroundings are filmed into a cube and filtered
// per roughness. Around the car this happens continuously, one side per frame.
export function makeProbe(renderer, scene, size) {
  const cube = new T.WebGLCubeRenderTarget(size, { type: T.HalfFloatType, generateMipmaps: false })
  const rig = new T.CubeCamera(0.3, 2400, cube)
  rig.coordinateSystem = renderer.coordinateSystem
  rig.updateCoordinateSystem()
  const layers = (n) => rig.children.forEach((c) => c.layers.enable(n))
  const filter = new T.PMREMGenerator(renderer)
  // Two results: one in use while the other is being filtered.
  let results = [null, null],
    side = 0
  function film(from, to) {
    const auto = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false
    for (let i = from; i < to; i++) {
      renderer.setRenderTarget(cube, i)
      renderer.render(scene, rig.children[i])
    }
    renderer.shadowMap.autoUpdate = auto
    renderer.setRenderTarget(null)
  }
  function finish() {
    const next = filter.fromCubemap(cube.texture, results[1])
    results = [next, results[0]]
    return next.texture
  }
  const place = (x, y, z) => {
    rig.position.set(x, y, z)
    rig.updateMatrixWorld(true)
  }
  return {
    // Also show objects in this layer.
    include: layers,
    take(x, y, z) {
      place(x, y, z)
      film(0, 6)
      return finish()
    },
    // Returns a new texture once every six calls.
    next(x, y, z) {
      if (side === 0) place(x, y, z)
      film(side, side + 1)
      side = (side + 1) % 6
      return side === 0 ? finish() : null
    },
  }
}

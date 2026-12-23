import * as T from 'three'

// Photographed surfaces from Poly Haven (CC0), see README. Order = layer number.
const names = ['asphalt', 'pavers', 'grass', 'plaster']
const files = import.meta.glob('../scans/*.jpg', { eager: true, query: '?url', import: 'default' })
const size = 1024
const layers = (colorSpace) => {
  const t = new T.DataArrayTexture(new Uint8Array(size * size * 4 * names.length), size, size, names.length)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.colorSpace = colorSpace
  return t
}
export const scans = {
  scanColor: { value: layers(T.SRGBColorSpace) },
  scanNormal: { value: layers(T.NoColorSpace) },
}
export async function loadScans() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d', { willReadFrequently: true })
  await Promise.all(
    names.flatMap((name, layer) =>
      ['color', 'normal'].map(async (kind) => {
        const image = new Image()
        image.src = files[`../scans/${name}-${kind}.jpg`]
        await image.decode()
        c.drawImage(image, 0, 0, size, size)
        const { value } = kind === 'color' ? scans.scanColor : scans.scanNormal
        value.image.data.set(c.getImageData(0, 0, size, size).data, layer * size * size * 4)
      }),
    ),
  )
  scans.scanColor.value.needsUpdate = scans.scanNormal.value.needsUpdate = true
}
export const scanCode = `
  uniform sampler2DArray scanColor, scanNormal;
  // Relative to the average of the photo, so the surface colour stays ours.
  vec3 scan(vec2 p,int i){
    vec3 mean=i==0?vec3(.102,.080,.063):i==1?vec3(.170,.114,.082):i==2?vec3(.159,.117,.050):vec3(.347,.258,.191);
    return texture(scanColor,vec3(p,float(i))).rgb/mean;
  }
  vec2 scanSlope(vec2 p,int i){ return texture(scanNormal,vec3(p,float(i))).rg*2.-1.; }`

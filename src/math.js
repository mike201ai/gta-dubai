export const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
export const lerp = (a, b, k) => a + (b - a) * k
export const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

import * as T from 'three'
import { ball, box, form, group, mesh, rod, bake } from './models.js'
import { dress } from './render/surfaces.js'
import { random } from './math.js'
import inkURL from './sleeves.png?url'

// Skin lets some red light through at the edge of a shadow, cloth has a weave.
const flesh = (color, name) =>
  dress(
    new T.MeshPhysicalMaterial({ color, roughness: 0.52, sheen: 0.35, sheenColor: '#ff7a52', sheenRoughness: 0.5, side: T.DoubleSide }),
    'skin',
    `{ vec4 a=texture2D(detailMap,planar(oPos,wN)*9.); albedo*=1.+.12*(a.r-.5); rough+=.18*(a.g-.5); }`,
  )
const cloth = (color, scale = 5) =>
  dress(
    new T.MeshPhysicalMaterial({ color, roughness: 0.92, sheen: 0.4, sheenColor: color, sheenRoughness: 0.6, side: T.DoubleSide }),
    'cloth-' + scale,
    `{ vec2 q=planar(oPos,wN); vec4 a=texture2D(detailMap,q*${scale.toFixed(1)}), b=texture2D(detailMap,q*vec2(.9,.35)+oPos.y*.1);
       albedo*=1.+.22*(a.g-.5)+.2*(b.r-.5); wN=relief(wN,(a.ba-.5)*2.,.22); wN=relief(wN,(b.ba-.5)*2.,.5); }`,
  )
const shiny = (color, roughness, metalness = 0) =>
  dress(new T.MeshStandardMaterial({ color, roughness, metalness, side: T.DoubleSide }), 'plain')
const skin = flesh('#b07c62'),
  warm = flesh('#a45f47'),
  hair = dress(
    new T.MeshStandardMaterial({ color: '#120d0c', roughness: 0.55, side: T.DoubleSide }),
    'hair',
    `{ vec4 a=texture2D(detailMap,vec2(atan(oPos.x,oPos.z)*2.6,oPos.y*1.2)); albedo*=.5+a.g; wN=relief(wN,(a.ba-.5)*2.,.8); }`,
  ),
  shirt = cloth('#38261d'),
  edging = cloth('#1b1a1c'),
  denim = cloth('#111114', 7),
  sole = shiny('#d9d3c8', 0.7),
  leather = shiny('#111112', 0.42)
const gold = shiny('#d8a857', 0.22, 1)
function line(parent, color, points, r) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    rod(parent, color, a.slice(0, 3), b.slice(0, 3), a[3] ?? r, b[3] ?? r, 7)
  }
}

function haircut(head) {
  // The hairline drops towards the nape. The fade follows the skull below it.
  const crop = group(head)
  const rings = [
    [0.027, 0.165, 0.161, -0.181],
    [0.054, 0.168, 0.17, -0.184],
    [0.077, 0.169, 0.175, -0.188],
    [0.101, 0.171, 0.178, -0.192],
    [0.129, 0.174, 0.181, -0.195],
    [0.15, 0.171, 0.178, -0.19],
    [0.19, 0.157, 0.16, -0.174],
    [0.223, 0.116, 0.118, -0.134],
    [0.245, 0.071, 0.074, -0.092],
    [0.252, 0, -0.013, -0.013],
  ]
  const sculpt = (x, y, z, a) => {
    const front = Math.max(0, Math.cos(a))
    const edge = Math.max(0, Math.min(1, (front - 0.48) * 5))
    const offset =
      (1 - edge) * Math.min(1, Math.max(0, (0.199 - y) / 0.11)) * (0.039 + 0.037 * (1 - Math.cos(a)))
    const taper = Math.max(0, (0.129 - y) / 0.102) * Math.max(0, -Math.cos(a))
    return [x * (1 - 0.094 * taper), y - offset, z + 0.044 * taper * taper]
  }
  // Cut the side fade off at the temples so the forehead remains clear.
  const hues = ['#b97c5c', '#8a5a44', '#4a3027', '#231817', '#120d0c']
  const fade = form(
    crop,
    dress(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: T.DoubleSide }), 'fade'),
    rings.slice(0, 5).map((row, i) => [...row, 1.08 - i * 0.047]),
    { shape: sculpt, n: 36 },
  )
  const colors = []
  for (const shade of hues) {
    const c = new T.Color(shade)
    for (let j = 0; j <= 36; j++) colors.push(c.r, c.g, c.b)
  }
  fade.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  form(crop, hair, rings.slice(4), { shape: sculpt, n: 44 })
  const rand = random(809)
  for (let i = -9; i <= 9; i++) {
    const a = i * 0.098,
      f = Math.cos(a),
      x = 0.171 * Math.sin(a),
      z = 0.188 * f - 0.007
    const y = 0.126 + 0.009 * Math.abs(i / 9) + 0.008 * rand() - (i === 4 ? 0.011 : 0)
    const tip = ball(crop, i % 3 === 0 ? '#181210' : hair, x, y + 0.019, z - 0.014, 0.019, 0.024, 0.018, 8)
    tip.rotation.z = -0.22 + rand() * 0.36
    tip.rotation.x = -0.37
    line(crop, i % 3 === 0 ? '#2b201d' : '#1d1513', [
      [x * 0.72, 0.216 - 0.016 * Math.abs(i / 9), z * 0.7, 0.0006],
      [x * 0.94, 0.184, z * 0.904, 0.0034],
      [x + 0.004, y + 0.006, z + 0.008, 0.0006],
    ])
  }
}
function portrait(head) {
  form(
    head,
    skin,
    [
      [-0.211, 0, 0.111, 0.111],
      [-0.206, 0.046, 0.15, 0.046],
      [-0.187, 0.078, 0.176, -0.019],
      [-0.146, 0.112, 0.18, -0.087],
      [-0.104, 0.14, 0.185, -0.133],
      [-0.052, 0.15, 0.181, -0.158],
      [-0.02, 0.16, 0.179, -0.165],
      [0.012, 0.158, 0.17, -0.173],
      [0.043, 0.161, 0.181, -0.177],
      [0.093, 0.164, 0.174, -0.18],
      [0.126, 0.16, 0.169, -0.174],
      [0.171, 0.145, 0.145, -0.158],
      [0.217, 0.09, 0.067, -0.085],
      [0.229, 0, 0, 0],
    ],
    { round: 0.87, n: 36 },
  )
  haircut(head)
  const eyes = group(head, 0, 0.011, 0)
  const iris = shiny('#3c4a45', 0.12),
    pupil = shiny('#050505', 0.05),
    eyeWhite = shiny('#cfc6bb', 0.15)
  for (const s of [-1, 1]) {
    const ear = group(head, 0.158 * s, -0.023, -0.001)
    ear.rotation.z = -s * 0.18
    ball(ear, skin, 0, 0, 0, 0.034, 0.057, 0.032)
    ball(ear, warm, 0.011 * s, 0.002, 0.013, 0.019, 0.038, 0.019)
    ball(ear, skin, 0.012 * s, -0.01, 0.028, 0.012, 0.017, 0.007)
    const eye = group(eyes, s * 0.067, 0, 0.157)
    eye.rotation.y = s * 0.34
    eye.rotation.z = s * 0.042
    ball(eye, warm, 0, 0.001, 0, 0.043, 0.018, 0.012)
    ball(eye, eyeWhite, 0, 0, 0.004, 0.04, 0.015, 0.012, 16)
    ball(eye, iris, -s * 0.003, 0, 0.014, 0.015, 0.015, 0.005)
    ball(eye, pupil, -s * 0.003, 0, 0.017, 0.0095, 0.011, 0.004)
    line(eye, hair, [
      [-0.043, 0, 0.009, 0.001],
      [-0.024, 0.011, 0.014, 0.003],
      [0, 0.014, 0.016, 0.0035],
      [0.024, 0.012, 0.014, 0.003],
      [0.043, 0, 0.009, 0.001],
    ])
    line(head, '#1f1512', [
      [s * 0.024, 0.04, 0.18, 0.004],
      [s * 0.049, 0.044, 0.177, 0.009],
      [s * 0.083, 0.05, 0.163, 0.0075],
      [s * 0.108, 0.051, 0.147, 0.006],
      [s * 0.133, 0.045, 0.118, 0.001],
    ])
  }
  // Straight bridge, sculpted nose tip, slightly raised mouth corners.
  form(
    head,
    skin,
    [
      [-0.081, 0, 0.194, 0.194],
      [-0.071, 0.029, 0.212, 0.168],
      [-0.06, 0.032, 0.232, 0.16],
      [-0.047, 0.028, 0.23, 0.16],
      [0.008, 0.016, 0.19, 0.153],
      [0.05, 0.021, 0.178, 0.149],
    ],
    { n: 14 },
  )
  for (const s of [-1, 1]) {
    ball(head, skin, s * 0.025, -0.067, 0.189, 0.016, 0.013, 0.015)
    ball(head, '#54281f', s * 0.021, -0.074, 0.201, 0.008, 0.0035, 0.005)
  }
  ball(head, warm, 0, -0.125, 0.18, 0.042, 0.011, 0.009)
  line(head, '#5e2c27', [
    [-0.062, -0.108, 0.169, 0.002],
    [-0.046, -0.114, 0.18, 0.004],
    [0, -0.118, 0.19, 0.0045],
    [0.043, -0.114, 0.18, 0.004],
    [0.064, -0.105, 0.168, 0.002],
  ])
  ball(head, '#4d2a20', -0.088, -0.061, 0.158, 0.0035, 0.0035, 0.0035)
  // Keep the eyelids independent of the static geometry.
  head.remove(eyes)
  bake(head)
  head.add(eyes)
  bake(eyes)
  return eyes
}

function torso(body) {
  const chest = group(body)
  form(chest, skin, [
    [1.31, 0.115, 0.111, -0.1],
    [1.447, 0.101, 0.101, -0.109],
    [1.5, 0.076, 0.07, -0.09],
    [1.58, 0.068, 0.062, -0.088],
  ])
  // The fitted tee follows the shoulders and gathers in two folds above the hem.
  const tee = [
    [0.862, 0.231, 0.15, -0.154],
    [0.881, 0.23, 0.15, -0.151],
    [0.901, 0.222, 0.145, -0.143],
    [0.927, 0.222, 0.151, -0.144],
    [0.95, 0.215, 0.14, -0.138],
    [0.985, 0.215, 0.146, -0.14],
    [1.012, 0.21, 0.132, -0.13],
    [1.08, 0.206, 0.135, -0.131],
    [1.18, 0.233, 0.152, -0.142],
    [1.252, 0.246, 0.161, -0.143],
    [1.318, 0.246, 0.15, -0.14],
    [1.362, 0.222, 0.136, -0.13],
    [1.398, 0.178, 0.12, -0.118],
    [1.432, 0.113, 0.098, -0.104],
  ]
  const drape = (x, y, z, a, i) => {
    const wrinkle = i >= 2 && i <= 6 ? Math.sin(a + 0.3) * 0.015 + Math.cos(2 * a) * 0.006 : 0
    return [x, y + wrinkle - (i >= 12 ? 0.026 * Math.max(0, Math.cos(a)) : 0), z]
  }
  form(chest, shirt, tee, { round: 0.79, n: 32, shape: drape })
  form(
    chest,
    shirt,
    [
      [0.85, 0.216, 0.135, -0.139],
      [0.857, 0.232, 0.152, -0.155],
      [0.873, 0.232, 0.152, -0.155],
    ],
    { round: 0.79, n: 32 },
  )
  form(
    chest,
    shirt,
    [
      [1.424, 0.126, 0.104, -0.108],
      [1.442, 0.102, 0.092, -0.1],
    ],
    { shape: (x, y, z, a) => [x, y - 0.024 * Math.max(0, Math.cos(a)), z] },
  )
  bake(chest)
}
function makeArm(body, s, ink) {
  const arm = group(body, 0.236 * s, 1.312, 0)
  const forearm = group(arm, 0, -0.309, 0.001)
  arm.rotation.z = s * 0.103
  const sleeve = group(arm)
  form(sleeve, shirt, [
    [-0.162, 0.09, 0.094, -0.095],
    [-0.144, 0.088, 0.096, -0.095],
    [-0.061, 0.09, 0.096, -0.096],
    [0.008, 0.089, 0.101, -0.099],
    [0.042, 0.074, 0.084, -0.083],
    [0.064, 0.047, 0.056, -0.056],
    [0.074, 0, 0, 0],
  ])
  form(sleeve, shirt, [
    [-0.168, 0.09, 0.095, -0.096],
    [-0.157, 0.092, 0.096, -0.097],
  ])
  bake(sleeve)
  // Each half of the atlas unwraps one tattoo sleeve from cuff to wrist.
  const uv = (u, v) => [(s < 0 ? 0 : 0.5) + 0.003 + u * 0.494, v]
  form(
    arm,
    ink,
    [
      [-0.346, 0.01, 0.004, -0.014],
      [-0.334, 0.049, 0.043, -0.055],
      [-0.297, 0.067, 0.067, -0.069],
      [-0.244, 0.076, 0.084, -0.076],
      [-0.199, 0.081, 0.087, -0.084],
      [-0.149, 0.079, 0.084, -0.083],
    ],
    { uv: (u, y) => uv(u, 1 + (y + 0.159) * 2.8) },
  )
  form(
    forearm,
    ink,
    [
      [-0.265, 0.046, 0.069, -0.026],
      [-0.208, 0.051, 0.07, -0.036],
      [-0.128, 0.065, 0.08, -0.052],
      [-0.069, 0.074, 0.082, -0.068],
      [-0.018, 0.068, 0.071, -0.069],
      [0.018, 0.059, 0.059, -0.06],
    ],
    { uv: (u, y) => uv(u, 0.57 + y * 2.15) },
  )
  const hand = group(forearm)
  ball(hand, skin, 0, -0.293, 0.026, 0.046, 0.083, 0.059)
  for (let j = 0; j < 4; j++)
    ball(hand, skin, -s * 0.005, -0.331, 0.066 - j * 0.024, 0.04, 0.05 - j * 0.003, 0.017, 9)
  ball(hand, skin, -s * 0.016, -0.291, 0.08, 0.026, 0.048, 0.024).rotation.x = -0.35
  if (s === 1) {
    for (const [y, r] of [
      [-0.212, 0.004],
      [-0.232, 0.0026],
    ]) {
      const bracelet = mesh(hand, new T.TorusGeometry(0.053, r, 6, 24), gold, 0, y, 0.017)
      bracelet.rotation.x = Math.PI / 2
    }
    for (const a of [0, 1.3, 2.6, 3.9, 5.2]) {
      const x = Math.sin(a) * 0.053,
        z = 0.017 + Math.cos(a) * 0.053
      ball(hand, gold, x, -0.212, z, 0.009, 0.012, 0.009)
      ball(hand, hair, x * 1.1, -0.212, z + 0.005 * Math.cos(a), 0.007, 0.009, 0.007)
    }
  }
  bake(hand)
  return { arm, forearm, s }
}

function makeLeg(body, s) {
  const thigh = group(body, 0.11 * s, 0.81, 0),
    shin = group(thigh, 0, -0.339, 0)
  const leg = group(thigh)
  form(
    leg,
    denim,
    [
      [-0.379, 0.067, 0.08, -0.064],
      [-0.348, 0.088, 0.095, -0.084],
      [-0.309, 0.092, 0.102, -0.087],
      [-0.262, 0.094, 0.1, -0.091],
      [-0.098, 0.106, 0.114, -0.115],
      [-0.012, 0.11, 0.115, -0.114],
      [0.024, 0.098, 0.1, -0.096],
      [0.049, 0.056, 0.055, -0.052],
    ],
    { round: 0.86 },
  )
  bake(leg)
  form(
    shin,
    denim,
    [
      [-0.365, 0.073, 0.068, -0.076],
      [-0.329, 0.078, 0.073, -0.079],
      [-0.312, 0.073, 0.068, -0.074],
      [-0.204, 0.083, 0.079, -0.09],
      [-0.136, 0.09, 0.09, -0.103],
      [-0.05, 0.088, 0.091, -0.09],
      [0.025, 0.089, 0.092, -0.088],
    ],
    { round: 0.85 },
  )
  const foot = group(shin, 0, -0.47, 0)
  foot.rotation.y = 0.082 * s
  form(
    foot,
    sole,
    [
      [0, 0, 0.06, 0.06],
      [0, 0.069, 0.19, -0.078],
      [0.009, 0.081, 0.201, -0.088],
      [0.037, 0.084, 0.206, -0.09],
    ],
    { round: 0.69 },
  )
  form(
    foot,
    leather,
    [
      [0.036, 0.084, 0.207, -0.09],
      [0.068, 0.082, 0.201, -0.088],
      [0.085, 0.079, 0.175, -0.086],
      [0.115, 0.073, 0.095, -0.085],
      [0.143, 0.07, 0.058, -0.08],
    ],
    { round: 0.75 },
  )
  for (let k = 0; k < 4; k++)
    box(foot, edging, 0, 0.116 - k * 0.007, 0.098 + 0.017 * k, 0.079, 0.008, 0.009).rotation.z = s * 0.046
  bake(shin)
  return { thigh, shin, s }
}

export async function makePlayer(scene) {
  const map = await new T.TextureLoader().loadAsync(inkURL)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const ink = dress(new T.MeshStandardMaterial({ map, color: '#d9cdc2', roughness: 0.55, side: T.DoubleSide }), 'ink')
  const root = group(scene),
    body = group(root),
    head = group(body, 0, 1.662, 0.016)
  head.scale.setScalar(0.8)
  const eyes = portrait(head)
  torso(body)
  form(
    body,
    denim,
    [
      [0.754, 0.185, 0.104, -0.098],
      [0.805, 0.221, 0.132, -0.138],
      [0.88, 0.21, 0.122, -0.126],
    ],
    { round: 0.8 },
  )
  const arms = [-1, 1].map((s) => makeArm(body, s, ink))
  const legs = [-1, 1].map((s) => makeLeg(body, s))
  let cycle = 0
  return {
    root,
    animate(dt, t, pace) {
      cycle += dt * (pace > 1 ? 12 : 8.7)
      const step = Math.sin(cycle) * pace
      let ground = Infinity
      body.rotation.y = step * 0.055
      head.rotation.y = 0.069 * Math.sin(t * 0.85) - body.rotation.y
      eyes.scale.y = 1 - 0.96 * Math.max(0, 1 - Math.abs((t % 4.6) - 3.1) / 0.095)
      for (const { thigh, shin, s } of legs) {
        const lift = Math.max(0, -Math.cos(cycle) * s) * pace
        const hip = (thigh.rotation.x = step * s * 0.46 - lift * 0.28)
        const knee = (shin.rotation.x = lift * 0.92)
        // Keep the supporting heel or toe on the pavement through each stride.
        const tilt = hip + knee
        const ankle = 0.81 - 0.339 * Math.cos(hip) - 0.47 * Math.cos(tilt)
        const edge = tilt > 0 ? 0.19 : -0.078
        ground = Math.min(ground, ankle - edge * Math.sin(tilt))
      }
      body.position.y = 0.005 - ground + 0.003 * Math.sin(t * 2.7)
      for (const { arm, forearm, s } of arms) {
        arm.rotation.x = -step * s * 0.53 + 0.033 * Math.cos(t * 2) * s + 0.059
        forearm.rotation.x = -0.19 - pace * 0.23
      }
    },
  }
}

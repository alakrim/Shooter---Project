import * as T from 'three'
import { Model, stone, shard, tube } from './models.js'

const leather = 0x463124,
  steel = 0x25282b,
  hide = 0x725335,
  canvas = 0x867758,
  bronze = 0xb59864
// Uniform colours for Blue and Red.
const cloth = [
  { coat: 0x415766, seam: 0x222e39, wool: 0x334452, helm: 0x364651, leg: 0x344452, flash: 0x963c26 },
  { coat: 0x786146, seam: 0x443626, wool: 0x604e36, helm: 0x54402d, leg: 0x524738, flash: 0xca9236 },
]
// Hip-local meshes. The distant uniform intentionally omits the kit and all small hardware.
// Close torsos carry no gun: each weapon is its own instanced mesh that
// shares the torso's transform and shoulder pose, so any soldier can carry
// any gun. The distant silhouette keeps a plain baked rifle.
export function body(side, role = -1, maxPerSide = 25) {
  const close = role >= 0,
    m = new Model()
  const { coat, seam, wool, helm, flash } = cloth[side]
  if (close) {
    // Split, pleated tails. Darker at the hem where the cloth picks up mud.
    m.loft(
      18,
      [
        [-0.323, 0.355, 0.281, 0.038, seam],
        [-0.305, 0.359, 0.283, 0.038, seam],
        [-0.2, 0.327, 0.247, 0.028, wool],
        [-0.06, 0.294, 0.206, 0.006, coat],
        [0.069, 0.255, 0.164, -0.005, wool],
      ],
      0.135,
    )
    for (const sign of [-1, 1]) {
      m.triangle([0, 0.045, 0.165], [sign * 0.018, -0.32, 0.326], [sign * 0.13, -0.313, 0.276], wool)
      m.triangle([0, 0.045, 0.165], [sign * 0.13, -0.313, 0.276], [sign * 0.018, -0.32, 0.326], wool)
    }
    m.loft(
      12,
      [
        [0.01, 0.239, 0.157, 0, seam],
        [0.205, 0.23, 0.162, -0.03, wool],
        [0.358, 0.258, 0.167, -0.067, coat],
        [0.48, 0.282, 0.152, -0.091, coat],
        [0.555, 0.235, 0.133, -0.088, coat],
        [0.59, 0.131, 0.115, -0.092, wool],
      ],
      0.04,
    )
    m.loft(10, [
      [0.036, 0.259, 0.185, 0, seam],
      [0.119, 0.256, 0.184, -0.012, leather],
      [0.127, 0.254, 0.181, -0.012, hide],
    ])
    m.loft(10, [
      [0.533, 0.151, 0.14, -0.095, seam],
      [0.618, 0.17, 0.168, -0.1, wool],
      [0.636, 0.16, 0.154, -0.1, seam],
    ])
    m.add(stone, 0, 0.7, -0.14, 0.127, 0.146, 0.148, 0x966247)
    m.add(tube(8, 0.97), 0, 0.709, -0.073, 0.121, 0.156, 0.118, 0x392c22)
    // Rubber facepiece, twin eyepieces, filter drum and cloth chin strap.
    m.add(shard, 0, 0.688, -0.24, 0.125, 0.129, 0.085, 0x373a35)
    m.bar(0, 0.676, -0.276, 0, 0.606, -0.355, 0.051, steel, 1.12, 8)
    m.bar(0, 0.639, -0.32, 0, 0.617, -0.346, 0.062, 0x61583d, 1, 8)
    for (const s of [-1, 1]) {
      m.add(stone, s * 0.121, 0.695, -0.122, 0.023, 0.04, 0.034, 0x996547)
      m.bar(s * 0.116, 0.764, -0.146, s * 0.118, 0.631, -0.197, 0.013, leather)
      m.bar(s * 0.059, 0.731, -0.273, s * 0.065, 0.731, -0.311, 0.046, 0x676755, 0.97, 8)
      m.bar(s * 0.065, 0.731, -0.311, s * 0.067, 0.731, -0.315, 0.035, 0x151f26, 1, 8)
      m.box(s * 0.062, 0.744, -0.318, 0.032, 0.006, 0.003, 0xacb6a8, 0, 0, 0.12)
    }
    // Rolled rim and shallow crown on a flared steel shell.
    m.loft(12, [
      [0.752, 0.179, 0.206, -0.12, seam],
      [0.763, 0.184, 0.209, -0.12, steel],
      [0.773, 0.182, 0.208, -0.12, 0x647078],
      [0.811, 0.153, 0.177, -0.124, helm],
      [0.887, 0.14, 0.164, -0.123, helm],
      [0.939, 0.107, 0.125, -0.121, helm],
      [0.96, 0.053, 0.065, -0.118, helm],
    ])
    for (const s of [-1, 1]) {
      m.add(shard, 0.148 * s, 0.839, -0.114, 0.01, 0.012, 0.012, 0x737168)
      m.box(0.238 * s, 0.49, -0.066, 0.063, 0.035, 0.23, seam, 0.07, 0, s * 0.14)
      m.bar(0.236 * s, 0.508, -0.152, 0.165 * s, 0.126, -0.166, 0.036, leather, 1, 5)
      m.box(0.195 * s, 0.36, -0.177, 0.075, 0.05, 0.024, bronze, 0.09, 0, -s * 0.13)
      // Belt, cartridge box, reinforced flap and press stud.
      for (const [x, z, r] of [
        [0.263, 0.043, -0.19],
        [0.179, -0.152, 0.82],
      ]) {
        m.box(s * x, 0.048, z, 0.095, 0.162, 0.135, hide, 0, r * s, s * 0.08)
        m.box(s * x, 0.103, z, 0.107, 0.066, 0.148, canvas, 0, r * s, s * 0.08)
        m.add(
          shard,
          (x + 0.055 * Math.cos(r)) * s,
          0.081,
          z - 0.055 * Math.sin(r),
          0.011,
          0.012,
          0.012,
          bronze,
        )
      }
    }
    pack(m, role)
  } else {
    m.add(tube(7, 0.74), 0, -0.116, 0, 0.32, 0.4, 0.235, wool)
    m.add(tube(7, 1.23), 0, 0.306, -0.051, 0.229, 0.55, 0.16, coat, -0.15)
    m.add(tube(6, 1), 0, 0.664, -0.114, 0.117, 0.209, 0.144, 0x43332a)
    m.loft(7, [
      [0.75, 0.189, 0.205, -0.111, seam],
      [0.783, 0.174, 0.198, -0.114, helm],
      [0.871, 0.148, 0.171, -0.116, helm],
      [0.947, 0.095, 0.117, -0.114, helm],
    ])
    m.box(0, 0.348, 0.18, 0.38, 0.433, 0.209, canvas, -0.15)
    m.box(0, 0.448, 0.231, 0.416, 0.147, 0.101, 0x958563, -0.15)
    m.bar(-0.228, 0.517, 0.078, 0.228, 0.517, 0.078, 0.077, 0x887754, 1, 6)
    for (const sign of [-1, 1]) {
      m.box(0.122 * sign, 0.345, 0.294, 0.039, 0.41, 0.018, leather, -0.15)
      m.box(0.122 * sign, 0.292, 0.315, 0.054, 0.049, 0.015, bronze, -0.15)
      m.box(0.249 * sign, 0.065, 0.053, 0.107, 0.144, 0.126, hide)
    }
    m.add(tube(7, 1), 0, 0.081, 0, 0.26, 0.103, 0.179, leather)
  }
  const shoulder = m.p.length / 3
  // Arms wrap around the rifle with a low right elbow.
  m.bar(0.246, 0.452, -0.09, 0.361, 0.184, -0.195, 0.106, coat, 0.84, 7)
  m.bar(0.35, 0.175, -0.192, 0.243, 0.39, -0.491, 0.095, coat, 0.74, 7)
  m.bar(-0.228, 0.45, -0.1, -0.139, 0.205, -0.409, 0.102, coat, 0.79, 6)
  m.bar(-0.139, 0.205, -0.412, 0.18, 0.427, -0.793, 0.08, wool, 0.85, 6)
  if (!close) {
    for (const s of [-1, 1]) m.add(shard, s * 0.246, 0.455, -0.088, 0.105, 0.122, 0.11, coat)
  }
  if (close) {
    for (const s of [-1, 1]) {
      m.add(stone, s * 0.246, 0.453, -0.092, 0.106, 0.114, 0.12, coat)
      m.add(stone, s * 0.245, 0.535, -0.071, 0.068, 0.025, 0.107, wool)
      m.box(s * 0.159, 0.511, -0.192, 0.061, 0.16, 0.033, leather, 0.21, 0, s * 0.29)
    }
    m.add(stone, 0.358, 0.195, -0.191, 0.094, 0.084, 0.093, wool)
    m.bar(0.335, 0.264, -0.161, 0.355, 0.213, -0.181, 0.097, wool, 0.96, 8)
    m.bar(0.282, 0.34, -0.399, 0.249, 0.381, -0.456, 0.08, wool, 0.97, 8)
    m.bar(0.147, 0.408, -0.75, 0.18, 0.431, -0.794, 0.072, seam, 0.97, 7)
    m.box(0.37, 0.378, -0.12, 0.022, 0.087, 0.134, flash, 0, 0.18, 0.36)
    m.box(0.39, 0.352, -0.121, 0.009, 0.009, 0.084, 0xd18c49, 0, 0.18, 0.36)
    m.add(stone, 0.23, 0.387, -0.505, 0.059, 0.069, 0.083, leather)
    m.add(stone, 0.195, 0.45, -0.805, 0.067, 0.078, 0.073, leather)
  }
  if (!close) rifle(m, role)
  // Two weights per vertex let the arms pivot at the shoulder and the hem
  // follow the leading thigh, without another draw call or a skeleton per unit.
  const geometry = m.finish(),
    vertices = geometry.attributes.position
  const weights = new Float32Array(2 * vertices.count)
  for (let i = 0; i < vertices.count; i++) {
    weights[2 * i] = i >= shoulder ? 1 : 0
    weights[2 * i + 1] = Math.max(0, -vertices.getY(i) * 3.1)
  }
  geometry.setAttribute('uv', new T.BufferAttribute(weights, 2))
  const capacity = close ? maxPerSide / 5 : maxPerSide
  const pose = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  geometry.setAttribute('pose', pose.setUsage(T.DynamicDrawUsage))
  return geometry
}

function pack(m, role) {
  // Waxed canvas satchel, overhanging lid, binding straps, buckles and a bedroll.
  m.loft(
    12,
    [
      [0.118, 0.154, 0.075, 0.212, leather],
      [0.154, 0.197, 0.114, 0.211, 0x605438],
      [0.383, 0.207, 0.113, 0.171, canvas],
      [0.511, 0.185, 0.092, 0.146, canvas],
    ],
    0,
    0.39,
  )
  m.loft(
    12,
    [
      [0.352, 0.201, 0.117, 0.184, leather],
      [0.367, 0.215, 0.122, 0.18, 0x6a5a40],
      [0.49, 0.214, 0.123, 0.16, 0x998966],
      [0.542, 0.182, 0.087, 0.145, 0xa89773],
    ],
    0,
    0.4,
  )
  m.bar(-0.242, 0.532, 0.078, 0.242, 0.532, 0.078, 0.081, 0x7d745b, 1, 9)
  for (const s of [-1, 1]) {
    const x = s * 0.127
    m.bar(x - 0.021, 0.533, 0.077, x + 0.021, 0.533, 0.077, 0.085, leather, 1, 9)
    m.box(x, 0.346, 0.303, 0.035, 0.365, 0.019, leather, -0.17)
    m.box(x, 0.52, 0.225, 0.036, 0.019, 0.146, hide, 0.39)
    m.box(x, 0.302, 0.328, 0.054, 0.062, 0.015, bronze, -0.17)
    m.box(x, 0.302, 0.335, 0.037, 0.042, 0.016, leather, -0.17)
    m.box(x, 0.313, 0.344, 0.046, 0.006, 0.009, bronze, -0.17)
    m.add(shard, x, 0.217, 0.34, 0.007, 0.008, 0.006, bronze)
    m.box(x, 0.215, 0.328, 0.039, 0.127, 0.013, hide, -0.17)
  }
  if (role === 4) {
    m.box(0, 0.408, 0.307, 0.157, 0.157, 0.012, 0xe2dfc2, -0.17)
    m.box(0, 0.408, 0.318, 0.041, 0.119, 0.01, 0x23726a, -0.17)
    m.box(0, 0.408, 0.318, 0.117, 0.041, 0.011, 0x23726a, -0.17)
  } else if (role === 2) {
    m.box(0, 0.21, 0.328, 0.187, 0.113, 0.029, leather, -0.145)
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.029
      m.bar(x, 0.156, 0.353, x, 0.249, 0.339, 0.012, bronze, 1, 6)
      m.bar(x, 0.249, 0.339, x, 0.271, 0.335, 0.01, hide, 0.3)
    }
  } else {
    for (let i = -1; i <= 1; i++)
      m.box(i * 0.033, 0.409, 0.307, 0.015, 0.065, 0.008, 0xd2c3a0, -0.17, 0, -0.28)
    if (role === 3) m.bar(0.22, 0.189, 0.193, 0.22, 0.635, 0.106, 0.046, 0x484739)
    if (role === 1) m.bar(-0.169, 0.126, 0.31, 0.169, 0.126, 0.31, 0.071, 0x54503d, 1, 8)
  }
}

function rifle(m, role) {
  const short = role === 1 || role === 4,
    end = short ? -1.078 : -1.409
  m.box(0.232, 0.401, -0.332, 0.073, 0.12, 0.348, 0x66412a, 0.2)
  m.box(0.211, 0.469, -0.689, 0.064, 0.074, 0.573, 0x824c2a, 0.014, 0.068)
  m.bar(0.221, 0.515, -0.45, 0.17, 0.515, end, role === 2 ? 0.035 : 0.019, steel, 1, 6)
  if (role < 0) return
  m.box(0.229, 0.369, -0.166, 0.08, 0.137, 0.03, steel, 0.19)
  m.box(0.223, 0.5, -0.555, 0.074, 0.073, 0.23, steel)
  // Tang, bands and a raised rear sight. Keep the top edges legible
  // along the bore from the shoulder camera.
  m.box(0.227, 0.482, -0.411, 0.066, 0.059, 0.113, walnut, 0.13)
  m.box(0.208, 0.547, -0.589, 0.069, 0.021, 0.091, 0x444442)
  m.box(0.235, 0.438, -0.524, 0.028, 0.074, 0.028, 0x39362d, 0.12)
  if (tip < -0.72) {
    m.box(bore(tip + 0.031), 0.482, tip + 0.031, 0.079, 0.106, 0.031, 0x3c3934, 0, 0.065)
    m.box(bore(-0.699), 0.48, -0.699, 0.076, 0.109, 0.026, steel, 0, 0.066)
  }
  m.box(0.219, 0.414, -0.599, 0.054, 0.119, 0.109, steel)
  m.bar(0.242, 0.525, -0.479, 0.32, 0.49, -0.443, 0.011, 0x64615c)
  m.add(shard, 0.321, 0.489, -0.443, 0.018, 0.018, 0.018, steel)
  m.box(0.172, 0.542, end + 0.064, 0.014, 0.072, 0.026, steel)
  m.box(0.174, 0.512, end + 0.061, 0.061, 0.05, 0.02, steel)
  m.box(0.19, 0.489, -0.922, 0.076, 0.083, 0.05, steel)
  if (!short) {
    m.box(0.182, 0.487, -1.088, 0.053, 0.053, 0.24, 0x73402b, 0, 0.057)
    m.box(0.178, 0.494, -1.176, 0.062, 0.075, 0.054, steel)
  }
  if (role === 3) m.bar(0.222, 0.593, -0.401, 0.205, 0.593, -0.807, 0.042, steel, 1, 8)
  if (role === 2) m.box(0.205, 0.416, -0.624, 0.159, 0.217, 0.154, 0x514f3d)
  if (role === 1) m.bar(0.142, 0.415, -0.645, 0.271, 0.415, -0.645, 0.119, steel, 1, 10)
}
// The bore runs from the receiver forward along one slightly canted line, so
// every gun meets the hands baked into the torso arms.
const bore = (z) => 0.221 + (z + 0.45) * 0.0532,
  wood = 0x824c2a,
  walnut = 0x66412a,
  blued = 0x1d2124,
  brass = 0xa8894f
function stocked(m, end, butt = walnut, fore = wood) {
  m.box(0.232, 0.401, -0.332, 0.073, 0.12, 0.348, butt, 0.2)
  m.box(0.229, 0.369, -0.166, 0.08, 0.137, 0.03, steel, 0.19)
  const tip = Math.max(end + 0.25, -1.2)
  m.box(
    bore(-0.42 + (tip + 0.42) / 2),
    0.469,
    (tip - 0.42) / 2,
    0.064,
    0.074,
    -0.42 - tip,
    fore,
    0.014,
    0.068,
  )
  m.box(0.223, 0.5, -0.555, 0.074, 0.073, 0.23, steel)
  // Tang, bands and a raised rear sight. Keep the top edges legible
  // along the bore from the shoulder camera.
  m.box(0.227, 0.482, -0.411, 0.066, 0.059, 0.113, walnut, 0.13)
  m.box(0.208, 0.547, -0.589, 0.069, 0.021, 0.091, 0x444442)
  m.box(0.235, 0.438, -0.524, 0.028, 0.074, 0.028, 0x39362d, 0.12)
  if (tip < -0.72) {
    m.box(bore(tip + 0.031), 0.482, tip + 0.031, 0.079, 0.106, 0.031, 0x3c3934, 0, 0.065)
    m.box(bore(-0.699), 0.48, -0.699, 0.076, 0.109, 0.026, steel, 0, 0.066)
  }
  m.bar(0.242, 0.525, -0.479, 0.32, 0.49, -0.443, 0.011, 0x64615c)
  m.add(shard, 0.321, 0.489, -0.443, 0.018, 0.018, 0.018, steel)
}
function barrel(m, end, width = 0.019, from = -0.45, y = 0.515, color = steel) {
  m.bar(bore(from), y, from, bore(end), y, end, width, color, 1, 6)
}
function sight(m, end) {
  m.box(bore(end + 0.064), 0.542, end + 0.064, 0.014, 0.072, 0.026, steel)
  m.box(bore(end + 0.061), 0.512, end + 0.061, 0.061, 0.05, 0.02, steel)
}
function scope(m, x, y, from, to, w = 0.042) {
  m.bar(x, y, from, x, y, to, w, blued, 1, 8)
  m.bar(x, y, from + 0.024, x, y, from - 0.084, w * 1.25, blued, 1, 8)
  m.bar(x, y, to + 0.078, x, y, to, w * 1.3, blued, 1, 8)
  for (const z of [from - 0.15, to + 0.127]) {
    m.bar(x, y, z + 0.013, x, y, z - 0.013, w * 1.14, 0x4e5050, 1, 7)
    m.box(x, (y + 0.5) / 2, z, 0.031, y - 0.49, 0.044, steel)
    m.box((x + bore(z)) * 0.5, 0.496, z, Math.abs(bore(z) - x) + 0.041, 0.035, 0.048, steel)
  }
  m.bar(x, y, from + 0.024, x, y, from + 0.028, w * 0.95, 0x4c6769, 1, 8)
}
function bipod(m, z, span = 0.11, drop = 0.3) {
  for (const s of [-1, 1])
    m.bar(bore(z), 0.49, z, bore(z) + s * span, 0.49 - drop, z - 0.06, 0.016, steel, 1, 5)
}
// One instanced mesh per weapon. Silhouette first: a long rifle, a stubby
// carbine, a jacketed gun or a drum must read at a glance through mist.
export function gun(w, capacity = 40) {
  const m = new Model()
  switch (w.id) {
    case 'lebel':
      stocked(m, -1.43)
      barrel(m, -1.43)
      sight(m, -1.43)
      // Tube magazine under the fore-end and the long needle bayonet.
      m.bar(bore(-0.6), 0.445, -0.6, bore(-1.1), 0.445, -1.1, 0.024, blued, 1, 6)
      m.bar(bore(-1.43), 0.5, -1.43, bore(-1.9), 0.5, -1.9, 0.011, 0xa3a6a0, 0.3, 4)
      break
    case 'mosin':
      stocked(m, -1.42)
      barrel(m, -1.42)
      sight(m, -1.42)
      m.box(0.219, 0.414, -0.599, 0.054, 0.13, 0.109, steel)
      m.bar(bore(-1.42), 0.535, -1.42, bore(-1.86), 0.535, -1.86, 0.012, 0xa3a6a0, 0.2, 4)
      break
    case 'smle':
      stocked(m, -1.24)
      barrel(m, -1.26)
      // Blunt nose cap and the detachable ten-round magazine.
      m.box(bore(-1.2), 0.5, -1.2, 0.07, 0.07, 0.11, steel)
      m.box(0.219, 0.39, -0.6, 0.054, 0.17, 0.1, steel, 0.12)
      m.box(0.223, 0.548, -0.52, 0.022, 0.03, 0.06, steel)
      break
    case 'gew98':
      stocked(m, -1.41)
      barrel(m, -1.41)
      sight(m, -1.41)
      m.box(0.219, 0.414, -0.599, 0.054, 0.119, 0.109, steel)
      m.box(bore(-1.12), 0.487, -1.12, 0.053, 0.053, 0.24, 0x73402b, 0, 0.057)
      break
    case 'berthier':
    case 'kar98az':
      stocked(m, -1.06)
      barrel(m, -1.08)
      sight(m, -1.08)
      m.box(0.219, 0.414, -0.599, 0.054, 0.119, 0.109, steel)
      if (w.id === 'berthier') m.bar(0.242, 0.52, -0.47, 0.31, 0.43, -0.45, 0.012, 0x64615c)
      break
    case 'trenchgun':
      stocked(m, -0.98, walnut, walnut)
      barrel(m, -1.06, 0.032, -0.45, 0.517, blued)
      // Ventilated heat shield over the bore and a ribbed slide underneath.
      m.box(bore(-0.82), 0.53, -0.82, 0.05, 0.04, 0.42, steel)
      for (let i = 0; i < 4; i++)
        m.box(bore(-0.66 - i * 0.1), 0.555, -0.66 - i * 0.1, 0.052, 0.012, 0.03, 0x111315)
      m.bar(bore(-0.66), 0.468, -0.66, bore(-0.92), 0.468, -0.92, 0.05, walnut, 1, 8)
      m.bar(bore(-1.06), 0.495, -1.06, bore(-1.42), 0.495, -1.42, 0.012, 0xa3a6a0, 0.2, 4)
      break
    case 'mp18':
      stocked(m, -0.78)
      barrel(m, -1.0, 0.016)
      // Perforated jacket and the snail drum standing out on the left.
      m.bar(bore(-0.56), 0.515, -0.56, bore(-0.98), 0.515, -0.98, 0.048, blued, 1, 8)
      for (let i = 0; i < 5; i++)
        m.box(bore(-0.62 - i * 0.07), 0.541, -0.62 - i * 0.07, 0.02, 0.006, 0.02, 0x0c0d0e)
      m.bar(0.12, 0.47, -0.55, 0.19, 0.47, -0.55, 0.15, steel, 1, 10)
      m.bar(0.07, 0.47, -0.55, 0.12, 0.47, -0.55, 0.12, blued, 1, 10)
      break
    case 'ovp':
      // The 1918 carbine: one Villar Perosa action in a wooden stock, fed
      // from a curved box standing on top of the receiver.
      stocked(m, -0.84)
      barrel(m, -0.98, 0.022, -0.45, 0.505, blued)
      m.box(0.223, 0.505, -0.5, 0.075, 0.085, 0.22, steel)
      for (let i = 0; i < 4; i++)
        m.box(0.223, 0.57 + i * 0.045, -0.52 + i * i * 0.012, 0.028, 0.052, 0.075, steel, 0.25 * i)
      break
    case 'chauchat':
      stocked(m, -0.9, walnut, steel)
      barrel(m, -1.36)
      // Finned barrel sleeve and the open half-moon magazine below.
      m.bar(bore(-0.6), 0.515, -0.6, bore(-1.12), 0.515, -1.12, 0.06, 0x3a3d3e, 1, 8)
      for (let i = 0; i < 6; i++)
        m.bar(
          bore(-0.66 - i * 0.08),
          0.515,
          -0.66 - i * 0.08,
          bore(-0.67 - i * 0.08),
          0.515,
          -0.67 - i * 0.08,
          0.08,
          steel,
          1,
          8,
        )
      for (let i = 0; i < 4; i++)
        m.box(0.22, 0.4 - i * 0.045, -0.6 - i * i * 0.022, 0.03, 0.06, 0.1, steel, -0.35 * i)
      bipod(m, -1.2)
      break
    case 'lewis':
      stocked(m, -0.7, walnut, steel)
      // Fat radiator shroud and the flat pan riding on top of the receiver.
      m.bar(bore(-0.5), 0.5, -0.5, bore(-1.28), 0.5, -1.28, 0.1, 0x2f3235, 1, 10)
      m.bar(bore(-1.28), 0.5, -1.28, bore(-1.36), 0.5, -1.36, 0.06, 0x2f3235, 0.7, 8)
      m.bar(0.225, 0.56, -0.5, 0.225, 0.6, -0.5, 0.32, steel, 1, 14)
      m.bar(0.225, 0.6, -0.5, 0.225, 0.61, -0.5, 0.1, blued, 1, 8)
      bipod(m, -1.1)
      break
    case 'mg0815':
    case 'vickers':
      stocked(m, -0.68, w.id === 'vickers' ? steel : walnut, steel)
      // Water jacket, muzzle booster, feed block and a trailing belt.
      m.bar(
        bore(-0.52),
        0.51,
        -0.52,
        bore(-1.28),
        0.51,
        -1.28,
        0.12,
        w.id === 'vickers' ? 0x5a5f52 : 0x3d4239,
        1,
        10,
      )
      m.bar(bore(-1.28), 0.51, -1.28, bore(-1.4), 0.51, -1.4, 0.045, blued, 0.8, 6)
      m.box(0.205, 0.47, -0.5, 0.16, 0.16, 0.2, steel)
      m.box(0.09, 0.44, -0.48, 0.12, 0.03, 0.08, 0x6b5a39, 0, 0, 0.6)
      for (let i = 0; i < 5; i++) m.box(0.07 - i * 0.012, 0.42 - i * 0.03, -0.48, 0.012, 0.035, 0.05, brass)
      bipod(m, -1.05, 0.13, 0.28)
      break
    case 'lebelapx':
      stocked(m, -1.43)
      barrel(m, -1.43)
      // The APX tube sits offset to the left so the clip still loads.
      scope(m, 0.13, 0.575, -0.34, -0.8, 0.036)
      m.bar(bore(-0.6), 0.445, -0.6, bore(-1.1), 0.445, -1.1, 0.024, blued, 1, 6)
      break
    case 'gew98scope':
      stocked(m, -1.41)
      barrel(m, -1.41)
      scope(m, 0.22, 0.6, -0.36, -0.82)
      m.bar(0.242, 0.525, -0.479, 0.3, 0.42, -0.46, 0.011, 0x64615c)
      break
    case 'tgewehr':
      // The anti-tank rifle: a heavy single shot with a pistol grip and bipod.
      stocked(m, -1.2, walnut, walnut)
      m.box(0.22, 0.36, -0.42, 0.05, 0.14, 0.05, walnut, 0.3)
      barrel(m, -1.72, 0.036, -0.45, 0.515, blued)
      m.box(0.223, 0.51, -0.56, 0.09, 0.09, 0.3, steel)
      sight(m, -1.72)
      bipod(m, -1.0, 0.16, 0.34)
      break
    default:
      stocked(m, -1.41)
      barrel(m, -1.41)
  }
  const geometry = m.finish(),
    count = geometry.attributes.position.count
  // Every vertex follows the shoulder pivot like the arms that hold it.
  const weights = new Float32Array(2 * count)
  for (let i = 0; i < count; i++) weights[2 * i] = 1
  geometry.setAttribute('uv', new T.BufferAttribute(weights, 2))
  const pose = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  geometry.setAttribute('pose', pose.setUsage(T.DynamicDrawUsage))
  return geometry
}
export function thigh(side) {
  const m = new Model()
  m.bar(0, 0.007, 0, 0, -0.465, 0, 0.129, cloth[side].leg, 0.73, 7)
  return m.finish()
}
export function boot() {
  const m = new Model()
  m.bar(0, 0.018, 0, 0, -0.34, 0.015, 0.1, leather, 0.71, 6)
  m.bar(0, -0.036, 0, 0, -0.084, 0.005, 0.104, 0x322924, 0.96, 6)
  return m.finish()
}
export function shoe() {
  const m = new Model()
  m.add(shard, 0, -0.005, -0.042, 0.1, 0.092, 0.159, 0x312823)
  m.box(0, -0.076, -0.047, 0.155, 0.037, 0.265, 0x211c1a)
  return m.finish()
}

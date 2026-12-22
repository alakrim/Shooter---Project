// Rebuild the faceted uniforms offline with `node scripts/infantry.js`.
// Keep the original Black Ridge shapes and colours in hip-local metres.
// The field rig provides the bind pose for the arms and legs.
import { writeFileSync } from 'node:fs'
import { Model, stone, shard, tube } from '../src/models.js'
import { kit } from '../src/army.js'
import { bone } from '../src/skeleton.js'
import rig from './infantry-rig.json' with { type: 'json' }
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

function uniform(side, lod) {
  const m = new Model(),
    ranges = []
  const { coat, seam, wool, helm, flash, leg } = cloth[side]
  const close = lod === 0,
    far = lod === 2
  // The archive used a single hip pivot. Bind each rigid item separately
  // and only blend soft cloth at the waist, shoulder and hem.
  function bind(joint, part = 'core', z = 0.052) {
    ranges.push({ end: m.p.length / 3, joint, part: kit[part], z })
  }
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
    bind('coat')
    // A wet, folded neck wrap visible between the pack and helmet.
    m.loft(
      10,
      [
        [0.565, 0.159, 0.144, -0.088, 0x373733],
        [0.605, 0.171, 0.156, -0.087, 0x676253],
        [0.63, 0.157, 0.149, -0.089, 0x4e4b40],
        [0.654, 0.143, 0.138, -0.095, 0x6a6450],
      ],
      0.05,
    )
    bind('neck', 'scarf')
    m.add(stone, 0, 0.7, -0.14, 0.127, 0.146, 0.148, 0x966247)
    m.add(shard, 0, 0.769, -0.116, 0.138, 0.118, 0.15, 0x443329)
    m.add(tube(8, 0.97), 0, 0.709, -0.073, 0.121, 0.156, 0.118, 0x392c22)
    bind('head')
    // Rubber facepiece, twin eyepieces, filter drum and cloth chin strap.
    m.add(shard, 0, 0.688, -0.24, 0.125, 0.129, 0.085, 0x373a35)
    m.bar(0, 0.676, -0.276, 0, 0.606, -0.355, 0.051, steel, 1.12, 8)
    m.bar(0, 0.639, -0.32, 0, 0.617, -0.346, 0.062, 0x61583d, 1, 8)
    m.bar(0, 0.607, -0.354, 0, 0.603, -0.359, 0.044, 0x141919, 1, 8)
    for (let i = -1; i <= 1; i++)
      m.box(0, 0.602 + i * 0.014, -0.361 + i * 0.012, 0.074, 0.004, 0.006, 0x5d5e51, -0.71)
    for (const s of [-1, 1]) {
      m.add(stone, s * 0.121, 0.695, -0.122, 0.023, 0.04, 0.034, 0x996547)
      m.bar(s * 0.116, 0.764, -0.146, s * 0.118, 0.631, -0.197, 0.013, leather)
      m.bar(s * 0.057, 0.724, -0.265, s * 0.065, 0.724, -0.322, 0.046, 0x676755, 0.97, 10)
      m.bar(s * 0.065, 0.724, -0.319, s * 0.066, 0.724, -0.328, 0.036, 0x142229, 1, 10)
      m.box(s * 0.061, 0.737, -0.329, 0.033, 0.007, 0.004, 0xbbc5bb, 0, -s * 0.145, 0.12)
      m.box(s * 0.076, 0.729, -0.328, 0.014, 0.005, 0.004, 0x618493, 0, -s * 0.145, 0.12)
    }
    // Mask straps run around the nape instead of stopping at the temples.
    for (const sign of [-1, 1]) {
      m.bar(0.125 * sign, 0.732, -0.133, 0.096 * sign, 0.706, 0.016, 0.014, leather, 1, 4)
      m.bar(0.096 * sign, 0.706, 0.016, 0, 0.699, 0.049, 0.014, hide, 1, 4)
      m.bar(0.096 * sign, 0.706, 0.016, 0.061 * sign, 0.765, 0.024, 0.013, leather, 1, 4)
      m.box(0.086 * sign, 0.704, 0.025, 0.032, 0.031, 0.009, bronze, 0, sign * 0.61)
    }
    bind('head', 'mask')
    // A ribbed crown with a rolled brim for Blue. Red wears a flared
    // neck skirt and ventilation lugs, recognisable in silhouette.
    m.loft(
      16,
      side
        ? [
            [0.715, 0.174, 0.198, -0.105, seam],
            [0.728, 0.179, 0.204, -0.105, steel],
            [0.777, 0.163, 0.185, -0.116, helm],
            [0.862, 0.15, 0.17, -0.119, helm],
            [0.923, 0.126, 0.145, -0.12, helm],
            [0.955, 0.066, 0.079, -0.121, helm],
          ]
        : [
            [0.748, 0.179, 0.211, -0.113, seam],
            [0.756, 0.188, 0.217, -0.113, steel],
            [0.765, 0.188, 0.217, -0.113, 0x718189],
            [0.795, 0.153, 0.177, -0.117, helm],
            [0.807, 0.148, 0.173, -0.117, seam],
            [0.813, 0.15, 0.174, -0.117, 0x576a75],
            [0.874, 0.142, 0.159, -0.118, helm],
            [0.919, 0.111, 0.134, -0.12, helm],
            [0.945, 0.057, 0.073, -0.121, helm],
          ],
    )

    if (!side) {
      m.loft(
        8,
        [
          [0.878, 0.022, 0.156, -0.12, seam],
          [0.927, 0.025, 0.13, -0.12, helm],
          [0.966, 0.018, 0.091, -0.127, 0x526372],
          [0.972, 0.012, 0.057, -0.129, helm],
        ],
        0,
        0.67,
      )
      m.add(shard, 0, 0.852, -0.286, 0.035, 0.044, 0.009, 0x768184)
    }
    for (const sign of [-1, 1]) {
      m.bar(
        sign * 0.132,
        0.848,
        -0.116,
        sign * (side ? 0.173 : 0.15),
        0.848,
        -0.116,
        side ? 0.019 : 0.009,
        steel,
        0.95,
        6,
      )
    }
    bind('helmet', 'helmet')
    for (const s of [-1, 1]) {
      m.box(0.238 * s, 0.49, -0.066, 0.063, 0.035, 0.23, seam, 0.07, 0, s * 0.14)
      m.bar(0.236 * s, 0.508, -0.152, 0.165 * s, 0.126, -0.166, 0.036, leather, 1, 5)
      m.box(0.195 * s, 0.36, -0.177, 0.075, 0.05, 0.024, bronze, 0.09, 0, -s * 0.13)
      bind('chest')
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
      bind('pelvis', 'core', 0)
    }
    // Buttons, pocket flaps, shoulder tabs and brass studs.
    for (const s of [-1, 1]) {
      m.box(0.135 * s, 0.332, -0.218, 0.111, 0.093, 0.027, wool, 0.08, -s * 0.38)
      m.box(0.135 * s, 0.371, -0.234, 0.116, 0.039, 0.023, coat, 0.08, -s * 0.38)
      m.add(shard, 0.139 * s, 0.36, -0.246, 0.009, 0.009, 0.006, bronze)
      m.box(0.189 * s, 0.531, -0.113, 0.092, 0.017, 0.041, flash, 0, 0, -s * 0.19)
    }
    for (let i = 0; i < 5; i++)
      m.add(shard, 0, 0.177 + 0.066 * i, -0.199 - i * 0.011, 0.012, 0.012, 0.009, bronze)
    bind('chest')
    pack(m, bind)
  } else {
    m.loft(far ? 7 : 10, [
      [-0.31, 0.345, 0.258, 0.025, seam],
      [-0.278, 0.342, 0.26, 0.025, wool],
      [0.035, 0.241, 0.15, 0, coat],
      [0.13, 0.221, 0.155, -0.028, wool],
      [0.46, 0.257, 0.152, -0.079, coat],
      [0.557, 0.137, 0.106, -0.08, wool],
    ])
    bind('coat')
    m.add(tube(7, 1), 0, 0.682, -0.11, 0.121, 0.22, 0.134, 0x77523e)
    bind('head')
    m.add(shard, 0, 0.686, -0.223, 0.13, 0.133, 0.119, 0x313730)
    m.bar(0, 0.66, -0.263, 0, 0.61, -0.357, 0.055, steel, 1, 6)
    if (!far)
      for (const s of [-1, 1]) m.bar(0.06 * s, 0.728, -0.276, 0.065 * s, 0.728, -0.341, 0.044, 0x131f25, 1, 6)
    bind('head', 'mask')
    m.loft(far ? 7 : 10, [
      [side ? 0.717 : 0.749, 0.184, 0.21, -0.11, seam],
      [side ? 0.742 : 0.767, 0.189, 0.212, -0.11, helm],
      [0.787, 0.158, 0.17, -0.116, helm],
      [0.888, 0.14, 0.15, -0.116, helm],
      [0.949, 0.069, 0.083, -0.12, helm],
    ])
    if (!side) m.box(0, 0.935, -0.104, 0.038, 0.045, 0.244, steel)
    bind('helmet', 'helmet')
    m.box(0, 0.322, 0.201, 0.395, 0.426, 0.201, canvas, -0.15)
    m.box(0, 0.446, 0.223, 0.412, 0.153, 0.177, 0x948669, -0.15)
    m.bar(-0.266, 0.536, 0.154, 0.274, 0.536, 0.154, 0.089, 0x74715d, 0.95, 6)
    for (const s of [-1, 1]) m.box(0.126 * s, 0.335, 0.315, 0.039, 0.431, 0.02, leather, -0.17)
    bind('pack', 'pack')
    if (!far) {
      m.add(tube(8, 1), 0, 0.08, 0, 0.257, 0.1, 0.177, leather)
      for (const s of [-1, 1]) m.box(0.225 * s, 0.079, -0.102, 0.1, 0.151, 0.117, hide)
      bind('pelvis', 'core', 0)
      m.box(0, 0.42, 0.316, 0.14, 0.14, 0.018, 0xe2dfc2, -0.17)
      m.box(0, 0.42, 0.331, 0.033, 0.115, 0.013, 0x23726a, -0.17)
      m.box(0, 0.42, 0.331, 0.115, 0.033, 0.013, 0x23726a, -0.17)
      bind('pack', 'medic')
    }
  }
  // The cap, exposed face and glasses are visible in the company roster.
  m.add(tube(9, 1.12), 0, 0.831, -0.116, 0.153, 0.117, 0.161, wool)
  m.add(tube(9, 1), 0, 0.794, -0.116, 0.156, 0.036, 0.166, seam)
  m.box(0, 0.766, -0.289, 0.239, 0.014, 0.1, leather, 0.16)
  m.add(shard, 0, 0.842, -0.286, 0.026, 0.023, 0.009, bronze)
  if (close) m.box(0, 0.808, -0.275, 0.183, 0.011, 0.022, bronze)
  bind('head', 'cap')
  if (!far) {
    m.add(shard, 0, 0.682, -0.259, 0.024, 0.036, 0.034, 0xb07552)
    m.box(0, 0.629, -0.25, 0.065, 0.009, 0.014, 0x522c25)
    for (const s of [-1, 1]) {
      m.box(s * 0.047, 0.704, -0.262, 0.038, 0.014, 0.012, 0x211c19)
      m.box(s * 0.049, 0.727, -0.258, 0.059, 0.012, 0.016, 0x412c21, 0, -s * 0.16, s * 0.12)
    }
    bind('head')
    for (const s of [-1, 1]) m.box(0.024 * s, 0.652, -0.268, 0.056, 0.021, 0.022, 0x42322b, 0, 0, -0.17 * s)
    bind('head', 'moustache')
    for (const s of [-1, 1]) {
      m.bar(0.05 * s, 0.706, -0.267, 0.05 * s, 0.706, -0.279, 0.043, bronze, 1, 8)
      m.bar(0.05 * s, 0.706, -0.278, 0.05 * s, 0.706, -0.285, 0.035, 0x202c32, 1, 8)
    }
    m.box(0, 0.716, -0.272, 0.046, 0.008, 0.01, bronze)
    bind('head', 'glasses')
    for (const s of [-1, 1]) {
      m.bar(s * 0.072, 0.147, -0.228, s * 0.072, 0.015, -0.226, 0.044, 0x373a31, 0.8, 6)
      m.box(s * 0.073, 0.155, -0.232, 0.026, 0.035, 0.021, bronze)
    }
    bind('pelvis', 'grenades', 0)
  }
  if (close) {
    m.box(-0.281, -0.036, 0.025, 0.039, 0.33, 0.041, leather, 0, 0, -0.14)
    m.box(-0.253, 0.129, 0.026, 0.043, 0.125, 0.043, hide, 0, 0, -0.14)
    m.box(-0.263, 0.08, 0.028, 0.058, 0.018, 0.077, steel)
    bind('pelvis', 'bayonet', 0)
  }
  // Officers keep the same helmet in the field. Rank stripes on the pack
  // stay legible from the shoulder camera and on the relief map.
  for (const sign of [-1, 1]) {
    for (const h of [0.423, 0.459])
      m.box(sign * 0.045, h, 0.318, 0.101, 0.017, 0.012, 0xe2be76, -0.17, 0, -sign * 0.38)
  }
  bind('pack', 'officer')
  if (!far) {
    m.box(0, 0.21, 0.328, 0.187, 0.113, 0.029, leather, -0.145)
    if (close)
      for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * 0.029
        m.bar(x, 0.156, 0.353, x, 0.249, 0.339, 0.012, bronze, 1, 6)
        m.bar(x, 0.249, 0.339, x, 0.271, 0.335, 0.01, hide, 0.3)
      }
    bind('pack', 'ammo')
  }
  // Limb pieces are built along the actual bones. A small overlap covers
  // bent elbows and knees without rounding the whole figure.
  const joint = (name) => {
    const [x, y, z] = rig.joints[name]
    return [x, y - rig.joints.pelvis[1], z]
  }
  const sides = far ? 5 : close ? 8 : 6
  for (const s of [-1, 1]) {
    const suffix = s < 0 ? 'L' : 'R'
    const limb = (name) => joint(name + suffix)
    const arm = limb('arm'),
      elbow = limb('fore'),
      hand = limb('hand'),
      palm = limb('palm')
    const thigh = limb('thigh'),
      knee = limb('calf'),
      foot = limb('foot')
    const point = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
    const attach = (name) => bind(name + suffix, 'core', 0)
    m.bar(...arm, ...elbow, 0.107, coat, 0.82, sides)
    m.add(close ? stone : shard, ...arm, 0.106, 0.113, 0.124, coat)
    m.bar(...point(arm, elbow, 0.22), ...point(arm, elbow, 0.44), 0.107, flash, 0.94, sides)
    if (close) {
      m.bar(...point(arm, elbow, 0.81), ...point(arm, elbow, 0.86), 0.096, seam, 0.97, sides)
      m.bar(...point(arm, elbow, 0.255), ...point(arm, elbow, 0.29), 0.108, bronze, 0.98, sides)
      m.box(...point(arm, elbow, 0.085), 0.127, 0.106, 0.125, wool, 0, 0, s * 0.58)
    }
    attach('arm')
    m.add(shard, ...elbow, 0.094, 0.092, 0.093, wool)
    m.bar(...elbow, ...hand, 0.094, coat, 0.7, sides)
    m.bar(...point(elbow, hand, 0.74), ...hand, 0.081, wool, 0.9, sides)
    if (close) {
      m.bar(...point(elbow, hand, 0.775), ...point(elbow, hand, 0.81), 0.082, seam, 0.95, sides)
      m.bar(...point(elbow, hand, 0.92), ...point(elbow, hand, 0.98), 0.078, leather, 0.99, sides)
    }
    attach('fore')
    m.bar(...hand, ...palm, 0.058, leather, 0.92, sides)
    m.add(shard, ...palm, 0.058, 0.056, 0.055, hide)
    if (close) {
      const tip = limb('handTip')
      for (let i = 0; i < 4; i++) {
        const [x, y, z] = point(palm, tip, 0.06 + i * 0.22)
        m.bar(
          x - 0.035 * s,
          y - 0.005,
          z + 0.018,
          x + 0.017 * s,
          y - 0.046,
          z - 0.008,
          0.014,
          i % 2 ? hide : leather,
          0.92,
          6,
        )
      }
      m.bar(
        ...point(hand, palm, 0.34),
        palm[0] - 0.028 * s,
        palm[1] + 0.045,
        palm[2] - 0.01,
        0.021,
        hide,
        1,
        6,
      )
    }
    attach('hand')
    if (close && s === 1) {
      const [x, y, z] = palm
      m.box(x - 0.02, y, z, 0.053, 0.158, 0.078, steel)
      m.box(x - 0.02, y + 0.078, z, 0.055, 0.012, 0.079, bronze)
      m.box(x - 0.02, y - 0.078, z, 0.059, 0.014, 0.085, seam)
      bind('handR', 'magazine', 0)
      m.box(x - 0.028, y + 0.026, z, 0.016, 0.089, 0.016, bronze)
      bind('handR', 'cartridge', 0)
    }
    // Tailored breeches taper into a cuff. Follow the centre line of the
    // bind leg so neither knee opens up when the two bones flex.
    const band = (a, b, t, width, depth, colour, shift = 0) => {
      const [x, y, z] = point(a, b, t)
      return [y, width, depth, z + shift, colour, x]
    }
    const pants = (t, w, d, c, z) => band(thigh, knee, t, w, d, c, z)
    const wrap = (t, w, d, c, z) => band(knee, foot, t, w, d, c, z)
    const boot = 0x382a21,
      felt = 0x534b3a
    m.loft(
      sides,
      [
        pants(1.11, 0.073, 0.075, seam),
        pants(0.995, 0.094, 0.108, leg, -0.011),
        ...(far ? [] : [pants(0.84, 0.103, 0.119, wool), pants(0.74, 0.092, 0.102, leg)]),
        pants(0.53, 0.113, 0.126, leg),
        pants(0.08, 0.121, 0.133, leg),
      ],
      0.035,
      0.83,
    )
    attach('thigh')
    m.loft(
      sides,
      [
        wrap(1.04, 0.066, 0.081, boot),
        wrap(0.73, 0.069, 0.081, leather),
        ...(far ? [] : [wrap(0.68, 0.065, 0.076, hide), wrap(0.53, 0.068, 0.083, felt, 0.008)]),
        wrap(0.33, 0.082, 0.092, felt, 0.009),
        wrap(0.15, 0.077, 0.081, 0x645b47),
        wrap(0.1, 0.089, 0.092, seam),
        wrap(-0.08, 0.087, 0.088, leg),
      ],
      0,
      0.87,
    )
    if (close) {
      // Overlaps of cloth sit nearly flush against the shin.
      for (const t of [0.22, 0.36, 0.5, 0.61]) {
        const w = t < 0.4 ? 0.086 : 0.076
        m.bar(...point(knee, foot, t), ...point(knee, foot, t + 0.027), w, 0x584e3b, 0.98, 7)
      }
      m.bar(...point(knee, foot, 0.68), ...point(knee, foot, 0.74), 0.079, boot, 1, 7)
      m.box(...point(knee, foot, 0.14), 0.134, 0.028, 0.164, wool)
    }
    attach('calf')
    const [x, y, z] = foot
    // Welted sole, broad toes and a high instep. Keep the sole on the
    // same contact plane as the foot solver at every level of detail.
    const sole = 0x211c19
    const shoe = (h, w, d, offset, c) => [y + h, w, d, z + offset, c, x]
    m.loft(
      far ? 6 : 8,
      [
        shoe(-0.069, 0.071, 0.142, -0.068, sole),
        shoe(-0.044, 0.077, 0.147, -0.068, sole),
        shoe(0.008, 0.074, 0.138, -0.066, boot),
        ...(!far ? [shoe(0.037, 0.069, 0.102, -0.031, leather)] : []),
        shoe(0.093, 0.066, 0.073, 0, boot),
      ],
      0,
      0.6,
    )
    if (close) {
      for (let i = 0; i < 3; i++)
        m.box(
          x,
          y + 0.069 - i * 0.011,
          z - 0.091 - i * 0.015,
          0.079,
          0.006,
          0.008,
          hide,
          -0.56,
          i % 2 ? 0.13 : -0.13,
        )
      m.box(x, y - 0.009, z - 0.157, 0.135, 0.014, 0.013, 0x33231b)
    }
    attach('foot')
  }
  return packVertices(m, ranges)
}
function pack(m, bind) {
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
  // Rope-bound groundsheet. Uneven ends and concentric folds on the roll.
  m.bar(-0.266, 0.536, 0.154, 0.274, 0.536, 0.154, 0.087, 0x74715d, 0.95, 11)
  for (const s of [-1, 1]) {
    m.bar(s * 0.257, 0.536, 0.154, s * 0.28, 0.536, 0.154, 0.073, 0x433e31, 0.91, 9)
    m.bar(s * 0.276, 0.536, 0.154, s * 0.285, 0.536, 0.154, 0.052, 0x8e8366, 0.94, 8)
    m.bar(s * 0.284, 0.536, 0.154, s * 0.288, 0.536, 0.154, 0.029, 0x4a453a, 0.87, 6)
    m.bar(s * 0.182, 0.487, 0.27, s * 0.19, 0.377, 0.294, 0.009, hide, 1, 4)
    m.bar(s * 0.19, 0.377, 0.294, 0, 0.37, 0.31, 0.008, hide, 1, 4)
    m.box(s * 0.067, 0.363, 0.307, 0.106, 0.014, 0.013, 0x51402e, -0.15, 0, s * 0.044)
  }
  // An enamel canteen in a leather cradle, suspended below the belt.
  m.bar(-0.196, 0.199, 0.221, -0.252, 0.059, 0.207, 0.022, leather, 1, 5)
  m.add(stone, -0.251, 0.037, 0.199, 0.093, 0.122, 0.069, 0x535f56, 0, 0.18, -0.21)
  m.bar(-0.261, 0.113, 0.197, -0.278, 0.16, 0.198, 0.028, 0x302d28, 0.93, 6)
  m.bar(-0.275, 0.153, 0.197, -0.279, 0.169, 0.198, 0.031, 0x95764c, 1, 6)
  m.box(-0.25, 0.04, 0.255, 0.022, 0.177, 0.019, leather, 0, -0.17, 0.23)
  m.box(-0.25, 0.03, 0.256, 0.139, 0.024, 0.026, hide, 0, -0.17, 0.23)
  bind('pack', 'pack')
  {
    // Entrenching tool, handle upwards in a stitched leather carrier.
    m.bar(0.227, 0.073, 0.19, 0.265, 0.556, 0.071, 0.019, 0x83573b, 1, 6)
    m.bar(0.263, 0.508, 0.081, 0.271, 0.594, 0.062, 0.025, 0x60432f, 0.92, 6)
    m.box(0.222, 0.074, 0.204, 0.137, 0.187, 0.041, 0x39362f, -0.21, 0.43, -0.1)
    m.box(0.237, 0.133, 0.219, 0.146, 0.048, 0.045, hide, -0.21, 0.43, -0.1)
    m.box(0.24, 0.119, 0.248, 0.041, 0.041, 0.012, bronze, -0.21, 0.43, -0.1)
  }
  bind('pack', 'tin')
  for (const s of [-1, 1]) {
    const x = s * 0.127
    m.bar(x - 0.018, 0.536, 0.154, x + 0.018, 0.536, 0.154, 0.091, leather, 1, 11)
    m.box(x, 0.346, 0.303, 0.035, 0.365, 0.019, leather, -0.17)
    m.box(x, 0.525, 0.245, 0.031, 0.018, 0.134, hide, 0.45)
    m.box(x, 0.302, 0.328, 0.054, 0.062, 0.015, bronze, -0.17)
    m.box(x, 0.302, 0.335, 0.037, 0.042, 0.016, leather, -0.17)
    m.box(x, 0.313, 0.344, 0.046, 0.006, 0.009, bronze, -0.17)
    m.add(shard, x, 0.217, 0.34, 0.007, 0.008, 0.006, bronze)
    m.box(x, 0.215, 0.328, 0.039, 0.127, 0.013, hide, -0.17)
  }
  bind('pack', 'pack')
  {
    m.box(0, 0.408, 0.307, 0.157, 0.157, 0.012, 0xe2dfc2, -0.17)
    m.box(0, 0.408, 0.318, 0.041, 0.119, 0.01, 0x23726a, -0.17)
    m.box(0, 0.408, 0.318, 0.117, 0.041, 0.011, 0x23726a, -0.17)
  }
  bind('pack', 'medic')
}

// Same 24-byte record as the captured rig. Linear tint and roughness
// replace texture coordinates. Deduplication preserves every hard edge.
function packVertices(m, ranges) {
  const list = [],
    ids = new Map(),
    indices = [],
    row = Buffer.alloc(24)
  let k = 0
  for (let i = 0; i < m.p.length; i += 3) {
    while (i / 3 >= ranges[k].end) k++
    const { joint, part, z: shift } = ranges[k]
    const x = m.p[i],
      y = m.p[i + 1],
      z = m.p[i + 2] + shift
    let a = joint,
      b = joint,
      t = 0
    if (joint === 'coat') {
      if (y < 0) {
        a = 'pelvis'
        b = x < 0 ? 'thighL' : 'thighR'
        t = Math.min(0.76, -y * 2.35)
      } else {
        a = 'pelvis'
        b = 'chest'
        t = Math.min(1, Math.max(0, (y - 0.075) / 0.245))
      }
    }
    const pos = [x, y + rig.joints.pelvis[1], z]
    row.fill(0)
    for (let j = 0; j < 3; j++) {
      row.writeInt16LE(Math.round((pos[j] * 32767) / 2), 2 * j)
      row.writeInt8(Math.round(m.n[i + j] * 127), 8 + j)
      row[12 + j] = Math.min(255, Math.round(m.c[i + j] * 255))
    }
    row.writeInt16LE(part, 6)
    row[15] =
      part === kit.helmet
        ? 104
        : part === kit.mask || part === kit.glasses
          ? 127
          : joint === 'pack'
            ? 202
            : 228
    row[16] = bone[a]
    row[17] = bone[b]
    row[21] = Math.round(255 * t)
    row[20] = 255 - row[21]
    const key = row.toString('hex')
    if (!ids.has(key)) {
      ids.set(key, list.length)
      list.push(Buffer.from(row))
    }
    indices.push(ids.get(key))
  }
  if (list.length > 65535) throw Error('Infantry mesh exceeds 16-bit indices')
  const index = Buffer.alloc(indices.length * 2)
  indices.forEach((v, i) => index.writeUInt16LE(v, 2 * i))
  return { vertices: Buffer.concat(list), index }
}
for (const side of [0, 1]) {
  const chunks = [],
    lods = []
  let at = 0
  for (const lod of [0, 1, 2]) {
    const mesh = uniform(side, lod)
    lods.push({
      at,
      index: at + mesh.vertices.length,
      vertices: mesh.vertices.length / 24,
      indices: mesh.index.length / 2,
    })
    chunks.push(mesh.vertices, mesh.index)
    at += mesh.vertices.length + mesh.index.length
  }
  const header = Buffer.from(JSON.stringify({ ...rig, lods, format: 'field-kit-1' }))
  const size = Buffer.alloc(4)
  size.writeUInt32LE(header.length)
  writeFileSync(
    new URL('../src/assets/soldier' + side + '.bin', import.meta.url),
    Buffer.concat([size, header, ...chunks]),
  )
  console.log(
    side ? 'Red' : 'Blue',
    lods.map((m) => m.indices / 3),
    'triangles',
  )
}

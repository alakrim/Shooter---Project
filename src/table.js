import * as T from 'three'
import { height } from './ground.js'

// Borrow the live geometry and renderer. Only the camera, lighting, and
// instance transforms belong to the map. Leave a flat cached image behind
// so aiming a sector or moving a finger costs no 3D terrain draws.
export function makeTable(world) {
  const { renderer } = world
  const scene = new T.Scene()
  scene.background = new T.Color(0x262e34)
  const stone = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  for (const { geometry } of world.terrain) {
    const mesh = new T.Mesh(geometry, stone)
    mesh.receiveShadow = mesh.castShadow = true
    scene.add(mesh)
  }
  const sun = new T.DirectionalLight(0xffdfac, 4.35)
  sun.position.set(-96, 85, -59)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, { left: -112, right: 112, bottom: -99, top: 99, near: 1, far: 300 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.09
  sun.shadow.bias = -0.00047
  scene.add(sun, new T.HemisphereLight(0xc8e2ff, 0xa58a79, 1.84))
  const camera = new T.OrthographicCamera()
  const miniature = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x101d26 })
  const parts = new Map(),
    dummy = new T.Object3D()
  function put(pool, x, y, z, yaw, angle = 0) {
    if (!parts.has(pool)) {
      const part = new T.InstancedMesh(pool.geometry, miniature, 100)
      part.count = 0
      part.frustumCulled = false
      parts.set(pool, part)
      scene.add(part)
    }
    const part = parts.get(pool)
    dummy.position.set(x, y, z)
    dummy.rotation.set(angle, -yaw, 0, 'YXZ')
    dummy.updateMatrix()
    part.setMatrixAt(part.count++, dummy.matrix)
    part.instanceMatrix.needsUpdate = true
  }
  function soldier({ x, z, gun, role, yaw = 0, low }) {
    const y = height(x, z) + (low ? 0.53 : 0.85)
    const unit = world.units[0]
    put(unit[role + 2], x, y, z, yaw, low ? -0.22 : -0.08)
    put(world.guns[gun], x, y, z, yaw, low ? -0.22 : -0.08)
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    for (const side of [-1, 1]) {
      const hx = x + side * 0.135 * c,
        hz = z + side * 0.135 * s
      const knee = low ? 1.06 : 0.18,
        ankle = low ? -0.85 : -0.18
      put(unit[1], hx, y, hz, yaw, knee)
      const kx = hx + 0.425 * s * Math.sin(knee),
        kz = hz - 0.425 * c * Math.sin(knee),
        ky = y - 0.425 * Math.cos(knee)
      put(world.boots, kx, ky, kz, yaw, ankle)
      put(
        world.shoes,
        kx + 0.34 * s * Math.sin(ankle),
        ky - 0.34 * Math.cos(ankle),
        kz - 0.34 * c * Math.sin(ankle),
        yaw,
      )
    }
  }
  let shadows = false
  return function render(canvas, { x, z, w, h, tilt }, troops = []) {
    const half = (h * 0.5) / Math.hypot(1, tilt)
    Object.assign(camera, { left: -w / 2, right: w / 2, top: half, bottom: -half, near: 1, far: 360 })
    camera.position.set(x, 145, z + 145 * tilt)
    camera.lookAt(x, 0, z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    world.field.reset()
    world.field.cull(camera, true, [])
    for (const part of parts.values()) part.count = 0
    if (w < 65) for (const m of troops) soldier(m)
    try {
      renderer.setDrawingBufferSize(canvas.width, canvas.height, 1)
      renderer.shadowMap.needsUpdate = !shadows
      renderer.render(scene, camera)
      shadows = true
      canvas.getContext('2d').drawImage(renderer.domElement, 0, 0)
    } finally {
      world.resize()
      renderer.shadowMap.needsUpdate = true
    }
  }
}

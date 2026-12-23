import * as T from 'three'

// One canvas and one WebGL context for the whole game. Menus hand the stage
// a view to draw; during a battle the match loop owns it.
let renderer = null
let view = null,
  raf = 0,
  last = 0

export function stageRenderer() {
  if (renderer) return renderer
  renderer = new T.WebGLRenderer({
    canvas: document.querySelector('#view'),
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
    stencil: true,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  return renderer
}
function fit() {
  if (!view) return
  const r = stageRenderer()
  r.setPixelRatio(Math.min(2, devicePixelRatio, 1920 / Math.max(innerWidth, innerHeight)))
  r.setSize(innerWidth, innerHeight, false)
  view.resize?.()
  view.dirty = true
}
function frame(now) {
  if (!view) return
  raf = requestAnimationFrame(frame)
  if (document.hidden) return
  // A frame can carry an older time than the moment the view was shown.
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
  last = now
  // A still picture costs nothing: only draw when the view says it moved.
  const moving = view.step(dt)
  if (moving || view.dirty) {
    view.dirty = false
    view.draw(stageRenderer())
  }
}
export function show(next) {
  if (view === next) {
    if (view) view.dirty = true
    return
  }
  view?.leave?.()
  view = next
  cancelAnimationFrame(raf)
  if (!view) return
  view.enter?.()
  fit()
  last = performance.now()
  raf = requestAnimationFrame(frame)
}
export const showing = () => view
if (typeof addEventListener === 'function') addEventListener('resize', fit)

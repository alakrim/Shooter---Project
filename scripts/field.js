// Dev pages share this: the battlefield on an off-screen canvas, with the men
// loaded, ready to be drawn and copied into a figure.
import { stageRenderer } from '../src/stage.js'
import { World } from '../src/world.js'

export async function field() {
  const canvas = document.createElement('canvas')
  canvas.id = 'view'
  canvas.hidden = true
  document.body.append(canvas)
  return new World(stageRenderer()).ready
}

import * as T from 'three'
import { random } from './ground.js'

// A single, continuous far silhouette for the sky pass. Paint depth into
// one channel once. The weather and flare light supply the colour in play.
export function horizon() {
  const width = 4096,
    height = 128
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')
  c.fillRect(0, 0, width, height)
  const r = random(1917)
  const ink = (tone) => (c.fillStyle = 'rgb(' + tone + ',0,0)')
  function shape(...points) {
    c.beginPath()
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
    c.fill()
  }
  // Draw through the wrap seam at due south.
  for (const layer of [0, 1]) {
    ink(layer ? 96 : 49)
    for (let x = 0; x < width; x++) {
      const t = (x * Math.PI * 2) / width
      const y =
        93 +
        13 * layer +
        7 * Math.sin(t * 7 + layer) +
        6 * Math.sin(t * 13 - 2 * layer) +
        2 * Math.sin(t * 41) -
        r() * 3
      c.fillRect(x, y, 1, height - y)
      if (r() > 0.18) continue
      const h = 3 + r() ** 3 * 16
      for (const u of [x, x < width / 2 ? x + width : x - width])
        shape(u - 3, y + 1, u - 1, y - h * 0.8, u, y - h, u + 1, y - h * 0.71, u + 2, y + 1)
    }
  }

  // Gaps in the rooflines, leaning chimneys, church with open belfry.
  for (const centre of [354, 1279, 2225, 3180, 3834]) {
    for (let i = -6; i <= 6; i++) {
      const x = centre + i * 19 + r() * 12,
        y = 87 + r() * 16,
        w = 10 + r() * 23
      ink(126 + Math.floor(r() * 60))
      c.fillRect(x, y, w, 42)
      const ridge = y - w * 0.32
      shape(
        x - 1,
        y,
        x + w * 0.29,
        ridge,
        x + w * 0.56,
        ridge,
        x + w * 0.6,
        ridge + 4,
        x + w * 0.71,
        ridge + 1,
        x + w + 1,
        y,
      )
      c.fillRect(x + 4, ridge - 4, 2, 10)
    }
  }
  ink(176)
  c.fillRect(2207, 67, 16, 43)
  c.fillRect(2206, 64, 18, 4)
  shape(2206, 64, 2210, 56, 2215, 30, 2220, 56, 2224, 64)
  c.fillRect(2214.5, 26, 1, 7)
  c.fillRect(2212, 28, 6, 1)
  shape(2222, 81, 2233, 72, 2253, 72, 2263, 82, 2263, 102, 2222, 102)
  ink(39)
  for (const x of [2210, 2216]) shape(x, 78, x, 72, x + 1.5, 70, x + 3, 72, x + 3, 78)
  for (const x of [3105, 3140, 3156, 424, 456]) {
    const y = 42 + r() * 28
    ink(154)
    shape(x - 2, y, x + 2, y, x + 4, 104, x - 4, 104)
    c.fillRect(x - 3, y, 6, 2)
  }

  // Thin, blasted trees on the near ridge.
  ink(201)
  for (let i = 0; i < 215; i++) {
    const x = r() * width,
      y = 113,
      h = 13 + r() ** 2 * 43,
      lean = r() * 12 - 6
    for (const u of [x, x < width / 2 ? x + width : x - width]) {
      shape(u - 1.6, y, u + lean - 0.4, y - h, u + lean + 0.4, y - h, u + 1.6, y)
      for (let j = 0; j < 6; j++) {
        const s = 0.26 + r() * 0.58,
          bx = u + s * lean,
          by = y - s * h
        shape(bx, by, bx + (j % 2 ? 1 : -1) * r() * 12, by - r() * 14, bx, by + 2)
      }
    }
  }
  const pixels = c.getImageData(0, 0, width, height).data
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < mask.length; i++) mask[i] = pixels[4 * i]
  const texture = new T.DataTexture(mask, width, height, T.RedFormat)
  texture.wrapS = T.RepeatWrapping
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

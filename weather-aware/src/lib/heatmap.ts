// Renders forecast grid frames to small images. Leaflet stretches each image
// over the corridor bounds and the browser's bilinear scaling smooths the
// cells into a continuous field, so the slider only swaps an image URL.

import type { CorridorForecast } from '../models'

/** [r, g, b, alpha] */
type Rgba = [number, number, number, number]

// Severity stops (0–4) -> colour
const STOPS: [number, Rgba][] = [
  [0, [34, 197, 94, 0]],
  [0.7, [34, 197, 94, 0.06]],
  [1, [234, 179, 8, 0.4]],
  [2, [249, 115, 22, 0.6]],
  [3, [220, 38, 38, 0.7]],
  [4, [126, 34, 206, 0.78]],
]

function colorFor(v: number): Rgba {
  for (let i = 1; i < STOPS.length; i++) {
    const [s1, c1] = STOPS[i]
    if (v <= s1) {
      const [s0, c0] = STOPS[i - 1]
      const t = (v - s0) / (s1 - s0)
      return c0.map((c, k) => c + (c1[k] - c) * t) as Rgba
    }
  }
  return STOPS[STOPS.length - 1][1]
}

// Precomputed lookup table: severity in 0.01 steps
const LUT = Array.from({ length: 401 }, (_, i) => colorFor(i / 100))

/** One PNG data URL per forecast hour. */
export function renderFrames(forecast: CorridorForecast): string[] {
  const { rows, cols, frames, mask } = forecast
  const canvas = document.createElement('canvas')
  canvas.width = cols
  canvas.height = rows
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')
  const image = ctx.createImageData(cols, rows)

  return frames.map((frame) => {
    const data = image.data
    for (let i = 0; i < frame.length; i++) {
      const v = frame[i]
      const o = i * 4
      if (v == null) {
        data[o + 3] = 0
        continue
      }
      const [r, g, b, a] = LUT[Math.round(Math.min(4, Math.max(0, v)) * 100)]
      data[o] = r
      data[o + 1] = g
      data[o + 2] = b
      data[o + 3] = Math.round(a * 255 * (mask?.[i] ?? 1))
    }
    ctx.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png')
  })
}

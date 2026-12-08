import type { LatLng } from '../models'

const EARTH_RADIUS_MI = 3958.8
const toRad = (d: number) => (d * Math.PI) / 180
const round5 = (n: number) => Math.round(n * 1e5) / 1e5

/** Great-circle distance in miles between [lat, lng] pairs. */
export function haversineMiles(a: LatLng, b: LatLng): number {
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.sqrt(h))
}

/** Running distance in miles at each vertex of a polyline. */
export function cumulativeMiles(geometry: LatLng[]): number[] {
  const cum = [0]
  for (let i = 1; i < geometry.length; i++) cum.push(cum[i - 1] + haversineMiles(geometry[i - 1], geometry[i]))
  return cum
}

/** Interpolated [lat, lng] at a given mile along a polyline. */
export function pointAtMile(geometry: LatLng[], cum: number[], mile: number): LatLng {
  const i = cum.findIndex((m) => m >= mile)
  if (i === -1) return geometry[geometry.length - 1]
  if (i === 0) return geometry[0]
  const t = (mile - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)
  const [a, b] = [geometry[i - 1], geometry[i]]
  return [round5(a[0] + (b[0] - a[0]) * t), round5(a[1] + (b[1] - a[1]) * t)]
}

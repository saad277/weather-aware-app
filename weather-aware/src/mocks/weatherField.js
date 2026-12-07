// Synthetic weather: a few storm systems drifting east across the trip
// corridor over 48 hours. Deterministic for a given seed so the map, the
// heatmap and the checkpoints all agree with each other.

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hashString(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/**
 * @param {{south:number, west:number, north:number, east:number}} bbox
 * @returns {(lat:number, lng:number, hour:number) => {windMph:number, rainInHr:number, snowInHr:number}}
 */
export function createWeatherField(bbox, seed) {
  const rand = mulberry32(seed)
  const latSpan = bbox.north - bbox.south
  const lngSpan = bbox.east - bbox.west

  const storms = Array.from({ length: 4 }, (_, i) => ({
    lat: bbox.south + latSpan * (0.1 + rand() * 0.8),
    lng: bbox.west - lngSpan * 0.25 + lngSpan * rand() * 0.9,
    vLat: (rand() - 0.5) * 0.08, // degrees per hour
    vLng: 0.04 + rand() * 0.16, // storms drift east
    radius: 1.0 + rand() * 1.6, // degrees
    peakWind: 15 + rand() * (i === 0 ? 42 : 25),
    peakPrecip: 0.08 + rand() * (i === 0 ? 0.9 : 0.4),
    peakHour: rand() * 48,
    lifetime: 18 + rand() * 30,
  }))

  const snowLine = 39 + rand() * 4

  return (lat, lng, hour) => {
    let wind = 6 + 5 * (Math.sin(lat * 1.3 + hour * 0.2) * 0.5 + 0.5)
    let precip = 0
    const cosLat = Math.cos((lat * Math.PI) / 180)

    for (const s of storms) {
      const cLat = s.lat + s.vLat * hour
      const cLng = s.lng + s.vLng * hour
      const dLat = lat - cLat
      const dLng = (lng - cLng) * cosLat
      const spatial = Math.exp(-(dLat * dLat + dLng * dLng) / (2 * s.radius * s.radius))
      const dt = (hour - s.peakHour) / s.lifetime
      const temporal = Math.exp(-dt * dt * 2)
      const k = spatial * temporal
      wind += s.peakWind * k
      precip += s.peakPrecip * k * k
    }

    const isSnow = lat > snowLine
    return {
      windMph: Math.round(wind),
      rainInHr: isSnow ? 0 : round2(precip),
      snowInHr: isSnow ? round2(precip * 1.8) : 0,
    }
  }
}

const round2 = (n) => Math.round(n * 100) / 100

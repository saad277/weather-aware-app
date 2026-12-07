// In-browser stand-in for the Django API. Response shapes here are the
// contract the real endpoints should return (see src/api/client.js).

import { classifyRain, classifySnow, classifyWeather, classifyWindForLoad } from '../lib/risk'
import { cumulativeMiles, haversineMiles, pointAtMile } from '../lib/geo'
import { geocode, CITIES } from './cities'
import { createWeatherField, hashString } from './weatherField'

const FORECAST_HOURS = 48
const CORRIDOR_RADIUS_MI = 70

const tripFields = new Map() // tripId -> { field, bbox, routes, loadLb, forecastStart }

const delay = (ms) => new Promise((r) => setTimeout(r, ms))

/** Curved polyline between two points, bent sideways by `bend` (fraction of length). */
function buildGeometry(from, to, bend, wiggleSeed) {
  const [lat1, lng1] = from
  const [lat2, lng2] = to
  const midLat = (lat1 + lat2) / 2
  const midLng = (lng1 + lng2) / 2
  // Perpendicular vector
  const dLat = lat2 - lat1
  const dLng = lng2 - lng1
  const cLat = midLat - dLng * bend
  const cLng = midLng + dLat * bend

  const points = []
  const n = 160
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const u = 1 - t
    let lat = u * u * lat1 + 2 * u * t * cLat + t * t * lat2
    let lng = u * u * lng1 + 2 * u * t * cLng + t * t * lng2
    // Small road-like wiggle that vanishes at the endpoints
    const w = Math.sin(t * Math.PI) * 0.12
    lat += Math.sin(t * 23 + wiggleSeed) * w
    lng += Math.cos(t * 17 + wiggleSeed) * w
    points.push([round5(lat), round5(lng)])
  }
  return points
}


/** Continuous 0–4 severity used for heatmap shading (matches discrete levels at band edges). */
function severityScore(weather, loadLb) {
  const lerp = (v, stops) => {
    if (v >= stops[stops.length - 1]) return 4
    for (let i = 1; i < stops.length; i++) {
      if (v < stops[i]) return i - 1 + (v - stops[i - 1]) / (stops[i] - stops[i - 1])
    }
    return 4
  }
  const wind = Math.max(lerp(weather.windMph, [0, 25, 35, 45, 55]), classifyWindForLoad(weather.windMph, loadLb))
  const rain = Math.max(lerp(weather.rainInHr, [0, 0.1, 0.25, 0.5, 1.0]), classifyRain(weather.rainInHr))
  const snow = Math.max(lerp(weather.snowInHr, [0, 0.5, 1, 2, 3]), classifySnow(weather.snowInHr))
  return Math.min(4, Math.max(wind, rain, snow))
}

function summarize(checkpoints) {
  const miles = { low: 0, moderate: 0, high: 0, severe: 0, noTravel: 0 }
  const keys = ['low', 'moderate', 'high', 'severe', 'noTravel']
  let weighted = 0
  let total = 0
  let maxRisk = 0
  for (const cp of checkpoints) {
    miles[keys[cp.risk]] += cp.segmentMiles
    weighted += cp.risk * cp.segmentMiles
    total += cp.segmentMiles
    maxRisk = Math.max(maxRisk, cp.risk)
  }
  const round1 = (n) => Math.round(n * 10) / 10
  return {
    lowMiles: round1(miles.low),
    moderateMiles: round1(miles.moderate),
    highMiles: round1(miles.high),
    severeMiles: round1(miles.severe),
    noTravelMiles: round1(miles.noTravel),
    avgRisk: total ? Math.round((weighted / total) * 100) / 100 : 0,
    maxRisk,
  }
}

function compareRoutes(a, b) {
  const sa = a.summary
  const sb = b.summary
  return (
    sa.noTravelMiles - sb.noTravelMiles ||
    sa.severeMiles - sb.severeMiles ||
    sa.highMiles - sb.highMiles ||
    sa.avgRisk - sb.avgRisk ||
    a.durationMinutes - b.durationMinutes
  )
}

/** Names the first ranking criterion that separates the winner from the runner-up. */
function explainRecommendation(best, runnerUp) {
  const s = best.summary
  if (!runnerUp) return `${best.name} is the only option.`
  const r = runnerUp.summary
  const vs = (a, b, unit = ' mi') => `${a}${unit} vs ${b}${unit} on ${runnerUp.name}`
  if (s.noTravelMiles !== r.noTravelMiles)
    return s.noTravelMiles === 0
      ? `${best.name} avoids all No Travel conditions (${r.noTravelMiles} mi on ${runnerUp.name}).`
      : `${best.name} has the fewest No Travel miles: ${vs(s.noTravelMiles, r.noTravelMiles)}.`
  if (s.severeMiles !== r.severeMiles) return `${best.name} has the fewest Severe miles: ${vs(s.severeMiles, r.severeMiles)}.`
  if (s.highMiles !== r.highMiles) return `${best.name} has the fewest High miles: ${vs(s.highMiles, r.highMiles)}.`
  if (s.avgRisk !== r.avgRisk) return `${best.name} has the lowest average risk: ${vs(s.avgRisk.toFixed(2), r.avgRisk.toFixed(2), '')}.`
  return `${best.name} ties on weather risk and is ${Math.round(runnerUp.durationMinutes - best.durationMinutes)} min faster than ${runnerUp.name}.`
}

/**
 * POST /api/trips/plan/
 * body: { origin, destination, departureTime (ISO), loadLb, intervalMiles }
 */
export async function searchPlaces(query) {
  await delay(150)
  const q = query.trim().toLowerCase()
  return CITIES.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 6)
}

export async function planTrip({ origin, destination, departureTime, loadLb, intervalMiles }) {
  await delay(700)

  const resolve = (value) => (typeof value === 'string' ? geocode(value) : value)
  const from = resolve(origin)
  const to = resolve(destination)
  if (!from || !to) {
    const missing = !from ? origin.name ?? origin : destination.name ?? destination
    throw new Error(`Couldn't find "${missing}". Mock data supports: ${CITIES.map((c) => c.name.split(',')[0]).join(', ')}.`)
  }
  if (from.name === to.name) throw new Error('Origin and destination must be different.')

  const tripId = `trip_${hashString(`${from.name}|${to.name}|${departureTime}|${loadLb}|${Date.now()}`)}`
  const seed = hashString(`${from.name}|${to.name}`)
  const forecastStart = new Date()
  forecastStart.setMinutes(0, 0, 0)

  const variants = [
    { name: 'Route A', label: 'Most direct', bend: 0, mph: 58 },
    { name: 'Route B', label: 'Northern corridor', bend: 0.22, mph: 55 },
    { name: 'Route C', label: 'Southern corridor', bend: -0.2, mph: 54 },
  ]
  // Bend "north" depends on travel direction
  const flip = to.lng < from.lng ? -1 : 1

  const geometries = variants.map((v, i) => buildGeometry([from.lat, from.lng], [to.lat, to.lng], v.bend * flip, i * 2.1 + seed % 7))
  const allPoints = geometries.flat()
  const bbox = {
    south: Math.min(...allPoints.map((p) => p[0])) - 1.5,
    north: Math.max(...allPoints.map((p) => p[0])) + 1.5,
    west: Math.min(...allPoints.map((p) => p[1])) - 1.5,
    east: Math.max(...allPoints.map((p) => p[1])) + 1.5,
  }
  const field = createWeatherField(bbox, seed ^ hashString(departureTime.slice(0, 13)))
  const departure = new Date(departureTime)

  const routes = variants.map((v, i) => {
    const geometry = geometries[i]
    const cum = cumulativeMiles(geometry)
    const distanceMiles = cum[cum.length - 1]
    const durationMinutes = (distanceMiles / v.mph) * 60

    const marks = []
    for (let m = intervalMiles; m < distanceMiles; m += intervalMiles) marks.push(m)
    marks.push(distanceMiles)

    let prev = 0
    const checkpoints = marks.map((mile, idx) => {
      const [lat, lng] = pointAtMile(geometry, cum, mile)
      const eta = new Date(departure.getTime() + (mile / v.mph) * 3600_000)
      const forecastHour = Math.round(((eta - forecastStart) / 3600_000) * 10) / 10
      const weather = field(lat, lng, Math.max(0, Math.min(FORECAST_HOURS, forecastHour)))
      const segmentMiles = mile - prev
      prev = mile
      return {
        index: idx + 1,
        mile: Math.round(mile * 10) / 10,
        segmentMiles: Math.round(segmentMiles * 10) / 10,
        lat,
        lng,
        eta: eta.toISOString(),
        forecastHour,
        beyondForecast: forecastHour > FORECAST_HOURS,
        weather,
        factors: {
          wind: classifyWindForLoad(weather.windMph, loadLb),
          rain: classifyRain(weather.rainInHr),
          snow: classifySnow(weather.snowInHr),
        },
        risk: classifyWeather(weather, loadLb),
      }
    })

    return {
      id: `route_${String.fromCharCode(97 + i)}`,
      name: v.name,
      label: v.label,
      geometry,
      distanceMiles: Math.round(distanceMiles),
      durationMinutes: Math.round(durationMinutes),
      departureTime: departure.toISOString(),
      arrivalTime: new Date(departure.getTime() + durationMinutes * 60_000).toISOString(),
      checkpoints,
      summary: summarize(checkpoints),
    }
  })

  const ranked = [...routes].sort(compareRoutes)
  const best = ranked[0]
  ranked.forEach((r, i) => (r.rank = i + 1))

  tripFields.set(tripId, { field, bbox, routes, loadLb, forecastStart })

  return {
    tripId,
    origin: from,
    destination: to,
    departureTime: departure.toISOString(),
    loadLb,
    intervalMiles,
    forecastStart: forecastStart.toISOString(),
    routes,
    recommendedRouteId: best.id,
    recommendationReason: explainRecommendation(best, ranked[1]),
    noSafeRoute: best.summary.noTravelMiles > 0,
  }
}

/**
 * GET /api/trips/{tripId}/forecast-grid/
 * Severity (0–4, continuous) on a lat/lng grid for hours 0..48. Cells outside
 * the trip corridor are null so the client only shades the corridor.
 */
export async function getCorridorForecast(tripId) {
  await delay(400)
  const trip = tripFields.get(tripId)
  if (!trip) throw new Error('Unknown trip')
  const { field, bbox, routes, loadLb, forecastStart } = trip

  // Roughly square cells, longest side GRID_SIZE cells
  const GRID_SIZE = 96
  const lngSpan = bbox.east - bbox.west
  const latSpan = bbox.north - bbox.south
  const aspect = latSpan / (lngSpan * Math.cos((((bbox.north + bbox.south) / 2) * Math.PI) / 180))
  const rows = aspect > 1 ? GRID_SIZE : Math.max(16, Math.round(GRID_SIZE * aspect))
  const cols = aspect > 1 ? Math.max(16, Math.round(GRID_SIZE / aspect)) : GRID_SIZE
  const cellLat = latSpan / rows
  const cellLng = lngSpan / cols

  // Corridor mask: distance from each cell centre to the nearest route vertex
  const samples = routes.flatMap((r) => r.geometry.filter((_, i) => i % 4 === 0))
  const centres = []
  const mask = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lat = bbox.north - (r + 0.5) * cellLat
      const lng = bbox.west + (c + 0.5) * cellLng
      let min = Infinity
      for (const p of samples) {
        const d = haversineMiles([lat, lng], p)
        if (d < min) min = d
        if (min < CORRIDOR_RADIUS_MI * 0.5) break
      }
      centres.push([lat, lng])
      mask.push(min <= CORRIDOR_RADIUS_MI ? 1 - Math.max(0, (min - CORRIDOR_RADIUS_MI * 0.6) / (CORRIDOR_RADIUS_MI * 0.4)) : 0)
    }
  }

  const frames = []
  for (let h = 0; h <= FORECAST_HOURS; h++) {
    frames.push(centres.map(([lat, lng], i) => (mask[i] > 0 ? Math.round(severityScore(field(lat, lng, h), loadLb) * 100) / 100 : null)))
  }

  return {
    tripId,
    forecastStart: forecastStart.toISOString(),
    hours: FORECAST_HOURS,
    bounds: { south: bbox.south, west: bbox.west, north: bbox.north, east: bbox.east },
    rows,
    cols,
    mask, // 0..1 corridor edge fade, row-major from north-west
    frames, // frames[hour][row * cols + col] => severity 0..4 | null
  }
}

const round5 = (n) => Math.round(n * 1e5) / 1e5

// Single entry point for backend calls (Django API in ../backend).
// VITE_API_BASE_URL defaults to http://localhost:8000/api

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api').replace(/\/$/, '')

async function request(path, options = {}) {
  let res
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new Error('Cannot reach the server. Is the Django API running?', { cause: err })
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.detail || body.error || `Request failed (${res.status})`)
  return body
}

/** Place suggestions for search-as-you-type: [{name, lat, lng}]. */
export async function searchPlaces(query, signal) {
  const { results } = await request(`/places/?q=${encodeURIComponent(query)}`, { signal })
  return results
}

/**
 * Plan a trip and get 3 scored route options.
 * origin/destination: free text, or a picked suggestion {name, lat, lng}.
 * @param {{origin:string|object, destination:string|object, departureTime:string, loadLb:number, intervalMiles:10|25|50}} params
 */
export function planTrip(params) {
  return request('/trips/plan/', { method: 'POST', body: JSON.stringify(params) })
}

/** Forecast severity grid for the trip corridor, hours 0–48. */
export function getCorridorForecast(tripId) {
  return request(`/trips/${tripId}/forecast-grid/`)
}

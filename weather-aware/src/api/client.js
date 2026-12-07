// Single entry point for backend calls (Django API in ../backend).
// Set VITE_USE_MOCK=true to use the in-browser mock (src/mocks/mockApi.js)
// instead, e.g. to work on the UI without the backend running.
//   VITE_API_BASE_URL defaults to http://localhost:8000/api

import * as mock from '../mocks/mockApi'

export const USING_MOCK_API = import.meta.env.VITE_USE_MOCK === 'true'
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
  if (USING_MOCK_API) return mock.searchPlaces(query)
  const { results } = await request(`/places/?q=${encodeURIComponent(query)}`, { signal })
  return results
}

/**
 * Plan a trip and get 3 scored route options.
 * origin/destination: free text, or a picked suggestion {name, lat, lng}.
 * @param {{origin:string|object, destination:string|object, departureTime:string, loadLb:number, intervalMiles:10|25|50}} params
 */
export function planTrip(params) {
  if (USING_MOCK_API) return mock.planTrip(params)
  return request('/trips/plan/', { method: 'POST', body: JSON.stringify(params) })
}

/** Forecast severity grid for the trip corridor, hours 0–48. */
export function getCorridorForecast(tripId) {
  if (USING_MOCK_API) return mock.getCorridorForecast(tripId)
  return request(`/trips/${tripId}/forecast-grid/`)
}

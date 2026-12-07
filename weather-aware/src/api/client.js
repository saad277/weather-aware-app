// Single entry point for backend calls. While the Django API is being built,
// requests are served by the in-browser mock (src/mocks/mockApi.js), which
// returns the same shapes the real endpoints should.
//
// To switch to the real backend, set in .env:
//   VITE_USE_MOCK=false
//   VITE_API_BASE_URL=http://localhost:8000/api

import * as mock from '../mocks/mockApi'

export const USING_MOCK_API = import.meta.env.VITE_USE_MOCK !== 'false'
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api').replace(/\/$/, '')

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.detail || body.error || `Request failed (${res.status})`)
  return body
}

/**
 * Plan a trip and get 3 scored route options.
 * @param {{origin:string, destination:string, departureTime:string, loadLb:number, intervalMiles:10|25|50}} params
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

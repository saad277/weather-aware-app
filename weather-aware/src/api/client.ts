// Single entry point for backend calls (Django API in ../backend).
// VITE_API_BASE_URL defaults to http://localhost:8000/api

import type { CorridorForecast, PlanTripParams, Place, Trip } from '../types'

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api').replace(/\/$/, '')

interface ErrorBody {
  detail?: string
  error?: string
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    })
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    throw new Error('Cannot reach the server. Is the Django API running?', { cause: err })
  }
  const body: unknown = await res.json().catch(() => ({}))
  if (!res.ok) {
    const { detail, error } = body as ErrorBody
    throw new Error(detail || error || `Request failed (${res.status})`)
  }
  return body as T
}

/** Place suggestions for search-as-you-type. */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const { results } = await request<{ results: Place[] }>(`/places/?q=${encodeURIComponent(query)}`, { signal })
  return results
}

/**
 * Plan a trip and get 3 scored route options.
 * origin/destination: free text, or a picked suggestion {name, lat, lng}.
 */
export function planTrip(params: PlanTripParams): Promise<Trip> {
  return request<Trip>('/trips/plan/', { method: 'POST', body: JSON.stringify(params) })
}

/** Forecast severity grid for the trip corridor, hours 0–48. */
export function getCorridorForecast(tripId: string): Promise<CorridorForecast> {
  return request<CorridorForecast>(`/trips/${tripId}/forecast-grid/`)
}

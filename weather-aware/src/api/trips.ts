import { request } from './client'
import type { CorridorForecast, PlanTripParams, Trip } from '../models'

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

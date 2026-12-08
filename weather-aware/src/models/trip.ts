import type { CheckpointInterval } from './checkpoint'
import type { Place, PlaceValue } from './place'
import type { Route } from './route'

export interface Trip {
  tripId: string
  origin: Place
  destination: Place
  departureTime: string
  loadLb: number
  intervalMiles: CheckpointInterval
  forecastStart: string
  routes: Route[]
  recommendedRouteId: string
  recommendationReason: string
  noSafeRoute: boolean
}

/** Request body for POST /trips/plan/ */
export interface PlanTripParams {
  /** Free text, or a picked suggestion with coordinates */
  origin: string | Place
  destination: string | Place
  departureTime: string
  loadLb: number
  intervalMiles: CheckpointInterval
}

export type PlanStatus = 'idle' | 'loading' | 'success' | 'error'

/** Values held by the trip planning form */
export interface TripFormValues {
  origin: PlaceValue
  destination: PlaceValue
  /** datetime-local input value */
  departure: string
  loadLb: number
  intervalMiles: CheckpointInterval
}

/** A route's driving window, in epoch ms */
export interface TripWindow {
  start: number
  end: number
}

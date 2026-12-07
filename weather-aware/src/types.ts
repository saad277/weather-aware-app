// Shapes returned by the Django API (see backend/app/trips/services/planner.py).

/** [lat, lng] */
export type LatLng = [number, number]

/** 0 = Low … 4 = No Travel */
export type RiskLevel = 0 | 1 | 2 | 3 | 4

export type CheckpointInterval = 10 | 25 | 50

export interface Place {
  name: string
  lat: number
  lng: number
}

export interface Weather {
  windMph: number
  rainInHr: number
  snowInHr: number
}

export interface RiskFactors {
  wind: RiskLevel
  rain: RiskLevel
  snow: RiskLevel
}

export interface Checkpoint {
  index: number
  mile: number
  segmentMiles: number
  lat: number
  lng: number
  eta: string
  forecastHour: number
  beyondForecast: boolean
  weather: Weather
  factors: RiskFactors
  risk: RiskLevel
}

export interface RouteSummary {
  lowMiles: number
  moderateMiles: number
  highMiles: number
  severeMiles: number
  noTravelMiles: number
  avgRisk: number
  maxRisk: RiskLevel
}

export interface Route {
  id: string
  rank: number
  name: string
  label: string
  geometry: LatLng[]
  distanceMiles: number
  durationMinutes: number
  departureTime: string
  arrivalTime: string
  checkpoints: Checkpoint[]
  summary: RouteSummary
}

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

export interface PlanTripParams {
  /** Free text, or a picked suggestion with coordinates */
  origin: string | Place
  destination: string | Place
  departureTime: string
  loadLb: number
  intervalMiles: CheckpointInterval
}

export interface Bounds {
  south: number
  west: number
  north: number
  east: number
}

export interface CorridorForecast {
  tripId: string
  forecastStart: string
  hours: number
  bounds: Bounds
  rows: number
  cols: number
  /** Per-cell fade 0–1, row-major */
  mask: number[]
  /** Severity 0–4 per cell for each hour; null outside the corridor */
  frames: (number | null)[][]
}

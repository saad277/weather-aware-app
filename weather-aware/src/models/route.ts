import type { Checkpoint } from './checkpoint'
import type { LatLng } from './geo'
import type { RiskLevel } from './risk'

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

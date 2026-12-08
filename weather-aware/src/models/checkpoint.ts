import type { RiskFactors, RiskLevel } from './risk'
import type { Weather } from './weather'

export type CheckpointInterval = 10 | 25 | 50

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

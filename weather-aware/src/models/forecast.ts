import type { LatLngBoundsLiteral } from 'leaflet'
import type { Bounds } from './geo'

/** Raw corridor forecast grid from GET /trips/:id/forecast-grid/ */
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

/** Corridor forecast pre-rendered to one image per hour */
export interface ForecastFrames {
  tripId: string
  forecastStart: string
  hours: number
  bounds: LatLngBoundsLiteral
  /** PNG data URLs, one per forecast hour */
  frames: string[]
}

export interface HeatmapLayer {
  url: string
  bounds: LatLngBoundsLiteral
}

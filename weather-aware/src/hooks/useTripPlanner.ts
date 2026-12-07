import { useCallback, useRef, useState } from 'react'
import type { LatLngBoundsLiteral } from 'leaflet'
import { getCorridorForecast, planTrip } from '../api/client'
import { renderFrames } from '../lib/heatmap'
import type { PlanTripParams, Trip } from '../types'

export type PlanStatus = 'idle' | 'loading' | 'success' | 'error'

export interface ForecastFrames {
  forecastStart: string
  hours: number
  bounds: LatLngBoundsLiteral
  /** PNG data URLs, one per forecast hour */
  frames: string[]
}

/**
 * Plans a trip, then loads the corridor forecast and pre-renders every
 * heatmap frame so scrubbing the slider is just an image swap.
 */
export default function useTripPlanner() {
  const [trip, setTrip] = useState<Trip | null>(null)
  const [status, setStatus] = useState<PlanStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [forecast, setForecast] = useState<ForecastFrames | null>(null)
  const [forecastLoading, setForecastLoading] = useState(false)
  const requestId = useRef(0)

  const plan = useCallback(async (params: PlanTripParams) => {
    const id = ++requestId.current
    setStatus('loading')
    setError(null)
    setForecast(null)

    let result: Trip
    try {
      result = await planTrip(params)
    } catch (err) {
      if (id !== requestId.current) return
      setStatus('error')
      setError((err instanceof Error && err.message) || 'Something went wrong')
      return
    }
    if (id !== requestId.current) return
    setTrip(result)
    setStatus('success')

    setForecastLoading(true)
    try {
      const grid = await getCorridorForecast(result.tripId)
      if (id !== requestId.current) return
      const { south, west, north, east } = grid.bounds
      setForecast({
        forecastStart: grid.forecastStart,
        hours: grid.hours,
        bounds: [
          [south, west],
          [north, east],
        ],
        frames: renderFrames(grid),
      })
    } catch (err) {
      console.error('Forecast grid failed', err)
    } finally {
      if (id === requestId.current) setForecastLoading(false)
    }
  }, [])

  return { trip, status, error, forecast, forecastLoading, plan }
}

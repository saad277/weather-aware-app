import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { getCorridorForecast, planTrip } from '../api/trips'
import { renderFrames } from '../lib/heatmap'
import type { ForecastFrames, PlanStatus, PlanTripParams, Trip } from '../models'

/**
 * Plans a trip. The corridor heatmap is loaded separately, only when asked
 * for, because every grid cell costs a weather API call. Every heatmap frame
 * is pre-rendered so scrubbing the slider is just an image swap.
 */
const useTripPlanner = () => {
  const [trip, setTrip] = useState<Trip | null>(null)
  const [status, setStatus] = useState<PlanStatus>('idle')
  const [forecast, setForecast] = useState<ForecastFrames | null>(null)
  const [forecastLoading, setForecastLoading] = useState(false)
  const requestId = useRef(0)
  // Trip whose heatmap is loaded or loading, so it is fetched at most once
  const forecastTripId = useRef<string | null>(null)
  const currentTripId = useRef<string | null>(null)

  /** Plans a trip; resolves to the new trip, or null if it failed or was superseded. */
  const plan = useCallback(async (params: PlanTripParams): Promise<Trip | null> => {
    const id = ++requestId.current
    setStatus('loading')

    let result: Trip
    try {
      result = await planTrip(params)
    } catch (err) {
      if (id !== requestId.current) return null
      setStatus('error')
      toast.error("Couldn't plan the trip", {
        id: 'plan-trip',
        description: (err instanceof Error && err.message) || 'Something went wrong',
      })
      return null
    }
    if (id !== requestId.current) return null
    currentTripId.current = result.tripId
    forecastTripId.current = null
    setTrip(result)
    setForecast(null)
    setForecastLoading(false)
    setStatus('success')
    return result
  }, [])

  /** Loads the corridor heatmap for a trip, unless it is already loaded or loading. */
  const loadForecast = useCallback(async (tripId: string) => {
    if (forecastTripId.current === tripId) return
    forecastTripId.current = tripId
    setForecastLoading(true)
    try {
      const grid = await getCorridorForecast(tripId)
      if (currentTripId.current !== tripId) return
      const { south, west, north, east } = grid.bounds
      setForecast({
        tripId,
        forecastStart: grid.forecastStart,
        hours: grid.hours,
        bounds: [
          [south, west],
          [north, east],
        ],
        frames: renderFrames(grid),
      })
    } catch (err) {
      if (currentTripId.current !== tripId) return
      forecastTripId.current = null // allow a retry
      console.error('Forecast grid failed', err)
      toast.warning('Forecast heatmap unavailable', {
        id: 'forecast-grid',
        description: 'Routes and checkpoint risks are still valid. Turn the heatmap off and on to try again.',
      })
    } finally {
      if (currentTripId.current === tripId) setForecastLoading(false)
    }
  }, [])

  return { trip, status, forecast, forecastLoading, plan, loadForecast }
}

export default useTripPlanner

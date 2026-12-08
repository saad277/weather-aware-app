import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { getCorridorForecast, planTrip } from '../api/trips'
import { renderFrames } from '../lib/heatmap'
import type { ForecastFrames, PlanStatus, PlanTripParams, Trip } from '../models'

/**
 * Plans a trip, then loads the corridor forecast and pre-renders every
 * heatmap frame so scrubbing the slider is just an image swap.
 */
export default function useTripPlanner() {
  const [trip, setTrip] = useState<Trip | null>(null)
  const [status, setStatus] = useState<PlanStatus>('idle')
  const [forecast, setForecast] = useState<ForecastFrames | null>(null)
  const [forecastLoading, setForecastLoading] = useState(false)
  const requestId = useRef(0)

  const plan = useCallback(async (params: PlanTripParams) => {
    const id = ++requestId.current
    setStatus('loading')
    setForecast(null)

    let result: Trip
    try {
      result = await planTrip(params)
    } catch (err) {
      if (id !== requestId.current) return
      setStatus('error')
      toast.error("Couldn't plan the trip", {
        id: 'plan-trip',
        description: (err instanceof Error && err.message) || 'Something went wrong',
      })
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
      if (id !== requestId.current) return
      console.error('Forecast grid failed', err)
      toast.warning('Forecast heatmap unavailable', {
        id: 'forecast-grid',
        description: 'Routes and checkpoint risks are still valid. Try planning again to load the heatmap.',
      })
    } finally {
      if (id === requestId.current) setForecastLoading(false)
    }
  }, [])

  return { trip, status, forecast, forecastLoading, plan }
}

import { useCallback, useRef, useState } from 'react'
import { getCorridorForecast, planTrip } from '../api/client'
import { renderFrames } from '../lib/heatmap'

/**
 * Plans a trip, then loads the corridor forecast and pre-renders every
 * heatmap frame so scrubbing the slider is just an image swap.
 */
export default function useTripPlanner() {
  const [trip, setTrip] = useState(null)
  const [status, setStatus] = useState('idle') // idle | loading | success | error
  const [error, setError] = useState(null)
  const [forecast, setForecast] = useState(null) // { bounds, hours, frames: dataURL[] }
  const [forecastLoading, setForecastLoading] = useState(false)
  const requestId = useRef(0)

  const plan = useCallback(async (params) => {
    const id = ++requestId.current
    setStatus('loading')
    setError(null)
    setForecast(null)

    let result
    try {
      result = await planTrip(params)
    } catch (err) {
      if (id !== requestId.current) return
      setStatus('error')
      setError(err.message || 'Something went wrong')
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

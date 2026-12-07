import { useCallback, useMemo, useState } from 'react'
import useTripPlanner from './hooks/useTripPlanner'
import TripForm from './components/TripForm'
import RouteList from './components/RouteList'
import MapView from './components/MapView'
import ForecastSlider from './components/ForecastSlider'
import RiskLegend from './components/RiskLegend'
import CheckpointPanel from './components/CheckpointPanel'
import { formatLoad } from './lib/format'
import type { PlanTripParams } from './types'
import type { HeatmapLayer } from './components/MapView'
import type { TripWindow } from './components/ForecastSlider'

const HOUR_MS = 3600_000

function EmptyState() {
  return (
    <div className="pointer-events-none absolute inset-0 z-[500] grid place-items-center p-6">
      <div className="max-w-sm rounded-2xl bg-white/95 p-6 text-center shadow-xl ring-1 ring-slate-200 backdrop-blur">
        <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-sky-50 text-2xl">🚚</div>
        <h2 className="font-semibold text-slate-900">Plan a weather-safe trip</h2>
        <p className="mt-1 text-sm text-slate-500">
          Enter your origin, destination, departure time and load. We'll compare 3 routes against the forecast at each checkpoint.
        </p>
      </div>
    </div>
  )
}

export default function App() {
  const { trip, status, error, forecast, forecastLoading, plan } = useTripPlanner()
  const [selection, setSelection] = useState<{ tripId: string | null; routeId: string | null }>({ tripId: null, routeId: null })
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null)
  const [forecastHour, setForecastHour] = useState(0)
  const [heatmapVisible, setHeatmapVisible] = useState(true)

  // Default to the recommended route whenever a new trip arrives
  const selectedRouteId = (trip && selection.tripId === trip.tripId ? selection.routeId : trip?.recommendedRouteId) ?? undefined
  const selectedRoute = trip?.routes.find((r) => r.id === selectedRouteId)
  const focusedCheckpoint = selectedRoute?.checkpoints.find((c) => c.index === focusedIndex) ?? null

  const handlePlan = useCallback(
    async (params: PlanTripParams) => {
      setFocusedIndex(null)
      await plan(params)
      // Start the slider at departure time
      const offset = Math.round((new Date(params.departureTime).getTime() - new Date().setMinutes(0, 0, 0)) / HOUR_MS)
      setForecastHour(Math.max(0, Math.min(48, offset)))
    },
    [plan],
  )

  const selectRoute = useCallback(
    (routeId: string) => {
      setSelection({ tripId: trip?.tripId ?? null, routeId })
      setFocusedIndex(null)
    },
    [trip],
  )

  const heatmap = useMemo((): HeatmapLayer | null => {
    if (!forecast || !heatmapVisible) return null
    return { url: forecast.frames[forecastHour], bounds: forecast.bounds }
  }, [forecast, forecastHour, heatmapVisible])

  const forecastStart = forecast?.forecastStart ?? trip?.forecastStart
  const sliderTime = forecastStart ? new Date(forecastStart).getTime() + forecastHour * HOUR_MS : null
  const tripWindow: TripWindow | undefined = selectedRoute && {
    start: new Date(selectedRoute.departureTime).getTime(),
    end: new Date(selectedRoute.arrivalTime).getTime(),
  }

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <aside className="flex shrink-0 flex-col border-slate-200 bg-white lg:h-full lg:w-[380px] lg:border-r">
        <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div className="grid size-9 place-items-center rounded-lg bg-sky-700 text-white">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 15a4 4 0 0 0 4 4h9a5 5 0 1 0-.1-9.999 5.002 5.002 0 1 0-9.78 2.096A4.001 4.001 0 0 0 3 15Z" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-base leading-tight font-semibold text-slate-900">Weather-Aware Routing</h1>
            <p className="text-xs text-slate-500">Safest route for your load and departure</p>
          </div>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <TripForm onSubmit={handlePlan} loading={status === 'loading'} />

          {status === 'error' && (
            <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
              {error}
            </div>
          )}

          {trip && status !== 'error' && (
            <div className={`space-y-3 transition-opacity ${status === 'loading' ? 'opacity-50' : ''}`}>
              <div className="flex items-baseline justify-between border-t border-slate-100 pt-4">
                <h2 className="text-sm font-semibold text-slate-900">Route options</h2>
                <span className="text-xs text-slate-500">
                  {formatLoad(trip.loadLb)} · every {trip.intervalMiles} mi
                </span>
              </div>
              <RouteList trip={trip} selectedRouteId={selectedRouteId} onSelect={selectRoute} />
            </div>
          )}
        </div>
      </aside>

      <main className="flex min-h-[70vh] flex-1 flex-col lg:min-h-0">
        <div className="relative min-h-0 flex-1">
          <MapView
            trip={trip}
            selectedRouteId={selectedRouteId}
            onSelectRoute={selectRoute}
            heatmap={heatmap}
            focusedCheckpoint={focusedCheckpoint}
            sliderTime={sliderTime}
          />

          {!trip && status !== 'loading' && <EmptyState />}

          <div className="absolute top-3 right-3 z-[500]">
            <RiskLegend />
          </div>

          {trip && (
            <div className="absolute inset-x-3 bottom-3 z-[500] flex justify-center lg:right-16">
              <ForecastSlider
                hour={forecastHour}
                maxHour={forecast?.hours ?? 48}
                onChange={setForecastHour}
                forecastStart={forecastStart ?? trip.forecastStart}
                tripWindow={tripWindow}
                loading={forecastLoading || !forecast}
                visible={heatmapVisible}
                onToggleVisible={() => setHeatmapVisible((v) => !v)}
              />
            </div>
          )}
        </div>

        {selectedRoute && <CheckpointPanel key={selectedRoute.id} route={selectedRoute} focusedIndex={focusedIndex} onFocus={setFocusedIndex} />}
      </main>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { wakeServer } from './api/client'
import useTripPlanner from './hooks/use-trip-planner'
import TripForm from './components/trip-form'
import RouteList from './components/route-list'
import RouteListSkeleton from './components/route-list-skeleton'
import MapView from './components/map-view'
import MapLoadingOverlay from './components/map-loading-overlay'
import EmptyState from './components/empty-state'
import ForecastSlider from './components/forecast-slider'
import RiskLegend from './components/risk-legend'
import CheckpointPanel from './components/checkpoint-panel'
import CheckpointPanelSkeleton from './components/checkpoint-panel-skeleton'
import ErrorBoundary from './components/error-boundary'
import Skeleton from './components/ui/skeleton'
import { formatLoad } from './lib/format'
import type { HeatmapLayer, PlanTripParams, TripWindow } from './models'

const HOUR_MS = 3600_000

const App = () => {
  const { trip, status, forecast, forecastLoading, plan, loadForecast } = useTripPlanner()
  const planning = status === 'loading'

  // Start booting a sleeping server while the user fills in the form
  useEffect(() => wakeServer(), [])
  const [selection, setSelection] = useState<{ tripId: string | null; routeId: string | null }>({ tripId: null, routeId: null })
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null)
  const [forecastHour, setForecastHour] = useState(0)
  // Off by default: each heatmap costs dozens of weather API calls
  const [heatmapVisible, setHeatmapVisible] = useState(false)

  // Default to the recommended route whenever a new trip arrives
  const selectedRouteId = (trip && selection.tripId === trip.tripId ? selection.routeId : trip?.recommendedRouteId) ?? undefined
  const selectedRoute = trip?.routes.find((r) => r.id === selectedRouteId)
  const focusedCheckpoint = selectedRoute?.checkpoints.find((c) => c.index === focusedIndex) ?? null

  const handlePlan = useCallback(
    async (params: PlanTripParams) => {
      setFocusedIndex(null)
      const planned = await plan(params)
      if (!planned) return
      // Start the slider at departure time
      const offset = Math.round((new Date(params.departureTime).getTime() - new Date().setMinutes(0, 0, 0)) / HOUR_MS)
      setForecastHour(Math.max(0, Math.min(48, offset)))
      if (heatmapVisible) loadForecast(planned.tripId)
    },
    [plan, loadForecast, heatmapVisible],
  )

  const toggleHeatmap = useCallback(() => {
    const next = !heatmapVisible
    setHeatmapVisible(next)
    if (next && trip) loadForecast(trip.tripId)
  }, [heatmapVisible, trip, loadForecast])

  const selectRoute = useCallback(
    (routeId: string) => {
      setSelection({ tripId: trip?.tripId ?? null, routeId })
      setFocusedIndex(null)
    },
    [trip],
  )

  const heatmap = useMemo((): HeatmapLayer | null => {
    if (!forecast || !heatmapVisible || forecast.tripId !== trip?.tripId) return null
    return { url: forecast.frames[forecastHour], bounds: forecast.bounds }
  }, [forecast, forecastHour, heatmapVisible, trip])

  const forecastStart = (forecast?.tripId === trip?.tripId ? forecast?.forecastStart : undefined) ?? trip?.forecastStart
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
          <TripForm onSubmit={handlePlan} loading={planning} />

          {planning ? (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between border-t border-slate-100 pt-4">
                <h2 className="text-sm font-semibold text-slate-900">Route options</h2>
                <Skeleton className="h-3 w-28" />
              </div>
              <RouteListSkeleton />
            </div>
          ) : (
            trip && (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between border-t border-slate-100 pt-4">
                  <h2 className="text-sm font-semibold text-slate-900">Route options</h2>
                  <span className="text-xs text-slate-500">
                    {formatLoad(trip.loadLb)} · every {trip.intervalMiles} mi
                  </span>
                </div>
                <ErrorBoundary key={trip.tripId} name="The route list">
                  <RouteList trip={trip} selectedRouteId={selectedRouteId} onSelect={selectRoute} />
                </ErrorBoundary>
              </div>
            )
          )}
        </div>
      </aside>

      <main className="flex min-h-[70vh] flex-1 flex-col lg:min-h-0">
        <div className="relative min-h-0 flex-1">
          <ErrorBoundary name="The map">
            <MapView
              trip={trip}
              selectedRouteId={selectedRouteId}
              onSelectRoute={selectRoute}
              heatmap={heatmap}
              focusedCheckpoint={focusedCheckpoint}
              sliderTime={sliderTime}
            />
          </ErrorBoundary>

          {!trip && !planning && <EmptyState />}
          {planning && <MapLoadingOverlay />}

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
                loading={forecastLoading}
                visible={heatmapVisible}
                onToggleVisible={toggleHeatmap}
              />
            </div>
          )}
        </div>

        {planning ? (
          <CheckpointPanelSkeleton />
        ) : (
          selectedRoute && (
            <ErrorBoundary key={selectedRoute.id} name="The checkpoint table">
              <CheckpointPanel route={selectedRoute} focusedIndex={focusedIndex} onFocus={setFocusedIndex} />
            </ErrorBoundary>
          )
        )}
      </main>
    </div>
  )
}

export default App

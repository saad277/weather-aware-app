import { memo, useEffect, useMemo } from 'react'
import { CircleMarker, ImageOverlay, MapContainer, Pane, Polyline, Popup, TileLayer, Tooltip, ZoomControl, useMap } from 'react-leaflet'
import { cumulativeMiles, pointAtMile } from '../lib/geo'
import { riskInfo } from '../lib/risk'
import { formatEta } from '../lib/format'
import RiskBadge from './RiskBadge'
import type { LatLngBoundsLiteral, LatLngTuple, LeafletEventHandlerFnMap } from 'leaflet'
import type { Checkpoint, Place, Route, Trip } from '../types'

const US_CENTER: LatLngTuple = [39.5, -97]
// Muted, keyless basemap so the heatmap and risk colours stand out
const TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'
const TILE_ATTRIBUTION = 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'

function FitToTrip({ trip }: { trip: Trip }) {
  const map = useMap()
  useEffect(() => {
    if (!trip) return
    const points = trip.routes.flatMap((r) => r.geometry)
    // Leave room for the legend (top) and forecast slider (bottom)
    map.fitBounds(points, { paddingTopLeft: [40, 70], paddingBottomRight: [40, 150], animate: true })
  }, [trip, map])
  return null
}

function FlyToCheckpoint({ checkpoint }: { checkpoint: Checkpoint | null }) {
  const map = useMap()
  useEffect(() => {
    if (checkpoint) map.flyTo([checkpoint.lat, checkpoint.lng], Math.max(map.getZoom(), 8), { duration: 0.6 })
  }, [checkpoint, map])
  return null
}

function CheckpointPopup({ cp, routeName }: { cp: Checkpoint; routeName: string }) {
  const w = cp.weather
  return (
    <div className="min-w-44 space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-slate-900">
          {routeName} · #{cp.index}
        </span>
        <RiskBadge level={cp.risk} size="xs" />
      </div>
      <p className="!m-0 text-xs text-slate-500">
        Mile {cp.mile} · ETA {formatEta(cp.eta)}
      </p>
      <dl className="grid grid-cols-3 gap-1 text-center text-xs">
        {(
          [
          ['Wind', `${w.windMph} mph`, cp.factors.wind],
          ['Rain', `${w.rainInHr} in/h`, cp.factors.rain],
          ['Snow', `${w.snowInHr} in/h`, cp.factors.snow],
          ] as const
        ).map(([label, value, level]) => (
          <div key={label} className="rounded bg-slate-50 px-1 py-1">
            <dt className="text-[10px] text-slate-400 uppercase">{label}</dt>
            <dd className="font-semibold" style={{ color: riskInfo(level).color }}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {cp.beyondForecast && <p className="!m-0 text-[11px] text-amber-700">Beyond 48h forecast — using last available hour.</p>}
    </div>
  )
}

/** Routes and checkpoints. Memoised so slider changes don't redraw vectors. */
interface RouteLayersProps {
  trip: Trip
  selectedRouteId: string | undefined
  onSelectRoute: (routeId: string) => void
  focusedCheckpoint: Checkpoint | null
}

const RouteLayers = memo(function RouteLayers({ trip, selectedRouteId, onSelectRoute, focusedCheckpoint }: RouteLayersProps) {
  const ordered = [...trip.routes].sort((a, b) => Number(a.id === selectedRouteId) - Number(b.id === selectedRouteId))

  return (
    <>
      {ordered.map((route) => {
        const selected = route.id === selectedRouteId
        const handlers: LeafletEventHandlerFnMap = { click: () => onSelectRoute(route.id) }
        return (
          // Pane props are fixed at creation, so selection gets its own pane
          <Pane key={`${route.id}-${selected}`} name={`route-${route.id}-${selected ? 'selected' : 'base'}`} style={{ zIndex: selected ? 460 : 420 }}>
            {selected && <Polyline positions={route.geometry} pathOptions={{ color: '#fff', weight: 9, opacity: 1 }} interactive={false} />}
            <Polyline
              positions={route.geometry}
              eventHandlers={handlers}
              pathOptions={{
                color: selected ? '#0369a1' : '#64748b',
                weight: selected ? 5 : 4,
                opacity: selected ? 1 : 0.55,
                dashArray: selected ? undefined : '6 8',
              }}
            >
              <Tooltip sticky>
                {route.name} · {route.label}
              </Tooltip>
            </Polyline>
            {route.checkpoints.map((cp) => (
              <CircleMarker
                key={cp.index}
                center={[cp.lat, cp.lng]}
                radius={selected ? 6 : 4}
                eventHandlers={selected ? undefined : handlers}
                pathOptions={{
                  color: '#fff',
                  weight: selected ? 2 : 1,
                  fillColor: riskInfo(cp.risk).color,
                  fillOpacity: selected ? 1 : 0.7,
                }}
              >
                {selected && (
                  <Popup>
                    <CheckpointPopup cp={cp} routeName={route.name} />
                  </Popup>
                )}
              </CircleMarker>
            ))}
          </Pane>
        )
      })}

      {focusedCheckpoint && (
        <Pane name="focus" style={{ zIndex: 470 }}>
          <CircleMarker
            center={[focusedCheckpoint.lat, focusedCheckpoint.lng]}
            radius={13}
            interactive={false}
            pathOptions={{ color: '#0369a1', weight: 3, fill: false }}
          />
        </Pane>
      )}

      <Pane name="endpoints" style={{ zIndex: 480 }}>
        {(
          [
            [trip.origin, 'A', '#0f172a'],
            [trip.destination, 'B', '#0369a1'],
          ] as [Place, string, string][]
        ).map(([place, letter, color]) => (
          <CircleMarker key={letter} center={[place.lat, place.lng]} radius={9} pathOptions={{ color: '#fff', weight: 3, fillColor: color, fillOpacity: 1 }}>
            <Tooltip permanent direction="top" offset={[0, -10]} className="!font-semibold">
              {letter} · {place.name}
            </Tooltip>
          </CircleMarker>
        ))}
      </Pane>
    </>
  )
})

/** Where the truck would be on the selected route at the slider's hour. */
function TruckMarker({ route, time }: { route: Route; time: number }) {
  const cum = useMemo(() => cumulativeMiles(route.geometry), [route])
  const dep = new Date(route.departureTime).getTime()
  const arr = new Date(route.arrivalTime).getTime()
  if (time < dep || time > arr) return null
  const progress = (time - dep) / (arr - dep)
  const pos = pointAtMile(route.geometry, cum, progress * cum[cum.length - 1])
  return (
    <Pane name="truck" style={{ zIndex: 490 }}>
      <CircleMarker center={pos} radius={8} interactive={false} pathOptions={{ color: '#0f172a', weight: 3, fillColor: '#fbbf24', fillOpacity: 1 }}>
        <Tooltip permanent direction="right" offset={[10, 0]}>
          🚚 {Math.round(progress * route.distanceMiles)} mi
        </Tooltip>
      </CircleMarker>
    </Pane>
  )
}

export interface HeatmapLayer {
  url: string
  bounds: LatLngBoundsLiteral
}

interface MapViewProps {
  trip: Trip | null
  selectedRouteId: string | undefined
  onSelectRoute: (routeId: string) => void
  heatmap: HeatmapLayer | null
  focusedCheckpoint: Checkpoint | null
  sliderTime: number | null
}

export default function MapView({ trip, selectedRouteId, onSelectRoute, heatmap, focusedCheckpoint, sliderTime }: MapViewProps) {
  const selectedRoute = trip?.routes.find((r) => r.id === selectedRouteId)

  return (
    <MapContainer center={US_CENTER} zoom={4} preferCanvas zoomControl={false} className="h-full w-full bg-slate-200">
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={16} />
      <ZoomControl position="bottomright" />

      {heatmap && (
        <Pane name="heatmap" style={{ zIndex: 350 }}>
          <ImageOverlay url={heatmap.url} bounds={heatmap.bounds} opacity={0.9} className="heatmap-overlay" />
        </Pane>
      )}

      {trip && (
        <>
          <FitToTrip trip={trip} />
          <RouteLayers trip={trip} selectedRouteId={selectedRouteId} onSelectRoute={onSelectRoute} focusedCheckpoint={focusedCheckpoint} />
          {selectedRoute && sliderTime != null && <TruckMarker route={selectedRoute} time={sliderTime} />}
          <FlyToCheckpoint checkpoint={focusedCheckpoint} />
        </>
      )}
    </MapContainer>
  )
}


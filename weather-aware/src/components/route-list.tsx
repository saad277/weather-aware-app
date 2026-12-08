import { RISK_LEVELS } from '../lib/risk'
import { formatDuration, formatEta, formatMiles } from '../lib/format'
import RiskBadge from './risk-badge'
import type { Route, RouteSummary, Trip } from '../models'

const MILE_KEYS: (keyof RouteSummary)[] = ['lowMiles', 'moderateMiles', 'highMiles', 'severeMiles', 'noTravelMiles']

const RiskMilesBar = ({ summary }: { summary: RouteSummary }) => {
  const total = MILE_KEYS.reduce((sum, k) => sum + summary[k], 0) || 1
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
      {MILE_KEYS.map((k, i) =>
        summary[k] > 0 ? (
          <div
            key={k}
            title={`${RISK_LEVELS[i].label}: ${formatMiles(summary[k])}`}
            style={{ width: `${(summary[k] / total) * 100}%`, backgroundColor: RISK_LEVELS[i].color }}
          />
        ) : null,
      )}
    </div>
  )
}

interface StatProps {
  label: string
  value: string | number
  /** Tailwind text colour class */
  emphasis?: string
}

const Stat = ({ label, value, emphasis }: StatProps) => {
  return (
    <div>
      <dt className="text-[11px] tracking-wide text-slate-400 uppercase">{label}</dt>
      <dd className={`text-sm font-semibold tabular-nums ${emphasis ?? 'text-slate-800'}`}>{value}</dd>
    </div>
  )
}

interface RouteCardProps {
  route: Route
  selected: boolean
  recommended: boolean
  onSelect: (routeId: string) => void
}

const RouteCard = ({ route, selected, recommended, onSelect }: RouteCardProps) => {
  const s = route.summary
  return (
    <button
      type="button"
      onClick={() => onSelect(route.id)}
      aria-pressed={selected}
      className={`w-full rounded-xl border bg-white p-3.5 text-left transition ${
        selected ? 'border-sky-600 shadow-md ring-1 ring-sky-600' : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-900">{route.name}</span>
            {recommended && (
              <span className="rounded-full bg-sky-700 px-2 py-0.5 text-[11px] font-semibold text-white">Recommended</span>
            )}
          </div>
          <p className="text-xs text-slate-500">{route.label}</p>
        </div>
        <RiskBadge level={s.maxRisk} size="xs" />
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Time" value={formatDuration(route.durationMinutes)} />
        <Stat label="Distance" value={formatMiles(route.distanceMiles)} />
        <Stat label="Arrive" value={formatEta(route.arrivalTime)} />
      </dl>

      <div className="mt-3 space-y-1.5">
        <RiskMilesBar summary={s} />
        <dl className="grid grid-cols-3 gap-2">
          <Stat label="Severe+ mi" value={s.severeMiles + s.noTravelMiles} emphasis={s.severeMiles + s.noTravelMiles > 0 ? 'text-red-600' : undefined} />
          <Stat label="High mi" value={s.highMiles} emphasis={s.highMiles > 0 ? 'text-orange-600' : undefined} />
          <Stat label="Avg risk" value={s.avgRisk.toFixed(2)} />
        </dl>
      </div>

      {s.noTravelMiles > 0 && (
        <p className="mt-2.5 rounded-md bg-purple-50 px-2 py-1 text-xs font-medium text-purple-800">
          ⚠ {formatMiles(s.noTravelMiles)} in No Travel conditions
        </p>
      )}
    </button>
  )
}

interface RouteListProps {
  trip: Trip
  selectedRouteId: string | undefined
  onSelect: (routeId: string) => void
}

const RouteList = ({ trip, selectedRouteId, onSelect }: RouteListProps) => {
  const routes = [...trip.routes].sort((a, b) => a.rank - b.rank)
  return (
    <div className="space-y-3">
      <div
        className={`rounded-xl p-3 text-sm ${trip.noSafeRoute ? 'bg-purple-50 text-purple-900 ring-1 ring-purple-200' : 'bg-sky-50 text-sky-900 ring-1 ring-sky-200'}`}
      >
        <p className="font-semibold">{trip.noSafeRoute ? 'No route is fully safe' : 'Recommendation'}</p>
        <p className="mt-0.5 text-xs leading-relaxed">
          {trip.noSafeRoute
            ? 'Every option crosses No Travel conditions. Consider a later departure or a lighter load.'
            : trip.recommendationReason}
        </p>
      </div>
      {routes.map((r) => (
        <RouteCard key={r.id} route={r} selected={r.id === selectedRouteId} recommended={r.id === trip.recommendedRouteId} onSelect={onSelect} />
      ))}
      <p className="px-1 text-[11px] leading-relaxed text-slate-400">
        Ranked by fewest No Travel / Severe miles, then High miles, average risk, and travel time.
      </p>
    </div>
  )
}

export default RouteList

import { useState } from 'react'
import { riskInfo } from '../lib/risk'
import { formatDuration, formatEta, formatMiles } from '../lib/format'
import RiskBadge from './risk-badge'
import type { Route } from '../models'

interface ValueProps {
  value: number
  unit: string
  level: number
}

const Value = ({ value, unit, level }: ValueProps) => {
  return (
    <span className="tabular-nums" style={level > 0 ? { color: riskInfo(level).color, fontWeight: 600 } : undefined}>
      {value}
      <span className="ml-0.5 text-[10px] font-normal text-slate-400">{unit}</span>
    </span>
  )
}

interface CheckpointPanelProps {
  route: Route
  focusedIndex: number | null
  onFocus: (index: number | null) => void
}

const CheckpointPanel = ({ route, focusedIndex, onFocus }: CheckpointPanelProps) => {
  const [collapsed, setCollapsed] = useState(false)

  return (
    <section className={`flex flex-col border-t border-slate-200 bg-white transition-[height] duration-200 ${collapsed ? 'h-11' : 'h-64'}`}>
      <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="text-sm font-semibold text-slate-900">{route.name} checkpoints</h2>
          <span className="truncate text-xs text-slate-500">
            {route.checkpoints.length} stops · {formatMiles(route.distanceMiles)} · {formatDuration(route.durationMinutes)}
          </span>
        </div>
        <button type="button" onClick={() => setCollapsed((c) => !c)} className="text-xs font-medium text-sky-700 hover:underline">
          {collapsed ? 'Show' : 'Hide'}
        </button>
      </header>

      {!collapsed && (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-left text-[11px] tracking-wide text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Mile</th>
                <th className="px-3 py-2 font-medium">ETA</th>
                <th className="px-3 py-2 font-medium">Wind</th>
                <th className="px-3 py-2 font-medium">Rain</th>
                <th className="px-3 py-2 font-medium">Snow</th>
                <th className="px-3 py-2 font-medium">Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {route.checkpoints.map((cp) => (
                <tr
                  key={cp.index}
                  onClick={() => onFocus(cp.index === focusedIndex ? null : cp.index)}
                  className={`cursor-pointer transition-colors ${cp.index === focusedIndex ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
                >
                  <td className="px-4 py-1.5 text-slate-400 tabular-nums">{cp.index}</td>
                  <td className="px-3 py-1.5 tabular-nums">{cp.mile}</td>
                  <td className="px-3 py-1.5 whitespace-nowrap text-slate-600">
                    {formatEta(cp.eta)}
                    {cp.beyondForecast && (
                      <span title="Beyond the 48h forecast window" className="ml-1 text-amber-600">
                        *
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    <Value value={cp.weather.windMph} unit="mph" level={cp.factors.wind} />
                  </td>
                  <td className="px-3 py-1.5">
                    <Value value={cp.weather.rainInHr} unit="in/h" level={cp.factors.rain} />
                  </td>
                  <td className="px-3 py-1.5">
                    <Value value={cp.weather.snowInHr} unit="in/h" level={cp.factors.snow} />
                  </td>
                  <td className="px-3 py-1.5">
                    <RiskBadge level={cp.risk} size="xs" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default CheckpointPanel

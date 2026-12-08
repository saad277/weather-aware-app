import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import Skeleton from './ui/skeleton'
import Spinner from './ui/spinner'
import type { TripWindow } from '../models'

const HOUR_MS = 3600_000
const timeFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })

interface ForecastSliderProps {
  hour: number
  maxHour: number
  onChange: Dispatch<SetStateAction<number>>
  forecastStart: string
  tripWindow: TripWindow | undefined
  loading: boolean
  visible: boolean
  onToggleVisible: () => void
}

const ForecastSlider = ({
  hour,
  maxHour,
  onChange,
  forecastStart,
  tripWindow,
  loading,
  visible,
  onToggleVisible,
}: ForecastSliderProps) => {
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => onChange((h) => (h >= maxHour ? 0 : h + 1)), 350)
    return () => clearInterval(id)
  }, [playing, maxHour, onChange])

  const start = new Date(forecastStart).getTime()
  const pct = (h: number) => `${(Math.min(maxHour, Math.max(0, h)) / maxHour) * 100}%`
  const windowStart = tripWindow ? (tripWindow.start - start) / HOUR_MS : 0
  const windowEnd = tripWindow ? (tripWindow.end - start) / HOUR_MS : 0
  const showWindow = !!tripWindow && windowEnd > 0 && windowStart < maxHour

  return (
    <div className="w-full max-w-2xl rounded-2xl bg-white/95 p-3 shadow-lg ring-1 ring-slate-200 backdrop-blur">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          disabled={loading}
          aria-label={playing ? 'Pause forecast animation' : 'Play forecast animation'}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-sky-700 text-white shadow hover:bg-sky-800 disabled:opacity-50"
        >
          {playing ? (
            <svg viewBox="0 0 20 20" fill="currentColor" className="size-4">
              <path d="M5.75 3a.75.75 0 0 0-.75.75v12.5c0 .41.34.75.75.75h1.5a.75.75 0 0 0 .75-.75V3.75A.75.75 0 0 0 7.25 3h-1.5Zm7 0a.75.75 0 0 0-.75.75v12.5c0 .41.34.75.75.75h1.5a.75.75 0 0 0 .75-.75V3.75a.75.75 0 0 0-.75-.75h-1.5Z" />
            </svg>
          ) : (
            <svg viewBox="0 0 20 20" fill="currentColor" className="ml-0.5 size-4">
              <path d="M6.3 2.84A1.5 1.5 0 0 0 4 4.11v11.78a1.5 1.5 0 0 0 2.3 1.27l9.34-5.89a1.5 1.5 0 0 0 0-2.54L6.3 2.84Z" />
            </svg>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800">
              Forecast {hour === 0 ? 'now' : `+${hour}h`}
              <span className="ml-1.5 font-normal text-slate-500">{timeFmt.format(start + hour * HOUR_MS)}</span>
            </span>
            {loading ? (
              <span className="flex items-center gap-1.5 text-slate-400" role="status">
                <Spinner className="size-3 border-slate-200 border-t-sky-600" />
                Loading forecast…
              </span>
            ) : (
              <label className="flex cursor-pointer items-center gap-1.5 text-slate-500 select-none">
                <input type="checkbox" checked={visible} onChange={onToggleVisible} className="accent-sky-700" />
                Heatmap
              </label>
            )}
          </div>

          <div className="relative">
            {loading ? (
              <Skeleton className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full" />
            ) : (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-slate-200" />
            )}
            {showWindow && (
              <div
                className="pointer-events-none absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-amber-400"
                style={{ left: pct(windowStart), right: `calc(100% - ${pct(windowEnd)})` }}
                title="Selected route driving window"
              />
            )}
            <input
              type="range"
              min={0}
              max={maxHour}
              step={1}
              value={hour}
              disabled={loading}
              onChange={(e) => {
                setPlaying(false)
                onChange(Number(e.target.value))
              }}
              aria-label="Forecast hour"
              className="forecast-range relative"
            />
          </div>

          <div className="mt-1 flex justify-between text-[10px] text-slate-400 tabular-nums">
            {[0, 12, 24, 36, 48].map((h) => (
              <span key={h}>{h}h</span>
            ))}
          </div>
        </div>
      </div>
      {showWindow && (
        <p className="mt-1 pl-12 text-[11px] text-slate-500">
          <span className="mr-1 inline-block h-2 w-4 rounded-full bg-amber-400 align-middle" />
          Selected route on the road · 🚚 shows truck position at this hour
        </p>
      )}
    </div>
  )
}

export default ForecastSlider

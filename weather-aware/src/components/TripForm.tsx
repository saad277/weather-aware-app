import { useState, type FormEvent, type ReactNode } from 'react'
import { nextHourLocalInput } from '../lib/format'
import PlaceInput, { type PlaceValue } from './PlaceInput'
import type { CheckpointInterval, PlanTripParams } from '../types'

const INTERVALS: CheckpointInterval[] = [10, 25, 50]
const LOAD_PRESETS = [20000, 35000, 45000]

const DEFAULT_ORIGIN: PlaceValue = { text: 'Denver, Colorado, US', place: { name: 'Denver, Colorado, US', lat: 39.73924, lng: -104.98486 } }
const DEFAULT_DESTINATION: PlaceValue = { text: 'Chicago, Illinois, US', place: { name: 'Chicago, Illinois, US', lat: 41.87556, lng: -87.62442 } }

const inputClass =
  'block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-sky-600 focus:outline-none disabled:bg-slate-50'

interface FieldProps {
  label: string
  htmlFor?: string
  hint?: string
  children: ReactNode
}

function Field({ label, htmlFor, children, hint }: FieldProps) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-slate-600">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  )
}

interface TripFormProps {
  onSubmit: (params: PlanTripParams) => void
  loading: boolean
}

export default function TripForm({ onSubmit, loading }: TripFormProps) {
  const [origin, setOrigin] = useState(DEFAULT_ORIGIN)
  const [destination, setDestination] = useState(DEFAULT_DESTINATION)
  const [departure, setDeparture] = useState(nextHourLocalInput)
  // Kept as the raw input string while typing; converted on submit
  const [loadLb, setLoadLb] = useState<number | string>(38000)
  const [intervalMiles, setIntervalMiles] = useState<CheckpointInterval>(25)

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    onSubmit({
      // A picked suggestion carries coordinates; otherwise the server looks up the text
      origin: origin.place ?? origin.text,
      destination: destination.place ?? destination.text,
      departureTime: new Date(departure).toISOString(),
      loadLb: Number(loadLb),
      intervalMiles,
    })
  }

  function swap() {
    setOrigin(destination)
    setDestination(origin)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="relative space-y-3">
        <Field label="Origin" htmlFor="origin">
          <PlaceInput id="origin" value={origin} onChange={setOrigin} placeholder="City or address" className={inputClass} />
        </Field>
        <Field label="Destination" htmlFor="destination">
          <PlaceInput id="destination" value={destination} onChange={setDestination} placeholder="City or address" className={inputClass} />
        </Field>
        <button
          type="button"
          onClick={swap}
          title="Swap origin and destination"
          className="absolute top-[47px] right-9 z-20 grid size-7 place-items-center rounded-full bg-white text-slate-500 shadow ring-1 ring-slate-200 hover:text-sky-700"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-4">
            <path fillRule="evenodd" d="M2.24 6.8a.75.75 0 0 0 1.06-.04l1.95-2.1v8.59a.75.75 0 0 0 1.5 0V4.66l1.95 2.1a.75.75 0 1 0 1.1-1.02l-3.25-3.5a.75.75 0 0 0-1.1 0L2.2 5.74a.75.75 0 0 0 .04 1.06Zm8 6.4a.75.75 0 0 0-.04 1.06l3.25 3.5a.75.75 0 0 0 1.1 0l3.25-3.5a.75.75 0 1 0-1.1-1.02l-1.95 2.1V6.75a.75.75 0 0 0-1.5 0v8.59l-1.95-2.1a.75.75 0 0 0-1.06-.04Z" clipRule="evenodd" />
          </svg>
        </button>
      </div>

      <Field label="Departure" htmlFor="departure">
        <input id="departure" type="datetime-local" required value={departure} onChange={(e) => setDeparture(e.target.value)} className={inputClass} />
      </Field>

      <Field label="Load weight (lb)" htmlFor="load" hint="Over 30,000 lb: 45+ mph wind is No Travel. Over 40,000 lb: 35+ mph is Severe.">
        <input id="load" type="number" required min={0} max={80000} step={500} value={loadLb} onChange={(e) => setLoadLb(e.target.value)} className={inputClass} />
        <div className="mt-2 flex gap-1.5">
          {LOAD_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setLoadLb(p)}
              className={`rounded-md px-2 py-0.5 text-xs ring-1 transition ${Number(loadLb) === p ? 'bg-sky-50 text-sky-700 ring-sky-300' : 'text-slate-500 ring-slate-200 hover:bg-slate-50'}`}
            >
              {p / 1000}k
            </button>
          ))}
        </div>
      </Field>

      <Field label="Weather checkpoint every">
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
          {INTERVALS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setIntervalMiles(n)}
              aria-pressed={intervalMiles === n}
              className={`rounded-md py-1.5 text-sm font-medium transition ${intervalMiles === n ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              {n} mi
            </button>
          ))}
        </div>
      </Field>

      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-wait disabled:opacity-70"
      >
        {loading && <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
        {loading ? 'Planning routes…' : 'Find safest route'}
      </button>
    </form>
  )
}

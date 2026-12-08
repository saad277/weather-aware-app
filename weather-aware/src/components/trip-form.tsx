import type { ReactNode } from 'react'
import { Controller, useForm, useWatch, type Validate } from 'react-hook-form'
import { nextHourLocalInput } from '../lib/format'
import PlaceInput from './place-input'
import Spinner from './ui/spinner'
import type { CheckpointInterval, PlaceValue, PlanTripParams, TripFormValues } from '../models'

const INTERVALS: CheckpointInterval[] = [10, 25, 50]
const LOAD_PRESETS = [20000, 35000, 45000]
const MAX_LOAD_LB = 80000

const DEFAULT_VALUES: Omit<TripFormValues, 'departure'> = {
  origin: { text: 'Denver, Colorado, US', place: { name: 'Denver, Colorado, US', lat: 39.73924, lng: -104.98486 } },
  destination: { text: 'Chicago, Illinois, US', place: { name: 'Chicago, Illinois, US', lat: 41.87556, lng: -87.62442 } },
  loadLb: 38000,
  intervalMiles: 25,
}

const inputClass =
  'block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-sky-600 focus:outline-none disabled:bg-slate-50 aria-invalid:ring-red-400 aria-invalid:focus:ring-red-500'

const requirePlace =
  (label: string): Validate<PlaceValue, TripFormValues> =>
  (v) =>
    v.text.trim().length > 0 || `Enter ${label}`

interface FieldProps {
  label: string
  htmlFor?: string
  hint?: string
  error?: string
  children: ReactNode
}

const Field = ({ label, htmlFor, children, hint, error }: FieldProps) => {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-slate-600">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>
      )}
    </div>
  )
}

interface TripFormProps {
  onSubmit: (params: PlanTripParams) => void | Promise<void>
  loading: boolean
}

const TripForm = ({ onSubmit, loading }: TripFormProps) => {
  const {
    control,
    register,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<TripFormValues>({
    mode: 'onTouched',
    defaultValues: { ...DEFAULT_VALUES, departure: nextHourLocalInput() },
  })
  const loadLb = useWatch({ control, name: 'loadLb' })

  const submit = handleSubmit((values) =>
    onSubmit({
      // A picked suggestion carries coordinates; otherwise the server looks up the text
      origin: values.origin.place ?? values.origin.text.trim(),
      destination: values.destination.place ?? values.destination.text.trim(),
      departureTime: new Date(values.departure).toISOString(),
      loadLb: values.loadLb,
      intervalMiles: values.intervalMiles,
    }),
  )

  function swap() {
    const { origin, destination } = getValues()
    setValue('origin', destination, { shouldValidate: !!errors.origin || !!errors.destination })
    setValue('destination', origin, { shouldValidate: !!errors.origin || !!errors.destination })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="space-y-3">
        <Field label="Origin" htmlFor="origin" error={errors.origin?.message}>
          <Controller
            name="origin"
            control={control}
            rules={{ validate: requirePlace('an origin') }}
            render={({ field, fieldState }) => (
              <PlaceInput id="origin" {...field} invalid={fieldState.invalid} placeholder="City or address" className={inputClass} />
            )}
          />
        </Field>
        <div className="relative">
          <button
            type="button"
            onClick={swap}
            title="Swap origin and destination"
            className="absolute -top-[21px] right-9 z-20 grid size-7 place-items-center rounded-full bg-white text-slate-500 shadow ring-1 ring-slate-200 hover:text-sky-700"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="size-4">
              <path fillRule="evenodd" d="M2.24 6.8a.75.75 0 0 0 1.06-.04l1.95-2.1v8.59a.75.75 0 0 0 1.5 0V4.66l1.95 2.1a.75.75 0 1 0 1.1-1.02l-3.25-3.5a.75.75 0 0 0-1.1 0L2.2 5.74a.75.75 0 0 0 .04 1.06Zm8 6.4a.75.75 0 0 0-.04 1.06l3.25 3.5a.75.75 0 0 0 1.1 0l3.25-3.5a.75.75 0 1 0-1.1-1.02l-1.95 2.1V6.75a.75.75 0 0 0-1.5 0v8.59l-1.95-2.1a.75.75 0 0 0-1.06-.04Z" clipRule="evenodd" />
            </svg>
          </button>
          <Field label="Destination" htmlFor="destination" error={errors.destination?.message}>
            <Controller
              name="destination"
              control={control}
              rules={{ validate: requirePlace('a destination') }}
              render={({ field, fieldState }) => (
                <PlaceInput id="destination" {...field} invalid={fieldState.invalid} placeholder="City or address" className={inputClass} />
              )}
            />
          </Field>
        </div>
      </div>

      <Field label="Departure" htmlFor="departure" error={errors.departure?.message}>
        <input
          id="departure"
          type="datetime-local"
          aria-invalid={!!errors.departure || undefined}
          {...register('departure', {
            required: 'Choose a departure time',
            validate: (v) => !Number.isNaN(new Date(v).getTime()) || 'Enter a valid date and time',
          })}
          className={inputClass}
        />
      </Field>

      <Field
        label="Load weight (lb)"
        htmlFor="load"
        error={errors.loadLb?.message}
        hint="Over 30,000 lb: 45+ mph wind is No Travel. Over 40,000 lb: 35+ mph is Severe."
      >
        <input
          id="load"
          type="number"
          min={0}
          max={MAX_LOAD_LB}
          step={500}
          aria-invalid={!!errors.loadLb || undefined}
          {...register('loadLb', {
            valueAsNumber: true,
            validate: (v) => Number.isFinite(v) || 'Enter the load weight',
            min: { value: 0, message: 'Load cannot be negative' },
            max: { value: MAX_LOAD_LB, message: `Load cannot exceed ${MAX_LOAD_LB.toLocaleString()} lb` },
          })}
          className={inputClass}
        />
        <div className="mt-2 flex gap-1.5">
          {LOAD_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setValue('loadLb', p, { shouldValidate: true, shouldDirty: true })}
              className={`rounded-md px-2 py-0.5 text-xs ring-1 transition ${loadLb === p ? 'bg-sky-50 text-sky-700 ring-sky-300' : 'text-slate-500 ring-slate-200 hover:bg-slate-50'}`}
            >
              {p / 1000}k
            </button>
          ))}
        </div>
      </Field>

      <Field label="Weather checkpoint every">
        <Controller
          name="intervalMiles"
          control={control}
          render={({ field }) => (
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              {INTERVALS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => field.onChange(n)}
                  aria-pressed={field.value === n}
                  className={`rounded-md py-1.5 text-sm font-medium transition ${field.value === n ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  {n} mi
                </button>
              ))}
            </div>
          )}
        />
      </Field>

      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-wait disabled:opacity-70"
      >
        {loading && <Spinner className="size-4 border-white/40 border-t-white" />}
        {loading ? 'Planning routes…' : 'Find safest route'}
      </button>
    </form>
  )
}

export default TripForm

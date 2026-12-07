import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { searchPlaces } from '../api/client'
import type { Place } from '../types'

const DEBOUNCE_MS = 250

/**
 * Search-as-you-type place picker.
 * Typing clears `place`; picking a suggestion sets both.
 */
export interface PlaceValue {
  text: string
  place: Place | null
}

interface PlaceInputProps {
  id: string
  value: PlaceValue
  onChange: (value: PlaceValue) => void
  placeholder?: string
  className?: string
}

export default function PlaceInput({ id, value, onChange, placeholder, className }: PlaceInputProps) {
  const [results, setResults] = useState<Place[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listId = useId()
  const blurTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const query = value.place ? '' : value.text.trim()

  useEffect(() => {
    if (query.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        setResults(await searchPlaces(query, controller.signal))
        setError(null)
        setActive(-1)
      } catch (err) {
        if (!(err instanceof Error)) setError(String(err))
        else if (err.name !== 'AbortError') setError(err.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const showList = open && query.length >= 2 && (results.length > 0 || !!error || !loading)

  function pick(place: Place) {
    onChange({ text: place.name, place })
    setOpen(false)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!showList || results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % results.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i <= 0 ? results.length - 1 : i - 1))
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault()
      pick(results[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        required
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        value={value.text}
        placeholder={placeholder}
        onChange={(e) => {
          onChange({ text: e.target.value, place: null })
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 120)
        }}
        onKeyDown={onKeyDown}
        className={`${className} pr-8`}
      />
      <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2">
        {loading ? (
          <span className="block size-3.5 animate-spin rounded-full border-2 border-slate-200 border-t-sky-600" />
        ) : value.place ? (
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-4 text-sky-600" aria-label="Location selected">
            <path fillRule="evenodd" d="m9.69 18.933.003.001C9.89 19.02 10 19 10 19s.11.02.308-.066l.002-.001.006-.003.018-.008a5.741 5.741 0 0 0 .281-.14c.186-.096.446-.24.757-.433.62-.384 1.445-.966 2.274-1.765C15.302 14.988 17 12.493 17 9A7 7 0 1 0 3 9c0 3.492 1.698 5.988 3.355 7.584a13.731 13.731 0 0 0 2.273 1.765 11.842 11.842 0 0 0 .976.544l.062.029.018.008.006.003ZM10 11.25a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5Z" clipRule="evenodd" />
          </svg>
        ) : null}
      </span>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          onMouseDown={() => clearTimeout(blurTimer.current)}
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg bg-white py-1 text-sm shadow-lg ring-1 ring-slate-200"
        >
          {error && <li className="px-3 py-2 text-red-700">{error}</li>}
          {!error && results.length === 0 && <li className="px-3 py-2 text-slate-400">No matches</li>}
          {results.map((place, i) => (
            <li
              key={`${place.name}-${place.lat}-${place.lng}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(place)}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 ${i === active ? 'bg-sky-50 text-sky-900' : 'text-slate-700'}`}
            >
              {place.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

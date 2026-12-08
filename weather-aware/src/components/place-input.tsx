import { useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { toast } from 'sonner'
import { searchPlaces } from '../api/places'
import useDebouncedValue from '../hooks/use-debounced-value'
import Skeleton from './ui/skeleton'
import Spinner from './ui/spinner'
import type { Place, PlaceValue } from '../models'

const DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 2

interface SearchResult {
  query: string
  results: Place[]
}

const EMPTY_RESULT: SearchResult = { query: '', results: [] }

interface PlaceInputProps {
  id: string
  value: PlaceValue
  onChange: (value: PlaceValue) => void
  onBlur?: () => void
  ref?: Ref<HTMLInputElement>
  name?: string
  invalid?: boolean
  placeholder?: string
  className?: string
}

/** Search-as-you-type place picker. */
const PlaceInput = ({ id, value, onChange, onBlur, ref, name, invalid, placeholder, className }: PlaceInputProps) => {
  const [search, setSearch] = useState<SearchResult>(EMPTY_RESULT)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const blurTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const query = value.place ? '' : value.text.trim()
  const debouncedQuery = useDebouncedValue(query, DEBOUNCE_MS)

  // Only hit the API once typing has paused
  useEffect(() => {
    if (debouncedQuery.length < MIN_QUERY_LENGTH) return
    const controller = new AbortController()
    searchPlaces(debouncedQuery, controller.signal)
      .then((results) => {
        setSearch({ query: debouncedQuery, results })
        setActive(-1)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setSearch({ query: debouncedQuery, results: [] })
        setActive(-1)
        // One toast per input, replaced on repeat failures instead of stacking
        toast.error('Place search failed', { id: `place-search-${id}`, description: err instanceof Error ? err.message : String(err) })
      })
    return () => controller.abort()
  }, [debouncedQuery, id])

  const searchable = query.length >= MIN_QUERY_LENGTH
  // Waiting on the debounce or the request for the text currently typed
  const searching = searchable && search.query !== query
  const results = search.results
  const showList = open && searchable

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
        ref={ref}
        id={id}
        name={name}
        type="text"
        autoComplete="off"
        role="combobox"
        aria-invalid={invalid || undefined}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        value={value.text}
        placeholder={placeholder}
        onChange={(e) => {
          onChange({ text: e.target.value, place: null })
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 120)
          onBlur?.()
        }}
        onKeyDown={onKeyDown}
        className={`${className} pr-8`}
      />
      <span className="pointer-events-none absolute top-1/2 right-2.5 flex -translate-y-1/2">
        {searching ? (
          <Spinner className="size-3.5 border-slate-200 border-t-sky-600" label="Searching places" />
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
          aria-busy={searching}
          onMouseDown={() => clearTimeout(blurTimer.current)}
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg bg-white py-1 text-sm shadow-lg ring-1 ring-slate-200"
        >
          {searching && results.length === 0 ? (
            [0.75, 0.55, 0.65].map((w) => (
              <li key={w} className="px-3 py-2.5">
                <Skeleton className="h-3.5" style={{ width: `${w * 100}%` }} />
              </li>
            ))
          ) : !searching && results.length === 0 ? (
            <li className="px-3 py-2 text-slate-400">No matches</li>
          ) : (
            results.map((place, i) => (
              <li
                key={`${place.name}-${place.lat}-${place.lng}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(place)}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-3 py-2 transition-opacity ${searching ? 'opacity-60' : ''} ${i === active ? 'bg-sky-50 text-sky-900' : 'text-slate-700'}`}
              >
                {place.name}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}

export default PlaceInput

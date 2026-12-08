// HTTP client for the Django API in ../backend.
// VITE_API_BASE_URL defaults to http://localhost:8000/api

import { toast } from 'sonner'

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api').replace(/\/$/, '')

// The free Render instance sleeps after 15 minutes idle and takes up to a
// minute to boot. If a request is slow while the server may be asleep, say so.
const IDLE_SLEEP_MS = 14 * 60_000
const SLOW_REQUEST_MS = 3000
const WAKE_TOAST_ID = 'server-waking'

let lastResponseAt = 0
let wakingRequests = 0

const mayBeAsleep = () => Date.now() - lastResponseAt > IDLE_SLEEP_MS

/** Starts the wake-up timer for one request; call the result when it settles. */
function watchColdStart(): (reachedServer: boolean) => void {
  if (!mayBeAsleep()) return () => {}
  let shown = false
  const timer = setTimeout(() => {
    shown = true
    if (wakingRequests++ === 0) {
      toast.loading('Waking up the server…', {
        id: WAKE_TOAST_ID,
        description: 'It sleeps after 15 minutes without use. The first request can take up to a minute.',
        duration: Infinity,
      })
    }
  }, SLOW_REQUEST_MS)

  return (reachedServer) => {
    clearTimeout(timer)
    if (!shown || --wakingRequests > 0) return
    if (reachedServer) toast.success('Server is ready', { id: WAKE_TOAST_ID, description: undefined, duration: 2500 })
    else toast.dismiss(WAKE_TOAST_ID)
  }
}

interface ErrorBody {
  detail?: string
  error?: string
}

/** JSON request to the API. Throws an Error with the server's message on failure. */
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const settle = watchColdStart()
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    })
  } catch (err) {
    settle(false)
    if (err instanceof Error && err.name === 'AbortError') throw err
    throw new Error('Cannot reach the server. Is the Django API running?', { cause: err })
  }
  lastResponseAt = Date.now()
  settle(true)

  const body: unknown = await res.json().catch(() => ({}))
  if (!res.ok) {
    const { detail, error } = body as ErrorBody
    throw new Error(detail || error || `Request failed (${res.status})`)
  }
  return body as T
}

/**
 * Cheap request (an empty place search returns at once without hitting the
 * geocoder) so the server starts booting while the user fills in the form.
 */
export function wakeServer(): void {
  request('/places/?q=').catch(() => {
    // Real requests report their own errors
  })
}

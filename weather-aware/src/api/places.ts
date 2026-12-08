import { request } from './client'
import type { Place } from '../models'

/** Place suggestions for search-as-you-type. */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const { results } = await request<{ results: Place[] }>(`/places/?q=${encodeURIComponent(query)}`, { signal })
  return results
}

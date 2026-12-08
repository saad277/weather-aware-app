export interface Place {
  name: string
  lat: number
  lng: number
}

/**
 * Value of a search-as-you-type place picker.
 * Typing clears `place`; picking a suggestion sets both.
 */
export interface PlaceValue {
  text: string
  place: Place | null
}

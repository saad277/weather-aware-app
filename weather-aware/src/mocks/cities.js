// Stand-in for the geocoding API until the backend exists.
export const CITIES = [
  { name: 'Albuquerque, NM', lat: 35.0844, lng: -106.6504 },
  { name: 'Atlanta, GA', lat: 33.749, lng: -84.388 },
  { name: 'Chicago, IL', lat: 41.8781, lng: -87.6298 },
  { name: 'Dallas, TX', lat: 32.7767, lng: -96.797 },
  { name: 'Denver, CO', lat: 39.7392, lng: -104.9903 },
  { name: 'Detroit, MI', lat: 42.3314, lng: -83.0458 },
  { name: 'Houston, TX', lat: 29.7604, lng: -95.3698 },
  { name: 'Indianapolis, IN', lat: 39.7684, lng: -86.1581 },
  { name: 'Kansas City, MO', lat: 39.0997, lng: -94.5786 },
  { name: 'Las Vegas, NV', lat: 36.1699, lng: -115.1398 },
  { name: 'Los Angeles, CA', lat: 34.0522, lng: -118.2437 },
  { name: 'Memphis, TN', lat: 35.1495, lng: -90.049 },
  { name: 'Minneapolis, MN', lat: 44.9778, lng: -93.265 },
  { name: 'Nashville, TN', lat: 36.1627, lng: -86.7816 },
  { name: 'New York, NY', lat: 40.7128, lng: -74.006 },
  { name: 'Oklahoma City, OK', lat: 35.4676, lng: -97.5164 },
  { name: 'Omaha, NE', lat: 41.2565, lng: -95.9345 },
  { name: 'Phoenix, AZ', lat: 33.4484, lng: -112.074 },
  { name: 'Salt Lake City, UT', lat: 40.7608, lng: -111.891 },
  { name: 'St. Louis, MO', lat: 38.627, lng: -90.1994 },
]

export function geocode(query) {
  const q = query.trim().toLowerCase()
  if (!q) return null
  return (
    CITIES.find((c) => c.name.toLowerCase() === q) ??
    CITIES.find((c) => c.name.toLowerCase().startsWith(q)) ??
    null
  )
}

// Risk levels, colours and classification rules from the assessment brief.
// The backend will own the authoritative calculation; the UI uses these
// definitions for display and the mock API uses classify* to stay consistent.

export const RISK = {
  LOW: 0,
  MODERATE: 1,
  HIGH: 2,
  SEVERE: 3,
  NO_TRAVEL: 4,
}

export const RISK_LEVELS = [
  { level: RISK.LOW, key: 'low', label: 'Low', color: '#16a34a', badge: 'bg-green-100 text-green-800 ring-green-600/20' },
  { level: RISK.MODERATE, key: 'moderate', label: 'Moderate', color: '#ca8a04', badge: 'bg-yellow-100 text-yellow-800 ring-yellow-600/20' },
  { level: RISK.HIGH, key: 'high', label: 'High', color: '#ea580c', badge: 'bg-orange-100 text-orange-800 ring-orange-600/20' },
  { level: RISK.SEVERE, key: 'severe', label: 'Severe', color: '#dc2626', badge: 'bg-red-100 text-red-800 ring-red-600/20' },
  { level: RISK.NO_TRAVEL, key: 'no_travel', label: 'No Travel', color: '#7e22ce', badge: 'bg-purple-100 text-purple-800 ring-purple-600/20' },
]

export const riskInfo = (level) => RISK_LEVELS[Math.max(0, Math.min(4, level))]

// Thresholds are the lower bound of each band (Moderate, High, Severe).
// No Travel starts at 55 mph for wind and is "> upper bound" for rain/snow.
function band(value, [moderate, high, severe], noTravel, noTravelInclusive) {
  if (noTravelInclusive ? value >= noTravel : value > noTravel) return RISK.NO_TRAVEL
  if (value >= severe) return RISK.SEVERE
  if (value >= high) return RISK.HIGH
  if (value >= moderate) return RISK.MODERATE
  return RISK.LOW
}

export const classifyWind = (mph) => band(mph, [25, 35, 45], 55, true)
export const classifyRain = (inPerHr) => band(inPerHr, [0.1, 0.25, 0.5], 1.0, false)
export const classifySnow = (inPerHr) => band(inPerHr, [0.5, 1.0, 2.0], 3.0, false)

/** Wind risk after applying the load-weight rules. */
export function classifyWindForLoad(mph, loadLb) {
  if (mph >= 55) return RISK.NO_TRAVEL
  if (mph >= 45 && loadLb > 30000) return RISK.NO_TRAVEL
  if (mph >= 35 && mph < 45 && loadLb > 40000) return RISK.SEVERE
  return classifyWind(mph)
}

/** Overall checkpoint risk is the worst of its individual conditions. */
export function classifyWeather({ windMph, rainInHr, snowInHr }, loadLb) {
  return Math.max(
    classifyWindForLoad(windMph, loadLb),
    classifyRain(rainInHr),
    classifySnow(snowInHr),
  )
}

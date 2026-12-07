// Risk levels as returned by the API (0 = Low … 4 = No Travel), with display
// labels and colours. Classification itself happens in the backend.

import type { RiskLevel } from '../types'

export const RISK = {
  LOW: 0,
  MODERATE: 1,
  HIGH: 2,
  SEVERE: 3,
  NO_TRAVEL: 4,
} as const satisfies Record<string, RiskLevel>

export interface RiskInfo {
  level: RiskLevel
  key: string
  label: string
  color: string
  /** Tailwind classes for <RiskBadge> */
  badge: string
}

export const RISK_LEVELS: readonly RiskInfo[] = [
  { level: RISK.LOW, key: 'low', label: 'Low', color: '#16a34a', badge: 'bg-green-100 text-green-800 ring-green-600/20' },
  { level: RISK.MODERATE, key: 'moderate', label: 'Moderate', color: '#ca8a04', badge: 'bg-yellow-100 text-yellow-800 ring-yellow-600/20' },
  { level: RISK.HIGH, key: 'high', label: 'High', color: '#ea580c', badge: 'bg-orange-100 text-orange-800 ring-orange-600/20' },
  { level: RISK.SEVERE, key: 'severe', label: 'Severe', color: '#dc2626', badge: 'bg-red-100 text-red-800 ring-red-600/20' },
  { level: RISK.NO_TRAVEL, key: 'no_travel', label: 'No Travel', color: '#7e22ce', badge: 'bg-purple-100 text-purple-800 ring-purple-600/20' },
]

export const riskInfo = (level: number): RiskInfo => RISK_LEVELS[Math.max(0, Math.min(4, level))]

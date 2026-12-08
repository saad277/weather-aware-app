/** 0 = Low … 4 = No Travel */
export type RiskLevel = 0 | 1 | 2 | 3 | 4

export interface RiskFactors {
  wind: RiskLevel
  rain: RiskLevel
  snow: RiskLevel
}

export interface RiskInfo {
  level: RiskLevel
  key: string
  label: string
  color: string
  /** Tailwind classes for <RiskBadge> */
  badge: string
}

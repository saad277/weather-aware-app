import { riskInfo } from '../lib/risk'

export default function RiskBadge({ level, size = 'sm' }) {
  const info = riskInfo(level)
  const sizing = size === 'xs' ? 'px-1.5 py-0 text-[11px]' : 'px-2 py-0.5 text-xs'
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-medium whitespace-nowrap ring-1 ring-inset ${sizing} ${info.badge}`}>
      <span className="size-1.5 rounded-full" style={{ backgroundColor: info.color }} />
      {info.label}
    </span>
  )
}

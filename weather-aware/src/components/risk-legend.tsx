import { useState } from 'react'
import { RISK_LEVELS } from '../lib/risk'

const ROWS: [string, string[]][] = [
  ['Wind (mph)', ['<25', '25–34', '35–44', '45–54', '≥55']],
  ['Rain (in/hr)', ['<0.10', '0.10–0.25', '0.25–0.50', '0.50–1.00', '>1.00']],
  ['Snow (in/hr)', ['<0.5', '0.5–1.0', '1.0–2.0', '2.0–3.0', '>3.0']],
]

const RiskLegend = () => {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-xl bg-white/95 p-2.5 text-xs shadow-lg ring-1 ring-slate-200 backdrop-blur">
      <div className="flex items-center gap-3">
        {RISK_LEVELS.map((r) => (
          <span key={r.key} className="flex items-center gap-1 whitespace-nowrap text-slate-600">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: r.color }} />
            {r.label}
          </span>
        ))}
        <button type="button" onClick={() => setOpen((o) => !o)} className="ml-1 font-medium text-sky-700 hover:underline">
          {open ? 'Hide' : 'Rules'}
        </button>
      </div>

      {open && (
        <div className="mt-2.5 border-t border-slate-100 pt-2">
          <table className="w-full text-[11px] tabular-nums">
            <thead>
              <tr className="text-slate-400">
                <th className="pr-2 text-left font-medium" />
                {RISK_LEVELS.map((r) => (
                  <th key={r.key} className="px-1 font-medium" style={{ color: r.color }}>
                    {r.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-slate-600">
              {ROWS.map(([label, cells]) => (
                <tr key={label}>
                  <td className="pr-2 font-medium whitespace-nowrap text-slate-500">{label}</td>
                  {cells.map((c, i) => (
                    <td key={i} className="px-1 text-center">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="mt-2 space-y-0.5 text-[11px] text-slate-500">
            <li>45–54 mph wind with load over 30,000 lb → No Travel</li>
            <li>35–44 mph wind with load over 40,000 lb → Severe</li>
            <li>Checkpoint risk = worst of wind, rain and snow</li>
          </ul>
        </div>
      )}
    </div>
  )
}

export default RiskLegend

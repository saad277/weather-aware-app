import Skeleton from './ui/skeleton'

const COLUMNS = ['#', 'Mile', 'ETA', 'Wind', 'Rain', 'Snow', 'Risk']
const ROWS = 6

/** Placeholder for <CheckpointPanel> while routes are being planned. */
const CheckpointPanelSkeleton = () => {
  return (
    <section className="flex h-64 flex-col border-t border-slate-200 bg-white" role="status" aria-label="Loading checkpoints">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-slate-100 px-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-3 w-32" />
      </header>
      <div className="min-h-0 flex-1 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-[11px] tracking-wide text-slate-500 uppercase">
            <tr>
              {COLUMNS.map((c, i) => (
                <th key={c} className={`${i === 0 ? 'px-4' : 'px-3'} py-2 font-medium`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.from({ length: ROWS }, (_, r) => (
              <tr key={r}>
                {COLUMNS.map((c, i) => (
                  <td key={c} className={`${i === 0 ? 'px-4' : 'px-3'} py-2`}>
                    <Skeleton className={`h-3.5 ${c === 'ETA' ? 'w-20' : c === 'Risk' ? 'w-12 rounded-full' : i === 0 ? 'w-4' : 'w-10'}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default CheckpointPanelSkeleton

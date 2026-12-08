import Skeleton from './ui/skeleton'

const RouteCardSkeleton = () => {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-3 w-36" />
        </div>
        <Skeleton className="h-4 w-14 rounded-full" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-1">
            <Skeleton className="h-2.5 w-10" />
            <Skeleton className="h-4 w-14" />
          </div>
        ))}
      </div>
      <Skeleton className="mt-3 h-2 w-full rounded-full" />
      <div className="mt-1.5 grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-1">
            <Skeleton className="h-2.5 w-12" />
            <Skeleton className="h-4 w-8" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Placeholder for <RouteList> while routes are being planned. */
const RouteListSkeleton = () => {
  return (
    <div className="space-y-3" role="status" aria-label="Loading route options">
      <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
      </div>
      {[0, 1, 2].map((i) => (
        <RouteCardSkeleton key={i} />
      ))}
    </div>
  )
}

export default RouteListSkeleton

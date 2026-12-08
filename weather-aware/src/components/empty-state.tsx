const EmptyState = () => {
  return (
    <div className="pointer-events-none absolute inset-0 z-[500] grid place-items-center p-6">
      <div className="max-w-sm rounded-2xl bg-white/95 p-6 text-center shadow-xl ring-1 ring-slate-200 backdrop-blur">
        <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-sky-50 text-2xl">🚚</div>
        <h2 className="font-semibold text-slate-900">Plan a weather-safe trip</h2>
        <p className="mt-1 text-sm text-slate-500">
          Enter your origin, destination, departure time and load. We'll compare 3 routes against the forecast at each checkpoint.
        </p>
      </div>
    </div>
  )
}

export default EmptyState

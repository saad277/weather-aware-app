import Spinner from './ui/spinner'

/** Dims the map and shows progress while routes are being planned. */
const MapLoadingOverlay = () => {
  return (
    <div className="absolute inset-0 z-[600] grid place-items-center bg-white/40 backdrop-blur-[1px]">
      <div role="status" className="flex items-center gap-3 rounded-full bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-lg ring-1 ring-slate-200">
        <Spinner className="size-4 border-slate-200 border-t-sky-600" />
        Scoring routes against the forecast…
      </div>
    </div>
  )
}

export default MapLoadingOverlay

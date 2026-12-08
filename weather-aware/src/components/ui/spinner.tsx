interface SpinnerProps {
  /** Tailwind size + colour classes, e.g. "size-4 border-white/40 border-t-white" */
  className?: string
  label?: string
}

const Spinner = ({ className = 'size-4 border-slate-200 border-t-sky-600', label }: SpinnerProps) => {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`inline-block shrink-0 animate-spin rounded-full border-2 ${className}`}
    />
  )
}

export default Spinner

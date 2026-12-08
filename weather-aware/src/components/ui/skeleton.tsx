import type { CSSProperties } from 'react'

interface SkeletonProps {
  className?: string
  style?: CSSProperties
}

/** Pulsing grey placeholder block. Size it with Tailwind classes. */
const Skeleton = ({ className = '', style }: SkeletonProps) => {
  return <div aria-hidden className={`animate-pulse rounded-md bg-slate-200 ${className}`} style={style} />
}

export default Skeleton

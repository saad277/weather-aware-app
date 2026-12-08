import { Component, type ErrorInfo, type ReactNode } from 'react'
import { toast } from 'sonner'

interface ErrorBoundaryProps {
  children: ReactNode
  /** Shown in the toast, e.g. "The map" */
  name?: string
  /** Rendered in place of the crashed tree; receives a reset callback */
  fallback?: (reset: () => void) => ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

/**
 * Catches render errors in its subtree so one broken panel doesn't blank the
 * whole app. Reports the error as a toast and renders a small recovery UI.
 */
export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught render error', error, info.componentStack)
    toast.error(`${this.props.name ?? 'Something'} crashed`, {
      id: `error-boundary-${this.props.name ?? 'app'}`,
      description: error.message || 'Unexpected error',
    })
  }

  reset = () => this.setState({ error: null })

  render() {
    if (!this.state.error) return this.props.children
    if (this.props.fallback) return this.props.fallback(this.reset)
    return <DefaultFallback onRetry={this.reset} />
  }
}

const DefaultFallback = ({ onRetry }: { onRetry: () => void }) => {
  return (
    <div className="grid h-full w-full place-items-center p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="grid size-12 place-items-center rounded-full bg-slate-100 text-2xl">⚠️</div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-sky-800"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50"
          >
            Reload page
          </button>
        </div>
      </div>
    </div>
  )
}

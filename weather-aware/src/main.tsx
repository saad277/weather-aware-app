import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import './index.css'
import App from './app.tsx'
import ErrorBoundary from './components/error-boundary.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary name="The app">
      <App />
    </ErrorBoundary>
    {/* Outside the boundary so crashes can still be reported */}
    <Toaster position="top-center" richColors closeButton />
  </StrictMode>,
)

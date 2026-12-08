# Weather-Aware Routing: frontend

React + Vite + Tailwind CSS + Leaflet, with react-hook-form for the trip form and sonner for toasts. See the [main README](../README.md) for setup, architecture and the API.

```bash
npm install
npm run dev     # http://localhost:5173, needs the Django API on :8000
npm run lint
npm run build
```

## Conventions

- **File names** are kebab-case: `trip-form.tsx`, `use-trip-planner.ts`.
- **Components** are arrow functions with a default export at the bottom of the file:

  ```tsx
  const RiskBadge = ({ level, size = 'sm' }: RiskBadgeProps) => {
    // ...
  }

  export default RiskBadge
  ```

  `ErrorBoundary` is the one class component, because React only supports error boundaries as classes.
- **Types** shared across files go in `src/models/`, one file per domain, and are imported from `'../models'`. A component's own props type stays in its file.
- **API calls** go in `src/api/` (`places.ts`, `trips.ts`) and use the `request()` helper in `client.ts`.
- **Forms** use react-hook-form. Wrap custom inputs in a `Controller`.
- **Errors** are shown as toasts with `toast.error()` from `sonner`, never inline on the page. Give repeatable toasts an `id` so they replace each other instead of stacking. Field validation messages are the exception: they show under their field.
- **Loading:** use `<Skeleton>` placeholders shaped like the content that is loading, and `<Spinner>` for actions such as buttons.

# Weather-Aware Truck Routing

A React + Django web app that helps a truck driver choose the safest route. Enter an origin, a destination, a departure time and a load weight. The app compares 3 road routes against the hourly forecast at each checkpoint, at the time the truck is expected to reach it, and recommends the route with the least weather risk.

**Live demo:** https://weather-aware-4xk9.onrender.com (hosted on Render's free plan, so the first request after a quiet spell can take 30–60 seconds while the backend wakes up; the app shows a "Waking up the server…" message while it does)

## Features

- **3 real road routes** from OSRM, labelled by their main roads (e.g. "via I 76, I 80").
- **Checkpoints every 10, 25 or 50 miles.** Each one is checked against the forecast for the hour the truck is expected to arrive there, based on road speeds along the route.
- **Risk classification** using the wind, rain and snow thresholds and the load-weight rules (see [Risk rules](#risk-rules)).
- **Recommendation** ranked by fewest No Travel miles, then Severe miles, then High miles, then lowest average risk, then shortest travel time. The app states the reason in plain language.
- **Map** of all routes and colour-coded checkpoints. Click a checkpoint for its wind, rain and snow values and arrival time.
- **Weather heatmap along the trip corridor** with a 0–48 hour forecast slider and play button. It is off by default and loads when you switch it on, because each heatmap costs weather API calls. A truck marker shows where the selected route would be at the chosen hour, with or without the heatmap.
- **Place search as you type** for cities and addresses (Photon / OpenStreetMap), falling back to Open-Meteo's place-name search when Photon is unavailable. Requests wait until typing pauses (300 ms), and stale ones are cancelled.
- **Form validation** with react-hook-form: required places, a valid departure time, and a load between 0 and 80,000 lb.
- **Loading states:** skeletons for route cards, the checkpoint table and place suggestions, plus spinners on the map, the plan button and the forecast slider.
- **Errors as toasts** (sonner) instead of inline messages. Error boundaries around the map, the route list and the checkpoint table keep one crashed panel from blanking the app.

## Architecture

```
React (Vite, Tailwind, Leaflet)            Django + DRF                      Open data APIs
┌──────────────────────────┐   JSON   ┌─────────────────────────────┐
│ Trip form / place search │ ───────► │ /api/places/                │ ───► Photon (place search; Open-Meteo fallback)
│ Route cards, map,        │          │ /api/trips/plan/            │ ───► OSRM (routes)
│ checkpoints table        │ ◄─────── │ /api/trips/{id}/forecast-grid│ ───► Open-Meteo (forecasts; MET Norway fallback)
│ Heatmap + 0–48h slider   │          │ file cache (forecasts, routes, trips)
└──────────────────────────┘          └─────────────────────────────┘
```

None of the three services needs an API key. The backend does all the risk calculations and ranking. The frontend only draws the results.

### How a trip is planned

1. **Places.** If the user picked a suggestion, its coordinates are used as is. Free text is looked up with Photon, taking the top match. If Photon fails, the backend uses the Open-Meteo geocoding API for the next 10 minutes; it finds cities and towns but not street addresses.
2. **Routes.** OSRM is asked for up to 3 alternatives. On long trips it often returns fewer, so the backend fills the gap by routing through a point pushed north or south of the midpoint. That route is kept only if:
   - at least 25% of it runs on different roads from the routes already found, and
   - it takes no more than 1.5× the fastest route's time.

   Routing through a fixed point can make OSRM drive out to it and turn around. Those out-and-back loops are removed, along with the time spent on them.
3. **Checkpoints.** The backend places a checkpoint every N miles along each route, plus one at the destination. Arrival time at each comes from OSRM's per-segment road timings, slowed by 10% for trucks (`TRUCK_DURATION_FACTOR`).
4. **Weather.** Checkpoints are snapped to a 0.25° (~17 mi) grid so nearby ones share a forecast, then fetched from Open-Meteo in batched requests and cached for 90 minutes. Each checkpoint uses the forecast hour nearest its arrival time. If Open-Meteo fails, the backend uses MET Norway instead: until midnight UTC after Open-Meteo's daily limit (HTTP 429), for an hour after its hourly limit, and for 10 minutes after any other error. Both providers share the same forecast cache.
5. **Risk.** Each checkpoint takes the worst of its wind (with load rules), rain and snow levels. Each checkpoint covers the stretch of road since the previous one, and those miles are added up per level for each route.
6. **Ranking.** Routes are sorted by the rules below, and the response explains which rule picked the winner.
7. **Heatmap** (only when the user switches it on). A coarse grid covering the trip corridor, at most 24 cells along its longest side, is computed for hours 0–48. Each cell gets a continuous severity score from 0 to 4. The frontend draws every hour once as a small image and stretches it over the map, so moving the slider only swaps an image.

## Risk rules

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind (mph) | < 25 | 25–34 | 35–44 | 45–54 | ≥ 55 |
| Rain (in/hr) | < 0.10 | 0.10–0.25 | 0.25–0.50 | 0.50–1.00 | > 1.00 |
| Snow (in/hr) | < 0.5 | 0.5–1.0 | 1.0–2.0 | 2.0–3.0 | > 3.0 |

Load rules:
- Wind ≥ 55 mph → No Travel for any load
- Wind 45–54 mph with a load over 30,000 lb → No Travel
- Wind 35–44 mph with a load over 40,000 lb → Severe

Route recommendation, in priority order:
1. Fewest No Travel miles
2. Fewest Severe miles
3. Fewest High miles
4. Lowest average risk
5. Shortest travel time

### Assumptions

- **Boundary values go to the higher level.** The brief's ranges share their endpoints (e.g. 0.25 in/hr rain is in both Moderate and High). Here 0.25 counts as High.
- **No Travel ranks below Severe.** The brief's ranking starts at Severe miles. No Travel is worse, so it is compared first.
- **The worst condition sets the checkpoint's level.** For example, 10 mph wind with 0.3 in/hr rain is High.
- **Average risk** is mile-weighted, on a scale of Low = 0 to No Travel = 4.
- **Rain** includes Open-Meteo's `rain` and `showers`. Snow is Open-Meteo's `snowfall`, requested in inches.
- **MET Norway fallback** has no snowfall field. Precipitation at or below 0.5 °C counts as snow, converted to depth at 7 in of snow per inch of water (Open-Meteo's ratio); anything warmer counts as rain. Wind is converted from m/s to mph and precipitation from mm to inches. After about 60 hours MET Norway forecasts in 6-hour steps, so each step's wind is held and its precipitation is spread evenly over its hours. Snow amounts are therefore less precise than with Open-Meteo.
- **Forecast range.** Departures must be between 1 hour ago and 6 days ahead, to stay within the 7-day forecast window. A checkpoint reached after the forecast ends uses the last available hour and is marked `beyondForecast`.

## Running locally

Requirements: Python 3.12+ and Node 20.19+ (required by Vite 8).

### Backend

```bash
cd backend
python -m venv venv
venv/Scripts/activate        # Windows; on macOS/Linux: source venv/bin/activate
pip install -r requirements.txt

cd app
cp .env.example .env         # then set DJANGO_SECRET_KEY
python manage.py runserver   # http://localhost:8000
```

### Frontend

```bash
cd weather-aware
npm install
npm run dev                  # http://localhost:5173
```

The frontend calls `http://localhost:8000/api` by default.

### Tests

```bash
cd backend/app
python manage.py test trips   # risk rules, ranking, planner, OSRM/Photon/Open-Meteo/MET Norway clients (no network)
```

```bash
cd weather-aware
npm run lint
```

## Deployment (Render)

The app runs on [Render](https://render.com) as two services, defined in [`render.yaml`](render.yaml):

| Service | Type | URL |
|---|---|---|
| `weather-aware` | Static site (Vite build of `weather-aware/`) | https://weather-aware-4xk9.onrender.com |
| `weather-aware-api` | Python web service (Django + gunicorn, `backend/`) | https://weather-aware-api-w2i9.onrender.com |

Every push to `main` redeploys both services. On each deploy the backend installs its requirements, runs `collectstatic` (static files are served by WhiteNoise) and `migrate`, then starts gunicorn.

### Deploying your own copy

1. In the Render Dashboard, choose **New → Blueprint** and select this repository. Render reads `render.yaml` and creates both services. It generates `DJANGO_SECRET_KEY`.
2. Render may add a suffix to a service's URL (e.g. `-w2i9`) if the name is taken. After the first deploy, open each service, note its real URL, and set:

   | Service | Variable | Value |
   |---|---|---|
   | `weather-aware-api` | `DJANGO_ALLOWED_HOSTS` | Backend hostname, no scheme: `weather-aware-api-xxxx.onrender.com` |
   | `weather-aware-api` | `CORS_ALLOWED_ORIGINS` | Frontend URL, no trailing slash: `https://weather-aware-xxxx.onrender.com` |
   | `weather-aware-api` | `HTTP_USER_AGENT` | App name plus contact, for MET Norway: `weather-aware-routing/0.1 (https://weather-aware-xxxx.onrender.com)` |
   | `weather-aware` | `VITE_API_BASE_URL` | Backend URL plus `/api`: `https://weather-aware-api-xxxx.onrender.com/api` |

3. Redeploy the backend. Redeploy the frontend with **Clear build cache & deploy**, because Vite builds `VITE_API_BASE_URL` into the bundle.

### Troubleshooting

- **Backend returns 400 Bad Request:** `DJANGO_ALLOWED_HOSTS` doesn't match the backend's hostname.
- **CORS error in the browser:** check that `CORS_ALLOWED_ORIGINS` exactly matches the frontend URL, and that the frontend build calls the right backend URL. Changing `VITE_API_BASE_URL` has no effect until the frontend is rebuilt.

### Free plan limits

- The backend sleeps after about 15 minutes without traffic and takes 30–60 seconds to wake. The frontend sends a cheap request when it opens so the backend starts waking while you fill in the form. If a request takes over 3 seconds after 14+ minutes without a response, it shows a "Waking up the server…" toast until the backend answers.
- The disk is wiped on every deploy and restart, so the file cache and the SQLite database start empty each time. This only costs extra calls to the outside APIs. Planned trips (and their heatmaps) are lost on restart.

## Configuration

**Backend** (`backend/app/.env`):

| Variable | Default | Purpose |
|---|---|---|
| `DJANGO_SECRET_KEY` | (required) | Django secret key |
| `DJANGO_DEBUG` | `False` | Debug mode |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated host names |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173` | Comma-separated frontend origins |
| `OSRM_URL` | `https://router.project-osrm.org` | OSRM server; use your own for production |
| `OSRM_MIN_INTERVAL_SECONDS` | `1.0` | Minimum gap between OSRM calls |
| `PHOTON_URL` | `https://photon.komoot.io/api/` | Photon geocoder |
| `OPEN_METEO_GEOCODING_URL` | `https://geocoding-api.open-meteo.com/v1/search` | Fallback geocoder (place names only) |
| `OPEN_METEO_URL` | `https://api.open-meteo.com/v1/forecast` | Open-Meteo forecast endpoint |
| `MET_NORWAY_URL` | `https://api.met.no/weatherapi/locationforecast/2.0/compact` | Fallback forecast endpoint (MET Norway) |
| `CACHE_DIR` | `backend/app/.cache` | File cache location |
| `HTTP_USER_AGENT` | `weather-aware-routing/0.1` | Name the app sends to the public APIs. MET Norway requires an app name plus contact, e.g. `weather-aware-routing/0.1 (https://your-site.example)`, and may block generic values, so set this in production |

Fixed settings such as cache lifetimes, forecast hours and the truck speed factor are in [`backend/app/app/settings.py`](backend/app/app/settings.py).

**Frontend** (`weather-aware/.env`):

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:8000/api` | Django API base URL |

## API

### `GET /api/places/?q=springfield`

```json
{ "results": [{ "name": "Springfield, Illinois, US", "lat": 39.799, "lng": -89.6439 }] }
```

### `POST /api/trips/plan/`

```json
{
  "origin": { "name": "Denver, Colorado, US", "lat": 39.73924, "lng": -104.98486 },
  "destination": "Chicago",
  "departureTime": "2026-12-08T14:00:00Z",
  "loadLb": 38000,
  "intervalMiles": 25
}
```

`origin` and `destination` can each be a picked suggestion `{name, lat, lng}` or free text. The response includes:

- `tripId`
- `recommendedRouteId` and `recommendationReason`
- `noSafeRoute`: true when every route has No Travel miles
- `routes`: 3 entries, each with:
  - `geometry` (`[[lat, lng], …]`), `distanceMiles`, `durationMinutes`, `departureTime`, `arrivalTime`
  - `rank`
  - `summary`: miles at each level, `avgRisk`, `maxRisk`
  - `checkpoints`: each with `mile`, `eta`, `weather` (`windMph`, `rainInHr`, `snowInHr`), per-condition `factors` and overall `risk` (0 = Low … 4 = No Travel)

Errors return `{"detail": "..."}`:
- **400**: invalid input, unknown place or no drivable route
- **502**: an outside service failed

### `GET /api/trips/{tripId}/forecast-grid/`

Returns the heatmap grid for the trip corridor, hours 0–48:

- `bounds`, `rows`, `cols`
- `mask`: per cell, 0–1, for fading the corridor edge
- `frames[hour][row * cols + col]`: severity 0–4, or `null` outside the corridor

Cells are 0.5°, 1°, 1.5° or 2° wide depending on trip length, with centres on the same 0.25° lattice that checkpoints snap to, so checkpoints and heatmaps through the same area reuse cached forecasts. Trips stay available for 2 hours.

## Project structure

```
backend/
  requirements.txt
  app/
    app/settings.py              Django settings (API, CORS, cache, service URLs)
    trips/
      views.py, urls.py           API endpoints
      serializers.py              Request validation
      services/
        planner.py                Routes → checkpoints → forecast at arrival time → risk → ranking; heatmap grid
        risk.py                   Thresholds, load rules, severity score, ranking, explanation
        routing.py                OSRM client, alternative-route fill-in, loop removal
        weather.py                Open-Meteo client, MET Norway fallback (batching, coordinate rounding, caching)
        geocoding.py              Photon client, Open-Meteo geocoding fallback
        geo.py                    Distance, interpolation, simplification
      tests/                      Unit and API tests (all outside services faked)
weather-aware/                    React app
  src/
    api/client.ts                 HTTP helper (base URL, JSON, error messages, server wake-up toast)
    api/places.ts, api/trips.ts   Backend endpoint calls
    models/                       Types for API responses and view state, one file per domain
    hooks/use-trip-planner.ts     Plan request, then forecast grid, then draw heatmap frames; errors as toasts
    hooks/use-debounced-value.ts  Debounce for place search
    components/                   trip-form (react-hook-form), place-input, route-list, map-view, forecast-slider,
                                  checkpoint-panel, risk-legend, empty-state, error-boundary,
                                  skeletons and the map loading overlay
    components/ui/                Spinner and Skeleton
    lib/                          Risk levels and colours, heatmap drawing, geometry, formatting
```

## Limits and possible improvements

- **Car routing only.** The public OSRM server has no truck profile, so routes ignore truck restrictions such as low bridges and weight limits. Truck timing is approximated with a speed factor. Switching to Valhalla's `truck` costing with the load weight would fix this.
- **Public servers.** OSRM's demo server is limited to about 1 request per second and has no uptime guarantee. Photon's public instance is fair-use only and can block shared cloud IPs such as Render's (HTTP 403); place search then falls back to Open-Meteo, without street addresses. Production should run its own instances, or use paid plans.
- **Open-Meteo free tier.** About 10,000 location calls a day, counted per IP address. On Render's free plan, outgoing IP addresses are shared with other apps, so the limit can run out early (HTTP 429). To keep usage down, checkpoints snap to a 0.25° (~17 mi) grid, the heatmap uses about 45–55 cells and loads only when switched on, and forecasts are cached for 90 minutes (routes 6 h, places 1 day). When the limit runs out, forecasts come from MET Norway (free, no key, no daily cap, asks for under 20 requests per second). It takes one location per request, so a heatmap served by it makes a few hundred requests (8 at a time) and loads more slowly when nothing is cached. For full precision under heavy use, get an Open-Meteo API key.
- **Shared cache.** The file cache works across worker processes on one machine, but it is lost on every Render deploy or restart. Running on several machines, or keeping the cache across restarts, would need Redis (e.g. Render Key Value) or similar.
- **Wind gusts and visibility** are not part of the brief's rules, so they are not used.

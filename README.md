# Weather-Aware Truck Routing

A React + Django web app that helps a truck driver choose the safest route. Enter an origin, a destination, a departure time and a load weight. The app compares 3 road routes against the hourly forecast at each checkpoint, at the time the truck is expected to reach it, and recommends the route with the least weather risk.

<!-- Live demo: https://… · Walkthrough: https://loom.com/… -->

## Features

- **3 real road routes** from OSRM, labelled by their main roads (e.g. "via I 76, I 80").
- **Checkpoints every 10, 25 or 50 miles.** Each one is checked against the forecast for the hour the truck is expected to arrive there, based on road speeds along the route.
- **Risk classification** using the wind, rain and snow thresholds and the load-weight rules (see [Risk rules](#risk-rules)).
- **Recommendation** ranked by fewest No Travel miles, then Severe miles, then High miles, then lowest average risk, then shortest travel time. The app states the reason in plain language.
- **Map** of all routes and colour-coded checkpoints. Click a checkpoint for its wind, rain and snow values and arrival time.
- **Weather heatmap along the trip corridor** with a 0–48 hour forecast slider and play button. A truck marker shows where the selected route would be at the chosen hour.
- **Place search as you type** for cities and addresses (Photon / OpenStreetMap).

## Architecture

```
React (Vite, Tailwind, Leaflet)            Django + DRF                      Open data APIs
┌──────────────────────────┐   JSON   ┌─────────────────────────────┐
│ Trip form / place search │ ───────► │ /api/places/                │ ───► Photon (place search)
│ Route cards, map,        │          │ /api/trips/plan/            │ ───► OSRM (routes)
│ checkpoints table        │ ◄─────── │ /api/trips/{id}/forecast-grid│ ───► Open-Meteo (forecasts)
│ Heatmap + 0–48h slider   │          │ file cache (forecasts, routes, trips)
└──────────────────────────┘          └─────────────────────────────┘
```

None of the three services needs an API key. The backend does all the risk calculations and ranking. The frontend only draws the results.

### How a trip is planned

1. **Places.** If the user picked a suggestion, its coordinates are used as is. Free text is looked up with Photon, taking the top match.
2. **Routes.** OSRM is asked for up to 3 alternatives. On long trips it often returns fewer, so the backend fills the gap by routing through a point pushed north or south of the midpoint. That route is kept only if:
   - at least 25% of it runs on different roads from the routes already found, and
   - it takes no more than 1.5× the fastest route's time.

   Routing through a fixed point can make OSRM drive out to it and turn around. Those out-and-back loops are removed, along with the time spent on them.
3. **Checkpoints.** The backend places a checkpoint every N miles along each route, plus one at the destination. Arrival time at each comes from OSRM's per-segment road timings, slowed by 10% for trucks (`TRUCK_DURATION_FACTOR`).
4. **Weather.** All checkpoints are fetched from Open-Meteo in batched requests. Each checkpoint uses the forecast hour nearest its arrival time.
5. **Risk.** Each checkpoint takes the worst of its wind (with load rules), rain and snow levels. Each checkpoint covers the stretch of road since the previous one, and those miles are added up per level for each route.
6. **Ranking.** Routes are sorted by the rules below, and the response explains which rule picked the winner.
7. **Heatmap.** A grid covering the trip corridor is computed for hours 0–48. Each cell gets a continuous severity score from 0 to 4. The frontend draws every hour once as a small image and stretches it over the map, so moving the slider only swaps an image.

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

The frontend calls `http://localhost:8000/api` by default. To work on the UI without the backend, set `VITE_USE_MOCK=true` in `weather-aware/.env`. Demo mode uses made-up routes, weather and a 20-city list; the request and response formats match the real API.

### Tests

```bash
cd backend/app
python manage.py test trips   # risk rules, ranking, planner, OSRM/Photon/Open-Meteo clients (no network)
```

```bash
cd weather-aware
npm run lint
```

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
| `OPEN_METEO_URL` | `https://api.open-meteo.com/v1/forecast` | Open-Meteo forecast endpoint |
| `CACHE_DIR` | `backend/app/.cache` | File cache location |
| `HTTP_USER_AGENT` | `weather-aware-routing/0.1` | Name the app sends to the public APIs |

Fixed settings such as cache lifetimes, forecast hours and the truck speed factor are in [`backend/app/app/settings.py`](backend/app/app/settings.py).

**Frontend** (`weather-aware/.env`):

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:8000/api` | Django API base URL |
| `VITE_USE_MOCK` | `false` | `true` uses in-browser demo data |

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

Cells sit on a fixed 0.25°/0.5°/1° lattice, so trips through the same area reuse cached forecasts. Trips stay available for 2 hours.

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
        weather.py                Open-Meteo client (batching, coordinate rounding, caching)
        geocoding.py              Photon client
        geo.py                    Distance, interpolation, simplification
      tests/                      Unit and API tests (all outside services faked)
weather-aware/                    React app
  src/
    api/client.js                 All backend calls
    hooks/useTripPlanner.js       Plan request, then forecast grid, then draw heatmap frames
    components/                   TripForm, PlaceInput, RouteList, MapView, ForecastSlider, CheckpointPanel, RiskLegend
    lib/                          Risk levels and colours, heatmap drawing, geometry, formatting
    mocks/                        Demo-mode stand-in for the API
```

## Limits and possible improvements

- **Car routing only.** The public OSRM server has no truck profile, so routes ignore truck restrictions such as low bridges and weight limits. Truck timing is approximated with a speed factor. Switching to Valhalla's `truck` costing with the load weight would fix this.
- **Public servers.** OSRM's demo server is limited to about 1 request per second and has no uptime guarantee. Photon's public instance is fair-use only. Production should run its own instances, or use paid plans.
- **Open-Meteo free tier.** About 10,000 location calls a day. One long trip with nothing cached uses a few hundred; caching (30 min for forecasts, 6 h for routes, 1 day for places) keeps repeat use cheap.
- **Shared cache.** The file cache works across worker processes on one machine. Running on several machines would need Redis or similar.
- **Wind gusts and visibility** are not part of the brief's rules, so they are not used.

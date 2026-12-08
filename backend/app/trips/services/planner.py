"""Trip planning: routes -> checkpoints -> forecast at ETA -> risk -> ranking.

Response shapes match what the React app consumes (camelCase keys).
"""

import math
import uuid
from datetime import timedelta

from django.conf import settings
from django.core.cache import cache

from . import risk, routing
from .geo import bounding_box, cumulative_miles, haversine_miles, point_at_mile, value_at_mile
from .weather import current_hour, snap

GRID_HOURS = 48
# Each corridor cell is one Open-Meteo call, so keep the grid coarse; the
# frontend smooths it when drawing. Every step puts cell centres on the 0.25°
# lattice that checkpoints snap to, so both share cached forecasts.
GRID_MAX_CELLS = 24  # cells along the longest side
GRID_STEPS_DEG = (0.5, 1.0, 1.5, 2.0)
CORRIDOR_RADIUS_MI = 60
MILES_PER_DEG_LAT = 69.0
TRIP_CACHE_PREFIX = 'trip:v1'


class PlanningError(Exception):
    """The request can't be planned (unknown place, same origin/destination...)."""


class TripNotFound(Exception):
    pass


def _place_text(value):
    return value['name'] if isinstance(value, dict) else value


def _checkpoint_miles(distance, interval):
    """Every `interval` miles, plus the destination."""
    marks = [interval * i for i in range(1, math.ceil(distance / interval))]
    return [*marks, distance]


def _build_route(option, *, departure, interval, load_lb, forecasts, forecast_start):
    geometry = option.geometry
    cum = cumulative_miles(geometry)
    distance = cum[-1]
    duration = timedelta(seconds=option.seconds[-1])

    checkpoints = []
    previous = 0.0
    for index, mile in enumerate(_checkpoint_miles(distance, interval), start=1):
        lat, lng = point_at_mile(geometry, cum, mile)
        # Elapsed time comes from OSRM's per-segment durations, so ETAs reflect road speeds
        eta = departure + timedelta(seconds=value_at_mile(cum, option.seconds, mile))
        weather, beyond = forecasts[snap(lat, lng)].at(eta)
        level = risk.classify(weather, load_lb)
        checkpoints.append(
            {
                'index': index,
                'mile': round(mile, 1),
                'segmentMiles': round(mile - previous, 1),
                'lat': lat,
                'lng': lng,
                'eta': eta.isoformat(),
                'forecastHour': round((eta - forecast_start).total_seconds() / 3600, 1),
                'beyondForecast': beyond,
                'weather': {
                    'windMph': weather.wind_mph,
                    'rainInHr': weather.rain_in_hr,
                    'snowInHr': weather.snow_in_hr,
                },
                'factors': risk.factor_levels(weather, load_lb),
                'risk': level,
            }
        )
        previous = mile

    return {
        'name': option.name,
        'label': option.label,
        'geometry': routing.display_geometry(geometry),
        'distanceMiles': round(distance),
        'durationMinutes': round(duration.total_seconds() / 60),
        'departureTime': departure.isoformat(),
        'arrivalTime': (departure + duration).isoformat(),
        'checkpoints': checkpoints,
        'summary': risk.summarize(checkpoints),
    }


def _checkpoint_points(options, interval):
    points = []
    for option in options:
        cum = cumulative_miles(option.geometry)
        points += [snap(*point_at_mile(option.geometry, cum, m)) for m in _checkpoint_miles(cum[-1], interval)]
    return points


def plan_trip(
    *, origin, destination, departure, load_lb, interval_miles, weather_client, geocoder, get_routes=None
):
    """`origin`/`destination` are free text or a picked suggestion {name, lat, lng}."""
    start = geocoder.resolve(origin)
    end = geocoder.resolve(destination)
    if start is None or end is None:
        missing = _place_text(origin if start is None else destination)
        raise PlanningError(f'Couldn\'t find "{missing}". Try a city name or pick a suggestion.')
    if haversine_miles((start.lat, start.lng), (end.lat, end.lng)) < 1:
        raise PlanningError('Origin and destination must be different places.')

    options = (get_routes or routing.get_route_options)(start, end)
    forecasts = weather_client.hourly_series(_checkpoint_points(options, interval_miles))

    forecast_start = current_hour()
    routes = [
        _build_route(
            o,
            departure=departure,
            interval=interval_miles,
            load_lb=load_lb,
            forecasts=forecasts,
            forecast_start=forecast_start,
        )
        for o in options
    ]
    for i, route in enumerate(routes):
        route['id'] = f'route_{chr(ord("a") + i)}'

    ranked = sorted(routes, key=risk.ranking_key)
    for rank, route in enumerate(ranked, start=1):
        route['rank'] = rank
    best = ranked[0]

    trip_id = uuid.uuid4().hex
    cache.set(
        f'{TRIP_CACHE_PREFIX}:{trip_id}',
        {'geometries': [r['geometry'] for r in routes], 'loadLb': load_lb},
        timeout=settings.TRIP_CACHE_SECONDS,
    )

    return {
        'tripId': trip_id,
        'origin': start.as_dict(),
        'destination': end.as_dict(),
        'departureTime': departure.isoformat(),
        'loadLb': load_lb,
        'intervalMiles': interval_miles,
        'forecastStart': forecast_start.isoformat(),
        'routes': routes,
        'recommendedRouteId': best['id'],
        'recommendationReason': risk.explain(best, ranked[1] if len(ranked) > 1 else None),
        'noSafeRoute': best['summary']['noTravelMiles'] > 0,
    }


def _corridor_grid(geometries):
    """Cells on a fixed lattice (so forecasts cache across trips) covering the routes.

    Returns (bounds, rows, cols, cells) where cells are (row-major index, centre, fade).
    """
    box = bounding_box([p for g in geometries for p in g], pad_deg=1.0)
    lat_span, lng_span = box['north'] - box['south'], box['east'] - box['west']
    step = next((s for s in GRID_STEPS_DEG if max(lat_span, lng_span) / s <= GRID_MAX_CELLS), GRID_STEPS_DEG[-1])

    south, north = math.floor(box['south'] / step) * step, math.ceil(box['north'] / step) * step
    west, east = math.floor(box['west'] / step) * step, math.ceil(box['east'] / step) * step
    rows, cols = round((north - south) / step), round((east - west) / step)

    samples = [p for g in geometries for p in g[::4]]
    half_cell_mi = step * MILES_PER_DEG_LAT / 2
    fade_from = CORRIDOR_RADIUS_MI * 0.6
    fade_to = CORRIDOR_RADIUS_MI + half_cell_mi

    cells = []
    for r in range(rows):
        lat = north - (r + 0.5) * step
        for c in range(cols):
            lng = west + (c + 0.5) * step
            distance = min(haversine_miles((lat, lng), p) for p in samples)
            if distance <= fade_to:
                fade = 1.0 if distance <= fade_from else 1 - (distance - fade_from) / (fade_to - fade_from)
                cells.append((r * cols + c, (round(lat, 4), round(lng, 4)), round(fade, 2)))

    bounds = {'south': south, 'west': west, 'north': north, 'east': east}
    return bounds, rows, cols, cells


def corridor_forecast(trip_id, *, weather_client):
    """Severity (0–4) per corridor cell for hours 0..48; cells outside are null."""
    trip = cache.get(f'{TRIP_CACHE_PREFIX}:{trip_id}')
    if trip is None:
        raise TripNotFound(trip_id)

    bounds, rows, cols, cells = _corridor_grid(trip['geometries'])
    forecasts = weather_client.hourly_series([centre for _, centre, _ in cells])
    start = current_hour()
    load_lb = trip['loadLb']

    mask = [0.0] * (rows * cols)
    frames = [[None] * (rows * cols) for _ in range(GRID_HOURS + 1)]
    for index, centre, fade in cells:
        mask[index] = fade
        series = forecasts[centre]
        for hour, frame in enumerate(frames):
            weather, _ = series.at(start + timedelta(hours=hour))
            frame[index] = round(risk.severity_score(weather, load_lb), 2)

    return {
        'tripId': trip_id,
        'forecastStart': start.isoformat(),
        'hours': GRID_HOURS,
        'bounds': bounds,
        'rows': rows,
        'cols': cols,
        'mask': mask,
        'frames': frames,
    }

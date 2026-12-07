"""Route options from OSRM (http://project-osrm.org/docs/v5.24.0/api/).

OSRM often returns fewer than 3 alternatives on long trips, so missing options
are filled by routing through a via-point pushed sideways from the midpoint
(a northern/southern corridor) and keeping only results that are genuinely
different and not absurdly long.
"""

import logging
import threading
import time
from dataclasses import dataclass

import requests
from django.conf import settings
from django.core.cache import cache

from .geo import cumulative_miles, haversine_miles, simplify

logger = logging.getLogger(__name__)

ROUTE_COUNT = 3
VIA_OFFSETS = (0.18, -0.18, 0.32, -0.32)  # sideways shift, as a fraction of trip length
MAX_DETOUR_RATIO = 1.5  # drop via routes this much longer than the fastest
MIN_DIFFERENT_SHARE = 0.25  # at least this share of a route must be away from the others
SAME_ROAD_MILES = 3.0
CACHE_PREFIX = 'osrm:v2'


class RoutingError(Exception):
    """OSRM failed or returned something unusable."""


class NoRouteFound(RoutingError):
    pass


@dataclass(frozen=True)
class RouteOption:
    name: str
    label: str
    geometry: list  # [(lat, lng), ...] at full resolution
    seconds: list  # cumulative driving time at each vertex, truck-adjusted


class _RateLimiter:
    """Keeps calls to the public OSRM server under its 1 request/second policy."""

    def __init__(self, interval):
        self.interval = interval
        self.lock = threading.Lock()
        self.last = 0.0

    def wait(self):
        with self.lock:
            delay = self.last + self.interval - time.monotonic()
            if delay > 0:
                time.sleep(delay)
            self.last = time.monotonic()


_limiter = _RateLimiter(settings.OSRM_MIN_INTERVAL_SECONDS)


def decode_polyline(encoded, precision=6):
    """Decode a Google encoded polyline into [(lat, lng), ...]."""
    factor = 10**precision
    points, index, lat, lng = [], 0, 0, 0
    while index < len(encoded):
        for axis in (0, 1):
            result = shift = 0
            while True:
                byte = ord(encoded[index]) - 63
                index += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            delta = ~(result >> 1) if result & 1 else result >> 1
            if axis == 0:
                lat += delta
            else:
                lng += delta
        points.append((lat / factor, lng / factor))
    return points


def _summary(route):
    names = [leg.get('summary', '') for leg in route.get('legs', [])]
    roads = list(dict.fromkeys(n.strip() for leg in names for n in leg.split(',') if n.strip()))
    return f"via {', '.join(roads[:3])}" if roads else 'Alternative route'


def _parse(route):
    geometry = decode_polyline(route['geometry'])
    durations = [d for leg in route['legs'] for d in leg['annotation']['duration']]
    if len(durations) != len(geometry) - 1:
        raise RoutingError('OSRM returned mismatched geometry and durations.')
    factor = settings.TRUCK_DURATION_FACTOR
    seconds = [0.0]
    for d in durations:
        seconds.append(seconds[-1] + d * factor)
    return {'geometry': geometry, 'seconds': seconds, 'label': _summary(route)}


class OsrmClient:
    def __init__(self, base_url=None, timeout=None, session=None):
        self.base_url = (base_url or settings.OSRM_URL).rstrip('/')
        self.timeout = timeout or settings.OSRM_REQUEST_TIMEOUT
        self.session = session or requests.Session()
        self.session.headers['User-Agent'] = settings.HTTP_USER_AGENT

    def route(self, waypoints, alternatives=0):
        """Raw routes for [(lat, lng), ...] waypoints, fastest first."""
        coords = ';'.join(f'{lng:.5f},{lat:.5f}' for lat, lng in waypoints)
        params = {
            'alternatives': str(alternatives) if alternatives else 'false',
            'overview': 'full',
            'geometries': 'polyline6',
            'annotations': 'duration',
            'steps': 'true',  # needed for leg summaries (main road names)
        }
        _limiter.wait()
        try:
            response = self.session.get(f'{self.base_url}/route/v1/driving/{coords}', params=params, timeout=self.timeout)
        except requests.RequestException as exc:
            raise RoutingError('Routing service is unreachable.') from exc

        try:
            payload = response.json()
        except ValueError as exc:
            raise RoutingError(f'Routing service error ({response.status_code}).') from exc
        if payload.get('code') == 'NoRoute':
            raise NoRouteFound('No drivable route between these places.')
        if response.status_code != 200 or payload.get('code') != 'Ok':
            logger.warning('OSRM %s: %s', response.status_code, payload.get('message'))
            raise RoutingError(f"Routing service error: {payload.get('message') or response.status_code}")
        return [_parse(r) for r in payload['routes']]


def _is_distinct(candidate, existing):
    """True if enough of the candidate runs away from every existing route."""
    samples = candidate['geometry'][:: max(1, len(candidate['geometry']) // 80)]
    for other in existing:
        others = other['geometry'][:: max(1, len(other['geometry']) // 400)]
        away = sum(1 for p in samples if min(haversine_miles(p, q) for q in others) > SAME_ROAD_MILES)
        if away / len(samples) < MIN_DIFFERENT_SHARE:
            return False
    return True


def _via_point(start, end, offset):
    """Point beside the midpoint of start→end, `offset` × trip length to the left (north when heading east)."""
    (lat1, lng1), (lat2, lng2) = start, end
    d_lat, d_lng = lat2 - lat1, lng2 - lng1
    return ((lat1 + lat2) / 2 + d_lng * offset, (lng1 + lng2) / 2 - d_lat * offset)


def remove_spurs(route, rejoin_miles=0.06, min_loop_miles=1.0):
    """Cut out-and-back detours, e.g. driving to a via point and turning around.

    Finds places where the route comes back within `rejoin_miles` of an earlier
    vertex after more than `min_loop_miles`, and drops everything in between
    (and the time spent on it).
    """
    geometry, seconds = route['geometry'], route['seconds']
    cell = 0.002  # ~0.14 mi buckets for neighbour lookup
    buckets = {}
    for i, (lat, lng) in enumerate(geometry):
        buckets.setdefault((round(lat / cell), round(lng / cell)), []).append(i)

    cum = cumulative_miles(geometry)
    keep_geometry, keep_seconds, removed = [], [], 0.0
    i = 0
    while i < len(geometry):
        lat, lng = geometry[i]
        key = (round(lat / cell), round(lng / cell))
        rejoin = max(
            (
                j
                for dy in (-1, 0, 1)
                for dx in (-1, 0, 1)
                for j in buckets.get((key[0] + dy, key[1] + dx), ())
                if j > i and cum[j] - cum[i] > min_loop_miles and haversine_miles(geometry[i], geometry[j]) <= rejoin_miles
            ),
            default=None,
        )
        keep_geometry.append(geometry[i])
        keep_seconds.append(seconds[i] - removed)
        if rejoin is None:
            i += 1
        else:
            removed += seconds[rejoin] - seconds[i]
            i = rejoin + 1
    return {**route, 'geometry': keep_geometry, 'seconds': keep_seconds}


def get_route_options(origin, destination, client=None):
    """Up to 3 distinct route options between two places, fastest first."""
    start, end = (origin.lat, origin.lng), (destination.lat, destination.lng)
    key = f'{CACHE_PREFIX}:{start[0]:.4f},{start[1]:.4f}:{end[0]:.4f},{end[1]:.4f}'
    routes = cache.get(key)

    if routes is None:
        client = client or OsrmClient()
        routes = client.route([start, end], alternatives=ROUTE_COUNT)[:ROUTE_COUNT]
        fastest = routes[0]['seconds'][-1]
        for offset in VIA_OFFSETS:
            if len(routes) >= ROUTE_COUNT:
                break
            try:
                candidate = remove_spurs(client.route([start, _via_point(start, end, offset), end])[0])
            except NoRouteFound:
                continue  # via point not reachable (e.g. ocean), try the next one
            if candidate['seconds'][-1] <= fastest * MAX_DETOUR_RATIO and _is_distinct(candidate, routes):
                routes.append(candidate)
        cache.set(key, routes, timeout=settings.ROUTE_CACHE_SECONDS)

    return [
        RouteOption(name=f'Route {chr(ord("A") + i)}', label=r['label'], geometry=r['geometry'], seconds=r['seconds'])
        for i, r in enumerate(routes)
    ]


def display_geometry(geometry):
    """Lighter polyline for the map (~100 m tolerance)."""
    return [(round(lat, 5), round(lng, 5)) for lat, lng in simplify(geometry, tolerance_deg=0.001)]


"""Open-Meteo hourly forecast client (https://open-meteo.com/en/docs).

Points are snapped to a small grid so nearby checkpoints share one forecast,
fetched in batches (Open-Meteo accepts comma-separated coordinate lists) and
cached per point, so repeated trips through the same area cost no API calls.
"""

import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone

import requests
from django.conf import settings
from django.core.cache import cache

from .risk import Weather

logger = logging.getLogger(__name__)

HOURLY_VARIABLES = ('wind_speed_10m', 'rain', 'showers', 'snowfall')
BATCH_SIZE = 50
MAX_PARALLEL_REQUESTS = 4
CACHE_PREFIX = 'open-meteo:v1'


class WeatherServiceError(Exception):
    """The forecast provider failed or returned something unusable."""


@dataclass(frozen=True)
class HourlySeries:
    start: int  # unix seconds of the first hour
    wind_mph: tuple
    rain_in_hr: tuple
    snow_in_hr: tuple

    def at(self, when: datetime):
        """Forecast for the hour nearest `when`, clamped to the available range.

        Returns (Weather, beyond_forecast).
        """
        index = round((when.timestamp() - self.start) / 3600)
        beyond = index >= len(self.wind_mph)
        index = min(max(index, 0), len(self.wind_mph) - 1)
        return (
            Weather(
                wind_mph=self.wind_mph[index],
                rain_in_hr=self.rain_in_hr[index],
                snow_in_hr=self.snow_in_hr[index],
            ),
            beyond,
        )


def snap(lat, lng, precision=None):
    """Round a coordinate onto the shared forecast grid."""
    step = precision or settings.WEATHER_SNAP_DEGREES
    return (round(round(lat / step) * step, 4), round(round(lng / step) * step, 4))


def _cache_key(point):
    return f'{CACHE_PREFIX}:{point[0]:.4f}:{point[1]:.4f}'


def _clean(values):
    return tuple(round(v or 0.0, 2) for v in values)


def _parse_location(payload):
    hourly = payload['hourly']
    rain = [(r or 0.0) + (s or 0.0) for r, s in zip(hourly['rain'], hourly['showers'])]
    return HourlySeries(
        start=hourly['time'][0],
        wind_mph=_clean(hourly['wind_speed_10m']),
        rain_in_hr=_clean(rain),
        snow_in_hr=_clean(hourly['snowfall']),
    )


class OpenMeteoClient:
    def __init__(self, base_url=None, forecast_hours=None, timeout=None, session=None):
        self.base_url = base_url or settings.OPEN_METEO_URL
        self.forecast_hours = forecast_hours or settings.WEATHER_FORECAST_HOURS
        self.timeout = timeout or settings.WEATHER_REQUEST_TIMEOUT
        self.session = session or requests.Session()

    def hourly_series(self, points):
        """Forecast series for each snapped point: {(lat, lng): HourlySeries}."""
        wanted = list(dict.fromkeys(points))
        cached = cache.get_many([_cache_key(p) for p in wanted])
        result = {p: cached[_cache_key(p)] for p in wanted if _cache_key(p) in cached}
        missing = [p for p in wanted if p not in result]

        if missing:
            batches = [missing[i : i + BATCH_SIZE] for i in range(0, len(missing), BATCH_SIZE)]
            with ThreadPoolExecutor(max_workers=MAX_PARALLEL_REQUESTS) as pool:
                for batch, series in zip(batches, pool.map(self._fetch_batch, batches)):
                    result.update(zip(batch, series))
            cache.set_many({_cache_key(p): result[p] for p in missing}, timeout=settings.WEATHER_CACHE_SECONDS)

        logger.info('Open-Meteo: %d points, %d cached, %d fetched', len(wanted), len(wanted) - len(missing), len(missing))
        return result

    def _fetch_batch(self, points):
        params = {
            'latitude': ','.join(f'{lat:.4f}' for lat, _ in points),
            'longitude': ','.join(f'{lng:.4f}' for _, lng in points),
            'hourly': ','.join(HOURLY_VARIABLES),
            'wind_speed_unit': 'mph',
            'precipitation_unit': 'inch',  # applies to rain, showers and snowfall
            'timezone': 'GMT',
            'timeformat': 'unixtime',
            'forecast_hours': self.forecast_hours,
        }
        try:
            response = self.session.get(self.base_url, params=params, timeout=self.timeout)
        except requests.RequestException as exc:
            raise WeatherServiceError('Weather service is unreachable.') from exc

        if response.status_code != 200:
            reason = response.json().get('reason', '') if 'json' in response.headers.get('Content-Type', '') else ''
            logger.warning('Open-Meteo %s: %s', response.status_code, reason)
            raise WeatherServiceError(f'Weather service error ({response.status_code}). {reason}'.strip())

        payload = response.json()
        locations = payload if isinstance(payload, list) else [payload]
        if len(locations) != len(points):
            raise WeatherServiceError('Weather service returned an unexpected number of locations.')
        try:
            return [_parse_location(loc) for loc in locations]
        except (KeyError, IndexError, TypeError) as exc:
            raise WeatherServiceError('Weather service returned malformed data.') from exc


def current_hour():
    return datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)

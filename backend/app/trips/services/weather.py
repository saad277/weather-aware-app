"""Hourly forecasts for route checkpoints and the corridor heatmap.

Open-Meteo (https://open-meteo.com/en/docs) is the main provider. Its free tier
is limited per IP, and shared cloud IPs (e.g. Render's) can exhaust it, so
`WeatherClient` falls back to MET Norway (https://api.met.no) when Open-Meteo
fails. Both need no API key.

Points are snapped to a small grid so nearby checkpoints share one forecast,
and each point's series is cached under a provider-neutral key, so repeated
trips through the same area cost no API calls whichever provider served them.
"""

import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import requests
from django.conf import settings
from django.core.cache import cache

from .risk import Weather

logger = logging.getLogger(__name__)

HOURLY_VARIABLES = ('wind_speed_10m', 'rain', 'showers', 'snowfall')
CACHE_PREFIX = 'open-meteo:v1'  # shared by both providers; name kept so existing entries stay valid
OPEN_METEO_DOWN_KEY = 'open-meteo:down'

MPH_PER_MS = 2.23694
MM_PER_INCH = 25.4
SNOW_MAX_TEMP_C = 0.5  # precipitation at or below this is treated as snow
SNOW_TO_WATER_RATIO = 7  # same ratio Open-Meteo uses for its snowfall depth


class WeatherServiceError(Exception):
    """The forecast provider failed or returned something unusable."""

    def __init__(self, message, status=None, reason=''):
        super().__init__(message)
        self.status = status
        self.reason = reason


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


class _CachedForecastClient:
    """Serves cached points and fetches the rest in parallel batches."""

    name = ''
    batch_size = 1
    max_parallel = 4

    def __init__(self, forecast_hours=None, timeout=None, session=None):
        self.forecast_hours = forecast_hours or settings.WEATHER_FORECAST_HOURS
        self.timeout = timeout or settings.WEATHER_REQUEST_TIMEOUT
        self.session = session or requests.Session()

    def _get(self, url, params):
        return self.session.get(url, params=params, headers={'User-Agent': settings.HTTP_USER_AGENT}, timeout=self.timeout)

    def hourly_series(self, points):
        """Forecast series for each snapped point: {(lat, lng): HourlySeries}."""
        wanted = list(dict.fromkeys(points))
        cached = cache.get_many([_cache_key(p) for p in wanted])
        result = {p: cached[_cache_key(p)] for p in wanted if _cache_key(p) in cached}
        missing = [p for p in wanted if p not in result]

        if missing:
            size = self.batch_size
            batches = [missing[i : i + size] for i in range(0, len(missing), size)]
            with ThreadPoolExecutor(max_workers=self.max_parallel) as pool:
                for batch, series in zip(batches, pool.map(self._fetch_batch, batches)):
                    result.update(zip(batch, series))
            cache.set_many({_cache_key(p): result[p] for p in missing}, timeout=settings.WEATHER_CACHE_SECONDS)

        logger.info('%s: %d points, %d cached, %d fetched', self.name, len(wanted), len(wanted) - len(missing), len(missing))
        return result

    def _fetch_batch(self, points):
        raise NotImplementedError


def _parse_open_meteo(payload):
    hourly = payload['hourly']
    rain = [(r or 0.0) + (s or 0.0) for r, s in zip(hourly['rain'], hourly['showers'])]
    return HourlySeries(
        start=hourly['time'][0],
        wind_mph=_clean(hourly['wind_speed_10m']),
        rain_in_hr=_clean(rain),
        snow_in_hr=_clean(hourly['snowfall']),
    )


class OpenMeteoClient(_CachedForecastClient):
    """Open-Meteo accepts comma-separated coordinate lists, but bills each location as one call."""

    name = 'Open-Meteo'
    batch_size = 50

    def __init__(self, base_url=None, **kwargs):
        super().__init__(**kwargs)
        self.base_url = base_url or settings.OPEN_METEO_URL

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
            response = self._get(self.base_url, params)
        except requests.RequestException as exc:
            raise WeatherServiceError('Weather service is unreachable.') from exc

        if response.status_code != 200:
            reason = response.json().get('reason', '') if 'json' in response.headers.get('Content-Type', '') else ''
            logger.warning('Open-Meteo %s: %s', response.status_code, reason)
            raise WeatherServiceError(
                f'Weather service error ({response.status_code}). {reason}'.strip(),
                status=response.status_code,
                reason=reason,
            )

        payload = response.json()
        locations = payload if isinstance(payload, list) else [payload]
        if len(locations) != len(points):
            raise WeatherServiceError('Weather service returned an unexpected number of locations.')
        try:
            return [_parse_open_meteo(loc) for loc in locations]
        except (KeyError, IndexError, TypeError) as exc:
            raise WeatherServiceError('Weather service returned malformed data.') from exc


def _parse_met_norway(payload, forecast_hours):
    """Hourly series from MET Norway's compact format.

    Steps are hourly for the first ~2.5 days, then 6-hourly; a 6-hour step's
    wind is held and its precipitation spread evenly across its hours. There is
    no snowfall field, so precipitation at or below SNOW_MAX_TEMP_C counts as
    snow (converted to depth); otherwise as rain.
    """
    steps = payload['properties']['timeseries']
    times = [int(datetime.fromisoformat(s['time'].replace('Z', '+00:00')).timestamp()) for s in steps]
    wind, rain, snow = [], [], []

    for i, step in enumerate(steps):
        data = step['data']
        instant = data['instant']['details']
        one_hour = data.get('next_1_hours', {}).get('details', {}).get('precipitation_amount')
        six_hours = data.get('next_6_hours', {}).get('details', {}).get('precipitation_amount')

        if i + 1 < len(times):
            span = max(1, round((times[i + 1] - times[i]) / 3600))
        else:
            span = 1 if one_hour is not None else 6
        if span == 1 and one_hour is not None:
            mm_per_hour = one_hour
        elif six_hours is not None:
            mm_per_hour = six_hours / 6
        else:
            mm_per_hour = one_hour or 0.0

        inches = mm_per_hour / MM_PER_INCH
        is_snow = (instant.get('air_temperature') or 0.0) <= SNOW_MAX_TEMP_C
        for _ in range(span):
            wind.append((instant.get('wind_speed') or 0.0) * MPH_PER_MS)
            rain.append(0.0 if is_snow else inches)
            snow.append(inches * SNOW_TO_WATER_RATIO if is_snow else 0.0)
        if len(wind) >= forecast_hours:
            break

    if not wind:
        raise ValueError('empty timeseries')
    return HourlySeries(
        start=times[0],
        wind_mph=_clean(wind[:forecast_hours]),
        rain_in_hr=_clean(rain[:forecast_hours]),
        snow_in_hr=_clean(snow[:forecast_hours]),
    )


class MetNorwayClient(_CachedForecastClient):
    """MET Norway Locationforecast: one point per request, global, no daily cap.

    Their terms ask for an identifying User-Agent (app name and contact, see
    HTTP_USER_AGENT) and at most 20 requests/second.
    """

    name = 'MET Norway'
    max_parallel = 8

    def __init__(self, base_url=None, **kwargs):
        super().__init__(**kwargs)
        self.base_url = base_url or settings.MET_NORWAY_URL

    def _fetch_batch(self, points):
        (lat, lng), = points
        params = {'lat': f'{lat:.4f}', 'lon': f'{lng:.4f}'}
        try:
            response = self._get(self.base_url, params)
        except requests.RequestException as exc:
            raise WeatherServiceError('Weather service is unreachable.') from exc

        # 203 means the API version is deprecated but the data is still valid
        if response.status_code not in (200, 203):
            logger.warning('MET Norway %s: %.200s', response.status_code, response.text)
            raise WeatherServiceError(f'Weather service error ({response.status_code}).', status=response.status_code)
        try:
            return [_parse_met_norway(response.json(), self.forecast_hours)]
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            raise WeatherServiceError('Weather service returned malformed data.') from exc


def _primary_cooldown(exc):
    """How long to skip Open-Meteo after it failed with `exc`."""
    if exc.status == 429:
        reason = exc.reason.lower()
        now = datetime.now(timezone.utc)
        if 'daily' in reason:
            midnight = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
            return max(int((midnight - now).total_seconds()), 60)
        if 'hourly' in reason:
            return 60 * 60
    return settings.WEATHER_FALLBACK_COOLDOWN_SECONDS


class WeatherClient:
    """Open-Meteo first; MET Norway when Open-Meteo fails.

    After a failure Open-Meteo is skipped for a while (until the next UTC day
    when its daily limit is hit) so requests don't keep burning on it.
    """

    def __init__(self, primary=None, fallback=None):
        self.primary = primary or OpenMeteoClient()
        self.fallback = fallback or MetNorwayClient()

    def hourly_series(self, points):
        if not cache.get(OPEN_METEO_DOWN_KEY):
            try:
                return self.primary.hourly_series(points)
            except WeatherServiceError as exc:
                cooldown = _primary_cooldown(exc)
                cache.set(OPEN_METEO_DOWN_KEY, True, timeout=cooldown)
                logger.warning('Open-Meteo unavailable (%s); using MET Norway for %ss', exc, cooldown)
        return self.fallback.hourly_series(points)


def current_hour():
    return datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)

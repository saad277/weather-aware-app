from datetime import datetime, timedelta, timezone
from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from trips.services.weather import MetNorwayClient, OpenMeteoClient, WeatherClient, WeatherServiceError, snap

TEST_CACHE = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}
START = int(datetime(2026, 1, 1, tzinfo=timezone.utc).timestamp())


def location(wind):
    return {
        'hourly': {
            'time': [START, START + 3600, START + 7200],
            'wind_speed_10m': [wind, wind + 1, None],
            'rain': [0.1, 0.0, 0.0],
            'showers': [0.05, None, 0.0],
            'snowfall': [0.0, 0.2, 0.0],
        }
    }


def response(payload, status=200):
    res = mock.Mock(status_code=status, headers={'Content-Type': 'application/json'})
    res.json.return_value = payload
    return res


@override_settings(CACHES=TEST_CACHE)
class OpenMeteoClientTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_parses_batch_and_caches(self):
        session = mock.Mock()
        session.get.return_value = response([location(10), location(30)])
        client = OpenMeteoClient(session=session)
        points = [(40.0, -100.0), (41.0, -99.0)]

        series = client.hourly_series(points)
        self.assertEqual(series[(41.0, -99.0)].wind_mph, (30, 31, 0))
        # Rain includes convective showers; nulls become 0
        self.assertEqual(series[(40.0, -100.0)].rain_in_hr, (0.15, 0.0, 0.0))

        client.hourly_series(points)
        self.assertEqual(session.get.call_count, 1, 'second call should be served from cache')

        params = session.get.call_args.kwargs['params']
        self.assertEqual(params['latitude'], '40.0000,41.0000')
        self.assertEqual(params['wind_speed_unit'], 'mph')
        self.assertEqual(params['precipitation_unit'], 'inch')

    def test_series_picks_nearest_hour_and_flags_beyond_forecast(self):
        session = mock.Mock()
        session.get.return_value = response(location(10))
        series = OpenMeteoClient(session=session).hourly_series([(40.0, -100.0)])[(40.0, -100.0)]
        start = datetime.fromtimestamp(START, timezone.utc)

        weather, beyond = series.at(start + timedelta(minutes=50))
        self.assertEqual((weather.wind_mph, weather.snow_in_hr, beyond), (11, 0.2, False))
        _, beyond = series.at(start + timedelta(hours=5))
        self.assertTrue(beyond)

    def test_error_status_raises(self):
        session = mock.Mock()
        session.get.return_value = response({'error': True, 'reason': 'bad'}, status=400)
        with self.assertRaises(WeatherServiceError):
            OpenMeteoClient(session=session).hourly_series([(40.0, -100.0)])

    def test_snap_rounds_to_grid(self):
        self.assertEqual(snap(39.7392, -104.9903, precision=0.1), (39.7, -105.0))


def met_step(hour, wind_ms, temp_c, one_hour=None, six_hours=None):
    data = {'instant': {'details': {'wind_speed': wind_ms, 'air_temperature': temp_c}}}
    if one_hour is not None:
        data['next_1_hours'] = {'details': {'precipitation_amount': one_hour}}
    if six_hours is not None:
        data['next_6_hours'] = {'details': {'precipitation_amount': six_hours}}
    when = datetime.fromtimestamp(START + hour * 3600, timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    return {'time': when, 'data': data}


def met_payload():
    return {
        'properties': {
            'timeseries': [
                met_step(0, 10.0, 5.0, one_hour=2.54),  # rain
                met_step(1, 5.0, -2.0, one_hour=2.54, six_hours=6.0),  # snow
                met_step(2, 0.0, 3.0, six_hours=15.24),  # 6-hour step to the end
            ]
        }
    }


@override_settings(CACHES=TEST_CACHE)
class MetNorwayClientTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_parses_units_snow_and_six_hour_steps(self):
        session = mock.Mock()
        session.get.return_value = response(met_payload())
        series = MetNorwayClient(session=session).hourly_series([(40.0, -100.0)])[(40.0, -100.0)]

        self.assertEqual(series.start, START)
        self.assertEqual(len(series.wind_mph), 8)  # 1 + 1 + 6 hours
        self.assertEqual(series.wind_mph[:2], (22.37, 11.18))
        self.assertEqual(series.rain_in_hr[:2], (0.1, 0.0))
        self.assertEqual(series.snow_in_hr[:2], (0.0, 0.7))  # 0.1 in water at 7:1
        # 0.6 in over 6 hours spread evenly
        self.assertEqual(series.rain_in_hr[2:], (0.1,) * 6)
        self.assertEqual(session.get.call_args.kwargs['params'], {'lat': '40.0000', 'lon': '-100.0000'})

    def test_error_status_raises(self):
        session = mock.Mock()
        session.get.return_value = response({}, status=403)
        with self.assertRaises(WeatherServiceError):
            MetNorwayClient(session=session).hourly_series([(40.0, -100.0)])


@override_settings(CACHES=TEST_CACHE)
class WeatherClientTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_falls_back_on_daily_limit_and_skips_primary_afterwards(self):
        primary, fallback = mock.Mock(), mock.Mock()
        primary.hourly_series.side_effect = WeatherServiceError(
            'limit', status=429, reason='Daily API request limit exceeded. Please try again tomorrow.'
        )
        fallback.hourly_series.return_value = {'ok': True}
        client = WeatherClient(primary=primary, fallback=fallback)

        self.assertEqual(client.hourly_series([(40.0, -100.0)]), {'ok': True})
        client.hourly_series([(40.0, -100.0)])
        self.assertEqual(primary.hourly_series.call_count, 1, 'primary should be skipped during cooldown')
        self.assertEqual(fallback.hourly_series.call_count, 2)

    def test_uses_primary_when_healthy(self):
        primary, fallback = mock.Mock(), mock.Mock()
        primary.hourly_series.return_value = {'primary': True}
        self.assertEqual(WeatherClient(primary=primary, fallback=fallback).hourly_series([]), {'primary': True})
        fallback.hourly_series.assert_not_called()

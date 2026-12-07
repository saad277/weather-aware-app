from datetime import datetime, timedelta, timezone
from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from trips.services.weather import OpenMeteoClient, WeatherServiceError, snap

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

from datetime import timedelta
from unittest import mock

from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from trips.services.geo import cumulative_miles
from trips.services.geocoding import Place
from trips.services.planner import PlanningError, corridor_forecast, plan_trip
from trips.services.routing import RouteOption
from trips.services.weather import HourlySeries, current_hour

TEST_CACHE = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}


class FakeWeatherClient:
    """Calm everywhere except a windstorm east of -100° longitude."""

    hours = 168

    def __init__(self, storm_wind=50):
        self.storm_wind = storm_wind
        self.requested = []

    def hourly_series(self, points):
        self.requested.extend(points)
        start = int(current_hour().timestamp())
        return {
            p: HourlySeries(
                start=start,
                wind_mph=(self.storm_wind if p[1] > -100 else 10,) * self.hours,
                rain_in_hr=(0.0,) * self.hours,
                snow_in_hr=(0.0,) * self.hours,
            )
            for p in points
        }


PLACES = {
    'Denver, CO': Place('Denver, CO', 39.7392, -104.9903),
    'Chicago, IL': Place('Chicago, IL', 41.8781, -87.6298),
}


class FakeGeocoder:
    def resolve(self, value):
        if isinstance(value, dict):
            return Place(**value)
        return PLACES.get(value)


def straight_routes(origin, destination):
    """Three routes: straight, and bowed north/south, all at 60 mph."""
    options = []
    for i, bow in enumerate((0, 1.5, -1.5)):
        geometry = []
        for step in range(101):
            t = step / 100
            lat = origin.lat + (destination.lat - origin.lat) * t + bow * (1 - (2 * t - 1) ** 2)
            geometry.append((lat, origin.lng + (destination.lng - origin.lng) * t))
        seconds = [m / 60 * 3600 for m in cumulative_miles(geometry)]
        options.append(RouteOption(f'Route {"ABC"[i]}', 'test', geometry, seconds))
    return options


@override_settings(CACHES=TEST_CACHE)
class PlanTripTests(SimpleTestCase):
    def plan(self, **overrides):
        params = {
            'origin': 'Denver, CO',
            'destination': 'Chicago, IL',
            'departure': current_hour() + timedelta(hours=1),
            'load_lb': 35_000,
            'interval_miles': 25,
            'weather_client': FakeWeatherClient(),
            'geocoder': FakeGeocoder(),
            'get_routes': straight_routes,
            **overrides,
        }
        return plan_trip(**params)

    def test_returns_three_ranked_routes_with_checkpoints(self):
        trip = self.plan()
        self.assertEqual(len(trip['routes']), 3)
        self.assertEqual(sorted(r['rank'] for r in trip['routes']), [1, 2, 3])
        for route in trip['routes']:
            checkpoints = route['checkpoints']
            self.assertAlmostEqual(checkpoints[0]['mile'], 25)
            self.assertAlmostEqual(checkpoints[-1]['mile'], route['distanceMiles'], delta=1)
            self.assertAlmostEqual(sum(c['segmentMiles'] for c in checkpoints), route['distanceMiles'], delta=2)

    def test_heavy_load_in_45_mph_wind_is_no_travel(self):
        trip = self.plan(load_lb=35_000, weather_client=FakeWeatherClient(storm_wind=48))
        self.assertTrue(trip['noSafeRoute'])
        light = self.plan(load_lb=20_000, weather_client=FakeWeatherClient(storm_wind=48))
        self.assertFalse(light['noSafeRoute'])

    def test_checkpoint_eta_follows_route_timing(self):
        trip = self.plan(departure=current_hour())
        route = trip['routes'][0]
        etas = [c['eta'] for c in route['checkpoints']]
        self.assertEqual(etas, sorted(etas))
        # 60 mph routes: the checkpoint at mile 150 is reached after 2.5 hours
        sixth = route['checkpoints'][5]
        self.assertEqual(sixth['mile'], 150)
        self.assertAlmostEqual(sixth['forecastHour'], 2.5, places=1)

    def test_picked_suggestion_skips_lookup(self):
        trip = self.plan(origin={'name': 'Somewhere', 'lat': 39.0, 'lng': -104.0})
        self.assertEqual(trip['origin']['name'], 'Somewhere')

    def test_same_place_is_rejected(self):
        with self.assertRaises(PlanningError):
            self.plan(destination='Denver, CO')

    def test_unknown_city_raises(self):
        with self.assertRaises(PlanningError):
            self.plan(origin='Atlantis')

    def test_corridor_forecast_shape(self):
        trip = self.plan()
        grid = corridor_forecast(trip['tripId'], weather_client=FakeWeatherClient())
        cells = grid['rows'] * grid['cols']
        self.assertEqual(len(grid['frames']), 49)
        self.assertTrue(all(len(f) == cells for f in grid['frames']))
        values = [v for v in grid['frames'][0] if v is not None]
        self.assertTrue(values, 'corridor should contain cells')
        self.assertLess(len(values), cells, 'cells far from the routes should be null')


@override_settings(CACHES=TEST_CACHE)
class ApiTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()
        for target, fake in (
            ('trips.views.OpenMeteoClient', FakeWeatherClient()),
            ('trips.views.PhotonClient', FakeGeocoder()),
        ):
            patcher = mock.patch(target, return_value=fake)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = mock.patch('trips.services.planner.routing.get_route_options', straight_routes)
        patcher.start()
        self.addCleanup(patcher.stop)

    def body(self, **overrides):
        return {
            'origin': 'Denver, CO',
            'destination': 'Chicago, IL',
            'departureTime': (current_hour() + timedelta(hours=2)).isoformat(),
            'loadLb': 38000,
            'intervalMiles': 25,
            **overrides,
        }

    def test_plan_then_forecast_grid(self):
        res = self.client.post(reverse('trip-plan'), self.body(), format='json')
        self.assertEqual(res.status_code, 200, res.content)
        trip_id = res.json()['tripId']
        grid = self.client.get(reverse('trip-forecast-grid', args=[trip_id]))
        self.assertEqual(grid.status_code, 200)
        self.assertEqual(grid.json()['hours'], 48)

    def test_invalid_interval_is_rejected(self):
        res = self.client.post(reverse('trip-plan'), self.body(intervalMiles=15), format='json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('intervalMiles', res.json()['detail'])

    def test_unknown_trip_is_404(self):
        res = self.client.get(reverse('trip-forecast-grid', args=['nope']))
        self.assertEqual(res.status_code, 404)

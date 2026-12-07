from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from trips.services import routing
from trips.services.geocoding import Place
from trips.services.routing import NoRouteFound, decode_polyline

TEST_CACHE = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}
DENVER = Place('Denver', 39.74, -104.99)
CHICAGO = Place('Chicago', 41.88, -87.63)


def line(lat_offset, minutes=600):
    """Parsed-route dict running east along a latitude band."""
    geometry = [(40.0 + lat_offset, -105.0 + i * 0.2) for i in range(90)]
    step = minutes * 60 / (len(geometry) - 1)
    return {'geometry': geometry, 'seconds': [i * step for i in range(len(geometry))], 'label': f'via {lat_offset}'}


class FakeOsrm:
    def __init__(self, main, via_results):
        self.main, self.via_results, self.calls = main, list(via_results), []

    def route(self, waypoints, alternatives=0):
        self.calls.append(waypoints)
        if alternatives:
            return self.main
        result = self.via_results.pop(0)
        if result is None:
            raise NoRouteFound('unreachable')
        return [result]


@override_settings(CACHES=TEST_CACHE)
class RouteOptionsTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_fills_missing_alternatives_from_via_points(self):
        client = FakeOsrm(main=[line(0)], via_results=[line(1.5), line(-1.5)])
        options = routing.get_route_options(DENVER, CHICAGO, client=client)
        self.assertEqual([o.label for o in options], ['via 0', 'via 1.5', 'via -1.5'])
        self.assertEqual([o.name for o in options], ['Route A', 'Route B', 'Route C'])
        self.assertEqual(len(client.calls), 3, 'stops once 3 routes are found')

    def test_rejects_duplicate_unreachable_and_long_detours(self):
        client = FakeOsrm(
            main=[line(0)],
            via_results=[
                line(0.01),  # same road as the main route
                None,  # via point unreachable
                line(2.0, minutes=1200),  # 2x the fastest time
                line(1.5),
            ],
        )
        options = routing.get_route_options(DENVER, CHICAGO, client=client)
        self.assertEqual([o.label for o in options], ['via 0', 'via 1.5'])

    def test_results_are_cached(self):
        client = FakeOsrm(main=[line(0), line(1.5), line(-1.5)], via_results=[])
        routing.get_route_options(DENVER, CHICAGO, client=client)
        routing.get_route_options(DENVER, CHICAGO, client=client)
        self.assertEqual(len(client.calls), 1)


class PolylineTests(SimpleTestCase):
    def test_decode_polyline6(self):
        # Reference example from the polyline spec, encoded at precision 5
        self.assertEqual(
            decode_polyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', precision=5),
            [(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)],
        )


class SpurTests(SimpleTestCase):
    def test_out_and_back_detour_is_removed_with_its_time(self):
        east = [(40.0, -100.0 + i * 0.01) for i in range(50)]  # main road, ~0.53 mi steps
        branch = east[25]
        spur_out = [(branch[0] + k * 0.01, branch[1]) for k in range(1, 6)]  # ~3.5 mi north
        spur_back = list(reversed(spur_out))
        geometry = east[:26] + spur_out + spur_back + [branch] + east[26:]
        seconds = [i * 30.0 for i in range(len(geometry))]

        cleaned = routing.remove_spurs({'geometry': geometry, 'seconds': seconds, 'label': 'x'})

        self.assertEqual(cleaned['geometry'], east)
        self.assertEqual(len(cleaned['seconds']), len(east))
        # Time for the 11 dropped segments (out, back and the rejoin) is removed
        self.assertEqual(cleaned['seconds'][-1], seconds[-1] - 11 * 30.0)

    def test_route_without_spurs_is_unchanged(self):
        geometry = [(40.0, -100.0 + i * 0.01) for i in range(50)]
        seconds = [i * 30.0 for i in range(50)]
        self.assertEqual(routing.remove_spurs({'geometry': geometry, 'seconds': seconds})['geometry'], geometry)

from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from trips.services.geocoding import Geocoder, GeocodingError, OpenMeteoGeocoder, Place, PhotonClient

TEST_CACHE = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}


def feature(lng, lat, **props):
    return {'geometry': {'coordinates': [lng, lat]}, 'properties': props}


@override_settings(CACHES=TEST_CACHE)
class PhotonClientTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.session = mock.Mock(headers={})
        self.client = PhotonClient(session=self.session)

    def respond(self, features):
        self.session.get.return_value = mock.Mock(**{'json.return_value': {'features': features}})

    def test_labels_and_caches_results(self):
        self.respond(
            [
                feature(-89.64, 39.80, name='Springfield', state='Illinois', countrycode='US'),
                feature(-73.99, 40.75, housenumber='350', street='5th Avenue', city='New York', state='New York', countrycode='US'),
            ]
        )
        places = self.client.search('springfield')
        self.assertEqual([p.name for p in places], ['Springfield, Illinois, US', '350 5th Avenue, New York, US'])
        self.client.search('Springfield ')
        self.assertEqual(self.session.get.call_count, 1)

    def test_resolve_uses_picked_coordinates_without_searching(self):
        place = self.client.resolve({'name': 'Depot', 'lat': 1.0, 'lng': 2.0})
        self.assertEqual((place.lat, place.lng), (1.0, 2.0))
        self.session.get.assert_not_called()

    def test_resolve_free_text_takes_top_match(self):
        self.respond([feature(-104.99, 39.74, name='Denver', state='Colorado', countrycode='US')])
        self.assertEqual(self.client.resolve('denver').name, 'Denver, Colorado, US')

    def test_failure_raises_geocoding_error(self):
        self.session.get.return_value = mock.Mock(**{'raise_for_status.side_effect': __import__('requests').HTTPError('403')})
        with self.assertRaises(GeocodingError):
            self.client.search('denver')


@override_settings(CACHES=TEST_CACHE)
class OpenMeteoGeocoderTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.session = mock.Mock(headers={})
        self.client = OpenMeteoGeocoder(session=self.session)

    def test_keeps_populated_places_with_photon_style_labels(self):
        self.session.get.return_value = mock.Mock(
            **{
                'json.return_value': {
                    'results': [
                        {'name': 'Cobble', 'feature_code': 'MT', 'latitude': 40.6, 'longitude': -75.9, 'admin1': 'Pennsylvania', 'country_code': 'US'},
                        {'name': 'Denver', 'feature_code': 'PPLA', 'latitude': 39.739151, 'longitude': -104.9847, 'admin1': 'Colorado', 'country_code': 'US'},
                    ]
                }
            }
        )
        self.assertEqual(self.client.search('den'), [Place('Denver, Colorado, US', 39.73915, -104.9847)])

    def test_failure_raises_geocoding_error(self):
        self.session.get.side_effect = __import__('requests').ConnectionError()
        with self.assertRaises(GeocodingError):
            self.client.search('denver')


@override_settings(CACHES=TEST_CACHE, PHOTON_COOLDOWN_SECONDS=600)
class GeocoderFallbackTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.primary = mock.Mock()
        self.fallback = mock.Mock()
        self.fallback.search.return_value = [Place('Denver, Colorado, US', 39.7, -105.0)]
        self.geocoder = Geocoder(primary=self.primary, fallback=self.fallback)

    def test_uses_photon_when_it_works(self):
        self.primary.search.return_value = [Place('Photon', 1.0, 2.0)]
        self.assertEqual(self.geocoder.search('denver')[0].name, 'Photon')
        self.fallback.search.assert_not_called()

    def test_falls_back_and_skips_photon_during_cooldown(self):
        self.primary.search.side_effect = GeocodingError('403')
        self.assertEqual(self.geocoder.search('denver')[0].name, 'Denver, Colorado, US')
        self.geocoder.search('chicago')
        self.assertEqual(self.primary.search.call_count, 1)
        self.assertEqual(self.fallback.search.call_count, 2)

    def test_raises_when_both_fail(self):
        self.primary.search.side_effect = GeocodingError('403')
        self.fallback.search.side_effect = GeocodingError('down')
        with self.assertRaises(GeocodingError):
            self.geocoder.search('denver')

    def test_resolve_free_text_uses_fallback(self):
        self.primary.search.side_effect = GeocodingError('403')
        self.assertEqual(self.geocoder.resolve('denver').name, 'Denver, Colorado, US')

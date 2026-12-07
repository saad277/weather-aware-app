from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from trips.services.geocoding import GeocodingError, PhotonClient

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

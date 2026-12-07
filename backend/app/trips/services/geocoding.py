"""Place search with Photon (https://photon.komoot.io), an OpenStreetMap geocoder.

Used for search-as-you-type suggestions and to resolve free text typed without
picking a suggestion. Results are cached because the public instance is
fair-use only.
"""

import hashlib
import logging
from dataclasses import dataclass

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

# Settlements, addresses and streets; not whole states or countries.
LAYERS = ('city', 'locality', 'district', 'house', 'street')
CACHE_PREFIX = 'photon:v1'


class GeocodingError(Exception):
    """Photon failed or returned something unusable."""


@dataclass(frozen=True)
class Place:
    name: str
    lat: float
    lng: float

    def as_dict(self):
        return {'name': self.name, 'lat': self.lat, 'lng': self.lng}


def _label(props):
    """'Springfield, Illinois, US' or '350 5th Avenue, New York, NY, US'."""
    street = ' '.join(filter(None, [props.get('housenumber'), props.get('street')]))
    head = props.get('name') or street
    parts = [head]
    if street and street != head:
        parts.append(street)
    city = props.get('city')
    if city and city != head:
        parts.append(city)
    parts += [props.get('state'), props.get('countrycode')]
    return ', '.join(dict.fromkeys(p for p in parts if p))


def _to_place(feature):
    lng, lat = feature['geometry']['coordinates']
    return Place(name=_label(feature['properties']), lat=round(lat, 5), lng=round(lng, 5))


class PhotonClient:
    def __init__(self, base_url=None, timeout=None, session=None):
        self.base_url = base_url or settings.PHOTON_URL
        self.timeout = timeout or settings.GEOCODER_REQUEST_TIMEOUT
        self.session = session or requests.Session()
        self.session.headers['User-Agent'] = settings.HTTP_USER_AGENT

    def search(self, query, limit=6):
        query = ' '.join(query.split())
        if len(query) < 2:
            return []
        key = f'{CACHE_PREFIX}:{limit}:{hashlib.sha1(query.lower().encode()).hexdigest()}'
        cached = cache.get(key)
        if cached is not None:
            return cached

        params = [('q', query), ('limit', limit), ('lang', 'en'), *(('layer', layer) for layer in LAYERS)]
        try:
            response = self.session.get(self.base_url, params=params, timeout=self.timeout)
            response.raise_for_status()
            features = response.json()['features']
        except (requests.RequestException, ValueError, KeyError) as exc:
            logger.warning('Photon search failed for %r: %s', query, exc)
            raise GeocodingError('Place search is unavailable right now.') from exc

        places = list(dict.fromkeys(_to_place(f) for f in features))  # drop duplicates
        cache.set(key, places, timeout=settings.GEOCODER_CACHE_SECONDS)
        return places

    def resolve(self, value):
        """A Place from {name, lat, lng} (a picked suggestion) or free text (top match)."""
        if isinstance(value, dict):
            return Place(name=value['name'], lat=value['lat'], lng=value['lng'])
        matches = self.search(value, limit=1)
        return matches[0] if matches else None

"""Place search for suggestions and for resolving free text.

Photon (https://photon.komoot.io, OpenStreetMap data) is the main geocoder: it
finds cities, streets and addresses. Its public instance is fair-use only and
may block shared cloud IPs, so when it fails `Geocoder` falls back to the
Open-Meteo geocoding API, which knows place names (cities, towns) but not
street addresses. Results from both are cached.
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
OPEN_METEO_CACHE_PREFIX = 'open-meteo-geocoding:v1'
PHOTON_DOWN_KEY = 'photon:down'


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


def _open_meteo_label(result):
    """'Denver, Colorado, US', matching Photon's labels."""
    parts = [result.get('name'), result.get('admin1'), result.get('country_code')]
    return ', '.join(dict.fromkeys(p for p in parts if p))


class OpenMeteoGeocoder:
    """Place-name search (https://open-meteo.com/en/docs/geocoding-api). No key needed."""

    def __init__(self, base_url=None, timeout=None, session=None):
        self.base_url = base_url or settings.OPEN_METEO_GEOCODING_URL
        self.timeout = timeout or settings.GEOCODER_REQUEST_TIMEOUT
        self.session = session or requests.Session()
        self.session.headers['User-Agent'] = settings.HTTP_USER_AGENT

    def search(self, query, limit=6):
        query = ' '.join(query.split())
        if len(query) < 2:
            return []
        key = f'{OPEN_METEO_CACHE_PREFIX}:{limit}:{hashlib.sha1(query.lower().encode()).hexdigest()}'
        cached = cache.get(key)
        if cached is not None:
            return cached

        # Ask for extra so that dropping non-settlements still leaves enough
        params = {'name': query, 'count': limit * 3, 'language': 'en', 'format': 'json'}
        try:
            response = self.session.get(self.base_url, params=params, timeout=self.timeout)
            response.raise_for_status()
            results = response.json().get('results', [])
            # Populated places (PPL*) only: no mountains, lakes or parks
            places = [
                Place(name=_open_meteo_label(r), lat=round(r['latitude'], 5), lng=round(r['longitude'], 5))
                for r in results
                if str(r.get('feature_code', '')).startswith('PPL')
            ]
        except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
            logger.warning('Open-Meteo geocoding failed for %r: %s', query, exc)
            raise GeocodingError('Place search is unavailable right now.') from exc

        places = list(dict.fromkeys(places))[:limit]
        cache.set(key, places, timeout=settings.GEOCODER_CACHE_SECONDS)
        return places


class Geocoder:
    """Photon first; Open-Meteo place names when Photon fails.

    After a Photon failure, Photon is skipped for PHOTON_COOLDOWN_SECONDS so
    each keystroke doesn't wait on a request that is likely to fail again.
    """

    def __init__(self, primary=None, fallback=None):
        self.primary = primary or PhotonClient()
        self.fallback = fallback or OpenMeteoGeocoder()

    def search(self, query, limit=6):
        if not cache.get(PHOTON_DOWN_KEY):
            try:
                return self.primary.search(query, limit=limit)
            except GeocodingError:
                cache.set(PHOTON_DOWN_KEY, True, timeout=settings.PHOTON_COOLDOWN_SECONDS)
                logger.warning('Photon unavailable; using Open-Meteo geocoding for %ss', settings.PHOTON_COOLDOWN_SECONDS)
        return self.fallback.search(query, limit=limit)

    def resolve(self, value):
        """A Place from {name, lat, lng} (a picked suggestion) or free text (top match)."""
        if isinstance(value, dict):
            return Place(name=value['name'], lat=value['lat'], lng=value['lng'])
        matches = self.search(value, limit=1)
        return matches[0] if matches else None

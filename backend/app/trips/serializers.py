from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers


class PlaceField(serializers.Field):
    """Free text ("Denver") or a picked suggestion ({"name", "lat", "lng"})."""

    default_error_messages = {
        'invalid': 'Enter a place name or a {name, lat, lng} object.',
        'blank': 'This field may not be blank.',
    }

    def to_internal_value(self, data):
        if isinstance(data, str):
            text = data.strip()
            if not text:
                self.fail('blank')
            return text[:200]
        if isinstance(data, dict):
            try:
                lat, lng = float(data['lat']), float(data['lng'])
                name = str(data['name']).strip()[:200]
            except (KeyError, TypeError, ValueError):
                self.fail('invalid')
            if not (-90 <= lat <= 90 and -180 <= lng <= 180) or not name:
                self.fail('invalid')
            return {'name': name, 'lat': lat, 'lng': lng}
        self.fail('invalid')

    def to_representation(self, value):
        return value


class PlanTripSerializer(serializers.Serializer):
    origin = PlaceField()
    destination = PlaceField()
    departureTime = serializers.DateTimeField()
    loadLb = serializers.IntegerField(min_value=0, max_value=80_000)
    intervalMiles = serializers.ChoiceField(choices=[10, 25, 50])

    def validate_departureTime(self, value):
        now = timezone.now()
        if value < now - timedelta(hours=1):
            raise serializers.ValidationError('Departure must not be in the past.')
        if value > now + timedelta(days=6):
            raise serializers.ValidationError('Departure must be within the next 6 days (forecast range).')
        return value


class PlaceSearchSerializer(serializers.Serializer):
    q = serializers.CharField(min_length=2, max_length=200)

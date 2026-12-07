from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .serializers import PlaceSearchSerializer, PlanTripSerializer
from .services.geocoding import GeocodingError, PhotonClient
from .services.planner import PlanningError, TripNotFound, corridor_forecast, plan_trip
from .services.routing import NoRouteFound, RoutingError
from .services.weather import OpenMeteoClient, WeatherServiceError

# Failures of a third-party service are a bad gateway, not a bad request.
UPSTREAM_ERRORS = (WeatherServiceError, RoutingError, GeocodingError)


def _error(message, code):
    return Response({'detail': message}, status=code)


def _first_error(errors):
    field, messages = next(iter(errors.items()))
    return f'{field}: {messages[0]}'


@api_view(['GET'])
def places(request):
    """Place suggestions for search-as-you-type."""
    serializer = PlaceSearchSerializer(data=request.query_params)
    if not serializer.is_valid():
        return Response({'results': []})
    try:
        results = PhotonClient().search(serializer.validated_data['q'])
    except GeocodingError as exc:
        return _error(str(exc), status.HTTP_502_BAD_GATEWAY)
    return Response({'results': [p.as_dict() for p in results]})


@api_view(['POST'])
def plan(request):
    """Score 3 route options against the forecast at each checkpoint's ETA."""
    serializer = PlanTripSerializer(data=request.data)
    if not serializer.is_valid():
        return Response({'detail': _first_error(serializer.errors), 'errors': serializer.errors}, status=status.HTTP_400_BAD_REQUEST)
    data = serializer.validated_data
    try:
        result = plan_trip(
            origin=data['origin'],
            destination=data['destination'],
            departure=data['departureTime'],
            load_lb=data['loadLb'],
            interval_miles=data['intervalMiles'],
            weather_client=OpenMeteoClient(),
            geocoder=PhotonClient(),
        )
    except (PlanningError, NoRouteFound) as exc:
        return _error(str(exc), status.HTTP_400_BAD_REQUEST)
    except UPSTREAM_ERRORS as exc:
        return _error(str(exc), status.HTTP_502_BAD_GATEWAY)
    return Response(result)


@api_view(['GET'])
def forecast_grid(request, trip_id):
    """Hourly (0–48h) severity grid along the trip corridor, for the heatmap."""
    try:
        return Response(corridor_forecast(trip_id, weather_client=OpenMeteoClient()))
    except TripNotFound:
        return _error('Trip not found or expired. Plan it again.', status.HTTP_404_NOT_FOUND)
    except WeatherServiceError as exc:
        return _error(str(exc), status.HTTP_502_BAD_GATEWAY)

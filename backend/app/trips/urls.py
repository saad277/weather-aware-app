from django.urls import path

from . import views

urlpatterns = [
    path('places/', views.places, name='place-search'),
    path('trips/plan/', views.plan, name='trip-plan'),
    path('trips/<str:trip_id>/forecast-grid/', views.forecast_grid, name='trip-forecast-grid'),
]

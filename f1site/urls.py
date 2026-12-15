from django.contrib import admin
from django.urls import path

from results import views

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', views.dashboard, name='dashboard'),
    path('charts/', views.charts, name='charts'),
    path('charts/rolling-average/', views.charts_rolling_average, name='charts_rolling_average'),
    path('charts/network/', views.charts_network, name='charts_network'),
    path('charts/heatmap/', views.charts_heatmap, name='charts_heatmap'),
    path('charts/driver-results/', views.charts_driver_results, name='charts_driver_results'),
    path('results/', views.results_list, name='results'),
    path('races/<int:year>/<int:round>/', views.race_detail, name='race_detail'),
    path('standings/', views.standings, name='standings'),
    path('drivers/', views.drivers_list, name='drivers'),
    path('drivers/<str:driver_id>/', views.driver_detail, name='driver_detail'),
]

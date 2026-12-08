from django.contrib import admin

from .models import RaceResult


@admin.register(RaceResult)
class RaceResultAdmin(admin.ModelAdmin):
    list_display = ('year', 'round', 'driver_name', 'team_name', 'position', 'points', 'status')
    list_filter = ('year', 'team_name')
    search_fields = ('driver_name', 'driver_id', 'team_name')
    ordering = ('-year', 'round', 'position')

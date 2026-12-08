from django.db import models


class RaceResult(models.Model):
    """One row per driver entry in a race classification (SQLite table)."""

    year = models.PositiveSmallIntegerField(db_index=True)
    round = models.PositiveSmallIntegerField()
    race_name = models.CharField(max_length=128, blank=True)
    driver_id = models.CharField(max_length=64, db_index=True)
    driver_name = models.CharField(max_length=128)
    driver_search = models.CharField(max_length=128, blank=True, db_index=True)
    abbreviation = models.CharField(max_length=16, blank=True)
    driver_number = models.CharField(max_length=16, blank=True)
    team_id = models.CharField(max_length=64, blank=True, db_index=True)
    team_name = models.CharField(max_length=128, blank=True)
    team_color = models.CharField(max_length=16, blank=True)
    country_code = models.CharField(max_length=8, blank=True)
    position = models.PositiveSmallIntegerField(null=True, blank=True)
    classified_position = models.CharField(max_length=16, blank=True)
    grid_position = models.PositiveSmallIntegerField(null=True, blank=True)
    points = models.FloatField(default=0)
    status = models.CharField(max_length=64, blank=True)
    laps = models.PositiveSmallIntegerField(null=True, blank=True)
    time_seconds = models.FloatField(
        null=True,
        blank=True,
        help_text='Race time for the winner, gap to winner for everyone else.',
    )
    winning_margin = models.FloatField(
        null=True,
        blank=True,
        help_text='Winner-to-second-place gap in seconds, when known.',
    )

    class Meta:
        ordering = ['-year', 'round', 'position']
        constraints = [
            models.UniqueConstraint(
                fields=['year', 'round', 'driver_number', 'driver_id'],
                name='unique_race_entry',
            )
        ]
        indexes = [
            models.Index(fields=['year', 'round']),
            models.Index(fields=['driver_id', 'year']),
            models.Index(fields=['team_id', 'year']),
        ]

    def __str__(self):
        return f'{self.year} R{self.round}: {self.driver_name}'

    @property
    def is_win(self):
        return self.position == 1

    @property
    def is_podium(self):
        return self.position is not None and self.position <= 3

    @property
    def is_points_finish(self):
        return self.position is not None and self.position <= 10

    @property
    def color(self):
        from .stats import team_color
        return team_color(self.team_color, self.team_id)

"""Import the pickled FastF1 dumps into the SQL table.

Usage:
    python manage.py import_dumps
    python manage.py import_dumps --clear
"""
import math
import os

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from results import stats
from results.models import RaceResult
from results.race_names import race_name
from results.utils import normalize_text


def _to_int(value):
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(number) or math.isinf(number):
        return None
    return int(number)


def _to_float(value):
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(number) or math.isinf(number):
        return None
    return number


def _to_text(value):
    if value is None:
        return ''
    try:
        if isinstance(value, float) and math.isnan(value):
            return ''
    except (TypeError, ValueError):
        pass
    text = str(value).strip()
    return '' if text.lower() == 'nan' else text


def _to_number_text(value):
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return _to_text(value)


def _to_time_seconds(value):
    if value is None:
        return None
    try:
        seconds = value.total_seconds()
    except AttributeError:
        return _to_float(value)
    if math.isnan(seconds) or math.isinf(seconds):
        return None
    return seconds


def _to_color(value):
    text = _to_text(value).lstrip('#')
    if len(text) == 6:
        try:
            int(text, 16)
        except ValueError:
            return ''
        return '#' + text.upper()
    return ''


class Command(BaseCommand):
    help = 'Load every race result from dumps/*.pkl into the RaceResult table.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--clear',
            action='store_true',
            help='Delete existing rows before importing.',
        )
        parser.add_argument(
            '--batch-size',
            type=int,
            default=5000,
            help='How many rows to insert per batch (default: 5000).',
        )

    def handle(self, *args, **options):
        existing = RaceResult.objects.count()
        if existing and not options['clear']:
            raise CommandError(
                f'The table already contains {existing:,} rows. '
                'Run with --clear to rebuild it from the dumps.'
            )

        previous_cwd = os.getcwd()
        try:
            os.chdir(settings.BASE_DIR)
            from main import read_all_data
            data = read_all_data()
        finally:
            os.chdir(previous_cwd)

        if not data:
            raise CommandError('No pickle files found in dumps/.')

        # One canonical display name per driver, taken from the most recent
        # race (the same idea as main.py's Driver_mapping, but deterministic).
        canonical_names = {}
        for (year, round_number), frame in sorted(data.items()):
            for driver_id, full_name in zip(frame['DriverId'], frame['FullName']):
                driver_id = _to_text(driver_id)
                full_name = _to_text(full_name)
                if driver_id and full_name:
                    canonical_names[driver_id] = full_name

        # Some recent sessions have an empty TeamColor; use the latest colour
        # seen for that team so every row of a team looks consistent.
        team_colors = {}
        for frame in data.values():
            for team_id, color in zip(frame['TeamId'], frame['TeamColor']):
                team_id = _to_text(team_id)
                color = _to_color(color)
                if team_id and color:
                    team_colors[team_id] = color

        rows = []
        sessions = 0
        skipped_sessions = 0
        for (year, round_number), frame in sorted(data.items()):
            records = frame.to_dict('records')
            if not records:
                skipped_sessions += 1
                continue
            sessions += 1
            second_place_times = [
                _to_time_seconds(record.get('Time'))
                for record in records
                if _to_int(record.get('Position')) == 2
            ]
            second_place_times = [
                value for value in second_place_times if value is not None and value >= 0
            ]
            winning_margin = min(second_place_times) if second_place_times else None
            event_name = race_name(year, round_number)
            for record in records:
                driver_id = _to_text(record.get('DriverId'))
                driver_name = canonical_names.get(driver_id) or _to_text(record.get('FullName'))
                team_id = _to_text(record.get('TeamId'))
                rows.append(RaceResult(
                    year=int(year),
                    round=int(round_number),
                    race_name=event_name,
                    driver_id=driver_id,
                    driver_name=driver_name,
                    driver_search=normalize_text(driver_name),
                    abbreviation=_to_text(record.get('Abbreviation')),
                    driver_number=_to_number_text(record.get('DriverNumber')),
                    team_id=team_id,
                    team_name=_to_text(record.get('TeamName')),
                    team_color=_to_color(record.get('TeamColor')) or team_colors.get(team_id, ''),
                    country_code=_to_text(record.get('CountryCode')),
                    position=_to_int(record.get('Position')),
                    classified_position=_to_text(record.get('ClassifiedPosition')),
                    grid_position=_to_int(record.get('GridPosition')),
                    points=_to_float(record.get('Points')) or 0.0,
                    status=_to_text(record.get('Status')),
                    laps=_to_int(record.get('Laps')),
                    time_seconds=_to_time_seconds(record.get('Time')),
                    winning_margin=winning_margin,
                ))

        batch_size = max(1, options['batch_size'])
        with transaction.atomic():
            if options['clear']:
                deleted, _ = RaceResult.objects.all().delete()
                if deleted:
                    self.stdout.write(f'Deleted {deleted:,} existing rows.')

            RaceResult.objects.bulk_create(
                rows,
                batch_size=batch_size,
                ignore_conflicts=True,
            )

        stats.clear_cache()
        self.stdout.write(self.style.SUCCESS(
            f'Imported {len(rows):,} result rows from {sessions:,} races '
            f'({len(data):,} sessions found, {skipped_sessions} empty).'
        ))
        self.stdout.write('Run `python manage.py runserver` and open http://127.0.0.1:8000/')

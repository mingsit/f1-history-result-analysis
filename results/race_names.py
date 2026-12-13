"""Offline lookup of Grand Prix names by season and round.

The names were captured once from the public Ergast/Jolpica race schedule and
are bundled with the app so the UI never needs a network connection.  Unknown
future rounds simply fall back to ``Round N``.
"""
import json
from functools import lru_cache
from pathlib import Path

DATA_FILE = Path(__file__).resolve().parent / 'data' / 'race_names.json'


@lru_cache(maxsize=1)
def race_name_map():
    try:
        with DATA_FILE.open(encoding='utf-8') as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return {}


def race_info(year, round_number):
    return race_name_map().get(f'{int(year)}-{int(round_number)}', {})


def race_name(year, round_number, fallback=False):
    info = race_info(year, round_number)
    name = (info.get('name') or '').strip()
    if name:
        return name
    return f'Round {int(round_number)}' if fallback else ''


@lru_cache(maxsize=None)
def race_month(year, round_number):
    """Return the calendar month (1-12) of a race, or ``None`` if unknown.

    The bundled schedule has a ``YYYY-MM-DD`` date for every imported round, so
    the month-based rolling average can be built without a network connection.
    """
    text = (race_info(year, round_number).get('date') or '').strip()
    if len(text) < 7:
        return None
    try:
        month = int(text[5:7])
    except ValueError:
        return None
    return month if 1 <= month <= 12 else None


def clear_cache():
    race_name_map.cache_clear()

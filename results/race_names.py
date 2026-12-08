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


def clear_cache():
    race_name_map.cache_clear()

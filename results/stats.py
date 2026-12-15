"""Statistics layer.

``get_stat()`` keeps the spirit of the original helper in ``main.py`` but reads
from the SQL table instead of pickles.  It supports the same three modes
(win / podium / point), the equal-year weighting option and the averaging /
threshold options.  A few extra aggregation helpers are used by the UI.
"""
from collections import Counter, defaultdict
from functools import lru_cache
import csv
from pathlib import Path as _Path

from django.db.models import Max, Min

from . import race_names
from .models import RaceResult

# Latest Formula 1 points system (25-18-15-12-10-8-6-4-2-1), used for every
# weighted-point calculation so drivers from different eras are comparable.
POINT_SYSTEM = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]
LATEST_POINTS = {position: points for position, points in enumerate(POINT_SYSTEM, start=1)}

MODES = {
    'win': 'Wins',
    'podium': 'Podiums',
    'point': 'Points (latest system)',
}

# Used when a historical entry has no team colour in the source data.
FALLBACK_COLORS = [
    '#e10600', '#00d2be', '#ff8700', '#1e41ff', '#ffd166', '#9b59b6',
    '#2ecc71', '#00a1e8', '#f05c7a', '#8e9aaf', '#c0392b', '#16a085',
]

ROW_FIELDS = (
    'year', 'round', 'race_name', 'driver_id', 'driver_name', 'driver_number',
    'team_id', 'team_name', 'team_color', 'position', 'classified_position',
    'grid_position', 'points', 'status', 'laps', 'time_seconds', 'winning_margin',
)


def _clean_mode(mode):
    mode = (mode or 'win').lower()
    aliases = {'wins': 'win', 'podiums': 'podium', 'points': 'point'}
    mode = aliases.get(mode, mode)
    if mode not in MODES:
        raise ValueError('Please enter a valid mode (win/podium/point)')
    return mode


def team_color(color, key=''):
    """Return a usable CSS colour for a team."""
    if color:
        color = str(color).strip()
        if color and color != 'nan':
            return color if color.startswith('#') else f'#{color}'
    seed = sum(ord(c) for c in str(key))
    return FALLBACK_COLORS[seed % len(FALLBACK_COLORS)]


def _rows(year_from=None, year_to=None, team=None, driver=None, years=None):
    qs = RaceResult.objects.all()
    if year_from:
        qs = qs.filter(year__gte=year_from)
    if year_to:
        qs = qs.filter(year__lte=year_to)
    if years:
        qs = qs.filter(year__in=list(years))
    if team:
        qs = qs.filter(team_id=team)
    if driver:
        qs = qs.filter(driver_id=driver)
    return list(qs.order_by('year', 'round', 'position').values(*ROW_FIELDS))


def _latest_points(position):
    """Points under the current 25-18-15-… system (0 outside the top 10)."""
    if position is None:
        return 0
    return LATEST_POINTS.get(position, 0)


@lru_cache(maxsize=1)
def driver_representative_teams():
    """Pick the team a driver is the most successful with.

    Order: most drivers' championships, then wins, podiums, weighted points
    (latest 25-18-15… system) and finally raw points.  Ties fall back to the
    team name so the choice is stable between requests.
    """
    rows = _rows()
    team_meta = {}
    season_points = defaultdict(float)
    season_team_points = defaultdict(lambda: defaultdict(float))

    for row in rows:
        team_id = row['team_id']
        if team_id:
            meta = team_meta.setdefault(team_id, {'name': '', 'color': ''})
            if row['team_name']:
                meta['name'] = row['team_name']
            if row['team_color']:
                meta['color'] = row['team_color']
        if row['driver_id']:
            points = row['points'] or 0
            season_points[(row['year'], row['driver_id'])] += points
            if team_id:
                season_team_points[(row['year'], row['driver_id'])][team_id] += points

    # Champion of each season, then the team they scored most points with.
    champion_by_year = {}
    for (year, driver_id), value in season_points.items():
        if value <= 0:
            continue
        best = champion_by_year.get(year)
        if best is None or value > best[1]:
            champion_by_year[year] = (driver_id, value)

    champion_teams = {}
    for year, (driver_id, _value) in champion_by_year.items():
        team_points = season_team_points.get((year, driver_id), {})
        if team_points:
            champion_teams[(year, driver_id)] = max(team_points, key=team_points.get)

    # One entry per driver/team/race, keeping the best finish (shared drives).
    entries = {}
    for row in rows:
        driver_id, team_id = row['driver_id'], row['team_id']
        if not driver_id or not team_id:
            continue
        race_key = (driver_id, team_id, row['year'], row['round'])
        entry = entries.get(race_key)
        if entry is None:
            entry = {'position': None, 'points': 0.0}
            entries[race_key] = entry
        position = row['position']
        if position is not None and (
            entry['position'] is None or position < entry['position']
        ):
            entry['position'] = position
        entry['points'] += row['points'] or 0

    totals = defaultdict(lambda: {
        'titles': 0, 'wins': 0, 'podiums': 0,
        'weighted_points': 0.0, 'points': 0.0, 'starts': 0,
    })
    for (driver_id, team_id, _year, _round), entry in entries.items():
        item = totals[(driver_id, team_id)]
        position = entry['position']
        item['starts'] += 1
        if position == 1:
            item['wins'] += 1
        if position is not None and position <= 3:
            item['podiums'] += 1
        item['weighted_points'] += _latest_points(position)
        item['points'] += entry['points']

    for (year, driver_id), team_id in champion_teams.items():
        totals[(driver_id, team_id)]['titles'] += 1

    candidates = defaultdict(list)
    for (driver_id, team_id), item in totals.items():
        meta = team_meta.get(team_id, {})
        candidates[driver_id].append({
            'team_id': team_id,
            'team_name': meta.get('name') or team_id,
            'color': team_color(meta.get('color'), team_id),
            **item,
        })

    result = {}
    for driver_id, options in candidates.items():
        options.sort(key=lambda item: (
            -item['titles'],
            -item['wins'],
            -item['podiums'],
            -item['weighted_points'],
            -item['points'],
            item['team_name'].lower(),
        ))
        result[driver_id] = options[0]
    return result


@lru_cache(maxsize=1)
def driver_numbers():
    """Most-used racing number per driver, with the latest number breaking ties."""
    counts = defaultdict(Counter)
    latest = {}
    for row in _rows():
        driver_id = row['driver_id']
        number = (row['driver_number'] or '').strip()
        if not driver_id or not number:
            continue
        counts[driver_id][number] += 1
        latest[(driver_id, number)] = (row['year'], row['round'])
    return {
        driver_id: max(
            counter,
            key=lambda number: (counter[number], latest[(driver_id, number)]),
        )
        for driver_id, counter in counts.items()
    }


@lru_cache(maxsize=32)
def _rounds_by_year(year_from=None, year_to=None):
    """Number of rounds per season.

    ``max(round)`` is used so cancelled rounds (that have no result rows) still
    count towards the season length, matching the original implementation.
    """
    qs = RaceResult.objects.all()
    if year_from:
        qs = qs.filter(year__gte=year_from)
    if year_to:
        qs = qs.filter(year__lte=year_to)
    return {
        row['year']: row['max_round']
        for row in qs.values('year').annotate(max_round=Max('round'))
    }


@lru_cache(maxsize=128)
def get_stat(mode='win', year_from=None, year_to=None, equal_year_weight=False,
             average=False, average_threshold=1, group_by='driver', limit=None,
             team=None):
    """Aggregate a race statistic per driver (or per team).

    Parameters mirror the original ``get_stat``:

    * ``equal_year_weight`` -- False: every race counts equally; True: every
      season counts equally (each race is worth ``1 / rounds_in_season``).
    * ``average`` -- divide the total by active seasons (equal-year mode) or
      active races (race mode).
    * ``average_threshold`` -- drop drivers/teams with fewer than this many
      seasons/races when averaging.
    * ``group_by`` -- 'driver' or 'team'.
    """
    mode = _clean_mode(mode)
    group_by = 'team' if str(group_by).lower() == 'team' else 'driver'
    rows = _rows(year_from=year_from, year_to=year_to, team=team)
    rounds_by_year = _rounds_by_year(year_from, year_to)
    rep_teams = driver_representative_teams()
    numbers = driver_numbers()
    champion_ids = champion_driver_ids() if group_by == 'driver' else {}

    races = {}
    for row in rows:
        key = row['team_id'] if group_by == 'team' else row['driver_id']
        if not key:
            continue
        race_key = (key, row['year'], row['round'])
        entry = races.get(race_key)
        if entry is None:
            entry = {
                'best_position': None,
                'points': 0.0,
                'year': row['year'],
                'round': row['round'],
                'key': key,
                'name': row['driver_name'] if group_by == 'driver' else row['team_name'],
                'team_name': row['team_name'],
                'color': row['team_color'],
            }
            races[race_key] = entry
        if row['position'] is not None:
            if entry['best_position'] is None or row['position'] < entry['best_position']:
                entry['best_position'] = row['position']
        entry['points'] += row['points'] or 0
        # Keep the most recent labels for display.
        if (row['year'], row['round']) >= (entry['year'], entry['round']):
            entry['year'] = row['year']
            entry['round'] = row['round']
            entry['name'] = row['driver_name'] if group_by == 'driver' else row['team_name']
            entry['team_name'] = row['team_name']
            if row['team_color']:
                entry['color'] = row['team_color']

    totals = defaultdict(float)
    starts = defaultdict(int)
    wins = defaultdict(int)
    podiums = defaultdict(int)
    points = defaultdict(float)
    weighted_points = defaultdict(float)
    active_years = defaultdict(set)
    active_rounds = defaultdict(set)
    meta = {}

    for entry in races.values():
        key = entry['key']
        pos = entry['best_position']
        year = entry['year']
        multiplier = 1.0
        if equal_year_weight:
            rounds = rounds_by_year.get(year) or 1
            multiplier = 1.0 / rounds

        if mode == 'win' and pos == 1:
            totals[key] += multiplier
        elif mode == 'podium' and pos is not None and pos <= 3:
            totals[key] += multiplier
        elif mode == 'point' and pos is not None and pos <= 10:
            totals[key] += POINT_SYSTEM[pos - 1] * (multiplier / POINT_SYSTEM[0])

        starts[key] += 1
        if pos == 1:
            wins[key] += 1
        if pos is not None and pos <= 3:
            podiums[key] += 1
        points[key] += entry['points']
        weighted_points[key] += _latest_points(pos)
        active_years[key].add(year)
        active_rounds[key].add((year, entry['round']))
        previous = meta.get(key)
        meta[key] = {
            'name': entry['name'],
            'team_name': entry['team_name'],
            'color': (
                team_color(entry['color'], key)
                if entry['color']
                else (previous['color'] if previous else team_color('', key))
            ),
            'key': key,
        }

    if group_by == 'driver':
        for key in meta:
            representative = rep_teams.get(key)
            if representative:
                meta[key]['team_name'] = representative['team_name']
                meta[key]['color'] = representative['color']

    items = []
    for key, value in totals.items():
        if average:
            divisor = len(active_years[key]) if equal_year_weight else len(active_rounds[key])
            if divisor < average_threshold:
                continue
            value = value / divisor

        info = meta[key]
        items.append({
            'key': key,
            'name': info['name'] or key,
            'team_name': info['team_name'] or '',
            'color': info['color'],
            'value': value,
            'titles': sum(
                1 for year in active_years[key] if champion_ids.get(year) == key
            ),
            'starts': starts[key],
            'wins': wins[key],
            'podiums': podiums[key],
            'points': points[key],
            'weighted_points': weighted_points[key],
            'number': numbers.get(key, '') if group_by == 'driver' else '',
            'seasons': len(active_years[key]),
            'years': sorted(active_years[key]),
            'first_year': min(active_years[key]),
            'last_year': max(active_years[key]),
        })

    items.sort(key=lambda item: (
        -item['value'], -item['titles'], -item['wins'], -item['podiums'],
        -item['weighted_points'], item['name'],
    ))
    for index, item in enumerate(items, start=1):
        item['rank'] = index

    if limit:
        items = items[:limit]
    return items


def _season_entries(year, group_by='driver'):
    """Return per-entity season totals for one year."""
    rows = _rows(year_from=year, year_to=year)
    group_by = 'team' if str(group_by).lower() == 'team' else 'driver'

    races = {}
    for row in rows:
        key = row['team_id'] if group_by == 'team' else row['driver_id']
        if not key:
            continue
        race_key = (key, row['round'])
        entry = races.get(race_key)
        if entry is None:
            entry = {
                'key': key,
                'round': row['round'],
                'best_position': None,
                'points': 0.0,
                'name': row['driver_name'] if group_by == 'driver' else row['team_name'],
                'team_name': row['team_name'],
                'color': row['team_color'],
                'numbers': Counter(),
                'latest_number': '',
            }
            races[race_key] = entry
        if row['position'] is not None and (
            entry['best_position'] is None or row['position'] < entry['best_position']
        ):
            entry['best_position'] = row['position']
        entry['points'] += row['points'] or 0
        number = (row['driver_number'] or '').strip()
        if group_by == 'driver' and number:
            entry['numbers'][number] += 1
            entry['latest_number'] = number
        entry['name'] = row['driver_name'] if group_by == 'driver' else row['team_name']
        entry['team_name'] = row['team_name']
        if row['team_color']:
            entry['color'] = row['team_color']

    totals = {}
    for entry in races.values():
        key = entry['key']
        item = totals.get(key)
        if item is None:
            item = {
                'key': key,
                'name': entry['name'] or key,
                'team_name': entry['team_name'] or '',
                'color': team_color(entry['color'], key),
                'points': 0.0,
                'wins': 0,
                'podiums': 0,
                'starts': 0,
                'best_finish': None,
                'numbers': Counter(),
                'latest_number': '',
            }
            totals[key] = item
        item['points'] += entry['points']
        item['starts'] += 1
        item['numbers'].update(entry['numbers'])
        if entry['latest_number']:
            item['latest_number'] = entry['latest_number']
        pos = entry['best_position']
        if pos == 1:
            item['wins'] += 1
        if pos is not None and pos <= 3:
            item['podiums'] += 1
        if pos is not None and (item['best_finish'] is None or pos < item['best_finish']):
            item['best_finish'] = pos
        item['name'] = entry['name'] or item['name']
        item['team_name'] = entry['team_name'] or item['team_name']
        if entry['color']:
            item['color'] = team_color(entry['color'], key)

    items = list(totals.values())
    for item in items:
        counter = item.pop('numbers')
        latest_number = item.pop('latest_number')
        if group_by == 'driver' and counter:
            # Season pages show the number used during that season, with the
            # latest round breaking ties when a driver changed numbers.
            item['number'] = max(
                counter,
                key=lambda number: (counter[number], number == latest_number),
            )
        else:
            item['number'] = ''
    items.sort(key=lambda item: (
        -item['points'], -item['wins'], item['best_finish'] or 99, item['name']
    ))
    for index, item in enumerate(items, start=1):
        item['position'] = index
    return items


@lru_cache(maxsize=64)
def season_standings(year):
    return _season_entries(year, 'driver')


@lru_cache(maxsize=64)
def constructor_standings(year):
    return _season_entries(year, 'team')


def driver_race_series(year_from=None, year_to=None, driver_ids=None):
    """Per-driver race results in chronological order, for moving averages.

    ``labels`` cover only the selected range. Each driver's arrays include
    their races from before ``year_from``, and ``calendar`` includes every race
    up to ``year_to``. The history is needed so a 2020 window still counts a
    driver's 2019 results instead of starting from zero, and so a month window
    can divide by all races held in that period (including races before the
    driver's debut, which count as zero). ``range_start`` is the index of the
    driver's first race inside the range.

    Sending race-level values (rather than a pre-computed average) lets the
    client rebuild the rolling average when the ``n``-race window changes,
    without another request. Shared drives are collapsed to one entry per
    driver and race (best finish), matching ``get_stat()``.
    """
    # Keep pre-range history for the rolling window, but nothing after year_to.
    rows = _rows(year_to=year_to)
    if not rows:
        return {'labels': [], 'calendar': [], 'drivers': []}

    range_from = year_from if year_from is not None else 0
    allowed = set(driver_ids) if driver_ids else None
    entries = {}
    for row in rows:
        driver_id = row['driver_id']
        if not driver_id:
            continue
        if allowed is not None and driver_id not in allowed:
            continue
        key = (row['year'], row['round'], driver_id)
        entry = entries.get(key)
        if entry is None:
            entry = {
                'year': row['year'],
                'round': row['round'],
                'best_position': None,
            }
            entries[key] = entry
        position = row['position']
        if position is not None and (
            entry['best_position'] is None or position < entry['best_position']
        ):
            entry['best_position'] = position

    series_by_driver = defaultdict(list)
    for (year, round_number, driver_id), entry in entries.items():
        position = entry['best_position']
        series_by_driver[driver_id].append({
            'year': year,
            'round': round_number,
            'month': race_names.race_month(year, round_number),
            'win': 1 if position == 1 else 0,
            'podium': 1 if position is not None and position <= 3 else 0,
            'point': round(_latest_points(position), 3),
        })

    drivers = []
    for driver_id, series in series_by_driver.items():
        series.sort(key=lambda item: (item['year'], item['round']))
        range_start = 0
        while range_start < len(series) and series[range_start]['year'] < range_from:
            range_start += 1
        # Drivers with no race in the selected range do not get a line.
        if range_start >= len(series):
            continue
        drivers.append({
            'key': driver_id,
            'range_start': range_start,
            'years': [item['year'] for item in series],
            'rounds': [item['round'] for item in series],
            'months': [item['month'] for item in series],
            'win': [item['win'] for item in series],
            'podium': [item['podium'] for item in series],
            'point': [item['point'] for item in series],
        })

    # Every race up to year_to, including pre-range history, so month windows
    # can divide by all races held in the period. The client filters these
    # entries for the visible timeline.
    calendar = {}
    for row in rows:
        key = (row['year'], row['round'])
        if key not in calendar:
            calendar[key] = race_names.race_month(row['year'], row['round'])
    calendar_points = [
        {'year': year, 'round': round_number, 'month': month}
        for (year, round_number), month in sorted(calendar.items())
    ]

    return {
        'labels': sorted({row['year'] for row in rows if row['year'] >= range_from}),
        'calendar': calendar_points,
        'drivers': drivers,
    }


@lru_cache(maxsize=64)
def driver_peak_order(year_from=None, year_to=None, mode='win', window=20):
    """Driver keys ordered by their highest rolling average.

    Matches the rolling-average chart: the numerator is the driver's last up
    to ``window`` starts, but the denominator is always the full window size.
    A first-race win is therefore ``1 / window``, not ``100%``. The peak is
    taken inside the selected range, using earlier results only as context.
    """
    mode = _clean_mode(mode)
    window = max(1, int(window))
    series = driver_race_series(year_from, year_to)
    ranking = []
    for driver in series['drivers']:
        queue = []
        total = 0.0
        peak = 0.0
        range_start = int(driver.get('range_start') or 0)
        for index, raw_value in enumerate(driver[mode]):
            value = float(raw_value or 0)
            queue.append(value)
            total += value
            if len(queue) > window:
                total -= queue.pop(0)
            if index < range_start:
                continue
            average = total / window
            if average > peak:
                peak = average
        if peak > 0:
            ranking.append((driver['key'], peak))
    ranking.sort(key=lambda item: (-item[1], item[0]))
    return tuple(key for key, _peak in ranking)


@lru_cache(maxsize=8)
def teammate_network(driver_id=None, year_from=None, year_to=None):
    """Return the driver-first teammate graph.

    When a driver is selected, the initial nodes are that driver plus every
    other driver who started at least one race alongside them. Every teammate
    pair in the archive is returned as an edge so the browser can draw links
    between any shown drivers, and can add a node's complete teammate set on a
    double-click. Without a selection the graph is intentionally empty.

    Link weight is the number of races two drivers started for the same team
    divided by that season's race count, summed across every shared season.
    Each season counts once, so short and long seasons are weighted equally.
    """
    items = entity_directory(group_by='driver')
    by_key = {item['key']: item for item in items}
    if driver_id and driver_id not in by_key:
        driver_id = None
    if not driver_id:
        return {
            'driver': '',
            'driver_name': '',
            'nodes': [],
            'edges': [],
            'initial': [],
        }

    rounds_by_year = _rounds_by_year()

    # (year, round) -> every driver who took the start. This is wider than the
    # teammate pairs: it includes everyone the selected driver raced against.
    # Races are collected for the selected season range only so the initial
    # visible node set respects the filter.
    races = defaultdict(set)
    # (year, team) -> driver -> rounds they started for that team. A missing
    # grid slot marks entries that never took the start, so they do not count.
    # Team/teammate data is collected from the full archive so linkages are not
    # affected by the season filter.
    team_seasons = defaultdict(lambda: defaultdict(set))
    team_colors = {}
    for row in _rows():
        year = row['year']
        team_id = row['team_id']
        if team_id and team_id not in team_colors:
            team_colors[team_id] = team_color(row['team_color'], team_id)
        if not row['driver_id'] or row['grid_position'] is None:
            continue
        in_range = (year_from is None or year >= year_from) and (
            year_to is None or year <= year_to
        )
        if in_range:
            races[(year, row['round'])].add(row['driver_id'])
        if team_id:
            team_seasons[(year, team_id)][row['driver_id']].add(
                row['round']
            )

    co_drivers = defaultdict(set)
    for starters in races.values():
        for key in starters:
            co_drivers[key].update(starters - {key})

    pair_weights = defaultdict(float)
    pair_seasons = defaultdict(set)
    pair_team_weights = defaultdict(lambda: defaultdict(float))
    for (year, team_id), starters in team_seasons.items():
        season_rounds = rounds_by_year.get(year) or max(
            (max(rounds) for rounds in starters.values()), default=1
        )
        keys = sorted(starters)
        for first_index, first in enumerate(keys):
            for second in keys[first_index + 1:]:
                shared = len(starters[first] & starters[second])
                if not shared:
                    continue
                pair = tuple(sorted((first, second)))
                weight = shared / season_rounds
                pair_weights[pair] += weight
                pair_seasons[pair].add(year)
                pair_team_weights[pair][team_id] += weight

    nodes = []
    for key in sorted(by_key):
        item = by_key[key]
        nodes.append({
            'key': key,
            'name': item.get('name') or key,
            'color': item.get('color') or team_color('', key),
            'seasons': item.get('seasons', 0),
            'starts': item.get('starts', 0),
            'first_year': item.get('first_year'),
            'last_year': item.get('last_year'),
            'titles': item.get('titles', 0),
        })

    edges = []
    for pair in sorted(pair_weights):
        first, second = pair
        team_weights = pair_team_weights.get(pair, {})
        team_id = ''
        if team_weights:
            team_id = max(
                team_weights,
                key=lambda item: (team_weights[item], item)
            )
        edges.append({
            'a': first,
            'b': second,
            'weight': round(pair_weights[pair], 4),
            'seasons': sorted(pair_seasons[pair]),
            'team_id': team_id,
            'color': team_colors.get(team_id) or team_color('', team_id or first),
        })

    initial = sorted(co_drivers.get(driver_id, set()) | {driver_id})
    return {
        'driver': driver_id,
        'driver_name': by_key[driver_id]['name'],
        'nodes': nodes,
        'edges': edges,
        'initial': initial,
    }


HEATMAP_POSITION_LIMIT = 20


def heatmap_counts(rows):
    """Aggregate ``(grid_position, position)`` pairs into a heatmap matrix.

    ``rows`` is any iterable of mappings with ``grid_position`` and
    ``position`` keys. The first 20 grid slots and classifications keep their
    own cell; everything else is grouped into ``21+``. That group also holds
    entries without a grid slot (did not qualify) and entries without a
    classification (did not finish).
    """
    grid_labels = [str(value) for value in range(1, HEATMAP_POSITION_LIMIT + 1)]
    grid_labels.append('21+')
    finish_labels = [str(value) for value in range(1, HEATMAP_POSITION_LIMIT + 1)]
    finish_labels.append('21+')

    grid_index = {label: index for index, label in enumerate(grid_labels)}
    finish_index = {label: index for index, label in enumerate(finish_labels)}
    counts = [[0] * len(grid_labels) for _ in finish_labels]

    for row in rows:
        grid = row['grid_position']
        position = row['position']
        if grid is None or grid < 1 or grid > HEATMAP_POSITION_LIMIT:
            grid_label = '21+'
        else:
            grid_label = str(grid)
        if position is None or position < 1 or position > HEATMAP_POSITION_LIMIT:
            finish_label = '21+'
        else:
            finish_label = str(position)
        counts[finish_index[finish_label]][grid_index[grid_label]] += 1

    total = sum(sum(line) for line in counts)
    maximum = max((max(line) for line in counts), default=0)
    matrix = []
    for label, line in zip(finish_labels, counts):
        cells = []
        for grid_label, value in zip(grid_labels, line):
            alpha = 0.0
            if value and maximum:
                alpha = round(0.12 + 0.74 * (value / maximum), 3)
            cells.append({
                'count': value,
                'grid': grid_label,
                'alpha': alpha,
                'pct': round(value / total * 100, 2) if total else 0.0,
            })
        matrix.append({'label': label, 'cells': cells})

    return {
        'grid_labels': grid_labels,
        'finish_labels': finish_labels,
        'rows': matrix,
        'max_count': maximum,
        'total': total,
    }


@lru_cache(maxsize=32)
def season_cumulative_points(year, top_n=8):
    """Cumulative points per round for the top drivers of a season."""
    standings = season_standings(year)[:top_n]
    rows = _rows(year_from=year, year_to=year)
    rounds = sorted({row['round'] for row in rows})
    points = defaultdict(float)  # (driver, round) -> points
    for row in rows:
        points[(row['driver_id'], row['round'])] += row['points'] or 0

    datasets = []
    team_order = defaultdict(int)
    for standing in standings:
        # Lines keep the team colour; same-team drivers alternate solid/dotted
        # in standings order (1st solid, 2nd dotted, 3rd solid, ...).
        team = standing.get('team_name') or standing['color']
        dash = [2, 3] if team_order[team] % 2 else []
        team_order[team] += 1
        running = 0.0
        data = []
        for round_number in rounds:
            running += points.get((standing['key'], round_number), 0.0)
            data.append(round(running, 2))
        datasets.append({
            'label': standing['name'],
            'color': standing['color'],
            'dash': dash,
            'data': data,
        })
    return {
        'labels': [f'R{round_number}' for round_number in rounds],
        'datasets': datasets,
    }


@lru_cache(maxsize=64)
def driver_career(driver_id):
    """Career summary + season-by-season breakdown for one driver."""
    rows = _rows(driver=driver_id)
    if not rows:
        return None

    active_years = {row['year'] for row in rows}
    all_rows = _rows(years=sorted(active_years))

    # Season points for every driver, used for championship positions.
    season_points = defaultdict(float)
    for row in all_rows:
        season_points[(row['year'], row['driver_id'])] += row['points'] or 0
    leaders = {}
    for (year, _driver), value in season_points.items():
        leaders[year] = max(leaders.get(year, 0.0), value)

    # Maximum points available per season (actual season points system).
    season_round_max = {}
    for row in all_rows:
        key = (row['year'], row['round'])
        points = row['points'] or 0.0
        if points > season_round_max.get(key, 0.0):
            season_round_max[key] = points
    season_max_points = defaultdict(float)
    season_rounds = defaultdict(set)
    for (year, round_number), points in season_round_max.items():
        season_max_points[year] += points
        season_rounds[year].add(round_number)
    year_positions = {}
    for year in active_years:
        ordered = sorted(
            ((key[1], value) for key, value in season_points.items() if key[0] == year),
            key=lambda pair: -pair[1],
        )
        position = 0
        previous_value = None
        for index, (key, value) in enumerate(ordered, start=1):
            if value != previous_value:
                position = index
                previous_value = value
            year_positions[(year, key)] = position

    seasons = {}
    for row in rows:
        season = seasons.get(row['year'])
        if season is None:
            season = {
                'year': row['year'],
                'team_name': row['team_name'] or '',
                'color': team_color(row['team_color'], row['team_id']),
                'starts': 0,
                'wins': 0,
                'podiums': 0,
                'points': 0.0,
                'rounds': set(),
                'round_positions': {},
                'round_rows': {},
                'best_finish': None,
            }
            seasons[row['year']] = season
        season['rounds'].add(row['round'])
        season['points'] += row['points'] or 0
        if row['position'] is not None:
            best = season['round_positions'].get(row['round'])
            if best is None or row['position'] < best:
                season['round_positions'][row['round']] = row['position']
        previous = season['round_rows'].get(row['round'])
        if previous is None or (
            row['position'] is not None
            and (previous['position'] is None or row['position'] < previous['position'])
        ):
            season['round_rows'][row['round']] = row
        if row['position'] == 1:
            season['wins'] += 1
        if row['position'] is not None and row['position'] <= 3:
            season['podiums'] += 1
        if row['position'] is not None and (
            season['best_finish'] is None or row['position'] < season['best_finish']
        ):
            season['best_finish'] = row['position']
        season['team_name'] = row['team_name'] or season['team_name']
        if row['team_color']:
            season['color'] = team_color(row['team_color'], row['team_id'])

    season_list = []
    for year in sorted(seasons):
        season = seasons[year]
        starts = len(season['rounds'])
        season['starts'] = starts
        season['season_rounds'] = len(season_rounds.get(year, season['rounds']))
        season['weighted_points'] = sum(
            _latest_points(position)
            for position in season['round_positions'].values()
        )
        season['max_points'] = round(season_max_points.get(year, 0.0), 3)
        season['points_pct'] = round(
            (season['points'] / season['max_points'] * 100), 3
        ) if season['max_points'] else 0.0
        season['win_pct'] = round((season['wins'] / starts * 100), 3) if starts else 0.0
        season['podium_pct'] = round((season['podiums'] / starts * 100), 3) if starts else 0.0
        season['position'] = year_positions.get((year, driver_id))

        race_results = []
        for round_number in sorted(season.get('round_rows', {})):
            row = season['round_rows'][round_number]
            race_results.append({
                'round': round_number,
                'race_name': row['race_name'] or f'Round {round_number}',
                'position': row['position'],
                'classified_position': row['classified_position'],
                'points': row['points'] or 0.0,
                'status': row['status'] or '',
            })
        season['races'] = race_results

        season.pop('rounds', None)
        season.pop('round_positions', None)
        season.pop('round_rows', None)
        season_list.append(season)

    # Cross-check with the official champions list (results/data/WDC.csv).
    for season in season_list:
        official = actual_wdc(season['year'])
        season['wdc'] = official['name'] if official else None
        season['is_wdc'] = is_actual_wdc(season['year'], rows[0]['driver_name'])
        season['computed_champion'] = bool(season['position'] == 1 and season['points'] > 0)
        season['wdc_mismatch'] = bool(
            season['computed_champion'] and official and not season['is_wdc']
        )

    latest = max(rows, key=lambda row: (row['year'], row['round']))
    latest_color = next(
        (row['team_color'] for row in reversed(rows) if row['team_color']),
        '',
    )
    representative = driver_representative_teams().get(driver_id, {})
    latest_year = max(active_years)

    latest_by_round = {}
    latest_number_counts = Counter()
    latest_number = ''
    latest_number_round = -1
    for row in rows:
        if row['year'] != latest_year:
            continue
        number = (row['driver_number'] or '').strip()
        if number:
            latest_number_counts[number] += 1
            if row['round'] > latest_number_round:
                latest_number_round = row['round']
                latest_number = number
        previous = latest_by_round.get(row['round'])
        if previous is None or (
            row['position'] is not None
            and (previous['position'] is None or row['position'] < previous['position'])
        ):
            latest_by_round[row['round']] = row
    if latest_number_counts:
        latest_number = max(
            latest_number_counts,
            key=lambda value: (
                latest_number_counts[value],
                value == latest_number,
            ),
        )
    latest_results = []
    for round_number in sorted(latest_by_round):
        row = latest_by_round[round_number]
        latest_results.append({
            'round': round_number,
            'race_name': row['race_name'] or f'Round {round_number}',
            'team_name': row['team_name'] or '',
            'grid_position': row['grid_position'],
            'position': row['position'],
            'classified_position': row['classified_position'],
            'points': row['points'] or 0.0,
            'status': row['status'] or '',
            'time_seconds': row['time_seconds'],
            'winning_margin': row['winning_margin'],
        })

    starts = sum(season['starts'] for season in season_list)
    wins = sum(season['wins'] for season in season_list)
    podiums = sum(season['podiums'] for season in season_list)
    points = sum(season['points'] for season in season_list)
    title_years = [season['year'] for season in season_list if season['is_wdc']]
    championships = len(title_years)
    best_finish = min(
        (season['best_finish'] for season in season_list if season['best_finish']),
        default=None,
    )

    return {
        'driver_id': driver_id,
        'name': latest['driver_name'],
        'number': latest_number,
        'team_name': representative.get('team_name') or latest['team_name'] or '',
        'color': representative.get('color') or team_color(latest_color, latest['team_id']),
        'first_year': min(active_years),
        'last_year': latest_year,
        'years': sorted(active_years),
        'latest_year': latest_year,
        'latest_results': latest_results,
        'seasons': len(season_list),
        'starts': starts,
        'wins': wins,
        'podiums': podiums,
        'points': points,
        'championships': championships,
        'title_years': title_years,
        'wdc_mismatch_seasons': [season for season in season_list if season['wdc_mismatch']],
        'best_finish': best_finish,
        'season_list': season_list,
    }


@lru_cache(maxsize=4)
def entity_directory(group_by='driver'):
    """Every driver (or team) with career totals, including zero-win entries."""
    group_by = 'team' if str(group_by).lower() == 'team' else 'driver'
    rows = _rows()

    races = {}
    for row in rows:
        key = row['team_id'] if group_by == 'team' else row['driver_id']
        if not key:
            continue
        race_key = (key, row['year'], row['round'])
        entry = races.get(race_key)
        if entry is None:
            entry = {
                'key': key,
                'year': row['year'],
                'round': row['round'],
                'best_position': None,
                'points': 0.0,
                'name': row['driver_name'] if group_by == 'driver' else row['team_name'],
                'team_name': row['team_name'],
                'color': row['team_color'],
            }
            races[race_key] = entry
        if row['position'] is not None and (
            entry['best_position'] is None or row['position'] < entry['best_position']
        ):
            entry['best_position'] = row['position']
        entry['points'] += row['points'] or 0
        entry['name'] = row['driver_name'] if group_by == 'driver' else row['team_name']
        entry['team_name'] = row['team_name']
        if row['team_color']:
            entry['color'] = row['team_color']

    items = {}
    for entry in races.values():
        key = entry['key']
        item = items.get(key)
        if item is None:
            item = {
                'key': key,
                'name': entry['name'] or key,
                'team_name': entry['team_name'] or '',
                'color': team_color(entry['color'], key),
                'starts': 0,
                'wins': 0,
                'podiums': 0,
                'points': 0.0,
                'weighted_points': 0.0,
                'seasons': set(),
                'first_year': entry['year'],
                'last_year': entry['year'],
            }
            items[key] = item
        item['starts'] += 1
        pos = entry['best_position']
        if pos == 1:
            item['wins'] += 1
        if pos is not None and pos <= 3:
            item['podiums'] += 1
        item['points'] += entry['points']
        item['weighted_points'] += _latest_points(pos)
        item['seasons'].add(entry['year'])
        item['first_year'] = min(item['first_year'], entry['year'])
        item['last_year'] = max(item['last_year'], entry['year'])
        item['name'] = entry['name'] or item['name']
        item['team_name'] = entry['team_name'] or item['team_name']
        if entry['color']:
            item['color'] = team_color(entry['color'], key)

    result = []
    for item in items.values():
        item['years'] = sorted(item['seasons'])
        item['seasons'] = len(item['seasons'])
        result.append(item)

    if group_by == 'driver':
        representative = driver_representative_teams()
        numbers = driver_numbers()
        champion_ids = champion_driver_ids()
        for item in result:
            team = representative.get(item['key'])
            if team:
                item['team_name'] = team['team_name']
                item['color'] = team['color']
            item['number'] = numbers.get(item['key'], '')
            item['titles'] = sum(
                1 for year in item['years'] if champion_ids.get(year) == item['key']
            )
    else:
        for item in result:
            item['number'] = ''
            item['titles'] = 0

    result.sort(key=lambda item: (-item['titles'], -item['wins'], -item['starts'], item['name']))
    for index, item in enumerate(result, start=1):
        item['rank'] = index
    return result


def clear_cache():
    """Called after importing data so the UI reflects the new table."""
    for func in (
        _rounds_by_year, get_stat, season_standings, constructor_standings,
        season_cumulative_points, driver_career, available_years,
        dataset_summary, entity_directory, driver_representative_teams,
        driver_numbers, actual_wdc, champion_driver_ids, _wdc_table,
        teammate_network,
    ):
        func.cache_clear()
    race_names.clear_cache()


@lru_cache(maxsize=1)
def available_years():
    return list(
        RaceResult.objects.values_list('year', flat=True)
        .distinct()
        .order_by('-year')
    )


@lru_cache(maxsize=1)
def dataset_summary():
    bounds = RaceResult.objects.aggregate(min_year=Min('year'), max_year=Max('year'))
    return {
        'min_year': bounds['min_year'],
        'max_year': bounds['max_year'],
        'seasons': RaceResult.objects.values('year').distinct().count(),
        'races': RaceResult.objects.values('year', 'round').distinct().count(),
        'drivers': RaceResult.objects.values('driver_id').distinct().count(),
        'teams': RaceResult.objects.values('team_id').distinct().count(),
        'results': RaceResult.objects.count(),
    }


# ---------------------------------------------------------------------------
# Official drivers' champions (source of truth: results/data/WDC.csv)
# ---------------------------------------------------------------------------

_WDC_ALIASES = {
    # WDC.csv name -> aliases that appear in the race table
    'giuseppe farina': ['nino farina'],
    'kimi antonelli': ['andrea kimi antonelli'],
}


def _fold_name(value):
    """Lowercase and strip accents so variant spellings compare equal."""
    import unicodedata
    text = unicodedata.normalize('NFKD', value or '')
    text = ''.join(ch for ch in text if not unicodedata.combining(ch))
    text = text.replace('\u00f8', 'o').replace('\u00d8', 'O')
    text = text.replace('\u00e6', 'ae').replace('\u00c6', 'Ae')
    text = text.replace('\u00df', 'ss').replace('\u0142', 'l').replace('\u0141', 'L')
    return ' '.join(text.lower().split())


@lru_cache(maxsize=1)
def _wdc_table():
    path = _Path(__file__).resolve().parent / 'data' / 'WDC.csv'
    table = {}
    try:
        with path.open(encoding='utf-8-sig', newline='') as handle:
            for row in csv.DictReader(handle):
                year = (row.get('Year') or '').strip()
                raw = (row.get('Driver (number of titles)') or '').strip()
                if not year or not raw:
                    continue
                # "Max Verstappen (3)" -> "Max Verstappen"
                name = raw.rsplit('(', 1)[0].strip()
                try:
                    table[int(year)] = name
                except ValueError:
                    continue
    except OSError:
        return table
    return table


@lru_cache(maxsize=512)
def actual_wdc(year):
    """Return the official champion name for a season, from WDC.csv."""
    try:
        name = _wdc_table().get(int(year))
    except (TypeError, ValueError):
        name = None
    if not name:
        return None
    return {'name': name, 'season': int(year)}


def _name_matches(official_name, candidate_name):
    """Compare two driver names, tolerating aliases and middle-name differences."""
    target = _fold_name(official_name)
    candidate = _fold_name(candidate_name)
    if not target or not candidate:
        return False
    if candidate == target:
        return True
    for alias in _WDC_ALIASES.get(target, []):
        if _fold_name(alias) == candidate:
            return True
    # Tolerate middle-name differences (e.g. "Juan Fangio" vs "Juan Manuel Fangio").
    official_tokens = target.split()
    candidate_tokens = candidate.split()
    return (
        len(official_tokens) >= 2
        and len(candidate_tokens) >= 2
        and official_tokens[0] == candidate_tokens[0]
        and official_tokens[-1] == candidate_tokens[-1]
    )


def is_actual_wdc(year, driver_name):
    """True when ``driver_name`` is the official champion for ``year``."""
    official = actual_wdc(year)
    if not official or not driver_name:
        return False
    return _name_matches(official['name'], driver_name)


@lru_cache(maxsize=1)
def champion_driver_ids():
    """Season -> driver id of the official champion, when present in the data."""
    names_by_year = defaultdict(dict)
    for row in _rows():
        driver_id = row['driver_id']
        name = row['driver_name']
        if driver_id and name:
            names_by_year[row['year']][_fold_name(name)] = driver_id
    champion_ids = {}
    for year, names in names_by_year.items():
        official = actual_wdc(year)
        if not official:
            continue
        for folded_name, driver_id in names.items():
            if _name_matches(official['name'], folded_name):
                champion_ids[year] = driver_id
                break
    return champion_ids

import json

from django.core.paginator import Paginator
from django.db.models import Count, F, Max, Min, Q
from django.http import Http404
from django.shortcuts import render
from django.urls import reverse

from . import stats
from .models import RaceResult
from .race_names import race_name
from .utils import normalize_text

PAGE_SIZE = 60


def _as_int(value, default=None):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _as_float(value, default=None):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _clamp(value, low, high):
    return max(low, min(high, value))


def _query_string(request):
    params = request.GET.copy()
    params.pop('page', None)
    return params.urlencode()


def _query_params(request):
    """GET parameters except ``page``, flattened into (key, value) pairs."""
    params = request.GET.copy()
    params.pop('page', None)
    return [
        (key, value)
        for key in params
        for value in params.getlist(key)
    ]


def _empty_context():
    return {'summary': stats.dataset_summary(), 'active': 'dashboard'}


def dashboard(request):
    summary = stats.dataset_summary()
    if not summary['results']:
        return render(request, 'results/empty.html', _empty_context())

    min_year, max_year = summary['min_year'], summary['max_year']

    mode = request.GET.get('mode', 'win').lower()
    if mode not in stats.MODES:
        mode = 'win'
    weighting = 'year' if request.GET.get('weighting') == 'year' else 'race'
    equal_year_weight = weighting == 'year'
    average = request.GET.get('average') == '1'
    threshold = max(1, _as_int(request.GET.get('threshold'), 1))

    year_from = _clamp(_as_int(request.GET.get('year_from'), min_year), min_year, max_year)
    year_to = _clamp(_as_int(request.GET.get('year_to'), max_year), min_year, max_year)
    if year_from > year_to:
        year_from, year_to = year_to, year_from

    all_items = stats.get_stat(
        mode=mode,
        year_from=year_from,
        year_to=year_to,
        equal_year_weight=equal_year_weight,
        average=average,
        average_threshold=threshold,
        limit=None,
    )
    chart_items = all_items[:20]
    table_items = all_items[:50]

    metric = stats.MODES[mode]
    stat_noun = {'win': 'wins', 'podium': 'podiums', 'point': 'points'}[mode]
    if average:
        per = 'season' if equal_year_weight else 'race'
        metric_label = f'Average {metric.lower()} per {per}'
    else:
        metric_label = metric
    if equal_year_weight:
        tooltip_suffix = f' full seasons worth of {stat_noun}'
        if average:
            tooltip_suffix += ' per season'
    else:
        tooltip_suffix = f' {stat_noun}'
        if average:
            tooltip_suffix += ' per race'

    chart = {
        'labels': [item['name'] for item in chart_items],
        'values': [round(item['value'], 3) for item in chart_items],
        'colors': [item['color'] for item in chart_items],
        'label': metric_label,
        'suffix': tooltip_suffix,
    }
    chart_height = max(320, len(chart_items) * 30)

    context = {
        'active': 'dashboard',
        'summary': summary,
        'mode': mode,
        'modes': stats.MODES,
        'weighting': weighting,
        'average': average,
        'threshold': threshold,
        'year_from': year_from,
        'year_to': year_to,
        'min_year': min_year,
        'max_year': max_year,
        'metric_label': metric_label,
        'tooltip_suffix': tooltip_suffix,
        'items': table_items,
        'total_entities': len(all_items),
        'chart': chart,
        'chart_height': chart_height,
    }
    return render(request, 'results/dashboard.html', context)


DEFAULT_TREND_WINDOW = {'race': 20, 'month': 24}
TREND_WINDOW_RANGE = {'race': (1, 200), 'month': (12, 60)}


def charts(request):
    """Chart hub with a preview of every chart type."""
    summary = stats.dataset_summary()
    if not summary['results']:
        return render(request, 'results/empty.html', _empty_context())

    return render(request, 'results/charts.html', {
        'active': 'charts',
        'summary': summary,
    })


def _team_result_summary(team_id):
    """Per-season race results for a team: best/worst car per race."""
    rows = RaceResult.objects.filter(team_id=team_id).order_by('year', 'round', 'position').values(
        'year', 'round', 'race_name', 'team_name', 'team_color',
        'position', 'points', 'status', 'driver_name',
    )
    rows = list(rows)
    if not rows:
        return None
    by_year = {}
    for row in rows:
        year = row['year']
        by_year.setdefault(year, {})
        rnd = row['round']
        race = by_year[year].setdefault(rnd, {
            'round': rnd,
            'name': row['race_name'] or f'Round {rnd}',
            'entries': [],
        })
        race['entries'].append({
            'position': row['position'],
            'points': row['points'] or 0.0,
            'status': row['status'] or '',
            'driver_name': row['driver_name'] or '',
        })
    seasons = []
    for year in sorted(by_year):
        races = []
        for rnd in sorted(by_year[year]):
            race = by_year[year][rnd]
            entries = race['entries']
            # sort by position (None last), then points desc
            def key(e):
                pos = e['position']
                return (1, 0) if pos is None else (0, pos)
            entries_sorted = sorted(entries, key=key)
            best = entries_sorted[0] if entries_sorted else None
            # "Worse" result = the team's second car/result (second-best), not the
            # absolute worst among many entries (e.g. 1950s privateer Ferraris).
            worst = entries_sorted[1] if len(entries_sorted) > 1 else (entries_sorted[0] if entries_sorted else None)
            races.append({
                'round': rnd,
                'name': race['name'],
                'best': best,
                'worst': worst,
            })
        seasons.append({'year': year, 'races': races})
    last = rows[-1]
    return {
        'team': team_id,
        'name': last['team_name'] or team_id,
        'color': stats.team_color(last['team_color'], team_id),
        'mode': 'team',
        'seasons': seasons,
    }


def charts_results_by_season(request):
    """Per-race finish summary for a selected driver or team."""
    summary = stats.dataset_summary()
    if not summary['results']:
        return render(request, 'results/empty.html', _empty_context())

    driver_items = stats.entity_directory(group_by='driver')
    team_items = stats.entity_directory(group_by='team')
    driver_by_key = {item['key']: item for item in driver_items}
    team_by_key = {item['key']: item for item in team_items}

    filter_type = (request.GET.get('type') or 'driver').strip().lower()
    if filter_type not in ('driver', 'team'):
        filter_type = 'driver'

    driver_id = request.GET.get('driver') or ''
    if driver_id not in driver_by_key:
        driver_id = ''
    driver_query = request.GET.get('q') or ''
    if not driver_id and driver_query:
        needle = normalize_text(driver_query)
        match = next(
            (
                item
                for item in driver_items
                if normalize_text(item['name']) == needle
                or normalize_text(item['key']) == needle
            ),
            None,
        )
        if match:
            driver_id = match['key']

    team_id = request.GET.get('team') or ''
    if team_id not in team_by_key:
        team_id = ''
    team_query = request.GET.get('team_q') or ''
    if not team_id and team_query:
        needle = normalize_text(team_query)
        match = next(
            (
                item
                for item in team_items
                if normalize_text(item['name']) == needle
                or normalize_text(item['key']) == needle
            ),
            None,
        )
        if match:
            team_id = match['key']

    # only 1 filter active
    if filter_type == 'team':
        driver_id = ''
        driver_query = ''
    else:
        team_id = ''
        team_query = ''
        filter_type = 'driver'

    career = stats.driver_career(driver_id) if driver_id else None
    if driver_id and career and not driver_query:
        driver_query = career['name']

    team_summary = _team_result_summary(team_id) if team_id else None
    if team_id and team_summary and not team_query:
        team_query = team_summary['name']

    result_summary = None
    if career:
        result_summary = {
            'driver': career['driver_id'],
            'name': career['name'],
            'color': career['color'],
            'mode': 'driver',
            'seasons': [
                {
                    'year': season['year'],
                    'races': [
                        {
                            'round': race['round'],
                            'name': race['race_name'],
                            'position': race['position'],
                            'points': race['points'],
                            'status': race['status'],
                        }
                        for race in season.get('races', [])
                    ],
                }
                for season in career.get('season_list', [])
            ],
        }
    elif team_summary:
        result_summary = team_summary

    selected_name = ''
    if filter_type == 'team' and team_summary:
        selected_name = team_summary['name']
    elif career:
        selected_name = career['name']

    return render(request, 'results/charts_results_by_season.html', {
        'active': 'charts',
        'summary': summary,
        'filter_type': filter_type,
        'driver': driver_id,
        'driver_name': (career['name'] if career else ''),
        'query': driver_query,
        'team': team_id,
        'team_name': (team_summary['name'] if team_summary else ''),
        'team_query': team_query,
        'selected_name': selected_name,
        'driver_options': sorted(
            (
                {'label': item['name'], 'value': item['key']}
                for item in driver_items
            ),
            key=lambda option: option['label'].lower(),
        ),
        'team_options': sorted(
            (
                {'label': item['name'], 'value': item['key']}
                for item in team_items
            ),
            key=lambda option: option['label'].lower(),
        ),
        'result_summary': result_summary,
        'result_summary_json': json.dumps(result_summary, ensure_ascii=False),
    })


def charts_network(request):
    """Teammate network for a driver selected on the page."""
    summary = stats.dataset_summary()
    if not summary['results']:
        return render(request, 'results/empty.html', _empty_context())

    min_year, max_year = summary['min_year'], summary['max_year']
    driver_items = stats.entity_directory(group_by='driver')
    by_key = {item['key']: item for item in driver_items}
    driver_id = request.GET.get('driver') or ''
    if driver_id not in by_key:
        driver_id = ''
    query = request.GET.get('q') or ''
    if not driver_id and query:
        needle = normalize_text(query)
        match = next(
            (
                item
                for item in driver_items
                if normalize_text(item['name']) == needle
                or normalize_text(item['key']) == needle
            ),
            None,
        )
        if match:
            driver_id = match['key']

    if driver_id and driver_id in by_key:
        range_min = by_key[driver_id].get('first_year') or min_year
        range_max = by_key[driver_id].get('last_year') or max_year
    else:
        range_min, range_max = min_year, max_year

    year_from = _clamp(_as_int(request.GET.get('year_from'), range_min), range_min, range_max)
    year_to = _clamp(_as_int(request.GET.get('year_to'), range_max), range_min, range_max)
    if year_from > year_to:
        year_from, year_to = year_to, year_from

    network = stats.teammate_network(driver_id or None, year_from, year_to)
    if driver_id and not query:
        query = by_key[driver_id]['name']

    return render(request, 'results/charts_network.html', {
        'active': 'charts',
        'summary': summary,
        'network': network,
        'driver': driver_id,
        'driver_name': network.get('driver_name') or '',
        'query': query,
        'driver_options': sorted(
            (
                {
                    'label': item['name'],
                    'value': item['key'],
                    'first_year': item.get('first_year'),
                    'last_year': item.get('last_year'),
                }
                for item in driver_items
            ),
            key=lambda option: option['label'].lower(),
        ),
        'year_from': year_from,
        'year_to': year_to,
        'min_year': min_year,
        'max_year': max_year,
        'range_min': range_min,
        'range_max': range_max,
    })


def charts_rolling_average(request):
    """Rolling-average chart with a race- or month-based window."""
    summary = stats.dataset_summary()
    if not summary['results']:
        return render(request, 'results/empty.html', _empty_context())

    min_year, max_year = summary['min_year'], summary['max_year']

    mode = request.GET.get('mode', 'win').lower()
    if mode not in stats.MODES:
        mode = 'win'

    year_from = _clamp(_as_int(request.GET.get('year_from'), min_year), min_year, max_year)
    year_to = _clamp(_as_int(request.GET.get('year_to'), max_year), min_year, max_year)
    if year_from > year_to:
        year_from, year_to = year_to, year_from

    window_mode = 'month' if request.GET.get('window_mode') == 'month' else 'race'
    window_size = _as_int(request.GET.get('window'), DEFAULT_TREND_WINDOW[window_mode])
    if not window_size or window_size < 1:
        window_size = DEFAULT_TREND_WINDOW[window_mode]
    low, high = TREND_WINDOW_RANGE[window_mode]
    window_size = _clamp(window_size, low, high)

    requested_keys = []
    for key in request.GET.get('drivers', '').split(','):
        key = key.strip()
        if key and key not in requested_keys:
            requested_keys.append(key)
        if len(requested_keys) >= 50:
            break

    all_items = stats.get_stat(
        mode=mode,
        year_from=year_from,
        year_to=year_to,
        equal_year_weight=False,
        average=False,
        average_threshold=1,
        limit=None,
    )
    driver_directory = stats.entity_directory(group_by='driver')
    directory_by_key = {item['key']: item for item in driver_directory}
    selected_keys = [key for key in requested_keys if key in directory_by_key]

    item_by_key = {item['key']: item for item in all_items}
    # Default lines are the 20 drivers with the highest peak rolling average
    # for the selected statistic. The peak uses the chart's fixed 20-race
    # denominator, so a single early win counts as 1/20 rather than 100%.
    chart_items = []
    for key in stats.driver_peak_order(
        year_from, year_to, mode, DEFAULT_TREND_WINDOW['race']
    ):
        item = item_by_key.get(key)
        if item is not None:
            chart_items.append(item)
        if len(chart_items) >= 20:
            break
    seen = {item['key'] for item in chart_items}
    for key in selected_keys:
        if key in seen:
            continue
        item = item_by_key.get(key)
        if item is None:
            entry = directory_by_key[key]
            item = {
                'key': key,
                'name': entry['name'],
                'color': entry['color'] or '#8ec5ff',
            }
        chart_items.append(item)
        seen.add(key)
    top_driver_ids = [item['key'] for item in chart_items]
    series = stats.driver_race_series(year_from, year_to, driver_ids=top_driver_ids)
    chart_by_key = {item['key']: item for item in chart_items}
    order = {key: index for index, key in enumerate(top_driver_ids)}
    trend_drivers = []
    for entry in sorted(
        series['drivers'],
        key=lambda item: order.get(item['key'], len(order)),
    ):
        info = chart_by_key.get(entry['key'])
        if not info:
            continue
        # Reuse the bar-chart colour so each trend line matches its bar.
        color = (info.get('color') or '').strip() or '#8ec5ff'
        trend_drivers.append({
            'key': entry['key'],
            'name': info['name'],
            'color': color,
            'range_start': entry.get('range_start', 0),
            'years': entry['years'],
            'rounds': entry.get('rounds', []),
            'months': entry.get('months', []),
            'win': entry['win'],
            'podium': entry['podium'],
            'point': entry['point'],
        })
    trend = {
        'labels': series['labels'],
        'calendar': series.get('calendar', []),
        'drivers': trend_drivers,
        'mode': mode,
        'metric': {
            'win': 'Wins',
            'podium': 'Podiums',
            'point': 'Adjusted points',
        }[mode],
        'unit': {
            'win': ' wins per race',
            'podium': ' podiums per race',
            'point': ' adjusted pts per race',
        }[mode],
        'window': window_size,
        'window_mode': window_mode,
        'driver_count': len(trend_drivers),
        'point_max': max(stats.POINT_SYSTEM),
    }

    context = {
        'active': 'charts',
        'summary': summary,
        'mode': mode,
        'modes': stats.MODES,
        'year_from': year_from,
        'year_to': year_to,
        'min_year': min_year,
        'max_year': max_year,
        'window_mode': window_mode,
        'window_size': window_size,
        'metric_label': stats.MODES[mode],
        'drivers_param': ','.join(selected_keys),
        'driver_options': sorted(
            (
                {'label': item['name'], 'value': item['key']}
                for item in driver_directory
            ),
            key=lambda option: option['label'].lower(),
        ),
        'trend': trend,
    }
    return render(request, 'results/charts_rolling_average.html', context)


def _filtered_results(
    request,
    include_round=True,
    include_grid=True,
    year_range=False,
    include_finish=True,
    include_margin=True,
):
    """Apply the Results filter form to ``RaceResult``.

    The heatmap reuses this with the round, grid, finish and margin filters
    off: the round is no longer a filter, grid/finish are axes, and finishing
    filters would distort the classification distribution. It also asks for
    ``year_range`` so a season span replaces the single-season select.
    """
    qs = RaceResult.objects.all()

    year = None
    year_from = None
    year_to = None
    if year_range:
        year_from = _as_int(request.GET.get('year_from'))
        year_to = _as_int(request.GET.get('year_to'))
    else:
        year = _as_int(request.GET.get('year'))
        year_from = _as_int(request.GET.get('year_from'))
        year_to = _as_int(request.GET.get('year_to'))
    if year_from is not None and year_from < 1:
        year_from = None
    if year_to is not None and year_to < 1:
        year_to = None
    if year:
        qs = qs.filter(year=year)
    if year_from:
        qs = qs.filter(year__gte=year_from)
    if year_to:
        qs = qs.filter(year__lte=year_to)

    round_number = None
    if include_round:
        round_number = _as_int(request.GET.get('round'))
        if round_number:
            qs = qs.filter(round=round_number)

    team = request.GET.get('team') or ''
    if team:
        qs = qs.filter(team_id=team)

    driver = request.GET.get('driver') or ''
    driver_name = ''
    query = (request.GET.get('q') or '').strip()
    if query:
        # A typed driver search supersedes an exact driver filter (for example
        # when arriving from a driver page) so the two filters don't stack and
        # hide the results for the driver the user just searched for.
        driver = ''
    if driver:
        qs = qs.filter(driver_id=driver)
        driver_name = (
            RaceResult.objects.filter(driver_id=driver)
            .values_list('driver_name', flat=True)
            .first()
            or driver
        )

    if query:
        qs = qs.filter(driver_search__icontains=normalize_text(query))

    race_names = sorted(
        {
            name
            for name in RaceResult.objects.exclude(race_name='').values_list('race_name', flat=True)
        }
    )
    race = (request.GET.get('race') or '').strip()
    if race:
        needle = normalize_text(race)
        matched_races = [name for name in race_names if needle in normalize_text(name)]
        qs = qs.filter(race_name__in=matched_races)

    grid = None
    grid_bucket = ''
    if include_grid:
        grid = _as_int(request.GET.get('grid'))
        if grid is not None and grid < 1:
            grid = None
        if grid is not None:
            qs = qs.filter(grid_position=grid)
        if (request.GET.get('grid_bucket') or '').strip() in ('21+', '21plus'):
            grid_bucket = '21+'
            qs = qs.filter(
                Q(grid_position__gte=stats.HEATMAP_POSITION_LIMIT + 1)
                | Q(grid_position__lt=1)
                | Q(grid_position__isnull=True)
            )

    position = (request.GET.get('position') or '').strip()
    if position in ('21+', '21plus'):
        position = '21+'
        qs = qs.filter(
            Q(position__gte=stats.HEATMAP_POSITION_LIMIT + 1)
            | Q(position__lt=1)
            | Q(position__isnull=True)
        )
    else:
        exact_position = _as_int(position)
        if exact_position is not None and exact_position > 0:
            position = exact_position
            qs = qs.filter(position=exact_position)
        else:
            position = ''

    finish = ''
    if include_finish:
        finish = request.GET.get('finish') or ''
        if finish == 'win':
            qs = qs.filter(position=1)
        elif finish == 'podium':
            qs = qs.filter(position__lte=3)
        elif finish == 'points':
            qs = qs.filter(position__lte=10)

    margin_op = ''
    margin_value = None
    if include_margin:
        margin_op = request.GET.get('margin_op') or ''
        if margin_op not in ('lt', 'gt'):
            margin_op = ''
        margin_value = _as_float(request.GET.get('margin_value'))
        if margin_value is not None and margin_value < 0:
            margin_value = None
        if margin_op and margin_value is not None:
            qs = qs.filter(**{f'winning_margin__{margin_op}': margin_value})
        else:
            margin_op = ''

    return qs, {
        'year': year,
        'year_from': year_from,
        'year_to': year_to,
        'round': round_number,
        'team': team,
        'driver': driver,
        'driver_name': driver_name,
        'query': query,
        'race': race,
        'grid': grid,
        'grid_bucket': grid_bucket,
        'position': position,
        'finish': finish,
        'margin_op': margin_op,
        'margin_value': margin_value,
        'race_names': race_names,
    }


def _era_pole_win_average(driver_id, year_from, year_to):
    """Average the per-season pole-to-win ratios across a driver's era.

    The era is the driver's first-to-last season, narrowed by any selected
    season range. Each season's ratio is the share of P1 grid starts that
    converted into a P1 finish; seasons without a P1 starter are skipped.
    """
    bounds = RaceResult.objects.filter(driver_id=driver_id).aggregate(
        first_year=Min('year'), last_year=Max('year')
    )
    first_year = bounds['first_year']
    last_year = bounds['last_year']
    if not first_year or not last_year:
        return None
    if year_from:
        first_year = max(first_year, year_from)
    if year_to:
        last_year = min(last_year, year_to)
    if first_year > last_year:
        return None

    rows = (
        RaceResult.objects.filter(
            year__gte=first_year, year__lte=last_year, grid_position=1
        )
        .values('year')
        .annotate(
            starts=Count('id'),
            wins=Count('id', filter=Q(position=1)),
        )
    )
    ratios = [
        row['wins'] / row['starts'] * 100
        for row in rows
        if row['starts']
    ]
    return sum(ratios) / len(ratios) if ratios else None


def results_list(request):
    qs, filters = _filtered_results(request)

    clear_cell_url = ''
    if filters['position']:
        params = request.GET.copy()
        for key in ('position', 'grid', 'grid_bucket', 'page'):
            params.pop(key, None)
        query = params.urlencode()
        clear_cell_url = reverse('results') + (f'?{query}' if query else '')

    qs = qs.order_by(
        '-year', '-round', F('position').asc(nulls_last=True), 'classified_position', 'driver_name'
    )

    paginator = Paginator(qs, PAGE_SIZE)
    page_obj = paginator.get_page(request.GET.get('page'))

    summary = stats.dataset_summary()
    team_items = stats.entity_directory(group_by='team')
    teams = sorted(
        ({'id': item['key'], 'name': item['name']} for item in team_items),
        key=lambda item: item['name'],
    )
    driver_names = sorted(
        {item['name'] for item in stats.entity_directory(group_by='driver')}
    )

    team_name = next(
        (item['name'] for item in teams if item['id'] == filters['team']),
        filters['team'],
    )

    context = {
        'active': 'results',
        'page_obj': page_obj,
        'total_results': paginator.count,
        'years': stats.available_years(),
        'min_year': summary['min_year'],
        'max_year': summary['max_year'],
        'teams': teams,
        'driver_names': driver_names,
        'team_name': team_name,
        'querystring': _query_string(request),
        'query_params': _query_params(request),
        'clear_cell_url': clear_cell_url,
        **filters,
    }
    return render(request, 'results/results.html', context)


def charts_heatmap(request):
    """Grid position against race classification for the filtered entries."""
    summary = stats.dataset_summary()
    if not summary['results']:
        return render(request, 'results/empty.html', _empty_context())

    qs, filters = _filtered_results(
        request,
        include_round=False,
        include_grid=False,
        year_range=True,
        include_finish=False,
        include_margin=False,
    )
    heatmap = stats.heatmap_counts(
        qs.values('grid_position', 'position')
    )
    pole_starts = 0
    pole_wins = 0
    for row in heatmap['rows']:
        for cell in row['cells']:
            if cell['grid'] == '1':
                pole_starts += cell['count']
                if row['label'] == '1':
                    pole_wins += cell['count']
    pole_win_ratio = (pole_wins / pole_starts * 100) if pole_starts else None

    driver_items = stats.entity_directory(group_by='driver')
    # A driver chosen from the heatmap's own search box is stored as ``q``.
    # Resolve an exact name back to the driver so the ratio comparison behaves
    # the same as a ``?driver=`` link from a driver detail page.
    ratio_driver_id = filters['driver']
    ratio_driver_name = filters['driver_name']
    if not ratio_driver_id and filters['query']:
        needle = normalize_text(filters['query'])
        match = next(
            (
                item
                for item in driver_items
                if normalize_text(item['name']) == needle
                or normalize_text(item['key']) == needle
            ),
            None,
        )
        if match:
            ratio_driver_id = match['key']
            ratio_driver_name = match['name']

    era_pole_win_ratio = None
    if ratio_driver_id:
        era_pole_win_ratio = _era_pole_win_average(
            ratio_driver_id, filters['year_from'], filters['year_to']
        )

    team_items = stats.entity_directory(group_by='team')
    teams = sorted(
        ({'id': item['key'], 'name': item['name']} for item in team_items),
        key=lambda item: item['name'],
    )
    team_name = next(
        (item['name'] for item in teams if item['id'] == filters['team']),
        filters['team'],
    )

    context = {
        'active': 'charts',
        'summary': summary,
        'heatmap': heatmap,
        'total_results': heatmap['total'],
        'pole_starts': pole_starts,
        'pole_wins': pole_wins,
        'pole_win_ratio': pole_win_ratio,
        'era_pole_win_ratio': era_pole_win_ratio,
        'years': sorted(stats.available_years()),
        'teams': teams,
        'driver_names': sorted({item['name'] for item in driver_items}),
        'team_name': team_name,
        **filters,
        'driver': ratio_driver_id,
        'driver_name': ratio_driver_name,
    }
    return render(request, 'results/charts_heatmap.html', context)


def race_detail(request, year, round):
    rows = list(
        RaceResult.objects.filter(year=year, round=round).order_by(
            F('position').asc(nulls_last=True), 'classified_position', 'driver_name'
        )
    )
    if not rows:
        raise Http404('Race not found')

    winner = next((row for row in rows if row.position == 1), None)
    finished = sum(1 for row in rows if row.position is not None)
    points_finishers = sum(1 for row in rows if row.position is not None and row.position <= 10)
    event_name = rows[0].race_name or race_name(year, round, fallback=True)
    margin = next(
        (row.winning_margin for row in rows if row.winning_margin is not None),
        None,
    )

    context = {
        'active': 'results',
        'year': year,
        'round': round,
        'race_name': event_name,
        'winning_margin': margin,
        'rows': rows,
        'winner': winner,
        'starters': len(rows),
        'finished': finished,
        'points_finishers': points_finishers,
    }
    return render(request, 'results/race_detail.html', context)


def standings(request):
    years = stats.available_years()
    if not years:
        return render(request, 'results/empty.html', _empty_context())

    year = _as_int(request.GET.get('year'), years[0])
    if year not in years:
        year = years[0]

    driver_table = stats.season_standings(year)
    chart = stats.season_cumulative_points(year, top_n=8)
    races = (
        RaceResult.objects.filter(year=year).values('year', 'round').distinct().count()
    )
    champion = driver_table[0] if driver_table else None
    latest_year = years[0] if years else year
    actual_wdc = stats.actual_wdc(year)
    champion_is_wdc = stats.is_actual_wdc(year, champion['name']) if champion else False
    season_finished = year < latest_year or champion_is_wdc
    wdc_mismatch = bool(
        champion and actual_wdc and year < latest_year and not champion_is_wdc
    )

    context = {
        'active': 'standings',
        'years': years,
        'year': year,
        'driver_table': driver_table,
        'chart': chart,
        'races': races,
        'champion': champion,
        'max_points': champion['points'] if champion else 0,
        'season_finished': season_finished,
        'actual_wdc': actual_wdc,
        'wdc_mismatch': wdc_mismatch,
    }
    return render(request, 'results/standings.html', context)


def drivers_list(request):
    all_drivers = stats.entity_directory(group_by='driver')
    items = all_drivers

    query = (request.GET.get('q') or '').strip()
    if query:
        needle = normalize_text(query)
        items = [
            item for item in items
            if needle in normalize_text(item['name']) or needle in normalize_text(item['key'])
        ]

    sort = request.GET.get('sort', 'titles')
    sorters = {
        'titles': lambda item: (-item['titles'], -item['wins'], -item['podiums'], -item['points'], item['name']),
        'wins': lambda item: (-item['wins'], item['name']),
        'podiums': lambda item: (-item['podiums'], -item['wins'], item['name']),
        'starts': lambda item: (-item['starts'], item['name']),
        'points': lambda item: (-item['points'], item['name']),
        'name': lambda item: item['name'].lower(),
        'seasons': lambda item: (-item['seasons'], item['name']),
    }
    items.sort(key=sorters.get(sort, sorters['titles']))

    paginator = Paginator(items, 80)
    page_obj = paginator.get_page(request.GET.get('page'))

    context = {
        'active': 'drivers',
        'page_obj': page_obj,
        'total_drivers': len(items),
        'query': query,
        'driver_names': sorted({item['name'] for item in all_drivers}),
        'sort': sort if sort in sorters else 'titles',
        'querystring': _query_string(request),
        'query_params': _query_params(request),
        'summary': stats.dataset_summary(),
    }
    return render(request, 'results/drivers.html', context)


def driver_detail(request, driver_id):
    career = stats.driver_career(driver_id)
    if career is None:
        raise Http404('Driver not found')

    chart = {
        'labels': [str(season['year']) for season in career['season_list']],
        'points': [round(season['weighted_points'], 2) for season in career['season_list']],
        'podiums': [season['podiums'] for season in career['season_list']],
        'wins': [season['wins'] for season in career['season_list']],
        'points_pct': [season['points_pct'] for season in career['season_list']],
        'win_pct': [season['win_pct'] for season in career['season_list']],
        'podium_pct': [season['podium_pct'] for season in career['season_list']],
        'max_points': [season['max_points'] for season in career['season_list']],
        'points_actual': [round(season['points'], 3) for season in career['season_list']],
        'starts': [season['starts'] for season in career['season_list']],
        'season_rounds': [season['season_rounds'] for season in career['season_list']],
        'color': career['color'],
    }

    result_summary = {
        'driver': career['driver_id'],
        'name': career['name'],
        'color': career['color'],
        'seasons': [
            {
                'year': season['year'],
                'races': [
                    {
                        'round': race['round'],
                        'name': race['race_name'],
                        'position': race['position'],
                        'points': race['points'],
                        'status': race['status'],
                    }
                    for race in season.get('races', [])
                ],
            }
            for season in career.get('season_list', [])
        ],
    }

    context = {
        'active': 'drivers',
        'career': career,
        'chart': chart,
        'result_summary': result_summary,
        'result_summary_json': json.dumps(result_summary, ensure_ascii=False),
    }
    return render(request, 'results/driver_detail.html', context)

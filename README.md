# F1 Race Results

A Django app that stores every Formula 1 race classification from the FastF1
pickles in `dumps/` inside a single SQL table, then explores the data with charts
and a re-implementation of the original `get_stat()` idea.

## What it does

* **One SQL table** — `results_raceresult` (SQLite by default) holds one row per
  driver entry per race: season, round, race name, driver, team, grid, finish,
  points, status, laps, time/gap and winning margin.
* **Track identity** — driver names are unified to one canonical name per
  `DriverId` (the most recent FastF1 `FullName`). The Drivers tab shows each
  driver's most-used career number; season standings use the number from that
  season, and driver profiles use the latest active season's number. Active
  years are shown as exact ranges, e.g. `2001, 2003–2018, 2021–2026`.
* **Dashboard** — wins/podiums/points leaderboard with a bar chart, filters for
  race or season weighting, averaging and season range, each driver's
  representative team (most titles, then wins, podiums and weighted points) and
  weighted points under the latest 25-18-15-12-10-8-6-4-2-1 system. The
  minimum-races/seasons threshold appears only while averaging is enabled, and
  the metric column is labelled **STATISTIC** with hover text such as
  “12 wins per race” or “3 full seasons worth of podiums per season”.
* **Seasons** — driver and constructor standings, per-season racing-number
  icons, and a cumulative points chart. Sprint and Sprint Qualifying results
  are excluded.
* **Results** — newest seasons first, then rounds (descending), then finishing
  position, with season, round and finish filters. Race name, grid position,
  team and winning-margin filters live under **Advanced filters** (the seconds
  box appears only when a margin is chosen). Driver and race-name pickers
  suggest matches after three typed letters, and every table can jump to a
  typed page number or the last page.
* **Race pages** — the Grand Prix name, full classification, laps, time, gap and
  winning margin. The winner's race time is rounded to the nearest second.
* **Driver profiles** — career totals, season-by-season table (WDC position)
  and a chart with normalised points (pale blue, right axis) and a stacked
  wins/other-podiums bar (gold + pale grey, left axis), followed by the latest
  active season's race results.

## Quick start

```bash
pip install -r requirements.txt
python manage.py migrate
python manage.py import_dumps
python manage.py runserver
```

Then open <http://127.0.0.1:8000/>.

The import step calls `read_all_data()` from the existing `main.py`, reads every
`dumps/*.pkl` file and fills the `results_raceresult` table (26,250 rows /
1,171 races with the current dumps). Re-run it with `--clear` after adding new
dumps:

```bash
python manage.py import_dumps --clear
```

## The table

`results.models.RaceResult`

| Field | Meaning |
| --- | --- |
| `year`, `round` | Season and round number |
| `race_name` | Grand Prix name, bundled offline (falls back to `Round N`) |
| `driver_id`, `driver_name`, `abbreviation`, `driver_number` | Driver identity |
| `team_id`, `team_name`, `team_color` | Team identity and colour |
| `position`, `classified_position` | Finish position / official classification |
| `grid_position` | Starting position |
| `points` | Championship points scored (from FastF1) |
| `status` | `Finished`, `+1 Lap`, `Engine`, … |
| `laps`, `time_seconds` | Laps completed; race time for the winner, gap otherwise |
| `winning_margin` | Winner-to-P2 gap in seconds, when the gap is known |

A unique constraint on `(year, round, driver_number, driver_id)` keeps shared
drives from the 1950s intact, and the cells are indexed by season, driver and
team.

## `get_stat()`

`get_stat()` is the SQL-backed implementation of the original idea and is used
internally by the dashboard, standings and driver pages:

```python
get_stat(
    mode='win',                 # win | podium | point
    year_from=1950,
    year_to=2026,
    equal_year_weight=False,     # True: each season counts the same
    average=False,               # divide by active seasons / races
    average_threshold=1,         # drop entries below N seasons / races
    group_by='driver',           # 'driver' or 'team'
    limit=None,
)
```

Filters are applied in SQL; the aggregation runs in Python so a driver's shared
entries in one race count once (best finishing position) instead of twice. The
dashboard exposes the mode, weighting, averaging, threshold and season-range
options, but no `get_stat()` explanation is shown in the UI.

`season_standings()`, `constructor_standings()`, `season_cumulative_points()`
and `driver_career()` reuse the same table for the other pages.

## Project layout

```
manage.py
f1site/                 Django project settings / URLs
results/
  models.py             RaceResult table
  stats.py              get_stat() and season/career aggregations
  race_names.py         offline Grand Prix name lookup
  data/race_names.json  season/round -> Grand Prix name
  views.py
  templates/results/    Dashboard, results, race, standings, drivers
  management/commands/import_dumps.py
  templatetags/f1_extras.py
templates/base.html
static/css/style.css
static/js/                vendored Chart.js + chart helpers
dumps/                    existing FastF1 pickles (untouched)
main.py                   original collection / stats script (untouched)
```

## Notes

* Chart.js is vendored in `static/js/`, so the UI works without an internet
  connection.
* Race names are bundled in `results/data/race_names.json` (captured once from
  the public Ergast/Jolpica calendar), so no network call is needed at runtime.
  Rounds missing from that file fall back to `Round N`.
* Sprint and Sprint Qualifying sessions are not in the dumps, so standings and
  results cover Grand Prix classifications only; the seasons page says so.
* The winning margin is the P2 gap to the winner and is left blank when that gap
  is unknown (e.g. some 1950s classifications).
* 2023 round 8 was cancelled and has no rows; all other rounds in the dumps are
  imported.
* The 1950s shared-car entries are stored separately per driver, matching the
  historical classification.

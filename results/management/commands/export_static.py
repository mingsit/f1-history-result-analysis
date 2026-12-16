"""Render a static copy of the site for GitHub Pages.

GitHub Pages only serves files, so this command pre-renders every page and
writes the compact JSON datasets that ``static/js/static-app.js`` uses to run
the Dashboard, Results and Drivers filters in the browser.

Usage::

    python manage.py export_static --out _site --base /f1-history-result-analysis
"""
import json
import re
import shutil
from pathlib import Path
from urllib.parse import quote

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Max
from django.test import Client

from results import stats
from results.models import RaceResult
from results.race_names import race_month
from results.stats import ROW_FIELDS, team_color


class Command(BaseCommand):
    help = 'Render every page plus the JSON datasets into a static directory.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--out',
            default='_site',
            help='Output directory (default: _site).',
        )
        parser.add_argument(
            '--base',
            default='/f1-history-result-analysis',
            help='URL prefix the site is served from (default: the project Pages path).',
        )
        parser.add_argument(
            '--skip-details',
            action='store_true',
            help='Only export the main pages and data (faster local preview).',
        )

    # ------------------------------------------------------------------ setup
    def handle(self, *args, **options):
        self.out = Path(options['out']).resolve()
        self.base = (options['base'] or '').strip().replace("'", '')
        if self.base.endswith('/'):
            self.base = self.base[:-1]
        if self.base and not self.base.startswith('/'):
            self.base = '/' + self.base
        self.client = Client()
        self.skip_details = options['skip_details']

        if self.out.exists():
            shutil.rmtree(self.out)
        self.out.mkdir(parents=True)

        self.stdout.write(f'Exporting to {self.out} (base={self.base or "/"})')

        self.copy_static()
        self.write_data()
        self.export_pages()

        self.stdout.write(self.style.SUCCESS(
            f'Done: {sum(1 for _ in self.out.rglob("index.html"))} HTML pages, '
            f'{sum(1 for _ in self.out.rglob("*.json"))} data files'
        ))

    def copy_static(self):
        shutil.copytree(settings.BASE_DIR / 'static', self.out / 'static')
        (self.out / '.nojekyll').write_text('', encoding='utf-8')

    # ------------------------------------------------------------------ data
    def write_json(self, name, payload):
        target = self.out / 'data' / name
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open('w', encoding='utf-8') as handle:
            json.dump(payload, handle, ensure_ascii=False, separators=(',', ':'))

    def write_data(self):
        fields = tuple(ROW_FIELDS) + ('driver_search',)
        rows = []
        for row in (
            RaceResult.objects.order_by('year', 'round', 'position')
            .values(*fields)
            .iterator(chunk_size=4000)
        ):
            row['color'] = team_color(row['team_color'], row['team_id'])
            row['month'] = race_month(row['year'], row['round'])
            rows.append(row)

        driver_items = stats.entity_directory(group_by='driver')
        team_items = stats.entity_directory(group_by='team')
        teams = sorted(
            ({'id': item['key'], 'name': item['name']} for item in team_items),
            key=lambda item: item['name'],
        )
        race_names = sorted({
            name
            for name in RaceResult.objects.exclude(race_name='')
            .values_list('race_name', flat=True)
        })
        representative = {
            key: {'team_name': value['team_name'], 'color': value['color']}
            for key, value in stats.driver_representative_teams().items()
        }
        rounds_by_year = {
            row['year']: row['max_round']
            for row in RaceResult.objects.order_by()
            .values('year')
            .annotate(max_round=Max('round'))
        }

        summary = stats.dataset_summary()
        years = stats.available_years()

        meta = {
            'base': self.base,
            'min_year': summary['min_year'],
            'max_year': summary['max_year'],
            'years': years,
            'teams': teams,
            'driver_names': sorted({item['name'] for item in driver_items}),
            'driver_lookup': {item['key']: item['name'] for item in driver_items},
            'race_names': race_names,
            'numbers': stats.driver_numbers(),
            'wdc_drivers': {
                year: driver_id
                for year, driver_id in stats.champion_driver_ids().items()
            },
            'rounds_by_year': rounds_by_year,
            'representative_teams': representative,
            'summary': summary,
        }

        self.write_json('meta.json', meta)
        self.write_json('results.json', rows)
        self.write_json('drivers.json', driver_items)
        self.stdout.write(
            f'  data: {len(rows):,} results, {len(driver_items):,} drivers, '
            f'{len(teams):,} teams, {len(years):,} seasons'
        )

    # ------------------------------------------------------------------ HTML
    def render(self, path):
        response = self.client.get(path)
        if response.status_code != 200:
            raise CommandError(f'{path} returned HTTP {response.status_code}')
        return response.content.decode('utf-8')

    def rewrite_links(self, html):
        """Point root-absolute URLs at the Pages project path exactly once.

        Both the base prefix and the standings year-folder conversion happen in
        one pass so a rewritten standings link is not prefixed a second time.
        """
        standings_year = re.compile(r'^/standings/\?year=(\d{4})$')

        def prefix(match):
            attribute, path = match.group(1), match.group(2)
            year = standings_year.match(path)
            if year:
                path = f'/standings/{year.group(1)}/'
            return f'{attribute}="{self.base}{path}"'

        return re.sub(r'\b(href|src|action)="(/[^"]*)"', prefix, html)

    def inject_app(self, html, page=None):
        if 'data-f1-static' in html:
            return html
        base_json = json.dumps(self.base)
        page_json = json.dumps(page)
        # Put the page marker in <head> so inline page scripts (which may run
        # before the app bundle at the end of <body>) can detect a static build.
        # F1_BASE is needed by all pages (e.g. driver chart links). F1_PAGE and
        # static-app.js are only needed for pages rendered client-side.
        config = f'<script data-f1-static>window.F1_BASE = {base_json};'
        if page:
            config += f' window.F1_PAGE = {page_json};'
        config += '</script>\n'
        html = html.replace('</head>', config + '</head>', 1)
        if page:
            tags = f'<script data-f1-static src="{self.base}/static/js/static-app.js"></script>\n'
            html = html.replace('</body>', tags + '</body>')
        return html

    def standings_navigation(self, html):
        """Make the season picker navigate to the pre-rendered year folders."""
        target = (self.base + '/standings/').replace("'", '%27')
        handler = (
            "if(this.value){location.href='" + target + "'+this.value+'/';}"
        )
        # The Django form uses requestSubmit(); older exports used submit().
        html = html.replace(
            'onchange="this.form.requestSubmit()"',
            'onchange="' + handler + '"',
        )
        return html.replace(
            'onchange="this.form.submit()"',
            'onchange="' + handler + '"',
        )

    def write_page(self, relative, html, page=None, standings=False):
        if standings:
            html = self.standings_navigation(html)
        html = self.rewrite_links(html)
        html = self.inject_app(html, page)
        target = self.out / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(html, encoding='utf-8')

    def export_pages(self):
        self.write_page('index.html', self.render('/'), page='dashboard')
        self.write_page('charts/index.html', self.render('/charts/'))
        self.write_page(
            'charts/rolling-average/index.html',
            self.render('/charts/rolling-average/'),
            page='charts',
        )
        self.write_page(
            'charts/network/index.html',
            self.render('/charts/network/'),
            page='charts-network',
        )
        self.write_page(
            'charts/heatmap/index.html',
            self.render('/charts/heatmap/'),
            page='charts-heatmap',
        )
        self.write_page(
            'charts/results--by-season/index.html',
            self.render('/charts/results--by-season/'),
            page='charts-results-by-season',
        )
        self.write_page('results/index.html', self.render('/results/'), page='results')
        self.write_page('drivers/index.html', self.render('/drivers/'), page='drivers')

        years = stats.available_years()
        self.stdout.write(f'  standings: {len(years)} seasons')
        for year in years:
            html = self.render(f'/standings/?year={year}')
            self.write_page(f'standings/{year}/index.html', html, standings=True)
        self.write_page(
            'standings/index.html',
            self.render('/standings/'),
            standings=True,
        )

        if self.skip_details:
            return

        races = list(
            RaceResult.objects.order_by()
            .values_list('year', 'round')
            .distinct()
            .order_by('-year', '-round')
        )
        self.stdout.write(f'  races: {len(races)} pages')
        for index, (year, round_number) in enumerate(races, start=1):
            html = self.render(f'/races/{year}/{round_number}/')
            self.write_page(f'races/{year}/{round_number}/index.html', html)
            if index % 200 == 0:
                self.stdout.write(f'    {index}/{len(races)} races')

        drivers = list(
            RaceResult.objects.order_by()
            .values_list('driver_id', flat=True)
            .distinct()
        )
        self.stdout.write(f'  drivers: {len(drivers)} pages')
        for index, driver_id in enumerate(drivers, start=1):
            path = f'/drivers/{quote(driver_id, safe="")}/'
            html = self.render(path)
            self.write_page(f'drivers/{quote(driver_id, safe="")}/index.html', html)
            if index % 100 == 0:
                self.stdout.write(f'    {index}/{len(drivers)} drivers')

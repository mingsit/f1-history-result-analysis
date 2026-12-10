/* Client-side filters for the static GitHub Pages build.
 *
 * The server-rendered HTML is the fallback; this script reads the JSON files
 * produced by `manage.py export_static`, applies the same filters as the Django
 * views in the browser, and keeps the URL query string shareable.
 */
(function () {
  'use strict';

  var base = (window.F1_BASE || '').replace(/\/+$/, '');
  var pageName = window.F1_PAGE || '';
  var cache = {};
  var RESULT_PAGE_SIZE = 60;
  var DRIVER_PAGE_SIZE = 80;
  var POINT_SYSTEM = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  var FALLBACK_COLORS = [
    '#e10600', '#00d2be', '#ff8700', '#1e41ff', '#ffd166', '#2ecc71',
    '#00a1e8', '#f05c7a', '#8e9aaf', '#c0392b', '#16a085'
  ];

  function byId(id) {
    return document.getElementById(id);
  }

  function dataURL(name) {
    return base + '/data/' + name;
  }

  function loadJSON(name) {
    if (!cache[name]) {
      cache[name] = fetch(dataURL(name), { credentials: 'same-origin' }).then(function (response) {
        if (!response.ok) {
          throw new Error('Could not load ' + name + ' (' + response.status + ')');
        }
        return response.json();
      });
    }
    return cache[name];
  }

  function normalize(value) {
    return String(value === null || value === undefined ? '' : value)
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ø/gi, 'o')
      .replace(/æ/gi, 'ae')
      .replace(/ß/g, 'ss')
      .replace(/ł/gi, 'l')
      .toLowerCase()
      .trim();
  }

  function num(value, decimals) {
    if (value === null || value === undefined || value === '') {
      return '—';
    }
    var number = Number(value);
    if (!isFinite(number)) {
      return String(value);
    }
    var places = decimals === undefined ? 2 : parseInt(decimals, 10);
    if (!isFinite(places) || places < 0) {
      places = 2;
    }
    if (Math.abs(number - Math.round(number)) < 1e-9) {
      return Math.round(number).toLocaleString('en-US');
    }
    return formatFixedHalfEven(number, places);
  }

  /* Python's f'{number:,.2f}' rounds ties to even. Match it so the static
   * build renders the same digits as the Django templates. */
  function formatFixedHalfEven(number, places) {
    var negative = number < 0;
    var abs = Math.abs(number);
    if (abs >= 1e21) {
      return number.toLocaleString('en-US', {
        minimumFractionDigits: places,
        maximumFractionDigits: places
      });
    }
    var exact = abs.toFixed(20);
    var dot = exact.indexOf('.');
    var intPart = dot === -1 ? exact : exact.slice(0, dot);
    var frac = dot === -1 ? '' : exact.slice(dot + 1);
    while (frac.length < places) {
      frac += '0';
    }
    var kept = frac.slice(0, places);
    var rest = frac.slice(places);
    var roundUp = false;
    if (rest.length) {
      var first = rest.charAt(0);
      if (first > '5') {
        roundUp = true;
      } else if (first === '5') {
        if (rest.slice(1).replace(/0+$/, '').length) {
          roundUp = true;
        } else {
          var lastKept = kept.length
            ? kept.charAt(kept.length - 1)
            : intPart.charAt(intPart.length - 1);
          roundUp = (parseInt(lastKept, 10) % 2) === 1;
        }
      }
    }
    var digits = (intPart + kept).split('');
    if (roundUp) {
      var index = digits.length - 1;
      while (index >= 0) {
        if (digits[index] === '9') {
          digits[index] = '0';
          index -= 1;
        } else {
          digits[index] = String(parseInt(digits[index], 10) + 1);
          break;
        }
      }
      if (index < 0) {
        digits.unshift('1');
      }
    }
    while (digits.length <= places) {
      digits.unshift('0');
    }
    var text = digits.join('');
    var intDigits = text.slice(0, text.length - places);
    var fracDigits = places ? text.slice(text.length - places) : '';
    intDigits = intDigits.replace(/^0+(?=\d)/, '');
    var grouped = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (places) {
      grouped += '.' + fracDigits;
      grouped = grouped.replace(/0+$/, '').replace(/\.$/, '');
    }
    return (negative ? '-' : '') + grouped;
  }

  function duration(seconds) {
    if (seconds === null || seconds === undefined || seconds === '') {
      return '—';
    }
    var total = Math.round(Number(seconds));
    if (!isFinite(total)) {
      return '—';
    }
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    var padded = (secs < 10 ? '0' : '') + secs;
    if (hours) {
      return hours + ':' + (minutes < 10 ? '0' : '') + minutes + ':' + padded;
    }
    return minutes + ':' + padded;
  }

  function gap(seconds) {
    if (seconds === null || seconds === undefined || seconds === '') {
      return '—';
    }
    var total = Number(seconds);
    if (!isFinite(total)) {
      return '—';
    }
    var minutes = Math.floor(total / 60);
    var secs = total % 60;
    if (minutes) {
      return '+' + minutes + ':' + String(secs.toFixed(3)).padStart(6, '0');
    }
    return '+' + total.toFixed(3);
  }

  function yearRanges(years) {
    if (!years || !years.length) {
      return '—';
    }
    var values = Array.from(new Set(years.map(function (year) {
      return parseInt(year, 10);
    }).filter(function (year) {
      return isFinite(year);
    }))).sort(function (a, b) { return a - b; });
    if (!values.length) {
      return '—';
    }
    var parts = [];
    var start = values[0];
    var previous = values[0];
    for (var index = 1; index < values.length; index += 1) {
      var year = values[index];
      if (year === previous + 1) {
        previous = year;
        continue;
      }
      parts.push(start === previous ? String(start) : start + '–' + previous);
      start = previous = year;
    }
    parts.push(start === previous ? String(start) : start + '–' + previous);
    return parts.join(', ');
  }

  var HTML_ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/[&<>"']/g, function (character) {
        return HTML_ESCAPES[character];
      });
  }

  function teamColor(color, key) {
    if (color) {
      var text = String(color).trim();
      if (text && text !== 'nan') {
        return text.charAt(0) === '#' ? text : '#' + text;
      }
    }
    var seed = 0;
    var textKey = String(key === null || key === undefined ? '' : key);
    for (var index = 0; index < textKey.length; index += 1) {
      seed += textKey.charCodeAt(index);
    }
    return FALLBACK_COLORS[seed % FALLBACK_COLORS.length];
  }

  function paramString(params, key) {
    var value = params.get(key);
    return value === null ? '' : String(value).trim();
  }

  function positiveInt(value) {
    var number = parseInt(value, 10);
    return isFinite(number) && number > 0 ? String(number) : '';
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function queryFor(state, page) {
    var params = new URLSearchParams();
    Object.keys(state).forEach(function (key) {
      if (key === 'page') {
        return;
      }
      var value = state[key];
      if (value === null || value === undefined || value === '' || value === false) {
        return;
      }
      params.set(key, value === true ? '1' : value);
    });
    if (page > 1) {
      params.set('page', page);
    }
    return params.toString();
  }

  function navigate(state) {
    // Filters update in-page only; do not mutate the URL.
    return state;
  }

  function pageLink(state, page) {
    var query = queryFor(state, page);
    return '?' + query;
  }

  function paginationHTML(state, current, pages) {
    var previous = current > 1
      ? '<a href="' + esc(pageLink(state, current - 1)) + '" data-page="' + (current - 1) + '">← Prev</a>'
      : '<span class="disabled">← Prev</span>';
    var next = current < pages
      ? '<a href="' + esc(pageLink(state, current + 1)) + '" data-page="' + (current + 1) + '">Next →</a>'
      : '<span class="disabled">Next →</span>';
    var last = current < pages
      ? '<a class="page-last" href="' + esc(pageLink(state, pages)) + '" data-page="' + pages + '">Last »</a>'
      : '';
    var hidden = '';
    Object.keys(state).forEach(function (key) {
      if (key === 'page') {
        return;
      }
      var value = state[key];
      if (value === null || value === undefined || value === '' || value === false) {
        return;
      }
      hidden += '<input type="hidden" name="' + esc(key) + '" value="' + esc(value) + '">';
    });
    return (
      '<div class="pagination">' +
        '<span>Page ' + current + ' of ' + pages + '</span>' +
        '<div class="pages">' +
          previous +
          '<form class="page-jump" method="get">' + hidden +
            '<input type="number" name="page" class="page-input" min="1" max="' + pages +
              '" value="' + current + '" aria-label="Page number">' +
            '<button class="page-go" type="submit">Go</button>' +
          '</form>' +
          next +
          last +
        '</div>' +
      '</div>'
    );
  }

  function installPager(container, goToPage) {
    if (!container) {
      return;
    }
    container.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('a[data-page]') : null;
      if (!link) {
        return;
      }
      event.preventDefault();
      goToPage(parseInt(link.getAttribute('data-page'), 10));
    });
    container.addEventListener('submit', function (event) {
      var form = event.target.closest ? event.target.closest('form.page-jump') : null;
      if (!form) {
        return;
      }
      event.preventDefault();
      var input = form.querySelector('input[name="page"]');
      goToPage(parseInt(input.value, 10));
    });
  }

  function positionBadge(row) {
    if (row.position) {
      var extra = row.position === 1 ? ' p1' : (row.position === 2 ? ' p2' : (row.position === 3 ? ' p3' : ''));
      return '<span class="pos-badge' + extra + '">' + row.position + '</span>';
    }
    return '<span class="pos-badge out">' + esc(row.classified_position || '—') + '</span>';
  }

  function timeCell(row) {
    if (row.position === 1 && row.time_seconds) {
      return esc(duration(row.time_seconds));
    }
    if (row.time_seconds) {
      return esc(gap(row.time_seconds));
    }
    return esc(row.status || '—');
  }

  function driverLink(row) {
    return (
      '<a class="driver-link" href="' + esc(base + '/drivers/' + encodeURIComponent(row.driver_id) + '/') + '">' +
        '<span class="team-dot" style="--team-color: ' + esc(row.color) + '"></span>' + esc(row.driver_name) +
      '</a>'
    );
  }

  function markReady() {
    document.documentElement.setAttribute('data-f1-ready', pageName || '1');
  }

  function showError(error) {
    markReady();
    if (window.console && window.console.error) {
      window.console.error(error);
    }
    var message = 'The static data could not be loaded. Re-run the export.';
    var sub = byId('results-sub') || byId('drivers-sub') || byId('dashboard-table-sub');
    if (sub) {
      sub.textContent = message;
    }
  }

  /* --------------------------------------------------------------- results */
  var RESULT_FINISHES = { win: true, podium: true, points: true };
  var RESULT_MARGINS = { lt: true, gt: true };

  function cleanResults(state) {
    var next = {
      q: String(state.q || '').trim(),
      year: positiveInt(state.year),
      round: positiveInt(state.round),
      finish: RESULT_FINISHES[state.finish] ? state.finish : '',
      team: String(state.team || '').trim(),
      race: String(state.race || '').trim(),
      grid: positiveInt(state.grid),
      margin_op: RESULT_MARGINS[state.margin_op] ? state.margin_op : '',
      margin_value: '',
      driver: String(state.driver || '').trim(),
      page: Math.max(1, parseInt(state.page, 10) || 1)
    };
    // A typed driver search supersedes an exact driver filter (for example
    // when arriving from a driver page) so the two filters don't stack.
    if (next.q) {
      next.driver = '';
    }
    if (next.margin_op) {
      var margin = parseFloat(state.margin_value);
      if (isFinite(margin) && margin >= 0) {
        next.margin_value = String(state.margin_value).trim();
      } else {
        next.margin_op = '';
      }
    }
    return next;
  }

  function readResultsState() {
    var params = new URLSearchParams(window.location.search);
    return cleanResults({
      q: paramString(params, 'q'),
      year: paramString(params, 'year'),
      round: paramString(params, 'round'),
      finish: paramString(params, 'finish'),
      team: paramString(params, 'team'),
      race: paramString(params, 'race'),
      grid: paramString(params, 'grid'),
      margin_op: paramString(params, 'margin_op'),
      margin_value: paramString(params, 'margin_value'),
      driver: paramString(params, 'driver'),
      page: paramString(params, 'page')
    });
  }

  function resultsFromForm(form) {
    var data = new FormData(form);
    function value(name) {
      var item = data.get(name);
      return item === null ? '' : String(item);
    }
    return cleanResults({
      q: value('q'),
      year: value('year'),
      round: value('round'),
      finish: value('finish'),
      team: value('team'),
      race: value('race'),
      grid: value('grid'),
      margin_op: value('margin_op'),
      margin_value: value('margin_value'),
      driver: value('driver'),
      page: 1
    });
  }

  function filterResults(rows, state, meta) {
    var needle = normalize(state.q);
    var raceSet = null;
    if (state.race) {
      var raceNeedle = normalize(state.race);
      raceSet = new Set();
      (meta.race_names || []).forEach(function (name) {
        if (normalize(name).indexOf(raceNeedle) !== -1) {
          raceSet.add(name);
        }
      });
    }
    var year = state.year ? parseInt(state.year, 10) : null;
    var round = state.round ? parseInt(state.round, 10) : null;
    var grid = state.grid ? parseInt(state.grid, 10) : null;
    var margin = state.margin_value !== '' ? parseFloat(state.margin_value) : null;

    return rows.filter(function (row) {
      if (year !== null && row.year !== year) {
        return false;
      }
      if (round !== null && row.round !== round) {
        return false;
      }
      if (state.team && row.team_id !== state.team) {
        return false;
      }
      if (state.driver && row.driver_id !== state.driver) {
        return false;
      }
      if (needle && String(row.driver_search || '').indexOf(needle) === -1) {
        return false;
      }
      if (raceSet && !raceSet.has(row.race_name)) {
        return false;
      }
      if (grid !== null && row.grid_position !== grid) {
        return false;
      }
      if (state.finish === 'win' && row.position !== 1) {
        return false;
      }
      if (state.finish === 'podium' && !(row.position !== null && row.position <= 3)) {
        return false;
      }
      if (state.finish === 'points' && !(row.position !== null && row.position <= 10)) {
        return false;
      }
      if (margin !== null && state.margin_op) {
        if (row.winning_margin === null || row.winning_margin === undefined) {
          return false;
        }
        if (state.margin_op === 'lt' && !(row.winning_margin < margin)) {
          return false;
        }
        if (state.margin_op === 'gt' && !(row.winning_margin > margin)) {
          return false;
        }
      }
      return true;
    });
  }

  function sortResults(rows) {
    return rows.sort(function (first, second) {
      if (first.year !== second.year) {
        return second.year - first.year;
      }
      if (first.round !== second.round) {
        return second.round - first.round;
      }
      var firstPosition = first.position === null || first.position === undefined ? Infinity : first.position;
      var secondPosition = second.position === null || second.position === undefined ? Infinity : second.position;
      if (firstPosition !== secondPosition) {
        return firstPosition - secondPosition;
      }
      var firstClass = first.classified_position || '';
      var secondClass = second.classified_position || '';
      if (firstClass !== secondClass) {
        return firstClass < secondClass ? -1 : 1;
      }
      if (first.driver_name !== second.driver_name) {
        return first.driver_name < second.driver_name ? -1 : 1;
      }
      return 0;
    });
  }

  function resultsRowsHTML(rows) {
    if (!rows.length) {
      return '<tr><td colspan="9" class="no-data">No classifications match these filters.</td></tr>';
    }
    return rows.map(function (row) {
      var points = Number(row.points) || 0;
      return (
        '<tr>' +
          '<td class="muted">' + row.year + '</td>' +
          '<td>' +
            '<a class="race-link" href="' + esc(base + '/races/' + row.year + '/' + row.round + '/') + '">' +
              esc(row.race_name || ('Round ' + row.round)) +
            '</a>' +
            '<span class="year-label">R' + row.round + '</span>' +
          '</td>' +
          '<td>' + driverLink(row) + '</td>' +
          '<td class="muted nowrap">' + esc(row.team_name) + '</td>' +
          '<td class="num muted">' + (row.grid_position ? row.grid_position : '—') + '</td>' +
          '<td class="num">' + positionBadge(row) + '</td>' +
          '<td class="num muted">' + (row.laps ? row.laps : '—') + '</td>' +
          '<td class="num ' + (points ? 'strong' : 'muted') + '">' + num(points) + '</td>' +
          '<td class="muted nowrap">' + timeCell(row) + '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function syncResultsForm(state, meta) {
    var mapping = {
      q: state.q,
      year: state.year,
      round: state.round,
      finish: state.finish,
      team: state.team,
      race: state.race,
      grid: state.grid,
      margin_op: state.margin_op,
      margin_value: state.margin_value
    };
    Object.keys(mapping).forEach(function (id) {
      var input = byId(id);
      if (input) {
        input.value = mapping[id];
      }
    });

    var form = byId('results-form');
    if (form) {
      var hidden = form.querySelector('input[name="driver"]');
      if (state.driver) {
        if (!hidden) {
          hidden = document.createElement('input');
          hidden.type = 'hidden';
          hidden.name = 'driver';
          form.appendChild(hidden);
        }
        hidden.value = state.driver;
      } else if (hidden) {
        hidden.parentNode.removeChild(hidden);
      }
    }

    var marginField = byId('margin-value-field');
    var marginValue = byId('margin_value');
    if (marginField && marginValue) {
      marginField.hidden = !state.margin_op;
      marginValue.disabled = !state.margin_op;
    }

    var advanced = document.querySelector('.advanced-filter');
    if (advanced) {
      advanced.open = Boolean(state.team || state.margin_op || state.grid || state.race);
    }

    var hint = byId('results-driver-hint');
    if (hint) {
      if (state.driver && meta) {
        var name = (meta.driver_lookup && meta.driver_lookup[state.driver]) || state.driver;
        hint.innerHTML = (
          '<p class="hint">Filtered to <strong>' + esc(name) + '</strong>. ' +
          '<a class="accent" href="' + esc(base + '/results/') + '">Clear driver filter</a></p>'
        );
      } else {
        hint.innerHTML = '';
      }
    }
  }

  function initResults() {
    var form = byId('results-form');
    var body = byId('results-body');
    if (!form || !body) {
      return;
    }
    var allRows = null;
    var meta = null;
    var state = readResultsState();

    function render() {
      if (!allRows || !meta) {
        return;
      }
      var rows = sortResults(filterResults(allRows, state, meta));
      var total = rows.length;
      var pages = Math.max(1, Math.ceil(total / RESULT_PAGE_SIZE));
      state.page = clamp(state.page, 1, pages);
      var pageRows = rows.slice((state.page - 1) * RESULT_PAGE_SIZE, state.page * RESULT_PAGE_SIZE);

      body.innerHTML = resultsRowsHTML(pageRows);
      var sub = byId('results-sub');
      if (sub) {
        sub.textContent = num(total) + ' classification row' + (total === 1 ? '' : 's') +
          ' match your filters' +
          (total ? ' · page ' + state.page + ' of ' + pages : '');
      }
      var pill = byId('results-pill');
      if (pill) {
        pill.textContent = num(total) + ' rows';
      }
      var pager = byId('results-pagination');
      if (pager) {
        pager.innerHTML = pages > 1 ? paginationHTML(state, state.page, pages) : '';
      }
      syncResultsForm(state, meta);
      markReady();
    }

    function go(next) {
      state = cleanResults(next);
      navigate(state);
      render();
    }

    installPager(byId('results-pagination'), function (page) {
      state.page = page;
      go(state);
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      go(resultsFromForm(form));
    });
    var teamInput = byId('team_input');
    if (teamInput) {
      teamInput.addEventListener('change', function () {
        go(resultsFromForm(form));
      });
    }
    window.addEventListener('popstate', function () {
      state = readResultsState();
      render();
    });

    Promise.all([loadJSON('meta.json'), loadJSON('results.json')])
      .then(function (values) {
        meta = values[0];
        allRows = values[1];
        render();
      })
      .catch(showError);
  }

  /* --------------------------------------------------------------- drivers */
  var DRIVER_SORTS = { wins: true, podiums: true, starts: true, points: true, name: true, seasons: true };

  function cleanDrivers(state) {
    return {
      q: String(state.q || '').trim(),
      sort: DRIVER_SORTS[state.sort] ? state.sort : 'wins',
      page: Math.max(1, parseInt(state.page, 10) || 1)
    };
  }

  function readDriversState() {
    var params = new URLSearchParams(window.location.search);
    return cleanDrivers({
      q: paramString(params, 'q'),
      sort: paramString(params, 'sort'),
      page: paramString(params, 'page')
    });
  }

  function driversFromForm(form) {
    var data = new FormData(form);
    return cleanDrivers({
      q: data.get('q') || '',
      sort: data.get('sort') || '',
      page: 1
    });
  }

  function driverComparator(sort) {
    if (sort === 'name') {
      return function (first, second) {
        var left = first.name.toLowerCase();
        var right = second.name.toLowerCase();
        return left < right ? -1 : (left > right ? 1 : 0);
      };
    }
    var field = sort === 'starts' ? 'starts' : (sort === 'points' ? 'points' : (sort === 'seasons' ? 'seasons' : (sort === 'podiums' ? 'podiums' : 'wins')));
    return function (first, second) {
      if (second[field] !== first[field]) {
        return second[field] - first[field];
      }
      if (sort !== 'wins' && second.wins !== first.wins) {
        return second.wins - first.wins;
      }
      return first.name < second.name ? -1 : (first.name > second.name ? 1 : 0);
    };
  }

  function filterDrivers(items, state) {
    if (!state.q) {
      return items.slice();
    }
    var needle = normalize(state.q);
    return items.filter(function (item) {
      return normalize(item.name).indexOf(needle) !== -1 ||
        normalize(item.key).indexOf(needle) !== -1;
    });
  }

  function driverRowsHTML(items) {
    if (!items.length) {
      return '<tr><td colspan="8" class="no-data">No drivers match that search.</td></tr>';
    }
    return items.map(function (item) {
      return (
        '<tr>' +
          '<td>' +
            '<a class="driver-link" href="' + esc(base + '/drivers/' + encodeURIComponent(item.key) + '/') + '">' +
              '<span class="number-badge" style="--team-color: ' + esc(item.color) + '">' +
                esc(item.number || '—') +
              '</span>' + esc(item.name) +
            '</a>' +
          '</td>' +
          '<td class="muted nowrap">' + esc(item.team_name) + '</td>' +
          '<td class="num">' + item.seasons + '</td>' +
          '<td class="num">' + num(item.starts) + '</td>' +
          '<td class="num">' + num(item.wins) + '</td>' +
          '<td class="num">' + num(item.podiums) + '</td>' +
          '<td class="num strong">' + num(item.points) + '</td>' +
          '<td class="muted nowrap">' + esc(yearRanges(item.years)) + '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function syncDriversForm(state) {
    var search = byId('q');
    if (search) {
      search.value = state.q;
    }
    var sort = byId('sort');
    if (sort) {
      sort.value = state.sort;
    }
  }

  function initDrivers() {
    var form = byId('drivers-form');
    var body = byId('drivers-body');
    if (!form || !body) {
      return;
    }
    var drivers = null;
    var state = readDriversState();

    function render() {
      if (!drivers) {
        return;
      }
      var items = filterDrivers(drivers, state);
      items.sort(driverComparator(state.sort));
      var total = items.length;
      var pages = Math.max(1, Math.ceil(total / DRIVER_PAGE_SIZE));
      state.page = clamp(state.page, 1, pages);
      var pageItems = items.slice((state.page - 1) * DRIVER_PAGE_SIZE, state.page * DRIVER_PAGE_SIZE);

      body.innerHTML = driverRowsHTML(pageItems);
      var sub = byId('drivers-sub');
      if (sub) {
        sub.textContent = num(total) + ' drivers have started a world championship race.';
      }
      var pill = byId('drivers-pill');
      if (pill) {
        pill.textContent = 'Page ' + state.page + ' / ' + pages;
      }
      var pager = byId('drivers-pagination');
      if (pager) {
        pager.innerHTML = pages > 1 ? paginationHTML(state, state.page, pages) : '';
      }
      syncDriversForm(state);
      markReady();
    }

    function go(next) {
      state = cleanDrivers(next);
      navigate(state);
      render();
    }

    installPager(byId('drivers-pagination'), function (page) {
      state.page = page;
      go(state);
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      go(driversFromForm(form));
    });
    window.addEventListener('popstate', function () {
      state = readDriversState();
      render();
    });

    loadJSON('drivers.json')
      .then(function (payload) {
        drivers = payload;
        render();
      })
      .catch(showError);
  }

  /* -------------------------------------------------------------- dashboard */
  var DASHBOARD_MODES = {
    win: { label: 'Wins', noun: 'wins' },
    podium: { label: 'Podiums', noun: 'podiums' },
    point: { label: 'Points (latest system)', noun: 'points' }
  };

  function dashboardMetric(state) {
    var meta = DASHBOARD_MODES[state.mode] || DASHBOARD_MODES.win;
    var metricLabel = meta.label;
    if (state.average) {
      metricLabel = 'Average ' + meta.label.toLowerCase() + ' per ' +
        (state.weighting === 'year' ? 'season' : 'race');
    }
    var suffix;
    if (state.weighting === 'year') {
      suffix = ' full seasons worth of ' + meta.noun;
      if (state.average) {
        suffix += ' per season';
      }
    } else {
      suffix = ' ' + meta.noun;
      if (state.average) {
        suffix += ' per race';
      }
    }
    return { label: metricLabel, suffix: suffix };
  }

  function cleanDashboard(state, meta) {
    var mode = DASHBOARD_MODES[state.mode] ? state.mode : 'win';
    var weighting = state.weighting === 'year' ? 'year' : 'race';
    var average = state.average === true || state.average === '1' || state.average === 'true';
    var threshold = Math.max(1, parseInt(state.threshold, 10) || 1);
    var minYear = meta.min_year;
    var maxYear = meta.max_year;
    var yearFrom = clamp(parseInt(state.year_from, 10) || minYear, minYear, maxYear);
    var yearTo = clamp(parseInt(state.year_to, 10) || maxYear, minYear, maxYear);
    if (yearFrom > yearTo) {
      var swap = yearFrom;
      yearFrom = yearTo;
      yearTo = swap;
    }
    return {
      mode: mode,
      weighting: weighting,
      average: average,
      threshold: threshold,
      year_from: yearFrom,
      year_to: yearTo
    };
  }

  function readDashboardState(meta) {
    var params = new URLSearchParams(window.location.search);
    return cleanDashboard({
      mode: paramString(params, 'mode'),
      weighting: paramString(params, 'weighting'),
      average: paramString(params, 'average'),
      threshold: paramString(params, 'threshold'),
      year_from: paramString(params, 'year_from'),
      year_to: paramString(params, 'year_to')
    }, meta);
  }

  function dashboardFromForm(form, meta) {
    var data = new FormData(form);
    return cleanDashboard({
      mode: data.get('mode') || '',
      weighting: data.get('weighting') || '',
      average: data.get('average') === '1',
      threshold: data.get('threshold') || '',
      year_from: data.get('year_from') || '',
      year_to: data.get('year_to') || ''
    }, meta);
  }

  function getStat(rows, meta, state) {
    var roundsByYear = meta.rounds_by_year || {};
    var representative = meta.representative_teams || {};
    var numbers = meta.numbers || {};
    var races = Object.create(null);

    rows.forEach(function (row) {
      if (row.year < state.year_from || row.year > state.year_to) {
        return;
      }
      var key = row.driver_id;
      if (!key) {
        return;
      }
      var raceKey = key + '|' + row.year + '|' + row.round;
      var entry = races[raceKey];
      if (!entry) {
        entry = {
          key: key,
          year: row.year,
          round: row.round,
          best: null,
          points: 0,
          name: row.driver_name,
          team_name: row.team_name,
          color: row.team_color
        };
        races[raceKey] = entry;
      }
      if (row.position !== null && row.position !== undefined) {
        if (entry.best === null || row.position < entry.best) {
          entry.best = row.position;
        }
      }
      entry.points += row.points || 0;
      if (row.year > entry.year || (row.year === entry.year && row.round >= entry.round)) {
        entry.year = row.year;
        entry.round = row.round;
        entry.name = row.driver_name;
        entry.team_name = row.team_name;
        if (row.team_color) {
          entry.color = row.team_color;
        }
      }
    });

    var totals = Object.create(null);
    var starts = Object.create(null);
    var wins = Object.create(null);
    var podiums = Object.create(null);
    var points = Object.create(null);
    var weighted = Object.create(null);
    var activeYears = Object.create(null);
    var activeRounds = Object.create(null);
    var labels = Object.create(null);

    Object.keys(races).forEach(function (raceKey) {
      var entry = races[raceKey];
      var key = entry.key;
      var position = entry.best;
      var multiplier = 1;
      if (state.weighting === 'year') {
        multiplier = 1 / (roundsByYear[entry.year] || 1);
      }

      if (!(key in totals)) {
        totals[key] = 0;
        starts[key] = 0;
        wins[key] = 0;
        podiums[key] = 0;
        points[key] = 0;
        weighted[key] = 0;
        activeYears[key] = Object.create(null);
        activeRounds[key] = Object.create(null);
      }

      if (state.mode === 'win' && position === 1) {
        totals[key] += multiplier;
      } else if (state.mode === 'podium' && position !== null && position <= 3) {
        totals[key] += multiplier;
      } else if (state.mode === 'point' && position !== null && position <= 10) {
        totals[key] += POINT_SYSTEM[position - 1] * (multiplier / POINT_SYSTEM[0]);
      }

      starts[key] += 1;
      if (position === 1) {
        wins[key] += 1;
      }
      if (position !== null && position <= 3) {
        podiums[key] += 1;
      }
      points[key] += entry.points;
      weighted[key] += position !== null && position <= 10 ? POINT_SYSTEM[position - 1] : 0;
      activeYears[key][entry.year] = true;
      activeRounds[key][entry.year + '|' + entry.round] = true;

      var rep = representative[key];
      labels[key] = {
        name: entry.name || key,
        team_name: (rep && rep.team_name) || entry.team_name || '',
        color: (rep && rep.color) || teamColor(entry.color, key)
      };
    });

    var items = [];
    Object.keys(totals).forEach(function (key) {
      var value = totals[key];
      /* get_stat() only lists drivers with a qualifying stat in the range. */
      if (!(value > 0)) {
        return;
      }
      var years = Object.keys(activeYears[key]).map(function (year) {
        return parseInt(year, 10);
      });
      var roundCount = Object.keys(activeRounds[key]).length;
      if (state.average) {
        var divisor = state.weighting === 'year' ? years.length : roundCount;
        if (divisor < state.threshold) {
          return;
        }
        value = value / divisor;
      }
      items.push({
        key: key,
        name: labels[key].name,
        team_name: labels[key].team_name,
        color: labels[key].color,
        value: value,
        starts: starts[key],
        wins: wins[key],
        podiums: podiums[key],
        points: points[key],
        weighted_points: weighted[key],
        number: numbers[key] || '',
        seasons: years.length,
        years: years.sort(function (a, b) { return a - b; })
      });
    });

    items.sort(function (first, second) {
      if (second.value !== first.value) {
        return second.value - first.value;
      }
      if (second.wins !== first.wins) {
        return second.wins - first.wins;
      }
      if (second.podiums !== first.podiums) {
        return second.podiums - first.podiums;
      }
      if (second.weighted_points !== first.weighted_points) {
        return second.weighted_points - first.weighted_points;
      }
      return first.name < second.name ? -1 : (first.name > second.name ? 1 : 0);
    });
    items.forEach(function (item, index) {
      item.rank = index + 1;
    });
    return items;
  }

  function seasonTrend(rows, state, driverIds) {
    var races = Object.create(null);
    var seenYears = Object.create(null);
    var allowed = null;
    if (driverIds && driverIds.length) {
      allowed = Object.create(null);
      driverIds.forEach(function (id) { allowed[id] = true; });
    }

    rows.forEach(function (row) {
      if (row.year < state.year_from || row.year > state.year_to) {
        return;
      }
      seenYears[row.year] = true;
      if (!row.driver_id) {
        return;
      }
      if (allowed && !allowed[row.driver_id]) {
        return;
      }
      var key = row.year + '|' + row.round + '|' + row.driver_id;
      var entry = races[key];
      if (!entry) {
        entry = { year: row.year, best: null };
        races[key] = entry;
      }
      if (row.position !== null && row.position !== undefined) {
        if (entry.best === null || row.position < entry.best) {
          entry.best = row.position;
        }
      }
    });

    var years = Object.keys(seenYears).map(function (year) {
      return parseInt(year, 10);
    }).sort(function (first, second) { return first - second; });

    var totals = Object.create(null);
    years.forEach(function (year) {
      totals[year] = { win: 0, podium: 0, point: 0 };
    });

    Object.keys(races).forEach(function (key) {
      var entry = races[key];
      var item = totals[entry.year];
      if (!item) {
        return;
      }
      var position = entry.best;
      if (position === 1) {
        item.win += 1;
      }
      if (position !== null && position <= 3) {
        item.podium += 1;
      }
      if (position !== null && position <= 10) {
        item.point += POINT_SYSTEM[position - 1];
      }
    });

    return {
      labels: years,
      win: years.map(function (year) { return totals[year].win; }),
      podium: years.map(function (year) { return totals[year].podium; }),
      point: years.map(function (year) { return Math.round(totals[year].point * 1000) / 1000; })
    };
  }

  function trendPayload(trend, state) {
    var labels = {
      win: 'Wins',
      podium: 'Podiums',
      point: 'Adjusted points'
    };
    var units = {
      win: ' wins',
      podium: ' podiums',
      point: ' adjusted pts'
    };
    var colors = {
      win: '#ffd166',
      podium: '#39d98a',
      point: '#8ec5ff'
    };
    return {
      labels: trend.labels,
      values: trend[state.mode] || trend.win,
      color: colors[state.mode],
      axisLabel: labels[state.mode],
      suffix: units[state.mode],
      metric: labels[state.mode]
    };
  }

  function renderTrend(rows, state, topDriverIds) {
    if (!window.F1Charts || !window.F1Charts.trendLine) {
      return;
    }
    var trend = seasonTrend(rows, state, topDriverIds);
    var payload = trendPayload(trend, state);
    var title = byId('trend-title');
    var sub = byId('trend-sub');
    var input = byId('moving-window');
    if (title) {
      title.textContent = payload.metric + ' by season';
    }
    if (sub) {
      sub.textContent = 'Moving average of top ' + (topDriverIds ? topDriverIds.length : 20) + ' drivers by ' +
        (DASHBOARD_MODES[state.mode] ? DASHBOARD_MODES[state.mode].label.toLowerCase() : state.mode) + ', ' +
        state.year_from + ' – ' + state.year_to + '.';
    }
    window.F1Charts.trendLine('trendChart', payload, input ? input.value : 20);
  }

  function ensureStatCanvas(box) {
    var canvas = byId('statChart');
    if (!canvas) {
      box.innerHTML = '<canvas id="statChart" aria-label="Leaderboard chart" role="img"></canvas>';
      canvas = byId('statChart');
    }
    return canvas;
  }

  function chartEmptyMessage(show) {
    var box = byId('dashboard-chart-box');
    if (!box) {
      return;
    }
    var empty = byId('dashboard-chart-empty');
    if (!empty) {
      empty = document.createElement('div');
      empty.className = 'no-data';
      empty.id = 'dashboard-chart-empty';
      box.parentNode.insertBefore(empty, box.nextSibling);
    }
    if (show) {
      box.style.display = 'none';
      empty.hidden = false;
      empty.textContent = 'No drivers match these filters.';
    } else {
      box.style.display = '';
      empty.hidden = true;
    }
  }

  function dashboardRowsHTML(items, suffix) {
    if (!items.length) {
      return '<tr><td colspan="10" class="no-data">No results to display.</td></tr>';
    }
    return items.map(function (item) {
      return (
        '<tr>' +
          '<td class="rank ' + (item.rank <= 3 ? 'top' : '') + '">' + item.rank + '</td>' +
          '<td>' +
            '<a class="driver-link" href="' + esc(base + '/drivers/' + encodeURIComponent(item.key) + '/') + '">' +
              '<span class="team-dot" style="--team-color: ' + esc(item.color) + '"></span>' + esc(item.name) +
            '</a>' +
          '</td>' +
          '<td class="muted">' + esc(item.team_name) + '</td>' +
          '<td class="num strong" title="' + esc(num(item.value) + suffix) + '">' + num(item.value) + '</td>' +
          '<td class="num">' + num(item.wins) + '</td>' +
          '<td class="num">' + num(item.podiums) + '</td>' +
          '<td class="num">' + num(item.starts) + '</td>' +
          '<td class="num">' + num(item.seasons) + '</td>' +
          '<td class="num">' + num(item.weighted_points) + '</td>' +
          '<td class="muted nowrap">' + esc(yearRanges(item.years)) + '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function updateThresholdUI(state) {
    var label = byId('threshold-label');
    var field = byId('threshold-field');
    var input = byId('threshold');
    if (label) {
      label.textContent = 'Min. ' + (state.weighting === 'year' ? 'seasons' : 'races');
    }
    if (field) {
      field.hidden = !state.average;
    }
    if (input) {
      input.disabled = !state.average;
    }
  }

  function syncDashboardForm(state) {
    var mode = byId('mode');
    var weighting = byId('weighting');
    var yearFrom = byId('year_from');
    var yearTo = byId('year_to');
    var average = byId('average');
    var threshold = byId('threshold');
    if (mode) {
      mode.value = state.mode;
    }
    if (weighting) {
      weighting.value = state.weighting;
    }
    if (yearFrom) {
      yearFrom.value = state.year_from;
    }
    if (yearTo) {
      yearTo.value = state.year_to;
    }
    if (average) {
      average.checked = state.average;
    }
    if (threshold) {
      threshold.value = state.threshold;
    }
    updateThresholdUI(state);
  }

  function renderDashboard(rows, meta, state, chartOnly) {
    var items = getStat(rows, meta, state);
    var metric = dashboardMetric(state);
    var chartItems = items.slice(0, 20);
    var tableItems = items.slice(0, 50);

    var title = byId('dashboard-chart-title');
    if (title) {
      title.textContent = metric.label;
    }
    var chartSub = byId('dashboard-chart-sub');
    if (chartSub) {
      chartSub.textContent = 'Top ' + chartItems.length + ' drivers by ' +
        metric.label.toLowerCase() + ', ' + state.year_from + ' – ' + state.year_to + '.';
    }
    var rangePill = byId('dashboard-range-pill');
    if (rangePill && !chartOnly) {
      rangePill.textContent = state.year_from + ' – ' + state.year_to;
    }
    var chartPill = byId('dashboard-chart-pill');
    if (chartPill) {
      chartPill.textContent = state.year_from + ' – ' + state.year_to;
    }
    var header = byId('dashboard-stat-header');
    if (header) {
      header.title = metric.label;
    }

    var box = byId('dashboard-chart-box');
    if (box && window.F1Charts) {
      if (chartItems.length) {
        chartEmptyMessage(false);
        ensureStatCanvas(box);
        box.style.height = Math.max(320, chartItems.length * 30) + 'px';
        window.F1Charts.statBar('statChart', {
          labels: chartItems.map(function (item) { return item.name; }),
          values: chartItems.map(function (item) { return Math.round(item.value * 1000) / 1000; }),
          colors: chartItems.map(function (item) { return item.color; }),
          label: metric.label,
          suffix: metric.suffix
        });
      } else {
        chartEmptyMessage(true);
      }
    }

    var topDriverIds = chartItems.map(function (item) { return item.key; });
    window.F1DashboardTrend = {
      draw: function () { renderTrend(rows, state, topDriverIds); }
    };
    renderTrend(rows, state, topDriverIds);

    var body = byId('dashboard-body');
    if (body && !chartOnly) {
      body.innerHTML = dashboardRowsHTML(tableItems, metric.suffix);
    }
    var tableSub = byId('dashboard-table-sub');
    if (tableSub && !chartOnly) {
      tableSub.textContent = 'Showing top ' + tableItems.length + ' of ' + num(items.length) +
        ' drivers. The most successful stint determines driver\'s representing team.';
    }
    syncDashboardForm(state);
    markReady();
  }

  function initDashboard() {
    var form = byId('dashboard-form');
    var body = byId('dashboard-body');
    if (!form || !body) {
      return;
    }
    var rows = null;
    var meta = null;
    var state = null;

    function render() {
      if (!rows || !meta || !state) {
        return;
      }
      renderDashboard(rows, meta, state);
    }

    function renderChartOnly() {
      if (!rows || !meta || !state) {
        return;
      }
      renderDashboard(rows, meta, state, true);
    }

    function go(next) {
      state = cleanDashboard(next, meta);
      navigate(state);
      render();
    }

    function goChart(next) {
      state = cleanDashboard(next, meta);
      navigate(state);
      renderChartOnly();
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (meta) {
        go(dashboardFromForm(form, meta));
      }
    });
    // Auto-refresh: statistic controls redraw the chart; the season range
    // refreshes the chart, leaderboard and pills (mirrors the Django page).
    ['mode', 'weighting', 'average', 'threshold'].forEach(function (id) {
      var el = byId(id);
      if (!el) { return; }
      el.addEventListener('change', function () {
        if (meta) { goChart(dashboardFromForm(form, meta)); }
      });
    });
    form.querySelectorAll('[data-value-for]').forEach(function (el) {
      el.addEventListener('change', function () {
        setTimeout(function () {
          if (meta) { goChart(dashboardFromForm(form, meta)); }
        }, 0);
      });
    });
    ['year_from', 'year_to'].forEach(function (id) {
      var el = byId(id);
      if (!el) { return; }
      el.addEventListener('change', function () {
        if (meta) { go(dashboardFromForm(form, meta)); }
      });
    });
    var movingWindow = byId('moving-window');
    if (movingWindow && !movingWindow.dataset.f1StaticBound) {
      movingWindow.dataset.f1StaticBound = '1';
      var drawTrendWindow = function () {
        if (window.F1DashboardTrend) { window.F1DashboardTrend.draw(); }
      };
      movingWindow.addEventListener('input', drawTrendWindow);
      movingWindow.addEventListener('change', function () {
        var value = parseInt(movingWindow.value, 10);
        if (!value || value < 5) { value = 5; }
        if (value > 100) { value = 100; }
        movingWindow.value = String(value);
        drawTrendWindow();
      });
    }
    window.addEventListener('popstate', function () {
      if (meta) {
        state = readDashboardState(meta);
        render();
      }
    });

    Promise.all([loadJSON('meta.json'), loadJSON('results.json')])
      .then(function (values) {
        meta = values[0];
        rows = values[1];
        state = readDashboardState(meta);
        render();
      })
      .catch(showError);
  }

  /* -------------------------------------------------------------- bootstrap */
  function init() {
    if (pageName === 'results') {
      initResults();
    } else if (pageName === 'drivers') {
      initDrivers();
    } else if (pageName === 'dashboard') {
      initDashboard();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

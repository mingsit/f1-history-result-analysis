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
  var HEATMAP_LIMIT = 20;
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

  function syncYearRangeWidgets() {
    if (window.F1YearRange) {
      if (window.F1YearRange.init) { window.F1YearRange.init(); }
      if (window.F1YearRange.sync) { window.F1YearRange.sync(); }
    }
  }

  function showError(error) {
    markReady();
    if (window.console && window.console.error) {
      window.console.error(error);
    }
    var message = 'The static data could not be loaded. Re-run the export.';
    var sub = byId('results-sub') || byId('drivers-sub') ||
      byId('dashboard-table-sub') || byId('heatmap-sub');
    if (sub) {
      sub.textContent = message;
    }
  }

  /* --------------------------------------------------------------- results */
  var RESULT_FINISHES = { win: true, podium: true, points: true };
  var RESULT_MARGINS = { lt: true, gt: true };

  function cleanPosition(value) {
    var text = String(value || '').trim();
    if (text === '21+' || text === '21plus') {
      return '21+';
    }
    return positiveInt(text);
  }

  function cleanResults(state) {
    var next = {
      q: String(state.q || '').trim(),
      year: positiveInt(state.year),
      year_from: positiveInt(state.year_from),
      year_to: positiveInt(state.year_to),
      round: positiveInt(state.round),
      finish: RESULT_FINISHES[state.finish] ? state.finish : '',
      team: String(state.team || '').trim(),
      race: String(state.race || '').trim(),
      grid: positiveInt(state.grid),
      grid_bucket: String(state.grid_bucket || '').trim() === '21+' ? '21+' : '',
      position: cleanPosition(state.position),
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
      year_from: paramString(params, 'year_from'),
      year_to: paramString(params, 'year_to'),
      round: paramString(params, 'round'),
      finish: paramString(params, 'finish'),
      team: paramString(params, 'team'),
      race: paramString(params, 'race'),
      grid: paramString(params, 'grid'),
      grid_bucket: paramString(params, 'grid_bucket'),
      position: paramString(params, 'position'),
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
      year_from: value('year_from'),
      year_to: value('year_to'),
      round: value('round'),
      finish: value('finish'),
      team: value('team'),
      race: value('race'),
      grid: value('grid'),
      grid_bucket: value('grid_bucket'),
      position: value('position'),
      margin_op: value('margin_op'),
      margin_value: value('margin_value'),
      driver: value('driver'),
      page: 1
    });
  }

  function inPlusBucket(value) {
    return value === null || value === undefined || value < 1 || value > HEATMAP_LIMIT;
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
    var yearFrom = state.year_from ? parseInt(state.year_from, 10) : null;
    var yearTo = state.year_to ? parseInt(state.year_to, 10) : null;
    var round = state.round ? parseInt(state.round, 10) : null;
    var grid = state.grid ? parseInt(state.grid, 10) : null;
    var gridBucket = state.grid_bucket === '21+';
    var position = state.position && state.position !== '21+'
      ? parseInt(state.position, 10)
      : null;
    var positionBucket = state.position === '21+';
    var margin = state.margin_value !== '' ? parseFloat(state.margin_value) : null;

    return rows.filter(function (row) {
      if (year !== null && row.year !== year) {
        return false;
      }
      if (yearFrom !== null && row.year < yearFrom) {
        return false;
      }
      if (yearTo !== null && row.year > yearTo) {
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
      if (gridBucket && !inPlusBucket(row.grid_position)) {
        return false;
      }
      if (position !== null && row.position !== position) {
        return false;
      }
      if (positionBucket && !inPlusBucket(row.position)) {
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
      var hiddenValues = {
        driver: state.driver,
        year_from: state.year_from,
        year_to: state.year_to,
        grid_bucket: state.grid_bucket,
        position: state.position
      };
      Object.keys(hiddenValues).forEach(function (name) {
        var value = hiddenValues[name];
        var hidden = form.querySelector('input[type="hidden"][name="' + name + '"]');
        if (value) {
          if (!hidden) {
            hidden = document.createElement('input');
            hidden.type = 'hidden';
            hidden.name = name;
            form.appendChild(hidden);
          }
          hidden.value = value;
        } else if (hidden) {
          hidden.parentNode.removeChild(hidden);
        }
      });
    }

    var marginField = byId('margin-value-field');
    var marginValue = byId('margin_value');
    if (marginField && marginValue) {
      marginField.hidden = !state.margin_op;
      marginValue.disabled = !state.margin_op;
    }

    var advanced = document.querySelector('.advanced-filter');
    if (advanced) {
      advanced.open = Boolean(state.team || state.margin_op || state.grid || state.grid_bucket || state.race);
    }

    var hint = byId('results-driver-hint');
    if (hint) {
      var hints = [];
      if (state.driver && meta) {
        var name = (meta.driver_lookup && meta.driver_lookup[state.driver]) || state.driver;
        hints.push(
          '<p class="hint">Filtered to <strong>' + esc(name) + '</strong>. ' +
          '<a class="accent" href="' + esc(base + '/results/') + '">Clear driver filter</a></p>'
        );
      }
      if (state.position) {
        var gridLabel = state.grid_bucket ? '21+' : (state.grid || '—');
        var finishLabel = state.position === '21+' ? '21+' : state.position;
        var seasons = state.year_from || state.year_to
          ? ' · seasons ' + (state.year_from || meta.min_year) + '–' + (state.year_to || meta.max_year)
          : '';
        var clearState = {};
        Object.keys(state).forEach(function (key) { clearState[key] = state[key]; });
        clearState.grid = '';
        clearState.grid_bucket = '';
        clearState.position = '';
        clearState.page = 1;
        var clearQuery = queryFor(clearState, 1);
        hints.push(
          '<p class="hint">Heatmap cell: grid ' + esc(gridLabel) + ' · finish ' + esc(finishLabel) + esc(seasons) + '. ' +
          '<a class="accent" href="' + esc(base + '/results/' + (clearQuery ? '?' + clearQuery : '')) + '">Clear cell filter</a></p>'
        );
      }
      hint.innerHTML = hints.join('');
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
  var DRIVER_SORTS = { titles: true, wins: true, podiums: true, starts: true, points: true, name: true, seasons: true };

  function cleanDrivers(state) {
    return {
      q: String(state.q || '').trim(),
      sort: DRIVER_SORTS[state.sort] ? state.sort : 'titles',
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
    var field = sort === 'titles' ? 'titles' : (sort === 'starts' ? 'starts' : (sort === 'points' ? 'points' : (sort === 'seasons' ? 'seasons' : (sort === 'podiums' ? 'podiums' : 'wins'))));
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
      return '<tr><td colspan="9" class="no-data">No drivers match that search.</td></tr>';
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
          '<td class="num">' + num(item.titles) + '</td>' +
          '<td class="num">' + num(item.wins) + '</td>' +
          '<td class="num">' + num(item.podiums) + '</td>' +
          '<td class="num strong">' + num(item.points) + '</td>' +
          '<td class="num">' + item.seasons + '</td>' +
          '<td class="num">' + num(item.starts) + '</td>' +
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
        sub.textContent = num(total) + ' drivers have started a Grand Prix.';
      }
      var pill = byId('drivers-pill');
      if (pill) {
        pill.textContent = 'Page ' + state.page + ' / ' + pages;
      }
      var pager = byId('drivers-pagination');
      if (pager) {
        pager.innerHTML = pages > 1 ? paginationHTML(state, state.page, pages) : '';
      }
      document.querySelectorAll('.sort-head[data-sort]').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-sort') === state.sort);
      });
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
    var wdcDrivers = meta.wdc_drivers || {};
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
        titles: years.filter(function (year) {
          return wdcDrivers[year] === key;
        }).length,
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
      if (second.titles !== first.titles) {
        return second.titles - first.titles;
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

  function seasonTrend(rows, state, chartItems) {
    var allowed = Object.create(null);
    chartItems.forEach(function (item) { allowed[item.key] = true; });

    var races = Object.create(null);
    var seenYears = Object.create(null);
    var calendarMap = Object.create(null);
    var rangeDrivers = Object.create(null);
    rows.forEach(function (row) {
      if (row.year > state.year_to) {
        return;
      }
      var inRange = row.year >= state.year_from;
      // Calendar covers pre-range history too: month windows divide by all
      // races held in the period, including races before a driver's debut.
      var raceKey = row.year + '|' + row.round;
      if (!(raceKey in calendarMap)) {
        calendarMap[raceKey] = {
          year: row.year,
          round: row.round,
          month: row.month
        };
      }
      if (inRange) {
        seenYears[row.year] = true;
      }
      if (!row.driver_id || !allowed[row.driver_id]) {
        return;
      }
      if (inRange) { rangeDrivers[row.driver_id] = true; }
      // Keep pre-range races as rolling-window history, but only for drivers
      // who actually appear inside the selected range.
      var key = row.year + '|' + row.round + '|' + row.driver_id;
      var entry = races[key];
      if (!entry) {
        entry = { year: row.year, round: row.round, month: row.month, driver_id: row.driver_id, best: null };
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

    var entriesByDriver = Object.create(null);
    Object.keys(races).forEach(function (key) {
      var entry = races[key];
      var list = entriesByDriver[entry.driver_id];
      if (!list) {
        list = [];
        entriesByDriver[entry.driver_id] = list;
      }
      list.push(entry);
    });

    var drivers = chartItems.map(function (item) {
      // Only drivers with a race inside the selected range get a line. Their
      // pre-range races stay in the list as rolling-window context.
      var list = rangeDrivers[item.key] ? (entriesByDriver[item.key] || []) : [];
      list.sort(function (first, second) {
        return first.year - second.year || first.round - second.round;
      });
      return {
        key: item.key,
        name: item.name,
        color: item.color,
        years: list.map(function (entry) { return entry.year; }),
        rounds: list.map(function (entry) { return entry.round; }),
        months: list.map(function (entry) { return entry.month; }),
        win: list.map(function (entry) { return entry.best === 1 ? 1 : 0; }),
        podium: list.map(function (entry) {
          return entry.best !== null && entry.best <= 3 ? 1 : 0;
        }),
        point: list.map(function (entry) {
          return entry.best !== null && entry.best <= 10 ? POINT_SYSTEM[entry.best - 1] : 0;
        })
      };
    });

    var calendar = [];
    Object.keys(calendarMap).map(function (key) {
      return calendarMap[key];
    }).sort(function (first, second) {
      return first.year - second.year || first.round - second.round;
    }).forEach(function (race) {
      calendar.push({ year: race.year, round: race.round, month: race.month });
    });

    return { labels: years, calendar: calendar, drivers: drivers };
  }

  function trendPayload(trend, state) {
    var labels = {
      win: 'Wins',
      podium: 'Podiums',
      point: 'Adjusted points'
    };
    var units = {
      win: ' wins per race',
      podium: ' podiums per race',
      point: ' adjusted pts per race'
    };
    return {
      labels: trend.labels,
      calendar: trend.calendar || [],
      drivers: trend.drivers,
      mode: state.mode,
      metric: labels[state.mode],
      unit: units[state.mode],
      window_mode: state.window_mode || 'race',
      point_max: Math.max.apply(null, POINT_SYSTEM)
    };
  }

  function renderTrend(rows, state, chartItems, labelRange) {
    if (!window.F1Charts || !window.F1Charts.trendLine) {
      return;
    }
    var trend = seasonTrend(rows, state, chartItems);
    var payload = trendPayload(trend, state);
    var title = byId('trend-title');
    var sub = byId('trend-sub');
    var input = byId('moving-window');
    var windowMode = byId('window_mode');
    var mode = windowMode && windowMode.value === 'month' ? 'month' : 'race';
    var fallback = mode === 'month' ? 24 : 20;
    if (title) {
      title.textContent = payload.metric + ' rolling average by season';
    }
    if (sub) {
      var driverCount = chartItems.length;
      if (!driverCount) {
        sub.textContent = 'No drivers selected. Use Add Driver to put a line back on the chart.';
      } else {
        sub.textContent = ((state.drivers && state.drivers.length) ? 'Showing ' : 'Top ') +
          driverCount + (driverCount === 1 ? ' driver by ' : ' drivers by ') +
          (DASHBOARD_MODES[state.mode] || DASHBOARD_MODES.win).label.toLowerCase() +
          '. Click a driver below to hide or show their line.';
      }
    }
    window.F1Charts.trendLine(
      'trendChart',
      payload,
      input ? input.value : fallback,
      'trend-driver-toggles',
      mode,
      labelRange
    );
  }

  // Resolve a requested driver key that is outside the current top 20.
  function chartDriverItem(key, meta) {
    var name = (meta.driver_lookup && meta.driver_lookup[key]) || key;
    var representative = (meta.representative_teams && meta.representative_teams[key]) || {};
    return {
      key: key,
      name: name,
      color: representative.color || '#8ec5ff'
    };
  }

  // Rank every driver by their highest rolling average, using the chart's
  // fixed 20-race denominator. A first-race win is 1/20, not 100%. Pre-range
  // races feed the rolling window as context, but the peak is only taken from
  // races inside the selected range.
  function peakDriverOrder(rows, state) {
    var mode = state.mode === 'podium' ? 'podium' : (state.mode === 'point' ? 'point' : 'win');
    var windowSize = 20;
    var bestByDriver = Object.create(null);
    var rangeDrivers = Object.create(null);

    rows.forEach(function (row) {
      if (!row.driver_id || row.year > state.year_to) {
        return;
      }
      if (row.year >= state.year_from) { rangeDrivers[row.driver_id] = true; }
      var list = bestByDriver[row.driver_id];
      if (!list) {
        list = bestByDriver[row.driver_id] = Object.create(null);
      }
      var raceKey = row.year + '|' + row.round;
      var position = row.position;
      var entry = list[raceKey];
      if (!entry) {
        entry = list[raceKey] = { year: row.year, round: row.round, position: position };
      } else if (position !== null && position !== undefined &&
                 (entry.position === null || entry.position === undefined ||
                  position < entry.position)) {
        entry.position = position;
      }
    });

    var ranking = [];
    Object.keys(bestByDriver).forEach(function (key) {
      if (!rangeDrivers[key]) { return; }
      var list = Object.keys(bestByDriver[key]).map(function (raceKey) {
        return bestByDriver[key][raceKey];
      }).sort(function (first, second) {
        return first.year - second.year || first.round - second.round;
      });

      var queue = [];
      var total = 0;
      var peak = 0;
      list.forEach(function (entry) {
        var value = 0;
        if (entry.position !== null && entry.position !== undefined) {
          if (mode === 'win') {
            value = entry.position === 1 ? 1 : 0;
          } else if (mode === 'podium') {
            value = entry.position <= 3 ? 1 : 0;
          } else if (entry.position <= 10) {
            value = POINT_SYSTEM[entry.position - 1];
          }
        }
        queue.push(value);
        total += value;
        if (queue.length > windowSize) {
          total -= queue.shift();
        }
        if (entry.year < state.year_from) { return; }
        var average = total / windowSize;
        if (average > peak) { peak = average; }
      });
      if (peak > 0) {
        ranking.push({ key: key, peak: peak });
      }
    });

    ranking.sort(function (first, second) {
      if (second.peak !== first.peak) { return second.peak - first.peak; }
      return first.key < second.key ? -1 : (first.key > second.key ? 1 : 0);
    });
    return ranking.map(function (item) { return item.key; });
  }

  function chartItemsFor(items, state, meta, peakKeys) {
    var removed = state.removed || [];
    var byKey = Object.create(null);
    items.forEach(function (item) { byKey[item.key] = item; });
    var chartItems = [];
    var seen = Object.create(null);
    (peakKeys || []).forEach(function (key) {
      if (chartItems.length >= 20 || seen[key] || !byKey[key]) { return; }
      chartItems.push(byKey[key]);
      seen[key] = true;
    });
    // Fallback for very small ranges with fewer than 20 scoring drivers.
    items.forEach(function (item) {
      if (chartItems.length >= 20 || seen[item.key]) { return; }
      chartItems.push(item);
      seen[item.key] = true;
    });
    (state.drivers || []).forEach(function (key) {
      if (seen[key] || removed.indexOf(key) !== -1) {
        return;
      }
      chartItems.push(byKey[key] || chartDriverItem(key, meta));
      seen[key] = true;
    });
    return chartItems.filter(function (item) {
      return removed.indexOf(item.key) === -1;
    });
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
          '<td class="num">' + num(item.titles) + '</td>' +
          '<td class="num">' + num(item.wins) + '</td>' +
          '<td class="num">' + num(item.podiums) + '</td>' +
          '<td class="num">' + num(item.weighted_points) + '</td>' +
          '<td class="num">' + num(item.seasons) + '</td>' +
          '<td class="num">' + num(item.starts) + '</td>' +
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

  function renderDashboard(rows, meta, state) {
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

    var body = byId('dashboard-body');
    if (body) {
      body.innerHTML = dashboardRowsHTML(tableItems, metric.suffix);
    }
    var tableSub = byId('dashboard-table-sub');
    if (tableSub) {
      tableSub.textContent = 'Showing top ' + tableItems.length + ' of ' + num(items.length) +
        ' drivers. The most successful stint determines driver\'s representing team.';
    }
    syncDashboardForm(state);
    syncYearRangeWidgets();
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

    function go(next) {
      state = cleanDashboard(next, meta);
      navigate(state);
      render();
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (meta) {
        go(dashboardFromForm(form, meta));
      }
    });
    // Auto-refresh: statistic and weighting controls refresh the chart,
    // leaderboard and pills (mirrors the Django page).
    ['mode', 'weighting', 'average', 'threshold'].forEach(function (id) {
      var el = byId(id);
      if (!el) { return; }
      el.addEventListener('change', function () {
        if (meta) { go(dashboardFromForm(form, meta)); }
      });
    });
    form.querySelectorAll('[data-value-for]').forEach(function (el) {
      el.addEventListener('change', function () {
        setTimeout(function () {
          if (meta) { go(dashboardFromForm(form, meta)); }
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

  /* --------------------------------------------------------------- heatmap */

  function cleanHeatmap(state) {
    var next = cleanResults(state);
    // The heatmap uses the Results filters minus the round (an axis is not a
    // filter here), the grid filter (shown on the x-axis), and the finish and
    // winning-margin filters (which would skew the classification counts).
    // A season range replaces the single-season select.
    next.round = '';
    next.grid = '';
    next.year = '';
    next.finish = '';
    next.margin_op = '';
    next.margin_value = '';
    next.year_from = positiveInt(state.year_from);
    next.year_to = positiveInt(state.year_to);
    next.page = 1;
    return next;
  }

  function readHeatmapState() {
    var params = new URLSearchParams(window.location.search);
    return cleanHeatmap({
      q: paramString(params, 'q'),
      year_from: paramString(params, 'year_from'),
      year_to: paramString(params, 'year_to'),
      team: paramString(params, 'team'),
      race: paramString(params, 'race'),
      driver: paramString(params, 'driver')
    });
  }

  function heatmapFromForm(form) {
    var data = new FormData(form);
    function value(name) {
      var item = data.get(name);
      return item === null ? '' : String(item);
    }
    return cleanHeatmap({
      q: value('q'),
      year_from: value('year_from'),
      year_to: value('year_to'),
      team: value('team'),
      race: value('race'),
      driver: value('driver')
    });
  }

  function heatmapGridLabel(value) {
    if (value === null || value === undefined || value < 1) {
      return '21+';
    }
    return value > HEATMAP_LIMIT ? '21+' : String(value);
  }

  function heatmapFinishLabel(value) {
    if (value === null || value === undefined || value < 1) {
      return '21+';
    }
    return value > HEATMAP_LIMIT ? '21+' : String(value);
  }

  function resolveHeatmapDriver(state, meta) {
    if (state.driver) { return state.driver; }
    if (!state.q || !meta || !meta.driver_lookup) { return ''; }
    var needle = normalize(state.q);
    var lookup = meta.driver_lookup;
    var ids = Object.keys(lookup);
    for (var index = 0; index < ids.length; index += 1) {
      if (normalize(lookup[ids[index]]) === needle || normalize(ids[index]) === needle) {
        return ids[index];
      }
    }
    return '';
  }

  function eraPoleWinAverage(rows, driverId, yearFrom, yearTo) {
    if (!driverId || !rows || !rows.length) { return null; }
    var firstYear = null;
    var lastYear = null;
    rows.forEach(function (row) {
      if (row.driver_id !== driverId) { return; }
      var year = parseInt(row.year, 10);
      if (!isFinite(year)) { return; }
      if (firstYear === null || year < firstYear) { firstYear = year; }
      if (lastYear === null || year > lastYear) { lastYear = year; }
    });
    if (firstYear === null || lastYear === null) { return null; }

    var from = parseInt(yearFrom, 10);
    var to = parseInt(yearTo, 10);
    if (isFinite(from) && from > firstYear) { firstYear = from; }
    if (isFinite(to) && to < lastYear) { lastYear = to; }
    if (firstYear > lastYear) { return null; }

    var byYear = Object.create(null);
    rows.forEach(function (row) {
      var year = parseInt(row.year, 10);
      if (!isFinite(year) || year < firstYear || year > lastYear) { return; }
      if (row.grid_position !== 1) { return; }
      var item = byYear[year] || (byYear[year] = { starts: 0, wins: 0 });
      item.starts += 1;
      if (row.position === 1) { item.wins += 1; }
    });

    var total = 0;
    var count = 0;
    Object.keys(byYear).forEach(function (year) {
      var item = byYear[year];
      if (!item.starts) { return; }
      total += (item.wins / item.starts) * 100;
      count += 1;
    });
    return count ? total / count : null;
  }

  function heatmapMatrix(rows) {
    var gridLabels = [];
    var finishLabels = [];
    var index;
    for (index = 1; index <= HEATMAP_LIMIT; index += 1) {
      gridLabels.push(String(index));
      finishLabels.push(String(index));
    }
    gridLabels.push('21+');
    finishLabels.push('21+');

    var gridIndex = Object.create(null);
    var finishIndex = Object.create(null);
    gridLabels.forEach(function (label, position) { gridIndex[label] = position; });
    finishLabels.forEach(function (label, position) { finishIndex[label] = position; });

    var counts = finishLabels.map(function () {
      return gridLabels.map(function () { return 0; });
    });

    rows.forEach(function (row) {
      var grid = heatmapGridLabel(row.grid_position);
      var finish = heatmapFinishLabel(row.position);
      counts[finishIndex[finish]][gridIndex[grid]] += 1;
    });

    var total = 0;
    var maximum = 0;
    counts.forEach(function (line) {
      line.forEach(function (value) {
        total += value;
        if (value > maximum) { maximum = value; }
      });
    });

    return {
      grid_labels: gridLabels,
      finish_labels: finishLabels,
      rows: finishLabels.map(function (label, rowIndex) {
        return {
          label: label,
          cells: counts[rowIndex].map(function (value, colIndex) {
            return {
              count: value,
              grid: gridLabels[colIndex],
              alpha: value && maximum
                ? Math.round((0.12 + 0.74 * (value / maximum)) * 1000) / 1000
                : 0,
              pct: total ? Math.round((value / total * 100) * 100) / 100 : 0
            };
          })
        };
      }),
      max_count: maximum,
      total: total
    };
  }

  function heatmapTableHTML(matrix) {
    if (!matrix.total) {
      return '<div class="no-data">No classifications match these filters.</div>';
    }
    var head = '<tr>' +
      '<th class="heat-corner" rowspan="2" scope="col"></th>' +
      '<th class="heat-row-head" rowspan="2" scope="col"></th>' +
      '<th class="heat-axis-x" colspan="' + matrix.grid_labels.length + '">Grid</th>' +
      '</tr><tr>' +
      matrix.grid_labels.map(function (label) {
        return '<th scope="col">' + esc(label) + '</th>';
      }).join('') + '</tr>';
    var body = matrix.rows.map(function (row, rowIndex) {
      var cells = row.cells.map(function (cell) {
        var classes = 'heat-cell' + (cell.count ? ' filled clickable' : '');
        var style = cell.count ? ' style="--heat: ' + cell.alpha + '"' : '';
        var link = cell.count
          ? ' data-heat-grid="' + esc(cell.grid) +
            '" data-heat-finish="' + esc(row.label) +
            '" data-heat-count="' + cell.count + '" tabindex="0"'
          : '';
        return '<td class="' + classes + '"' + link + style + '>' +
          (cell.count ? cell.count : '') + '</td>';
      }).join('');
      var axis = rowIndex === 0
        ? '<th class="heat-axis-y" rowspan="' + matrix.rows.length + '">Finish</th>'
        : '';
      return '<tr>' + axis + '<th scope="row">' + esc(row.label) + '</th>' + cells + '</tr>';
    }).join('');
    return (
      '<div class="heatmap-wrap"><table class="heatmap-table">' +
        '<thead>' + head + '</thead><tbody>' + body + '</tbody>' +
      '</table></div>'
    );
  }

  function syncHeatmapForm(state, meta) {
    var summary = (meta && meta.summary) || {};
    var yearFrom = state.year_from || (summary.min_year ? String(summary.min_year) : '');
    var yearTo = state.year_to || (summary.max_year ? String(summary.max_year) : '');
    var mapping = {
      'heat-q': state.q,
      'heat-year-from': yearFrom,
      'heat-year-to': yearTo,
      'heat-race': state.race,
      'heat-team': state.team
    };
    Object.keys(mapping).forEach(function (id) {
      var input = byId(id);
      if (input) { input.value = mapping[id]; }
    });

    var teamInput = byId('heat-team-input');
    if (teamInput) {
      var teamName = '';
      if (state.team) {
        var teams = (meta && meta.teams) || [];
        for (var index = 0; index < teams.length; index += 1) {
          if (teams[index].id === state.team) {
            teamName = teams[index].name;
            break;
          }
        }
        teamName = teamName || state.team;
      }
      teamInput.value = teamName;
    }

    var driverId = resolveHeatmapDriver(state, meta);
    var form = byId('heatmap-form');
    if (form) {
      var hidden = form.querySelector('input[name="driver"]');
      if (driverId) {
        if (!hidden) {
          hidden = document.createElement('input');
          hidden.type = 'hidden';
          hidden.name = 'driver';
          hidden.id = 'heat-driver';
          form.appendChild(hidden);
        }
        hidden.value = driverId;
      } else if (hidden) {
        hidden.parentNode.removeChild(hidden);
      }
    }

    var advanced = document.querySelector('#heatmap-form .advanced-filter');
    if (advanced) {
      advanced.open = Boolean(state.team || state.race);
    }

    var hint = byId('heatmap-driver-hint');
    if (hint) {
      if (driverId && meta) {
        var name = (meta.driver_lookup && meta.driver_lookup[driverId]) || driverId;
        hint.innerHTML = (
          '<p class="hint">Filtered to <strong>' + esc(name) + '</strong>. ' +
          '<a class="accent" href="' + esc(base + '/charts/heatmap/') + '">Clear driver filter</a></p>'
        );
      } else {
        hint.innerHTML = '';
      }
    }
  }

  function initHeatmap() {
    var form = byId('heatmap-form');
    var body = byId('heatmap-body');
    if (!form || !body) {
      return;
    }
    var rows = null;
    var meta = null;
    var state = readHeatmapState();

    function render() {
      if (!rows || !meta) {
        return;
      }
      var matrix = heatmapMatrix(filterResults(rows, state, meta));
      body.innerHTML = heatmapTableHTML(matrix);
      var sub = byId('heatmap-sub');
      if (sub) {
        sub.textContent = num(matrix.total) + ' classification row' +
          (matrix.total === 1 ? '' : 's') + ' match your filters. ' +
          'Rows are race classification, columns are grid position.';
      }
      var legend = document.querySelector('.heatmap-legend-note');
      if (legend) {
        legend.textContent = 'Max cell: ' + num(matrix.max_count);
      }
      var ratioEl = byId('heatmap-pole-ratio');
      if (ratioEl) {
        var poleStarts = 0;
        var poleWins = 0;
        matrix.rows.forEach(function (row) {
          row.cells.forEach(function (cell) {
            if (cell.grid === '1') {
              poleStarts += cell.count;
              if (row.label === '1') {
                poleWins += cell.count;
              }
            }
          });
        });
        var ratio = poleStarts ? ((poleWins / poleStarts) * 100).toFixed(2) + '%' : '—';
        var ratioDriver = resolveHeatmapDriver(state, meta);
        var text = ratioDriver
          ? 'Pole-to-win conversion ratio for this driver: ' + ratio
          : 'Pole-to-win conversion ratio: ' + ratio;
        if (ratioDriver) {
          var eraRatio = eraPoleWinAverage(
            rows, ratioDriver, state.year_from, state.year_to
          );
          text += ' (Average in this era: ' +
            (eraRatio === null ? '—' : eraRatio.toFixed(2) + '%') + ')';
        }
        ratioEl.textContent = text;
      }
      syncHeatmapForm(state, meta);
      syncYearRangeWidgets();
      markReady();
    }

    function go(next) {
      state = cleanHeatmap(next);
      navigate(state);
      render();
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      go(heatmapFromForm(form));
    });
    ['heat-year-from', 'heat-year-to'].forEach(function (id) {
      var el = byId(id);
      if (!el) { return; }
      el.addEventListener('change', function () {
        go(heatmapFromForm(form));
      });
    });
    window.addEventListener('popstate', function () {
      state = readHeatmapState();
      render();
    });

    Promise.all([loadJSON('meta.json'), loadJSON('results.json')])
      .then(function (values) {
        meta = values[0];
        rows = values[1];
        state = readHeatmapState();
        render();
      })
      .catch(showError);
  }

  /* ---------------------------------------------------------------- charts */
  var CHART_DEFAULT_WINDOW = { race: 20, month: 24 };
  var CHART_WINDOW_RANGE = { race: [1, 200], month: [12, 60] };
  var CHART_WINDOW_LABEL = { race: 'Races per average', month: 'Months per average' };
  var CHART_METRICS = { win: 'Wins', podium: 'Podiums', point: 'Adjusted points' };

  function applyChartsWindowBounds(mode, reset) {
    var input = byId('moving-window');
    var label = byId('moving-window-label');
    var range = CHART_WINDOW_RANGE[mode] || CHART_WINDOW_RANGE.race;
    if (label) {
      label.textContent = CHART_WINDOW_LABEL[mode] || CHART_WINDOW_LABEL.race;
    }
    if (!input) {
      return;
    }
    input.min = String(range[0]);
    input.max = String(range[1]);
    if (reset) {
      input.value = String(CHART_DEFAULT_WINDOW[mode] || CHART_DEFAULT_WINDOW.race);
      return;
    }
    var value = parseInt(input.value, 10);
    if (!isFinite(value) || value < 1) {
      value = CHART_DEFAULT_WINDOW[mode] || CHART_DEFAULT_WINDOW.race;
    }
    input.value = String(clamp(value, range[0], range[1]));
  }

  function parseKeys(value) {
    var list = Array.isArray(value) ? value : String(value || '').split(',');
    var keys = [];
    list.forEach(function (key) {
      key = String(key || '').trim();
      if (key && keys.indexOf(key) === -1) {
        keys.push(key);
      }
    });
    return keys.slice(0, 50);
  }

  function cleanCharts(state, meta) {
    var mode = DASHBOARD_MODES[state.mode] ? state.mode : 'win';
    var minYear = meta.min_year;
    var maxYear = meta.max_year;
    var yearFrom = clamp(parseInt(state.year_from, 10) || minYear, minYear, maxYear);
    var yearTo = clamp(parseInt(state.year_to, 10) || maxYear, minYear, maxYear);
    if (yearFrom > yearTo) {
      var swap = yearFrom;
      yearFrom = yearTo;
      yearTo = swap;
    }
    var windowMode = state.window_mode === 'month' ? 'month' : 'race';
    var range = CHART_WINDOW_RANGE[windowMode];
    var size = parseInt(state.window, 10);
    if (!isFinite(size) || size < 1) {
      size = CHART_DEFAULT_WINDOW[windowMode];
    }
    size = clamp(size, range[0], range[1]);
    return {
      mode: mode,
      year_from: yearFrom,
      year_to: yearTo,
      window_mode: windowMode,
      window: size,
      drivers: parseKeys(state.drivers),
      removed: parseKeys(state.removed)
    };
  }

  function readChartsState(meta) {
    var params = new URLSearchParams(window.location.search);
    return cleanCharts({
      mode: paramString(params, 'mode'),
      year_from: paramString(params, 'year_from'),
      year_to: paramString(params, 'year_to'),
      window_mode: paramString(params, 'window_mode'),
      window: paramString(params, 'window'),
      drivers: paramString(params, 'drivers')
    }, meta);
  }

  function chartsFromForm(form, meta, previous) {
    var data = new FormData(form);
    var formFrom = data.get('year_from') || '';
    var formTo = data.get('year_to') || '';
    var from = formFrom;
    var to = formTo;
    // While an Aggregate time zoom is active the inputs show the zoom span.
    // For any input that was not edited, keep using the full base range so the
    // rolling averages still have their pre-zoom history.
    if (previous && previous.zoom) {
      if (String(previous.zoom.from) === String(formFrom)) {
        from = previous.year_from;
      }
      if (String(previous.zoom.to) === String(formTo)) {
        to = previous.year_to;
      }
    }
    return cleanCharts({
      mode: data.get('mode') || '',
      year_from: from,
      year_to: to,
      window_mode: data.get('window_mode') || '',
      window: data.get('window') || '',
      drivers: data.get('drivers') || '',
      removed: previous ? previous.removed : []
    }, meta);
  }

  function syncChartsForm(state) {
    var mode = byId('mode');
    var yearFrom = byId('year_from');
    var yearTo = byId('year_to');
    var windowMode = byId('window_mode');
    var drivers = byId('chart-drivers');
    var range = state.zoom || { from: state.year_from, to: state.year_to };
    if (mode) { mode.value = state.mode; }
    if (yearFrom) { yearFrom.value = range.from; }
    if (yearTo) { yearTo.value = range.to; }
    if (windowMode) { windowMode.value = state.window_mode; }
    if (drivers) { drivers.value = (state.drivers || []).join(','); }
    applyChartsWindowBounds(state.window_mode, false);
    var windowInput = byId('moving-window');
    if (windowInput) { windowInput.value = state.window; }
    syncYearRangeWidgets();
  }

  function renderCharts(rows, meta, state) {
    var statState = {
      mode: state.mode,
      weighting: 'race',
      average: false,
      threshold: 1,
      year_from: state.year_from,
      year_to: state.year_to
    };
    var items = getStat(rows, meta, statState);
    var peakKeys = peakDriverOrder(rows, state);
    var chartItems = chartItemsFor(items, state, meta, peakKeys);
    var title = byId('trend-title');
    var sub = byId('trend-sub');
    var pill = byId('trend-pill');
    var metric = DASHBOARD_MODES[state.mode] || DASHBOARD_MODES.win;

    if (title) {
      title.textContent = (CHART_METRICS[state.mode] || CHART_METRICS.win) +
        ' rolling average by season';
    }
    if (sub) {
      sub.textContent = ((state.drivers && state.drivers.length) ? 'Showing ' : 'Top ') +
        chartItems.length + (chartItems.length === 1 ? ' driver by ' : ' drivers by ') +
        metric.label.toLowerCase() + '. Click a driver below to hide or show their line.';
    }
    if (pill) {
      var range = state.zoom || { from: state.year_from, to: state.year_to };
      pill.textContent = range.from + ' – ' + range.to;
    }

    syncChartsForm(state);
    window.F1ChartsTrend = {
      draw: function () {
        renderTrend(rows, state, chartItems, state.zoom || null);
      },
      removeUnselected: function () {
        var removed = state.removed || (state.removed = []);
        var changed = false;
        chartItems.forEach(function (item) {
          if (!window.F1Charts.trendIsHidden(item.key)) { return; }
          if (removed.indexOf(item.key) === -1) { removed.push(item.key); }
          var index = state.drivers.indexOf(item.key);
          if (index !== -1) { state.drivers.splice(index, 1); }
          window.F1Charts.trendClear(item.key);
          changed = true;
        });
        if (!changed) { return; }
        renderCharts(rows, meta, state);
      },
      addDriver: function (key) {
        key = String(key || '').trim();
        if (!key) { return; }
        window.F1Charts.trendShow(key);
        var removed = state.removed || (state.removed = []);
        var removedIndex = removed.indexOf(key);
        if (removedIndex !== -1) { removed.splice(removedIndex, 1); }
        if (state.drivers.indexOf(key) === -1) { state.drivers.push(key); }
        renderCharts(rows, meta, state);
      },
      aggregate: function () {
        if (!window.F1Charts || !window.F1Charts.trendSpan) { return; }
        var trend = seasonTrend(rows, state, chartItems);
        var span = window.F1Charts.trendSpan(
          trend.drivers,
          state.mode,
          state.window,
          trend.labels,
          state.window_mode
        );
        if (!span) { return; }
        state.zoom = { from: span[0], to: span[1] };
        syncChartsForm(state);
        var pill = byId('trend-pill');
        if (pill) { pill.textContent = span[0] + ' – ' + span[1]; }
        renderTrend(rows, state, chartItems, state.zoom);
      }
    };
    renderTrend(rows, state, chartItems, state.zoom || null);
    markReady();
  }

  function chartDriverKey(input, options) {
    var keyInput = byId('chart-driver-key');
    var key = keyInput ? String(keyInput.value || '').trim() : '';
    if (!key && input) {
      var label = input.value.trim().toLowerCase();
      for (var index = 0; index < options.length; index += 1) {
        if (String(options[index].label).toLowerCase() === label) {
          key = String(options[index].value);
          break;
        }
      }
    }
    return key;
  }

  function initCharts() {
    var form = byId('charts-form');
    if (!form) {
      return;
    }
    var rows = null;
    var meta = null;
    var state = null;
    var driverOptionsEl = byId('chart-driver-options');
    var driverOptions = [];
    try {
      driverOptions = driverOptionsEl ? JSON.parse(driverOptionsEl.textContent) : [];
    } catch (error) {
      driverOptions = [];
    }

    function render() {
      if (!rows || !meta || !state) {
        return;
      }
      renderCharts(rows, meta, state);
    }

    function go(next) {
      state = cleanCharts(next, meta);
      navigate(state);
      render();
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (meta) {
        go(chartsFromForm(form, meta, state));
      }
    });
    ['mode', 'year_from', 'year_to'].forEach(function (id) {
      var el = byId(id);
      if (!el) { return; }
      el.addEventListener('change', function () {
        if (meta) { go(chartsFromForm(form, meta, state)); }
      });
    });

    var windowMode = byId('window_mode');
    if (windowMode) {
      windowMode.addEventListener('change', function () {
        var nextMode = windowMode.value === 'month' ? 'month' : 'race';
        applyChartsWindowBounds(nextMode, true);
        if (state) {
          state.window_mode = nextMode;
          state.window = parseInt(byId('moving-window').value, 10) || state.window;
        }
        if (window.F1ChartsTrend) { window.F1ChartsTrend.draw(); }
      });
    }
    var windowInput = byId('moving-window');
    if (windowInput) {
      windowInput.addEventListener('input', function () {
        if (state) { state.window = parseInt(windowInput.value, 10) || state.window; }
        if (window.F1ChartsTrend) { window.F1ChartsTrend.draw(); }
      });
      windowInput.addEventListener('change', function () {
        applyChartsWindowBounds(
          windowMode && windowMode.value === 'month' ? 'month' : 'race',
          false
        );
        if (state) { state.window = parseInt(windowInput.value, 10) || state.window; }
        if (window.F1ChartsTrend) { window.F1ChartsTrend.draw(); }
      });
    }

    var aggregateButton = byId('charts-aggregate');
    if (aggregateButton) {
      aggregateButton.addEventListener('click', function () {
        if (window.F1ChartsTrend) { window.F1ChartsTrend.aggregate(); }
      });
    }

    var removeButton = byId('trend-remove-unselected');
    if (removeButton) {
      removeButton.addEventListener('click', function () {
        if (window.F1ChartsTrend) { window.F1ChartsTrend.removeUnselected(); }
      });
    }

    var addButton = byId('trend-add-driver');
    if (addButton) {
      addButton.addEventListener('click', function () {
        var input = byId('chart-driver-input');
        var key = chartDriverKey(input, driverOptions);
        var keyInput = byId('chart-driver-key');
        if (input) { input.value = ''; }
        if (keyInput) { keyInput.value = ''; }
        if (key && window.F1ChartsTrend) { window.F1ChartsTrend.addDriver(key); }
      });
    }

    window.addEventListener('popstate', function () {
      if (meta) {
        state = readChartsState(meta);
        render();
      }
    });

    Promise.all([loadJSON('meta.json'), loadJSON('results.json')])
      .then(function (values) {
        meta = values[0];
        rows = values[1];
        state = readChartsState(meta);
        render();
      })
      .catch(showError);
  }

  /* ---------------------------------------------------------------- network */

  function emptyNetworkData() {
    return { driver: '', driver_name: '', nodes: [], edges: [], initial: [] };
  }

  function networkFromForm(form) {
    var hidden = form ? form.querySelector('input[name="driver"]') : null;
    var query = form ? form.querySelector('input[name="q"]') : null;
    var yearFrom = form ? form.querySelector('input[name="year_from"]') : null;
    var yearTo = form ? form.querySelector('input[name="year_to"]') : null;
    return {
      driver: hidden ? String(hidden.value || '').trim() : '',
      q: query ? String(query.value || '').trim() : '',
      year_from: yearFrom ? String(yearFrom.value || '').trim() : '',
      year_to: yearTo ? String(yearTo.value || '').trim() : ''
    };
  }

  function readNetworkState(meta) {
    var params = new URLSearchParams(window.location.search);
    var fromForm = networkFromForm(byId('network-form'));
    var minYear = meta && meta.min_year ? Number(meta.min_year) : 1950;
    var maxYear = meta && meta.max_year ? Number(meta.max_year) : minYear;
    var yearFrom = paramInt(params, 'year_from', fromForm.year_from || minYear);
    var yearTo = paramInt(params, 'year_to', fromForm.year_to || maxYear);
    yearFrom = clamp(yearFrom, minYear, maxYear);
    yearTo = clamp(yearTo, minYear, maxYear);
    if (yearFrom > yearTo) {
      var swap = yearFrom;
      yearFrom = yearTo;
      yearTo = swap;
    }
    return {
      driver: paramString(params, 'driver') || fromForm.driver,
      q: paramString(params, 'q') || fromForm.q,
      year_from: yearFrom,
      year_to: yearTo
    };
  }

  function syncNetworkForm(state, meta, driverId) {
    var form = byId('network-form');
    var minYear = meta && meta.min_year ? Number(meta.min_year) : 1950;
    var maxYear = meta && meta.max_year ? Number(meta.max_year) : minYear;
    if (form) {
      var hidden = form.querySelector('input[name="driver"]');
      var query = form.querySelector('input[name="q"]');
      var yearFrom = form.querySelector('input[name="year_from"]');
      var yearTo = form.querySelector('input[name="year_to"]');
      if (hidden) { hidden.value = driverId || ''; }
      if (query && driverId && meta && meta.driver_lookup) {
        query.value = meta.driver_lookup[driverId] || driverId;
      }
      if (yearFrom) { yearFrom.value = String(state.year_from || minYear); }
      if (yearTo) { yearTo.value = String(state.year_to || maxYear); }
    }

    var hint = byId('network-driver-hint');
    if (hint) {
      if (driverId && meta) {
        var name = (meta.driver_lookup && meta.driver_lookup[driverId]) || driverId;
        var range = '';
        if (state.year_from !== minYear || state.year_to !== maxYear) {
          range = ' (' + esc(String(state.year_from)) + '–' + esc(String(state.year_to)) + ')';
        }
        hint.innerHTML = '<p class="hint">Showing the network for <strong>' +
          esc(name) + '</strong>' + range + '.</p>';
      } else {
        hint.innerHTML = '';
      }
    }

    var reset = byId('network-reset');
    if (reset) { reset.disabled = !driverId; }
    var clear = byId('network-clear-all');
    if (clear) {
      clear.disabled = !(driverId || (state && state.q) ||
        (state && (state.year_from !== minYear || state.year_to !== maxYear)));
    }
    if (typeof syncYearRangeWidgets === 'function') {
      syncYearRangeWidgets(form || document);
    }
  }

  function buildNetworkBase(rows, meta) {
    var info = Object.create(null);
    var races = Object.create(null);
    var teamSeasons = Object.create(null);
    var teamColors = Object.create(null);
    var representative = (meta && meta.representative_teams) || {};

    rows.forEach(function (row) {
      var key = row.driver_id;
      if (!key) { return; }
      var item = info[key];
      if (!item) {
        item = {
          key: key,
          name: (meta && meta.driver_lookup && meta.driver_lookup[key]) || row.driver_name || key,
          starts: 0,
          years: Object.create(null),
          first: null,
          last: null,
          color: ''
        };
        info[key] = item;
      }
      item.starts += 1;
      var year = parseInt(row.year, 10);
      if (isFinite(year)) {
        item.years[year] = true;
        if (item.first === null || year < item.first) { item.first = year; }
        if (item.last === null || year > item.last) { item.last = year; }
      }
      if (!item.color && row.team_color) {
        item.color = teamColor(row.team_color, key);
      }

      if (row.grid_position === null || row.grid_position === undefined || row.grid_position === '') {
        return;
      }
      var raceKey = row.year + '|' + row.round;
      if (!races[raceKey]) { races[raceKey] = Object.create(null); }
      races[raceKey][key] = true;

      if (!row.team_id) { return; }
      if (!teamColors[row.team_id]) {
        teamColors[row.team_id] = teamColor(row.team_color, row.team_id);
      }
      var teamKey = row.year + '|' + row.team_id;
      if (!teamSeasons[teamKey]) { teamSeasons[teamKey] = Object.create(null); }
      if (!teamSeasons[teamKey][key]) { teamSeasons[teamKey][key] = Object.create(null); }
      teamSeasons[teamKey][key][row.round] = true;
    });

    var pairs = Object.create(null);
    Object.keys(teamSeasons).forEach(function (teamKey) {
      var parts = teamKey.split('|');
      var year = parseInt(parts[0], 10);
      var teamId = parts.slice(1).join('|');
      var starters = teamSeasons[teamKey];
      var keys = Object.keys(starters).sort();
      var roundsByYear = (meta && meta.rounds_by_year) || {};
      var seasonRounds = parseInt(roundsByYear[year], 10);
      if (!isFinite(seasonRounds) || seasonRounds <= 0) {
        keys.forEach(function (key) {
          Object.keys(starters[key]).forEach(function (round) {
            seasonRounds = Math.max(seasonRounds, parseInt(round, 10) || 0);
          });
        });
      }
      if (!isFinite(seasonRounds) || seasonRounds <= 0) { seasonRounds = 1; }

      keys.forEach(function (first, firstIndex) {
        keys.slice(firstIndex + 1).forEach(function (second) {
          var shared = 0;
          Object.keys(starters[first]).forEach(function (round) {
            if (starters[second][round]) { shared += 1; }
          });
          if (!shared) { return; }
          var left = first < second ? first : second;
          var right = first < second ? second : first;
          var pairKey = left + '|' + right;
          var pair = pairs[pairKey];
          if (!pair) {
            pair = pairs[pairKey] = {
              a: left,
              b: right,
              weight: 0,
              years: Object.create(null),
              teamWeights: Object.create(null)
            };
          }
          var weight = shared / seasonRounds;
          pair.weight += weight;
          pair.years[year] = true;
          pair.teamWeights[teamId] = (pair.teamWeights[teamId] || 0) + weight;
        });
      });
    });

    var nodes = Object.keys(info).sort().map(function (key) {
      var item = info[key];
      var team = representative[key] || {};
      return {
        key: key,
        name: item.name,
        color: team.color || item.color || teamColor('', key),
        seasons: Object.keys(item.years).length,
        starts: item.starts,
        first_year: item.first,
        last_year: item.last,
        titles: 0
      };
    });

    var edges = Object.keys(pairs).sort().map(function (pairKey) {
      var pair = pairs[pairKey];
      var teamId = '';
      var best = -1;
      Object.keys(pair.teamWeights || {}).forEach(function (candidate) {
        var value = pair.teamWeights[candidate];
        if (value > best || (value === best && candidate < teamId)) {
          best = value;
          teamId = candidate;
        }
      });
      return {
        a: pair.a,
        b: pair.b,
        weight: Math.round(pair.weight * 10000) / 10000,
        seasons: Object.keys(pair.years).map(function (year) {
          return parseInt(year, 10);
        }).sort(function (left, right) { return left - right; }),
        team_id: teamId,
        color: teamColors[teamId] || teamColor('', teamId || pair.a)
      };
    });

    return { info: info, nodes: nodes, edges: edges };
  }

  function buildNetworkCoDrivers(rows, yearFrom, yearTo) {
    var races = Object.create(null);
    rows.forEach(function (row) {
      var key = row.driver_id;
      if (!key) { return; }
      if (row.grid_position === null || row.grid_position === undefined || row.grid_position === '') {
        return;
      }
      var year = parseInt(row.year, 10);
      if (isFinite(yearFrom) && year < yearFrom) { return; }
      if (isFinite(yearTo) && year > yearTo) { return; }
      var raceKey = row.year + '|' + row.round;
      if (!races[raceKey]) { races[raceKey] = Object.create(null); }
      races[raceKey][key] = true;
    });

    var coDrivers = Object.create(null);
    Object.keys(races).forEach(function (raceKey) {
      var starters = Object.keys(races[raceKey]);
      starters.forEach(function (key) {
        if (!coDrivers[key]) { coDrivers[key] = Object.create(null); }
        starters.forEach(function (other) {
          if (other !== key) { coDrivers[key][other] = true; }
        });
      });
    });
    return coDrivers;
  }

  function buildNetworkData(base, driverId, meta, coDrivers) {
    if (!driverId || !base.info[driverId]) {
      return emptyNetworkData();
    }
    var source = coDrivers || Object.create(null);
    var initial = Object.keys(source[driverId] || {});
    if (initial.indexOf(driverId) === -1) { initial.push(driverId); }
    initial.sort();
    return {
      driver: driverId,
      driver_name: (meta && meta.driver_lookup && meta.driver_lookup[driverId]) || driverId,
      nodes: base.nodes,
      edges: base.edges,
      initial: initial
    };
  }

  function networkDriverYearsFromOptions(driverId) {
    var element = byId('network-driver-options');
    if (!element || !driverId) { return null; }
    try {
      var options = JSON.parse(element.textContent || '[]');
      for (var i = 0; i < options.length; i += 1) {
        var option = options[i];
        if (option && option.value === driverId && option.first_year && option.last_year) {
          return { min: Number(option.first_year), max: Number(option.last_year) };
        }
      }
    } catch (error) { /* ignore */ }
    return null;
  }

  function applyNetworkDriverBounds(driverId, resetValues) {
    var range = document.querySelector('#network-form [data-year-range]');
    if (!range) { return null; }
    var globalMin = parseInt(range.dataset.globalMin || range.dataset.min, 10);
    var globalMax = parseInt(range.dataset.globalMax || range.dataset.max, 10);
    var years = networkDriverYearsFromOptions(driverId);
    var min = years ? years.min : globalMin;
    var max = years ? years.max : globalMax;
    if (!isFinite(min) || !isFinite(max)) { return null; }
    range.dataset.min = String(min);
    range.dataset.max = String(max);
    var from = byId(range.dataset.fromInput);
    var to = byId(range.dataset.toInput);
    if (from && to) {
      if (resetValues) {
        from.value = String(min);
        to.value = String(max);
      } else {
        var fromValue = clamp(parseInt(from.value, 10) || min, min, max);
        var toValue = clamp(parseInt(to.value, 10) || max, min, max);
        if (fromValue > toValue) { fromValue = toValue; }
        from.value = String(fromValue);
        to.value = String(toValue);
      }
    }
    syncYearRangeWidgets();
    return { min: min, max: max };
  }

  function initNetwork() {
    var form = byId('network-form');
    if (!form || !window.F1Network) {
      return;
    }

    var meta = null;
    var rows = null;
    var base = null;
    var coDrivers = null;
    var coDriversKey = '';
    var state = readNetworkState(null);

    window.F1NetworkClearAll = function () {
      var minYear = meta && meta.min_year ? Number(meta.min_year) : 1950;
      var maxYear = meta && meta.max_year ? Number(meta.max_year) : minYear;
      applyNetworkDriverBounds('', true);
      state = { driver: '', q: '', year_from: minYear, year_to: maxYear };
      window.F1Network.init(emptyNetworkData());
      syncNetworkForm(state, meta, '');
      markReady();
    };

    function render() {
      var driverId = state.driver;
      if (!driverId && state.q && meta) {
        driverId = resolveHeatmapDriver(state, meta);
      }
      if (driverId && meta && meta.driver_lookup && !meta.driver_lookup[driverId]) {
        driverId = '';
      }

      if (!driverId || !rows) {
        applyNetworkDriverBounds('', state.driver !== driverId);
        window.F1Network.init(emptyNetworkData());
        syncNetworkForm(state, meta, '');
        markReady();
        return;
      }

      var bounds = applyNetworkDriverBounds(driverId, false);
      var minYear = bounds ? bounds.min : (meta && meta.min_year ? Number(meta.min_year) : 1950);
      var maxYear = bounds ? bounds.max : (meta && meta.max_year ? Number(meta.max_year) : minYear);
      state.year_from = clamp(state.year_from, minYear, maxYear);
      state.year_to = clamp(state.year_to, minYear, maxYear);
      if (state.year_from > state.year_to) { state.year_from = state.year_to; }

      if (!base) {
        base = buildNetworkBase(rows, meta);
      }
      var rangeKey = String(state.year_from) + '|' + String(state.year_to);
      if (!coDrivers || coDriversKey !== rangeKey) {
        coDrivers = buildNetworkCoDrivers(rows, state.year_from, state.year_to);
        coDriversKey = rangeKey;
      }
      var data = buildNetworkData(base, driverId, meta, coDrivers);
      if (!data.driver) {
        window.F1Network.init(emptyNetworkData());
        syncNetworkForm(state, meta, '');
        markReady();
        return;
      }

      window.F1Network.setData(data);
      syncNetworkForm(state, meta, driverId);
      markReady();
    }

    function go(next) {
      var nextDriver = next.driver || '';
      var minYear = meta && meta.min_year ? Number(meta.min_year) : 1950;
      var maxYear = meta && meta.max_year ? Number(meta.max_year) : minYear;
      if (nextDriver !== (state.driver || '')) {
        applyNetworkDriverBounds(nextDriver, true);
        next = networkFromForm(form);
        nextDriver = next.driver || '';
      } else {
        var bounds = applyNetworkDriverBounds(nextDriver, false);
        if (bounds) { minYear = bounds.min; maxYear = bounds.max; }
      }
      var activeBounds = applyNetworkDriverBounds(nextDriver, false);
      if (activeBounds) { minYear = activeBounds.min; maxYear = activeBounds.max; }
      var yearFrom = next.year_from === '' || next.year_from === undefined ? minYear : Number(next.year_from);
      var yearTo = next.year_to === '' || next.year_to === undefined ? maxYear : Number(next.year_to);
      if (!isFinite(yearFrom)) { yearFrom = minYear; }
      if (!isFinite(yearTo)) { yearTo = maxYear; }
      yearFrom = clamp(yearFrom, minYear, maxYear);
      yearTo = clamp(yearTo, minYear, maxYear);
      if (yearFrom > yearTo) {
        var swap = yearFrom;
        yearFrom = yearTo;
        yearTo = swap;
      }
      state = {
        driver: nextDriver,
        q: next.q || '',
        year_from: yearFrom,
        year_to: yearTo
      };
      render();
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      go(networkFromForm(form));
    });

    var hidden = byId('network-driver');
    if (hidden) {
      hidden.addEventListener('change', function () {
        go(networkFromForm(form));
      });
    }

    Promise.all([loadJSON('meta.json'), loadJSON('results.json')])
      .then(function (values) {
        meta = values[0];
        rows = values[1];
        state = readNetworkState(meta);
        render();
      })
      .catch(showError);
  }

  /* -------------------------------------------------------------- bootstrap */
  function buildDriverResultSummary(rows, meta, driverId) {
    if (!driverId) { return null; }
    var byYear = Object.create(null);
    rows.forEach(function (row) {
      if (row.driver_id !== driverId) { return; }
      var year = parseInt(row.year, 10);
      if (!isFinite(year)) { return; }
      if (!byYear[year]) { byYear[year] = Object.create(null); }
      var round = parseInt(row.round, 10);
      var previous = byYear[year][round];
      var pos = row.position === null || row.position === undefined || row.position === '' ? null : parseInt(row.position, 10);
      if (previous === undefined || (pos !== null && (previous.position === null || pos < previous.position))) {
        byYear[year][round] = {
          round: round,
          name: row.race_name || ('Round ' + round),
          position: pos,
          points: Number(row.points) || 0,
          status: row.status || ''
        };
      }
    });
    var years = Object.keys(byYear).map(function (y) { return parseInt(y, 10); }).sort(function (a, b) { return a - b; });
    if (!years.length) { return null; }
    return {
      driver: driverId,
      name: (meta && meta.driver_lookup && meta.driver_lookup[driverId]) || driverId,
      mode: 'driver',
      seasons: years.map(function (year) {
        var rounds = Object.keys(byYear[year]).map(function (r) { return parseInt(r, 10); }).sort(function (a, b) { return a - b; });
        return {
          year: year,
          races: rounds.map(function (round) { return byYear[year][round]; })
        };
      })
    };
  }

  function buildTeamResultSummary(rows, meta, teamId) {
    if (!teamId) { return null; }
    var byYear = Object.create(null);
    rows.forEach(function (row) {
      if (row.team_id !== teamId) { return; }
      var year = parseInt(row.year, 10);
      var round = parseInt(row.round, 10);
      if (!isFinite(year) || !isFinite(round)) { return; }
      if (!byYear[year]) { byYear[year] = Object.create(null); }
      if (!byYear[year][round]) {
        byYear[year][round] = {
          round: round,
          name: row.race_name || ('Round ' + round),
          entries: []
        };
      }
      var pos = row.position === null || row.position === undefined || row.position === '' ? null : parseInt(row.position, 10);
      byYear[year][round].entries.push({
        position: pos,
        points: Number(row.points) || 0,
        status: row.status || '',
        driver_name: row.driver_name || ''
      });
    });
    var years = Object.keys(byYear).map(function (y) { return parseInt(y, 10); }).sort(function (a, b) { return a - b; });
    if (!years.length) { return null; }
    function entrySortKey(e) {
      return e.position === null ? [1, 0] : [0, e.position];
    }
    return {
      team: teamId,
      name: (meta && meta.team_lookup && meta.team_lookup[teamId]) || teamId,
      mode: 'team',
      seasons: years.map(function (year) {
        var rounds = Object.keys(byYear[year]).map(function (r) { return parseInt(r, 10); }).sort(function (a, b) { return a - b; });
        return {
          year: year,
          races: rounds.map(function (round) {
            var race = byYear[year][round];
            var entries = race.entries.slice().sort(function (a, b) {
              var ka = entrySortKey(a);
              var kb = entrySortKey(b);
              if (ka[0] !== kb[0]) { return ka[0] - kb[0]; }
              return ka[1] - kb[1];
            });
            var best = entries.length ? entries[0] : null;
            // "Worse" result = the team's second car/result (second-best), not the
            // absolute worst among many entries (e.g. 1950s privateer Ferraris).
            var worst = entries.length > 1 ? entries[1] : (entries.length ? entries[0] : null);
            return { round: race.round, name: race.name, best: best, worst: worst };
          })
        };
      })
    };
  }

  function initDriverResults() {
    var form = byId('driver-results-form');
    var target = byId('driver-results-chart');
    if (!form || !target || !window.F1DriverResults) { return; }

    var meta = null;
    var rows = null;
    var state = (function () {
      var params = new URLSearchParams(window.location.search);
      var typeEl = form.querySelector('[name="type"]');
      var driverHidden = form.querySelector('input[name="driver"]');
      var driverQuery = form.querySelector('input[name="q"]');
      var teamHidden = form.querySelector('input[name="team"]');
      var teamQuery = form.querySelector('input[name="team_q"]');
      var type = paramString(params, 'type') || (typeEl ? String(typeEl.value || 'driver') : 'driver');
      if (type !== 'team' && type !== 'driver') { type = 'driver'; }
      return {
        type: type,
        driver: paramString(params, 'driver') || (driverHidden ? String(driverHidden.value || '').trim() : ''),
        q: paramString(params, 'q') || (driverQuery ? String(driverQuery.value || '').trim() : ''),
        team: paramString(params, 'team') || (teamHidden ? String(teamHidden.value || '').trim() : ''),
        team_q: paramString(params, 'team_q') || (teamQuery ? String(teamQuery.value || '').trim() : '')
      };
    })();

    function applyTypeUI() {
      var typeEl = form.querySelector('[name="type"]');
      var type = (typeEl ? String(typeEl.value || 'driver') : state.type) || 'driver';
      var driverField = byId('driver-results-driver-field');
      var teamField = byId('driver-results-team-field');
      if (driverField) { driverField.style.display = type === 'team' ? 'none' : ''; }
      if (teamField) { teamField.style.display = type === 'team' ? '' : 'none'; }
    }

    function sync(activeId, activeName) {
      var typeEl = form.querySelector('[name="type"]');
      if (typeEl) { typeEl.value = state.type; }
      var driverHidden = form.querySelector('input[name="driver"]');
      var driverQuery = form.querySelector('input[name="q"]');
      var teamHidden = form.querySelector('input[name="team"]');
      var teamQuery = form.querySelector('input[name="team_q"]');
      if (state.type === 'team') {
        if (driverHidden) { driverHidden.value = ''; }
        if (driverQuery) { driverQuery.value = ''; }
        if (teamHidden) { teamHidden.value = state.team || ''; }
        if (teamQuery && state.team && meta && meta.team_lookup) {
          teamQuery.value = meta.team_lookup[state.team] || state.team;
        }
      } else {
        if (teamHidden) { teamHidden.value = ''; }
        if (teamQuery) { teamQuery.value = ''; }
        if (driverHidden) { driverHidden.value = state.driver || ''; }
        if (driverQuery && state.driver && meta && meta.driver_lookup) {
          driverQuery.value = meta.driver_lookup[state.driver] || state.driver;
        }
      }
      applyTypeUI();
      var hint = byId('driver-results-hint');
      if (hint) {
        if (activeId && activeName) {
          hint.innerHTML = '<p class="hint">Showing race results for <strong>' + esc(activeName) + '</strong>.</p>';
        } else {
          hint.innerHTML = '';
        }
      }
      var sub = byId('driver-results-sub');
      if (sub) {
        sub.textContent = activeId ? '' : 'Select a driver or team above to build the chart.';
      }
      var count = byId('driver-results-count');
      if (count) {
        var n = (activeId && currentSummary && currentSummary.seasons) ? currentSummary.seasons.length : 0;
        count.textContent = n + ' season' + (n === 1 ? '' : 's');
      }
    }

    var currentSummary = null;

    function resolveDriver() {
      var driverId = state.driver;
      if (!driverId && state.q && meta) {
        var needle = norm(state.q);
        var match = (meta.driver_index || []).find(function (item) {
          return norm(item.name) === needle || norm(item.key) === needle;
        });
        if (match) { driverId = match.key; }
      }
      if (driverId && meta && meta.driver_lookup && !meta.driver_lookup[driverId]) {
        driverId = '';
      }
      return driverId;
    }

    function resolveTeam() {
      var teamId = state.team;
      if (!teamId && state.team_q && meta) {
        var needle = norm(state.team_q);
        var match = (meta.team_index || []).find(function (item) {
          return norm(item.name) === needle || norm(item.key) === needle;
        });
        if (match) { teamId = match.key; }
      }
      if (teamId && meta && meta.team_lookup && !meta.team_lookup[teamId]) {
        teamId = '';
      }
      return teamId;
    }

    function render() {
      var activeId = '';
      var activeName = '';
      if (state.type === 'team') {
        var teamId = resolveTeam();
        state.team = teamId;
        state.driver = '';
        currentSummary = (teamId && rows) ? buildTeamResultSummary(rows, meta, teamId) : null;
        activeId = teamId;
        activeName = currentSummary ? currentSummary.name : ((meta && meta.team_lookup && meta.team_lookup[teamId]) || teamId || '');
      } else {
        var driverId = resolveDriver();
        state.driver = driverId;
        state.team = '';
        currentSummary = (driverId && rows) ? buildDriverResultSummary(rows, meta, driverId) : null;
        activeId = driverId;
        activeName = currentSummary ? currentSummary.name : ((meta && meta.driver_lookup && meta.driver_lookup[driverId]) || driverId || '');
      }
      window.F1DriverResults.render(target, currentSummary);
      sync(activeId, activeName);
      markReady();
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var typeEl = form.querySelector('[name="type"]');
      var driverHidden = form.querySelector('input[name="driver"]');
      var driverQuery = form.querySelector('input[name="q"]');
      var teamHidden = form.querySelector('input[name="team"]');
      var teamQuery = form.querySelector('input[name="team_q"]');
      var nextType = typeEl ? String(typeEl.value || 'driver') : 'driver';
      if (nextType !== 'team') { nextType = 'driver'; }
      state = {
        type: nextType,
        driver: nextType === 'driver' && driverHidden ? String(driverHidden.value || '').trim() : '',
        q: nextType === 'driver' && driverQuery ? String(driverQuery.value || '').trim() : '',
        team: nextType === 'team' && teamHidden ? String(teamHidden.value || '').trim() : '',
        team_q: nextType === 'team' && teamQuery ? String(teamQuery.value || '').trim() : ''
      };
      render();
    });

    var typeSelect = form.querySelector('[name="type"]');
    if (typeSelect) {
      typeSelect.addEventListener('change', function () {
        state.type = String(typeSelect.value || 'driver') === 'team' ? 'team' : 'driver';
        // only one filter active
        if (state.type === 'team') { state.driver = ''; state.q = ''; }
        else { state.team = ''; state.team_q = ''; }
        applyTypeUI();
        render();
      });
    }

    var hiddenInput = form.querySelector('input[name="driver"]');
    if (hiddenInput) {
      hiddenInput.addEventListener('change', function () {
        if (state.type !== 'driver') { return; }
        state.driver = String(hiddenInput.value || '').trim();
        render();
      });
    }
    var teamHiddenInput = form.querySelector('input[name="team"]');
    if (teamHiddenInput) {
      teamHiddenInput.addEventListener('change', function () {
        if (state.type !== 'team') { return; }
        state.team = String(teamHiddenInput.value || '').trim();
        render();
      });
    }

    Promise.all([loadJSON('meta.json'), loadJSON('results.json')])
      .then(function (values) {
        meta = values[0];
        rows = values[1];
        applyTypeUI();
        render();
      })
      .catch(showError);
  }

  function init() {
    if (pageName === 'results') {
      initResults();
    } else if (pageName === 'drivers') {
      initDrivers();
    } else if (pageName === 'dashboard') {
      initDashboard();
    } else if (pageName === 'charts') {
      initCharts();
    } else if (pageName === 'charts-heatmap') {
      initHeatmap();
    } else if (pageName === 'charts-network') {
      initNetwork();
    } else if (pageName === 'charts-results-by-season' || pageName === 'charts-driver-results') {
      initDriverResults();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

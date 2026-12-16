/* Shared Chart.js helpers for all pages. */

/* Picker/combobox: typeable input with a custom styled dropdown (no native datalist). */
(function () {
  function normalize(value) {
    return (value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u00F8\u00D8]/g, 'o')
      .replace(/[\u00E6\u00C6]/g, 'ae')
      .replace(/\u00DF/g, 'ss')
      .replace(/[\u0142\u0141]/g, 'l')
      .toLowerCase()
      .trim();
  }

  function parseItems(dataElement) {
    var items;
    try {
      items = JSON.parse(dataElement.textContent);
    } catch (error) {
      return [];
    }
    return items.map(function (item) {
      if (typeof item === 'string') {
        return { label: item, value: item };
      }
      return {
        label: item.label || item.name || item.value || '',
        value: item.value == null ? (item.id || item.label || item.name || '') : String(item.value)
      };
    }).filter(function (item) {
      return item.label !== '' || item.value !== '';
    });
  }

  function closeAll(except) {
    document.querySelectorAll('.combo-menu').forEach(function (menu) {
      if (menu !== except) { menu.hidden = true; menu.parentNode && menu.parentNode.classList.remove('open'); }
    });
  }

  function attach(input) {
    if (input.dataset.comboBound === '1') return;
    var dataId = input.getAttribute('data-driver-picker') || input.getAttribute('data-filter-picker') || input.getAttribute('data-combobox');
    var dataElement = dataId ? document.getElementById(dataId) : null;
    if (!dataElement) { return; }
    input.dataset.comboBound = '1';

    // Disable native datalist popup.
    var listId = input.getAttribute('list');
    if (listId) {
      input.removeAttribute('list');
      input.setAttribute('data-list-id', listId);
      input.setAttribute('autocomplete', 'off');
    }

    var indexed = parseItems(dataElement).map(function (item) {
      return { label: item.label, value: item.value, key: normalize(item.label), valueKey: normalize(item.value) };
    });
    var hiddenId = input.getAttribute('data-value-for');
    var hidden = hiddenId ? document.getElementById(hiddenId) : null;

    // Wrap input for positioning.
    var wrap = document.createElement('div');
    wrap.className = 'combo-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    var menu = document.createElement('div');
    menu.className = 'combo-menu';
    menu.hidden = true;
    wrap.appendChild(menu);

    var activeIndex = -1;

    function syncHidden() {
      if (!hidden) return;
      var query = normalize(input.value);
      if (!query) { hidden.value = ''; return; }
      var match = null;
      for (var i = 0; i < indexed.length; i += 1) {
        if (indexed[i].key === query || indexed[i].valueKey === query) { match = indexed[i]; break; }
      }
      // Only accept an exact option; free text alone should not become a
      // filter value (team ids are slugs, so partial text would match nothing).
      hidden.value = match ? match.value : '';
    }

    function filtered() {
      var query = normalize(input.value);
      var out = [];
      for (var i = 0; i < indexed.length; i += 1) {
        var it = indexed[i];
        if (!query || it.key.indexOf(query) !== -1 || it.valueKey.indexOf(query) !== -1) {
          out.push(it);
        }
      }
      return out.slice(0, 120);
    }

    function render() {
      var items = filtered();
      menu.innerHTML = '';
      activeIndex = -1;
      if (!items.length) {
        var empty = document.createElement('div');
        empty.className = 'combo-empty';
        empty.textContent = 'No matches';
        menu.appendChild(empty);
        return;
      }
      items.forEach(function (item, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'combo-option';
        btn.textContent = item.label;
        btn.dataset.value = item.value;
        btn.dataset.label = item.label;
        btn.addEventListener('mousedown', function (e) {
          e.preventDefault(); // keep focus off blur-close race
          choose(item);
        });
        menu.appendChild(btn);
      });
    }

    function open() {
      closeAll(menu);
      render();
      menu.hidden = false;
      wrap.classList.add('open');
    }

    function close() {
      menu.hidden = true;
      wrap.classList.remove('open');
      activeIndex = -1;
    }

    function choose(item) {
      input.value = item.label;
      if (hidden) { hidden.value = item.value; }
      close();
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function move(delta) {
      var options = menu.querySelectorAll('.combo-option');
      if (!options.length) return;
      activeIndex = Math.max(0, Math.min(options.length - 1, activeIndex + delta));
      options.forEach(function (opt, i) { opt.classList.toggle('active', i === activeIndex); });
      options[activeIndex].scrollIntoView({ block: 'nearest' });
    }

    input.addEventListener('focus', function () { open(); });
    input.addEventListener('click', function () { if (menu.hidden) open(); });
    input.addEventListener('input', function () {
      if (hidden) { syncHidden(); }
      open();
    });
    input.addEventListener('change', function () { syncHidden(); });
    input.addEventListener('blur', function () { setTimeout(close, 120); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (menu.hidden) open(); else move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (!menu.hidden) move(-1); }
      else if (e.key === 'Enter') {
        var opt = menu.querySelectorAll('.combo-option')[activeIndex];
        if (!menu.hidden && opt) { e.preventDefault(); choose({ label: opt.dataset.label, value: opt.dataset.value }); }
      } else if (e.key === 'Escape') { close(); }
    });
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest('.combo-wrap')) { closeAll(null); }
  });

  function init() {
    var inputs = document.querySelectorAll('[data-driver-picker], [data-filter-picker], [data-combobox]');
    for (var index = 0; index < inputs.length; index += 1) {
      attach(inputs[index]);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  window.F1InitPickers = init;
})();

(function () {
  if (typeof Chart === 'undefined') {
    return;
  }

  Chart.defaults.color = '#8d96ab';
  Chart.defaults.font.family = '"Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.06)';
  Chart.defaults.animation.duration = 450;

  var numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

  function withAlpha(hex, alpha) {
    if (!hex || hex.charAt(0) !== '#' || hex.length < 7) {
      return 'rgba(225, 6, 0, ' + alpha + ')';
    }
    var r = parseInt(hex.slice(1, 3), 16);
    var g = parseInt(hex.slice(3, 5), 16);
    var b = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
  }

  // HTML tooltip for the rolling-average chart so each row can style the
  // driver name in its line colour and show whether the line is solid/dotted.
  var trendTooltipEl = null;

  function trendTooltipElement() {
    if (!trendTooltipEl) {
      trendTooltipEl = document.createElement('div');
      trendTooltipEl.className = 'chart-tooltip';
      trendTooltipEl.setAttribute('role', 'tooltip');
      document.body.appendChild(trendTooltipEl);
    }
    return trendTooltipEl;
  }

  function hideTrendTooltip() {
    if (trendTooltipEl) { trendTooltipEl.classList.remove('visible'); }
  }

  function positionTrendTooltip(el, chart, tooltip) {
    var rect = chart.canvas.getBoundingClientRect();
    var left = rect.left + tooltip.caretX + 14;
    var top = rect.top + tooltip.caretY + 14;
    el.classList.add('visible');
    var box = el.getBoundingClientRect();
    var pad = 10;
    if (left + box.width > window.innerWidth - pad) {
      left = rect.left + tooltip.caretX - box.width - 14;
    }
    if (top + box.height > window.innerHeight - pad) {
      top = rect.top + tooltip.caretY - box.height - 14;
    }
    el.style.left = Math.max(pad, Math.round(left)) + 'px';
    el.style.top = Math.max(pad, Math.round(top)) + 'px';
  }

  function renderTrendTooltip(context, averageText) {
    var tooltip = context.tooltip;
    var el = trendTooltipElement();
    if (!tooltip || tooltip.opacity === 0 || !tooltip.dataPoints || !tooltip.dataPoints.length) {
      el.classList.remove('visible');
      return;
    }

    el.innerHTML = '';
    var titleText = (tooltip.title || []).join(' ');
    if (titleText) {
      var heading = document.createElement('div');
      heading.className = 'chart-tooltip-title';
      heading.textContent = titleText;
      el.appendChild(heading);
    }

    // Highest value first so the strongest driver at the hovered season is
    // always at the top of the tooltip.
    tooltip.dataPoints.slice().sort(function (first, second) {
      var a = Number(first.parsed && first.parsed.y);
      var b = Number(second.parsed && second.parsed.y);
      var aValid = isFinite(a);
      var bValid = isFinite(b);
      if (!aValid && !bValid) { return 0; }
      if (!aValid) { return 1; }
      if (!bValid) { return -1; }
      return b - a;
    }).forEach(function (point) {
      var dataset = point.dataset ||
        (context.chart.data.datasets || [])[point.datasetIndex] || {};
      var dotted = Boolean(dataset.borderDash && dataset.borderDash.length);
      var row = document.createElement('div');
      row.className = 'chart-tooltip-row';

      var name = document.createElement('span');
      name.className = 'chart-tooltip-name' + (dotted ? ' dotted' : '');
      name.style.color = dataset.borderColor || '#c9d1e0';
      name.textContent = dataset.label || point.label || '';
      row.appendChild(name);

      var value = document.createElement('span');
      value.className = 'chart-tooltip-value';
      value.textContent = ': ' + averageText(point.parsed.y);
      row.appendChild(value);

      el.appendChild(row);
    });

    positionTrendTooltip(el, context.chart, tooltip);
  }

  function baseOptions() {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(13, 16, 23, 0.96)',
          borderColor: 'rgba(255, 255, 255, 0.12)',
          borderWidth: 1,
          titleColor: '#eef1f8',
          bodyColor: '#c9d1e0',
          padding: 12,
          cornerRadius: 10,
          displayColors: false,
        },
      },
    };
  }

  function renderStatBar(canvasId, data) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) { return; }

    var existing = Chart.getChart(canvas);
    if (existing) { existing.destroy(); }

    var options = baseOptions();
    options.indexAxis = 'y';
    // 'index' mode defaults to the x axis. On a horizontal bar chart that picks
    // the row whose bar centre is nearest horizontally, so hovering one driver
    // can report a different one. Match on the y axis to follow the hovered row.
    options.interaction = { mode: 'index', axis: 'y', intersect: false };
    options.plugins.tooltip.callbacks = {
      label: function (context) {
        return ' ' + numberFormat.format(context.parsed.x) + (data.suffix || ' ' + (data.label || ''));
      },
    };
    options.scales = {
      x: {
        beginAtZero: true,
        grid: { color: 'rgba(255, 255, 255, 0.05)' },
        ticks: { color: '#646d82' },
        border: { display: false },
      },
      y: {
        grid: { display: false },
        ticks: {
          color: '#dfe4ef',
          autoSkip: false,
          font: { size: 12, weight: '600' },
        },
        border: { display: false },
      },
    };

    new Chart(canvas, {
      type: 'bar',
      data: {
        labels: data.labels,
        datasets: [{
          label: data.label,
          data: data.values,
          backgroundColor: data.colors,
          hoverBackgroundColor: data.colors,
          borderRadius: 5,
          borderSkipped: false,
          barPercentage: 0.72,
          categoryPercentage: 0.9,
        }],
      },
      options: options,
    });
  }

  function renderCumulativeLine(canvasId, data) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) { return; }

    var existing = Chart.getChart(canvas);
    if (existing) { existing.destroy(); }
    hideTrendTooltip();

    var options = baseOptions();
    options.plugins.legend = {
      display: true,
      position: 'bottom',
      labels: {
        color: '#c9d1e0',
        usePointStyle: true,
        pointStyle: 'circle',
        boxWidth: 8,
        boxHeight: 8,
        padding: 14,
        font: { size: 11 },
      },
    };
    options.interaction = { mode: 'index', axis: 'x', intersect: false };
    function valueText(rawValue) {
      return numberFormat.format(rawValue) + ' pts';
    }
    options.plugins.tooltip.enabled = false;
    options.plugins.tooltip.callbacks = {
      title: function (items) {
        if (!items.length) { return ''; }
        return (items[0].label || '');
      },
      label: function (context) {
        return ' ' + valueText(context.parsed.y);
      },
    };
    options.plugins.tooltip.external = function (context) {
      renderTrendTooltip(context, valueText);
    };
    options.scales = {
      x: {
        grid: { color: 'rgba(255, 255, 255, 0.04)' },
        ticks: { color: '#646d82' },
        border: { display: false },
      },
      y: {
        beginAtZero: true,
        grid: { color: 'rgba(255, 255, 255, 0.055)' },
        ticks: { color: '#646d82' },
        border: { display: false },
        title: { display: true, text: 'Points', color: '#646d82', font: { size: 10 } },
      },
    };

    new Chart(canvas, {
      type: 'line',
      data: {
        labels: data.labels,
        datasets: data.datasets.map(function (dataset) {
          return {
            label: dataset.label,
            data: dataset.data,
            borderColor: dataset.color,
            borderDash: dataset.dash || [],
            backgroundColor: withAlpha(dataset.color, 0.12),
            pointBackgroundColor: dataset.color,
            pointBorderColor: '#0a0c11',
            pointBorderWidth: 1,
            pointRadius: 2.5,
            pointHoverRadius: 5,
            borderWidth: 2,
            tension: 0.28,
            fill: false,
          };
        }),
      },
      options: options,
    });
  }

  // Aim for roughly this many points on the rolling chart. With a wide range
  // that means ~2 samples per season (mid-season values); with a narrow
  // Aggregate-time zoom it approaches one sample per round.
  var TREND_TARGET_POINTS = 150;

  function trendRaceKey(year, round) {
    return parseInt(year, 10) * 1000 + (parseInt(round, 10) || 0);
  }

  function trendPointKey(point) {
    return trendRaceKey(point.year, point.round == null ? 999 : point.round);
  }

  // Build the x-axis samples for the visible season range. Each sample is a
  // real race (year + round) for the calendar, so tooltips can identify e.g.
  // "2025 R8" while the axis itself stays scaled by season.
  function buildTrendTimeline(data, fromYear, toYear) {
    var calendar = Object.create(null);
    (data.calendar || []).forEach(function (race) {
      var year = parseInt(race.year, 10);
      var round = parseInt(race.round, 10);
      if (!year || !round || year < fromYear || year > toYear) { return; }
      var entry = calendar[year] || (calendar[year] = Object.create(null));
      if (!(round in entry)) { entry[round] = parseInt(race.month, 10) || 12; }
    });

    // Fallback when the payload has no separate calendar: reconstruct each
    // driver's rounds, falling back to its race order within a season.
    (data.drivers || []).forEach(function (driver) {
      var years = driver.years || [];
      var rounds = driver.rounds || [];
      var months = driver.months || [];
      var order = Object.create(null);
      years.forEach(function (rawYear, index) {
        var year = parseInt(rawYear, 10);
        if (!year || year < fromYear || year > toYear) { return; }
        var round = parseInt(rounds[index], 10);
        if (!round) {
          order[year] = (order[year] || 0) + 1;
          round = order[year];
        }
        var entry = calendar[year] || (calendar[year] = Object.create(null));
        if (!(round in entry)) {
          entry[round] = parseInt(months[index], 10) || 12;
        }
      });
    });

    var seasons = [];
    var seen = Object.create(null);
    (data.labels || []).forEach(function (rawYear) {
      var year = parseInt(rawYear, 10);
      if (!year || year < fromYear || year > toYear || seen[year]) { return; }
      seen[year] = true;
      seasons.push(year);
    });
    Object.keys(calendar).forEach(function (rawYear) {
      var year = parseInt(rawYear, 10);
      if (!year || year < fromYear || year > toYear || seen[year]) { return; }
      seen[year] = true;
      seasons.push(year);
    });
    seasons.sort(function (first, second) { return first - second; });

    var perSeason = Math.max(1, Math.round(TREND_TARGET_POINTS / Math.max(1, seasons.length)));
    var points = [];
    seasons.forEach(function (year) {
      var info = calendar[year];
      var rounds = info ? Object.keys(info).map(function (round) {
        return parseInt(round, 10);
      }).sort(function (first, second) { return first - second; }) : [];

      if (!rounds.length) {
        points.push({
          year: year,
          round: null,
          month: 12,
          x: year + 0.5,
          label: String(year),
        });
        return;
      }

      var picks;
      if (rounds.length <= perSeason) {
        picks = rounds.slice();
      } else {
        picks = [];
        for (var index = 1; index <= perSeason; index += 1) {
          var position = Math.round(rounds.length * index / (perSeason + 1)) - 1;
          if (position < 0) { position = 0; }
          if (position >= rounds.length) { position = rounds.length - 1; }
          var round = rounds[position];
          if (picks.indexOf(round) === -1) { picks.push(round); }
        }
      }

      picks.forEach(function (round) {
        var rank = rounds.indexOf(round);
        var fraction = rounds.length <= 1 ? 0.5 : rank / rounds.length;
        points.push({
          year: year,
          round: round,
          month: info[round] || 12,
          x: year + fraction,
          label: year + ' R' + round,
        });
      });
    });
    return points;
  }

  // Average of the driver's previous ``size`` races as of each sampled point.
  // The pointer holds the last average between races so lines stay continuous
  // across rounds the driver did not enter.
  function trendRaceValues(driver, mode, size, timeline) {
    var values = driver[mode] || [];
    var years = driver.years || [];
    var rounds = driver.rounds || [];
    var total = years.length;
    if (!total) {
      return timeline.map(function () { return null; });
    }

    var windowSize = Math.max(1, parseInt(size, 10) || 1);
    var rolling = new Array(total);
    var queue = [];
    var sum = 0;
    for (var index = 0; index < total; index += 1) {
      var value = Number(values[index]) || 0;
      queue.push(value);
      sum += value;
      if (queue.length > windowSize) { sum -= queue.shift(); }
      // Fixed denominator: a driver with only a few starts must not read as
      // 100% after one win. The numerator still only contains the driver's own
      // starts, but early values are discounted by the full window size.
      rolling[index] = Math.round((sum / windowSize) * 1000) / 1000;
    }

    var racedYears = Object.create(null);
    years.forEach(function (year) { racedYears[year] = true; });
    var firstYear = parseInt(years[0], 10);
    var lastYear = parseInt(years[total - 1], 10);
    var firstKey = trendRaceKey(years[0], rounds.length ? rounds[0] : 0);
    var lastKey = trendRaceKey(years[total - 1],
      rounds.length ? rounds[total - 1] : 999);
    var result = [];
    var cursor = -1;

    timeline.forEach(function (point) {
      var pointKey = trendPointKey(point);
      while (cursor + 1 < total) {
        var nextRound = rounds.length ? rounds[cursor + 1] : 0;
        if (trendRaceKey(years[cursor + 1], nextRound) > pointKey) { break; }
        cursor += 1;
      }
      if (pointKey < firstKey || pointKey > lastKey) {
        result.push(null);
      } else if (!racedYears[point.year]) {
        // A sit-out season between two active seasons counts as zero so a
        // returning driver (e.g. Schumacher 2007-2009) keeps a continuous line.
        result.push(point.year >= firstYear && point.year <= lastYear ? 0 : null);
      } else {
        result.push(cursor >= 0 ? rolling[cursor] : null);
      }
    });
    return result;
  }

  // Month-based window: the window covers the previous ``size`` calendar
  // months, but the average is divided by every championship race held in that
  // period. A driver's own results are the numerator, so races before their
  // debut (and races they sat out) count as zero instead of shrinking the
  // denominator. This mirrors race mode, where the divisor is the full window.
  function trendMonthValues(driver, mode, size, timeline, calendar) {
    var values = driver[mode] || [];
    var years = driver.years || [];
    var months = driver.months || [];
    var total = years.length;

    var windowSize = Math.max(1, parseInt(size, 10) || 1);
    var races = [];
    for (var index = 0; index < total; index += 1) {
      var month = parseInt(months[index], 10);
      if (!month || month < 1 || month > 12) { month = 12; }
      var year = parseInt(years[index], 10);
      races.push({
        monthIndex: year * 12 + (month - 1),
        value: Number(values[index]) || 0,
      });
    }

    // All championship races (not just this driver's starts) ordered by the
    // same month scale, so the divisor can include races before a debut.
    var calendarRaces = [];
    (calendar || []).forEach(function (race) {
      var year = parseInt(race.year, 10);
      if (!isFinite(year)) { return; }
      var month = parseInt(race.month, 10);
      if (!month || month < 1 || month > 12) { month = 12; }
      calendarRaces.push({
        monthIndex: year * 12 + (month - 1),
        round: parseInt(race.round, 10) || 0,
      });
    });
    calendarRaces.sort(function (first, second) {
      return first.monthIndex - second.monthIndex || first.round - second.round;
    });

    if (!total) {
      return timeline.map(function () { return null; });
    }

    var lastMonth = races[total - 1].monthIndex;
    var result = [];
    var cursor = 0;
    var queue = [];
    var sum = 0;
    var calendarCursor = 0;
    var calendarQueue = [];

    timeline.forEach(function (point) {
      var endMonth = point.round == null
        ? point.year * 12 + 11
        : point.year * 12 + ((point.month || 12) - 1);
      var fromMonth = endMonth - windowSize + 1;

      // Keep a second queue of all races in the same month window. Its length
      // is the denominator, so a first-race win is divided by every race held
      // since the start of the window rather than by one start.
      while (calendarCursor < calendarRaces.length &&
          calendarRaces[calendarCursor].monthIndex <= endMonth) {
        calendarQueue.push(calendarRaces[calendarCursor]);
        calendarCursor += 1;
      }
      while (calendarQueue.length && calendarQueue[0].monthIndex < fromMonth) {
        calendarQueue.shift();
      }

      while (cursor < total && races[cursor].monthIndex <= endMonth) {
        queue.push(races[cursor]);
        sum += races[cursor].value;
        cursor += 1;
      }
      while (queue.length && queue[0].monthIndex < fromMonth) {
        sum -= queue.shift().value;
      }

      if (endMonth > lastMonth) {
        // The driver has retired; stop the line rather than extending a flat
        // zero through the remaining seasons.
        result.push(null);
        return;
      }
      var raceCount = calendarQueue.length;
      result.push(raceCount
        ? Math.round((sum / raceCount) * 1000) / 1000
        : 0);
    });
    return result;
  }

  function trendAxisStep(fromYear, toYear) {
    var span = Math.max(1, toYear - fromYear);
    var steps = [1, 2, 5, 10, 20, 25, 50, 100];
    for (var index = 0; index < steps.length; index += 1) {
      if (span / steps[index] <= 12) { return steps[index]; }
    }
    return Math.ceil(span / 12);
  }

  function trendState() {
    if (!window.F1TrendState) {
      window.F1TrendState = { hideAll: false, hidden: Object.create(null), shown: Object.create(null) };
    }
    return window.F1TrendState;
  }

  function trendIsHidden(key) {
    var state = trendState();
    if (state.hideAll) {
      return !state.shown[key];
    }
    return Boolean(state.hidden[key]);
  }

  function trendSetHidden(key, hidden) {
    var state = trendState();
    if (state.hideAll) {
      if (hidden) { delete state.shown[key]; }
      else { state.shown[key] = true; }
      return;
    }
    if (hidden) { state.hidden[key] = true; }
    else { delete state.hidden[key]; }
  }

  function trendShowKey(key) {
    trendSetHidden(key, false);
  }

  function trendClearKey(key) {
    var state = trendState();
    delete state.hidden[key];
    delete state.shown[key];
  }

  function trendSetHideAllDefault(hideAll) {
    var state = trendState();
    state.hideAll = !!hideAll;
    state.hidden = Object.create(null);
    state.shown = Object.create(null);
  }

  // First and last season in which any currently selected (not hidden) driver
  // was active. Used by the "Aggregate time" button so the zoom starts at a
  // career debut and ends at a final season, not at the first non-zero average
  // (which would cut off the early races that feed the rolling window). Driver
  // histories include races before the selected range, so clamp the span back
  // to the visible range.
  function trendActiveSpan(drivers, mode, size, labels, windowMode) {
    var first = null;
    var last = null;
    (drivers || []).forEach(function (driver) {
      if (trendIsHidden(driver.key)) { return; }
      var years = driver.years || [];
      if (!years.length) { return; }
      var start = years[0];
      var end = years[years.length - 1];
      if (first === null || start < first) { first = start; }
      if (last === null || end > last) { last = end; }
    });
    if (first === null) { return null; }

    var minYear = null;
    var maxYear = null;
    (labels || []).forEach(function (rawYear) {
      var year = parseInt(rawYear, 10);
      if (!isFinite(year)) { return; }
      if (minYear === null || year < minYear) { minYear = year; }
      if (maxYear === null || year > maxYear) { maxYear = year; }
    });
    if (minYear !== null) {
      if (last < minYear || first > maxYear) { return null; }
      if (first < minYear) { first = minYear; }
      if (last > maxYear) { last = maxYear; }
    }
    return [first, last];
  }

  var trendDriverList = [];
  var trendRedraw = null;

  function allTrendHidden(drivers) {
    return drivers.length > 0 && drivers.every(function (driver) {
      return trendIsHidden(driver.key);
    });
  }

  function syncTrendToggleAll() {
    var button = document.getElementById('trend-toggle-all');
    if (!button) { return; }
    var allHidden = allTrendHidden(trendDriverList);
    button.textContent = allHidden ? 'Select all' : 'Deselect all';
    button.setAttribute('aria-pressed', allHidden ? 'true' : 'false');
  }

  // Solid lines by default. A driver only becomes dotted when another driver
  // shares its colour, raced in an overlapping period and has a higher peak,
  // so same-colour lines that can collide stay distinguishable.
  function assignTrendLineStyles(series) {
    var info = series.map(function (entry) {
      var driver = entry.driver;
      var peak = 0;
      entry.values.forEach(function (value) {
        if (value !== null && value > peak) { peak = value; }
      });
      var years = driver.years || [];
      return {
        driver: driver,
        color: String(driver.color || '').toLowerCase(),
        peak: peak,
        first: years.length ? years[0] : null,
        last: years.length ? years[years.length - 1] : null,
      };
    });

    info.forEach(function (item) {
      var dotted = false;
      if (item.first !== null) {
        info.forEach(function (other) {
          if (other === item || other.color !== item.color || other.first === null) {
            return;
          }
          var overlap = item.first <= other.last && item.last >= other.first;
          if (overlap && other.peak > item.peak) { dotted = true; }
        });
      }
      item.driver.dash = dotted ? [2, 3] : [];
    });
  }

  function renderTrendChips(containerId, drivers, redraw) {
    var container = document.getElementById(containerId);
    if (!container) { return; }
    trendDriverList = drivers;
    trendRedraw = redraw;
    container.innerHTML = '';
    drivers.forEach(function (driver) {
      var isHidden = trendIsHidden(driver.key);
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'trend-chip' +
        (isHidden ? ' off' : '') +
        (driver.dash && driver.dash.length ? ' dotted' : '');
      chip.setAttribute('aria-pressed', isHidden ? 'false' : 'true');
      chip.style.setProperty('--chip-color', driver.color);
      var dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = driver.color;
      chip.appendChild(dot);
      chip.appendChild(document.createTextNode(driver.name));
      chip.addEventListener('click', function () {
        trendSetHidden(driver.key, !trendIsHidden(driver.key));
        redraw();
      });
      container.appendChild(chip);
    });

    var toggle = document.getElementById('trend-toggle-all');
    if (toggle && toggle.dataset.bound !== '1') {
      toggle.dataset.bound = '1';
      toggle.addEventListener('click', function () {
        var currentlyAllHidden = allTrendHidden(trendDriverList);
        // Toggle a global default so drivers that appear later (e.g. after a
        // statistic/time change) follow the same "all hidden" / "all shown"
        // state instead of unexpectedly becoming selected.
        trendSetHideAllDefault(!currentlyAllHidden);
        // Use the latest redraw so the toggle always redraws the chart that is
        // currently on the page, not the one captured when it was first bound.
        if (trendRedraw) { trendRedraw(); }
      });
    }
    syncTrendToggleAll();
  }

  function renderTrendLine(canvasId, data, windowSize, chipsId, windowMode, labelRange) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) { return; }
    var drivers = data.drivers || [];
    var existing = Chart.getChart(canvas);
    if (existing) { existing.destroy(); }
    hideTrendTooltip();
    if (!drivers.length) {
      // Reset the shared chip list too, otherwise the old toggle handler can
      // redraw drivers that "Remove unselected" just discarded.
      if (chipsId) { renderTrendChips(chipsId, [], null); }
      return;
    }

    var unit = windowMode === 'month' ? 'month' : 'race';
    var requested = parseInt(windowSize, 10);
    if (!requested || requested < 1) { requested = 1; }
    if (requested > 400) { requested = 400; }

    // Optional zoom: keep the rolling averages computed from the full history
    // but only plot samples inside the requested season span. The sample
    // density adapts to the span, so a wide range shows a couple of points per
    // season while a narrow range approaches one point per round.
    var labels = data.labels || [];
    var fromYear = labels.length ? parseInt(labels[0], 10) : null;
    var toYear = labels.length ? parseInt(labels[labels.length - 1], 10) : null;
    if (labelRange) {
      var rangeFrom = parseInt(labelRange.from, 10);
      var rangeTo = parseInt(labelRange.to, 10);
      if (isFinite(rangeFrom)) { fromYear = rangeFrom; }
      if (isFinite(rangeTo)) { toYear = rangeTo; }
    }
    if (!isFinite(fromYear) || !isFinite(toYear)) { return; }
    if (toYear < fromYear) {
      var swapYear = fromYear;
      fromYear = toYear;
      toYear = swapYear;
    }
    if (unit === 'month') {
      // Month windows need earlier races to divide by, so start the chart one
      // full window after the dataset starts (1952 for a 24-month average on
      // 1950 data, 1951 for 12 months). A later selected start is kept as-is.
      var datasetFirstYear = labels.length ? parseInt(labels[0], 10) : null;
      (data.calendar || []).forEach(function (race) {
        var year = parseInt(race.year, 10);
        if (!isFinite(year)) { return; }
        if (datasetFirstYear === null || year < datasetFirstYear) {
          datasetFirstYear = year;
        }
      });
      if (datasetFirstYear !== null) {
        var minimumStart = datasetFirstYear + requested / 12;
        if (fromYear < minimumStart) { fromYear = minimumStart; }
        if (fromYear > toYear) { fromYear = toYear; }
      }
    }
    var timeline = buildTrendTimeline(data, fromYear, toYear);

    var mode = data.mode || 'win';
    // Both modes are rates over the window: race mode divides by the last N
    // starts, month mode by every race held in the last N months. Wins/podiums
    // are therefore always percentages (0-100).
    var percent = mode === 'win' || mode === 'podium';
    var noun = { win: 'wins', podium: 'podiums', point: 'points' }[mode] || 'results';
    var trendNumberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

    var series = drivers.map(function (driver) {
      var values = unit === 'month'
        ? trendMonthValues(driver, mode, requested, timeline, data.calendar)
        : trendRaceValues(driver, mode, requested, timeline);
      if (percent) {
        // Wins/podiums are shown as percentages (0-100) so the axis reads 0%-100%.
        values = values.map(function (value) {
          return value === null ? null : Math.round(value * 1000) / 10;
        });
      }
      return { driver: driver, values: values };
    });
    assignTrendLineStyles(series);
    var datasets = series.map(function (entry) {
      var driver = entry.driver;
      return {
        label: driver.name,
        data: entry.values.map(function (value, index) {
          var point = timeline[index];
          return {
            x: point.x,
            y: value,
            label: point.label,
          };
        }),
        borderColor: driver.color,
        backgroundColor: withAlpha(driver.color, 0.08),
        pointBackgroundColor: driver.color,
        pointBorderColor: '#0a0c11',
        pointBorderWidth: 1,
        pointRadius: 0,
        pointHoverRadius: 4,
        borderWidth: 2,
        borderDash: driver.dash || [],
        tension: 0.25,
        fill: false,
        spanGaps: false,
        hidden: trendIsHidden(driver.key),
      };
    });

    var options = baseOptions();
    options.interaction = { mode: 'index', axis: 'x', intersect: false };
    options.plugins.legend = { display: false };
    function averageText(rawValue) {
      var value = trendNumberFormat.format(rawValue);
      var amount = percent ? value + '% ' + noun : value + ' ' + noun;
      // Both modes divide by the number of starts inside the window.
      return 'Average ' + amount + ' in a ' + requested + '-' + unit + ' window';
    }
    // Chart.js still paints its own canvas tooltip whenever the tooltip has
    // non-zero opacity, even when an external handler is configured. Disable
    // the native drawing so only our HTML tooltip appears; the external
    // callback is still invoked by the plugin.
    options.plugins.tooltip.enabled = false;
    options.plugins.tooltip.callbacks = {
      title: function (items) {
        if (!items.length) { return ''; }
        var raw = items[0].raw || {};
        var label = raw.label || '';
        var match = /^(\d{4})\s+R(\d+)$/.exec(label);
        if (match) {
          return match[1] + ' season · R' + match[2];
        }
        if (label) {
          return label + ' season';
        }
        var year = items[0].parsed ? Math.floor(items[0].parsed.x) : '';
        return year + ' season';
      },
      label: function (context) {
        return ' ' + averageText(context.parsed.y);
      },
    };
    options.plugins.tooltip.external = function (context) {
      renderTrendTooltip(context, averageText);
    };
    var yTicks = { color: '#646d82' };
    if (percent) {
      yTicks.callback = function (value) { return value + '%'; };
    }
    var axisStep = trendAxisStep(fromYear, toYear);
    options.scales = {
      x: {
        type: 'linear',
        min: fromYear,
        max: toYear + 1,
        grid: { color: 'rgba(255, 255, 255, 0.04)' },
        ticks: {
          color: '#646d82',
          stepSize: axisStep,
          callback: function (value) {
            // Only label whole years inside the span; intermediate samples
            // share the season and the padded max should stay unlabelled.
            var year = Math.round(value);
            if (year < fromYear || year > toYear) { return ''; }
            return Math.abs(value - year) < 1e-6 ? String(year) : '';
          },
        },
        border: { display: false },
      },
      y: {
        beginAtZero: true,
        // Wins/podiums: 0-100%. Points: the maximum from the latest points system.
        max: percent ? 100 : (data.point_max || 25),
        grid: { color: 'rgba(255, 255, 255, 0.055)' },
        ticks: yTicks,
        border: { display: false },
        title: {
          display: Boolean(data.metric),
          text: data.metric || '',
          color: '#646d82',
          font: { size: 10 },
        },
      },
    };

    new Chart(canvas, {
      type: 'line',
      data: { datasets: datasets },
      options: options,
    });

    if (chipsId) {
      renderTrendChips(chipsId, drivers, function () {
        renderTrendLine(canvasId, data, windowSize, chipsId, unit, labelRange);
      });
    }
  }

  function renderSeasonCombo(canvasId, data, mode) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) { return; }

    var existing = Chart.getChart(canvas);
    if (existing) { existing.destroy(); }

    var percentage = mode === 'percentage';
    var wins = percentage ? (data.win_pct || []) : (data.wins || []);
    var podiums = percentage ? (data.podium_pct || []) : (data.podiums || []);
    var points = percentage ? (data.points_pct || []) : (data.points || []);
    var extraPodiums = wins.map(function (winValue, index) {
      return Math.max(0, (podiums[index] || 0) - (winValue || 0));
    });

    var options = baseOptions();
    options.plugins.legend = {
      display: true,
      position: 'bottom',
      labels: {
        color: '#c9d1e0',
        usePointStyle: true,
        pointStyle: 'rectRounded',
        boxWidth: 9,
        boxHeight: 9,
        padding: 14,
        font: { size: 11 },
      },
    };
    options.plugins.tooltip.callbacks = {
      label: function (context) {
        var index = context.dataIndex;
        var value = numberFormat.format(context.parsed.y);
        if (percentage) {
          var raw;
          var suffix = '%';
          if (context.dataset.label === 'Wins') {
            raw = (data.wins || [])[index];
            return ' Wins: ' + value + '% (' + numberFormat.format(raw || 0) + ' of ' + numberFormat.format((data.starts || [])[index] || 0) + ' starts)';
          }
          if (context.dataset.label === 'Other podiums') {
            raw = (data.podiums || [])[index];
            var winsRaw = (data.wins || [])[index] || 0;
            var otherRaw = Math.max(0, (raw || 0) - winsRaw);
            return ' Other podiums: ' + value + '% (' + numberFormat.format(otherRaw) + ' of ' + numberFormat.format((data.starts || [])[index] || 0) + ' starts; podiums total ' + numberFormat.format((data.podium_pct || [])[index] || 0) + '%)';
          }
          raw = (data.points_actual || [])[index];
          return ' Points: ' + value + '% (' + numberFormat.format(raw || 0) + ' / ' + numberFormat.format((data.max_points || [])[index] || 0) + ' max)';
        }
        var suffixText = ' pts';
        if (context.dataset.label === 'Wins') {
          suffixText = ' wins';
        } else if (context.dataset.label === 'Other podiums') {
          suffixText = ' podiums';
        }
        return ' ' + context.dataset.label + ': ' + value + suffixText;
      },
    };
    options.scales = {
      x: {
        grid: { display: false },
        ticks: { color: '#8d96ab', font: { size: 10.5 } },
        border: { display: false },
      },
      y: {
        beginAtZero: true,
        position: 'left',
        suggestedMax: percentage ? 100 : Math.max.apply(null, podiums.concat([1])) + 1,
        max: percentage ? 100 : undefined,
        grid: { color: 'rgba(255, 255, 255, 0.055)' },
        ticks: {
          color: '#ffd166',
          precision: percentage ? undefined : 0,
          callback: function (value) {
            return percentage ? value + '%' : value;
          },
        },
        border: { display: false },
        title: {
          display: true,
          text: percentage ? 'Win/podium % of starts' : 'Wins & podiums',
          color: '#ffd166',
          font: { size: 10.5 },
        },
      },
      y1: {
        beginAtZero: true,
        position: 'right',
        suggestedMax: percentage ? 100 : undefined,
        max: percentage ? 100 : undefined,
        grid: { display: false },
        ticks: {
          color: '#8ec5ff',
          callback: function (value) {
            return percentage ? value + '%' : value;
          },
        },
        border: { display: false },
        title: {
          display: true,
          text: percentage ? 'Points % of season max' : 'Points',
          color: '#8ec5ff',
          font: { size: 10.5 },
        },
      },
    };

    new Chart(canvas, {
      type: 'bar',
      data: {
        labels: data.labels,
        datasets: [
          {
            type: 'bar',
            label: 'Wins',
            data: wins,
            backgroundColor: '#ffd166',
            hoverBackgroundColor: '#ffe08a',
            borderRadius: 0,
            borderSkipped: false,
            barPercentage: 0.8,
            categoryPercentage: 0.72,
            stack: 'podiums',
            yAxisID: 'y',
          },
          {
            type: 'bar',
            label: 'Other podiums',
            data: extraPodiums,
            backgroundColor: withAlpha('#c9d1e0', 0.42),
            hoverBackgroundColor: '#c9d1e0',
            borderRadius: 4,
            borderSkipped: false,
            barPercentage: 0.8,
            categoryPercentage: 0.72,
            stack: 'podiums',
            yAxisID: 'y',
          },
          {
            type: 'bar',
            label: 'Points',
            data: points,
            backgroundColor: withAlpha('#8ec5ff', 0.55),
            hoverBackgroundColor: '#8ec5ff',
            borderRadius: 4,
            borderSkipped: false,
            barPercentage: 0.8,
            categoryPercentage: 0.72,
            yAxisID: 'y1',
          },
        ],
      },
      options: options,
    });
  }

  window.F1Charts = {
    statBar: renderStatBar,
    cumulativeLine: renderCumulativeLine,
    trendLine: renderTrendLine,
    trendSpan: trendActiveSpan,
    trendIsHidden: trendIsHidden,
    trendShow: trendShowKey,
    trendClear: trendClearKey,
    seasonCombo: renderSeasonCombo,
  };
})();

/* Generic no-URL filter refresh for Django-rendered pages. */
(function () {
  function parseAndSwap(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var nextMain = doc.querySelector('main.wrap') || doc.querySelector('main');
    var currentMain = document.querySelector('main.wrap') || document.querySelector('main');
    if (nextMain && currentMain) {
      currentMain.innerHTML = nextMain.innerHTML;
    }
    // re-run inline scripts inside main by cloning
    if (currentMain) {
      var scripts = currentMain.querySelectorAll('script');
      scripts.forEach(function (old) {
        var s = document.createElement('script');
        if (old.type) s.type = old.type;
        if (old.id) s.id = old.id;
        s.textContent = old.textContent;
        old.parentNode.replaceChild(s, old);
      });
    }
    // keep the document title in sync without touching the URL
    var pageTitle = doc.querySelector('title');
    if (pageTitle) { document.title = pageTitle.textContent; }
    // re-init pickers
    if (window.F1InitPickers) { window.F1InitPickers(); }
    if (window.F1ReinitPage) { try { window.F1ReinitPage(); } catch (e) { console.error(e); } }
    if (window.F1YearRange && window.F1YearRange.init) { window.F1YearRange.init(); }
    if (window.F1Network && window.F1Network.init) {
      try { window.F1Network.init(); } catch (e) { console.error(e); }
    }
  }

  async function refreshForm(form) {
    var url = form.getAttribute('action') || window.location.pathname;
    var params = new URLSearchParams(new FormData(form));
    Array.from(params.keys()).forEach(function (k) { if (!params.get(k)) params.delete(k); });
    var res = await fetch(url + (params.toString() ? '?' + params.toString() : ''), { headers: { 'X-Requested-With': 'fetch' } });
    var html = await res.text();
    parseAndSwap(html);
    bind();
  }

  function isStaticBuild() {
    return Boolean(window.F1_PAGE) || Boolean(document.querySelector('script[data-f1-static]'));
  }

  function bind() {
    // The exported GitHub Pages build is filtered client-side by static-app.js.
    // Running the server-style AJAX swap there would overwrite those results.
    if (isStaticBuild()) { return; }
    if (window.F1InitPickers) { window.F1InitPickers(); }
    if (window.F1DriverResults && window.F1DriverResults.init) { window.F1DriverResults.init(); }
    document.querySelectorAll('form[data-ajax-main]').forEach(function (form) {
      if (form.dataset.ajaxBound === '1') return;
      form.dataset.ajaxBound = '1';
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var pageInput = form.querySelector('input[name="page"]');
        if (pageInput) pageInput.value = '';
        refreshForm(form).catch(console.error);
      });
    });
    // combobox visible inputs: refresh on change (value picked)
    document.querySelectorAll('form[data-ajax-main] [data-value-for]').forEach(function (el) {
      if (el.dataset.ajaxBound === '1') return;
      el.dataset.ajaxBound = '1';
      el.addEventListener('change', function () {
        var form = el.closest('form');
        setTimeout(function () {
          if (!form) return;
          var pageInput = form.querySelector('input[name="page"]');
          if (pageInput) pageInput.value = '';
          refreshForm(form).catch(console.error);
        }, 0);
      });
    });
  }

  // intercept pagination clicks inside ajax pages (no URL change)
  document.addEventListener('click', function (e) {
    if (isStaticBuild()) { return; }
    var link = e.target.closest('.pagination a[href]');
    if (!link) return;
    var form = document.querySelector('form[data-ajax-main]');
    if (!form) return;
    e.preventDefault();
    var url = new URL(link.getAttribute('href'), window.location.origin);
    // sync page param into form
    var page = url.searchParams.get('page') || '1';
    var pageInput = form.querySelector('input[name="page"]');
    if (!pageInput) { pageInput = document.createElement('input'); pageInput.type='hidden'; pageInput.name='page'; form.appendChild(pageInput); }
    pageInput.value = page;
    refreshForm(form).catch(console.error);
  });

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', bind); }
  else { bind(); }
  window.F1AjaxBind = bind;
})();

/* Driver network: a force layout for the selected driver's co-race field. */
(function () {
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var WIDTH = 1200;
  var HEIGHT = 720;
  var PADDING = 60;
  var MIN_ZOOM = 0.5;
  var MAX_ZOOM = 10;
  var state = null;
  var view = { x: 0, y: 0, w: WIDTH, h: HEIGHT };
  var suppressDoubleClick = false;
  var viewportKeysBound = false;

  function byId(id) {
    return document.getElementById(id);
  }

  function emptyData() {
    return { driver: '', driver_name: '', nodes: [], edges: [], initial: [] };
  }

  function create(tag, attributes) {
    var element = document.createElementNS(SVG_NS, tag);
    Object.keys(attributes || {}).forEach(function (name) {
      element.setAttribute(name, attributes[name]);
    });
    return element;
  }

  function svgElement() {
    return byId('network-graph');
  }

  function applyView() {
    var svg = svgElement();
    if (!svg) {
      return;
    }
    svg.setAttribute('viewBox', view.x.toFixed(2) + ' ' + view.y.toFixed(2) +
      ' ' + view.w.toFixed(2) + ' ' + view.h.toFixed(2));
  }

  function fitView() {
    var keys = (state && state.positions) ? visibleKeys() : [];
    var minX = Infinity;
    var minY = Infinity;
    var maxX = -Infinity;
    var maxY = -Infinity;
    keys.forEach(function (key) {
      var position = state.positions[key];
      if (!position) { return; }
      var node = state.nodeById[key] || {};
      var radius = nodeRadius(node) + 24;
      minX = Math.min(minX, position.x - radius);
      minY = Math.min(minY, position.y - radius);
      maxX = Math.max(maxX, position.x + radius);
      maxY = Math.max(maxY, position.y + radius);
    });

    if (!isFinite(minX) || !isFinite(minY) || !isFinite(maxX) || !isFinite(maxY)) {
      view = { x: 0, y: 0, w: WIDTH, h: HEIGHT };
      applyView();
      return;
    }

    var pad = 24;
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;
    var spanX = Math.max(120, maxX - minX);
    var spanY = Math.max(120, maxY - minY);
    var aspect = WIDTH / HEIGHT;
    // Expand bounds to match the SVG aspect ratio so the whole graph is visible.
    if (spanX / spanY > aspect) {
      var targetY = spanX / aspect;
      minY -= (targetY - spanY) / 2;
      spanY = targetY;
    } else {
      var targetX = spanY * aspect;
      minX -= (targetX - spanX) / 2;
      spanX = targetX;
    }

    // Don't zoom in past 4x for tiny graphs; keep some context.
    var minSpanX = WIDTH / 4;
    var minSpanY = HEIGHT / 4;
    if (spanX < minSpanX || spanY < minSpanY) {
      var cx = minX + spanX / 2;
      var cy = minY + spanY / 2;
      spanX = Math.max(spanX, minSpanX);
      spanY = Math.max(spanY, minSpanY);
      minX = cx - spanX / 2;
      minY = cy - spanY / 2;
    }

    view = { x: minX, y: minY, w: spanX, h: spanY };
    applyView();
  }

  function svgPoint(event) {
    var svg = svgElement();
    if (!svg || !svg.createSVGPoint || !svg.getScreenCTM) {
      return null;
    }
    var point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    var matrix = svg.getScreenCTM();
    if (!matrix) {
      return null;
    }
    return point.matrixTransform(matrix.inverse());
  }

  function zoomAt(factor, clientX, clientY) {
    var svg = svgElement();
    if (!svg || !state) {
      return;
    }
    var current = WIDTH / view.w;
    var target = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current * factor));
    if (Math.abs(target - current) < 0.0001) {
      return;
    }
    var anchor = null;
    if (typeof clientX === 'number' && typeof clientY === 'number') {
      anchor = svgPoint({ clientX: clientX, clientY: clientY });
    }
    if (!anchor) {
      anchor = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    }
    var ratio = current / target;
    view.x = anchor.x - (anchor.x - view.x) * ratio;
    view.y = anchor.y - (anchor.y - view.y) * ratio;
    view.w = WIDTH / target;
    view.h = HEIGHT / target;
    applyView();
  }

  function syncZoomButtons(disabled) {
    ['network-zoom-in', 'network-zoom-out', 'network-zoom-fit'].forEach(function (id) {
      var button = byId(id);
      if (button) {
        button.disabled = disabled;
      }
    });
  }

  function onWheel(event) {
    if (!state || !event.ctrlKey) {
      return;
    }
    event.preventDefault();
    var factor = Math.exp(-event.deltaY * 0.0025);
    zoomAt(Math.min(1.6, Math.max(0.6, factor)), event.clientX, event.clientY);
  }

  function isEditable(target) {
    if (!target || !target.tagName) {
      return false;
    }
    var tag = target.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
  }

  function onKeyDown(event) {
    if (!state || !event.ctrlKey || event.altKey || event.metaKey || isEditable(event.target)) {
      return;
    }
    var key = event.key;
    var code = event.code;
    if (key === '=' || key === '+' || code === 'NumpadAdd') {
      event.preventDefault();
      zoomAt(1.25);
    } else if (key === '-' || key === '_' || code === 'NumpadSubtract') {
      event.preventDefault();
      zoomAt(1 / 1.25);
    } else if (key === '0' || code === 'Numpad0') {
      event.preventDefault();
      fitView();
    }
  }

  function startPan(event) {
    var svg = svgElement();
    if (!svg || !state || (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }
    event.preventDefault();
    hideTooltip();
    var startView = { x: view.x, y: view.y };
    var startClient = { x: event.clientX, y: event.clientY };
    var rect = svg.getBoundingClientRect();
    var scale = Math.min(rect.width / view.w, rect.height / view.h) || 1;
    svg.classList.add('is-panning');

    function move(moveEvent) {
      view.x = startView.x - (moveEvent.clientX - startClient.x) / scale;
      view.y = startView.y - (moveEvent.clientY - startClient.y) / scale;
      applyView();
    }

    function stop() {
      svg.classList.remove('is-panning');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    }

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  function updateEdgesFor(key) {
    if (!state) {
      return;
    }
    (state.edgeElementsByNode[key] || []).forEach(function (record) {
      var left = state.positions[record.edge.a];
      var right = state.positions[record.edge.b];
      if (!left || !right) {
        return;
      }
      record.line.setAttribute('x1', left.x.toFixed(2));
      record.line.setAttribute('y1', left.y.toFixed(2));
      record.line.setAttribute('x2', right.x.toFixed(2));
      record.line.setAttribute('y2', right.y.toFixed(2));
    });
  }

  function startNodeDrag(event, key, group) {
    if (!state || !state.positions[key] ||
        (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    hideTooltip();
    suppressDoubleClick = false;
    var anchor = svgPoint(event);
    if (!anchor) {
      return;
    }
    var start = { x: state.positions[key].x, y: state.positions[key].y };
    group.classList.add('is-dragging');
    try { group.setPointerCapture(event.pointerId); } catch (error) { /* older browsers */ }

    function move(moveEvent) {
      var point = svgPoint(moveEvent);
      if (!point) {
        return;
      }
      var deltaX = point.x - anchor.x;
      var deltaY = point.y - anchor.y;
      if (Math.abs(deltaX) + Math.abs(deltaY) > 3) {
        suppressDoubleClick = true;
      }
      state.positions[key].x = start.x + deltaX;
      state.positions[key].y = start.y + deltaY;
      state.pinned[key] = true;
      group.setAttribute('transform', 'translate(' +
        state.positions[key].x.toFixed(2) + ',' + state.positions[key].y.toFixed(2) + ')');
      updateEdgesFor(key);
    }

    function stop() {
      group.classList.remove('is-dragging');
      try { group.releasePointerCapture(event.pointerId); } catch (error) { /* older browsers */ }
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    }

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  function bindViewport() {
    var svg = svgElement();
    if (!svg) {
      return;
    }
    if (!svg.dataset.viewportBound) {
      svg.dataset.viewportBound = '1';
      svg.addEventListener('wheel', onWheel, { passive: false });
      svg.addEventListener('pointerdown', startPan);
    }
    if (!viewportKeysBound) {
      viewportKeysBound = true;
      document.addEventListener('keydown', onKeyDown);
    }
    var zoomIn = byId('network-zoom-in');
    if (zoomIn) { zoomIn.onclick = function () { zoomAt(1.25); }; }
    var zoomOut = byId('network-zoom-out');
    if (zoomOut) { zoomOut.onclick = function () { zoomAt(1 / 1.25); }; }
    var zoomFit = byId('network-zoom-fit');
    if (zoomFit) { zoomFit.onclick = fitView; }
  }

  function renderEmpty(svg) {
    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }
    fitView();
    syncZoomButtons(true);
    var empty = byId('network-empty');
    if (empty) { empty.hidden = false; }
    var tooltip = byId('network-tooltip');
    if (tooltip) { tooltip.hidden = true; }
    var count = byId('network-count');
    if (count) { count.textContent = '0 drivers'; }
    var sub = byId('network-sub');
    if (sub) { sub.textContent = 'Select a driver above to build their network.'; }
    var reset = byId('network-reset');
    if (reset) { reset.disabled = true; }
    var form = byId('network-form');
    var hasFilter = false;
    if (form) {
      var query = form.querySelector('input[name="q"]');
      var hidden = form.querySelector('input[name="driver"]');
      var from = form.querySelector('input[name="year_from"]');
      var to = form.querySelector('input[name="year_to"]');
      var range = form.querySelector('[data-year-range]');
      var minYear = range ? String(range.dataset.min || '') : '';
      var maxYear = range ? String(range.dataset.max || '') : '';
      hasFilter = Boolean((query && query.value) || (hidden && hidden.value) ||
        (from && minYear && String(from.value) !== minYear) ||
        (to && maxYear && String(to.value) !== maxYear));
    }
    var clear = byId('network-clear-all');
    if (clear) { clear.disabled = !hasFilter; }
  }

  function initialPosition(index, count) {
    var angle = (index / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
    var radius = count <= 24 ? 210 : 260 + (index % 4) * 34;
    return {
      x: WIDTH / 2 + Math.cos(angle) * radius,
      y: HEIGHT / 2 + Math.sin(angle) * radius
    };
  }

  function visibleKeys() {
    return Object.keys(state.visible);
  }

  function layout() {
    var keys = visibleKeys();
    var count = keys.length;
    var degree = {};
    var leafNeighbor = {};
    keys.forEach(function (key) { degree[key] = 0; });

    state.edges.forEach(function (edge) {
      if (!state.visible[edge.a] || !state.visible[edge.b]) {
        return;
      }
      degree[edge.a] = (degree[edge.a] || 0) + 1;
      degree[edge.b] = (degree[edge.b] || 0) + 1;
      leafNeighbor[edge.a] = edge.b;
      leafNeighbor[edge.b] = edge.a;
    });

    var maxDegree = 1;
    keys.forEach(function (key) {
      if (degree[key] > maxDegree) { maxDegree = degree[key]; }
    });

    keys.forEach(function (key, index) {
      if (state.positions[key]) {
        return;
      }
      if (degree[key] === 1 && leafNeighbor[key] && state.positions[leafNeighbor[key]]) {
        var parent = state.positions[leafNeighbor[key]];
        var angle = Math.atan2(parent.y - HEIGHT / 2, parent.x - WIDTH / 2);
        if (!isFinite(angle) || (Math.abs(parent.x - WIDTH / 2) < 1 && Math.abs(parent.y - HEIGHT / 2) < 1)) {
          angle = (index / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
        }
        var spread = (index % 7 - 3) * 0.18;
        state.positions[key] = {
          x: parent.x + Math.cos(angle + spread) * 44,
          y: parent.y + Math.sin(angle + spread) * 44
        };
      } else {
        state.positions[key] = initialPosition(index, count);
      }
    });

    var iterations = count <= 40 ? 260 : (count <= 130 ? 200 : (count <= 320 ? 130 : 90));
    var spring = count <= 40 ? 140 : (count <= 130 ? 95 : 70);
    var repulsion = count <= 130 ? 85000 : 120000;
    var alpha = 1;
    var decay = Math.pow(0.02, 1 / iterations);
    var minRadius = 20;
    var maxRadius = count <= 20 ? 140 : (count <= 60 ? 220 : 300);

    for (var step = 0; step < iterations; step += 1) {
      var dx = {};
      var dy = {};
      keys.forEach(function (key) {
        dx[key] = 0;
        dy[key] = 0;
      });

      var stride = count > 340 ? 2 : 1;
      for (var i = 0; i < count; i += 1) {
        var first = keys[i];
        var firstPosition = state.positions[first];
        for (var j = i + 1; j < count; j += stride) {
          var second = keys[j];
          var secondPosition = state.positions[second];
          var deltaX = firstPosition.x - secondPosition.x;
          var deltaY = firstPosition.y - secondPosition.y;
          var distanceSquared = deltaX * deltaX + deltaY * deltaY;
          if (distanceSquared < 1) {
            deltaX = (i - j) * 0.01 + 0.1;
            deltaY = (j - i) * 0.01 + 0.1;
            distanceSquared = deltaX * deltaX + deltaY * deltaY;
          }
          var distance = Math.sqrt(distanceSquared);
          var repulse = repulsion;
          if (degree[first] <= 1 || degree[second] <= 1) { repulse *= 0.72; }
          var force = repulse / distanceSquared;
          var forceX = (deltaX / distance) * force;
          var forceY = (deltaY / distance) * force;
          dx[first] += forceX;
          dy[first] += forceY;
          dx[second] -= forceX;
          dy[second] -= forceY;
        }
      }

      state.edges.forEach(function (edge) {
        if (!state.visible[edge.a] || !state.visible[edge.b]) {
          return;
        }
        var left = state.positions[edge.a];
        var right = state.positions[edge.b];
        var deltaX = right.x - left.x;
        var deltaY = right.y - left.y;
        var edgeDistance = Math.sqrt(deltaX * deltaX + deltaY * deltaY) || 1;
        var target = spring;
        if (degree[edge.a] === 1 || degree[edge.b] === 1) {
          target = Math.min(target, count <= 40 ? 70 : 58);
        }
        var edgeForce = (edgeDistance - target) * 0.012;
        var edgeX = (deltaX / edgeDistance) * edgeForce;
        var edgeY = (deltaY / edgeDistance) * edgeForce;
        dx[edge.a] += edgeX;
        dy[edge.a] += edgeY;
        dx[edge.b] -= edgeX;
        dy[edge.b] -= edgeY;
      });

      keys.forEach(function (key) {
        if (state.pinned && state.pinned[key]) {
          return;
        }
        var position = state.positions[key];
        var d = degree[key] || 0;
        var ratio = d / maxDegree;
        var targetR = maxRadius - ratio * (maxRadius - minRadius);
        var rx = position.x - WIDTH / 2;
        var ry = position.y - HEIGHT / 2;
        var dist = Math.sqrt(rx * rx + ry * ry);
        if (dist < 0.001) {
          rx = (key.length % 11) - 5 || 1;
          ry = (key.length % 7) - 3 || 1;
          dist = Math.sqrt(rx * rx + ry * ry);
        }
        var radialStrength = d <= 1 ? 0.012 : (0.004 + ratio * 0.016);
        dx[key] += ((WIDTH / 2 + (rx / dist) * targetR) - position.x) * radialStrength;
        dy[key] += ((HEIGHT / 2 + (ry / dist) * targetR) - position.y) * radialStrength;
        // Mild global centering keeps disconnected drift under control.
        dx[key] += (WIDTH / 2 - position.x) * 0.0008;
        dy[key] += (HEIGHT / 2 - position.y) * 0.0008;

        var moveX = dx[key] * alpha;
        var moveY = dy[key] * alpha;
        var move = Math.sqrt(moveX * moveX + moveY * moveY);
        if (move > 28) {
          moveX = (moveX / move) * 28;
          moveY = (moveY / move) * 28;
        }
        position.x += moveX;
        position.y += moveY;
      });

      alpha *= decay;
    }

    var minX = Infinity;
    var minY = Infinity;
    var maxX = -Infinity;
    var maxY = -Infinity;
    keys.forEach(function (key) {
      var position = state.positions[key];
      minX = Math.min(minX, position.x);
      minY = Math.min(minY, position.y);
      maxX = Math.max(maxX, position.x);
      maxY = Math.max(maxY, position.y);
    });
    var spanX = Math.max(1, maxX - minX);
    var spanY = Math.max(1, maxY - minY);
    var scale = Math.min(
      (WIDTH - PADDING * 2) / spanX,
      (HEIGHT - PADDING * 2) / spanY
    );
    keys.forEach(function (key) {
      var position = state.positions[key];
      position.x = PADDING + (position.x - minX) * scale +
        (WIDTH - PADDING * 2 - spanX * scale) / 2;
      position.y = PADDING + (position.y - minY) * scale +
        (HEIGHT - PADDING * 2 - spanY * scale) / 2;
    });
  }

  function nodeRadius(node) {
    var seasons = Math.max(1, Number(node.seasons) || 1);
    return Math.max(4.5, Math.min(13, 3.5 + Math.sqrt(seasons) * 1.5));
  }

  function parseHexColor(color) {
    if (typeof color !== 'string') { return null; }
    var value = color.trim().replace(/^#/, '');
    if (value.length === 3) {
      value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(value)) { return null; }
    return {
      r: parseInt(value.slice(0, 2), 16),
      g: parseInt(value.slice(2, 4), 16),
      b: parseInt(value.slice(4, 6), 16)
    };
  }

  function mixColor(color, target, amount) {
    return {
      r: Math.round(color.r + (target.r - color.r) * amount),
      g: Math.round(color.g + (target.g - color.g) * amount),
      b: Math.round(color.b + (target.b - color.b) * amount)
    };
  }

  function toHex(color) {
    function part(value) {
      var hex = Math.max(0, Math.min(255, value)).toString(16);
      return hex.length === 1 ? '0' + hex : hex;
    }
    return '#' + part(color.r) + part(color.g) + part(color.b);
  }

  function edgeStrokeColor(color) {
    var rgb = parseHexColor(color);
    if (!rgb) { return color || '#8b949e'; }
    // Perceived brightness; background is very dark, so dark lines disappear.
    var brightness = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;
    if (brightness < 75) {
      return toHex(mixColor(rgb, { r: 235, g: 239, b: 245 }, 0.45));
    }
    if (brightness < 110) {
      return toHex(mixColor(rgb, { r: 235, g: 239, b: 245 }, 0.2));
    }
    return toHex(rgb);
  }

  function showTooltip(event, node) {
    var tooltip = byId('network-tooltip');
    if (!tooltip) {
      return;
    }
    var parts = [node.name];
    if (node.seasons) { parts.push(node.seasons + ' seasons'); }
    if (node.starts) { parts.push(node.starts + ' starts'); }
    if (node.first_year && node.last_year) {
      parts.push(node.first_year + '–' + node.last_year);
    }
    tooltip.textContent = parts.join(' · ');
    var wrapper = document.getElementById('network-graph').parentNode;
    var rect = wrapper.getBoundingClientRect();
    tooltip.hidden = false;
    tooltip.style.left = (event.clientX - rect.left + 14) + 'px';
    tooltip.style.top = (event.clientY - rect.top + 14) + 'px';
  }

  function hideTooltip() {
    var tooltip = byId('network-tooltip');
    if (tooltip) {
      tooltip.hidden = true;
    }
  }

  function render() {
    var svg = byId('network-graph');
    if (!svg || !state) {
      return;
    }
    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }
    applyView();
    state.edgeElementsByNode = {};
    var edgeGroup = create('g', { class: 'network-edges' });
    var nodeGroup = create('g', { class: 'network-nodes' });
    svg.appendChild(edgeGroup);
    svg.appendChild(nodeGroup);

    var keys = visibleKeys();
    var showAllLabels = keys.length <= 60;

    state.edges.forEach(function (edge) {
      if (!state.visible[edge.a] || !state.visible[edge.b]) {
        return;
      }
      var left = state.positions[edge.a];
      var right = state.positions[edge.b];
      if (!left || !right) {
        return;
      }
      var weight = Number(edge.weight) || 0;
      var ratio = state.maxWeight ? weight / state.maxWeight : 0;
      var stroke = edgeStrokeColor(edge.color);
      var line = create('line', {
        x1: left.x.toFixed(2),
        y1: left.y.toFixed(2),
        x2: right.x.toFixed(2),
        y2: right.y.toFixed(2),
        stroke: stroke,
        'stroke-width': (0.7 + 5.2 * Math.pow(ratio, 0.65)).toFixed(2),
        'stroke-opacity': (0.2 + 0.62 * ratio).toFixed(2)
      });
      var label = create('title');
      label.textContent = (
        state.nodeById[edge.a].name + ' & ' + state.nodeById[edge.b].name +
        ' · ' + weight.toFixed(2) + ' season-equivalent races' +
        (edge.team_id ? ' · ' + edge.team_id : '') +
        (edge.seasons && edge.seasons.length ? ' across ' + edge.seasons.join(', ') : '')
      );
      line.appendChild(label);
      edgeGroup.appendChild(line);
      if (!state.edgeElementsByNode[edge.a]) { state.edgeElementsByNode[edge.a] = []; }
      if (!state.edgeElementsByNode[edge.b]) { state.edgeElementsByNode[edge.b] = []; }
      state.edgeElementsByNode[edge.a].push({ line: line, edge: edge });
      state.edgeElementsByNode[edge.b].push({ line: line, edge: edge });
    });

    keys.forEach(function (key) {
      var node = state.nodeById[key] || { key: key, name: key, color: '#8ec5ff' };
      var position = state.positions[key];
      var radius = nodeRadius(node);
      var isSelected = Boolean(state.selected[key]);
      var isAdded = Boolean(state.added[key]);
      var group = create('g', {
        class: 'network-node' + (isSelected ? ' is-selected' : '') +
          (isAdded ? ' is-added' : ''),
        'data-key': key,
        transform: 'translate(' + position.x.toFixed(2) + ',' + position.y.toFixed(2) + ')'
      });

      group.appendChild(create('circle', {
        r: radius.toFixed(2),
        fill: node.color || '#8ec5ff',
        'fill-opacity': isSelected ? '0.98' : '0.78',
        stroke: isSelected ? '#ffffff' : 'rgba(255,255,255,0.55)',
        'stroke-width': isSelected ? '1.8' : '0.8'
      }));

      var text = create('text', {
        class: 'network-label' + (isSelected || showAllLabels ? ' visible' : ''),
        x: radius + 5,
        y: 3
      });
      text.textContent = node.name;
      group.appendChild(text);

      group.addEventListener('mouseenter', function (event) {
        showTooltip(event, node);
      });
      group.addEventListener('mousemove', function (event) {
        showTooltip(event, node);
      });
      group.addEventListener('mouseleave', hideTooltip);
      group.addEventListener('pointerdown', function (event) {
        startNodeDrag(event, key, group);
      });
      group.addEventListener('dblclick', function (event) {
        event.preventDefault();
        if (suppressDoubleClick) {
          suppressDoubleClick = false;
          return;
        }
        expand(key);
      });

      nodeGroup.appendChild(group);
    });

    var empty = byId('network-empty');
    if (empty) { empty.hidden = true; }
    var count = byId('network-count');
    if (count) {
      count.textContent = keys.length + (keys.length === 1 ? ' driver' : ' drivers');
    }
    var sub = byId('network-sub');
    if (sub) {
      var addedCount = keys.filter(function (key) { return state.added[key]; }).length;
      var extra = addedCount ? ' (' + addedCount + ' added)' : '';
      sub.textContent = 'Showing ' + keys.length + ' drivers who raced with ' +
        state.driverName + extra +
        '. Double-click a driver to add all of their teammates.';
    }
    var reset = byId('network-reset');
    if (reset) { reset.disabled = false; }
    var clear = byId('network-clear-all');
    if (clear) { clear.disabled = false; }
    syncZoomButtons(false);
  }

  function expand(key) {
    if (!state || !state.adjacency[key]) {
      return;
    }
    var parent = state.positions[key] || initialPosition(0, 1);
    var added = false;
    state.adjacency[key].forEach(function (item, index) {
      if (state.visible[item.key]) {
        return;
      }
      state.visible[item.key] = true;
      state.added[item.key] = true;
      var angle = (index / Math.max(1, state.adjacency[key].length)) * Math.PI * 2;
      state.positions[item.key] = {
        x: parent.x + Math.cos(angle) * 48,
        y: parent.y + Math.sin(angle) * 48
      };
      added = true;
    });
    if (!added) {
      return;
    }
    layout();
    render();
  }

  function resetNetwork() {
    if (!state) {
      return;
    }
    state.visible = {};
    state.added = {};
    state.pinned = {};
    state.initialKeys.forEach(function (key) { state.visible[key] = true; });
    state.positions = {};
    fitView();
    layout();
    render();
  }

  function networkDriverYears(driverId) {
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

  function setNetworkYearBounds(driverId, resetValues) {
    var range = document.querySelector('#network-form [data-year-range]');
    if (!range) { return; }
    var globalMin = parseInt(range.dataset.globalMin || range.dataset.min, 10);
    var globalMax = parseInt(range.dataset.globalMax || range.dataset.max, 10);
    var years = networkDriverYears(driverId);
    var min = years ? years.min : globalMin;
    var max = years ? years.max : globalMax;
    if (!isFinite(min) || !isFinite(max)) { return; }
    range.dataset.min = String(min);
    range.dataset.max = String(max);
    var from = byId(range.dataset.fromInput);
    var to = byId(range.dataset.toInput);
    if (from && to) {
      if (resetValues) {
        from.value = String(min);
        to.value = String(max);
      } else {
        var fromValue = Math.min(max, Math.max(min, parseInt(from.value, 10) || min));
        var toValue = Math.min(max, Math.max(min, parseInt(to.value, 10) || max));
        if (fromValue > toValue) { fromValue = toValue; }
        from.value = String(fromValue);
        to.value = String(toValue);
      }
    }
    if (window.F1YearRange && window.F1YearRange.init) { window.F1YearRange.init(); }
  }

  function clearEverything() {
    var form = byId('network-form');
    if (form) {
      var query = form.querySelector('input[name="q"]');
      var hidden = form.querySelector('input[name="driver"]');
      if (query) { query.value = ''; }
      if (hidden) { hidden.value = ''; }
      setNetworkYearBounds('', true);
    }
    var hint = byId('network-driver-hint');
    if (hint) { hint.innerHTML = ''; }
    // Static builds own the filter state, so let their controller clear it too.
    if (window.F1NetworkClearAll) {
      window.F1NetworkClearAll();
      return;
    }
    initNetwork(emptyData());
  }

  function initNetwork(dataOverride) {
    var svg = byId('network-graph');
    var dataElement = byId('network-data');
    if (!svg) {
      return;
    }
    bindViewport();

    var driverHidden = byId('network-driver');
    if (driverHidden && !driverHidden.dataset.yearBound) {
      driverHidden.dataset.yearBound = '1';
      driverHidden.addEventListener('change', function () {
        setNetworkYearBounds(driverHidden.value, true);
      });
    }
    var initialDriver = driverHidden ? driverHidden.value : '';
    if (initialDriver) {
      setNetworkYearBounds(initialDriver, false);
    }

    var data = dataOverride || null;
    if (data && dataElement) {
      dataElement.textContent = JSON.stringify(data);
    }
    if (!data && dataElement) {
      try {
        data = JSON.parse(dataElement.textContent);
      } catch (error) {
        data = null;
      }
    }
    if (!data || !data.driver) {
      state = null;
      renderEmpty(svg);
      return;
    }

    var nodeById = {};
    (data.nodes || []).forEach(function (node) {
      nodeById[node.key] = node;
    });

    var adjacency = {};
    var maxWeight = 0;
    var edges = data.edges || [];
    edges.forEach(function (edge) {
      if (!adjacency[edge.a]) { adjacency[edge.a] = []; }
      if (!adjacency[edge.b]) { adjacency[edge.b] = []; }
      adjacency[edge.a].push({ key: edge.b, edge: edge });
      adjacency[edge.b].push({ key: edge.a, edge: edge });
      if (Number(edge.weight) > maxWeight) { maxWeight = Number(edge.weight); }
    });

    var selected = {};
    selected[data.driver] = true;
    var visible = {};
    var initialKeys = [];
    (data.initial || [data.driver]).forEach(function (key) {
      if (!nodeById[key] || visible[key]) {
        return;
      }
      visible[key] = true;
      initialKeys.push(key);
    });
    if (!visible[data.driver] && nodeById[data.driver]) {
      visible[data.driver] = true;
      initialKeys.unshift(data.driver);
    }

    state = {
      data: data,
      driverName: data.driver_name || data.driver,
      nodeById: nodeById,
      adjacency: adjacency,
      maxWeight: maxWeight,
      edges: edges,
      selected: selected,
      added: {},
      pinned: {},
      visible: visible,
      initialKeys: initialKeys,
      positions: {},
      edgeElementsByNode: {}
    };

    var resetButton = byId('network-reset');
    if (resetButton) {
      resetButton.onclick = resetNetwork;
    }
    var clearButton = byId('network-clear-all');
    if (clearButton) {
      clearButton.onclick = clearEverything;
    }
    fitView();
    layout();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { initNetwork(); });
  } else {
    initNetwork();
  }

  window.F1Network = {
    init: initNetwork,
    setData: setData
  };

  function setData(data) {
    initNetwork(data || emptyData());
  }
})();

/* Driver race-result summary chart (season rows x race cells). */
(function () {
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function cellClass(race) {
    var pos = race ? race.position : null;
    if (pos === 1) { return 'is-p1'; }
    if (pos === 2) { return 'is-p2'; }
    if (pos === 3) { return 'is-p3'; }
    var pts = Number(race && race.points) || 0;
    if (pts > 0) { return 'is-points'; }
    return 'is-nopoints';
  }

  function raceTitle(seasonYear, race, entry) {
    var e = entry || race || {};
    var name = (race && race.name) || ('Round ' + (race && race.round));
    var result = e.position ? ('P' + e.position) : (e.status || 'DNF');
    var pts = (Number(e.points) || 0);
    var driver = e.driver_name ? (' - ' + e.driver_name) : '';
    return seasonYear + ' R' + (race && race.round) + ' · ' + name + ': ' + result + (pts ? (' (' + pts + ' pts)') : '') + driver;
  }

  function raceHref(year, round) {
    var base = String(window.F1_BASE || '').replace(/\/+$/, '');
    return base + '/races/' + encodeURIComponent(String(year)) + '/' + encodeURIComponent(String(round)) + '/';
  }

  function cellHtml(seasonYear, race, entry) {
    if (!race || !entry) {
      return '<td class="result-cell empty" aria-label="No race"></td>';
    }
    var title = raceTitle(seasonYear, race, entry);
    return '<td class="result-cell ' + cellClass(entry) + '" title="' + esc(title) + '">' +
      '<a class="result-cell-link" href="' + esc(raceHref(seasonYear, race.round)) + '" target="_blank" rel="noopener" aria-label="' + esc(title) + '"></a></td>';
  }

  function render(target, data) {
    if (!target) { return; }
    if (!data || !data.seasons || !data.seasons.length) {
      var emptyMsg = 'Select a driver or team to show race results.';
      if (data && data.mode === 'team') { emptyMsg = 'Select a team to show race results.'; }
      else if (data && data.mode === 'driver') { emptyMsg = 'Select a driver to show race results.'; }
      target.innerHTML = '<div class="no-data">' + esc(emptyMsg) + '</div>';
      return;
    }
    var seasons = data.seasons.slice().sort(function (a, b) { return a.year - b.year; });
    var maxRaces = 0;
    seasons.forEach(function (season) {
      maxRaces = Math.max(maxRaces, (season.races || []).length);
    });
    var isTeam = data.mode === 'team';
    var html = '<div class="result-summary-wrap"><table class="result-summary-table"><tbody>';
    seasons.forEach(function (season) {
      var races = (season.races || []).slice().sort(function (a, b) {
        return (a.round || 0) - (b.round || 0);
      });
      if (isTeam) {
        html += '<tr class="season-group-start"><th class="season-col" rowspan="2">' + esc(season.year) + '</th>';
        for (var r = 0; r < maxRaces; r += 1) {
          var race = races[r];
          html += cellHtml(season.year, race, race ? race.best : null);
        }
        html += '</tr><tr class="result-summary-subrow season-group-end">';
        for (var r2 = 0; r2 < maxRaces; r2 += 1) {
          var race2 = races[r2];
          html += cellHtml(season.year, race2, race2 ? race2.worst : null);
        }
        html += '</tr>';
      } else {
        html += '<tr class="season-group-start season-group-end"><th class="season-col">' + esc(season.year) + '</th>';
        for (var r3 = 0; r3 < maxRaces; r3 += 1) {
          var race3 = races[r3];
          html += cellHtml(season.year, race3, race3);
        }
        html += '</tr>';
      }
      html += '<tr class="season-gap-row" aria-hidden="true"><td colspan="' + (maxRaces + 1) + '"></td></tr>';
    });
    html += '</tbody></table></div>';
    target.innerHTML = html;
  }

  function readData(ids) {
    for (var i = 0; i < ids.length; i += 1) {
      var el = document.getElementById(ids[i]);
      if (!el) { continue; }
      try { return JSON.parse(el.textContent || 'null'); } catch (error) { return null; }
    }
    return null;
  }

  function initTypeToggle() {
    var typeEl = document.getElementById('driver-results-type');
    var driverField = document.getElementById('driver-results-driver-field');
    var teamField = document.getElementById('driver-results-team-field');
    var driverHidden = document.getElementById('driver-results-driver');
    var driverQuery = document.getElementById('driver-results-q');
    var teamHidden = document.getElementById('driver-results-team');
    var teamQuery = document.getElementById('driver-results-team-q');
    if (!typeEl) { return; }
    function apply() {
      var isTeam = typeEl.value === 'team';
      if (driverField) { driverField.style.display = isTeam ? 'none' : ''; }
      if (teamField) { teamField.style.display = isTeam ? '' : 'none'; }
      if (isTeam) {
        if (driverHidden) { driverHidden.value = ''; }
        if (driverQuery) { driverQuery.value = ''; }
      } else {
        if (teamHidden) { teamHidden.value = ''; }
        if (teamQuery) { teamQuery.value = ''; }
      }
    }
    typeEl.addEventListener('change', apply);
    apply();
  }

  function init() {
    var targets = [
      { target: 'driver-results-chart', data: ['driver-results-data'] },
      { target: 'driver-result-summary-chart', data: ['driver-result-summary-data'] }
    ];
    targets.forEach(function (item) {
      var target = document.getElementById(item.target);
      if (!target) { return; }
      render(target, readData(item.data));
    });
    initTypeToggle();
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); }
  else { init(); }
  window.F1DriverResults = { render: render, init: init };
})();

/* Dual-thumb season range slider. */
(function () {
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function initYearRange(root) {
    if (!root) { return; }
    var min = parseInt(root.dataset.min, 10);
    var max = parseInt(root.dataset.max, 10);
    if (!isFinite(min) || !isFinite(max)) { return; }
    var state = root._f1YearRange;
    if (state) {
      state.min = min;
      state.max = max;
      state.sync();
      return;
    }

    var fromRange = root.querySelector('[data-range="from"]');
    var toRange = root.querySelector('[data-range="to"]');
    var fromInput = document.getElementById(root.dataset.fromInput);
    var toInput = document.getElementById(root.dataset.toInput);
    var label = (root.closest('.field') || root).querySelector('[data-range-label]');
    var fill = root.querySelector('.year-range-fill');
    if (!fromRange || !toRange || !fromInput || !toInput) { return; }

    state = { min: min, max: max };
    root._f1YearRange = state;
    root.dataset.yearRangeReady = '1';

    function values() {
      var from = clamp(parseInt(fromInput.value, 10) || state.min, state.min, state.max);
      var to = clamp(parseInt(toInput.value, 10) || state.max, state.min, state.max);
      if (from > to) { from = to; }
      return { from: from, to: to };
    }

    function paint(from, to) {
      var span = Math.max(1, state.max - state.min);
      var left = ((from - state.min) / span) * 100;
      var right = ((to - state.min) / span) * 100;
      if (fill) {
        fill.style.left = left + '%';
        fill.style.width = Math.max(0, right - left) + '%';
      }
      if (label) {
        label.textContent = from + ' – ' + to;
      }
    }

    function sync() {
      var v = values();
      fromRange.min = String(state.min); fromRange.max = String(state.max); fromRange.value = String(v.from);
      toRange.min = String(state.min); toRange.max = String(state.max); toRange.value = String(v.to);
      paint(v.from, v.to);
    }
    state.sync = sync;

    function commit(from, to, source) {
      from = clamp(parseInt(from, 10) || state.min, state.min, state.max);
      to = clamp(parseInt(to, 10) || state.max, state.min, state.max);
      if (source === 'from' && from > to) { to = from; }
      if (source === 'to' && to < from) { from = to; }
      var changed = false;
      if (String(from) !== fromInput.value) {
        fromInput.value = String(from);
        fromInput.dispatchEvent(new Event('change', { bubbles: true }));
        changed = true;
      } else {
        fromInput.value = String(from);
      }
      if (String(to) !== toInput.value) {
        toInput.value = String(to);
        toInput.dispatchEvent(new Event('change', { bubbles: true }));
        changed = true;
      } else {
        toInput.value = String(to);
      }
      sync();

      // Django ajax-main forms (the heatmap) do not re-run inline scripts after
      // a swap, so submit from here to keep the range control live.
      var form = fromInput.form || toInput.form;
      var isStatic = Boolean(window.F1_PAGE) || Boolean(document.querySelector('script[data-f1-static]'));
      if (changed && form && form.hasAttribute('data-ajax-main') && !isStatic) {
        setTimeout(function () {
          if (form.requestSubmit) { form.requestSubmit(); }
          else { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }
        }, 0);
      }
    }

    fromRange.addEventListener('input', function () { paint(parseInt(fromRange.value, 10), Math.max(parseInt(fromRange.value, 10), parseInt(toRange.value, 10))); if (label) { label.textContent = fromRange.value + ' – ' + Math.max(parseInt(fromRange.value, 10), parseInt(toRange.value, 10)); } });
    toRange.addEventListener('input', function () { paint(Math.min(parseInt(fromRange.value, 10), parseInt(toRange.value, 10)), parseInt(toRange.value, 10)); if (label) { label.textContent = Math.min(parseInt(fromRange.value, 10), parseInt(toRange.value, 10)) + ' – ' + toRange.value; } });
    fromRange.addEventListener('change', function () { commit(fromRange.value, toRange.value, 'from'); });
    toRange.addEventListener('change', function () { commit(fromRange.value, toRange.value, 'to'); });

    // When hidden inputs are changed programmatically (static-app, ajax swap),
    // keep the visible slider in sync.
    fromInput.addEventListener('year-range-sync', sync);
    toInput.addEventListener('year-range-sync', sync);

    sync();
  }

  function initAll() {
    document.querySelectorAll('[data-year-range]').forEach(initYearRange);
  }

  window.F1YearRange = { init: initAll, sync: function (root) {
    if (!root) { initAll(); return; }
    var el = typeof root === 'string' ? document.querySelector(root) : root;
    if (el) {
      var from = document.getElementById(el.dataset.fromInput);
      var to = document.getElementById(el.dataset.toInput);
      if (from) { from.dispatchEvent(new Event('year-range-sync')); }
      if (to) { to.dispatchEvent(new Event('year-range-sync')); }
    }
  }};

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();

/* Heatmap cells open the matching Results query in a new tab. */
(function () {
  function resultsUrlForCell(cell) {
    var form = document.getElementById('heatmap-form');
    var params = new URLSearchParams();
    if (form) {
      new FormData(form).forEach(function (value, key) {
        if (value !== null && value !== '') {
          params.append(key, value);
        }
      });
    }
    var grid = cell.getAttribute('data-heat-grid') || '';
    var finish = cell.getAttribute('data-heat-finish') || '';
    params.delete('grid');
    params.delete('grid_bucket');
    params.delete('position');
    params.delete('page');
    if (grid === '21+') {
      params.set('grid_bucket', '21+');
    } else if (grid) {
      params.set('grid', grid);
    }
    if (finish === '21+') {
      params.set('position', '21+');
    } else if (finish) {
      params.set('position', finish);
    }
    var query = params.toString();
    var base = (window.F1_BASE || '').replace(/\/+$/, '');
    return base + '/results/' + (query ? '?' + query : '');
  }

  function openCell(cell) {
    if (!cell || cell.getAttribute('data-heat-count') === '0') {
      return;
    }
    window.open(resultsUrlForCell(cell), '_blank', 'noopener');
  }

  document.addEventListener('click', function (event) {
    var cell = event.target.closest('[data-heat-grid]');
    if (!cell) {
      return;
    }
    event.preventDefault();
    openCell(cell);
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }
    var cell = event.target.closest('[data-heat-grid]');
    if (!cell) {
      return;
    }
    event.preventDefault();
    openCell(cell);
  });
})();

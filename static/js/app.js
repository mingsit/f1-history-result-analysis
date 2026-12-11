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
    options.plugins.tooltip.callbacks = {
      label: function (context) {
        return ' ' + context.dataset.label + ': ' + numberFormat.format(context.parsed.y) + ' pts';
      },
    };
    options.interaction = { mode: 'nearest', axis: 'x', intersect: false };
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

  function movingAverageSeries(driver, mode, size, labels) {
    var values = driver[mode] || [];
    var years = driver.years || [];
    var windowSize = Math.max(1, parseInt(size, 10) || 1);
    var result = [];
    var windowValues = [];
    var total = 0;
    var index = 0;
    var firstYear = years.length ? years[0] : null;
    var lastYear = years.length ? years[years.length - 1] : null;
    labels.forEach(function (year) {
      var raced = false;
      while (index < years.length && years[index] === year) {
        var value = Number(values[index]) || 0;
        windowValues.push(value);
        total += value;
        if (windowValues.length > windowSize) {
          total -= windowValues.shift();
        }
        index += 1;
        raced = true;
      }
      var insideCareer = firstYear !== null && year >= firstYear && year <= lastYear;
      if (raced && windowValues.length) {
        result.push(Math.round((total / windowValues.length) * 1000) / 1000);
      } else if (insideCareer) {
        // A sit-out season between two active seasons counts as zero so a
        // returning driver (e.g. Schumacher 2007-2009) keeps a continuous line.
        result.push(0);
      } else {
        // Outside the driver's career the line starts/ends at their first and
        // last season instead of trailing zeros across the whole range.
        result.push(null);
      }
    });
    return result;
  }

  function trendHidden() {
    if (!window.F1TrendHidden) { window.F1TrendHidden = Object.create(null); }
    return window.F1TrendHidden;
  }

  var trendDriverList = [];
  var trendRedraw = null;

  function allTrendHidden(drivers) {
    var hidden = trendHidden();
    return drivers.length > 0 && drivers.every(function (driver) {
      return Boolean(hidden[driver.key]);
    });
  }

  function syncTrendToggleAll() {
    var button = document.getElementById('trend-toggle-all');
    if (!button) { return; }
    var allHidden = allTrendHidden(trendDriverList);
    button.textContent = allHidden ? 'Show all' : 'Hide all';
    button.setAttribute('aria-pressed', allHidden ? 'true' : 'false');
  }

  // Solid lines by default. A driver only becomes dotted when another driver
  // shares its colour, raced in an overlapping period and has a higher peak,
  // so same-colour lines that can collide stay distinguishable.
  function assignTrendLineStyles(drivers, mode, size, labels) {
    var info = drivers.map(function (driver) {
      var values = movingAverageSeries(driver, mode, size, labels);
      var peak = 0;
      values.forEach(function (value) {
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
    var hidden = trendHidden();
    container.innerHTML = '';
    drivers.forEach(function (driver) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'trend-chip' +
        (hidden[driver.key] ? ' off' : '') +
        (driver.dash && driver.dash.length ? ' dotted' : '');
      chip.setAttribute('aria-pressed', hidden[driver.key] ? 'false' : 'true');
      chip.style.setProperty('--chip-color', driver.color);
      var dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = driver.color;
      chip.appendChild(dot);
      chip.appendChild(document.createTextNode(driver.name));
      chip.addEventListener('click', function () {
        if (hidden[driver.key]) {
          delete hidden[driver.key];
        } else {
          hidden[driver.key] = true;
        }
        redraw();
      });
      container.appendChild(chip);
    });

    var toggle = document.getElementById('trend-toggle-all');
    if (toggle && toggle.dataset.bound !== '1') {
      toggle.dataset.bound = '1';
      toggle.addEventListener('click', function () {
        var currentlyAllHidden = allTrendHidden(trendDriverList);
        var state = trendHidden();
        trendDriverList.forEach(function (driver) {
          if (currentlyAllHidden) {
            delete state[driver.key];
          } else {
            state[driver.key] = true;
          }
        });
        // Use the latest redraw so the toggle always redraws the chart that is
        // currently on the page, not the one captured when it was first bound.
        if (trendRedraw) { trendRedraw(); }
      });
    }
    syncTrendToggleAll();
  }

  function renderTrendLine(canvasId, data, windowSize, chipsId) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) { return; }
    var drivers = data.drivers || [];
    if (!drivers.length) { return; }

    var existing = Chart.getChart(canvas);
    if (existing) { existing.destroy(); }

    var requested = parseInt(windowSize, 10);
    if (!requested || requested < 1) { requested = 1; }
    if (requested > 200) { requested = 200; }

    var hidden = trendHidden();
    var mode = data.mode || 'win';
    var percent = mode === 'win' || mode === 'podium';
    var noun = { win: 'wins', podium: 'podiums', point: 'points' }[mode] || 'results';
    var trendNumberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
    assignTrendLineStyles(drivers, mode, requested, data.labels || []);
    var datasets = drivers.map(function (driver) {
      var values = movingAverageSeries(driver, mode, requested, data.labels || []);
      if (percent) {
        // Wins/podiums are shown as percentages (0-100) so the axis reads 0%-100%.
        values = values.map(function (value) {
          return value === null ? null : Math.round(value * 1000) / 10;
        });
      }
      return {
        label: driver.name,
        data: values,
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
        hidden: Boolean(hidden[driver.key]),
      };
    });

    var options = baseOptions();
    options.interaction = { mode: 'index', axis: 'x', intersect: false };
    options.plugins.legend = { display: false };
    options.plugins.tooltip.callbacks = {
      title: function (items) {
        return items.length ? items[0].label + ' season' : '';
      },
      label: function (context) {
        var value = trendNumberFormat.format(context.parsed.y);
        var amount = percent ? value + '% ' + noun : value + ' ' + noun;
        return ' Average ' + amount + ' across previous ' +
          requested + (requested === 1 ? ' race' : ' races');
      },
    };
    var yTicks = { color: '#646d82' };
    if (percent) {
      yTicks.callback = function (value) { return value + '%'; };
    }
    options.scales = {
      x: {
        grid: { color: 'rgba(255, 255, 255, 0.04)' },
        ticks: { color: '#646d82', maxTicksLimit: 12 },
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
      data: { labels: data.labels, datasets: datasets },
      options: options,
    });

    if (chipsId) {
      renderTrendChips(chipsId, drivers, function () {
        renderTrendLine(canvasId, data, windowSize, chipsId);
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

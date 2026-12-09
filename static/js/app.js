/* Shared Chart.js helpers for all pages. */

/* Driver picker: only suggest names once the user has typed 3+ characters. */
(function () {
  function normalize(value) {
    return (value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ø/gi, 'o')
      .replace(/æ/gi, 'ae')
      .replace(/ß/g, 'ss')
      .replace(/ł/gi, 'l')
      .toLowerCase()
      .trim();
  }

  function attach(input) {
    var list = document.getElementById(input.getAttribute('list'));
    var dataId = input.getAttribute('data-driver-picker') || input.getAttribute('data-filter-picker');
    var dataElement = dataId ? document.getElementById(dataId) : null;
    if (!list || !dataElement) {
      return;
    }

    var names;
    try {
      names = JSON.parse(dataElement.textContent);
    } catch (error) {
      return;
    }
    var indexed = names.map(function (name) {
      return { name: name, key: normalize(name) };
    });
    var previousQuery = null;

    input.addEventListener('input', function () {
      var query = normalize(input.value);
      if (query === previousQuery) {
        return;
      }
      previousQuery = query;
      while (list.firstChild) {
        list.removeChild(list.firstChild);
      }
      if (query.length < 3) {
        return;
      }
      var added = 0;
      for (var index = 0; index < indexed.length && added < 50; index += 1) {
        if (indexed[index].key.indexOf(query) !== -1) {
          var option = document.createElement('option');
          option.value = indexed[index].name;
          list.appendChild(option);
          added += 1;
        }
      }
    });
  }

  function init() {
    var inputs = document.querySelectorAll('[data-driver-picker], [data-filter-picker]');
    for (var index = 0; index < inputs.length; index += 1) {
      attach(inputs[index]);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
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

  function renderSeasonCombo(canvasId, data) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) { return; }

    var existing = Chart.getChart(canvas);
    if (existing) { existing.destroy(); }

    var podiums = data.podiums || [];
    var extraPodiums = data.wins.map(function (wins, index) {
      return Math.max(0, (podiums[index] || 0) - (wins || 0));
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
        var suffix = ' pts';
        if (context.dataset.label === 'Wins') {
          suffix = ' wins';
        } else if (context.dataset.label === 'Other podiums') {
          suffix = ' podiums';
        }
        return ' ' + context.dataset.label + ': ' + numberFormat.format(context.parsed.y) + suffix;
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
        suggestedMax: Math.max.apply(null, podiums.concat([1])) + 1,
        grid: { color: 'rgba(255, 255, 255, 0.055)' },
        ticks: { color: '#ffd166', precision: 0 },
        border: { display: false },
        title: { display: true, text: 'Wins & podiums', color: '#ffd166', font: { size: 10.5 } },
      },
      y1: {
        beginAtZero: true,
        position: 'right',
        grid: { display: false },
        ticks: { color: '#8ec5ff' },
        border: { display: false },
        title: { display: true, text: 'Points', color: '#8ec5ff', font: { size: 10.5 } },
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
            data: data.wins,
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
            data: data.points,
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
    seasonCombo: renderSeasonCombo,
  };
})();

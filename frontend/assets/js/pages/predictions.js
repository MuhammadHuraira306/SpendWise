(function () {
  const { escapeHtml, formatRs, formatMonthLabel, formatMonthShort, CATEGORY_COLORS } = window.SW_FMT;
  const C = window.SW_CHARTS;

  let mode = 'last3';
  let excludeLatest = true;
  let pieMode = 'pie';
  let cachedData = null;
  let predReqId = 0;

  function buildForecastSvg(data) {
    C.ensureTooltip();
    const history = (data.history || []).slice(-5);
    const maxVal = Math.max.apply(null, history.map(function (m) { return m.totalExpenses; }).concat([data.predictedTotal, data.budgetCeiling || 0, 10000]));
    const yMax = Math.ceil(maxVal / 25000) * 25000;
    const toY = function (v) { return 180 - (v / yMax) * 150; };
    const xStart = 64, xEnd = 496;
    const totalPts = history.length + 1;
    const step = totalPts > 1 ? (xEnd - xStart) / (totalPts - 1) : 0;

    let grid = '';
    [0, 0.33, 0.66, 1].forEach(function (t) {
      const val = yMax * t;
      const y = toY(val).toFixed(1);
      grid += '<line x1="48" y1="' + y + '" x2="530" y2="' + y + '" stroke="#E4E0D6" stroke-width="1" stroke-dasharray="3 3"/>';
      grid += '<text x="42" y="' + (Number(y) + 4) + '" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="end">' + (val >= 1000 ? Math.round(val / 1000) + 'k' : Math.round(val)) + '</text>';
    });

    if (data.budgetCeiling > 0) {
      const by = toY(data.budgetCeiling).toFixed(1);
      grid += '<line x1="48" y1="' + by + '" x2="530" y2="' + by + '" stroke="#B45309" stroke-width="1.25" stroke-dasharray="4 3"/>';
      grid += '<text x="526" y="' + (Number(by) - 5) + '" fill="#78350F" font-family="DM Sans, sans-serif" font-size="10" font-weight="500" text-anchor="end">Budget Ceiling: ' + formatRs(data.budgetCeiling) + '</text>';
    }

    const histPts = history.map(function (m, i) { return { x: xStart + step * i, y: toY(m.totalExpenses), label: formatMonthShort(m.month), full: formatMonthLabel(m.month, true), val: m.totalExpenses }; });
    const fp = { x: xStart + step * history.length, y: toY(data.predictedTotal), label: formatMonthShort(data.targetMonth) + ' (Est.)', full: formatMonthLabel(data.targetMonth, true) + ' (Forecast)', val: data.predictedTotal };

    let body = '';
    if (histPts.length > 1) {
      body += '<polyline fill="none" stroke="#005A52" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="' + histPts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ') + '"/>';
    }
    if (histPts.length > 0) {
      const last = histPts[histPts.length - 1];
      body += '<line x1="' + last.x.toFixed(1) + '" y1="' + last.y.toFixed(1) + '" x2="' + fp.x.toFixed(1) + '" y2="' + fp.y.toFixed(1) + '" stroke="#2563EB" stroke-width="2.5" stroke-dasharray="6 4"/>';
    }
    histPts.forEach(function (p) {
      body += '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(p.full + '||Actual Expenses: ' + formatRs(p.val)) + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4.5" fill="#FFFFFF" stroke="#005A52" stroke-width="2"/>';
      body += '<text x="' + p.x.toFixed(1) + '" y="204" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="middle">' + escapeHtml(p.label) + '</text>';
    });
    const fpLbl = fp.val >= 1000 ? (fp.val / 1000).toFixed(1) + 'k' : String(Math.round(fp.val));
    body += '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(fp.full + '||Predicted: ' + formatRs(fp.val)) + '" cx="' + fp.x.toFixed(1) + '" cy="' + fp.y.toFixed(1) + '" r="5.5" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.5"/>';
    body += '<text x="' + fp.x.toFixed(1) + '" y="' + (fp.y - 11).toFixed(1) + '" fill="#2563EB" font-family="DM Sans, sans-serif" font-size="10" font-weight="600" text-anchor="middle">' + fpLbl + '</text>';
    body += '<text x="' + fp.x.toFixed(1) + '" y="204" fill="#2563EB" font-family="DM Sans, sans-serif" font-size="11" font-weight="600" text-anchor="middle">' + escapeHtml(fp.label) + '</text>';

    return '<svg viewBox="0 0 560 220" class="w-full h-auto" role="img" aria-label="Historical spending trend with forecast">' + grid + body + '</svg>';
  }

  function render() {
    const data = cachedData;
    if (!data) return;

    const pop = document.getElementById('pred-populated') || document.querySelector('main');
    const emptyEl = document.getElementById('pred-empty');
    if (emptyEl) emptyEl.hidden = true;
    if (!pop) return;
    pop.hidden = false;

    const headerSub = document.querySelector('header p');
    if (headerSub) {
      headerSub.textContent = data.available
        ? 'Estimated forecast for ' + formatMonthLabel(data.targetMonth, true) + ' based on your historical records'
        : 'Estimate next month’s spending from your historical records';
    }

    const latestMonth = (data.history && data.history.length > 0) ? data.history[data.history.length - 1].month : null;
    const controls =
      '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">' +
        '<div class="flex flex-wrap items-center gap-4">' +
          '<div class="sw-seg-group">' +
            '<button type="button" id="sw-p-last3" class="sw-seg-btn ' + (mode === 'last3' ? 'is-active' : '') + '">Last 3 months</button>' +
            '<button type="button" id="sw-p-all" class="sw-seg-btn ' + (mode === 'all' ? 'is-active' : '') + '">All months (' + data.totalHistoryMonths + ')</button>' +
          '</div>' +
          (latestMonth ? '<label class="inline-flex items-center gap-2 cursor-pointer text-body-sm text-light-on-surface"><input id="sw-p-excl" type="checkbox"' + (excludeLatest ? ' checked' : '') + ' class="rounded border-light-outline text-light-primary"><span>Exclude latest month (' + formatMonthLabel(latestMonth, true) + ')</span></label>' : '') +
        '</div>' +
        '<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-light-surface-container-low text-light-on-surface-variant text-body-sm"><i data-lucide="info" class="w-4 h-4 shrink-0"></i>Historical average model</span>' +
      '</section>';

    let body = '';
    if (!data.available) {
      body =
        '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-10 text-center flex flex-col items-center gap-3">' +
          '<div class="w-48 h-32 rounded border border-light-outline-variant overflow-hidden bg-light-surface-container-low"><img src="assets/images/image_1.png" alt="Insufficient data" class="w-full h-full object-cover"></div>' +
          '<h2 class="font-headline text-headline-sm text-light-on-surface">Insufficient historical data for predictions</h2>' +
          '<p class="text-body-sm text-light-on-surface-variant max-w-md">' + escapeHtml(data.reason) + ' ' + (latestMonth && excludeLatest ? 'Uncheck "Exclude latest month" above to estimate from your available month.' : '') + '</p>' +
        '</section>';
    } else {
      const catList = data.predictedByCategory || [];
      const barItems = catList.map(function (c) {
        return { label: c.name.slice(0, 6), name: c.name, predicted: c.predicted, limit: c.limit, exceeds: c.exceedsLimit };
      });
      const pieItems = catList.map(function (c) {
        return { index: c.index, name: c.name, value: c.predicted, color: CATEGORY_COLORS[c.index] };
      });

      const catRows = catList.map(function (c) {
        return (
          '<div class="flex items-center justify-between gap-3 pb-3 border-b border-light-outline-variant/60 last:border-b-0 last:pb-0">' +
            '<div class="flex items-center gap-2.5 min-w-0">' +
              '<span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:' + CATEGORY_COLORS[c.index] + '"></span>' +
              '<div class="min-w-0"><p class="text-body-md font-medium text-light-on-surface truncate">' + escapeHtml(c.name) + '</p>' +
              '<p class="text-body-sm tabular-nums ' + (c.exceedsLimit ? 'text-expense font-medium' : 'text-light-on-surface-variant') + '">' + (c.limit > 0 ? (c.exceedsLimit ? 'Above limit of ' + formatRs(c.limit) : 'Limit: ' + formatRs(c.limit)) : 'No limit set') + '</p></div>' +
            '</div>' +
            '<span class="text-body-md font-semibold tabular-nums ' + (c.exceedsLimit ? 'text-expense' : 'text-light-on-surface') + '">' + formatRs(c.predicted) + '</span>' +
          '</div>'
        );
      }).join('');

      const lowBanner = data.lowConfidence
        ? '<div class="px-4 py-3 rounded-lg bg-warning-container text-on-warning-container border border-warning/30 text-body-sm">Note: only one complete month of data is available, so this prediction has low confidence.</div>'
        : '';

      const firstUsed = data.monthsUsed[0].month;
      const lastUsed = data.monthsUsed[data.monthsUsed.length - 1].month;

      body = lowBanner +
        '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant border-t-[3px] border-t-light-primary rounded-lg p-6 md:p-8">' +
          '<div class="flex flex-col md:flex-row md:items-center gap-6">' +
            (data.budgetCeiling > 0
              ? '<div class="flex items-center justify-center md:pr-2">' +
                  C.buildRadialGauge((data.predictedTotal / data.budgetCeiling) * 100, { label: 'vs Limit', size: 96 }) +
                '</div>'
              : '') +
            '<div class="flex-1 grid grid-cols-1 md:grid-cols-3 gap-6 items-end">' +
              '<div><p class="text-label-md uppercase tracking-wider text-light-on-surface-variant">Predicted Expenses · ' + formatMonthLabel(data.targetMonth) + '</p><p class="font-display text-display-lg text-light-primary mt-1 tabular-nums">' + formatRs(data.predictedTotal) + '</p><p class="text-body-sm text-light-on-surface-variant mt-1">Based on ' + data.monthsUsed.length + ' month(s): ' + formatMonthLabel(firstUsed) + (data.monthsUsed.length > 1 ? ' – ' + formatMonthLabel(lastUsed) : '') + '</p></div>' +
              '<div class="md:border-l md:border-light-outline-variant md:pl-6"><p class="text-label-md text-light-on-surface-variant">Current Net Balance</p><p class="font-display text-headline-md mt-1 tabular-nums ' + (data.currentBalance < 0 ? 'text-expense' : 'text-light-on-surface') + '">' + formatRs(data.currentBalance) + '</p><p class="text-body-sm mt-0.5 ' + (data.exceedsBalance ? 'text-expense' : 'text-income') + '">' + (data.exceedsBalance ? 'Warning: predicted spending exceeds balance!' : 'Balance covers predicted spending') + '</p></div>' +
              '<div class="md:border-l md:border-light-outline-variant md:pl-6"><p class="text-label-md text-light-on-surface-variant">Avg Monthly Income</p><p class="font-display text-headline-md text-income mt-1 tabular-nums">' + formatRs(data.predictedIncome) + '</p><p class="text-body-sm text-light-on-surface-variant mt-0.5">Expected surplus: ' + formatRs(data.expectedRemainingBalance) + '</p></div>' +
            '</div>' +
          '</div>' +
        '</section>' +
        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4"><header class="pb-3 border-b border-light-outline-variant"><h2 class="font-headline text-headline-sm text-light-on-surface">Historical Spending &amp; Forecast Line</h2><p class="text-body-sm text-light-on-surface-variant">Actual monthly expenses (solid) vs estimate (dashed)</p></header>' + buildForecastSvg(data) + '</article>' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col justify-between gap-4">' +
            '<header class="flex items-center justify-between gap-2 pb-3 border-b border-light-outline-variant"><div><h2 class="font-headline text-headline-sm text-light-on-surface">Forecast Share</h2><p class="text-body-sm text-light-on-surface-variant">Expected mix by category</p></div><div class="sw-seg-group"><button type="button" data-pred-pie="pie" class="sw-seg-btn ' + (pieMode === 'pie' ? 'is-active' : '') + '">Pie</button><button type="button" data-pred-pie="donut" class="sw-seg-btn ' + (pieMode === 'donut' ? 'is-active' : '') + '">Donut</button></div></header>' +
            C.buildPieChart(pieItems, { mode: pieMode, centerLabel: 'Forecast', size: 205 }) +
          '</article>' +
        '</section>' +
        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">' +
            '<header class="pb-3 border-b border-light-outline-variant"><h2 class="font-headline text-headline-sm text-light-on-surface">Predicted vs Budget Limit (Bar Chart)</h2><p class="text-body-sm text-light-on-surface-variant">Blue/red shows projected spend vs grey budget limit</p></header>' +
            C.buildGroupedBarChart(barItems, {
              firstKey: 'limit',
              secondKey: 'predicted',
              firstLabel: 'Budget Limit',
              secondLabel: 'Predicted Spend',
              firstColor: '#CBD5E1',
              secondColor: function (item) { return item.exceeds ? '#C23B38' : '#2563EB'; },
              labelFn: function (item) { return item.label; },
              titleFn: function (item) { return item.name; },
            }) +
          '</article>' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4"><header class="pb-3 border-b border-light-outline-variant"><h2 class="font-headline text-headline-sm text-light-on-surface">Predicted Breakdown</h2><p class="text-body-sm text-light-on-surface-variant">Exact monthly estimates in PKR</p></header><div class="flex flex-col gap-3.5">' + catRows + '</div></article>' +
        '</section>' +
        '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">' +
          '<header class="pb-3 border-b border-light-outline-variant">' +
            '<h2 class="font-headline text-headline-sm text-light-on-surface">Historical Monthly Expenses by Category</h2>' +
            '<p class="text-body-sm text-light-on-surface-variant">Recent 6 months contributing to your spending forecast</p>' +
          '</header>' +
          C.buildStackedCategoryBarChart((data.history || []).slice(-6)) +
        '</section>';
    }

    pop.innerHTML = '<div class="flex flex-col gap-gutter-lg sw-animate-in">' + controls + body + '</div>';
    document.getElementById('sw-p-last3').onclick = function () {
      mode = 'last3';
      loadPredictions().catch(function (err) { window.SW_UI.showToast('error', 'Failed to update forecast', err.message); });
    };
    document.getElementById('sw-p-all').onclick = function () {
      mode = 'all';
      loadPredictions().catch(function (err) { window.SW_UI.showToast('error', 'Failed to update forecast', err.message); });
    };
    const chk = document.getElementById('sw-p-excl');
    if (chk) {
      chk.onchange = function () {
        excludeLatest = chk.checked;
        loadPredictions().catch(function (err) { window.SW_UI.showToast('error', 'Failed to update forecast', err.message); });
      };
    }
    pop.querySelectorAll('[data-pred-pie]').forEach(function (b) {
      b.onclick = function () { pieMode = b.getAttribute('data-pred-pie'); render(); };
    });
    window.SW_UI.refreshIcons();
    window.SW_UI.markReady();
  }

  async function loadPredictions() {
    const id = ++predReqId;
    const reqMode = mode;
    const reqExcl = excludeLatest;
    const pop = document.getElementById('pred-populated') || document.querySelector('main');
    if (pop && cachedData) pop.classList.add('sw-is-refreshing');
    try {
      const data = await window.SW_API.get('/api/predictions?mode=' + encodeURIComponent(reqMode) + '&excludeLatest=' + encodeURIComponent(reqExcl));
      if (id !== predReqId) return;
      cachedData = data;
      render();
    } finally {
      if (id === predReqId && pop) pop.classList.remove('sw-is-refreshing');
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    document.querySelectorAll('header button').forEach(function (b) {
      if ((b.textContent || '').includes('Toggle Insufficient')) {
        b.removeAttribute('onclick');
        b.hidden = true;
      }
    });
    try {
      await loadPredictions();
    } catch (err) {
      window.SW_UI.showLoadError('Failed to load predictions', err.message);
      window.SW_UI.showToast('error', 'Failed to load predictions', err.message);
    } finally {
      window.SW_UI.markReady();
    }
  });
})();

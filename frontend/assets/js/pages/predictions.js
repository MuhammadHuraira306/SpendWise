(function () {
  const { escapeHtml, formatRs, formatMonthLabel, formatMonthShort, CATEGORY_COLORS, CATEGORY_ICONS } = window.SW_FMT;
  const C = window.SW_CHARTS;

  let mode = 'last3';
  let excludeLatest = null;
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

    const gridCol = 'rgb(var(--sw-c-outline-variant))';
    const axisCol = 'rgb(var(--sw-c-on-surface-variant))';
    const primCol = 'rgb(var(--sw-c-primary))';
    const warnCol = 'rgb(var(--sw-c-warning))';
    const bgCol = 'rgb(var(--sw-c-surface-lowest))';
    const estCol = 'rgb(var(--sw-c-cat-transport))';

    let grid = '';
    [0, 0.33, 0.66, 1].forEach(function (t) {
      const val = yMax * t;
      const y = toY(val).toFixed(1);
      grid += '<line x1="52" y1="' + y + '" x2="530" y2="' + y + '" stroke="' + gridCol + '" stroke-width="1" stroke-dasharray="3 3"/>';
      grid += '<text x="46" y="' + (Number(y) + 4) + '" fill="' + axisCol + '" font-size="12" text-anchor="end">' + (val >= 1000 ? Math.round(val / 1000) + 'k' : Math.round(val)) + '</text>';
    });

    if (data.budgetCeiling > 0) {
      const by = toY(data.budgetCeiling).toFixed(1);
      grid += '<line x1="52" y1="' + by + '" x2="530" y2="' + by + '" stroke="' + warnCol + '" stroke-width="1.25" stroke-dasharray="4 3"/>';
      grid += '<text x="526" y="' + (Number(by) - 6) + '" fill="' + warnCol + '" font-size="12" font-weight="500" text-anchor="end">Budget: ' + formatRs(data.budgetCeiling) + '</text>';
    }

    const histPts = history.map(function (m, i) { return { x: xStart + step * i, y: toY(m.totalExpenses), label: formatMonthShort(m.month), full: formatMonthLabel(m.month, true), val: m.totalExpenses }; });
    const fp = { x: xStart + step * history.length, y: toY(data.predictedTotal), label: formatMonthShort(data.targetMonth) + ' (Est.)', full: formatMonthLabel(data.targetMonth, true) + ' (Forecast)', val: data.predictedTotal };

    let body = '';
    if (histPts.length > 1) {
      body += '<polyline fill="none" stroke="' + primCol + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="' + histPts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ') + '"/>';
    }
    if (histPts.length > 0) {
      const last = histPts[histPts.length - 1];
      body += '<line x1="' + last.x.toFixed(1) + '" y1="' + last.y.toFixed(1) + '" x2="' + fp.x.toFixed(1) + '" y2="' + fp.y.toFixed(1) + '" stroke="' + estCol + '" stroke-width="2.5" stroke-dasharray="6 4"/>';
    }
    histPts.forEach(function (p) {
      body += '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(p.full + '||Actual Expenses: ' + formatRs(p.val)) + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5" fill="' + bgCol + '" stroke="' + primCol + '" stroke-width="2"/>';
      body += '<text x="' + p.x.toFixed(1) + '" y="206" fill="' + axisCol + '" font-size="12" text-anchor="middle">' + escapeHtml(p.label) + '</text>';
    });
    const fpLbl = fp.val >= 1000 ? (fp.val / 1000).toFixed(1) + 'k' : String(Math.round(fp.val));
    body += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(fp.full + '||Predicted: ' + formatRs(fp.val)) + '" x="' + (fp.x - 5).toFixed(1) + '" y="' + (fp.y - 5).toFixed(1) + '" width="10" height="10" rx="2" fill="' + estCol + '" stroke="' + bgCol + '" stroke-width="1.5"/>';
    body += '<text x="' + fp.x.toFixed(1) + '" y="' + (fp.y - 11).toFixed(1) + '" fill="' + estCol + '" font-size="12" font-weight="600" text-anchor="middle">' + fpLbl + '</text>';
    body += '<text x="' + fp.x.toFixed(1) + '" y="206" fill="' + estCol + '" font-size="12" font-weight="600" text-anchor="middle">' + escapeHtml(fp.label) + '</text>';

    const rows = history.map(function (m) {
      return [formatMonthLabel(m.month, true), 'Actual', formatRs(m.totalExpenses)];
    }).concat([[formatMonthLabel(data.targetMonth, true), 'Forecast', formatRs(data.predictedTotal)]]);

    return '<svg viewBox="0 0 560 222" class="w-full h-auto sw-chart-svg" role="img" aria-label="Historical spending trend with forecast of ' + escapeHtml(formatRs(data.predictedTotal)) + ' for ' + escapeHtml(formatMonthLabel(data.targetMonth, true)) + '">' + grid + body + '</svg>' +
           C.buildDataTableFallback('Forecast Trend', ['Month', 'Type', 'Expenses'], rows);
  }

  function render() {
    const data = cachedData;
    if (!data) return;

    const pop = document.getElementById('pred-populated') || document.querySelector('main');
    const emptyEl = document.getElementById('pred-empty');
    if (emptyEl) emptyEl.hidden = true;
    if (!pop) return;
    pop.hidden = false;
    pop.dataset.swHasData = '1';

    const headerSub = document.querySelector('header p');
    if (headerSub) {
      headerSub.textContent = data.available
        ? 'Forecast for ' + formatMonthLabel(data.targetMonth, true) + ' (next month) using calendar-month averages'
        : 'Estimate ' + formatMonthLabel(data.targetMonth, true) + ' spending from your calendar-month history';
    }

    const latestCalMonth = (data.history && data.history.length > 0) ? data.history[data.history.length - 1].month : null;
    const isExcluded = !!data.excludeLatest;
    const isMobile = window.SW_AUTH && window.SW_AUTH.isMobileView();
    const addHref = isMobile ? 'code__add_income_expense_mobile.html' : 'code__add_income_expense_desktop.html';

    const controls =
      '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-3 min-w-0">' +
        '<div class="flex flex-wrap items-center gap-3 min-w-0 max-w-full">' +
          '<div class="sw-seg-group">' +
            '<button type="button" id="sw-p-last3" class="sw-seg-btn ' + (mode === 'last3' ? 'is-active' : '') + '">Last 3 months</button>' +
            '<button type="button" id="sw-p-all" class="sw-seg-btn ' + (mode === 'all' ? 'is-active' : '') + '">All months (' + data.totalHistoryMonths + ')</button>' +
          '</div>' +
          (latestCalMonth ? '<label class="inline-flex items-center gap-2 cursor-pointer text-body-sm text-light-on-surface"><input id="sw-p-excl" type="checkbox"' + (isExcluded ? ' checked' : '') + ' class="rounded border-light-outline text-light-primary shrink-0"><span>Exclude latest month (' + formatMonthLabel(latestCalMonth, true) + ')</span></label>' : '') +
        '</div>' +
        '<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-light-surface-container-low text-light-on-surface-variant text-body-sm"><i data-lucide="info" class="w-4 h-4 shrink-0"></i>Zero-expense months counted as Rs. 0.00</span>' +
      '</section>';

    const methodBanner =
      '<p class="text-body-sm text-light-on-surface-variant px-1">This forecast averages your spending across the selected calendar months (counting months with no expenses as Rs. 0.00) to estimate next month\'s total and category breakdown.</p>';

    let body = '';
    if (!data.available) {
      body =
        '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg">' +
          window.SW_UI.buildEmptyState({
            icon: 'trending-up',
            title: 'Not enough data to forecast yet',
            description: (data.reason || 'Record expenses in at least one month to generate a forecast.') + (latestCalMonth && isExcluded ? ' You can also uncheck "Exclude current/latest month" above.' : ''),
            href: addHref,
            actionLabel: 'Add transaction',
            actionIcon: 'plus',
          }) +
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
              '<span class="w-6 h-6 rounded inline-flex items-center justify-center shrink-0 text-white" style="background:' + CATEGORY_COLORS[c.index] + '"><i data-lucide="' + CATEGORY_ICONS[c.index] + '" class="w-3.5 h-3.5"></i></span>' +
              '<div class="min-w-0"><p class="text-body-md font-medium text-light-on-surface truncate">' + escapeHtml(c.name) + '</p>' +
              '<p class="text-body-sm tabular-nums ' + (c.exceedsLimit ? 'text-expense font-medium' : 'text-light-on-surface-variant') + '">' + (c.limit > 0 ? (c.exceedsLimit ? 'Above limit of ' + formatRs(c.limit) : 'Limit: ' + formatRs(c.limit)) : 'No limit set') + '</p></div>' +
            '</div>' +
            '<span class="text-body-md font-semibold tabular-nums text-right shrink-0 ' + (c.exceedsLimit ? 'text-expense' : 'text-light-on-surface') + '">' + formatRs(c.predicted) + '</span>' +
          '</div>'
        );
      }).join('');

      const lowBanner = data.lowConfidence
        ? '<div role="status" class="px-4 py-3 rounded-lg bg-warning-container text-on-warning-container border border-warning/40 text-body-sm flex items-start gap-2.5">' +
            '<i data-lucide="alert-triangle" class="w-4 h-4 shrink-0 mt-0.5"></i>' +
            '<span><strong>Low confidence estimate:</strong> only one calendar month is included in this average. Add more monthly history for a steadier forecast.</span>' +
          '</div>'
        : '';

      const monthChips = (data.monthsUsed || []).map(function (m) {
        return '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-primary-container text-light-on-primary-container text-label-sm tabular-nums">' +
          '<i data-lucide="calendar" class="w-3 h-3"></i>' + escapeHtml(formatMonthLabel(m.month)) +
        '</span>';
      }).join('');

      body = lowBanner +
        '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 md:p-8 flex flex-col gap-5 min-w-0">' +
          '<div class="flex flex-col md:flex-row md:items-center gap-5 md:gap-6">' +
            (data.budgetCeiling > 0
              ? '<div class="flex items-center justify-center md:pr-2">' +
                  C.buildRadialGauge((data.predictedTotal / data.budgetCeiling) * 100, { label: 'vs Limit', size: 96 }) +
                '</div>'
              : '') +
            '<div class="flex-1 grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6 items-end min-w-0">' +
              '<div class="min-w-0"><p class="text-label-md uppercase tracking-wider text-light-on-surface-variant">Predicted Expenses · ' + formatMonthLabel(data.targetMonth) + '</p><p class="font-display text-display-lg text-light-primary mt-1 tabular-nums">' + formatRs(data.predictedTotal) + '</p><p class="text-body-sm text-light-on-surface-variant mt-1">Based on ' + data.monthsUsed.length + ' calendar month' + (data.monthsUsed.length === 1 ? '' : 's') + '</p></div>' +
              '<div class="md:border-l md:border-light-outline-variant md:pl-6 min-w-0"><p class="text-label-md text-light-on-surface-variant">Current Net Balance</p><p class="font-display text-headline-md mt-1 tabular-nums ' + (data.currentBalance < 0 ? 'text-expense' : 'text-light-on-surface') + '">' + formatRs(data.currentBalance) + '</p><p class="text-body-sm mt-0.5 ' + (data.exceedsBalance ? 'text-expense' : 'text-income') + '">' + (data.exceedsBalance ? 'Warning: predicted spending exceeds balance' : 'Balance covers predicted spending') + '</p></div>' +
              '<div class="md:border-l md:border-light-outline-variant md:pl-6 min-w-0"><p class="text-label-md text-light-on-surface-variant">Avg Monthly Income</p><p class="font-display text-headline-md text-income mt-1 tabular-nums">' + formatRs(data.predictedIncome) + '</p><p class="text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">Expected surplus: ' + formatRs(data.expectedRemainingBalance) + '</p></div>' +
            '</div>' +
          '</div>' +
          '<div class="pt-4 border-t border-light-outline-variant flex flex-wrap items-center gap-2">' +
            '<span class="text-label-sm text-light-on-surface-variant mr-1">Months used:</span>' + monthChips +
          '</div>' +
        '</section>' +
        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col gap-4 min-w-0"><header class="pb-3 border-b border-light-outline-variant"><h2 class="font-headline text-headline-sm text-light-on-surface">Historical Spending &amp; Forecast Line</h2><p class="text-body-sm text-light-on-surface-variant">Actual monthly expenses (solid) vs estimate (dashed)</p></header>' + buildForecastSvg(data) + '</article>' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">' +
            '<header class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light-outline-variant"><div><h2 class="font-headline text-headline-sm text-light-on-surface">Forecast Share</h2><p class="text-body-sm text-light-on-surface-variant">Expected mix by category</p></div><div class="sw-seg-group"><button type="button" data-pred-pie="pie" class="sw-seg-btn ' + (pieMode === 'pie' ? 'is-active' : '') + '">Pie</button><button type="button" data-pred-pie="donut" class="sw-seg-btn ' + (pieMode === 'donut' ? 'is-active' : '') + '">Donut</button></div></header>' +
            C.buildPieChart(pieItems, { mode: pieMode, centerLabel: 'Forecast', size: 205 }) +
          '</article>' +
        '</section>' +
        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">' +
            '<header class="pb-3 border-b border-light-outline-variant"><h2 class="font-headline text-headline-sm text-light-on-surface">Predicted vs ' + formatMonthLabel(data.targetMonth) + ' Budget Limit</h2><p class="text-body-sm text-light-on-surface-variant">Projected spend compared with ' + formatMonthLabel(data.targetMonth) + ' budget limit</p></header>' +
            C.buildGroupedBarChart(barItems, {
              firstKey: 'limit',
              secondKey: 'predicted',
              firstLabel: 'Budget Limit',
              secondLabel: 'Predicted Spend',
              firstColor: '#94A3B8',
              secondColor: function (item) { return item.exceeds ? 'rgb(var(--sw-c-expense))' : 'rgb(var(--sw-c-cat-transport))'; },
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

    pop.innerHTML = '<div class="flex flex-col gap-gutter-lg sw-animate-in">' + controls + methodBanner + body + '</div>';
    document.getElementById('sw-p-last3').onclick = function () {
      mode = 'last3';
      loadPredictions().catch(function (err) {
        window.SW_UI.showInlineBanner('Could not update forecast', err.message, function () { loadPredictions().catch(function () {}); });
      });
    };
    document.getElementById('sw-p-all').onclick = function () {
      mode = 'all';
      loadPredictions().catch(function (err) {
        window.SW_UI.showInlineBanner('Could not update forecast', err.message, function () { loadPredictions().catch(function () {}); });
      });
    };
    const chk = document.getElementById('sw-p-excl');
    if (chk) {
      chk.onchange = function () {
        excludeLatest = chk.checked;
        loadPredictions().catch(function (err) {
          window.SW_UI.showInlineBanner('Could not update forecast', err.message, function () { loadPredictions().catch(function () {}); });
        });
      };
    }
    pop.querySelectorAll('[data-pred-pie]').forEach(function (b) {
      b.onclick = function () { pieMode = b.getAttribute('data-pred-pie'); render(); };
    });
    window.SW_UI.hideInlineBanner();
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
      let url = '/api/predictions?mode=' + encodeURIComponent(reqMode);
      if (reqExcl !== null) {
        url += '&excludeLatest=' + encodeURIComponent(reqExcl);
      }
      const data = await window.SW_API.get(url, { suppressRedirect: true });
      if (id !== predReqId) return;
      excludeLatest = !!data.excludeLatest;
      cachedData = data;
      render();
    } finally {
      if (id === predReqId && pop) pop.classList.remove('sw-is-refreshing');
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    try { window.localStorage.setItem('sw_visited_forecast', '1'); } catch (_) {}
    window.SW_UI.showSkeleton('predictions');
    window.SW_UI.markReady();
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
      window.SW_UI.showLoadError('Failed to load predictions', err.message, function () {
        loadPredictions().catch(function () {});
      });
    }
  });
})();

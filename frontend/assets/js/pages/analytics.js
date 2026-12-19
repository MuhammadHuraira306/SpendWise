(function () {
  const { escapeHtml, formatRs, formatMonthLabel, CATEGORY_COLORS } = window.SW_FMT;
  const C = window.SW_CHARTS;

  let activePeriod = 'latest';
  let activeRange = '6m';
  let pieMode = 'pie';
  let cachedSummary = null;
  let cachedCats = null;
  let cachedMonthly = null;
  let anaReqId = 0;

  function render() {
    const summary = cachedSummary;
    const cats = cachedCats;
    const monthly = cachedMonthly;
    if (!summary || !cats || !monthly) return;

    const main = document.querySelector('main');
    if (!main) return;
    main.dataset.swHasData = '1';

    const pTitle = (summary.period === 'all' ? 'All Recorded Time' : summary.period === 'last3' ? 'Last 3 Months' : formatMonthLabel(summary.period, true)) + (summary.fallbackMonth ? ' · Latest Active Month' : '');
    const pShort = summary.period === 'all' ? 'All Time' : summary.period === 'last3' ? 'Last 3M' : formatMonthLabel(summary.period);
    document.querySelectorAll('header span').forEach(function (sp) {
      if (sp.children.length === 0 && (/^[A-Z][a-z]{2}\s+\d{4}$/.test((sp.textContent || '').trim()) || sp.hasAttribute('data-sw-period-pill'))) {
        sp.setAttribute('data-sw-period-pill', '1');
        sp.textContent = pShort;
      }
    });

    const sortedCats = (cats.categories || []).slice().sort(function (a, b) { return b.amount - a.amount; });
    const pieItems = sortedCats.map(function (c) {
      return { index: c.index, name: c.name, value: c.amount, color: CATEGORY_COLORS[c.index] };
    });

    const hi = summary.highestExpense;
    const lo = summary.lowestExpense;
    const avgInc = summary.incomeCount > 0 ? summary.totalIncome / summary.incomeCount : 0;
    const avgExp = summary.expenseCount > 0 ? summary.totalExpense / summary.expenseCount : 0;
    const coverage = summary.totalExpense > 0 ? (summary.totalIncome / summary.totalExpense).toFixed(2) + '×' : '—';

    main.innerHTML =
      '<div class="flex flex-col gap-gutter-lg sw-animate-in">' +
        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">' +
          '<div class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">' +
            '<div class="flex flex-wrap items-center justify-between gap-2"><span class="text-label-md uppercase tracking-wider text-light-on-surface-variant">' + escapeHtml(pTitle) + '</span>' + (summary.totalIncome > 0 ? '<span class="text-label-sm bg-income-container text-on-income-container px-2.5 py-0.5 rounded tabular-nums">' + summary.savingsRate.toFixed(1) + '% Savings Rate</span>' : '') + '</div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end min-w-0">' +
              '<div class="min-w-0"><p class="text-label-md text-light-on-surface-variant">Remaining Balance</p><p class="font-display text-display-lg mt-1 tabular-nums ' + (summary.balance < 0 ? 'text-expense' : 'text-light-on-surface') + '">' + formatRs(summary.balance) + '</p></div>' +
              '<div class="sm:border-l sm:border-light-outline-variant sm:pl-4 min-w-0"><p class="text-label-md text-light-on-surface-variant">Total Income</p><p class="font-display text-headline-md text-income mt-1 tabular-nums">' + formatRs(summary.totalIncome) + '</p><p class="text-body-sm text-light-on-surface-variant">' + summary.incomeCount + ' entries · avg ' + formatRs(avgInc) + '</p></div>' +
              '<div class="sm:border-l sm:border-light-outline-variant sm:pl-4 min-w-0"><p class="text-label-md text-light-on-surface-variant">Total Expenses</p><p class="font-display text-headline-md text-expense mt-1 tabular-nums">' + formatRs(summary.totalExpense) + '</p><p class="text-body-sm text-light-on-surface-variant">' + summary.expenseCount + ' entries · avg ' + formatRs(avgExp) + '</p></div>' +
            '</div>' +
          '</div>' +
          '<div class="lg:col-span-5 sw-depth-card bg-light-surface-container-low border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">' +
            '<div class="flex flex-wrap items-center justify-between gap-2"><span class="text-label-md uppercase tracking-wider text-light-on-surface-variant">Single-Transaction Extremes</span><span class="text-label-sm px-2 py-0.5 rounded bg-light-surface-container-lowest border border-light-outline-variant">Coverage: ' + coverage + '</span></div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
              '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-1"><div class="flex items-center justify-between"><span class="text-label-sm text-light-on-surface-variant">Highest Expense</span><span class="w-2.5 h-2.5 rounded-full bg-expense"></span></div><p class="font-display text-headline-md text-expense tabular-nums">' + (hi ? formatRs(hi.amount) : '—') + '</p><p class="text-body-sm truncate">' + (hi ? escapeHtml(hi.description + ' · ' + hi.category) : 'No expenses') + '</p>' + (hi ? '<p class="font-mono text-mono-sm text-light-on-surface-variant">#' + hi.id + '</p>' : '') + '</div>' +
              '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-1"><div class="flex items-center justify-between"><span class="text-label-sm text-light-on-surface-variant">Lowest Expense</span><span class="w-2.5 h-2.5 rounded-full bg-cat-food"></span></div><p class="font-display text-headline-md text-light-on-surface tabular-nums">' + (lo ? formatRs(lo.amount) : '—') + '</p><p class="text-body-sm truncate">' + (lo ? escapeHtml(lo.description + ' · ' + lo.category) : 'No expenses') + '</p>' + (lo ? '<p class="font-mono text-mono-sm text-light-on-surface-variant">#' + lo.id + '</p>' : '') + '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col gap-4 min-w-0">' +
            '<header class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light-outline-variant">' +
              '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Income vs Expenses Bar Chart</h2><p class="text-body-sm text-light-on-surface-variant">Side-by-side comparison across recorded months</p></div>' +
              '<div class="sw-seg-group" role="group" aria-label="Monthly range">' +
                '<button type="button" data-ana-range="3m" class="sw-seg-btn ' + (activeRange === '3m' ? 'is-active' : '') + '">3M</button>' +
                '<button type="button" data-ana-range="6m" class="sw-seg-btn ' + (activeRange === '6m' ? 'is-active' : '') + '">6M</button>' +
                '<button type="button" data-ana-range="12m" class="sw-seg-btn ' + (activeRange === '12m' ? 'is-active' : '') + '">12M</button>' +
              '</div>' +
            '</header>' +
            C.buildGroupedBarChart(monthly.months) +
            '<div class="flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 text-label-sm text-light-on-surface-variant">' +
              '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-income"></span>Income (solid)</span>' +
              '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-expense"></span>Expenses (striped)</span>' +
            '</div>' +
          '</article>' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">' +
            '<header class="pb-3 border-b border-light-outline-variant">' +
              '<h2 class="font-headline text-headline-sm text-light-on-surface">Monthly Net Savings</h2>' +
              '<p class="text-body-sm text-light-on-surface-variant">Surplus (teal) vs deficit (red) per month</p>' +
            '</header>' +
            C.buildNetSavingsBarChart(monthly.months) +
            '<p class="text-body-sm text-light-on-surface-variant pt-2 border-t border-light-outline-variant">Income coverage ratio: <strong class="text-light-on-surface tabular-nums">' + coverage + '</strong></p>' +
          '</article>' +
        '</section>' +

        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">' +
            '<header class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light-outline-variant">' +
              '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Category Share</h2><p class="text-body-sm text-light-on-surface-variant">Interactive ' + (pieMode === 'pie' ? 'pie' : 'donut') + ' breakdown</p></div>' +
              '<div class="sw-seg-group">' +
                '<button type="button" data-ana-pie="pie" class="sw-seg-btn ' + (pieMode === 'pie' ? 'is-active' : '') + '">Pie</button>' +
                '<button type="button" data-ana-pie="donut" class="sw-seg-btn ' + (pieMode === 'donut' ? 'is-active' : '') + '">Donut</button>' +
              '</div>' +
            '</header>' +
            C.buildPieChart(pieItems, { mode: pieMode, centerLabel: 'Expenses', size: 220 }) +
            (cats.topCategory ? '<p class="pt-3 border-t border-light-outline-variant text-body-sm text-light-on-surface-variant text-center">Highest spending category: <strong class="text-light-on-surface">' + escapeHtml(cats.topCategory) + '</strong></p>' : '') +
          '</article>' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">' +
            '<div class="flex flex-col gap-4">' +
              '<header class="pb-3 border-b border-light-outline-variant"><h2 class="font-headline text-headline-sm text-light-on-surface">Category Breakdown Bar Chart</h2><p class="text-body-sm text-light-on-surface-variant">Ranked spend across all 5 categories</p></header>' +
              '<div class="flex flex-col gap-4">' + C.buildHorizontalCategoryBars(sortedCats) + '</div>' +
            '</div>' +
            '<div class="pt-3 border-t border-light-outline-variant grid grid-cols-2 sm:grid-cols-3 gap-3 text-body-sm">' +
              '<div><span class="text-light-on-surface-variant">Avg Income Entry</span><p class="font-semibold tabular-nums text-income mt-0.5">' + formatRs(avgInc) + '</p></div>' +
              '<div><span class="text-light-on-surface-variant">Avg Expense Entry</span><p class="font-semibold tabular-nums text-expense mt-0.5">' + formatRs(avgExp) + '</p></div>' +
              '<div><span class="text-light-on-surface-variant">Total Entries</span><p class="font-semibold tabular-nums text-light-on-surface mt-0.5">' + (summary.incomeCount + summary.expenseCount) + '</p></div>' +
            '</div>' +
          '</article>' +
        '</section>' +

        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col gap-4 min-w-0">' +
            '<header class="pb-3 border-b border-light-outline-variant">' +
              '<h2 class="font-headline text-headline-sm text-light-on-surface">Cumulative Balance Growth</h2>' +
              '<p class="text-body-sm text-light-on-surface-variant">Running net balance curve across recorded months</p>' +
            '</header>' +
            C.buildCumulativeBalanceChart(monthly.months) +
          '</article>' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col gap-4 min-w-0">' +
            '<header class="pb-3 border-b border-light-outline-variant">' +
              '<h2 class="font-headline text-headline-sm text-light-on-surface">Monthly Savings Rate (%)</h2>' +
              '<p class="text-body-sm text-light-on-surface-variant">Share of income retained each month</p>' +
            '</header>' +
            C.buildSavingsRateBarChart(monthly.months) +
          '</article>' +
        '</section>' +

        '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col gap-4 min-w-0">' +
          '<header class="pb-3 border-b border-light-outline-variant">' +
            '<h2 class="font-headline text-headline-sm text-light-on-surface">Stacked Category History</h2>' +
            '<p class="text-body-sm text-light-on-surface-variant">Monthly expense totals broken down across all 5 categories</p>' +
          '</header>' +
          C.buildStackedCategoryBarChart(monthly.months) +
        '</section>' +
      '</div>';

    main.querySelectorAll('[data-ana-range]').forEach(function (b) {
      b.onclick = function () {
        activeRange = b.getAttribute('data-ana-range');
        function handleRefreshError(err) {
          window.SW_UI.showInlineBanner('Could not refresh analytics', err.message, function () {
            loadAnalytics(activePeriod, activeRange).catch(handleRefreshError);
          });
        }
        loadAnalytics(activePeriod, activeRange).catch(handleRefreshError);
      };
    });
    main.querySelectorAll('[data-ana-pie]').forEach(function (b) {
      b.onclick = function () { pieMode = b.getAttribute('data-ana-pie'); render(); };
    });
    window.SW_UI.hideInlineBanner();
    window.SW_UI.refreshIcons();
    window.SW_UI.markReady();
  }

  async function loadAnalytics(period, range) {
    const id = ++anaReqId;
    const reqPeriod = period || activePeriod;
    const reqRange = range || activeRange;
    activePeriod = reqPeriod;
    activeRange = reqRange;
    const main = document.querySelector('main');
    if (main && cachedSummary) main.classList.add('sw-is-refreshing');
    try {
      const [summary, cats, monthly] = await Promise.all([
        window.SW_API.get('/api/analytics/summary?period=' + encodeURIComponent(reqPeriod), { suppressRedirect: true }),
        window.SW_API.get('/api/analytics/categories?period=' + encodeURIComponent(reqPeriod), { suppressRedirect: true }),
        window.SW_API.get('/api/analytics/monthly?range=' + encodeURIComponent(reqRange), { suppressRedirect: true }),
      ]);
      if (id !== anaReqId) return;
      cachedSummary = summary;
      cachedCats = cats;
      cachedMonthly = monthly;
      render();
    } finally {
      if (id === anaReqId && main) main.classList.remove('sw-is-refreshing');
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    window.SW_UI.showSkeleton('analytics');
    window.SW_UI.markReady();
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    const sel = document.querySelector('header select');
    if (sel) {
      sel.innerHTML = '<option value="latest">Latest Month</option><option value="last3">Last 3 Months</option><option value="all">All Recorded Time</option>';
      sel.addEventListener('change', function () {
        function handleRefreshError(err) {
          window.SW_UI.showInlineBanner('Could not refresh analytics', err.message, function () {
            loadAnalytics(sel.value, activeRange).catch(handleRefreshError);
          });
        }
        loadAnalytics(sel.value, activeRange).catch(handleRefreshError);
      });
    }
    function handleLoadError(err) {
      window.SW_UI.showLoadError('Failed to load analytics', err.message, function () {
        loadAnalytics('latest', '6m').catch(handleLoadError);
      });
    }
    try {
      await loadAnalytics('latest', '6m');
    } catch (err) {
      handleLoadError(err);
    }
  });
})();

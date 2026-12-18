(function () {
  const { escapeHtml, formatRs, formatMonthLabel, formatMonthShort, CATEGORY_COLORS } = window.SW_FMT;

  function buildBarChart(months) {
    if (!months || months.length === 0) {
      return '<div class="py-12 text-center text-body-sm text-light-on-surface-variant">Add transactions to view monthly comparisons.</div>';
    }
    const maxVal = Math.max.apply(null, months.map(function (m) { return Math.max(m.totalIncome, m.totalExpenses); }).concat([10000]));
    const yMax = Math.ceil(maxVal / 50000) * 50000;
    let grid = '';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
      const y = (208 - t * 184).toFixed(1);
      const val = yMax * t;
      grid += '<line x1="48" y1="' + y + '" x2="540" y2="' + y + '" stroke="#E4E0D6" stroke-width="1" stroke-dasharray="3 3"/>';
      grid += '<text x="42" y="' + (Number(y) + 4) + '" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="end">' + (val >= 1000 ? Math.round(val / 1000) + 'k' : Math.round(val)) + '</text>';
    });
    const slot = 492 / months.length;
    const barW = Math.min(22, slot * 0.28);
    let bars = '';
    months.forEach(function (m, i) {
      const cx = 48 + slot * i + slot / 2;
      const ih = (m.totalIncome / yMax) * 184;
      const eh = (m.totalExpenses / yMax) * 184;
      bars += '<rect x="' + (cx - barW - 2).toFixed(1) + '" y="' + (208 - ih).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(0, ih).toFixed(1) + '" rx="2" fill="#15803D"><title>' + formatMonthLabel(m.month) + ' Income: ' + formatRs(m.totalIncome) + '</title></rect>';
      bars += '<rect x="' + (cx + 2).toFixed(1) + '" y="' + (208 - eh).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(0, eh).toFixed(1) + '" rx="2" fill="#C23B38"><title>' + formatMonthLabel(m.month) + ' Expenses: ' + formatRs(m.totalExpenses) + '</title></rect>';
      bars += '<text x="' + cx.toFixed(1) + '" y="228" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="middle">' + formatMonthShort(m.month) + '</text>';
    });
    return '<svg viewBox="0 0 560 240" class="w-full h-auto" role="img" aria-label="Grouped bar chart comparing monthly income and expenses">' + grid + bars + '</svg>';
  }

  async function loadAnalytics(period) {
    const [summary, cats, monthly] = await Promise.all([
      window.SW_API.get('/api/analytics/summary?period=' + encodeURIComponent(period)),
      window.SW_API.get('/api/analytics/categories?period=' + encodeURIComponent(period)),
      window.SW_API.get('/api/analytics/monthly?range=6m'),
    ]);

    const main = document.querySelector('main');
    if (!main) return;

    const pTitle = summary.period === 'all' ? 'All Recorded Time' : summary.period === 'last3' ? 'Last 3 Months' : formatMonthLabel(summary.period, true);
    const pShort = summary.period === 'all' ? 'All Time' : summary.period === 'last3' ? 'Last 3M' : formatMonthLabel(summary.period);
    document.querySelectorAll('header span').forEach(function (sp) {
      if (sp.children.length === 0 && (/^[A-Z][a-z]{2}\s+\d{4}$/.test((sp.textContent || '').trim()) || sp.hasAttribute('data-sw-period-pill'))) {
        sp.setAttribute('data-sw-period-pill', '1');
        sp.textContent = pShort;
      }
    });
    const catRows = (cats.categories || []).slice().sort(function (a, b) { return b.amount - a.amount; }).map(function (c) {
      return (
        '<div class="flex flex-col gap-1.5">' +
          '<div class="flex items-center justify-between text-body-sm">' +
            '<span class="inline-flex items-center gap-2 font-medium text-light-on-surface"><span class="w-2.5 h-2.5 rounded-sm" style="background:' + CATEGORY_COLORS[c.index] + '"></span>' + escapeHtml(c.name) + '</span>' +
            '<span class="tabular-nums"><strong>' + formatRs(c.amount) + '</strong> <span class="text-light-on-surface-variant">(' + c.percent.toFixed(1) + '%)</span></span>' +
          '</div>' +
          '<div class="w-full h-2 rounded-full bg-light-surface-container-low overflow-hidden"><div class="h-full rounded-full" style="width:' + c.percent.toFixed(1) + '%;background:' + CATEGORY_COLORS[c.index] + '"></div></div>' +
        '</div>'
      );
    }).join('');

    const hi = summary.highestExpense;
    const lo = summary.lowestExpense;

    main.innerHTML =
      '<section class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">' +
        '<div class="lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col justify-between gap-4">' +
          '<div class="flex items-center justify-between gap-2"><span class="text-label-md uppercase tracking-wider text-light-on-surface-variant">' + escapeHtml(pTitle) + '</span>' + (summary.totalIncome > 0 ? '<span class="text-label-sm bg-income-container text-on-income-container px-2.5 py-0.5 rounded tabular-nums">' + summary.savingsRate.toFixed(1) + '% Savings Rate</span>' : '') + '</div>' +
          '<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">' +
            '<div><p class="text-label-md text-light-on-surface-variant">Remaining Balance</p><p class="font-display text-display-lg mt-1 tabular-nums ' + (summary.balance < 0 ? 'text-expense' : 'text-light-on-surface') + '">' + formatRs(summary.balance) + '</p></div>' +
            '<div class="sm:border-l sm:border-light-outline-variant sm:pl-4"><p class="text-label-md text-light-on-surface-variant">Total Income</p><p class="font-display text-headline-md text-income mt-1 tabular-nums">' + formatRs(summary.totalIncome) + '</p><p class="text-body-sm text-light-on-surface-variant">' + summary.incomeCount + ' entries</p></div>' +
            '<div class="sm:border-l sm:border-light-outline-variant sm:pl-4"><p class="text-label-md text-light-on-surface-variant">Total Expenses</p><p class="font-display text-headline-md text-expense mt-1 tabular-nums">' + formatRs(summary.totalExpense) + '</p><p class="text-body-sm text-light-on-surface-variant">' + summary.expenseCount + ' entries</p></div>' +
          '</div>' +
        '</div>' +
        '<div class="lg:col-span-5 bg-light-surface-container-low border border-light-outline-variant rounded-md p-6 flex flex-col justify-between gap-4">' +
          '<span class="text-label-md uppercase tracking-wider text-light-on-surface-variant">Single-Transaction Extremes</span>' +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
            '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded p-3.5 flex flex-col gap-1"><div class="flex items-center justify-between"><span class="text-label-sm text-light-on-surface-variant">Highest Expense</span><span class="w-2 h-2 rounded-full bg-expense"></span></div><p class="font-display text-headline-md text-expense tabular-nums">' + (hi ? formatRs(hi.amount) : '—') + '</p><p class="text-body-sm truncate">' + (hi ? escapeHtml(hi.description + ' · ' + hi.category) : 'No expenses') + '</p>' + (hi ? '<p class="font-mono text-mono-sm text-light-on-surface-variant">#' + hi.id + '</p>' : '') + '</div>' +
            '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded p-3.5 flex flex-col gap-1"><div class="flex items-center justify-between"><span class="text-label-sm text-light-on-surface-variant">Lowest Expense</span><span class="w-2 h-2 rounded-full bg-cat-food"></span></div><p class="font-display text-headline-md text-light-on-surface tabular-nums">' + (lo ? formatRs(lo.amount) : '—') + '</p><p class="text-body-sm truncate">' + (lo ? escapeHtml(lo.description + ' · ' + lo.category) : 'No expenses') + '</p>' + (lo ? '<p class="font-mono text-mono-sm text-light-on-surface-variant">#' + lo.id + '</p>' : '') + '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">' +
        '<article class="lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-4">' +
          '<header class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light-outline-variant"><div><h2 class="font-headline text-headline-sm text-light-on-surface">Monthly Financial Comparison</h2><p class="text-body-sm text-light-on-surface-variant">Income vs expenses across recent months</p></div><div class="flex items-center gap-4 text-label-sm text-light-on-surface-variant"><span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-income"></span>Income</span><span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-expense"></span>Expenses</span></div></header>' +
          buildBarChart(monthly.months) +
        '</article>' +
        '<article class="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col justify-between gap-4">' +
          '<div class="flex flex-col gap-4"><header class="pb-3 border-b border-light-outline-variant"><h2 class="font-headline text-headline-sm text-light-on-surface">Category Breakdown</h2><p class="text-body-sm text-light-on-surface-variant">Share of spending across 5 categories</p></header><div class="flex flex-col gap-3.5">' + catRows + '</div></div>' +
          (cats.topCategory ? '<p class="pt-3 border-t border-light-outline-variant text-body-sm text-light-on-surface-variant">You spend the most on <strong class="text-light-on-surface">' + escapeHtml(cats.topCategory) + '</strong>.</p>' : '') +
        '</article>' +
      '</section>';
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    const sel = document.querySelector('header select');
    if (sel) {
      sel.innerHTML = '<option value="latest">Latest Month</option><option value="last3">Last 3 Months</option><option value="all">All Recorded Time</option>';
      sel.addEventListener('change', function () {
        loadAnalytics(sel.value).catch(function (err) {
          window.SW_UI.showToast('error', 'Error', err.message);
        });
      });
    }
    try {
      await loadAnalytics('latest');
    } catch (err) {
      window.SW_UI.showToast('error', 'Failed to load analytics', err.message);
    }
  });
})();

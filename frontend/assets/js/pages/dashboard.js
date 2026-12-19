(function () {
  const { escapeHtml, formatRs, formatDateDisplay, formatMonthLabel, CATEGORY_COLORS, CATEGORY_ICONS, CATEGORY_BADGE_CLASSES } = window.SW_FMT;
  const C = window.SW_CHARTS;

  const ONBOARD_DISMISS_KEY = 'sw_onboarding_dismissed';
  let activeRange = '6m';
  let flowChartMode = 'bar';
  let mixChartMode = 'pie';
  let cachedUser = null;
  let cachedData = null;
  let dashReqId = 0;

  function renderDeltaBadge(deltaStr, isExpense) {
    if (deltaStr === null) {
      return '<span class="text-body-sm text-light-on-surface-variant">No prior month data</span>';
    }
    const n = Number(deltaStr);
    const up = n >= 0;
    const good = isExpense ? !up : up;
    const cls = good ? 'text-income' : 'text-expense';
    const icon = up ? 'arrow-up' : 'arrow-down';
    return (
      '<span class="inline-flex items-center gap-1 text-body-sm font-medium tabular-nums ' + cls + '">' +
        '<i data-lucide="' + icon + '" class="w-3.5 h-3.5"></i>' +
        Math.abs(n).toFixed(1) + '% vs prev month' +
      '</span>'
    );
  }

  function buildOnboardingCard(data, bs, addHref, budHref, predHref) {
    try {
      if (window.localStorage.getItem(ONBOARD_DISMISS_KEY) === '1') return '';
    } catch (_) {}
    let visitedForecast = false;
    try {
      visitedForecast = window.localStorage.getItem('sw_visited_forecast') === '1';
    } catch (_) {}

    const stepExpense = data.totalTransactionCount > 0;
    const stepBudget = bs.totalLimit > 0;
    const stepForecast = visitedForecast;
    const doneCount = (stepExpense ? 1 : 0) + (stepBudget ? 1 : 0) + (stepForecast ? 1 : 0);
    if (doneCount === 3) return '';

    const steps = [
      { done: stepBudget, title: 'Set a monthly budget', desc: 'Choose category limits to track spending.', href: budHref, icon: 'piggy-bank' },
      { done: stepExpense, title: 'Add your first expense', desc: 'Log an income or expense in seconds.', href: addHref, icon: 'plus-circle' },
      { done: stepForecast, title: 'View your forecast', desc: 'See next month estimated spending.', href: predHref, icon: 'trending-up' },
    ];

    return (
      '<section id="sw-onboarding-card" aria-label="Getting started checklist" class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">' +
        '<header class="flex items-start justify-between gap-3">' +
          '<div>' +
            '<h2 class="font-headline text-headline-sm text-light-on-surface">Get started with SpendWise (' + doneCount + ' of 3 done)</h2>' +
            '<p class="text-body-sm text-light-on-surface-variant mt-0.5">Complete these quick steps to unlock your full financial overview.</p>' +
          '</div>' +
          '<button type="button" id="sw-onboard-dismiss" aria-label="Dismiss checklist" class="px-2.5 py-1.5 rounded border border-light-outline-variant text-label-sm text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low min-h-[36px]">Dismiss</button>' +
        '</header>' +
        '<div class="grid grid-cols-1 md:grid-cols-3 gap-3">' +
          steps.map(function (s) {
            return (
              '<a href="' + s.href + '" class="flex items-start gap-3 p-3.5 rounded-md border transition-colors ' +
                (s.done
                  ? 'border-income/30 bg-income-container/50 text-on-income-container'
                  : 'border-light-outline-variant bg-light-surface-container-low/60 hover:border-light-primary text-light-on-surface') + '">' +
                '<span class="w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 ' +
                  (s.done ? 'bg-income text-on-income' : 'bg-light-primary-container text-light-on-primary-container') + '">' +
                  '<i data-lucide="' + (s.done ? 'check' : s.icon) + '" class="w-4 h-4"></i>' +
                '</span>' +
                '<div class="min-w-0">' +
                  '<p class="text-label-lg font-semibold ' + (s.done ? 'line-through opacity-80' : '') + '">' + escapeHtml(s.title) + '</p>' +
                  '<p class="text-body-sm text-light-on-surface-variant mt-0.5">' + escapeHtml(s.desc) + '</p>' +
                '</div>' +
              '</a>'
            );
          }).join('') +
        '</div>' +
      '</section>'
    );
  }

  function render() {
    const user = cachedUser;
    const data = cachedData;
    if (!user || !data) return;

    const isMobile = window.SW_AUTH ? window.SW_AUTH.isMobileView() : (window.innerWidth < 768);
    const headerSub = document.querySelector('header p');
    if (headerSub) {
      const fbNote = data.fallbackMonth ? ' (latest month with activity)' : '';
      headerSub.textContent = formatMonthLabel(data.activeMonth, true) + fbNote + ' financial overview · ' + data.totalTransactionCount + ' total record(s) in PKR';
    }

    const main = document.querySelector('main');
    if (!main) return;
    main.dataset.swHasData = '1';

    const deltaInc = data.prevIncome > 0 ? (((data.monthIncome - data.prevIncome) / data.prevIncome) * 100).toFixed(1) : null;
    const deltaExp = data.prevExpense > 0 ? (((data.monthExpense - data.prevExpense) / data.prevExpense) * 100).toFixed(1) : null;
    const bs = data.budgetSummary || { totalLimit: 0, totalSpent: 0, remaining: 0, utilizationPercent: 0, alertCount: 0, categories: [] };
    const barColor = bs.utilizationPercent > 100 ? 'bg-expense' : bs.utilizationPercent >= 80 ? 'bg-warning' : 'bg-income';
    const posBadge = data.totalBalance < 0
      ? '<span class="px-2.5 py-1 rounded bg-expense-container text-on-expense-container font-label text-label-sm">Overspending</span>'
      : data.savingsRate >= 25
        ? '<span class="px-2.5 py-1 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-sm">Healthy Position</span>'
        : '<span class="px-2.5 py-1 rounded bg-warning-container text-on-warning-container font-label text-label-sm">Balanced</span>';

    const mixSorted = (data.categoryMix || []).slice().sort(function (a, b) { return b.amount - a.amount; });
    const topCat = (mixSorted.length > 0 && mixSorted[0].amount > 0) ? mixSorted[0] : null;
    const avgDaily = data.monthExpense > 0 ? data.monthExpense / 30 : 0;

    const budgetMap = {};
    (bs.categories || []).forEach(function (c) { budgetMap[c.index] = c; });

    const txnHref = isMobile ? 'code__transactions_mobile.html' : 'code__transactions_desktop.html';
    const budHref = isMobile ? 'code__budgets_mobile.html' : 'code__budgets_desktop.html';
    const anaHref = isMobile ? 'code__analytics_mobile.html' : 'code__analytics_desktop.html';
    const addHref = isMobile ? 'code__add_income_expense_mobile.html' : 'code__add_income_expense_desktop.html';
    const predHref = isMobile ? 'code__spending_predictions_mobile.html' : 'code__spending_predictions_desktop.html';

    const onboardingHtml = buildOnboardingCard(data, bs, addHref, budHref, predHref);

    const budgetRows = (bs.categories || []).map(function (c) {
      const w = c.limit > 0 ? Math.min(c.percentUsed, 100) : 0;
      const fill = c.status === 'exceeded' ? 'bg-expense' : c.status === 'warning' ? 'bg-warning' : c.status === 'ok' ? 'bg-income' : 'bg-light-outline-variant';
      const txtCls = c.status === 'exceeded' ? 'text-expense font-medium' : c.status === 'warning' ? 'text-warning font-medium' : 'text-light-on-surface-variant';
      return (
        '<div class="flex flex-col gap-1.5">' +
        '<div class="flex items-center justify-between text-body-sm gap-2">' +
        '<span class="inline-flex items-center gap-1.5 font-medium text-light-on-surface"><i data-lucide="' + CATEGORY_ICONS[c.index] + '" class="w-3.5 h-3.5 text-light-on-surface-variant"></i>' + escapeHtml(c.name) + '</span>' +
        '<span class="tabular-nums text-right ' + txtCls + '">' + (c.limit > 0 ? formatRs(c.spent) + ' / ' + formatRs(c.limit) : formatRs(c.spent) + ' · No limit') + '</span>' +
        '</div>' +
        '<div class="w-full h-2 rounded-full bg-light-surface-container-low overflow-hidden">' +
        '<div class="h-full rounded-full sw-bar-fill ' + fill + '" style="width:' + w.toFixed(1) + '%"></div>' +
        '</div></div>'
      );
    }).join('');

    const mixLegend = mixSorted.map(function (c) {
      return (
        '<a href="' + txnHref + '?category=' + c.index + '" class="flex items-center justify-between text-body-sm gap-2 px-2 py-1.5 rounded hover:bg-light-surface-container-low transition-colors">' +
        '<span class="inline-flex items-center gap-2 min-w-0">' +
        '<span class="w-5 h-5 rounded inline-flex items-center justify-center shrink-0 text-white" style="background:' + CATEGORY_COLORS[c.index] + '"><i data-lucide="' + CATEGORY_ICONS[c.index] + '" class="w-3 h-3"></i></span>' +
        '<span class="truncate text-light-on-surface">' + escapeHtml(c.name) + '</span></span>' +
        '<span class="tabular-nums text-right text-light-on-surface shrink-0"><strong>' + formatRs(c.amount) + '</strong> <span class="text-light-on-surface-variant">(' + c.percent.toFixed(1) + '%)</span></span>' +
        '</a>'
      );
    }).join('');

    const catBarItems = (data.categoryMix || []).map(function (c) {
      const b = budgetMap[c.index];
      return { index: c.index, name: c.name, amount: c.amount, percent: c.percent, limit: b ? b.limit : 0 };
    });

    const pieItems = mixSorted.map(function (c) {
      return { index: c.index, name: c.name, value: c.amount, color: CATEGORY_COLORS[c.index] };
    });

    const recentRows = (data.recentTransactions || []).length > 0
      ? data.recentTransactions.map(function (t) {
          const isInc = t.type === 'income';
          const badgeCls = isInc ? 'bg-income-container text-on-income-container' : (CATEGORY_BADGE_CLASSES[t.categoryIndex] || 'bg-light-surface-container-low');
          const icon = isInc ? 'arrow-down-left' : (CATEGORY_ICONS[t.categoryIndex] || 'receipt');
          return (
            '<div class="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-light-surface-container-low/70 transition-colors">' +
            '<div class="flex items-center gap-3 min-w-0">' +
            '<span class="w-9 h-9 rounded-lg inline-flex items-center justify-center shrink-0 ' + badgeCls + '"><i data-lucide="' + icon + '" class="w-4 h-4"></i></span>' +
            '<div class="min-w-0">' +
            '<p class="font-body text-body-md font-medium text-light-on-surface truncate">' + escapeHtml(t.description) + '</p>' +
            '<p class="font-body text-body-sm text-light-on-surface-variant truncate">' + escapeHtml(isInc ? 'Income' : t.category) + ' · ' + escapeHtml(formatDateDisplay(t.date, user.dateFormat)) + '</p>' +
            '</div></div>' +
            '<span class="font-body text-body-md font-semibold tabular-nums text-right shrink-0 ' + (isInc ? 'text-income' : 'text-expense') + '">' +
            formatRs(isInc ? t.amount : -t.amount, { showSign: isInc }) + '</span></div>'
          );
        }).join('')
      : window.SW_UI.buildEmptyState({
          icon: 'receipt',
          title: 'No transactions yet',
          description: 'Add your first income or expense entry to populate your ledger and charts.',
          href: addHref,
          actionLabel: 'Add transaction',
          actionIcon: 'plus',
        });

    const flowChartHtml = flowChartMode === 'bar'
      ? C.buildGroupedBarChart(data.monthlySeries)
      : C.buildLineAreaChart(data.monthlySeries);

    main.innerHTML =
      '<div class="flex flex-col gap-gutter-lg sw-animate-in">' +
        onboardingHtml +
        /* Hero Row */
        '<section aria-label="Financial overview" class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg md:p-gutter-xl flex flex-col justify-between gap-gutter-lg">' +
            '<div class="flex flex-wrap items-start justify-between gap-gutter-md">' +
              '<div>' +
                '<p class="font-label text-label-md uppercase tracking-wider text-light-on-surface-variant">Total Net Balance</p>' +
                '<p class="font-display text-display-lg mt-2 tabular-nums ' + (data.totalBalance < 0 ? 'text-expense' : 'text-light-on-surface') + '">' + formatRs(data.totalBalance) + '</p>' +
                '<p class="font-body text-body-sm mt-1.5 inline-flex items-center gap-1.5 tabular-nums ' + (data.monthNet >= 0 ? 'text-income' : 'text-expense') + '">' +
                  '<i data-lucide="' + (data.monthNet >= 0 ? 'trending-up' : 'trending-down') + '" class="w-3.5 h-3.5"></i>' +
                  '<span>' + formatRs(data.monthNet, { showSign: true }) + ' net in ' + formatMonthLabel(data.activeMonth) + '</span>' +
                '</p>' +
              '</div>' +
              '<div class="flex flex-wrap items-center gap-3">' +
                '<div class="flex flex-col items-start sm:items-end gap-2">' + posBadge + C.buildSparkline(data.monthlySeries) + '</div>' +
                (data.monthIncome > 0
                  ? C.buildRadialGauge(Math.max(0, data.savingsRate), {
                      label: 'Saved',
                      size: 88,
                      color: data.savingsRate >= 25 ? 'rgb(var(--sw-c-income))' : data.savingsRate >= 0 ? 'rgb(var(--sw-c-primary))' : 'rgb(var(--sw-c-expense))',
                    })
                  : '') +
              '</div>' +
            '</div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md pt-gutter-md border-t border-light-outline-variant">' +
              '<div><p class="font-label text-label-md text-light-on-surface-variant">Monthly Income</p><p class="font-display text-headline-md text-income mt-1 tabular-nums">' + formatRs(data.monthIncome, { showSign: true }) + '</p><div class="mt-0.5">' + renderDeltaBadge(deltaInc, false) + '</div></div>' +
              '<div class="sm:border-l sm:border-light-outline-variant sm:pl-gutter-md"><p class="font-label text-label-md text-light-on-surface-variant">Monthly Expenses</p><p class="font-display text-headline-md text-expense mt-1 tabular-nums">' + formatRs(-data.monthExpense) + '</p><div class="mt-0.5">' + renderDeltaBadge(deltaExp, true) + '</div></div>' +
              '<div class="sm:border-l sm:border-light-outline-variant sm:pl-gutter-md"><p class="font-label text-label-md text-light-on-surface-variant">Savings Rate</p><p class="font-display text-headline-md text-light-on-surface mt-1 tabular-nums">' + (data.monthIncome > 0 ? data.savingsRate.toFixed(1) + '%' : '—') + '</p><p class="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">' + (data.monthIncome > 0 ? formatRs(data.monthNet) + ' kept' : 'Add income to track') + '</p></div>' +
            '</div>' +
          '</article>' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col justify-between gap-4">' +
            '<div>' +
              '<div class="flex items-center justify-between pb-3 border-b border-light-outline-variant">' +
                '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Budget Utilization</h2><p class="font-body text-body-sm text-light-on-surface-variant">' + formatMonthLabel(bs.month, true) + '</p></div>' +
                (bs.alertCount > 0 ? '<span class="px-2 py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm">' + bs.alertCount + ' Alert' + (bs.alertCount > 1 ? 's' : '') + '</span>' : '<span class="px-2 py-0.5 rounded bg-income-container text-on-income-container font-label text-label-sm">On Track</span>') +
              '</div>' +
              '<div class="mt-4 flex flex-col gap-3">' +
                '<div class="flex flex-wrap items-baseline justify-between gap-2 text-body-sm tabular-nums"><span>Spent <strong>' + formatRs(bs.totalSpent) + '</strong></span><span class="text-light-on-surface-variant">' + (bs.totalLimit > 0 ? 'of ' + formatRs(bs.totalLimit) + ' (' + bs.utilizationPercent.toFixed(1) + '%)' : 'No limits set') + '</span></div>' +
                ((bs.unbudgetedSpent > 0) ? '<p class="text-label-sm text-light-on-surface-variant tabular-nums">Unbudgeted spending: ' + formatRs(bs.unbudgetedSpent) + '</p>' : '') +
                '<div class="w-full h-2.5 rounded-full bg-light-surface-container-low overflow-hidden"><div class="h-full rounded-full sw-bar-fill ' + barColor + '" style="width:' + Math.min(bs.utilizationPercent, 100).toFixed(1) + '%"></div></div>' +
                '<div class="flex flex-col gap-2.5 mt-1">' + budgetRows + '</div>' +
              '</div>' +
            '</div>' +
            '<a href="' + budHref + '" class="pt-3 border-t border-light-outline-variant flex items-center justify-between font-label text-label-md text-light-primary hover:underline"><span>Manage category limits</span><i data-lucide="arrow-right" class="w-4 h-4"></i></a>' +
          '</article>' +
        '</section>' +

        /* Quick Insights Strip */
        '<section aria-label="Quick insights" class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">' +
          '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 min-w-0">' +
            '<span class="w-9 h-9 rounded-lg bg-light-primary-container text-light-on-primary-container inline-flex items-center justify-center shrink-0"><i data-lucide="flame" class="w-4 h-4"></i></span>' +
            '<div class="min-w-0"><p class="text-label-sm text-light-on-surface-variant">Top Category</p><p class="font-headline text-headline-sm text-light-on-surface truncate">' + (topCat ? escapeHtml(topCat.name) : '—') + '</p></div>' +
          '</div>' +
          '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 min-w-0">' +
            '<span class="w-9 h-9 rounded-lg sw-badge-transport inline-flex items-center justify-center shrink-0"><i data-lucide="calendar-clock" class="w-4 h-4"></i></span>' +
            '<div class="min-w-0"><p class="text-label-sm text-light-on-surface-variant">Avg Daily Spend</p><p class="font-headline text-headline-sm text-light-on-surface tabular-nums break-words">' + formatRs(avgDaily) + '</p></div>' +
          '</div>' +
          '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 min-w-0">' +
            '<span class="w-9 h-9 rounded-lg bg-warning-container text-on-warning-container inline-flex items-center justify-center shrink-0"><i data-lucide="bell-ring" class="w-4 h-4"></i></span>' +
            '<div class="min-w-0"><p class="text-label-sm text-light-on-surface-variant">Budget Alerts</p><p class="font-headline text-headline-sm text-light-on-surface tabular-nums">' + bs.alertCount + ' active</p></div>' +
          '</div>' +
          '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 min-w-0">' +
            '<span class="w-9 h-9 rounded-lg bg-income-container text-on-income-container inline-flex items-center justify-center shrink-0"><i data-lucide="layers" class="w-4 h-4"></i></span>' +
            '<div class="min-w-0"><p class="text-label-sm text-light-on-surface-variant">Ledger Entries</p><p class="font-headline text-headline-sm text-light-on-surface tabular-nums">' + data.totalTransactionCount + ' total</p></div>' +
          '</div>' +
        '</section>' +

        /* Charts Row */
        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col gap-4 min-w-0">' +
            '<header class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light-outline-variant">' +
              '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Monthly Cash Flow</h2><p class="font-body text-body-sm text-light-on-surface-variant">Hover or tap any bar or point for exact PKR details</p></div>' +
              '<div class="flex flex-wrap items-center gap-2">' +
                '<div class="sw-seg-group" role="group" aria-label="Cash flow chart type">' +
                  '<button type="button" data-flow-mode="bar" class="sw-seg-btn ' + (flowChartMode === 'bar' ? 'is-active' : '') + '"><i data-lucide="bar-chart-3" class="w-3.5 h-3.5"></i>Bar</button>' +
                  '<button type="button" data-flow-mode="line" class="sw-seg-btn ' + (flowChartMode === 'line' ? 'is-active' : '') + '"><i data-lucide="activity" class="w-3.5 h-3.5"></i>Line</button>' +
                '</div>' +
                '<select id="sw-dash-range" aria-label="Cash flow range" class="rounded border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-label-md text-light-on-surface">' +
                  '<option value="3m"' + (activeRange === '3m' ? ' selected' : '') + '>Last 3M</option>' +
                  '<option value="6m"' + (activeRange === '6m' ? ' selected' : '') + '>Last 6M</option>' +
                  '<option value="12m"' + (activeRange === '12m' ? ' selected' : '') + '>Last 12M</option>' +
                '</select>' +
              '</div>' +
            '</header>' +
            flowChartHtml +
            '<div class="flex items-center justify-center gap-6 text-label-sm text-light-on-surface-variant">' +
              '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-income"></span>Income (solid)</span>' +
              '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-expense"></span>Expenses (striped/dashed)</span>' +
            '</div>' +
          '</article>' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">' +
            '<header class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light-outline-variant">' +
              '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Spending Mix</h2><p class="font-body text-body-sm text-light-on-surface-variant">' + formatMonthLabel(data.activeMonth, true) + '</p></div>' +
              '<div class="sw-seg-group" role="group" aria-label="Spending mix chart type">' +
                '<button type="button" data-mix-mode="pie" class="sw-seg-btn ' + (mixChartMode === 'pie' ? 'is-active' : '') + '">Pie</button>' +
                '<button type="button" data-mix-mode="donut" class="sw-seg-btn ' + (mixChartMode === 'donut' ? 'is-active' : '') + '">Donut</button>' +
              '</div>' +
            '</header>' +
            C.buildPieChart(pieItems, { mode: mixChartMode, centerLabel: 'Spent', size: 196 }) +
            '<div class="flex flex-col gap-1">' + mixLegend + '</div>' +
          '</article>' +
        '</section>' +

        /* Depth Visuals Row */
        '<section aria-label="Growth and category trends" class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">' +
          '<article class="lg:col-span-6 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col gap-4 min-w-0">' +
            '<header class="pb-3 border-b border-light-outline-variant">' +
              '<h2 class="font-headline text-headline-sm text-light-on-surface">Cumulative Net Balance</h2>' +
              '<p class="font-body text-body-sm text-light-on-surface-variant">Running net trajectory across selected months</p>' +
            '</header>' +
            C.buildCumulativeBalanceChart(data.monthlySeries) +
          '</article>' +
          '<article class="lg:col-span-6 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col gap-4 min-w-0">' +
            '<header class="pb-3 border-b border-light-outline-variant">' +
              '<h2 class="font-headline text-headline-sm text-light-on-surface">Monthly Category Stack</h2>' +
              '<p class="font-body text-body-sm text-light-on-surface-variant">How each category contributes to monthly spend</p>' +
            '</header>' +
            C.buildStackedCategoryBarChart(data.monthlySeries) +
          '</article>' +
        '</section>' +

        /* Bottom Row */
        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">' +
            '<div>' +
              '<header class="flex items-center justify-between pb-3 border-b border-light-outline-variant mb-4">' +
                '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Category Bar Ranking</h2><p class="font-body text-body-sm text-light-on-surface-variant">Vertical ticks mark monthly budget limits</p></div>' +
                '<a href="' + anaHref + '" class="font-label text-label-sm text-light-primary hover:underline">Analytics</a>' +
              '</header>' +
              '<div class="flex flex-col gap-3.5">' + C.buildHorizontalCategoryBars(catBarItems) + '</div>' +
            '</div>' +
          '</article>' +
          '<section class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden flex flex-col min-w-0">' +
            '<header class="px-5 py-4 border-b border-light-outline-variant flex items-center justify-between">' +
              '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Recent Ledger</h2><p class="font-body text-body-sm text-light-on-surface-variant">Latest income and expense entries</p></div>' +
              '<a href="' + txnHref + '" class="font-label text-label-md text-light-primary hover:underline inline-flex items-center gap-1"><span>View all</span><i data-lucide="arrow-right" class="w-3.5 h-3.5"></i></a>' +
            '</header>' +
            '<div class="divide-y divide-light-outline-variant flex-1">' + recentRows + '</div>' +
          '</section>' +
        '</section>' +
      '</div>';

    const dismissBtn = document.getElementById('sw-onboard-dismiss');
    if (dismissBtn) {
      dismissBtn.onclick = function () {
        try { window.localStorage.setItem(ONBOARD_DISMISS_KEY, '1'); } catch (_) {}
        const card = document.getElementById('sw-onboarding-card');
        if (card) card.remove();
      };
    }
    const sel = document.getElementById('sw-dash-range');
    if (sel) {
      sel.addEventListener('change', function () {
        activeRange = sel.value;
        function handleRefreshError(err) {
          window.SW_UI.showInlineBanner('Could not refresh dashboard', err.message, function () {
            loadDashboard(user, activeRange).catch(handleRefreshError);
          });
        }
        loadDashboard(user, activeRange).catch(handleRefreshError);
      });
    }
    main.querySelectorAll('[data-flow-mode]').forEach(function (b) {
      b.onclick = function () { flowChartMode = b.getAttribute('data-flow-mode'); render(); };
    });
    main.querySelectorAll('[data-mix-mode]').forEach(function (b) {
      b.onclick = function () { mixChartMode = b.getAttribute('data-mix-mode'); render(); };
    });
    window.SW_UI.hideInlineBanner();
    window.SW_UI.refreshIcons();
    window.SW_UI.markReady();
  }

  async function loadDashboard(user, range) {
    const id = ++dashReqId;
    const main = document.querySelector('main');
    if (main && cachedData) main.classList.add('sw-is-refreshing');
    cachedUser = user;
    try {
      const data = await window.SW_API.get('/api/dashboard?range=' + encodeURIComponent(range || '6m'), { suppressRedirect: true });
      if (id !== dashReqId) return;
      cachedData = data;
      render();
    } finally {
      if (id === dashReqId && main) main.classList.remove('sw-is-refreshing');
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    window.SW_UI.showSkeleton('dashboard');
    window.SW_UI.markReady();
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    function handleLoadError(err) {
      window.SW_UI.showLoadError('Failed to load dashboard', err.message, function () {
        loadDashboard(user, activeRange).catch(handleLoadError);
      });
    }
    try {
      await loadDashboard(user, activeRange);
    } catch (err) {
      handleLoadError(err);
    }
  });
})();

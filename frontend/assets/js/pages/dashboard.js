(function () {
  const { escapeHtml, formatRs, formatDateDisplay, formatMonthLabel, formatMonthShort, CATEGORY_COLORS, CATEGORY_ICONS, CATEGORY_BADGE_CLASSES } = window.SW_FMT;

  function buildSparklineSvg(series) {
    if (!series || series.length < 2) {
      return '<svg viewBox="0 0 112 32" class="w-28 h-8" role="img" aria-label="Balance trend sparkline"><path d="M2 20 L110 20" fill="none" stroke="#005A52" stroke-width="1.75" stroke-dasharray="4 3"/></svg>';
    }
    let running = 0;
    const vals = series.map(function (m) {
      running += (m.totalIncome - m.totalExpenses);
      return running;
    });
    const min = Math.min.apply(null, vals);
    const max = Math.max.apply(null, vals);
    const range = (max - min) || 1;
    const pts = vals.map(function (v, i) {
      const x = 4 + (i / (vals.length - 1)) * 104;
      const y = 26 - ((v - min) / range) * 20;
      return { x: x.toFixed(1), y: y.toFixed(1) };
    });
    const line = pts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x + ' ' + p.y; }).join(' ');
    const area = line + ' L' + pts[pts.length - 1].x + ' 30 L' + pts[0].x + ' 30 Z';
    const last = pts[pts.length - 1];
    return (
      '<svg viewBox="0 0 112 32" class="w-28 h-8" role="img" aria-label="Balance growth sparkline">' +
      '<defs><linearGradient id="balSparkGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#005A52" stop-opacity="0.18"/>' +
      '<stop offset="100%" stop-color="#005A52" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#balSparkGrad)"/>' +
      '<path d="' + line + '" fill="none" stroke="#005A52" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + last.x + '" cy="' + last.y + '" r="2.5" fill="#005A52"/>' +
      '</svg>'
    );
  }

  function buildCashFlowSvg(series) {
    if (!series || series.length === 0) {
      return '<div class="py-12 text-center text-body-sm text-light-on-surface-variant">Add transactions to view your monthly cash flow trend.</div>';
    }
    const maxVal = Math.max.apply(null, series.map(function (m) { return Math.max(m.totalIncome, m.totalExpenses); }).concat([10000]));
    const yMax = Math.ceil(maxVal / 25000) * 25000;
    const toY = function (v) { return 188 - (v / yMax) * 158; };
    const xStart = 64, xEnd = 524;
    const step = series.length > 1 ? (xEnd - xStart) / (series.length - 1) : 0;

    let grid = '';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
      const val = yMax * t;
      const y = toY(val).toFixed(1);
      const lbl = val >= 1000 ? Math.round(val / 1000) + 'k' : String(Math.round(val));
      grid += '<line x1="48" y1="' + y + '" x2="536" y2="' + y + '" stroke="#E4E0D6" stroke-width="1" stroke-dasharray="3 3"/>';
      grid += '<text x="42" y="' + (Number(y) + 4) + '" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="end">' + lbl + '</text>';
    });

    const incPts = series.map(function (m, i) { return { x: xStart + step * i, y: toY(m.totalIncome), label: formatMonthShort(m.month), val: m.totalIncome }; });
    const expPts = series.map(function (m, i) { return { x: xStart + step * i, y: toY(m.totalExpenses), label: formatMonthShort(m.month), val: m.totalExpenses }; });

    let body = '';
    if (series.length > 1) {
      const incPath = incPts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
      const expPath = expPts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
      body += '<path d="' + incPath + ' L' + incPts[incPts.length - 1].x.toFixed(1) + ' 188 L' + incPts[0].x.toFixed(1) + ' 188 Z" fill="#15803D" fill-opacity="0.08"/>';
      body += '<path d="' + incPath + '" fill="none" stroke="#15803D" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/>';
      body += '<path d="' + expPath + '" fill="none" stroke="#C23B38" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/>';
    }

    incPts.forEach(function (p) {
      body += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3.5" fill="#15803D"><title>' + p.label + ' Income: ' + formatRs(p.val) + '</title></circle>';
      body += '<text x="' + p.x.toFixed(1) + '" y="210" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="middle">' + p.label + '</text>';
    });
    expPts.forEach(function (p) {
      body += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3.5" fill="#C23B38"><title>' + p.label + ' Expenses: ' + formatRs(p.val) + '</title></circle>';
    });

    return '<svg viewBox="0 0 560 224" class="w-full h-auto" role="img" aria-label="Monthly income vs expenses chart">' + grid + body + '</svg>';
  }

  function buildDoughnutSvg(mix, totalExpense) {
    if (!totalExpense || totalExpense <= 0) {
      return '<div class="py-8 text-center text-body-sm text-light-on-surface-variant">No expenses recorded for this month.</div>';
    }
    const r = 54, cx = 70, cy = 70, circ = 2 * Math.PI * r;
    let offset = 0;
    let arcs = '';
    mix.forEach(function (c) {
      if (c.amount <= 0) return;
      const len = (c.amount / totalExpense) * circ;
      arcs += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + CATEGORY_COLORS[c.index] + '" stroke-width="18" stroke-dasharray="' + len.toFixed(2) + ' ' + circ.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"><title>' + escapeHtml(c.name) + ': ' + formatRs(c.amount) + ' (' + c.percent.toFixed(1) + '%)</title></circle>';
      offset += len;
    });
    return (
      '<svg viewBox="0 0 140 140" class="w-36 h-36 mx-auto shrink-0" role="img" aria-label="Spending mix doughnut chart">' +
      '<circle cx="70" cy="70" r="54" fill="none" stroke="#F5F2EC" stroke-width="18"/>' +
      arcs +
      '<text x="70" y="67" text-anchor="middle" fill="#5C605B" font-size="10" font-family="DM Sans, sans-serif">Spent</text>' +
      '<text x="70" y="83" text-anchor="middle" fill="#171816" font-size="12" font-weight="600" font-family="DM Sans, sans-serif">' + escapeHtml(formatRs(totalExpense)) + '</text>' +
      '</svg>'
    );
  }

  async function loadDashboard(user, range) {
    const isMobile = /mobile/i.test(window.location.pathname);
    const data = await window.SW_API.get('/api/dashboard?range=' + encodeURIComponent(range || '6m'));

    // Update header subtitle
    const headerSub = document.querySelector('header p');
    if (headerSub) {
      headerSub.textContent = formatMonthLabel(data.activeMonth, true) + ' financial overview · ' + data.totalTransactionCount + ' total record(s) in PKR';
    }

    const main = document.querySelector('main');
    if (!main) return;

    const deltaInc = data.prevIncome > 0 ? (((data.monthIncome - data.prevIncome) / data.prevIncome) * 100).toFixed(1) : null;
    const deltaExp = data.prevExpense > 0 ? (((data.monthExpense - data.prevExpense) / data.prevExpense) * 100).toFixed(1) : null;
    const bs = data.budgetSummary || { totalLimit: 0, totalSpent: 0, remaining: 0, utilizationPercent: 0, alertCount: 0, categories: [] };
    const barColor = bs.utilizationPercent > 100 ? 'bg-expense' : bs.utilizationPercent >= 80 ? 'bg-warning' : 'bg-light-primary';
    const posBadge = data.totalBalance < 0
      ? '<span class="px-2.5 py-1 rounded bg-expense-container text-on-expense-container font-label text-label-sm">Overspending</span>'
      : data.savingsRate >= 25
        ? '<span class="px-2.5 py-1 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-sm">Healthy Position</span>'
        : '<span class="px-2.5 py-1 rounded bg-warning-container text-on-warning-container font-label text-label-sm">Balanced</span>';

    const budgetRows = (bs.categories || []).map(function (c) {
      const w = c.limit > 0 ? Math.min(c.percentUsed, 100) : 0;
      const fill = c.status === 'exceeded' ? 'bg-expense' : c.status === 'warning' ? 'bg-warning' : c.status === 'ok' ? 'bg-light-primary' : 'bg-light-outline-variant';
      const txtCls = c.status === 'exceeded' ? 'text-expense font-medium' : c.status === 'warning' ? 'text-warning font-medium' : 'text-light-on-surface-variant';
      return (
        '<div class="flex flex-col gap-1.5">' +
        '<div class="flex items-center justify-between text-body-sm">' +
        '<span class="font-medium text-light-on-surface">' + escapeHtml(c.name) + '</span>' +
        '<span class="tabular-nums ' + txtCls + '">' + (c.limit > 0 ? formatRs(c.spent) + ' / ' + formatRs(c.limit) : formatRs(c.spent) + ' · No limit') + '</span>' +
        '</div>' +
        '<div class="w-full h-1.5 rounded-full bg-light-surface-container-low overflow-hidden">' +
        '<div class="h-full rounded-full ' + fill + '" style="width:' + w.toFixed(1) + '%"></div>' +
        '</div></div>'
      );
    }).join('');

    const mixLegend = (data.categoryMix || []).slice().sort(function (a, b) { return b.amount - a.amount; }).map(function (c) {
      return (
        '<div class="flex items-center justify-between text-body-sm gap-2">' +
        '<span class="inline-flex items-center gap-2 min-w-0">' +
        '<span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:' + CATEGORY_COLORS[c.index] + '"></span>' +
        '<span class="truncate text-light-on-surface">' + escapeHtml(c.name) + '</span></span>' +
        '<span class="tabular-nums text-light-on-surface shrink-0"><strong>' + formatRs(c.amount) + '</strong> <span class="text-light-on-surface-variant">(' + c.percent.toFixed(1) + '%)</span></span>' +
        '</div>'
      );
    }).join('');

    const recentRows = (data.recentTransactions || []).length > 0
      ? data.recentTransactions.map(function (t) {
          const isInc = t.type === 'income';
          const badgeCls = isInc ? 'bg-income-container text-on-income-container' : (CATEGORY_BADGE_CLASSES[t.categoryIndex] || 'bg-light-surface-container-low');
          const icon = isInc ? 'arrow-down-left' : (CATEGORY_ICONS[t.categoryIndex] || 'receipt');
          return (
            '<div class="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-light-surface-container-low/50 transition-colors">' +
            '<div class="flex items-center gap-3 min-w-0">' +
            '<span class="w-9 h-9 rounded inline-flex items-center justify-center shrink-0 ' + badgeCls + '"><i data-lucide="' + icon + '" class="w-4 h-4"></i></span>' +
            '<div class="min-w-0">' +
            '<p class="font-body text-body-md font-medium text-light-on-surface truncate">' + escapeHtml(t.description) + '</p>' +
            '<p class="font-body text-body-sm text-light-on-surface-variant truncate">' + escapeHtml(isInc ? 'Income' : t.category) + ' · ' + escapeHtml(formatDateDisplay(t.date, user.dateFormat)) + '</p>' +
            '</div></div>' +
            '<span class="font-body text-body-md font-semibold tabular-nums shrink-0 ' + (isInc ? 'text-income' : 'text-expense') + '">' +
            formatRs(isInc ? t.amount : -t.amount, { showSign: isInc }) + '</span></div>'
          );
        }).join('')
      : '<div class="px-6 py-10 text-center text-body-sm text-light-on-surface-variant">No transactions yet. Click <strong>Add Income</strong> or <strong>Add Expense</strong> to get started.</div>';

    const txnHref = isMobile ? 'code__transactions_mobile.html' : 'code__transactions_desktop.html';
    const budHref = isMobile ? 'code__budgets_mobile.html' : 'code__budgets_desktop.html';
    const anaHref = isMobile ? 'code__analytics_mobile.html' : 'code__analytics_desktop.html';

    main.innerHTML =
      '<section aria-label="Financial overview" class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">' +
        '<article class="lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant border-t-2 border-t-light-primary rounded-md p-gutter-lg md:p-gutter-xl flex flex-col justify-between gap-gutter-lg">' +
          '<div class="flex flex-wrap items-start justify-between gap-gutter-md">' +
            '<div>' +
              '<p class="font-label text-label-md uppercase tracking-wider text-light-on-surface-variant">Total Net Balance</p>' +
              '<p class="font-display text-display-lg mt-2 tabular-nums ' + (data.totalBalance < 0 ? 'text-expense' : 'text-light-on-surface') + '">' + formatRs(data.totalBalance) + '</p>' +
              '<p class="font-body text-body-sm mt-1.5 inline-flex items-center gap-1.5 tabular-nums ' + (data.monthNet >= 0 ? 'text-income' : 'text-expense') + '">' +
                '<i data-lucide="' + (data.monthNet >= 0 ? 'trending-up' : 'trending-down') + '" class="w-3.5 h-3.5"></i>' +
                '<span>' + formatRs(data.monthNet, { showSign: true }) + ' net in ' + formatMonthLabel(data.activeMonth) + '</span>' +
              '</p>' +
            '</div>' +
            '<div class="flex flex-col items-end gap-2">' + posBadge + buildSparklineSvg(data.monthlySeries) + '</div>' +
          '</div>' +
          '<div class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md pt-gutter-md border-t border-light-outline-variant">' +
            '<div><p class="font-label text-label-md text-light-on-surface-variant">Monthly Income</p><p class="font-display text-headline-md text-income mt-1 tabular-nums">' + formatRs(data.monthIncome, { showSign: true }) + '</p><p class="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">' + (deltaInc !== null ? (Number(deltaInc) >= 0 ? '+' : '') + deltaInc + '% vs prev month' : formatMonthLabel(data.activeMonth)) + '</p></div>' +
            '<div class="sm:border-l sm:border-light-outline-variant sm:pl-gutter-md"><p class="font-label text-label-md text-light-on-surface-variant">Monthly Expenses</p><p class="font-display text-headline-md text-expense mt-1 tabular-nums">' + formatRs(-data.monthExpense) + '</p><p class="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">' + (deltaExp !== null ? (Number(deltaExp) >= 0 ? '+' : '') + deltaExp + '% vs prev month' : formatMonthLabel(data.activeMonth)) + '</p></div>' +
            '<div class="sm:border-l sm:border-light-outline-variant sm:pl-gutter-md"><p class="font-label text-label-md text-light-on-surface-variant">Savings Rate</p><p class="font-display text-headline-md text-light-on-surface mt-1 tabular-nums">' + (data.monthIncome > 0 ? data.savingsRate.toFixed(1) + '%' : '—') + '</p><p class="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">' + (data.monthIncome > 0 ? formatRs(data.monthNet) + ' kept' : 'Add income to track') + '</p></div>' +
          '</div>' +
        '</article>' +
        '<article class="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-4">' +
          '<div>' +
            '<div class="flex items-center justify-between pb-3 border-b border-light-outline-variant">' +
              '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Budget Utilization</h2><p class="font-body text-body-sm text-light-on-surface-variant">' + formatMonthLabel(bs.month, true) + '</p></div>' +
              (bs.alertCount > 0 ? '<span class="px-2 py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm">' + bs.alertCount + ' Alert' + (bs.alertCount > 1 ? 's' : '') + '</span>' : '') +
            '</div>' +
            '<div class="mt-4 flex flex-col gap-3">' +
              '<div class="flex items-baseline justify-between text-body-sm tabular-nums"><span>Spent <strong>' + formatRs(bs.totalSpent) + '</strong></span><span class="text-light-on-surface-variant">' + (bs.totalLimit > 0 ? 'of ' + formatRs(bs.totalLimit) + ' (' + bs.utilizationPercent.toFixed(1) + '%)' : 'No limits set') + '</span></div>' +
              '<div class="w-full h-2.5 rounded-full bg-light-surface-container-low overflow-hidden"><div class="h-full rounded-full ' + barColor + '" style="width:' + Math.min(bs.utilizationPercent, 100).toFixed(1) + '%"></div></div>' +
              '<div class="flex flex-col gap-2.5 mt-1">' + budgetRows + '</div>' +
            '</div>' +
          '</div>' +
          '<a href="' + budHref + '" class="pt-3 border-t border-light-outline-variant flex items-center justify-between font-label text-label-md text-light-primary hover:underline"><span>Manage category limits</span><i data-lucide="arrow-right" class="w-4 h-4"></i></a>' +
        '</article>' +
      '</section>' +
      '<section class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">' +
        '<article class="lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-4">' +
          '<header class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light-outline-variant">' +
            '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Monthly Cash Flow</h2><p class="font-body text-body-sm text-light-on-surface-variant">Income vs expenses from your ledger</p></div>' +
            '<select id="sw-dash-range" aria-label="Cash flow range" class="rounded border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-label-md text-light-on-surface">' +
              '<option value="6m"' + (range === '6m' ? ' selected' : '') + '>Last 6 months</option>' +
              '<option value="3m"' + (range === '3m' ? ' selected' : '') + '>Last 3 months</option>' +
              '<option value="12m"' + (range === '12m' ? ' selected' : '') + '>Last 12 months</option>' +
            '</select>' +
          '</header>' +
          buildCashFlowSvg(data.monthlySeries) +
        '</article>' +
        '<article class="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-4">' +
          '<header class="flex items-center justify-between pb-3 border-b border-light-outline-variant">' +
            '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Spending Mix</h2><p class="font-body text-body-sm text-light-on-surface-variant">' + formatMonthLabel(data.activeMonth, true) + '</p></div>' +
            '<a href="' + anaHref + '" class="font-label text-label-md text-light-primary hover:underline">Full analytics</a>' +
          '</header>' +
          buildDoughnutSvg(data.categoryMix, data.monthExpense) +
          '<div class="flex flex-col gap-2.5">' + mixLegend + '</div>' +
        '</article>' +
      '</section>' +
      '<section class="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">' +
        '<header class="px-5 py-4 border-b border-light-outline-variant flex items-center justify-between">' +
          '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Recent Ledger</h2><p class="font-body text-body-sm text-light-on-surface-variant">Latest income and expense entries</p></div>' +
          '<a href="' + txnHref + '" class="font-label text-label-md text-light-primary hover:underline inline-flex items-center gap-1"><span>View all</span><i data-lucide="arrow-right" class="w-3.5 h-3.5"></i></a>' +
        '</header>' +
        '<div class="divide-y divide-light-outline-variant">' + recentRows + '</div>' +
      '</section>';

    const sel = document.getElementById('sw-dash-range');
    if (sel) {
      sel.addEventListener('change', function () {
        loadDashboard(user, sel.value).catch(function (err) {
          window.SW_UI.showToast('error', 'Failed to refresh dashboard', err.message);
        });
      });
    }
    window.SW_UI.refreshIcons();
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    try {
      await loadDashboard(user, '6m');
    } catch (err) {
      window.SW_UI.showToast('error', 'Error loading dashboard', err.message);
    }
  });
})();

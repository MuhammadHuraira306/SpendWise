(function () {
  const { escapeHtml, formatRs, formatMonthLabel, CATEGORY_NAMES, CATEGORY_COLORS, CATEGORY_ICONS, CATEGORY_BADGE_CLASSES } = window.SW_FMT;
  const C = window.SW_CHARTS;

  let currentData = null;
  let allocMode = 'pie';

  function getRemainingDaysInMonth(monthKey) {
    const parts = String(monthKey || '').split('-');
    if (parts.length !== 2) return null;
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const now = new Date();
    const daysInMonth = new Date(y, m, 0).getDate();
    if (now.getFullYear() === y && (now.getMonth() + 1) === m) {
      return Math.max(1, daysInMonth - now.getDate() + 1);
    }
    return null;
  }

  function ensureModal() {
    let modal = document.getElementById('sw-budget-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'sw-budget-modal';
    modal.hidden = true;
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    modal.setAttribute('data-sw-modal', '1');
    modal.dataset.swDestroyOnClose = '1';
    modal.className = 'sw-sheet-backdrop sw-modal-hidden';
    modal.innerHTML =
      '<div class="sw-sheet-panel sw-sheet-panel--structured">' +
        '<header class="sw-sheet-header">' +
          '<div class="min-w-0"><h2 class="font-headline text-headline-sm text-light-on-surface">Edit Category Budgets (PKR)</h2><p class="text-body-sm text-light-on-surface-variant">Set 0 to remove a category limit</p></div>' +
          '<button type="button" id="sw-bud-close" aria-label="Close budget editor" class="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded hover:bg-light-surface-container-low text-xl leading-none text-light-on-surface-variant shrink-0">&times;</button>' +
        '</header>' +
        '<form id="sw-bud-form" class="flex flex-col flex-1 min-h-0" novalidate>' +
          '<div class="sw-sheet-body">' +
            CATEGORY_NAMES.map(function (c, i) {
              return (
                '<div class="flex flex-col gap-1">' +
                  '<label class="flex flex-wrap items-center justify-between gap-2">' +
                    '<span class="inline-flex items-center gap-2 font-label text-label-md text-light-on-surface min-w-0">' +
                      '<span class="w-5 h-5 rounded inline-flex items-center justify-center text-white shrink-0" style="background:' + CATEGORY_COLORS[i] + '"><i data-lucide="' + CATEGORY_ICONS[i] + '" class="w-3 h-3"></i></span>' +
                      '<span class="truncate">' + c + '</span>' +
                    '</span>' +
                    '<input data-cat="' + c + '" id="sw-bud-in-' + i + '" type="number" inputmode="decimal" min="0" step="0.01" class="w-full sm:w-40 rounded border border-light-outline-variant px-3 py-2 text-right tabular-nums">' +
                  '</label>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
          '<footer class="sw-sheet-footer">' +
            '<button type="button" id="sw-bud-cancel" class="flex-1 sm:flex-none px-4 py-2 rounded border border-light-outline-variant text-label-md min-h-[44px]">Cancel</button>' +
            '<button type="submit" id="sw-bud-submit" class="flex-1 sm:flex-none px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md min-h-[44px]">Save Budgets</button>' +
          '</footer>' +
        '</form>' +
      '</div>';
    document.body.appendChild(modal);
    document.getElementById('sw-bud-close').onclick = function () { window.SW_UI.closeModal('sw-budget-modal'); };
    document.getElementById('sw-bud-cancel').onclick = function () { window.SW_UI.closeModal('sw-budget-modal'); };
    document.getElementById('sw-bud-form').addEventListener('submit', saveBudgets);
    CATEGORY_NAMES.forEach(function (c, i) {
      const inp = document.getElementById('sw-bud-in-' + i);
      if (inp) {
        inp.addEventListener('blur', function () {
          const raw = String(inp.value).trim();
          const v = raw === '' ? 0 : Number(raw);
          window.SW_UI.setFieldError(inp, (!Number.isFinite(v) || v < 0) ? (c + ' limit must be 0 or greater.') : '');
        });
      }
    });
    window.SW_UI.refreshIcons();
    return modal;
  }

  function openModal() {
    const modal = ensureModal();
    if (currentData && currentData.categories) {
      currentData.categories.forEach(function (c, i) {
        const inp = document.getElementById('sw-bud-in-' + i);
        if (inp) {
          inp.value = c.limit > 0 ? c.limit : 0;
          window.SW_UI.setFieldError(inp, '');
        }
      });
    }
    window.SW_UI.openModal('sw-budget-modal');
  }

  async function saveBudgets(e) {
    e.preventDefault();
    const submitBtn = document.getElementById('sw-bud-submit');
    const limits = {};
    let bad = false;
    for (let i = 0; i < CATEGORY_NAMES.length; i++) {
      const c = CATEGORY_NAMES[i];
      const inp = document.getElementById('sw-bud-in-' + i);
      const raw = inp ? String(inp.value).trim() : '';
      const val = raw === '' ? 0 : Number(raw);
      if (!Number.isFinite(val) || val < 0) {
        window.SW_UI.setFieldError(inp, c + ' limit must be 0 or greater.');
        bad = true;
      } else {
        window.SW_UI.setFieldError(inp, '');
        limits[c] = val;
      }
    }
    if (bad) return;
    window.SW_UI.setButtonLoading(submitBtn, true, 'Saving…');
    try {
      const updated = await window.SW_API.put('/api/budgets', {
        month: (currentData && currentData.month) ? currentData.month : 'DEFAULT',
        limits: limits,
      }, { suppressRedirect: true });
      window.SW_UI.showToast('success', 'Budgets saved', 'Monthly category limits updated.');
      render(updated);
    } catch (err) {
      window.SW_UI.showToast('error', 'Save failed', err.message);
    } finally {
      window.SW_UI.setButtonLoading(submitBtn, false);
      window.SW_UI.closeModal('sw-budget-modal');
    }
  }

  function render(data) {
    currentData = data;
    const headerSub = document.querySelector('header p');
    if (headerSub) {
      const fbNote = data.fallbackMonth ? ' (latest month with activity)' : '';
      headerSub.textContent = 'Monthly spending ceilings for ' + formatMonthLabel(data.month, true) + fbNote + ' across 5 expense categories';
    }
    document.querySelectorAll('header span').forEach(function (sp) {
      if (sp.children.length === 0 && (sp.hasAttribute('data-sw-period-pill') || /^[A-Z][a-z]{2}\s+\d{4}$/.test((sp.textContent || '').trim()))) {
        sp.setAttribute('data-sw-period-pill', '1');
        sp.textContent = formatMonthLabel(data.month);
      }
    });

    const main = document.getElementById('budget-populated') || document.querySelector('main');
    const emptyEl = document.getElementById('budget-empty');
    if (emptyEl) emptyEl.hidden = true;
    if (!main) return;
    main.hidden = false;
    main.dataset.swHasData = '1';

    const barCls = data.utilizationPercent > 100 ? 'bg-expense' : data.utilizationPercent >= 80 ? 'bg-warning' : 'bg-income';
    const cats = data.categories || [];
    const daysLeft = getRemainingDaysInMonth(data.month);

    const barChartData = cats.map(function (c) {
      return {
        label: c.name.slice(0, 6),
        name: c.name,
        limit: c.limit,
        spent: c.spent,
        status: c.status,
      };
    });

    const allocItems = cats.map(function (c) {
      return { index: c.index, name: c.name, value: c.limit > 0 ? c.limit : 0, color: CATEGORY_COLORS[c.index] };
    });

    const cards = cats.map(function (c) {
      const exc = c.status === 'exceeded';
      const warn = c.status === 'warning';
      const ok = c.status === 'ok';
      const badge = c.limit <= 0
        ? '<span class="px-2.5 py-0.5 rounded bg-light-surface-container-low text-light-on-surface-variant text-label-sm">No limit</span>'
        : exc
          ? '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-expense-container text-on-expense-container text-label-sm"><i data-lucide="alert-circle" class="w-3 h-3"></i>' + c.percentUsed.toFixed(1) + '% Exceeded</span>'
          : warn
            ? '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-warning-container text-on-warning-container text-label-sm"><i data-lucide="alert-triangle" class="w-3 h-3"></i>' + c.percentUsed.toFixed(1) + '% Used</span>'
            : '<span class="px-2.5 py-0.5 rounded bg-income-container text-on-income-container text-label-sm">' + c.percentUsed.toFixed(1) + '% On Track</span>';

      let pacingText = '';
      if (c.limit <= 0) {
        pacingText = 'Set a limit to track daily pacing';
      } else if (exc) {
        pacingText = 'Over by ' + formatRs(Math.abs(c.remaining)) + (daysLeft !== null ? ', ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + ' remaining' : '');
      } else if (daysLeft !== null) {
        const perDay = c.remaining / daysLeft;
        pacingText = formatRs(c.remaining) + ' left, ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + ' remaining, about ' + formatRs(perDay) + '/day';
      } else {
        pacingText = formatRs(c.remaining) + ' left in ' + formatMonthLabel(data.month);
      }

      const progressFill = c.limit <= 0 ? 'bg-light-outline-variant' : exc ? 'bg-expense' : warn ? 'bg-warning' : 'bg-income';
      return (
        '<article class="sw-lift-card bg-light-surface-container-lowest border ' + (exc ? 'border-expense/50' : 'border-light-outline-variant') + ' rounded-lg p-4 sm:p-6 flex flex-col gap-3 min-w-0">' +
          '<header class="flex flex-wrap items-start justify-between gap-2">' +
            '<div class="flex items-center gap-2.5 min-w-0">' +
              '<span class="w-9 h-9 rounded-lg inline-flex items-center justify-center shrink-0 ' + (exc ? 'bg-expense-container text-on-expense-container' : CATEGORY_BADGE_CLASSES[c.index]) + '"><i data-lucide="' + CATEGORY_ICONS[c.index] + '" class="w-4 h-4"></i></span>' +
              '<div class="min-w-0"><h2 class="font-headline text-headline-sm text-light-on-surface truncate">' + escapeHtml(c.name) + '</h2><p class="text-body-sm text-light-on-surface-variant tabular-nums">' + (c.limit > 0 ? 'Limit: ' + formatRs(c.limit) : 'No limit set') + '</p></div>' +
            '</div>' + badge +
          '</header>' +
          '<div class="w-full h-2.5 rounded-full bg-light-surface-container-low overflow-hidden" role="progressbar" aria-valuenow="' + Math.round(Math.min(c.percentUsed || 0, 100)) + '" aria-valuemin="0" aria-valuemax="100" aria-label="' + escapeHtml(c.name + ' budget used') + '">' +
            '<div class="h-full rounded-full sw-bar-fill ' + progressFill + '" style="width:' + (c.limit > 0 ? Math.max(0, Math.min(Number(c.percentUsed) || 0, 100)).toFixed(1) : 0) + '%"></div>' +
          '</div>' +
          '<div class="flex flex-wrap items-center justify-between gap-2 text-body-sm tabular-nums">' +
            '<span class="' + (exc ? 'text-expense' : 'text-light-on-surface') + '">Spent: <strong>' + formatRs(c.spent) + '</strong></span>' +
            '<span class="text-right ' + (exc ? 'text-expense font-medium' : 'text-light-on-surface-variant') + '">' + (c.limit <= 0 ? 'Unlimited' : exc ? 'Over by ' + formatRs(Math.abs(c.remaining)) : 'Left: ' + formatRs(c.remaining)) + '</span>' +
          '</div>' +
          '<p class="text-body-sm tabular-nums ' + (exc ? 'text-expense' : warn ? 'text-warning' : 'text-light-on-surface-variant') + '">' + escapeHtml(pacingText) + '</p>' +
          '<footer class="pt-2 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2">' +
            '<span class="text-label-sm ' + (exc ? 'text-expense' : warn ? 'text-warning' : ok ? 'text-income' : 'text-light-on-surface-variant') + '">' + (exc ? 'Budget limit exceeded' : warn ? 'Approaching limit (80%+)' : ok ? 'On track' : 'Unbudgeted') + '</span>' +
            '<button type="button" data-open-bud class="text-label-md text-light-primary hover:underline min-h-[44px] sm:min-h-[36px] px-2">Edit Limit</button>' +
          '</footer>' +
        '</article>'
      );
    }).join('');

    const hasAnyLimit = data.totalLimit > 0;
    const summarySection = hasAnyLimit
      ? '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 md:p-8 flex flex-col gap-4 min-w-0">' +
          '<div class="flex flex-col md:flex-row md:items-center gap-5 md:gap-6">' +
            '<div class="flex items-center justify-center md:pr-2">' +
              C.buildRadialGauge(data.utilizationPercent, { label: 'Used', size: 108 }) +
            '</div>' +
            '<div class="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4 items-end min-w-0">' +
              '<div class="min-w-0"><p class="text-label-md uppercase tracking-wider text-light-on-surface-variant">Total Monthly Ceiling</p><p class="font-display text-display-lg text-light-on-surface mt-1 tabular-nums">' + formatRs(data.totalLimit) + '</p></div>' +
              '<div class="md:border-l md:border-light-outline-variant md:pl-6 min-w-0"><p class="text-label-md text-light-on-surface-variant">Budgeted Spent</p><p class="font-display text-headline-md text-light-on-surface mt-1 tabular-nums">' + formatRs(data.totalSpent) + '</p><p class="text-body-sm mt-0.5 tabular-nums ' + (data.utilizationPercent > 100 ? 'text-expense' : data.utilizationPercent >= 80 ? 'text-warning' : 'text-income') + '">' + data.utilizationPercent.toFixed(1) + '% utilized</p>' + ((data.unbudgetedSpent > 0) ? '<p class="text-label-sm text-light-on-surface-variant mt-0.5 tabular-nums">Unbudgeted: ' + formatRs(data.unbudgetedSpent) + '</p>' : '') + '</div>' +
              '<div class="md:border-l md:border-light-outline-variant md:pl-6 flex flex-wrap items-end justify-between gap-2 min-w-0"><div class="min-w-0"><p class="text-label-md text-light-on-surface-variant">' + (data.remaining >= 0 ? 'Remaining Allowance' : 'Over Ceiling By') + '</p><p class="font-display text-headline-md mt-1 tabular-nums ' + (data.remaining >= 0 ? 'text-income' : 'text-expense') + '">' + formatRs(Math.abs(data.remaining)) + '</p><p class="text-body-sm text-light-on-surface-variant mt-0.5">' + (daysLeft !== null && data.remaining > 0 ? daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + ' left · about ' + formatRs(data.remaining / daysLeft) + '/day' : '80% alert threshold active') + '</p></div><button type="button" data-open-bud class="md:hidden px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-sm min-h-[44px] shrink-0">Edit</button></div>' +
            '</div>' +
          '</div>' +
          '<div class="w-full h-2.5 rounded-full bg-light-surface-container-low overflow-hidden"><div class="h-full rounded-full sw-bar-fill ' + barCls + '" style="width:' + Math.max(0, Math.min(Number(data.utilizationPercent) || 0, 100)).toFixed(1) + '%"></div></div>' +
        '</section>'
      : '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg">' +
          window.SW_UI.buildEmptyState({
            icon: 'piggy-bank',
            title: 'No monthly budgets set yet',
            description: 'Set spending limits across your categories to track progress and get early 80% alerts.',
            actionId: 'sw-empty-set-budget',
            actionLabel: 'Set budgets',
            actionIcon: 'plus',
          }) +
        '</section>';

    main.innerHTML =
      '<div class="flex flex-col gap-gutter-lg sw-animate-in">' +
        summarySection +
        '<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">' +
          '<article class="lg:col-span-7 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col gap-4 min-w-0">' +
            '<header class="pb-3 border-b border-light-outline-variant"><h2 class="font-headline text-headline-sm text-light-on-surface">Budget Limit vs Actual Spent</h2><p class="text-body-sm text-light-on-surface-variant">Compare category ceilings against real spending</p></header>' +
            C.buildGroupedBarChart(barChartData, {
              firstKey: 'limit',
              secondKey: 'spent',
              firstLabel: 'Budget Limit',
              secondLabel: 'Actual Spent',
              firstColor: '#94A3B8',
              secondColor: function (item) {
                return item.status === 'exceeded' ? 'rgb(var(--sw-c-expense))' : item.status === 'warning' ? 'rgb(var(--sw-c-warning))' : 'rgb(var(--sw-c-income))';
              },
              labelFn: function (item) { return item.label; },
              titleFn: function (item) { return item.name; },
            }) +
            '<div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-label-sm text-light-on-surface-variant">' +
              '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-[#94A3B8]"></span>Limit</span>' +
              '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-income"></span>On Track</span>' +
              '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-warning"></span>80%+</span>' +
              '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-expense"></span>Exceeded</span>' +
            '</div>' +
          '</article>' +
          '<article class="lg:col-span-5 sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">' +
            '<header class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light-outline-variant">' +
              '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Budget Allocation</h2><p class="text-body-sm text-light-on-surface-variant">Share of planned limits</p></div>' +
              '<div class="sw-seg-group">' +
                '<button type="button" data-bud-pie="pie" class="sw-seg-btn ' + (allocMode === 'pie' ? 'is-active' : '') + '">Pie</button>' +
                '<button type="button" data-bud-pie="donut" class="sw-seg-btn ' + (allocMode === 'donut' ? 'is-active' : '') + '">Donut</button>' +
              '</div>' +
            '</header>' +
            C.buildPieChart(allocItems, { mode: allocMode, centerLabel: 'Ceiling', size: 205 }) +
            '<div class="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-label-sm text-light-on-surface-variant">' +
              cats.map(function (c) {
                return '<span class="inline-flex items-center gap-1.5"><span class="w-4 h-4 rounded inline-flex items-center justify-center text-white" style="background:' + CATEGORY_COLORS[c.index] + '"><i data-lucide="' + CATEGORY_ICONS[c.index] + '" class="w-2.5 h-2.5"></i></span>' + escapeHtml(c.name) + '</span>';
              }).join('') +
            '</div>' +
          '</article>' +
        '</section>' +
        '<section class="grid grid-cols-1 md:grid-cols-2 gap-4">' + cards + '</section>' +
      '</div>';

    const emptyBtn = document.getElementById('sw-empty-set-budget');
    if (emptyBtn) emptyBtn.onclick = openModal;
    main.querySelectorAll('[data-open-bud]').forEach(function (b) { b.onclick = openModal; });
    main.querySelectorAll('[data-bud-pie]').forEach(function (b) {
      b.onclick = function () { allocMode = b.getAttribute('data-bud-pie'); render(currentData); };
    });
    window.SW_UI.hideInlineBanner();
    window.SW_UI.refreshIcons();
    window.SW_UI.markReady();
  }

  async function fetchBudgets() {
    const data = await window.SW_API.get('/api/budgets', { suppressRedirect: true });
    render(data);
  }

  document.addEventListener('DOMContentLoaded', async function () {
    window.SW_UI.showSkeleton('budgets');
    window.SW_UI.markReady();
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    document.querySelectorAll('header button').forEach(function (b) {
      const txt = (b.textContent || '').trim().toLowerCase();
      if (txt.includes('toggle empty')) {
        b.removeAttribute('onclick');
        b.hidden = true;
      } else if (txt.includes('edit budget')) {
        b.removeAttribute('onclick');
        b.onclick = openModal;
      }
    });
    function handleLoadError(err) {
      window.SW_UI.showLoadError('Failed to load budgets', err.message, function () {
        fetchBudgets().catch(handleLoadError);
      });
    }
    try {
      await fetchBudgets();
    } catch (err) {
      handleLoadError(err);
    }
  });
})();

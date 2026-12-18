(function () {
  const { escapeHtml, formatRs, formatMonthLabel, CATEGORY_NAMES, CATEGORY_ICONS, CATEGORY_BADGE_CLASSES } = window.SW_FMT;

  let currentData = null;

  function ensureModal() {
    let modal = document.getElementById('sw-budget-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'sw-budget-modal';
    modal.hidden = true;
    modal.className = 'fixed inset-0 z-50 bg-[#171816]/40 flex items-center justify-center p-4';
    modal.innerHTML =
      '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-lg w-full max-w-md p-6 flex flex-col gap-4">' +
        '<header class="flex items-center justify-between pb-3 border-b border-light-outline-variant">' +
          '<div><h2 class="font-headline text-headline-sm text-light-on-surface">Edit Category Budgets (PKR)</h2><p class="text-body-sm text-light-on-surface-variant">Set 0 to remove a category limit</p></div>' +
          '<button type="button" id="sw-bud-close" class="p-1 text-lg leading-none text-light-on-surface-variant">&times;</button>' +
        '</header>' +
        '<form id="sw-bud-form" class="flex flex-col gap-3">' +
          CATEGORY_NAMES.map(function (c, i) {
            return '<label class="flex items-center justify-between gap-4"><span class="font-label text-label-md text-light-on-surface">' + c + '</span><input data-cat="' + c + '" id="sw-bud-in-' + i + '" type="number" min="0" step="1" class="w-40 rounded border border-light-outline-variant px-3 py-2 text-right tabular-nums"></label>';
          }).join('') +
          '<div class="pt-3 border-t border-light-outline-variant flex justify-end gap-2">' +
            '<button type="button" id="sw-bud-cancel" class="px-4 py-2 rounded border border-light-outline-variant text-label-md">Cancel</button>' +
            '<button type="submit" class="px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md">Save Budgets</button>' +
          '</div>' +
        '</form>' +
      '</div>';
    document.body.appendChild(modal);
    document.getElementById('sw-bud-close').onclick = function () { modal.hidden = true; };
    document.getElementById('sw-bud-cancel').onclick = function () { modal.hidden = true; };
    document.getElementById('sw-bud-form').addEventListener('submit', saveBudgets);
    return modal;
  }

  function openModal() {
    const modal = ensureModal();
    if (currentData && currentData.categories) {
      currentData.categories.forEach(function (c, i) {
        const inp = document.getElementById('sw-bud-in-' + i);
        if (inp) inp.value = c.limit > 0 ? c.limit : 0;
      });
    }
    modal.hidden = false;
  }

  async function saveBudgets(e) {
    e.preventDefault();
    const limits = {};
    CATEGORY_NAMES.forEach(function (c, i) {
      const inp = document.getElementById('sw-bud-in-' + i);
      limits[c] = Number(inp ? inp.value : 0) || 0;
    });
    try {
      const updated = await window.SW_API.put('/api/budgets', {
        month: (currentData && currentData.month) ? currentData.month : 'DEFAULT',
        limits: limits,
      });
      document.getElementById('sw-budget-modal').hidden = true;
      window.SW_UI.showToast('success', 'Budgets saved', 'Monthly category limits updated.');
      render(updated);
    } catch (err) {
      window.SW_UI.showToast('error', 'Save failed', err.message);
    }
  }

  function render(data) {
    currentData = data;
    const headerSub = document.querySelector('header p');
    if (headerSub) headerSub.textContent = 'Monthly spending ceilings for ' + formatMonthLabel(data.month, true) + ' across 5 expense categories';
    document.querySelectorAll('header span').forEach(function (sp) {
      if (sp.children.length === 0 && /^[A-Z][a-z]{2}\s+\d{4}$/.test((sp.textContent || '').trim())) {
        sp.textContent = formatMonthLabel(data.month);
      }
    });

    const main = document.getElementById('budget-populated') || document.querySelector('main');
    const emptyEl = document.getElementById('budget-empty');
    if (emptyEl) emptyEl.hidden = true;
    if (!main) return;
    main.hidden = false;

    const barCls = data.utilizationPercent > 100 ? 'bg-expense' : data.utilizationPercent >= 80 ? 'bg-warning' : 'bg-light-primary';
    const cards = (data.categories || []).map(function (c) {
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

      return (
        '<article class="bg-light-surface-container-lowest border ' + (exc ? 'border-expense/50' : 'border-light-outline-variant') + ' rounded-md p-6 flex flex-col gap-3">' +
          '<header class="flex items-center justify-between gap-2">' +
            '<div class="flex items-center gap-2.5">' +
              '<span class="w-9 h-9 rounded inline-flex items-center justify-center shrink-0 ' + (exc ? 'bg-expense-container text-on-expense-container' : CATEGORY_BADGE_CLASSES[c.index]) + '"><i data-lucide="' + CATEGORY_ICONS[c.index] + '" class="w-4 h-4"></i></span>' +
              '<div><h2 class="font-headline text-headline-sm text-light-on-surface">' + escapeHtml(c.name) + '</h2><p class="text-body-sm text-light-on-surface-variant tabular-nums">' + (c.limit > 0 ? 'Limit: ' + formatRs(c.limit) : 'No limit set') + '</p></div>' +
            '</div>' + badge +
          '</header>' +
          '<div class="w-full h-2 rounded-full bg-light-surface-container-low overflow-hidden"><div class="h-full rounded-full ' + (c.limit <= 0 ? 'bg-light-outline-variant' : exc ? 'bg-expense' : warn ? 'bg-warning' : 'bg-light-primary') + '" style="width:' + (c.limit > 0 ? Math.min(c.percentUsed, 100).toFixed(1) : 0) + '%"></div></div>' +
          '<div class="flex items-center justify-between text-body-sm tabular-nums">' +
            '<span class="' + (exc ? 'text-expense' : 'text-light-on-surface') + '">Spent: <strong>' + formatRs(c.spent) + '</strong></span>' +
            '<span class="' + (exc ? 'text-expense font-medium' : 'text-light-on-surface-variant') + '">' + (c.limit <= 0 ? 'Unlimited' : exc ? 'Over by ' + formatRs(Math.abs(c.remaining)) : 'Remaining: ' + formatRs(c.remaining)) + '</span>' +
          '</div>' +
          '<footer class="pt-2 border-t border-light-outline-variant flex items-center justify-between">' +
            '<span class="text-body-sm ' + (exc ? 'text-expense' : warn ? 'text-warning' : 'text-light-on-surface-variant') + '">' + (exc ? 'Budget limit exceeded' : warn ? 'Approaching 80% threshold' : ok ? 'Within monthly allowance' : 'Set a limit to monitor') + '</span>' +
            '<button type="button" data-open-bud class="text-label-md text-light-primary hover:underline">Edit Limit</button>' +
          '</footer>' +
        '</article>'
      );
    }).join('');

    main.innerHTML =
      '<section class="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 md:p-8 flex flex-col gap-4">' +
        '<div class="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">' +
          '<div><p class="text-label-md uppercase tracking-wider text-light-on-surface-variant">Total Monthly Ceiling</p><p class="font-display text-display-lg text-light-on-surface mt-1 tabular-nums">' + (data.totalLimit > 0 ? formatRs(data.totalLimit) : 'No limits set') + '</p></div>' +
          '<div class="md:border-l md:border-light-outline-variant md:pl-6"><p class="text-label-md text-light-on-surface-variant">Spent to Date</p><p class="font-display text-headline-md text-light-on-surface mt-1 tabular-nums">' + formatRs(data.totalSpent) + '</p><p class="text-body-sm mt-0.5 tabular-nums ' + (data.utilizationPercent > 100 ? 'text-expense' : data.utilizationPercent >= 80 ? 'text-warning' : 'text-income') + '">' + (data.totalLimit > 0 ? data.utilizationPercent.toFixed(1) + '% utilized' : 'Set limits to track') + '</p></div>' +
          '<div class="md:border-l md:border-light-outline-variant md:pl-6"><p class="text-label-md text-light-on-surface-variant">' + (data.remaining >= 0 ? 'Remaining Allowance' : 'Over Ceiling By') + '</p><p class="font-display text-headline-md mt-1 tabular-nums ' + (data.remaining >= 0 ? 'text-income' : 'text-expense') + '">' + (data.totalLimit > 0 ? formatRs(Math.abs(data.remaining)) : '—') + '</p><p class="text-body-sm text-light-on-surface-variant mt-0.5">80% alert threshold active</p></div>' +
        '</div>' +
        (data.totalLimit > 0 ? '<div class="w-full h-2.5 rounded-full bg-light-surface-container-low overflow-hidden"><div class="h-full rounded-full ' + barCls + '" style="width:' + Math.min(data.utilizationPercent, 100).toFixed(1) + '%"></div></div>' : '') +
      '</section>' +
      '<section class="grid grid-cols-1 md:grid-cols-2 gap-4">' + cards + '</section>';

    main.querySelectorAll('[data-open-bud]').forEach(function (b) { b.onclick = openModal; });
    window.SW_UI.refreshIcons();
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    ensureModal();
    document.querySelectorAll('header button').forEach(function (b) {
      const txt = (b.textContent || '').trim().toLowerCase();
      if (txt.includes('toggle empty')) b.hidden = true;
      else if (txt.includes('edit budget')) b.onclick = openModal;
    });
    try {
      const data = await window.SW_API.get('/api/budgets');
      render(data);
    } catch (err) {
      window.SW_UI.showToast('error', 'Failed to load budgets', err.message);
    }
  });
})();

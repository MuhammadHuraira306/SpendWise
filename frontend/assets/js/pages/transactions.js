(function () {
  const { escapeHtml, formatRs, formatDateDisplay, formatMonthLabel, dmyToIso, isoToDmy, CATEGORY_NAMES, CATEGORY_ICONS, CATEGORY_BADGE_CLASSES } = window.SW_FMT;

  let currentUser = null;
  let state = { search: '', type: 'all', category: 'all', month: 'all', sort: 'newest' };
  let itemsCache = [];
  let editingTxn = null;
  let deletingTxn = null;
  let txnReqId = 0;

  function ensureModals() {
    if (!document.getElementById('sw-edit-modal')) {
      const m = document.createElement('div');
      m.id = 'sw-edit-modal';
      m.hidden = true;
      m.className = 'fixed inset-0 z-50 bg-[#171816]/45 flex items-center justify-center p-4';
      m.innerHTML =
        '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-4 shadow-xl">' +
          '<header class="flex items-center justify-between pb-3 border-b border-light-outline-variant">' +
            '<h2 id="sw-edit-title" class="font-headline text-headline-sm text-light-on-surface">Edit Transaction</h2>' +
            '<button type="button" id="sw-edit-close" class="p-1 text-light-on-surface-variant hover:text-light-on-surface text-lg leading-none">&times;</button>' +
          '</header>' +
          '<form id="sw-edit-form" class="flex flex-col gap-3">' +
            '<label class="flex flex-col gap-1"><span class="font-label text-label-md">Amount (PKR)</span><input id="sw-edit-amount" type="number" step="0.01" min="0.01" class="rounded border border-light-outline-variant px-3 py-2 tabular-nums"></label>' +
            '<label id="sw-edit-cat-wrap" class="flex flex-col gap-1"><span class="font-label text-label-md">Category</span><select id="sw-edit-cat" class="rounded border border-light-outline-variant px-3 py-2">' +
              CATEGORY_NAMES.map(function (c, i) { return '<option value="' + i + '">' + c + '</option>'; }).join('') +
            '</select></label>' +
            '<label class="flex flex-col gap-1"><span class="font-label text-label-md">Date</span><input id="sw-edit-date" type="date" class="rounded border border-light-outline-variant px-3 py-2"></label>' +
            '<label class="flex flex-col gap-1"><span class="font-label text-label-md">Description</span><input id="sw-edit-desc" type="text" class="rounded border border-light-outline-variant px-3 py-2"></label>' +
            '<div class="flex justify-end gap-2 pt-2">' +
              '<button type="button" id="sw-edit-cancel" class="px-4 py-2 rounded border border-light-outline-variant text-label-md">Cancel</button>' +
              '<button type="submit" class="px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md">Save Changes</button>' +
            '</div>' +
          '</form>' +
        '</div>';
      document.body.appendChild(m);
      document.getElementById('sw-edit-close').onclick = function () { m.hidden = true; };
      document.getElementById('sw-edit-cancel').onclick = function () { m.hidden = true; };
      document.getElementById('sw-edit-form').addEventListener('submit', submitEdit);
    }

    if (!document.getElementById('sw-del-modal')) {
      const m = document.createElement('div');
      m.id = 'sw-del-modal';
      m.hidden = true;
      m.className = 'fixed inset-0 z-50 bg-[#171816]/45 flex items-center justify-center p-4';
      m.innerHTML =
        '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-sm w-full p-6 flex flex-col gap-4 shadow-xl">' +
          '<h2 class="font-headline text-headline-sm text-light-on-surface">Delete transaction?</h2>' +
          '<p id="sw-del-text" class="text-body-sm text-light-on-surface-variant"></p>' +
          '<div class="flex justify-end gap-2 pt-2">' +
            '<button type="button" id="sw-del-cancel" class="px-4 py-2 rounded border border-light-outline-variant text-label-md">Cancel</button>' +
            '<button type="button" id="sw-del-confirm" class="px-4 py-2 rounded bg-expense text-on-expense text-label-md">Delete</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(m);
      document.getElementById('sw-del-cancel').onclick = function () { m.hidden = true; };
      document.getElementById('sw-del-confirm').onclick = submitDelete;
    }
  }

  function openEdit(txn) {
    editingTxn = txn;
    document.getElementById('sw-edit-title').textContent = 'Edit Transaction #' + txn.id;
    document.getElementById('sw-edit-amount').value = txn.amount;
    document.getElementById('sw-edit-date').value = dmyToIso(txn.date);
    document.getElementById('sw-edit-desc').value = txn.description;
    const catWrap = document.getElementById('sw-edit-cat-wrap');
    if (txn.type === 'expense') {
      catWrap.hidden = false;
      document.getElementById('sw-edit-cat').value = String(txn.categoryIndex);
    } else {
      catWrap.hidden = true;
    }
    document.getElementById('sw-edit-modal').hidden = false;
  }

  async function submitEdit(e) {
    e.preventDefault();
    if (!editingTxn) return;
    const submitBtn = e.target ? e.target.querySelector('button[type="submit"]') : null;
    const amount = Number(document.getElementById('sw-edit-amount').value);
    const dateIso = document.getElementById('sw-edit-date').value;
    const description = document.getElementById('sw-edit-desc').value.trim();

    if (!Number.isFinite(amount) || amount <= 0) {
      window.SW_UI.showToast('error', 'Invalid amount', 'Please enter an amount greater than Rs. 0.');
      return;
    }
    if (!dateIso) {
      window.SW_UI.showToast('error', 'Invalid date', 'Please select a valid date.');
      return;
    }
    if (!description) {
      window.SW_UI.showToast('error', 'Missing description', 'Description cannot be empty.');
      return;
    }

    const payload = {
      amount: amount,
      date: isoToDmy(dateIso),
      description: description,
    };
    if (editingTxn.type === 'expense') {
      payload.category = Number(document.getElementById('sw-edit-cat').value);
    }
    if (submitBtn) submitBtn.disabled = true;
    try {
      const targetId = editingTxn.id;
      const res = await window.SW_API.put('/api/transactions/' + targetId, payload);
      document.getElementById('sw-edit-modal').hidden = true;
      window.SW_UI.showToast('success', 'Transaction updated', 'Record #' + targetId + ' saved.');
      (res.warnings || []).forEach(function (w) {
        window.SW_UI.showToast(w.level === 'exceeded' ? 'error' : 'warning', 'Alert', w.message);
      });
      await fetchAndRender();
    } catch (err) {
      window.SW_UI.showToast('error', 'Update failed', err.message);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  function openDelete(txn) {
    deletingTxn = txn;
    document.getElementById('sw-del-text').textContent = 'Permanently delete "' + txn.description + '" (' + formatRs(txn.amount) + ')?';
    document.getElementById('sw-del-modal').hidden = false;
  }

  async function submitDelete() {
    if (!deletingTxn) return;
    const confirmBtn = document.getElementById('sw-del-confirm');
    if (confirmBtn) confirmBtn.disabled = true;
    try {
      const targetId = deletingTxn.id;
      await window.SW_API.del('/api/transactions/' + targetId);
      document.getElementById('sw-del-modal').hidden = true;
      window.SW_UI.showToast('info', 'Transaction deleted', 'Record #' + targetId + ' removed.');
      await fetchAndRender();
    } catch (err) {
      window.SW_UI.showToast('error', 'Delete failed', err.message);
    } finally {
      if (confirmBtn) confirmBtn.disabled = false;
    }
  }

  function renderSummaryStrip(res) {
    const strip = document.getElementById('sw-txn-summary');
    if (!strip) return;
    strip.innerHTML =
      '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3">' +
        '<p class="text-label-sm text-light-on-surface-variant">Shown Income</p>' +
        '<p class="font-headline text-headline-sm text-income tabular-nums mt-0.5">' + formatRs(res.totalIncome || 0, { showSign: (res.totalIncome || 0) > 0 }) + '</p>' +
      '</div>' +
      '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3">' +
        '<p class="text-label-sm text-light-on-surface-variant">Shown Expenses</p>' +
        '<p class="font-headline text-headline-sm text-expense tabular-nums mt-0.5">' + formatRs(-(res.totalExpense || 0)) + '</p>' +
      '</div>' +
      '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3">' +
        '<p class="text-label-sm text-light-on-surface-variant">Net Flow</p>' +
        '<p class="font-headline text-headline-sm tabular-nums mt-0.5 ' + ((res.net || 0) >= 0 ? 'text-income' : 'text-expense') + '">' + formatRs(res.net || 0, { showSign: (res.net || 0) > 0 }) + '</p>' +
      '</div>' +
      '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3">' +
        '<p class="text-label-sm text-light-on-surface-variant">Records Shown</p>' +
        '<p class="font-headline text-headline-sm text-light-on-surface tabular-nums mt-0.5">' + res.shownCount + ' <span class="text-body-sm font-normal text-light-on-surface-variant">of ' + res.totalCount + '</span></p>' +
      '</div>';
  }

  function renderResults(res) {
    itemsCache = res.transactions || [];
    renderSummaryStrip(res);
    const resultsEl = document.getElementById('sw-txn-results');
    const monthSel = document.getElementById('sw-f-month');
    if (monthSel && res.availableMonths) {
      const cur = state.month;
      monthSel.innerHTML = '<option value="all">All Months</option>' + res.availableMonths.map(function (m) {
        return '<option value="' + m + '"' + (cur === m ? ' selected' : '') + '>' + escapeHtml(formatMonthLabel(m, true)) + '</option>';
      }).join('');
    }
    if (!resultsEl) return;

    const isMobile = /mobile/i.test(window.location.pathname);
    const addHref = isMobile ? 'code__add_income_expense_mobile.html' : 'code__add_income_expense_desktop.html';

    if (res.totalCount === 0) {
      resultsEl.innerHTML =
        '<div class="p-12 text-center flex flex-col items-center gap-3">' +
          '<div class="w-48 h-32 rounded border border-light-outline-variant overflow-hidden bg-light-surface-container-low"><img src="assets/images/image_1.png" alt="Empty ledger" class="w-full h-full object-cover"></div>' +
          '<h2 class="font-headline text-headline-sm text-light-on-surface">No transactions recorded yet</h2>' +
          '<p class="text-body-sm text-light-on-surface-variant max-w-md">Add your first income or expense entry to start building your ledger.</p>' +
          '<a href="' + addHref + '" class="px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md">Add Transaction</a>' +
        '</div>';
      return;
    }

    if (itemsCache.length === 0) {
      resultsEl.innerHTML =
        '<div class="p-12 text-center flex flex-col items-center gap-2">' +
          '<h2 class="font-headline text-headline-sm text-light-on-surface">No matching transactions found</h2>' +
          '<p class="text-body-sm text-light-on-surface-variant">Try clearing your search query or adjusting the active filters.</p>' +
          '<button type="button" id="sw-reset-filters" class="mt-2 px-4 py-2 rounded border border-light-outline-variant text-label-md">Reset Filters</button>' +
        '</div>';
      document.getElementById('sw-reset-filters').onclick = function () {
        state = { search: '', type: 'all', category: 'all', month: 'all', sort: 'newest' };
        document.getElementById('sw-f-search').value = '';
        document.getElementById('sw-f-type').value = 'all';
        document.getElementById('sw-f-cat').value = 'all';
        document.getElementById('sw-f-month').value = 'all';
        document.getElementById('sw-f-sort').value = 'newest';
        fetchAndRender().catch(function (err) {
          window.SW_UI.showToast('error', 'Failed to reset filters', err.message);
        });
      };
      return;
    }

    const desktopRows = itemsCache.map(function (t) {
      const isInc = t.type === 'income';
      const badgeCls = isInc ? 'bg-income-container text-on-income-container' : (CATEGORY_BADGE_CLASSES[t.categoryIndex] || '');
      const icon = isInc ? 'arrow-down-left' : (CATEGORY_ICONS[t.categoryIndex] || 'receipt');
      return (
        '<tr class="hover:bg-light-surface-container-low/70 transition-colors">' +
          '<td class="py-3 px-4 font-mono text-mono-sm text-light-on-surface-variant">#' + t.id + '</td>' +
          '<td class="py-3 px-4 font-medium text-light-on-surface min-w-[180px]">' + escapeHtml(t.description) + '</td>' +
          '<td class="py-3 px-4 whitespace-nowrap"><span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-label-sm ' + badgeCls + '"><i data-lucide="' + icon + '" class="w-3 h-3"></i>' + escapeHtml(isInc ? 'Income' : t.category) + '</span></td>' +
          '<td class="py-3 px-4 text-body-sm text-light-on-surface-variant whitespace-nowrap tabular-nums">' + escapeHtml(formatDateDisplay(t.date, currentUser.dateFormat)) + '</td>' +
          '<td class="py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap ' + (isInc ? 'text-income' : 'text-expense') + '">' + formatRs(isInc ? t.amount : -t.amount, { showSign: isInc }) + '</td>' +
          '<td class="py-3 px-4 text-right whitespace-nowrap">' +
            '<button type="button" data-edit="' + t.id + '" class="p-1.5 rounded text-light-on-surface-variant hover:text-light-primary hover:bg-light-primary-container" aria-label="Edit"><i data-lucide="pencil" class="w-4 h-4"></i></button>' +
            '<button type="button" data-del="' + t.id + '" class="p-1.5 rounded text-light-on-surface-variant hover:text-expense hover:bg-expense-container" aria-label="Delete"><i data-lucide="trash-2" class="w-4 h-4"></i></button>' +
          '</td>' +
        '</tr>'
      );
    }).join('');

    const mobileCards = itemsCache.map(function (t) {
      const isInc = t.type === 'income';
      const badgeCls = isInc ? 'bg-income-container text-on-income-container' : (CATEGORY_BADGE_CLASSES[t.categoryIndex] || '');
      const icon = isInc ? 'arrow-down-left' : (CATEGORY_ICONS[t.categoryIndex] || 'receipt');
      return (
        '<div class="p-4 flex flex-col gap-2.5">' +
          '<div class="flex items-start justify-between gap-2">' +
            '<div class="flex items-center gap-2.5 min-w-0">' +
              '<span class="w-9 h-9 rounded-lg inline-flex items-center justify-center shrink-0 ' + badgeCls + '"><i data-lucide="' + icon + '" class="w-4 h-4"></i></span>' +
              '<div class="min-w-0"><p class="font-medium text-light-on-surface truncate">' + escapeHtml(t.description) + '</p><p class="text-body-sm text-light-on-surface-variant">' + escapeHtml(isInc ? 'Income' : t.category) + ' · ' + escapeHtml(formatDateDisplay(t.date, currentUser.dateFormat)) + '</p></div>' +
            '</div>' +
            '<span class="font-semibold tabular-nums shrink-0 ' + (isInc ? 'text-income' : 'text-expense') + '">' + formatRs(isInc ? t.amount : -t.amount, { showSign: isInc }) + '</span>' +
          '</div>' +
          '<div class="flex items-center justify-between pt-2 border-t border-light-outline-variant/60">' +
            '<span class="font-mono text-mono-sm text-light-on-surface-variant">#' + t.id + '</span>' +
            '<div class="flex items-center gap-2">' +
              '<button type="button" data-edit="' + t.id + '" class="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant text-label-sm text-light-on-surface"><i data-lucide="pencil" class="w-3.5 h-3.5"></i>Edit</button>' +
              '<button type="button" data-del="' + t.id + '" class="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-expense-container text-on-expense-container text-label-sm"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i>Delete</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    resultsEl.innerHTML =
      '<div class="hidden md:block overflow-x-auto"><table class="w-full text-left border-collapse">' +
        '<thead class="bg-light-surface-container-low border-b border-light-outline-variant"><tr class="text-label-sm uppercase text-light-on-surface-variant">' +
          '<th class="py-3 px-4">ID</th><th class="py-3 px-4">Description</th><th class="py-3 px-4">Category</th><th class="py-3 px-4">Date</th><th class="py-3 px-4 text-right">Amount</th><th class="py-3 px-4 text-right">Actions</th>' +
        '</tr></thead>' +
        '<tbody class="divide-y divide-light-outline-variant text-body-md">' + desktopRows + '</tbody>' +
      '</table></div>' +
      '<div class="md:hidden divide-y divide-light-outline-variant">' + mobileCards + '</div>' +
      '<footer class="px-5 py-3 bg-light-surface-container-low border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-body-sm">' +
        '<span>Showing <strong>' + res.shownCount + '</strong> of ' + res.totalCount + ' record(s)</span>' +
        '<span class="tabular-nums">Net of shown: <strong class="' + (res.net >= 0 ? 'text-income' : 'text-expense') + '">' + formatRs(res.net, { showSign: res.net > 0 }) + '</strong></span>' +
      '</footer>';

    resultsEl.querySelectorAll('[data-edit]').forEach(function (btn) {
      btn.onclick = function () {
        const id = Number(btn.getAttribute('data-edit'));
        const txn = itemsCache.find(function (x) { return x.id === id; });
        if (txn) openEdit(txn);
      };
    });
    resultsEl.querySelectorAll('[data-del]').forEach(function (btn) {
      btn.onclick = function () {
        const id = Number(btn.getAttribute('data-del'));
        const txn = itemsCache.find(function (x) { return x.id === id; });
        if (txn) openDelete(txn);
      };
    });
    window.SW_UI.refreshIcons();
    window.SW_UI.markReady();
  }

  async function fetchAndRender() {
    const id = ++txnReqId;
    const resultsEl = document.getElementById('sw-txn-results');
    if (resultsEl) resultsEl.classList.add('sw-is-refreshing');
    const qs = new URLSearchParams(state).toString();
    try {
      const res = await window.SW_API.get('/api/transactions?' + qs);
      if (id !== txnReqId) return;
      renderResults(res);
    } finally {
      if (id === txnReqId && resultsEl) resultsEl.classList.remove('sw-is-refreshing');
    }
  }

  function buildShell() {
    const main = document.querySelector('main');
    if (!main) return;
    main.innerHTML =
      '<div class="flex flex-col gap-gutter-md sw-animate-in">' +
        '<section id="sw-txn-summary" class="grid grid-cols-2 lg:grid-cols-4 gap-3"></section>' +
        '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">' +
          '<label class="md:col-span-4 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Search</span><input id="sw-f-search" type="search" placeholder="Description, category, or ID..." class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"></label>' +
          '<label class="md:col-span-2 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Type</span><select id="sw-f-type" class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"><option value="all">All Types</option><option value="income">Income</option><option value="expense">Expense</option></select></label>' +
          '<label class="md:col-span-2 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Category</span><select id="sw-f-cat" class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"><option value="all">All Categories</option>' + CATEGORY_NAMES.map(function (c, i) { return '<option value="' + i + '">' + c + '</option>'; }).join('') + '</select></label>' +
          '<label class="md:col-span-2 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Month</span><select id="sw-f-month" class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"><option value="all">All Months</option></select></label>' +
          '<label class="md:col-span-2 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Sort</span><select id="sw-f-sort" class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="highest">Highest amount</option><option value="lowest">Lowest amount</option></select></label>' +
        '</section>' +
        '<section id="sw-txn-results" class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden"><div class="p-8 text-center text-body-sm text-light-on-surface-variant">Loading transactions...</div></section>' +
      '</div>';

    let timer = null;
    document.getElementById('sw-f-search').addEventListener('input', function (e) {
      state.search = e.target.value;
      clearTimeout(timer);
      timer = setTimeout(function () {
        fetchAndRender().catch(function (err) {
          window.SW_UI.showToast('error', 'Search failed', err.message);
        });
      }, 180);
    });
    ['sw-f-type', 'sw-f-cat', 'sw-f-month', 'sw-f-sort'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function (e) {
        const key = id.replace('sw-f-', '');
        state[key === 'cat' ? 'category' : key] = e.target.value;
        fetchAndRender().catch(function (err) {
          window.SW_UI.showToast('error', 'Filter failed', err.message);
        });
      });
    });
  }

  document.addEventListener('DOMContentLoaded', async function () {
    currentUser = await window.SW_AUTH.requireSession();
    if (!currentUser) return;
    ensureModals();
    buildShell();
    try {
      await fetchAndRender();
    } catch (err) {
      window.SW_UI.showLoadError('Failed to load transactions', err.message);
      window.SW_UI.showToast('error', 'Failed to load transactions', err.message);
    } finally {
      window.SW_UI.markReady();
    }
  });
})();

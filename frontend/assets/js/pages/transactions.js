(function () {
  const { escapeHtml, formatRs, formatDateDisplay, formatMonthLabel, dmyToIso, isoToDmy, CATEGORY_NAMES, CATEGORY_ICONS, CATEGORY_BADGE_CLASSES } = window.SW_FMT;

  const PAGE_SIZE = 50;
  let currentUser = null;
  let state = { search: '', type: 'all', category: 'all', month: 'all', sort: 'newest' };
  let itemsCache = [];
  let visibleCount = PAGE_SIZE;
  let editingTxn = null;
  let txnReqId = 0;
  let lastResponseMeta = null;

  // Pending deletions waiting for the 6-second Undo toast to expire or page unload
  const pendingDeletes = new Map(); // id -> { txn, toast, committed }

  function readStateFromUrl() {
    const p = new URLSearchParams(window.location.search || '');
    state.search = p.get('search') || '';
    state.type = ['all', 'income', 'expense'].includes(p.get('type')) ? p.get('type') : 'all';
    const cat = p.get('category');
    state.category = (cat !== null && ['all', '0', '1', '2', '3', '4'].includes(cat)) ? cat : 'all';
    state.month = p.get('month') || 'all';
    state.sort = ['newest', 'oldest', 'highest', 'lowest'].includes(p.get('sort')) ? p.get('sort') : 'newest';
    return p.get('focus') === 'search';
  }

  function writeStateToUrl() {
    const p = new URLSearchParams();
    if (state.search.trim()) p.set('search', state.search.trim());
    if (state.type !== 'all') p.set('type', state.type);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.month !== 'all') p.set('month', state.month);
    if (state.sort !== 'newest') p.set('sort', state.sort);
    const qs = p.toString();
    const next = window.location.pathname + (qs ? '?' + qs : '') + (window.location.hash || '');
    try {
      window.history.replaceState(null, '', next);
    } catch (_) {}
  }

  function visibleItems() {
    return itemsCache.filter(function (t) { return !pendingDeletes.has(t.id); });
  }

  function computeSummary(list) {
    let inc = 0;
    let exp = 0;
    list.forEach(function (t) {
      if (t.type === 'income') inc += Number(t.amount) || 0;
      else exp += Number(t.amount) || 0;
    });
    return { inc: inc, exp: exp, net: inc - exp, count: list.length };
  }

  function commitPendingDelete(id, useKeepalive) {
    const entry = pendingDeletes.get(id);
    if (!entry || entry.committed) return;
    entry.committed = true;
    pendingDeletes.delete(id);

    if (useKeepalive) {
      try {
        fetch('/api/transactions/' + id, {
          method: 'DELETE',
          keepalive: true,
          credentials: 'same-origin',
          headers: { 'X-Requested-With': 'SpendWise' },
        });
      } catch (_) {}
      return;
    }

    window.SW_API.del('/api/transactions/' + id, undefined, { suppressRedirect: true })
      .then(function () {
        itemsCache = itemsCache.filter(function (t) { return t.id !== id; });
        if (lastResponseMeta) {
          lastResponseMeta.totalCount = Math.max(0, (lastResponseMeta.totalCount || 0) - 1);
        }
        renderListFromCache();
      })
      .catch(function (err) {
        window.SW_UI.showToast('error', 'Delete failed', err.message || 'Could not remove transaction #' + id + '.');
        renderListFromCache();
      });
  }

  function flushAllPendingDeletes() {
    Array.from(pendingDeletes.keys()).forEach(function (id) {
      commitPendingDelete(id, true);
    });
  }

  window.addEventListener('pagehide', flushAllPendingDeletes);
  window.addEventListener('beforeunload', flushAllPendingDeletes);

  function scheduleUndoDelete(txn) {
    if (pendingDeletes.has(txn.id)) return;
    const entry = { txn: txn, committed: false, toast: null };
    pendingDeletes.set(txn.id, entry);
    renderListFromCache();

    const toast = window.SW_UI.showToast(
      'info',
      'Transaction deleted',
      '"' + txn.description + '" (' + formatRs(txn.amount) + ') removed.',
      {
        duration: 6000,
        actionLabel: 'Undo',
        onAction: function () {
          if (entry.committed) return;
          pendingDeletes.delete(txn.id);
          renderListFromCache();
          window.SW_UI.showToast('success', 'Restored', 'Transaction #' + txn.id + ' was restored.');
        },
        onDismiss: function (reason) {
          if (reason === 'action') return;
          commitPendingDelete(txn.id, false);
        },
      }
    );
    entry.toast = toast;
  }

  function exportCsv() {
    const list = visibleItems();
    if (list.length === 0) {
      window.SW_UI.showToast('warning', 'Nothing to export', 'No transactions match your current filters.');
      return;
    }
    function csvCell(val) {
      let s = String(val == null ? '' : val);
      // Guard against spreadsheet formula injection
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    }
    const header = ['ID', 'Date', 'Type', 'Category', 'Description', 'Amount (PKR)'];
    const rows = list.map(function (t) {
      const signed = t.type === 'income' ? Number(t.amount).toFixed(2) : (-Number(t.amount)).toFixed(2);
      return [
        t.id,
        dmyToIso(t.date) || t.date,
        t.type,
        t.type === 'income' ? 'Income' : t.category,
        t.description,
        signed,
      ].map(csvCell).join(',');
    });
    const csv = '\uFEFF' + header.join(',') + '\r\n' + rows.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'spendwise-transactions.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    window.SW_UI.showToast('success', 'CSV exported', list.length + ' transaction(s) downloaded.');
  }

  function ensureModals() {
    let m = document.getElementById('sw-edit-modal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'sw-edit-modal';
    m.hidden = true;
    m.style.display = 'none';
    m.setAttribute('aria-hidden', 'true');
    m.setAttribute('data-sw-modal', '1');
    m.dataset.swDestroyOnClose = '1';
    m.className = 'sw-sheet-backdrop sw-modal-hidden';
    m.innerHTML =
      '<div class="sw-sheet-panel sw-sheet-panel--structured">' +
        '<header class="sw-sheet-header items-center">' +
          '<h2 id="sw-edit-title" class="font-headline text-headline-sm text-light-on-surface">Edit Transaction</h2>' +
          '<button type="button" id="sw-edit-close" aria-label="Close edit dialog" class="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded hover:bg-light-surface-container-low text-light-on-surface-variant text-xl leading-none">&times;</button>' +
        '</header>' +
        '<form id="sw-edit-form" class="flex flex-col flex-1 min-h-0" novalidate>' +
          '<div class="sw-sheet-body">' +
            '<label class="flex flex-col gap-1"><span class="font-label text-label-md">Amount (PKR)</span><input id="sw-edit-amount" type="number" inputmode="decimal" step="0.01" min="0.01" class="w-full rounded border border-light-outline-variant px-3 py-2.5 tabular-nums text-right"></label>' +
            '<label id="sw-edit-cat-wrap" class="flex flex-col gap-1"><span class="font-label text-label-md">Category</span><select id="sw-edit-cat" class="w-full rounded border border-light-outline-variant px-3 py-2.5">' +
              CATEGORY_NAMES.map(function (c, i) { return '<option value="' + i + '">' + c + '</option>'; }).join('') +
            '</select></label>' +
            '<label class="flex flex-col gap-1"><span class="font-label text-label-md">Date</span><input id="sw-edit-date" type="date" class="w-full rounded border border-light-outline-variant px-3 py-2.5"></label>' +
            '<label class="flex flex-col gap-1"><span class="font-label text-label-md">Description</span><input id="sw-edit-desc" type="text" class="w-full rounded border border-light-outline-variant px-3 py-2.5"></label>' +
          '</div>' +
          '<footer class="sw-sheet-footer">' +
            '<button type="button" id="sw-edit-cancel" class="flex-1 sm:flex-none px-4 py-2 rounded border border-light-outline-variant text-label-md min-h-[44px]">Cancel</button>' +
            '<button type="submit" id="sw-edit-submit" class="flex-1 sm:flex-none px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md min-h-[44px]">Save Changes</button>' +
          '</footer>' +
        '</form>' +
      '</div>';
    document.body.appendChild(m);
    document.getElementById('sw-edit-close').onclick = function () { window.SW_UI.closeModal('sw-edit-modal'); };
    document.getElementById('sw-edit-cancel').onclick = function () { window.SW_UI.closeModal('sw-edit-modal'); };
    document.getElementById('sw-edit-form').addEventListener('submit', submitEdit);

    const amt = document.getElementById('sw-edit-amount');
    const desc = document.getElementById('sw-edit-desc');
    const dt = document.getElementById('sw-edit-date');
    amt.addEventListener('blur', function () {
      const v = Number(amt.value);
      window.SW_UI.setFieldError(amt, (!Number.isFinite(v) || v <= 0) ? 'Enter an amount greater than Rs. 0.00.' : '');
    });
    dt.addEventListener('blur', function () {
      window.SW_UI.setFieldError(dt, dt.value ? '' : 'Please select a date.');
    });
    desc.addEventListener('blur', function () {
      window.SW_UI.setFieldError(desc, desc.value.trim() ? '' : 'Description cannot be empty.');
    });
    return m;
  }

  function openEdit(txn) {
    editingTxn = txn;
    const modal = ensureModals();
    document.getElementById('sw-edit-title').textContent = 'Edit Transaction #' + txn.id;
    const amt = document.getElementById('sw-edit-amount');
    const dt = document.getElementById('sw-edit-date');
    const desc = document.getElementById('sw-edit-desc');
    amt.value = Number(txn.amount).toFixed(2);
    dt.value = dmyToIso(txn.date);
    desc.value = txn.description;
    window.SW_UI.setFieldError(amt, '');
    window.SW_UI.setFieldError(dt, '');
    window.SW_UI.setFieldError(desc, '');
    const catWrap = document.getElementById('sw-edit-cat-wrap');
    if (txn.type === 'expense') {
      catWrap.hidden = false;
      document.getElementById('sw-edit-cat').value = String(txn.categoryIndex);
    } else {
      catWrap.hidden = true;
    }
    window.SW_UI.openModal('sw-edit-modal');
  }

  async function submitEdit(e) {
    e.preventDefault();
    if (!editingTxn) return;
    const amtEl = document.getElementById('sw-edit-amount');
    const dtEl = document.getElementById('sw-edit-date');
    const descEl = document.getElementById('sw-edit-desc');
    const submitBtn = document.getElementById('sw-edit-submit');

    const amount = Number(amtEl.value);
    const dateIso = dtEl.value;
    const description = descEl.value.trim();

    let bad = false;
    if (!Number.isFinite(amount) || amount <= 0) {
      window.SW_UI.setFieldError(amtEl, 'Enter an amount greater than Rs. 0.00.');
      bad = true;
    }
    if (!dateIso) {
      window.SW_UI.setFieldError(dtEl, 'Please select a date.');
      bad = true;
    }
    if (!description) {
      window.SW_UI.setFieldError(descEl, 'Description cannot be empty.');
      bad = true;
    }
    if (bad) return;

    const payload = { amount: amount, date: isoToDmy(dateIso), description: description };
    if (editingTxn.type === 'expense') {
      payload.category = Number(document.getElementById('sw-edit-cat').value);
    }
    window.SW_UI.setButtonLoading(submitBtn, true, 'Saving…');
    try {
      const targetId = editingTxn.id;
      const res = await window.SW_API.put('/api/transactions/' + targetId, payload, { suppressRedirect: true });
      window.SW_UI.showToast('success', 'Transaction updated', 'Record #' + targetId + ' saved.');
      (res.warnings || []).forEach(function (w) {
        window.SW_UI.showToast(w.level === 'exceeded' ? 'error' : 'warning', 'Budget Alert', w.message);
      });
      await fetchAndRender();
    } catch (err) {
      window.SW_UI.showToast('error', 'Update failed', err.message);
    } finally {
      window.SW_UI.setButtonLoading(submitBtn, false);
      window.SW_UI.closeModal('sw-edit-modal');
    }
  }

  function renderFilterChips() {
    const chipsEl = document.getElementById('sw-filter-chips');
    if (!chipsEl) return;
    const chips = [];
    if (state.search.trim()) chips.push({ key: 'search', label: 'Search: "' + state.search.trim() + '"' });
    if (state.type !== 'all') chips.push({ key: 'type', label: 'Type: ' + (state.type === 'income' ? 'Income' : 'Expense') });
    if (state.category !== 'all') chips.push({ key: 'category', label: 'Category: ' + (CATEGORY_NAMES[Number(state.category)] || state.category) });
    if (state.month !== 'all') chips.push({ key: 'month', label: 'Month: ' + formatMonthLabel(state.month, true) });
    if (state.sort !== 'newest') chips.push({ key: 'sort', label: 'Sort: ' + state.sort });

    if (chips.length === 0) {
      chipsEl.hidden = true;
      chipsEl.innerHTML = '';
      return;
    }
    chipsEl.hidden = false;
    chipsEl.innerHTML =
      chips.map(function (c) {
        return (
          '<button type="button" data-clear-chip="' + c.key + '" aria-label="Remove filter ' + escapeHtml(c.label) + '" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-light-primary-container text-light-on-primary-container text-label-sm hover:opacity-85 min-h-[32px]">' +
            '<span>' + escapeHtml(c.label) + '</span>' +
            '<i data-lucide="x" class="w-3.5 h-3.5"></i>' +
          '</button>'
        );
      }).join('') +
      '<button type="button" id="sw-clear-all-chips" class="inline-flex items-center px-2.5 py-1 rounded border border-light-outline-variant text-label-sm text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low min-h-[32px]">Clear all</button>';

    chipsEl.querySelectorAll('[data-clear-chip]').forEach(function (btn) {
      btn.onclick = function () {
        const key = btn.getAttribute('data-clear-chip');
        if (key === 'search') { state.search = ''; document.getElementById('sw-f-search').value = ''; }
        else if (key === 'type') { state.type = 'all'; document.getElementById('sw-f-type').value = 'all'; }
        else if (key === 'category') { state.category = 'all'; document.getElementById('sw-f-cat').value = 'all'; }
        else if (key === 'month') { state.month = 'all'; document.getElementById('sw-f-month').value = 'all'; }
        else if (key === 'sort') { state.sort = 'newest'; document.getElementById('sw-f-sort').value = 'newest'; }
        visibleCount = PAGE_SIZE;
        writeStateToUrl();
        fetchAndRender().catch(handleFetchError);
      };
    });
    document.getElementById('sw-clear-all-chips').onclick = resetAllFilters;
    window.SW_UI.refreshIcons();
  }

  function resetAllFilters() {
    state = { search: '', type: 'all', category: 'all', month: 'all', sort: 'newest' };
    visibleCount = PAGE_SIZE;
    document.getElementById('sw-f-search').value = '';
    document.getElementById('sw-f-type').value = 'all';
    document.getElementById('sw-f-cat').value = 'all';
    document.getElementById('sw-f-month').value = 'all';
    document.getElementById('sw-f-sort').value = 'newest';
    writeStateToUrl();
    fetchAndRender().catch(handleFetchError);
  }

  function groupByDate(list) {
    const groups = [];
    const map = new Map();
    list.forEach(function (t) {
      const key = t.date;
      if (!map.has(key)) {
        const g = { date: key, items: [], net: 0 };
        map.set(key, g);
        groups.push(g);
      }
      const g = map.get(key);
      g.items.push(t);
      g.net += t.type === 'income' ? Number(t.amount) : -Number(t.amount);
    });
    return groups;
  }

  function renderSummaryStrip(sum, totalAll) {
    const strip = document.getElementById('sw-txn-summary');
    if (!strip) return;
    strip.innerHTML =
      '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3">' +
        '<p class="text-label-sm text-light-on-surface-variant">Shown Income</p>' +
        '<p class="font-headline text-headline-sm text-income tabular-nums mt-0.5">' + formatRs(sum.inc, { showSign: sum.inc > 0 }) + '</p>' +
      '</div>' +
      '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3">' +
        '<p class="text-label-sm text-light-on-surface-variant">Shown Expenses</p>' +
        '<p class="font-headline text-headline-sm text-expense tabular-nums mt-0.5">' + formatRs(-sum.exp) + '</p>' +
      '</div>' +
      '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3">' +
        '<p class="text-label-sm text-light-on-surface-variant">Net Flow</p>' +
        '<p class="font-headline text-headline-sm tabular-nums mt-0.5 ' + (sum.net >= 0 ? 'text-income' : 'text-expense') + '">' + formatRs(sum.net, { showSign: sum.net > 0 }) + '</p>' +
      '</div>' +
      '<div class="sw-lift-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-4 py-3">' +
        '<p class="text-label-sm text-light-on-surface-variant">Records Shown</p>' +
        '<p class="font-headline text-headline-sm text-light-on-surface tabular-nums mt-0.5">' + sum.count + ' <span class="text-body-sm font-normal text-light-on-surface-variant">of ' + totalAll + '</span></p>' +
      '</div>';
  }

  let closeActiveSwipeRow = null;
  window.addEventListener('scroll', function () {
    if (typeof closeActiveSwipeRow === 'function') closeActiveSwipeRow(false);
  }, { passive: true });

  function wireMobileSwipeRows(root) {
    closeActiveSwipeRow = null;
    root.querySelectorAll('.sw-swipe-wrap').forEach(function (wrap) {
      const content = wrap.querySelector('.sw-swipe-content');
      if (!content) return;
      let startX = 0;
      let startY = 0;
      let dx = 0;
      let lockedAxis = null; // 'x' | 'y' | null
      let open = false;
      let ignoringTouch = false;

      const actions = wrap.querySelector('.sw-swipe-actions');
      function setOpen(nextOpen) {
        open = nextOpen;
        wrap.classList.toggle('is-swipe-open', open);
        wrap.classList.toggle('is-swipe-active', open);
        content.style.transform = open ? 'translateX(-128px)' : 'translateX(0px)';
        if (actions) {
          actions.setAttribute('aria-hidden', open ? 'false' : 'true');
          actions.querySelectorAll('button').forEach(function (btn) {
            btn.setAttribute('tabindex', open ? '0' : '-1');
          });
        }
        if (open) {
          if (closeActiveSwipeRow && closeActiveSwipeRow !== setOpen) closeActiveSwipeRow(false);
          closeActiveSwipeRow = setOpen;
        } else if (closeActiveSwipeRow === setOpen) {
          closeActiveSwipeRow = null;
        }
      }

      content.addEventListener('touchstart', function (e) {
        if (!e.touches || e.touches.length !== 1) return;
        const target = e.target;
        ignoringTouch = !!(target && target.closest && target.closest('button, a, input, select, textarea'));
        if (ignoringTouch) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        dx = 0;
        lockedAxis = null;
      }, { passive: true });

      content.addEventListener('touchmove', function (e) {
        if (ignoringTouch || !e.touches || e.touches.length !== 1) return;
        const moveX = e.touches[0].clientX - startX;
        const moveY = e.touches[0].clientY - startY;
        if (!lockedAxis) {
          if (Math.abs(moveX) < 10 && Math.abs(moveY) < 10) return;
          lockedAxis = Math.abs(moveX) > Math.abs(moveY) * 1.2 ? 'x' : 'y';
        }
        if (lockedAxis !== 'x') return;
        dx = moveX;
        const base = open ? -128 : 0;
        const next = Math.max(-128, Math.min(0, base + dx));
        wrap.classList.toggle('is-swipe-active', next < -2);
        content.style.transform = 'translateX(' + next + 'px)';
      }, { passive: true });

      function finishTouch() {
        if (!ignoringTouch && lockedAxis === 'x') {
          if (dx < -48) setOpen(true);
          else if (dx > 36) setOpen(false);
          else setOpen(open);
        }
        dx = 0;
        lockedAxis = null;
        ignoringTouch = false;
      }

      content.addEventListener('touchend', finishTouch, { passive: true });
      content.addEventListener('touchcancel', function () {
        if (!ignoringTouch) setOpen(open);
        dx = 0;
        lockedAxis = null;
        ignoringTouch = false;
      }, { passive: true });
    });
  }

  function renderListFromCache() {
    const resultsEl = document.getElementById('sw-txn-results');
    const liveEl = document.getElementById('sw-txn-live');
    if (!resultsEl) return;

    const allFiltered = visibleItems();
    const sum = computeSummary(allFiltered);
    const totalAll = lastResponseMeta ? (lastResponseMeta.totalCount || allFiltered.length) : allFiltered.length;
    renderSummaryStrip(sum, totalAll);
    renderFilterChips();

    if (liveEl) {
      liveEl.textContent = sum.count + ' matching transaction' + (sum.count === 1 ? '' : 's') + ' shown.';
    }

    const isMobile = window.SW_AUTH ? window.SW_AUTH.isMobileView() : (window.innerWidth < 768);
    const addHref = isMobile ? 'code__add_income_expense_mobile.html' : 'code__add_income_expense_desktop.html';

    if (totalAll === 0 && pendingDeletes.size === 0) {
      resultsEl.innerHTML = window.SW_UI.buildEmptyState({
        icon: 'receipt',
        title: 'No transactions recorded yet',
        description: 'Add your first income or expense entry to start building your ledger.',
        href: addHref,
        actionLabel: 'Add transaction',
        actionIcon: 'plus',
      });
      window.SW_UI.refreshIcons();
      return;
    }

    if (allFiltered.length === 0) {
      resultsEl.innerHTML = window.SW_UI.buildEmptyState({
        icon: 'search',
        title: 'No matching transactions found',
        description: 'Try adjusting your search query or clearing the active filters.',
        actionId: 'sw-reset-filters',
        actionLabel: 'Clear filters',
      });
      const rb = document.getElementById('sw-reset-filters');
      if (rb) rb.onclick = resetAllFilters;
      window.SW_UI.refreshIcons();
      return;
    }

    const batch = allFiltered.slice(0, visibleCount);
    const hasMore = allFiltered.length > batch.length;
    const remaining = allFiltered.length - batch.length;
    const groups = groupByDate(batch);

    const desktopHtml = groups.map(function (g) {
      const rows = g.items.map(function (t) {
        const isInc = t.type === 'income';
        const badgeCls = isInc ? 'bg-income-container text-on-income-container' : (CATEGORY_BADGE_CLASSES[t.categoryIndex] || '');
        const icon = isInc ? 'arrow-down-left' : (CATEGORY_ICONS[t.categoryIndex] || 'receipt');
        return (
          '<tr class="hover:bg-light-surface-container-low/70 transition-colors">' +
            '<td class="py-3 px-4 font-mono text-mono-sm text-light-on-surface-variant">#' + t.id + '</td>' +
            '<td class="py-3 px-4 font-medium text-light-on-surface min-w-[180px]">' + escapeHtml(t.description) + '</td>' +
            '<td class="py-3 px-4 whitespace-nowrap"><span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-label-sm ' + badgeCls + '"><i data-lucide="' + icon + '" class="w-3 h-3"></i>' + escapeHtml(isInc ? 'Income' : t.category) + '</span></td>' +
            '<td class="py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap ' + (isInc ? 'text-income' : 'text-expense') + '">' + formatRs(isInc ? t.amount : -t.amount, { showSign: isInc }) + '</td>' +
            '<td class="py-3 px-4 text-right whitespace-nowrap">' +
              '<button type="button" data-edit="' + t.id + '" class="p-2 rounded text-light-on-surface-variant hover:text-light-primary hover:bg-light-primary-container" aria-label="Edit transaction #' + t.id + '"><i data-lucide="pencil" class="w-4 h-4"></i></button>' +
              '<button type="button" data-del="' + t.id + '" class="p-2 rounded text-light-on-surface-variant hover:text-expense hover:bg-expense-container" aria-label="Delete transaction #' + t.id + '"><i data-lucide="trash-2" class="w-4 h-4"></i></button>' +
            '</td>' +
          '</tr>'
        );
      }).join('');
      return (
        '<tr class="bg-light-surface-container-low border-y border-light-outline-variant">' +
          '<th colspan="3" scope="colgroup" class="py-2 px-4 text-left text-label-sm font-semibold text-light-on-surface">' + escapeHtml(formatDateDisplay(g.date, currentUser.dateFormat)) + ' <span class="font-normal text-light-on-surface-variant">(' + g.items.length + ')</span></th>' +
          '<th class="py-2 px-4 text-right text-label-sm font-semibold tabular-nums ' + (g.net >= 0 ? 'text-income' : 'text-expense') + '">' + formatRs(g.net, { showSign: g.net > 0 }) + '</th>' +
          '<th></th>' +
        '</tr>' + rows
      );
    }).join('');

    const mobileHtml = groups.map(function (g) {
      const cards = g.items.map(function (t) {
        const isInc = t.type === 'income';
        const badgeCls = isInc ? 'bg-income-container text-on-income-container' : (CATEGORY_BADGE_CLASSES[t.categoryIndex] || '');
        const icon = isInc ? 'arrow-down-left' : (CATEGORY_ICONS[t.categoryIndex] || 'receipt');
        return (
          '<div class="sw-swipe-wrap border-b border-light-outline-variant last:border-b-0">' +
            '<div class="sw-swipe-actions" aria-hidden="true">' +
              '<button type="button" tabindex="-1" data-edit="' + t.id + '" class="w-16 bg-light-primary text-light-on-primary text-label-sm font-semibold flex flex-col items-center justify-center gap-0.5"><i data-lucide="pencil" class="w-4 h-4"></i>Edit</button>' +
              '<button type="button" tabindex="-1" data-del="' + t.id + '" class="w-16 bg-expense text-on-expense text-label-sm font-semibold flex flex-col items-center justify-center gap-0.5"><i data-lucide="trash-2" class="w-4 h-4"></i>Delete</button>' +
            '</div>' +
            '<div class="sw-swipe-content p-3.5 sm:p-4 flex flex-col gap-2.5">' +
              '<div class="flex items-start justify-between gap-2 min-w-0">' +
                '<div class="flex items-center gap-2.5 min-w-0 flex-1">' +
                  '<span class="w-9 h-9 rounded-lg inline-flex items-center justify-center shrink-0 ' + badgeCls + '"><i data-lucide="' + icon + '" class="w-4 h-4"></i></span>' +
                  '<div class="min-w-0 flex-1"><p class="font-medium text-light-on-surface truncate">' + escapeHtml(t.description) + '</p><p class="text-body-sm text-light-on-surface-variant truncate">' + escapeHtml(isInc ? 'Income' : t.category) + ' · #' + t.id + '</p></div>' +
                '</div>' +
                '<span class="font-semibold tabular-nums text-right shrink-0 text-body-sm sm:text-body-md ' + (isInc ? 'text-income' : 'text-expense') + '">' + formatRs(isInc ? t.amount : -t.amount, { showSign: isInc }) + '</span>' +
              '</div>' +
              '<div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/60">' +
                '<button type="button" data-edit="' + t.id + '" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded border border-light-outline-variant text-label-sm text-light-on-surface"><i data-lucide="pencil" class="w-3.5 h-3.5"></i>Edit</button>' +
                '<button type="button" data-del="' + t.id + '" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded bg-expense-container text-on-expense-container text-label-sm"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i>Delete</button>' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }).join('');
      return (
        '<div>' +
          '<div class="px-3.5 sm:px-4 py-2 bg-light-surface-container-low border-y border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-label-sm">' +
            '<span class="font-semibold text-light-on-surface">' + escapeHtml(formatDateDisplay(g.date, currentUser.dateFormat)) + ' (' + g.items.length + ')</span>' +
            '<span class="font-semibold tabular-nums ' + (g.net >= 0 ? 'text-income' : 'text-expense') + '">' + formatRs(g.net, { showSign: g.net > 0 }) + '</span>' +
          '</div>' +
          cards +
        '</div>'
      );
    }).join('');

    resultsEl.innerHTML =
      '<div class="hidden md:block overflow-x-auto"><table class="w-full text-left border-collapse">' +
        '<thead class="bg-light-surface-container-low border-b border-light-outline-variant"><tr class="text-label-sm uppercase text-light-on-surface-variant">' +
          '<th class="py-3 px-4">ID</th><th class="py-3 px-4">Description</th><th class="py-3 px-4">Category</th><th class="py-3 px-4 text-right">Amount</th><th class="py-3 px-4 text-right">Actions</th>' +
        '</tr></thead>' +
        '<tbody class="divide-y divide-light-outline-variant text-body-md">' + desktopHtml + '</tbody>' +
      '</table></div>' +
      '<div class="md:hidden">' + mobileHtml + '</div>' +
      (hasMore
        ? '<div class="p-4 text-center border-t border-light-outline-variant bg-light-surface-container-lowest">' +
            '<button type="button" id="sw-load-more" class="px-5 py-2.5 min-h-[44px] rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary text-label-md text-light-on-surface font-medium">Load more (' + remaining + ' remaining)</button>' +
          '</div>'
        : '') +
      '<footer class="px-5 py-3 bg-light-surface-container-low border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-body-sm">' +
        '<span>Showing <strong>' + batch.length + '</strong> of ' + allFiltered.length + ' matching (' + totalAll + ' total)</span>' +
        '<span class="tabular-nums">Net of shown: <strong class="' + (sum.net >= 0 ? 'text-income' : 'text-expense') + '">' + formatRs(sum.net, { showSign: sum.net > 0 }) + '</strong></span>' +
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
        if (txn) scheduleUndoDelete(txn);
      };
    });
    const moreBtn = document.getElementById('sw-load-more');
    if (moreBtn) {
      moreBtn.onclick = function () {
        visibleCount += PAGE_SIZE;
        renderListFromCache();
      };
    }
    wireMobileSwipeRows(resultsEl);
    window.SW_UI.refreshIcons();
    window.SW_UI.markReady();
  }

  function handleFetchError(err) {
    window.SW_UI.showInlineBanner('Could not load transactions', err.message, function () {
      fetchAndRender().catch(handleFetchError);
    });
  }

  async function fetchAndRender() {
    const id = ++txnReqId;
    const resultsEl = document.getElementById('sw-txn-results');
    if (resultsEl && lastResponseMeta) resultsEl.classList.add('sw-is-refreshing');
    const qs = new URLSearchParams(state).toString();
    try {
      const res = await window.SW_API.get('/api/transactions?' + qs, { suppressRedirect: true });
      if (id !== txnReqId) return;
      itemsCache = res.transactions || [];
      lastResponseMeta = { totalCount: res.totalCount || 0, availableMonths: res.availableMonths || [] };
      const monthSel = document.getElementById('sw-f-month');
      if (monthSel && res.availableMonths) {
        monthSel.innerHTML = '<option value="all">All Months</option>' + res.availableMonths.map(function (m) {
          return '<option value="' + m + '"' + (state.month === m ? ' selected' : '') + '>' + escapeHtml(formatMonthLabel(m, true)) + '</option>';
        }).join('');
      }
      const main = document.querySelector('main');
      if (main) main.dataset.swHasData = '1';
      window.SW_UI.hideInlineBanner();
      renderListFromCache();
    } finally {
      if (id === txnReqId && resultsEl) resultsEl.classList.remove('sw-is-refreshing');
    }
  }

  function buildShell(focusSearch) {
    const main = document.querySelector('main');
    if (!main) return;
    main.innerHTML =
      '<div class="flex flex-col gap-gutter-md sw-animate-in">' +
        '<div id="sw-txn-live" class="sw-sr-only" aria-live="polite" aria-atomic="true"></div>' +
        '<section id="sw-txn-summary" class="grid grid-cols-2 lg:grid-cols-4 gap-3"></section>' +
        '<section class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 flex flex-col gap-3">' +
          '<div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">' +
            '<label class="md:col-span-4 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Search (press / to focus)</span><input id="sw-f-search" type="search" value="' + escapeHtml(state.search) + '" placeholder="Description, category, or ID..." class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md min-h-[42px]"></label>' +
            '<label class="md:col-span-2 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Type</span><select id="sw-f-type" class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md min-h-[42px]"><option value="all">All Types</option><option value="income">Income</option><option value="expense">Expense</option></select></label>' +
            '<label class="md:col-span-2 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Category</span><select id="sw-f-cat" class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md min-h-[42px]"><option value="all">All Categories</option>' + CATEGORY_NAMES.map(function (c, i) { return '<option value="' + i + '">' + c + '</option>'; }).join('') + '</select></label>' +
            '<label class="md:col-span-2 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Month</span><select id="sw-f-month" class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md min-h-[42px]"><option value="all">All Months</option></select></label>' +
            '<label class="md:col-span-2 flex flex-col gap-1"><span class="text-label-sm text-light-on-surface-variant">Sort</span><select id="sw-f-sort" class="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md min-h-[42px]"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="highest">Highest amount</option><option value="lowest">Lowest amount</option></select></label>' +
          '</div>' +
          '<div class="flex flex-wrap items-center justify-between gap-2 pt-1">' +
            '<div id="sw-filter-chips" class="flex flex-wrap items-center gap-2" hidden></div>' +
            '<button type="button" id="sw-export-csv" class="ml-auto inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary text-label-md text-light-on-surface font-medium"><i data-lucide="download" class="w-4 h-4"></i>Export CSV</button>' +
          '</div>' +
        '</section>' +
        '<section id="sw-txn-results" class="sw-depth-card bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">' +
          '<div class="p-4 flex flex-col gap-3">' + '<div class="sw-skeleton h-12 w-full"></div>'.repeat(5) + '</div>' +
        '</section>' +
      '</div>';

    document.getElementById('sw-f-type').value = state.type;
    document.getElementById('sw-f-cat').value = state.category;
    document.getElementById('sw-f-sort').value = state.sort;
    document.getElementById('sw-export-csv').onclick = exportCsv;

    let timer = null;
    const searchEl = document.getElementById('sw-f-search');
    searchEl.addEventListener('input', function (e) {
      state.search = e.target.value;
      visibleCount = PAGE_SIZE;
      writeStateToUrl();
      clearTimeout(timer);
      timer = setTimeout(function () {
        fetchAndRender().catch(handleFetchError);
      }, 180);
    });
    ['sw-f-type', 'sw-f-cat', 'sw-f-month', 'sw-f-sort'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function (e) {
        const key = id.replace('sw-f-', '');
        state[key === 'cat' ? 'category' : key] = e.target.value;
        visibleCount = PAGE_SIZE;
        writeStateToUrl();
        fetchAndRender().catch(handleFetchError);
      });
    });

    if (focusSearch) setTimeout(function () { searchEl.focus(); }, 60);
    window.SW_UI.refreshIcons();
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const focusSearch = readStateFromUrl();
    window.SW_UI.showSkeleton('transactions');
    window.SW_UI.markReady();
    currentUser = await window.SW_AUTH.requireSession();
    if (!currentUser) return;
    buildShell(focusSearch);
    try {
      await fetchAndRender();
    } catch (err) {
      window.SW_UI.showLoadError('Failed to load transactions', err.message, function () {
        fetchAndRender().catch(handleFetchError);
      });
    }
  });
})();

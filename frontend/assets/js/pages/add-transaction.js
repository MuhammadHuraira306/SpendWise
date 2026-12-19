(function () {
  const { formatRs, isoToDmy, todayIso, CATEGORY_NAMES, CATEGORY_ICONS, CATEGORY_COLORS } = window.SW_FMT;
  const LAST_CAT_KEY = 'sw_last_category';

  function yesterdayIso() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function loadLastCategory() {
    try {
      const v = Number(window.localStorage.getItem(LAST_CAT_KEY));
      if (Number.isInteger(v) && v >= 0 && v < CATEGORY_NAMES.length) return v;
    } catch (_) {}
    return 0;
  }

  function saveLastCategory(idx) {
    try { window.localStorage.setItem(LAST_CAT_KEY, String(idx)); } catch (_) {}
  }

  function wireForm(form, type, shouldAutoFocus) {
    if (!form) return;
    form.removeAttribute('onsubmit');
    form.setAttribute('novalidate', 'novalidate');

    const amountInput = form.querySelector('input[type="number"]');
    const dateInput = form.querySelector('input[type="date"]');
    const descInput = form.querySelector('input[type="text"]');
    if (amountInput) {
      amountInput.value = '';
      amountInput.setAttribute('step', '0.01');
      amountInput.setAttribute('min', '0.01');
      amountInput.setAttribute('inputmode', 'decimal');
      amountInput.classList.add('tabular-nums', 'text-right');
      amountInput.removeAttribute('aria-invalid');
      amountInput.classList.remove('border-expense');
    }
    if (dateInput) dateInput.value = todayIso();
    if (descInput) descInput.value = '';

    form.querySelectorAll('[role="alert"]').forEach(function (el) { el.hidden = true; });
    const oldToast = document.getElementById('income-toast');
    if (oldToast) oldToast.hidden = true;

    // Add Today / Yesterday quick date shortcuts
    if (dateInput && !dateInput.dataset.swDateShortcuts) {
      dateInput.dataset.swDateShortcuts = '1';
      const scRow = document.createElement('div');
      scRow.className = 'flex items-center gap-2 mt-1';
      scRow.innerHTML =
        '<button type="button" data-sw-date="today" class="px-2.5 py-1 min-h-[34px] rounded border border-light-outline-variant bg-light-surface-container-low text-label-sm text-light-on-surface hover:border-light-primary">Today</button>' +
        '<button type="button" data-sw-date="yesterday" class="px-2.5 py-1 min-h-[34px] rounded border border-light-outline-variant bg-light-surface-container-low text-label-sm text-light-on-surface hover:border-light-primary">Yesterday</button>';
      dateInput.parentNode.insertBefore(scRow, dateInput.nextSibling);
      scRow.querySelector('[data-sw-date="today"]').onclick = function () {
        dateInput.value = todayIso();
        window.SW_UI.setFieldError(dateInput, '');
      };
      scRow.querySelector('[data-sw-date="yesterday"]').onclick = function () {
        dateInput.value = yesterdayIso();
        window.SW_UI.setFieldError(dateInput, '');
      };
    }

    // Category chips (replaces dropdown / upgrades existing radios/buttons)
    let selectedCat = loadLastCategory();
    if (type === 'expense') {
      const catSelect = form.querySelector('select');
      const existingRadios = form.querySelectorAll('input[type="radio"]');
      if (catSelect) {
        catSelect.hidden = true;
        const wrap = document.createElement('div');
        wrap.className = 'flex flex-wrap gap-2 mt-1';
        wrap.setAttribute('role', 'radiogroup');
        wrap.setAttribute('aria-label', 'Expense category');
        wrap.innerHTML = CATEGORY_NAMES.map(function (name, idx) {
          return (
            '<button type="button" role="radio" aria-checked="' + (idx === selectedCat ? 'true' : 'false') + '" data-sw-cat-chip="' + idx + '" class="inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] rounded-md border text-label-md font-medium transition-colors">' +
              '<span class="w-5 h-5 rounded inline-flex items-center justify-center text-white shrink-0" style="background:' + CATEGORY_COLORS[idx] + '"><i data-lucide="' + CATEGORY_ICONS[idx] + '" class="w-3 h-3"></i></span>' +
              '<span>' + name + '</span>' +
            '</button>'
          );
        }).join('');
        catSelect.parentNode.insertBefore(wrap, catSelect.nextSibling);

        function syncChips() {
          catSelect.value = String(selectedCat);
          wrap.querySelectorAll('[data-sw-cat-chip]').forEach(function (btn) {
            const i = Number(btn.getAttribute('data-sw-cat-chip'));
            const active = i === selectedCat;
            btn.setAttribute('aria-checked', active ? 'true' : 'false');
            btn.className = 'inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] rounded-md border text-label-md font-medium transition-colors ' +
              (active
                ? 'border-light-primary bg-light-primary-container text-light-on-primary-container'
                : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary');
          });
        }
        wrap.querySelectorAll('[data-sw-cat-chip]').forEach(function (btn) {
          btn.onclick = function () {
            selectedCat = Number(btn.getAttribute('data-sw-cat-chip'));
            saveLastCategory(selectedCat);
            syncChips();
          };
        });
        syncChips();
      } else if (existingRadios.length > 0) {
        function syncRadioStyles() {
          existingRadios.forEach(function (r) {
            const lbl = r.closest('label');
            if (!lbl) return;
            if (r.checked) {
              lbl.classList.add('border-light-primary', 'bg-light-primary-container', 'text-light-on-primary-container');
              lbl.classList.remove('border-light-outline-variant', 'bg-light-surface-container-lowest', 'text-light-on-surface');
            } else {
              lbl.classList.remove('border-light-primary', 'bg-light-primary-container', 'text-light-on-primary-container');
              lbl.classList.add('border-light-outline-variant', 'bg-light-surface-container-lowest', 'text-light-on-surface');
            }
          });
        }
        existingRadios.forEach(function (r, idx) {
          if (idx === selectedCat || String(r.value) === CATEGORY_NAMES[selectedCat]) r.checked = true;
          r.addEventListener('change', function () {
            const valIdx = CATEGORY_NAMES.findIndex(function (c) { return c.toLowerCase() === String(r.value).toLowerCase(); });
            if (valIdx >= 0) { selectedCat = valIdx; saveLastCategory(valIdx); }
            else { selectedCat = idx; saveLastCategory(idx); }
            syncRadioStyles();
          });
        });
        syncRadioStyles();
      } else {
        const catButtons = form.querySelectorAll('button[type="button"]');
        catButtons.forEach(function (btn) {
          const txt = (btn.textContent || '').trim();
          const idx = CATEGORY_NAMES.findIndex(function (c) { return c.toLowerCase() === txt.toLowerCase(); });
          if (idx >= 0) {
            btn.dataset.swCatBtn = String(idx);
            btn.addEventListener('click', function () {
              selectedCat = idx;
              saveLastCategory(idx);
              form.querySelectorAll('button[data-sw-cat-btn]').forEach(function (other) {
                other.classList.remove('border-light-primary', 'bg-light-primary-container', 'text-light-on-primary-container');
              });
              btn.classList.add('border-light-primary', 'bg-light-primary-container', 'text-light-on-primary-container');
            });
            if (idx === selectedCat) {
              btn.classList.add('border-light-primary', 'bg-light-primary-container', 'text-light-on-primary-container');
            }
          }
        });
      }
    }

    // Inline blur validation
    if (amountInput) {
      amountInput.addEventListener('blur', function () {
        const v = Number(amountInput.value);
        window.SW_UI.setFieldError(amountInput, (!amountInput.value || !Number.isFinite(v) || v <= 0) ? 'Enter an amount greater than Rs. 0.00.' : '');
      });
    }
    if (dateInput) {
      dateInput.addEventListener('blur', function () {
        window.SW_UI.setFieldError(dateInput, dateInput.value ? '' : 'Please select a valid date.');
      });
    }
    if (descInput) {
      descInput.addEventListener('blur', function () {
        window.SW_UI.setFieldError(descInput, descInput.value.trim() ? '' : 'Description cannot be empty.');
      });
    }

    // Add "Save & add another" button next to primary submit inside its own wrapper (never add flex-wrap to a flex-col <form>)
    const submitBtn = form.querySelector('button[type="submit"]');
    let saveAnotherBtn = null;
    if (submitBtn && !form.querySelector('[data-sw-save-another]')) {
      saveAnotherBtn = document.createElement('button');
      saveAnotherBtn.type = 'button';
      saveAnotherBtn.dataset.swSaveAnother = '1';
      saveAnotherBtn.className = 'w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface text-label-md font-medium hover:border-light-primary transition-colors';
      saveAnotherBtn.textContent = 'Save & add another';
      const parent = submitBtn.parentElement;
      if (parent && parent.tagName === 'FORM') {
        const btnRow = document.createElement('div');
        btnRow.className = 'flex flex-col sm:flex-row gap-2 w-full mt-2';
        parent.insertBefore(btnRow, submitBtn);
        submitBtn.classList.remove('mt-2');
        submitBtn.classList.add('min-h-[44px]', 'sm:flex-1');
        btnRow.appendChild(submitBtn);
        btnRow.appendChild(saveAnotherBtn);
      } else if (parent) {
        parent.classList.add('flex', 'flex-col', 'sm:flex-row', 'flex-wrap', 'gap-2');
        submitBtn.classList.add('min-h-[44px]');
        parent.appendChild(saveAnotherBtn);
      }
    }

    let errEl = form.querySelector('.sw-form-err');
    if (!errEl) {
      errEl = document.createElement('div');
      errEl.className = 'sw-form-err px-3 py-2 rounded bg-expense-container text-on-expense-container text-[13px]';
      errEl.setAttribute('role', 'alert');
      errEl.hidden = true;
      form.appendChild(errEl);
    }

    const isMobile = window.SW_AUTH ? window.SW_AUTH.isMobileView() : (window.innerWidth < 768);

    async function doSubmit(stayOnForm) {
      errEl.hidden = true;
      const amount = Number(amountInput ? amountInput.value : 0);
      const dateIso = dateInput ? dateInput.value : '';
      const description = descInput ? descInput.value.trim() : '';

      let bad = false;
      if (!Number.isFinite(amount) || amount <= 0) {
        window.SW_UI.setFieldError(amountInput, 'Enter an amount greater than Rs. 0.00.');
        bad = true;
      }
      if (!dateIso) {
        window.SW_UI.setFieldError(dateInput, 'Please select a valid date.');
        bad = true;
      }
      if (!description) {
        window.SW_UI.setFieldError(descInput, 'Description cannot be empty.');
        bad = true;
      }
      if (bad) return;

      const payload = {
        type: type,
        amount: amount,
        date: isoToDmy(dateIso),
        description: description,
      };
      if (type === 'expense') {
        payload.category = selectedCat;
        saveLastCategory(selectedCat);
      }

      const activeBtn = stayOnForm && saveAnotherBtn ? saveAnotherBtn : submitBtn;
      window.SW_UI.setButtonLoading(activeBtn, true, 'Saving…');
      if (submitBtn) submitBtn.disabled = true;
      if (saveAnotherBtn) saveAnotherBtn.disabled = true;
      try {
        const res = await window.SW_API.post('/api/transactions', payload, { suppressRedirect: true });
        const t = res.transaction;
        window.SW_UI.showToast(
          'success',
          type === 'income' ? 'Income saved' : 'Expense saved',
          formatRs(t.amount) + ' — ' + t.description
        );
        (res.warnings || []).forEach(function (w) {
          window.SW_UI.showToast(
            w.level === 'exceeded' ? 'error' : 'warning',
            w.level === 'exceeded' ? 'Budget Exceeded' : 'Budget Warning',
            w.message
          );
        });
        if (amountInput) amountInput.value = '';
        if (descInput) descInput.value = '';
        if ((stayOnForm || !isMobile) && amountInput) {
          amountInput.focus();
        }
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      } finally {
        window.SW_UI.setButtonLoading(activeBtn, false);
        if (submitBtn) submitBtn.disabled = false;
        if (saveAnotherBtn) saveAnotherBtn.disabled = false;
      }
    }

    if (saveAnotherBtn) {
      saveAnotherBtn.onclick = function () {
        doSubmit(true);
      };
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      doSubmit(false);
    });

    if (shouldAutoFocus && !isMobile && amountInput && !form.hidden) {
      setTimeout(function () { amountInput.focus(); }, 60);
    }
    window.SW_UI.refreshIcons();
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    try {
      const explicitIncome = document.getElementById('form-income');
      const explicitExpense = document.getElementById('form-expense');
      if (explicitIncome || explicitExpense) {
        wireForm(explicitExpense, 'expense', true);
        wireForm(explicitIncome, 'income', false);
      } else {
        const forms = document.querySelectorAll('form');
        if (forms.length >= 2) {
          wireForm(forms[0], 'income', false);
          wireForm(forms[1], 'expense', true);
        } else if (forms.length === 1) {
          wireForm(forms[0], 'expense', true);
        }
      }
    } catch (err) {
      window.SW_UI.showLoadError('Failed to initialize form', err.message);
    } finally {
      window.SW_UI.markReady();
    }
  });
})();

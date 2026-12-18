(function () {
  const { formatRs, isoToDmy, todayIso, CATEGORY_NAMES } = window.SW_FMT;

  function wireForm(form, type) {
    if (!form) return;
    form.removeAttribute('onsubmit');

    // Clear pre-filled demo values and static validation error messages
    const amountInput = form.querySelector('input[type="number"]');
    const dateInput = form.querySelector('input[type="date"]');
    const descInput = form.querySelector('input[type="text"]');
    if (amountInput) {
      amountInput.value = '';
      amountInput.setAttribute('step', '0.01');
      amountInput.setAttribute('min', '0.01');
      amountInput.removeAttribute('aria-invalid');
      amountInput.classList.remove('border-expense');
    }
    if (dateInput) dateInput.value = todayIso();
    if (descInput) descInput.value = '';

    // Hide static validation alerts from the Stitch reference template
    form.querySelectorAll('[role="alert"]').forEach(function (el) { el.hidden = true; });
    const oldToast = document.getElementById('income-toast');
    if (oldToast) oldToast.hidden = true;

    let selectedCat = 0;
    const catSelect = form.querySelector('select');
    const catRadios = form.querySelectorAll('input[type="radio"]');
    const catButtons = form.querySelectorAll('button[type="button"]');

    if (type === 'expense' && catRadios.length > 0 && !catSelect) {
      function syncRadioStyles() {
        catRadios.forEach(function (r) {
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
      catRadios.forEach(function (r) {
        r.addEventListener('change', syncRadioStyles);
      });
      syncRadioStyles();
    } else if (type === 'expense' && catButtons.length >= 5 && !catSelect) {
      catButtons.forEach(function (btn) {
        const txt = (btn.textContent || '').trim();
        const idx = CATEGORY_NAMES.findIndex(function (c) { return c.toLowerCase() === txt.toLowerCase(); });
        if (idx >= 0) {
          btn.addEventListener('click', function () {
            selectedCat = idx;
            catButtons.forEach(function (other) {
              other.classList.remove('border-light-primary', 'bg-light-primary-container', 'text-light-on-primary-container');
            });
            btn.classList.add('border-light-primary', 'bg-light-primary-container', 'text-light-on-primary-container');
          });
        }
      });
    }

    let errEl = form.querySelector('.sw-form-err');
    if (!errEl) {
      errEl = document.createElement('div');
      errEl.className = 'sw-form-err px-3 py-2 rounded bg-expense-container text-on-expense-container text-[13px]';
      errEl.hidden = true;
      form.appendChild(errEl);
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errEl.hidden = true;

      const amount = Number(amountInput ? amountInput.value : 0);
      const dateIso = dateInput ? dateInput.value : '';
      const description = descInput ? descInput.value.trim() : '';

      if (!Number.isFinite(amount) || amount <= 0) {
        errEl.textContent = 'Please enter an amount greater than Rs. 0.';
        errEl.hidden = false;
        return;
      }
      if (!dateIso) {
        errEl.textContent = 'Please select a valid date.';
        errEl.hidden = false;
        return;
      }
      if (!description) {
        errEl.textContent = 'Description cannot be empty.';
        errEl.hidden = false;
        return;
      }

      const payload = {
        type: type,
        amount: amount,
        date: isoToDmy(dateIso),
        description: description,
      };
      if (type === 'expense') {
        if (catSelect) {
          payload.category = catSelect.value;
        } else if (catRadios.length > 0) {
          const checked = form.querySelector('input[type="radio"]:checked');
          payload.category = checked ? checked.value : CATEGORY_NAMES[0];
        } else {
          payload.category = selectedCat;
        }
      }

      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        const res = await window.SW_API.post('/api/transactions', payload);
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
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    try {
      const explicitIncome = document.getElementById('form-income');
      const explicitExpense = document.getElementById('form-expense');
      if (explicitIncome || explicitExpense) {
        wireForm(explicitIncome, 'income');
        wireForm(explicitExpense, 'expense');
      } else {
        const forms = document.querySelectorAll('form');
        if (forms.length >= 2) {
          wireForm(forms[0], 'income');
          wireForm(forms[1], 'expense');
        } else if (forms.length === 1) {
          wireForm(forms[0], 'expense');
        }
      }
    } catch (err) {
      window.SW_UI.showLoadError('Failed to initialize form', err.message);
    } finally {
      window.SW_UI.markReady();
    }
  });
})();

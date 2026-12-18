(function () {
  document.addEventListener('DOMContentLoaded', async function () {
    const user = await window.SW_AUTH.requireSession();
    if (!user) return;
    try {
    const forms = document.querySelectorAll('form');
    const profileForm = forms[0];
    const passwordForm = forms[1];
    const selects = document.querySelectorAll('select');
    const currencySelect = selects[0];
    const dateFmtSelect = selects[1];

    // Hydrate profile inputs
    if (profileForm) {
      profileForm.removeAttribute('onsubmit');
      const nameInput = profileForm.querySelector('input[type="text"]');
      const emailInput = profileForm.querySelector('input[type="email"]');
      if (nameInput) nameInput.value = user.name;
      if (emailInput) emailInput.value = user.email;

      profileForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const btn = profileForm.querySelector('button[type="submit"]');
        const activeUser = window.SW_USER || user;
        const nextName = nameInput ? nameInput.value.trim() : activeUser.name;
        const nextEmail = emailInput ? emailInput.value.trim() : activeUser.email;
        if (!nextName || !nextEmail) {
          window.SW_UI.showToast('error', 'Missing fields', 'Name and email cannot be empty.');
          return;
        }
        if (btn) btn.disabled = true;
        try {
          const res = await window.SW_API.put('/api/profile', {
            name: nextName,
            email: nextEmail,
            dateFormat: dateFmtSelect ? dateFmtSelect.value : activeUser.dateFormat,
          });
          window.SW_USER = res.user;
          window.SW_UI.hydrateUserChrome(res.user);
          window.SW_UI.showToast('success', 'Profile saved', 'Your account details were updated.');
        } catch (err) {
          window.SW_UI.showToast('error', 'Update failed', err.message);
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }

    // Lock currency to PKR (Rs.) per strict project requirement — no fake FX conversion
    if (currencySelect) {
      currencySelect.innerHTML = '<option value="PKR" selected>PKR — Pakistani Rupee (Rs.)</option>';
      currencySelect.disabled = true;
    }

    // Hydrate & save dateFormat immediately on change
    if (dateFmtSelect) {
      dateFmtSelect.innerHTML =
        '<option value="MMM DD, YYYY">MMM DD, YYYY (Dec 18, 2026)</option>' +
        '<option value="DD-MM-YYYY">DD-MM-YYYY (18-12-2026)</option>' +
        '<option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-18)</option>';
      dateFmtSelect.value = user.dateFormat || 'MMM DD, YYYY';
      dateFmtSelect.addEventListener('change', async function () {
        const activeUser = window.SW_USER || user;
        dateFmtSelect.disabled = true;
        try {
          const res = await window.SW_API.put('/api/profile', {
            name: activeUser.name,
            email: activeUser.email,
            dateFormat: dateFmtSelect.value,
          });
          window.SW_USER = res.user;
          window.SW_UI.showToast('success', 'Date format updated', 'Display preference saved.');
        } catch (err) {
          dateFmtSelect.value = activeUser.dateFormat || 'MMM DD, YYYY';
          window.SW_UI.showToast('error', 'Update failed', err.message);
        } finally {
          dateFmtSelect.disabled = false;
        }
      });
    }

    // Change Password form
    if (passwordForm) {
      passwordForm.removeAttribute('onsubmit');
      passwordForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const pws = passwordForm.querySelectorAll('input[type="password"]');
        const currentPassword = pws[0] ? pws[0].value : '';
        const newPassword = pws[1] ? pws[1].value : '';
        const confirmPassword = pws[2] ? pws[2].value : '';
        if (newPassword.length < 8) {
          window.SW_UI.showToast('error', 'Weak password', 'New password must be at least 8 characters.');
          return;
        }
        if (newPassword !== confirmPassword) {
          window.SW_UI.showToast('error', 'Mismatch', 'New password and confirmation do not match.');
          return;
        }
        const btn = passwordForm.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          await window.SW_API.put('/api/profile/password', { currentPassword, newPassword });
          pws.forEach(function (i) { i.value = ''; });
          window.SW_UI.showToast('success', 'Password updated', 'Your password has been changed securely.');
        } catch (err) {
          window.SW_UI.showToast('error', 'Password update failed', err.message);
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    } else {
      // Mobile settings layout (no <form> wrappers)
      const updatePwBtn = Array.from(document.querySelectorAll('button')).find(function (b) {
        return (b.textContent || '').trim().toLowerCase() === 'update password';
      });
      if (updatePwBtn) {
        updatePwBtn.addEventListener('click', async function () {
          const pws = document.querySelectorAll('input[type="password"]');
          const currentPassword = pws[0] ? pws[0].value : '';
          const newPassword = pws[1] ? pws[1].value : '';
          if (!currentPassword || !newPassword) {
            window.SW_UI.showToast('error', 'Missing fields', 'Enter both your current and new password.');
            return;
          }
          if (newPassword.length < 8) {
            window.SW_UI.showToast('error', 'Weak password', 'New password must be at least 8 characters.');
            return;
          }
          updatePwBtn.disabled = true;
          try {
            await window.SW_API.put('/api/profile/password', { currentPassword, newPassword });
            pws.forEach(function (i) { i.value = ''; });
            window.SW_UI.showToast('success', 'Password updated', 'Your password has been changed securely.');
          } catch (err) {
            window.SW_UI.showToast('error', 'Password update failed', err.message);
          } finally {
            updatePwBtn.disabled = false;
          }
        });
      }
    }

    // Delete Account modal (desktop existing modal, or dynamically created modal on mobile)
    let delModal = document.getElementById('delete-acct-modal');
    if (delModal) {
      const confirmBtn = Array.from(delModal.querySelectorAll('button')).find(function (b) {
        return (b.textContent || '').toLowerCase().includes('permanently delete');
      });
      const confirmInput = delModal.querySelector('input[type="text"]');
      if (confirmBtn) {
        confirmBtn.removeAttribute('onclick');
        confirmBtn.addEventListener('click', async function () {
          const val = confirmInput ? confirmInput.value.trim() : '';
          if (val !== 'DELETE') {
            window.SW_UI.showToast('error', 'Confirmation required', 'Please type DELETE to confirm.');
            return;
          }
          confirmBtn.disabled = true;
          try {
            await window.SW_API.del('/api/profile', { confirmation: 'DELETE' });
            window.SW_UI.clearAccountUi();
            window.SW_API.clearSessionToken();
            window.location.replace(window.SW_AUTH.loginUrl());
          } catch (err) {
            window.SW_UI.showToast('error', 'Delete failed', err.message);
          } finally {
            confirmBtn.disabled = false;
          }
        });
      }
    } else {
      const delTrigger = Array.from(document.querySelectorAll('button')).find(function (b) {
        return (b.textContent || '').trim().toLowerCase() === 'delete account';
      });
      if (delTrigger) {
        delModal = document.createElement('div');
        delModal.id = 'delete-acct-modal';
        delModal.hidden = true;
        delModal.className = 'fixed inset-0 z-50 bg-light-scrim/50 flex items-center justify-center p-4';
        delModal.innerHTML =
          '<div class="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col gap-3 shadow-lg">' +
            '<h3 class="font-headline text-headline-sm text-light-on-surface">Delete Account?</h3>' +
            '<p class="text-body-sm text-light-on-surface-variant">This permanently removes your account, transactions, and budgets. Type <strong>DELETE</strong> to confirm.</p>' +
            '<input id="sw-mobile-del-input" type="text" placeholder="Type DELETE" class="rounded border border-light-outline-variant px-3 py-2 text-body-md focus:border-expense focus:outline-none">' +
            '<div class="flex gap-2 pt-1">' +
              '<button id="sw-mobile-del-cancel" type="button" class="flex-1 py-2 rounded border border-light-outline-variant text-label-md text-light-on-surface">Cancel</button>' +
              '<button id="sw-mobile-del-confirm" type="button" class="flex-1 py-2 rounded bg-expense text-on-expense text-label-md">Delete</button>' +
            '</div>' +
          '</div>';
        document.body.appendChild(delModal);

        delTrigger.addEventListener('click', function () {
          delModal.hidden = false;
          const inp = document.getElementById('sw-mobile-del-input');
          if (inp) { inp.value = ''; inp.focus(); }
        });
        document.getElementById('sw-mobile-del-cancel').addEventListener('click', function () {
          delModal.hidden = true;
        });
        const mobConfirm = document.getElementById('sw-mobile-del-confirm');
        mobConfirm.addEventListener('click', async function () {
          const inp = document.getElementById('sw-mobile-del-input');
          if (!inp || inp.value.trim() !== 'DELETE') {
            window.SW_UI.showToast('error', 'Confirmation required', 'Please type DELETE to confirm.');
            return;
          }
          mobConfirm.disabled = true;
          try {
            await window.SW_API.del('/api/profile', { confirmation: 'DELETE' });
            window.SW_UI.clearAccountUi();
            window.SW_API.clearSessionToken();
            window.location.replace(window.SW_AUTH.loginUrl());
          } catch (err) {
            window.SW_UI.showToast('error', 'Delete failed', err.message);
          } finally {
            mobConfirm.disabled = false;
          }
        });
      }
    }

    } catch (err) {
      window.SW_UI.showLoadError('Failed to load settings', err.message);
    } finally {
      window.SW_UI.markReady();
    }
  });
})();

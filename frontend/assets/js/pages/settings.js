(function () {
  function syncThemeButtons() {
    const current = window.SW_THEME ? window.SW_THEME.get() : 'system';
    document.querySelectorAll('[data-sw-theme-opt]').forEach(function (btn) {
      const mode = btn.getAttribute('data-sw-theme-opt');
      const active = mode === current;
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
      if (active) {
        btn.classList.add('border-light-primary', 'bg-light-primary-container', 'text-light-on-primary-container', 'font-semibold');
        btn.classList.remove('border-light-outline-variant', 'bg-light-surface-container-low', 'text-light-on-surface');
      } else {
        btn.classList.remove('border-light-primary', 'bg-light-primary-container', 'text-light-on-primary-container', 'font-semibold');
        btn.classList.add('border-light-outline-variant', 'bg-light-surface-container-low', 'text-light-on-surface');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', async function () {
    // Wire Appearance switcher immediately so theme toggles work right away
    document.querySelectorAll('[data-sw-theme-opt]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (window.SW_THEME) window.SW_THEME.set(btn.getAttribute('data-sw-theme-opt'));
        syncThemeButtons();
      });
    });
    syncThemeButtons();
    window.addEventListener('sw-theme-change', syncThemeButtons);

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
        profileForm.setAttribute('novalidate', 'novalidate');
        const nameInput = profileForm.querySelector('input[type="text"]');
        const emailInput = profileForm.querySelector('input[type="email"]');
        if (nameInput) {
          nameInput.value = user.name;
          nameInput.addEventListener('blur', function () {
            window.SW_UI.setFieldError(nameInput, nameInput.value.trim() ? '' : 'Full name cannot be empty.');
          });
        }
        if (emailInput) {
          emailInput.value = user.email;
          emailInput.addEventListener('blur', function () {
            const v = emailInput.value.trim();
            window.SW_UI.setFieldError(emailInput, !v ? 'Email cannot be empty.' : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? 'Enter a valid email address.' : '');
          });
        }

        profileForm.addEventListener('submit', async function (e) {
          e.preventDefault();
          const btn = profileForm.querySelector('button[type="submit"]');
          const activeUser = window.SW_USER || user;
          const nextName = nameInput ? nameInput.value.trim() : activeUser.name;
          const nextEmail = emailInput ? emailInput.value.trim() : activeUser.email;
          let bad = false;
          if (!nextName) { window.SW_UI.setFieldError(nameInput, 'Full name cannot be empty.'); bad = true; }
          if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) { window.SW_UI.setFieldError(emailInput, 'Enter a valid email address.'); bad = true; }
          if (bad) return;
          window.SW_UI.setButtonLoading(btn, true, 'Saving…');
          try {
            const res = await window.SW_API.put('/api/profile', {
              name: nextName,
              email: nextEmail,
              dateFormat: dateFmtSelect ? dateFmtSelect.value : activeUser.dateFormat,
            }, { suppressRedirect: true });
            window.SW_USER = res.user;
            window.SW_UI.hydrateUserChrome(res.user);
            window.SW_UI.showToast('success', 'Profile saved', 'Your account details were updated.');
          } catch (err) {
            window.SW_UI.showToast('error', 'Update failed', err.message);
          } finally {
            window.SW_UI.setButtonLoading(btn, false);
          }
        });
      }

      if (currencySelect) {
        currencySelect.innerHTML = '<option value="PKR" selected>PKR — Pakistani Rupee (Rs.)</option>';
        currencySelect.disabled = true;
      }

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
            }, { suppressRedirect: true });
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

      // Change Password form (desktop)
      if (passwordForm) {
        passwordForm.removeAttribute('onsubmit');
        passwordForm.setAttribute('novalidate', 'novalidate');
        const pws = passwordForm.querySelectorAll('input[type="password"]');
        if (pws[0]) window.SW_UI.enhancePasswordInput(pws[0], { withStrengthMeter: false });
        if (pws[1]) window.SW_UI.enhancePasswordInput(pws[1], { withStrengthMeter: true });
        if (pws[2]) window.SW_UI.enhancePasswordInput(pws[2], { withStrengthMeter: false });

        if (pws[1]) {
          pws[1].addEventListener('blur', function () {
            window.SW_UI.setFieldError(pws[1], pws[1].value && pws[1].value.length < 8 ? 'New password must be at least 8 characters.' : '');
          });
        }
        if (pws[2]) {
          pws[2].addEventListener('blur', function () {
            window.SW_UI.setFieldError(pws[2], pws[2].value && pws[1] && pws[2].value !== pws[1].value ? 'Passwords do not match.' : '');
          });
        }

        passwordForm.addEventListener('submit', async function (e) {
          e.preventDefault();
          const currentPassword = pws[0] ? pws[0].value : '';
          const newPassword = pws[1] ? pws[1].value : '';
          const confirmPassword = pws[2] ? pws[2].value : '';
          let bad = false;
          if (!currentPassword) { window.SW_UI.setFieldError(pws[0], 'Current password is required.'); bad = true; }
          if (newPassword.length < 8) { window.SW_UI.setFieldError(pws[1], 'New password must be at least 8 characters.'); bad = true; }
          if (newPassword !== confirmPassword) { window.SW_UI.setFieldError(pws[2], 'Passwords do not match.'); bad = true; }
          if (bad) return;
          const btn = passwordForm.querySelector('button[type="submit"]');
          window.SW_UI.setButtonLoading(btn, true, 'Updating…');
          try {
            await window.SW_API.put('/api/profile/password', { currentPassword, newPassword }, { suppressRedirect: true });
            pws.forEach(function (i) { i.value = ''; i.dispatchEvent(new Event('input')); window.SW_UI.setFieldError(i, ''); });
            window.SW_UI.showToast('success', 'Password updated', 'Other active sessions were signed out.');
          } catch (err) {
            window.SW_UI.showToast('error', 'Password update failed', err.message);
          } finally {
            window.SW_UI.setButtonLoading(btn, false);
          }
        });
      } else {
        // Mobile settings layout
        const pws = Array.from(document.querySelectorAll('input[type="password"]'));
        if (pws[0]) window.SW_UI.enhancePasswordInput(pws[0], { withStrengthMeter: false });
        if (pws[1]) window.SW_UI.enhancePasswordInput(pws[1], { withStrengthMeter: true });

        const updatePwBtn = Array.from(document.querySelectorAll('button')).find(function (b) {
          return (b.textContent || '').trim().toLowerCase() === 'update password';
        });
        if (updatePwBtn) {
          updatePwBtn.addEventListener('click', async function () {
            const currentPassword = pws[0] ? pws[0].value : '';
            const newPassword = pws[1] ? pws[1].value : '';
            let bad = false;
            if (!currentPassword) { window.SW_UI.setFieldError(pws[0], 'Current password is required.'); bad = true; }
            if (newPassword.length < 8) { window.SW_UI.setFieldError(pws[1], 'New password must be at least 8 characters.'); bad = true; }
            if (bad) return;
            window.SW_UI.setButtonLoading(updatePwBtn, true, 'Updating…');
            try {
              await window.SW_API.put('/api/profile/password', { currentPassword, newPassword }, { suppressRedirect: true });
              pws.forEach(function (i) { i.value = ''; i.dispatchEvent(new Event('input')); window.SW_UI.setFieldError(i, ''); });
              window.SW_UI.showToast('success', 'Password updated', 'Other active sessions were signed out.');
            } catch (err) {
              window.SW_UI.showToast('error', 'Password update failed', err.message);
            } finally {
              window.SW_UI.setButtonLoading(updatePwBtn, false);
            }
          });
        }
      }

      // Delete Account modal (accessible focus trap & Esc close)
      let delModal = document.getElementById('delete-acct-modal');
      if (delModal) {
        delModal.hidden = true;
        delModal.style.display = 'none';
        delModal.setAttribute('aria-hidden', 'true');
        delModal.setAttribute('data-sw-modal', '1');
        delModal.classList.remove('flex', 'items-center', 'justify-center', 'p-4');
        delModal.classList.add('sw-sheet-backdrop', 'sw-modal-hidden');
        const inner = delModal.firstElementChild;
        if (inner) inner.classList.add('sw-sheet-panel');

        const confirmBtn = Array.from(delModal.querySelectorAll('button')).find(function (b) {
          return (b.textContent || '').toLowerCase().includes('permanently delete');
        });
        const cancelBtn = Array.from(delModal.querySelectorAll('button')).find(function (b) {
          return (b.textContent || '').trim().toLowerCase() === 'cancel';
        });
        const triggerBtn = Array.from(document.querySelectorAll('button')).find(function (b) {
          return (b.textContent || '').trim().toLowerCase() === 'delete account';
        });
        const confirmInput = delModal.querySelector('input[type="text"]');
        const pwConfirmInput = delModal.querySelector('input[type="password"]');
        if (pwConfirmInput) window.SW_UI.enhancePasswordInput(pwConfirmInput, { withStrengthMeter: false });
        if (triggerBtn) {
          triggerBtn.removeAttribute('onclick');
          triggerBtn.onclick = function () {
            if (confirmInput) {
              confirmInput.value = '';
              window.SW_UI.setFieldError(confirmInput, '');
            }
            if (pwConfirmInput) {
              pwConfirmInput.value = '';
              window.SW_UI.setFieldError(pwConfirmInput, '');
            }
            window.SW_UI.openModal('delete-acct-modal');
          };
        }
        if (cancelBtn) {
          cancelBtn.removeAttribute('onclick');
          cancelBtn.onclick = function () { window.SW_UI.closeModal('delete-acct-modal'); };
        }
        if (confirmBtn) {
          confirmBtn.removeAttribute('onclick');
          confirmBtn.addEventListener('click', async function () {
            const val = confirmInput ? confirmInput.value.trim() : '';
            const currentPassword = pwConfirmInput ? pwConfirmInput.value : '';
            if (val !== 'DELETE') {
              window.SW_UI.setFieldError(confirmInput, 'Type DELETE to confirm.');
              return;
            }
            if (!currentPassword) {
              window.SW_UI.setFieldError(pwConfirmInput, 'Current password is required.');
              return;
            }
            window.SW_UI.setButtonLoading(confirmBtn, true, 'Deleting…');
            let deleted = false;
            try {
              await window.SW_API.del('/api/profile', { confirmation: 'DELETE', currentPassword }, { suppressRedirect: true });
              deleted = true;
            } catch (err) {
              window.SW_UI.showToast('error', 'Delete failed', err.message);
            } finally {
              window.SW_UI.setButtonLoading(confirmBtn, false);
              window.SW_UI.closeModal('delete-acct-modal');
            }
            if (deleted) {
              window.SW_UI.clearAccountUi();
              window.SW_API.clearSessionToken();
              window.location.replace(window.SW_AUTH.loginUrl());
            }
          });
        }
      } else {
        const delTrigger = Array.from(document.querySelectorAll('button')).find(function (b) {
          return (b.textContent || '').trim().toLowerCase() === 'delete account';
        });
        if (delTrigger) {
          function openMobileDeleteModal() {
            const existing = document.getElementById('delete-acct-modal');
            if (existing) existing.remove();
            const m = document.createElement('div');
            m.id = 'delete-acct-modal';
            m.hidden = true;
            m.style.display = 'none';
            m.setAttribute('aria-hidden', 'true');
            m.setAttribute('data-sw-modal', '1');
            m.dataset.swDestroyOnClose = '1';
            m.className = 'sw-sheet-backdrop sw-modal-hidden';
            m.innerHTML =
              '<div class="sw-sheet-panel sw-sheet-panel--structured">' +
                '<header class="sw-sheet-header items-center">' +
                  '<h3 class="font-headline text-headline-sm text-light-on-surface">Delete Account?</h3>' +
                  '<button id="sw-mobile-del-close" type="button" aria-label="Close delete dialog" class="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded hover:bg-light-surface-container-low text-xl leading-none text-light-on-surface-variant shrink-0">&times;</button>' +
                '</header>' +
                '<div class="sw-sheet-body">' +
                  '<p class="text-body-sm text-light-on-surface-variant">This permanently removes your account, transactions, and budgets. Enter your current password and type <strong>DELETE</strong> to confirm.</p>' +
                  '<input id="sw-mobile-del-password" type="password" placeholder="Current password" autocomplete="current-password" class="w-full rounded border border-light-outline-variant px-3 py-2.5 text-body-md">' +
                  '<input id="sw-mobile-del-input" type="text" placeholder="Type DELETE" class="w-full rounded border border-light-outline-variant px-3 py-2.5 text-body-md">' +
                '</div>' +
                '<footer class="sw-sheet-footer">' +
                  '<button id="sw-mobile-del-cancel" type="button" class="flex-1 py-2.5 min-h-[44px] rounded border border-light-outline-variant text-label-md text-light-on-surface">Cancel</button>' +
                  '<button id="sw-mobile-del-confirm" type="button" class="flex-1 py-2.5 min-h-[44px] rounded bg-expense text-on-expense text-label-md">Delete</button>' +
                '</footer>' +
              '</div>';
            document.body.appendChild(m);

            const pwInp = document.getElementById('sw-mobile-del-password');
            const inp = document.getElementById('sw-mobile-del-input');
            window.SW_UI.enhancePasswordInput(pwInp, { withStrengthMeter: false });

            document.getElementById('sw-mobile-del-close').addEventListener('click', function () {
              window.SW_UI.closeModal('delete-acct-modal');
            });
            document.getElementById('sw-mobile-del-cancel').addEventListener('click', function () {
              window.SW_UI.closeModal('delete-acct-modal');
            });
            const mobConfirm = document.getElementById('sw-mobile-del-confirm');
            mobConfirm.addEventListener('click', async function () {
              const currentPassword = pwInp.value;
              if (!currentPassword) { window.SW_UI.setFieldError(pwInp, 'Current password is required.'); return; }
              if (inp.value.trim() !== 'DELETE') { window.SW_UI.setFieldError(inp, 'Type DELETE to confirm.'); return; }
              window.SW_UI.setButtonLoading(mobConfirm, true, 'Deleting…');
              let deleted = false;
              try {
                await window.SW_API.del('/api/profile', { confirmation: 'DELETE', currentPassword }, { suppressRedirect: true });
                deleted = true;
              } catch (err) {
                window.SW_UI.showToast('error', 'Delete failed', err.message);
              } finally {
                window.SW_UI.setButtonLoading(mobConfirm, false);
                window.SW_UI.closeModal('delete-acct-modal');
              }
              if (deleted) {
                window.SW_UI.clearAccountUi();
                window.SW_API.clearSessionToken();
                window.location.replace(window.SW_AUTH.loginUrl());
              }
            });
            window.SW_UI.openModal('delete-acct-modal');
          }

          delTrigger.addEventListener('click', openMobileDeleteModal);
        }
      }
      window.SW_UI.refreshIcons();
    } catch (err) {
      window.SW_UI.showLoadError('Failed to load settings', err.message);
    } finally {
      window.SW_UI.markReady();
    }
  });
})();

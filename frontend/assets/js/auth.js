(function () {
  const PAIRED_PAGES = [
    ['code__dashboard_desktop.html', 'code__dashboard_mobile.html'],
    ['code__transactions_desktop.html', 'code__transactions_mobile.html'],
    ['code__add_income_expense_desktop.html', 'code__add_income_expense_mobile.html'],
    ['code__budgets_desktop.html', 'code__budgets_mobile.html'],
    ['code__analytics_desktop.html', 'code__analytics_mobile.html'],
    ['code__spending_predictions_desktop.html', 'code__spending_predictions_mobile.html'],
    ['code__settings_desktop.html', 'code__settings_mobile.html'],
    ['code__login_desktop.html', 'code__login_mobile.html'],
    ['code__create_account_desktop.html', 'code__create_account_mobile.html'],
  ];

  function isMobileView() {
    return window.innerWidth < 768;
  }

  function loginUrl() {
    return isMobileView() ? 'code__login_mobile.html' : 'code__login_desktop.html';
  }

  function dashboardUrl() {
    return isMobileView() ? 'code__dashboard_mobile.html' : 'code__dashboard_desktop.html';
  }

  function getCurrentFilename() {
    const parts = (window.location.pathname || '').split('/');
    return (parts[parts.length - 1] || '').toLowerCase();
  }

  function redirectIfBreakpointCrossed() {
    const file = getCurrentFilename();
    const mobile = isMobileView();
    for (let i = 0; i < PAIRED_PAGES.length; i++) {
      const desktopName = PAIRED_PAGES[i][0];
      const mobileName = PAIRED_PAGES[i][1];
      if (file === desktopName && mobile) {
        window.location.replace(mobileName + window.location.search + window.location.hash);
        return;
      }
      if (file === mobileName && !mobile) {
        window.location.replace(desktopName + window.location.search + window.location.hash);
        return;
      }
    }
  }

  let lastWidth = window.innerWidth;
  let resizeTimer = null;
  window.addEventListener('resize', function () {
    const nextWidth = window.innerWidth;
    if (nextWidth === lastWidth) return;
    const wasMobile = lastWidth < 768;
    const nowMobile = nextWidth < 768;
    lastWidth = nextWidth;
    if (wasMobile === nowMobile) return;
    const activeTag = (document.activeElement && document.activeElement.tagName || '').toUpperCase();
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(redirectIfBreakpointCrossed, 200);
  });

  // Prevent browser back/forward cache (bfcache) from showing a previous user's screen after logout
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) {
      const path = window.location.pathname.toLowerCase();
      const isAuthPage = path.includes('login') || path.includes('create_account') || path.includes('forgot_password') || path.includes('registration_success');
      if (!isAuthPage) {
        document.documentElement.classList.add('sw-booting');
        if (window.SW_UI && window.SW_UI.clearAccountUi) window.SW_UI.clearAccountUi();
        window.location.reload();
      }
    }
  });

  async function requireSession() {
    try {
      const res = await window.SW_API.get('/api/auth/me', { suppress401Redirect: true });
      window.SW_USER = res.user;
      window.SW_UI.hydrateUserChrome(res.user);
      window.SW_UI.wireLogoutLinks();
      return res.user;
    } catch (err) {
      const status = err && typeof err.status === 'number' ? err.status : 0;
      if (status === 401) {
        if (window.SW_UI && window.SW_UI.clearAccountUi) window.SW_UI.clearAccountUi();
        if (window.SW_UI && window.SW_UI.markReady) window.SW_UI.markReady();
        window.SW_API.clearSessionToken();
        window.location.replace(loginUrl());
        return null;
      }
      if (status === 0) {
        if (window.SW_UI && window.SW_UI.markReady) window.SW_UI.markReady();
        if (window.SW_UI && window.SW_UI.showInlineBanner) {
          window.SW_UI.showInlineBanner(
            'Unable to reach SpendWise server',
            'Check your connection and retry. Your page stays open so you do not lose context.',
            function () { window.location.reload(); }
          );
        }
        return null;
      }
      if (status >= 500) {
        if (window.SW_UI && window.SW_UI.markReady) window.SW_UI.markReady();
        if (window.SW_UI && window.SW_UI.showInlineBanner) {
          window.SW_UI.showInlineBanner(
            'Server error (' + status + ')',
            (err && err.message) || 'Something went wrong on the server. Please retry.',
            function () { window.location.reload(); }
          );
        }
        return null;
      }
      // 403 and other 4xx errors: keep the page and show a toast
      if (window.SW_UI && window.SW_UI.markReady) window.SW_UI.markReady();
      if (window.SW_UI && window.SW_UI.showToast) {
        window.SW_UI.showToast('error', 'Request error (' + status + ')', (err && err.message) || 'Could not verify your session.');
      }
      return null;
    }
  }

  function revealPage() {
    if (window.SW_UI && window.SW_UI.markReady) window.SW_UI.markReady();
    else document.documentElement.classList.remove('sw-booting');
  }

  function initLoginPage() {
    const form = document.querySelector('form');
    if (!form) {
      revealPage();
      return;
    }
    form.removeAttribute('onsubmit');

    window.SW_API.get('/api/auth/me', { suppress401Redirect: true })
      .then(function () {
        revealPage();
        window.location.replace(dashboardUrl());
      })
      .catch(function () {
        revealPage();
      });

    const emailEl = form.querySelector('input[type="email"]');
    const pwInput = form.querySelector('input[type="password"]');
    if (pwInput && window.SW_UI && window.SW_UI.enhancePasswordInput) {
      window.SW_UI.enhancePasswordInput(pwInput, { withStrengthMeter: false });
    }
    if (emailEl && window.SW_UI) {
      emailEl.addEventListener('blur', function () {
        const v = emailEl.value.trim();
        if (!v) window.SW_UI.setFieldError(emailEl, 'Email address is required.');
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) window.SW_UI.setFieldError(emailEl, 'Enter a valid email address.');
        else window.SW_UI.setFieldError(emailEl, '');
      });
    }
    if (pwInput && window.SW_UI) {
      pwInput.addEventListener('blur', function () {
        window.SW_UI.setFieldError(pwInput, pwInput.value ? '' : 'Password is required.');
      });
    }

    let errEl = document.getElementById('sw-auth-error');
    if (!errEl) {
      errEl = document.createElement('div');
      errEl.id = 'sw-auth-error';
      errEl.hidden = true;
      errEl.setAttribute('role', 'alert');
      errEl.className = 'px-3 py-2.5 rounded bg-expense-container text-on-expense-container text-[13px] border border-expense/30';
      form.insertBefore(errEl, form.firstChild);
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errEl.hidden = true;
      const rememberEl = form.querySelector('input[type="checkbox"]');
      const submitBtn = form.querySelector('button[type="submit"]');

      const email = emailEl ? emailEl.value.trim() : '';
      const password = pwInput ? pwInput.value : '';
      const rememberMe = rememberEl ? !!rememberEl.checked : false;

      let bad = false;
      if (!email) {
        if (window.SW_UI) window.SW_UI.setFieldError(emailEl, 'Email address is required.');
        bad = true;
      }
      if (!password) {
        if (window.SW_UI) window.SW_UI.setFieldError(pwInput, 'Password is required.');
        bad = true;
      }
      if (bad) return;

      if (window.SW_UI) window.SW_UI.setButtonLoading(submitBtn, true, 'Signing in…');
      else if (submitBtn) submitBtn.disabled = true;
      try {
        await window.SW_API.post(
          '/api/auth/login',
          { email, password, rememberMe },
          { suppress401Redirect: true }
        );
        window.location.replace(dashboardUrl());
      } catch (err) {
        errEl.textContent = err.message || 'Invalid email or password.';
        errEl.hidden = false;
      } finally {
        if (window.SW_UI) window.SW_UI.setButtonLoading(submitBtn, false);
        else if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  function initSignupPage() {
    const form = document.querySelector('form');
    if (!form) {
      revealPage();
      return;
    }
    form.removeAttribute('onsubmit');

    const nameInput = form.querySelector('input[type="text"]');
    const emailInput = form.querySelector('input[type="email"]');
    const pwInputs = form.querySelectorAll('input[type="password"]');
    const pwMain = pwInputs[0] || null;
    const pwConfirm = pwInputs[1] || null;

    if (pwMain && window.SW_UI && window.SW_UI.enhancePasswordInput) {
      window.SW_UI.enhancePasswordInput(pwMain, { withStrengthMeter: true });
    }
    if (pwConfirm && window.SW_UI && window.SW_UI.enhancePasswordInput) {
      window.SW_UI.enhancePasswordInput(pwConfirm, { withStrengthMeter: false });
    }

    if (window.SW_UI) {
      if (nameInput) {
        nameInput.addEventListener('blur', function () {
          window.SW_UI.setFieldError(nameInput, nameInput.value.trim() ? '' : 'Full name is required.');
        });
      }
      if (emailInput) {
        emailInput.addEventListener('blur', function () {
          const v = emailInput.value.trim();
          if (!v) window.SW_UI.setFieldError(emailInput, 'Email address is required.');
          else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) window.SW_UI.setFieldError(emailInput, 'Enter a valid email address.');
          else window.SW_UI.setFieldError(emailInput, '');
        });
      }
      if (pwMain) {
        pwMain.addEventListener('blur', function () {
          if (!pwMain.value) window.SW_UI.setFieldError(pwMain, 'Password is required.');
          else if (pwMain.value.length < 8) window.SW_UI.setFieldError(pwMain, 'Password must be at least 8 characters.');
          else window.SW_UI.setFieldError(pwMain, '');
        });
      }
      if (pwConfirm) {
        pwConfirm.addEventListener('blur', function () {
          if (!pwConfirm.value) window.SW_UI.setFieldError(pwConfirm, 'Please confirm your password.');
          else if (pwMain && pwConfirm.value !== pwMain.value) window.SW_UI.setFieldError(pwConfirm, 'Passwords do not match.');
          else window.SW_UI.setFieldError(pwConfirm, '');
        });
      }
    }

    let errEl = document.getElementById('sw-auth-error');
    if (!errEl) {
      errEl = document.createElement('div');
      errEl.id = 'sw-auth-error';
      errEl.hidden = true;
      errEl.setAttribute('role', 'alert');
      errEl.className = 'px-3 py-2.5 rounded bg-expense-container text-on-expense-container text-[13px] border border-expense/30';
      form.insertBefore(errEl, form.firstChild);
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errEl.hidden = true;

      const termsEl = form.querySelector('input[type="checkbox"]');
      const submitBtn = form.querySelector('button[type="submit"]');

      const name = nameInput ? nameInput.value : '';
      const email = emailInput ? emailInput.value : '';
      const password = pwMain ? pwMain.value : '';
      const confirmPw = pwConfirm ? pwConfirm.value : password;

      let bad = false;
      if (!name.trim()) {
        if (window.SW_UI) window.SW_UI.setFieldError(nameInput, 'Full name is required.');
        bad = true;
      }
      if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        if (window.SW_UI) window.SW_UI.setFieldError(emailInput, 'Enter a valid email address.');
        bad = true;
      }
      if (password.length < 8) {
        if (window.SW_UI) window.SW_UI.setFieldError(pwMain, 'Password must be at least 8 characters.');
        bad = true;
      }
      if (pwConfirm && password !== confirmPw) {
        if (window.SW_UI) window.SW_UI.setFieldError(pwConfirm, 'Passwords do not match.');
        bad = true;
      }
      if (bad) return;
      if (termsEl && !termsEl.checked) {
        errEl.textContent = 'Please accept the terms to create your account.';
        errEl.hidden = false;
        return;
      }

      if (window.SW_UI) window.SW_UI.setButtonLoading(submitBtn, true, 'Creating account…');
      else if (submitBtn) submitBtn.disabled = true;
      try {
        await window.SW_API.post(
          '/api/auth/register',
          { name: name.trim(), email: email.trim(), password },
          { suppress401Redirect: true }
        );
        window.location.replace('code__registration_success.html');
      } catch (err) {
        errEl.textContent = err.message || 'Could not create account.';
        errEl.hidden = false;
      } finally {
        if (window.SW_UI) window.SW_UI.setButtonLoading(submitBtn, false);
        else if (submitBtn) submitBtn.disabled = false;
      }
    });

    revealPage();
  }

  function initForgotPasswordPage() {
    const loginLink = document.querySelector('a[href*="code__login_"]');
    if (loginLink) loginLink.setAttribute('href', loginUrl());

    const form = document.querySelector('form');
    if (!form) {
      revealPage();
      return;
    }
    form.removeAttribute('onsubmit');

    let infoEl = document.getElementById('sw-forgot-notice');
    if (!infoEl) {
      infoEl = document.createElement('div');
      infoEl.id = 'sw-forgot-notice';
      infoEl.hidden = true;
      infoEl.setAttribute('role', 'status');
      infoEl.className = 'px-3 py-2.5 rounded bg-warning-container text-on-warning-container text-[13px] border border-warning/30';
      form.insertBefore(infoEl, form.firstChild);
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      const submitBtn = form.querySelector('button[type="submit"]');
      if (window.SW_UI) window.SW_UI.setButtonLoading(submitBtn, true, 'Checking…');
      else if (submitBtn) submitBtn.disabled = true;
      try {
        await window.SW_API.post('/api/auth/forgot-password', {}, { suppress401Redirect: true });
      } catch (err) {
        infoEl.textContent = err.message;
        infoEl.hidden = false;
      } finally {
        if (window.SW_UI) window.SW_UI.setButtonLoading(submitBtn, false);
        else if (submitBtn) submitBtn.disabled = false;
      }
    });

    revealPage();
  }

  window.SW_AUTH = {
    isMobileView,
    loginUrl,
    dashboardUrl,
    requireSession,
    initLoginPage,
    initSignupPage,
    initForgotPasswordPage,
  };
})();

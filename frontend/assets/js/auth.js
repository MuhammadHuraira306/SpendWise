(function () {
  function isMobileView() {
    return /mobile/i.test(window.location.pathname) || window.innerWidth < 768;
  }

  function loginUrl() {
    return isMobileView() ? 'code__login_mobile.html' : 'code__login_desktop.html';
  }

  function dashboardUrl() {
    return isMobileView() ? 'code__dashboard_mobile.html' : 'code__dashboard_desktop.html';
  }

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
      if (window.SW_UI && window.SW_UI.clearAccountUi) window.SW_UI.clearAccountUi();
      if (err && err.status === 401) {
        window.SW_API.clearSessionToken();
        window.location.replace(loginUrl());
        return null;
      }
      if (err && err.status === 0) {
        window.location.replace('code__network_connection_error.html');
        return null;
      }
      window.location.replace('code__500_server_error.html');
      return null;
    }
  }

  function initLoginPage() {
    const form = document.querySelector('form');
    if (!form) return;
    form.removeAttribute('onsubmit');

    // If already logged in, send straight to dashboard without keeping login in back history
    window.SW_API.get('/api/auth/me', { suppress401Redirect: true })
      .then(function () {
        window.location.replace(dashboardUrl());
      })
      .catch(function () {});

    // Toggle password visibility button (strip inline onclick to avoid double-toggling)
    const pwInput = form.querySelector('input[type="password"]');
    const toggleBtn = pwInput ? pwInput.parentElement.querySelector('button[type="button"]') : null;
    if (toggleBtn && pwInput) {
      toggleBtn.removeAttribute('onclick');
      if (!toggleBtn.dataset.swPwWired) {
        toggleBtn.dataset.swPwWired = '1';
        toggleBtn.addEventListener('click', function () {
          pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
        });
      }
    }

    // Error alert banner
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
      const emailEl = form.querySelector('input[type="email"]');
      const rememberEl = form.querySelector('input[type="checkbox"]');
      const submitBtn = form.querySelector('button[type="submit"]');

      const email = emailEl ? emailEl.value.trim() : '';
      const password = pwInput ? pwInput.value : '';
      const rememberMe = rememberEl ? !!rememberEl.checked : false;

      if (!email || !password) {
        errEl.textContent = 'Please enter both your email address and password.';
        errEl.hidden = false;
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await window.SW_API.post(
          '/api/auth/login',
          { email, password, rememberMe },
          { suppress401Redirect: true }
        );
        if (res && res.sessionToken) {
          window.SW_API.setSessionToken(res.sessionToken, rememberMe);
        }
        window.location.replace(dashboardUrl());
      } catch (err) {
        errEl.textContent = err.message || 'Invalid email or password.';
        errEl.hidden = false;
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  function initSignupPage() {
    const form = document.querySelector('form');
    if (!form) return;
    form.removeAttribute('onsubmit');

    let errEl = document.getElementById('sw-auth-error');
    if (!errEl) {
      errEl = document.createElement('div');
      errEl.id = 'sw-auth-error';
      errEl.hidden = true;
      errEl.setAttribute('role', 'alert');
      errEl.className = 'px-3 py-2.5 rounded bg-expense-container text-on-expense-container text-[13px] border border-expense/30';
      form.insertBefore(errEl, form.firstChild);
    }

    // Hide demo "Toggle Validation Errors" helper button if present
    document.querySelectorAll('button').forEach(function (b) {
      if ((b.textContent || '').includes('Toggle Validation Errors')) b.hidden = true;
    });

    // Clear pre-shown static validation warnings in the Stitch template
    form.querySelectorAll('[role="alert"], .text-expense').forEach(function (el) {
      if (el.id !== 'sw-auth-error' && el.tagName !== 'SPAN') el.hidden = true;
      if (el.getAttribute('role') === 'alert' && el.id !== 'sw-auth-error') el.hidden = true;
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errEl.hidden = true;

      const textInputs = form.querySelectorAll('input[type="text"], input[type="email"]');
      const pwInputs = form.querySelectorAll('input[type="password"]');
      const termsEl = form.querySelector('input[type="checkbox"]');
      const submitBtn = form.querySelector('button[type="submit"]');

      const name = (form.querySelector('input[type="text"]') || {}).value || '';
      const email = (form.querySelector('input[type="email"]') || {}).value || '';
      const password = pwInputs[0] ? pwInputs[0].value : '';
      const confirmPw = pwInputs[1] ? pwInputs[1].value : password;

      if (!name.trim()) {
        errEl.textContent = 'Please enter your full name.';
        errEl.hidden = false;
        return;
      }
      if (!email.trim()) {
        errEl.textContent = 'Please enter a valid email address.';
        errEl.hidden = false;
        return;
      }
      if (password.length < 8) {
        errEl.textContent = 'Password must be at least 8 characters long.';
        errEl.hidden = false;
        return;
      }
      if (pwInputs.length >= 2 && password !== confirmPw) {
        errEl.textContent = 'Passwords do not match.';
        errEl.hidden = false;
        return;
      }
      if (termsEl && !termsEl.checked) {
        errEl.textContent = 'Please accept the terms to create your account.';
        errEl.hidden = false;
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await window.SW_API.post(
          '/api/auth/register',
          { name: name.trim(), email: email.trim(), password },
          { suppress401Redirect: true }
        );
        if (res && res.sessionToken) {
          window.SW_API.setSessionToken(res.sessionToken, false);
        }
        window.location.replace('code__registration_success.html');
      } catch (err) {
        errEl.textContent = err.message || 'Could not create account.';
        errEl.hidden = false;
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  function initForgotPasswordPage() {
    const form = document.querySelector('form');
    if (!form) return;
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
      if (submitBtn) submitBtn.disabled = true;
      try {
        await window.SW_API.post('/api/auth/forgot-password', {}, { suppress401Redirect: true });
      } catch (err) {
        infoEl.textContent = err.message;
        infoEl.hidden = false;
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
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

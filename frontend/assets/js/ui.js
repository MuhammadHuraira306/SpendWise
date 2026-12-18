(function () {
  function ensureToastContainer() {
    let el = document.getElementById('sw-toast-container');
    if (!el) {
      el = document.createElement('div');
      el.id = 'sw-toast-container';
      el.setAttribute('aria-live', 'polite');
      el.className = 'fixed bottom-20 md:bottom-6 right-4 md:right-6 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none';
      document.body.appendChild(el);
    }
    return el;
  }

  function showToast(tone, title, detail) {
    const container = ensureToastContainer();
    const box = document.createElement('div');
    const styles = tone === 'success'
      ? 'bg-income-container text-on-income-container border-income/30'
      : tone === 'warning'
        ? 'bg-warning-container text-on-warning-container border-warning/30'
        : tone === 'error'
          ? 'bg-expense-container text-on-expense-container border-expense/30'
          : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant';

    const esc = window.SW_FMT ? window.SW_FMT.escapeHtml : function (s) { return s; };
    box.className = 'pointer-events-auto border rounded-md px-3.5 py-3 shadow-md flex items-start justify-between gap-3 ' + styles;
    box.innerHTML =
      '<div class="min-w-0 flex-1">' +
      '<p class="text-[13px] font-semibold leading-snug">' + esc(title) + '</p>' +
      (detail ? '<p class="text-[12px] opacity-90 mt-0.5 leading-snug">' + esc(detail) + '</p>' : '') +
      '</div>' +
      '<button type="button" aria-label="Dismiss" class="text-[14px] leading-none opacity-70 hover:opacity-100 px-1">&times;</button>';

    const closeBtn = box.querySelector('button');
    closeBtn.addEventListener('click', function () { box.remove(); });
    container.appendChild(box);
    setTimeout(function () { if (box.parentNode) box.remove(); }, 5000);
  }

  function hydrateUserChrome(user) {
    if (!user) return;
    const initials = window.SW_FMT.getInitials(user.name);
    // Replace placeholder "Hamza Tariq" / "hamza@spendwise.pk" / "HT" text nodes safely inside sidebar/header
    document.querySelectorAll('p, span, h2').forEach(function (el) {
      if (el.children.length > 0) return;
      const t = el.textContent.trim();
      if (t === 'Hamza Tariq') el.textContent = user.name;
      else if (t === 'hamza@spendwise.pk') el.textContent = user.email;
      else if (t === 'HT') el.textContent = initials;
    });
  }

  function wireLogoutLinks() {
    document.querySelectorAll('a[href*="code__login_"], button[data-sw-logout]').forEach(function (el) {
      const txt = (el.textContent || '').trim().toLowerCase();
      if (txt.includes('log out') || txt.includes('logout') || el.hasAttribute('data-sw-logout')) {
        el.addEventListener('click', async function (e) {
          e.preventDefault();
          try {
            await window.SW_API.post('/api/auth/logout', {}, { suppress401Redirect: true });
          } catch (_) {
            // Proceed to login even if already expired
          }
          const isMobile = /mobile/i.test(window.location.pathname) || window.innerWidth < 768;
          window.location.href = isMobile ? 'code__login_mobile.html' : 'code__login_desktop.html';
        });
      }
    });
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  window.SW_UI = {
    showToast,
    hydrateUserChrome,
    wireLogoutLinks,
    refreshIcons,
  };
})();

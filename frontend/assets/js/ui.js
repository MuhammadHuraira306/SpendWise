(function () {
  const SIDEBAR_KEY = 'sw_sidebar_hidden';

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
    document.querySelectorAll('p, span, h2, a').forEach(function (el) {
      if (el.children.length > 0) return;
      const role = el.dataset.swUserField;
      if (role === 'name') { el.textContent = user.name; return; }
      if (role === 'email') { el.textContent = user.email; return; }
      if (role === 'initials') { el.textContent = initials; return; }
      const t = el.textContent.trim();
      if (t === 'Hamza Tariq') {
        el.dataset.swUserField = 'name';
        el.textContent = user.name;
      } else if (t === 'hamza@spendwise.pk') {
        el.dataset.swUserField = 'email';
        el.textContent = user.email;
      } else if (t === 'HT') {
        el.dataset.swUserField = 'initials';
        el.textContent = initials;
      }
    });
  }

  function clearAccountUi() {
    window.SW_USER = null;
    document.querySelectorAll('[data-sw-user-field]').forEach(function (el) {
      el.textContent = '';
    });
    const main = document.querySelector('main');
    if (main) main.innerHTML = '';
    const emptyEl = document.getElementById('budget-empty') || document.getElementById('pred-empty');
    if (emptyEl) emptyEl.hidden = true;
  }

  function markReady() {
    document.documentElement.classList.remove('sw-booting');
  }

  function showLoadError(title, detail) {
    const main = document.getElementById('budget-populated') || document.getElementById('pred-populated') || document.querySelector('main');
    if (main) {
      const esc = window.SW_FMT ? window.SW_FMT.escapeHtml : function (s) { return s; };
      main.hidden = false;
      main.innerHTML =
        '<section class="sw-depth-card bg-light-surface-container-lowest border border-expense/30 rounded-lg p-8 text-center flex flex-col items-center gap-3">' +
          '<div class="w-11 h-11 rounded-full bg-expense-container text-on-expense-container inline-flex items-center justify-center"><i data-lucide="alert-circle" class="w-5 h-5"></i></div>' +
          '<h2 class="font-headline text-headline-sm text-light-on-surface">' + esc(title || 'Could not load data') + '</h2>' +
          '<p class="text-body-sm text-light-on-surface-variant max-w-md">' + esc(detail || 'Please try again in a moment.') + '</p>' +
          '<button type="button" id="sw-retry-load" class="mt-1 px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md">Retry</button>' +
        '</section>';
      const rb = document.getElementById('sw-retry-load');
      if (rb) rb.onclick = function () { window.location.reload(); };
      refreshIcons();
    }
    markReady();
  }

  function applySidebarState(hidden) {
    if (hidden) {
      document.body.classList.add('sw-sidebar-collapsed');
    } else {
      document.body.classList.remove('sw-sidebar-collapsed');
    }
    try {
      window.localStorage.setItem(SIDEBAR_KEY, hidden ? '1' : '0');
    } catch (_) {}
  }

  function setupFixedCollapsibleSidebar() {
    // Only applies to authenticated app shells that have a left navigation <aside> with <nav>
    const aside = document.querySelector('aside');
    if (!aside || !aside.querySelector('nav')) return;
    if (aside.classList.contains('sw-sidebar-fixed')) return;

    const mainWrap = aside.nextElementSibling;
    aside.classList.add('sw-sidebar-fixed');
    if (mainWrap) mainWrap.classList.add('sw-main-shifted');

    // Make top header sticky inside the workspace
    const header = mainWrap ? mainWrap.querySelector('header') : null;
    if (header) {
      header.classList.add('sw-sticky-header');
      // Add "Menu" restore button at the start of the header when sidebar is hidden
      const showBtn = document.createElement('button');
      showBtn.type = 'button';
      showBtn.className = 'sw-sidebar-show-btn';
      showBtn.title = 'Show menu (Ctrl+B)';
      showBtn.setAttribute('aria-label', 'Show navigation menu');
      showBtn.innerHTML = '<i data-lucide="panel-left-open" class="w-4 h-4"></i><span>Menu</span>';
      showBtn.addEventListener('click', function () { applySidebarState(false); });

      const firstGroup = header.firstElementChild;
      if (firstGroup) {
        const wrapper = document.createElement('div');
        wrapper.className = 'flex items-center gap-3 min-w-0';
        header.insertBefore(wrapper, firstGroup);
        wrapper.appendChild(showBtn);
        wrapper.appendChild(firstGroup);
      } else {
        header.prepend(showBtn);
      }
    }

    // Add "Hide Menu" toggle button inside sidebar brand row
    const topSection = aside.firstElementChild;
    const brandLink = topSection ? topSection.querySelector('a[href*="dashboard"]') : null;
    if (brandLink && !aside.querySelector('.sw-sidebar-hide-btn')) {
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between gap-2';
      brandLink.parentNode.insertBefore(row, brandLink);
      row.appendChild(brandLink);

      const hideBtn = document.createElement('button');
      hideBtn.type = 'button';
      hideBtn.className = 'sw-sidebar-hide-btn';
      hideBtn.title = 'Hide menu (Ctrl+B)';
      hideBtn.setAttribute('aria-label', 'Hide navigation menu');
      hideBtn.innerHTML = '<i data-lucide="panel-left-close" class="w-4 h-4"></i>';
      hideBtn.addEventListener('click', function () { applySidebarState(true); });
      row.appendChild(hideBtn);
    }

    // Ensure the Log Out footer ALWAYS exists and is crisp & pinned at the bottom of the fixed sidebar
    const footer = aside.lastElementChild;
    if (footer && footer !== topSection) {
      const hasLogout = Array.from(footer.querySelectorAll('a, button')).some(function (el) {
        return (el.textContent || '').toLowerCase().includes('log out') || (el.textContent || '').toLowerCase().includes('logout');
      });
      if (!hasLogout) {
        const outBtn = document.createElement('button');
        outBtn.type = 'button';
        outBtn.setAttribute('data-sw-logout', '1');
        outBtn.className = 'w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-expense-container hover:text-on-expense-container font-label text-label-sm transition-colors';
        outBtn.innerHTML = '<i data-lucide="log-out" class="w-3.5 h-3.5"></i><span>Log out</span>';
        footer.appendChild(outBtn);
      }
    }

    // Restore persisted collapse state
    try {
      if (window.localStorage.getItem(SIDEBAR_KEY) === '1') {
        document.body.classList.add('sw-sidebar-collapsed');
      }
    } catch (_) {}

    // Keyboard shortcut: Ctrl+B / Cmd+B toggles sidebar
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        applySidebarState(!document.body.classList.contains('sw-sidebar-collapsed'));
      }
    });

    refreshIcons();
  }

  function wireLogoutLinks() {
    document.querySelectorAll('a[href*="code__login_"], button[data-sw-logout]').forEach(function (el) {
      if (el.dataset.swLogoutWired) return;
      const txt = (el.textContent || '').trim().toLowerCase();
      if (txt.includes('log out') || txt.includes('logout') || el.hasAttribute('data-sw-logout')) {
        el.dataset.swLogoutWired = '1';
        el.addEventListener('click', async function (e) {
          e.preventDefault();
          if (el.dataset.swLoggingOut === '1') return;
          el.dataset.swLoggingOut = '1';
          if (el.tagName === 'BUTTON') el.disabled = true;
          try {
            await window.SW_API.post('/api/auth/logout', {}, { suppress401Redirect: true });
          } catch (_) {
            // Proceed to login even if already expired
          }
          clearAccountUi();
          window.SW_API.clearSessionToken();
          const isMobile = /mobile/i.test(window.location.pathname) || window.innerWidth < 768;
          window.location.replace(isMobile ? 'code__login_mobile.html' : 'code__login_desktop.html');
        });
      }
    });
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function buildLogoSvg() {
    return (
      '<svg viewBox="0 0 32 32" width="18" height="18" fill="none" aria-hidden="true">' +
        '<rect x="5" y="17" width="4.5" height="9" rx="1.5" fill="rgba(255,255,255,0.68)"/>' +
        '<rect x="12" y="12.5" width="4.5" height="13.5" rx="1.5" fill="rgba(255,255,255,0.88)"/>' +
        '<rect x="19" y="7" width="4.5" height="19" rx="1.5" fill="#FFFFFF"/>' +
        '<path d="M5.5 13 L12.5 9.5 L19.5 5.5 L26 4" stroke="#FDE68A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="26.2" cy="4.2" r="2.2" fill="#FDE68A"/>' +
      '</svg>'
    );
  }

  function hydrateBrandLogo() {
    document.querySelectorAll('span, a, div').forEach(function (el) {
      if (el.children.length > 0) return;
      if ((el.textContent || '').trim() !== 'SpendWise') return;
      const parent = el.parentElement;
      if (!parent || parent.dataset.swLogoUpgraded) return;
      // Only upgrade brand lockups that pair with the wallet icon badge
      const iconBadge = parent.querySelector('span');
      if (!iconBadge || iconBadge === el) return;
      if (!iconBadge.querySelector('[data-lucide="wallet"], svg')) return;

      parent.dataset.swLogoUpgraded = '1';
      parent.classList.add('sw-logo-lockup');
      iconBadge.className = 'sw-logo-mark';
      iconBadge.innerHTML = buildLogoSvg();

      const wrap = document.createElement('span');
      wrap.className = 'sw-logo-text-wrap';
      wrap.innerHTML =
        '<span class="sw-logo-wordmark">' +
          '<span class="sw-logo-spend">Spend</span>' +
          '<span class="sw-logo-wise">Wise</span>' +
          '<span class="sw-logo-dot" aria-hidden="true"></span>' +
        '</span>' +
        '<span class="sw-logo-rule" aria-hidden="true"></span>' +
        '<span class="sw-logo-tagline">PKR Finance</span>';
      el.replaceWith(wrap);
    });
  }

  // Initialize brand logo & fixed/collapsible sidebar immediately on DOM ready
  document.addEventListener('DOMContentLoaded', function () {
    hydrateBrandLogo();
    setupFixedCollapsibleSidebar();
    wireLogoutLinks();
  });

  window.SW_UI = {
    showToast,
    hydrateUserChrome,
    clearAccountUi,
    markReady,
    showLoadError,
    wireLogoutLinks,
    refreshIcons,
    hydrateBrandLogo,
    setupFixedCollapsibleSidebar,
    toggleSidebar: function () {
      applySidebarState(!document.body.classList.contains('sw-sidebar-collapsed'));
    },
  };
})();

(function () {
  const SIDEBAR_KEY = 'sw_sidebar_hidden';

  function esc(s) {
    if (window.SW_FMT && window.SW_FMT.escapeHtml) return window.SW_FMT.escapeHtml(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function isMobile() {
    return window.SW_AUTH ? window.SW_AUTH.isMobileView() : (window.innerWidth < 768);
  }

  function ensureToastContainer() {
    let el = document.getElementById('sw-toast-container');
    if (!el) {
      el = document.createElement('div');
      el.id = 'sw-toast-container';
      el.setAttribute('aria-live', 'polite');
      el.setAttribute('aria-atomic', 'false');
      el.className = 'sw-toast-host';
      document.body.appendChild(el);
    }
    return el;
  }

  function showToast(tone, title, detail, opts) {
    const o = opts || {};
    const duration = typeof o.duration === 'number' ? o.duration : 5000;
    const container = ensureToastContainer();
    const box = document.createElement('div');
    const styles = tone === 'success'
      ? 'bg-income-container text-on-income-container border-income/30'
      : tone === 'warning'
        ? 'bg-warning-container text-on-warning-container border-warning/30'
        : tone === 'error'
          ? 'bg-expense-container text-on-expense-container border-expense/30'
          : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant';

    box.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    box.className = 'pointer-events-auto border rounded-md px-3.5 py-3 shadow-md flex items-start justify-between gap-3 ' + styles;
    box.innerHTML =
      '<div class="min-w-0 flex-1">' +
      '<p class="text-[13px] font-semibold leading-snug">' + esc(title) + '</p>' +
      (detail ? '<p class="text-[12px] opacity-90 mt-0.5 leading-snug">' + esc(detail) + '</p>' : '') +
      '</div>' +
      '<div class="flex items-center gap-1.5 shrink-0">' +
      (o.actionLabel ? '<button type="button" data-sw-toast-action class="px-2.5 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant text-[12px] font-semibold hover:bg-light-surface-container-low min-h-[32px]">' + esc(o.actionLabel) + '</button>' : '') +
      '<button type="button" data-sw-toast-close aria-label="Dismiss notification" class="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded opacity-75 hover:opacity-100 text-[16px] leading-none">&times;</button>' +
      '</div>';

    let closed = false;
    let timerId = null;

    function dismiss(reason) {
      if (closed) return;
      closed = true;
      if (timerId) clearTimeout(timerId);
      if (box.parentNode) box.remove();
      if (typeof o.onDismiss === 'function') o.onDismiss(reason);
    }

    const actionBtn = box.querySelector('[data-sw-toast-action]');
    if (actionBtn) {
      actionBtn.addEventListener('click', function () {
        if (typeof o.onAction === 'function') o.onAction();
        dismiss('action');
      });
    }
    box.querySelector('[data-sw-toast-close]').addEventListener('click', function () { dismiss('close'); });
    container.appendChild(box);
    if (duration > 0) {
      timerId = setTimeout(function () { dismiss('timeout'); }, duration);
    }
    return { dismiss: dismiss, el: box };
  }

  /* Inline network / API error banner that keeps existing content visible */
  function showInlineBanner(title, detail, onRetry) {
    let banner = document.getElementById('sw-network-banner');
    const main = document.querySelector('main');
    if (!main) return;
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'sw-network-banner';
      banner.setAttribute('role', 'alert');
      banner.className = 'mb-4 rounded-lg border border-expense/40 bg-expense-container text-on-expense-container px-4 py-3 flex flex-wrap items-center justify-between gap-3';
      main.parentNode.insertBefore(banner, main);
    }
    banner.hidden = false;
    banner.innerHTML =
      '<div class="flex items-start gap-3 min-w-0 flex-1">' +
        '<span class="shrink-0 mt-0.5"><i data-lucide="wifi-off" class="w-4 h-4"></i></span>' +
        '<div class="min-w-0">' +
          '<p class="font-semibold text-[13px] leading-snug">' + esc(title || 'Connection issue') + '</p>' +
          '<p class="text-[12px] opacity-90 mt-0.5">' + esc(detail || 'Could not reach the server. Your current view is preserved.') + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="flex items-center gap-2 shrink-0">' +
        '<button type="button" id="sw-banner-retry" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant text-[12px] font-semibold hover:bg-light-surface-container-low min-h-[36px]"><i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>Retry</button>' +
        '<button type="button" id="sw-banner-dismiss" aria-label="Dismiss error banner" class="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded hover:bg-expense/15 text-[16px] leading-none">&times;</button>' +
      '</div>';
    document.getElementById('sw-banner-retry').onclick = function () {
      banner.hidden = true;
      if (typeof onRetry === 'function') onRetry();
      else window.location.reload();
    };
    document.getElementById('sw-banner-dismiss').onclick = function () {
      banner.hidden = true;
    };
    refreshIcons();
  }

  function hideInlineBanner() {
    const banner = document.getElementById('sw-network-banner');
    if (banner) banner.hidden = true;
  }

  /* Designed Empty State builder (icon + sentence + primary action) */
  function buildEmptyState(opts) {
    const o = opts || {};
    const icon = o.icon || 'inbox';
    const title = o.title || 'Nothing here yet';
    const desc = o.description || 'Add data to see this view come to life.';
    const actionHtml = o.href
      ? '<a href="' + esc(o.href) + '" class="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md font-medium hover:opacity-90 min-h-[40px]">' + (o.actionIcon ? '<i data-lucide="' + esc(o.actionIcon) + '" class="w-4 h-4"></i>' : '') + esc(o.actionLabel || 'Get started') + '</a>'
      : o.actionId
        ? '<button type="button" id="' + esc(o.actionId) + '" class="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md font-medium hover:opacity-90 min-h-[40px]">' + (o.actionIcon ? '<i data-lucide="' + esc(o.actionIcon) + '" class="w-4 h-4"></i>' : '') + esc(o.actionLabel || 'Get started') + '</button>'
        : '';
    return (
      '<div class="p-8 text-center flex flex-col items-center justify-center gap-2.5">' +
        '<span class="w-11 h-11 rounded-full bg-light-primary-container text-light-on-primary-container inline-flex items-center justify-center"><i data-lucide="' + esc(icon) + '" class="w-5 h-5"></i></span>' +
        '<p class="font-headline text-headline-sm text-light-on-surface">' + esc(title) + '</p>' +
        '<p class="text-body-sm text-light-on-surface-variant max-w-md">' + esc(desc) + '</p>' +
        actionHtml +
      '</div>'
    );
  }

  /* Layout-matching Skeleton Screens */
  function buildSkeleton(pageType) {
    if (pageType === 'dashboard') {
      return (
        '<div class="flex flex-col gap-gutter-lg" aria-busy="true" aria-label="Loading dashboard">' +
          '<div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">' +
            '<div class="lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-5">' +
              '<div class="sw-skeleton h-4 w-36"></div>' +
              '<div class="sw-skeleton h-10 w-60"></div>' +
              '<div class="grid grid-cols-3 gap-4 pt-4 border-t border-light-outline-variant">' +
                '<div class="flex flex-col gap-2"><div class="sw-skeleton h-3 w-20"></div><div class="sw-skeleton h-7 w-28"></div></div>' +
                '<div class="flex flex-col gap-2"><div class="sw-skeleton h-3 w-20"></div><div class="sw-skeleton h-7 w-28"></div></div>' +
                '<div class="flex flex-col gap-2"><div class="sw-skeleton h-3 w-20"></div><div class="sw-skeleton h-7 w-24"></div></div>' +
              '</div>' +
            '</div>' +
            '<div class="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-4">' +
              '<div class="sw-skeleton h-5 w-40"></div>' +
              '<div class="sw-skeleton h-3 w-full"></div>' +
              '<div class="sw-skeleton h-3 w-5/6"></div>' +
              '<div class="sw-skeleton h-3 w-4/5"></div>' +
              '<div class="sw-skeleton h-3 w-2/3"></div>' +
            '</div>' +
          '</div>' +
          '<div class="grid grid-cols-2 lg:grid-cols-4 gap-4">' +
            '<div class="sw-skeleton h-20 w-full rounded-lg"></div>'.repeat(4) +
          '</div>' +
          '<div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">' +
            '<div class="lg:col-span-7 sw-skeleton h-72 rounded-lg"></div>' +
            '<div class="lg:col-span-5 sw-skeleton h-72 rounded-lg"></div>' +
          '</div>' +
        '</div>'
      );
    }
    if (pageType === 'transactions') {
      return (
        '<div class="flex flex-col gap-gutter-md" aria-busy="true" aria-label="Loading transactions">' +
          '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">' +
            '<div class="sw-skeleton h-20 rounded-lg"></div>'.repeat(4) +
          '</div>' +
          '<div class="sw-skeleton h-20 rounded-lg"></div>' +
          '<div class="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-4 flex flex-col gap-3">' +
            '<div class="sw-skeleton h-12 w-full"></div>'.repeat(6) +
          '</div>' +
        '</div>'
      );
    }
    if (pageType === 'budgets' || pageType === 'predictions') {
      return (
        '<div class="flex flex-col gap-gutter-lg" aria-busy="true" aria-label="Loading page">' +
          '<div class="sw-skeleton h-36 rounded-lg"></div>' +
          '<div class="grid grid-cols-1 lg:grid-cols-12 gap-6">' +
            '<div class="lg:col-span-7 sw-skeleton h-64 rounded-lg"></div>' +
            '<div class="lg:col-span-5 sw-skeleton h-64 rounded-lg"></div>' +
          '</div>' +
          '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">' +
            '<div class="sw-skeleton h-32 rounded-lg"></div>'.repeat(4) +
          '</div>' +
        '</div>'
      );
    }
    return (
      '<div class="flex flex-col gap-gutter-lg" aria-busy="true" aria-label="Loading">' +
        '<div class="sw-skeleton h-36 rounded-lg"></div>' +
        '<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">' +
          '<div class="sw-skeleton h-64 rounded-lg"></div>' +
          '<div class="sw-skeleton h-64 rounded-lg"></div>' +
        '</div>' +
      '</div>'
    );
  }

  function showSkeleton(pageType) {
    const main = document.getElementById('budget-populated') || document.getElementById('pred-populated') || document.querySelector('main');
    if (main && !main.dataset.swHasData) {
      main.hidden = false;
      main.innerHTML = buildSkeleton(pageType);
    }
  }

  function hydrateUserChrome(user) {
    if (!user) return;
    const initials = window.SW_FMT.getInitials(user.name);
    document.querySelectorAll('[data-sw-user-field]').forEach(function (el) {
      const role = el.dataset.swUserField;
      if (role === 'name') el.textContent = user.name;
      else if (role === 'email') el.textContent = user.email;
      else if (role === 'initials') el.textContent = initials;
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

  function showLoadError(title, detail, onRetry) {
    const main = document.getElementById('budget-populated') || document.getElementById('pred-populated') || document.querySelector('main');
    if (main) {
      // Keep existing content visible if already rendered; show inline banner
      if (main.dataset.swHasData === '1') {
        showInlineBanner(title, detail, onRetry);
        markReady();
        return;
      }
      main.hidden = false;
      main.innerHTML =
        '<section class="sw-depth-card bg-light-surface-container-lowest border border-expense/30 rounded-lg p-8 text-center flex flex-col items-center gap-3">' +
          '<div class="w-11 h-11 rounded-full bg-expense-container text-on-expense-container inline-flex items-center justify-center"><i data-lucide="wifi-off" class="w-5 h-5"></i></div>' +
          '<h2 class="font-headline text-headline-sm text-light-on-surface">' + esc(title || 'Could not load data') + '</h2>' +
          '<p class="text-body-sm text-light-on-surface-variant max-w-md">' + esc(detail || 'Please check your connection and try again.') + '</p>' +
          '<button type="button" id="sw-retry-load" class="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md min-h-[40px]"><i data-lucide="refresh-cw" class="w-4 h-4"></i>Retry</button>' +
        '</section>';
      const rb = document.getElementById('sw-retry-load');
      if (rb) rb.onclick = function () {
        if (typeof onRetry === 'function') onRetry();
        else window.location.reload();
      };
      refreshIcons();
    }
    markReady();
  }

  /* Submit Button Loading Helper */
  function setButtonLoading(btn, loading, loadingLabel) {
    if (!btn) return;
    if (loading) {
      if (!btn.dataset.swOrigHtml) btn.dataset.swOrigHtml = btn.innerHTML;
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.innerHTML =
        '<span class="inline-flex items-center justify-center gap-2">' +
          '<i data-lucide="loader-2" class="w-4 h-4 sw-spin"></i>' +
          '<span>' + esc(loadingLabel || 'Saving…') + '</span>' +
        '</span>';
      refreshIcons();
    } else {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      if (btn.dataset.swOrigHtml) {
        btn.innerHTML = btn.dataset.swOrigHtml;
        delete btn.dataset.swOrigHtml;
        refreshIcons();
      }
    }
  }

  /* Password Show/Hide Toggle + Strength Meter */
  function enhancePasswordInput(input, opts) {
    if (!input || input.dataset.swPwEnhanced) return;
    input.dataset.swPwEnhanced = '1';
    const o = opts || {};

    // Wrap input cleanly if not already inside a relative wrapper with an existing toggle button
    const parent = input.parentElement;
    let existingBtn = parent ? parent.querySelector('button[data-sw-pw-toggle], button[type="button"]') : null;
    if (existingBtn && parent && !parent.classList.contains('relative')) {
      existingBtn = null;
    }

    if (!existingBtn) {
      const wrap = document.createElement('div');
      wrap.className = 'relative w-full';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      input.classList.add('pr-11');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.swPwToggle = '1';
      btn.setAttribute('aria-label', 'Show password');
      btn.setAttribute('aria-pressed', 'false');
      btn.className = 'absolute inset-y-0 right-0 w-10 flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface rounded-r';
      btn.innerHTML = '<i data-lucide="eye" class="w-4 h-4"></i>';
      wrap.appendChild(btn);
      existingBtn = btn;
    } else {
      existingBtn.dataset.swPwToggle = '1';
      existingBtn.setAttribute('aria-label', 'Show password');
      existingBtn.setAttribute('aria-pressed', 'false');
      existingBtn.removeAttribute('onclick');
    }

    existingBtn.addEventListener('click', function () {
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      existingBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      existingBtn.setAttribute('aria-pressed', showing ? 'false' : 'true');
      existingBtn.innerHTML = '<i data-lucide="' + (showing ? 'eye' : 'eye-off') + '" class="w-4 h-4"></i>';
      refreshIcons();
    });

    if (o.withStrengthMeter) {
      const meter = document.createElement('div');
      meter.className = 'sw-pw-meter';
      meter.setAttribute('aria-live', 'polite');
      meter.innerHTML =
        '<div class="sw-pw-bars" aria-hidden="true">' +
          '<span class="sw-pw-bar"></span><span class="sw-pw-bar"></span><span class="sw-pw-bar"></span><span class="sw-pw-bar"></span>' +
        '</div>' +
        '<span class="text-[12px] text-light-on-surface-variant" data-sw-pw-label>Use 8+ chars with letters and numbers</span>';
      const anchor = input.parentElement;
      anchor.parentNode.insertBefore(meter, anchor.nextSibling);

      const bars = meter.querySelectorAll('.sw-pw-bar');
      const label = meter.querySelector('[data-sw-pw-label]');

      function scorePassword(pw) {
        if (!pw) return { score: 0, text: 'Use 8+ chars with letters and numbers', color: '' };
        let s = 0;
        if (pw.length >= 8) s++;
        if (pw.length >= 12) s++;
        if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
        if (/\d/.test(pw)) s++;
        if (/[^A-Za-z0-9]/.test(pw)) s++;
        const clamped = Math.min(4, Math.max(1, Math.round((s / 5) * 4)));
        if (pw.length < 8) return { score: 1, text: 'Too short (minimum 8 characters)', color: 'rgb(var(--sw-c-expense))' };
        if (clamped <= 2) return { score: 2, text: 'Fair — add numbers or symbols', color: 'rgb(var(--sw-c-warning))' };
        if (clamped === 3) return { score: 3, text: 'Good password', color: 'rgb(var(--sw-c-primary))' };
        return { score: 4, text: 'Strong password', color: 'rgb(var(--sw-c-income))' };
      }

      function update() {
        const res = scorePassword(input.value);
        bars.forEach(function (bar, i) {
          bar.style.backgroundColor = i < res.score ? res.color : 'rgb(var(--sw-c-outline-variant))';
        });
        label.textContent = res.text;
        label.style.color = res.score > 0 ? res.color : '';
      }
      input.addEventListener('input', update);
    }
    refreshIcons();
  }

  /* Inline Field Validation with aria-describedby */
  function setFieldError(input, message) {
    if (!input) return;
    if (!input.id) input.id = 'sw-field-' + Math.random().toString(36).slice(2, 8);
    const errId = input.id + '-err';
    let errEl = document.getElementById(errId);
    if (!message) {
      input.removeAttribute('aria-invalid');
      if (errEl) errEl.remove();
      const desc = (input.getAttribute('aria-describedby') || '').replace(errId, '').trim();
      if (desc) input.setAttribute('aria-describedby', desc);
      else input.removeAttribute('aria-describedby');
      return;
    }
    if (!errEl) {
      errEl = document.createElement('p');
      errEl.id = errId;
      errEl.className = 'sw-field-error';
      errEl.setAttribute('role', 'alert');
      const target = input.parentElement && input.parentElement.classList.contains('relative')
        ? input.parentElement
        : input;
      target.parentNode.insertBefore(errEl, target.nextSibling);
    }
    errEl.textContent = message;
    input.setAttribute('aria-invalid', 'true');
    const existing = input.getAttribute('aria-describedby') || '';
    if (!existing.split(/\s+/).includes(errId)) {
      input.setAttribute('aria-describedby', (existing + ' ' + errId).trim());
    }
  }

  /* Accessible Modal Focus Trap, Scroll Lock, Single-Modal Enforcement & Esc Close */
  let activeModal = null;
  let savedBodyOverflow = '';

  function resolveModal(modalOrId) {
    if (!modalOrId) return null;
    if (typeof modalOrId === 'string') return document.getElementById(modalOrId);
    return modalOrId;
  }

  function openModal(modalOrId, onClose) {
    const modal = resolveModal(modalOrId);
    if (!modal) return;

    // Close any currently open modal so two overlays can never stack
    if (activeModal && activeModal !== modal) {
      closeModal(activeModal);
    }

    if (window.SW_CHARTS && typeof window.SW_CHARTS.hideTip === 'function') {
      window.SW_CHARTS.hideTip();
    }

    const prevFocus = document.activeElement;
    if (!activeModal) {
      savedBodyOverflow = document.body.style.overflow || '';
    }
    activeModal = modal;

    modal.hidden = false;
    modal.classList.remove('sw-modal-hidden');
    modal.classList.add('sw-modal-open-state');
    modal.style.display = '';
    modal.setAttribute('aria-hidden', 'false');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    document.body.classList.add('sw-modal-open');
    document.body.style.overflow = 'hidden';

    function getFocusables() {
      return Array.from(modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .filter(function (el) { return el.offsetParent !== null; });
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal(modal, onClose);
        return;
      }
      if (e.key === 'Tab') {
        const list = getFocusables();
        if (list.length === 0) return;
        const first = list[0];
        const last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    function onBackdropClick(e) {
      if (e.target === modal) closeModal(modal, onClose);
    }

    if (typeof modal._swCleanup === 'function') {
      modal._swCleanup();
      modal._swCleanup = null;
    }

    document.addEventListener('keydown', onKeyDown);
    modal.addEventListener('click', onBackdropClick);
    modal._swPrevFocus = prevFocus;
    modal._swCleanup = function () {
      document.removeEventListener('keydown', onKeyDown);
      modal.removeEventListener('click', onBackdropClick);
    };

    const first = getFocusables()[0];
    if (first && !isMobile()) {
      setTimeout(function () { if (activeModal === modal && !modal.hidden) first.focus(); }, 20);
    } else {
      const closeBtn = modal.querySelector('button[aria-label*="Close"], button[id*="close"], button[id*="cancel"]');
      if (closeBtn) setTimeout(function () { if (activeModal === modal && !modal.hidden) closeBtn.focus({ preventScroll: true }); }, 20);
    }
  }

  function closeModal(modalOrId, onClose) {
    const modal = modalOrId ? resolveModal(modalOrId) : activeModal;
    if (!modal) return;

    modal.hidden = true;
    modal.classList.add('sw-modal-hidden');
    modal.classList.remove('sw-modal-open-state');
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');

    if (typeof modal._swCleanup === 'function') {
      modal._swCleanup();
      modal._swCleanup = null;
    }

    const wasActive = activeModal === modal;
    if (wasActive) {
      activeModal = null;
      document.body.classList.remove('sw-modal-open');
      document.body.style.overflow = savedBodyOverflow;
      savedBodyOverflow = '';
    }

    const prev = modal._swPrevFocus;
    modal._swPrevFocus = null;
    if (modal.dataset && modal.dataset.swDestroyOnClose === '1' && modal.parentNode) {
      modal.remove();
    }
    if (wasActive && prev && typeof prev.focus === 'function' && document.body.contains(prev)) {
      try { prev.focus({ preventScroll: true }); } catch (_) {}
    }
    if (typeof onClose === 'function') onClose();
  }

  function enforceHiddenModals() {
    if (!activeModal || activeModal.hidden || !document.body.contains(activeModal)) {
      activeModal = null;
      document.body.classList.remove('sw-modal-open');
      document.body.style.overflow = savedBodyOverflow;
      savedBodyOverflow = '';
    }
    document.querySelectorAll('.sw-is-refreshing').forEach(function (el) {
      el.classList.remove('sw-is-refreshing');
    });
    document.querySelectorAll('.sw-sheet-backdrop[hidden], #sw-edit-modal[hidden], #sw-del-modal[hidden], #sw-budget-modal[hidden], #delete-acct-modal[hidden], [data-sw-modal][hidden]').forEach(function (el) {
      el.classList.add('sw-modal-hidden');
      el.classList.remove('sw-modal-open-state');
      el.style.display = 'none';
      el.setAttribute('aria-hidden', 'true');
    });
  }

  function applySidebarState(hidden) {
    document.body.classList.toggle('sw-sidebar-collapsed', !!hidden);
    try { window.localStorage.setItem(SIDEBAR_KEY, hidden ? '1' : '0'); } catch (_) {}
  }

  function setupFixedCollapsibleSidebar() {
    const aside = document.querySelector('aside');
    if (!aside || !aside.querySelector('nav')) return;
    if (aside.classList.contains('sw-sidebar-fixed')) return;

    const mainWrap = aside.nextElementSibling;
    aside.classList.add('sw-sidebar-fixed');
    if (mainWrap) mainWrap.classList.add('sw-main-shifted');

    const header = mainWrap ? mainWrap.querySelector('header') : null;
    if (header) {
      header.classList.add('sw-sticky-header');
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

    try {
      if (window.localStorage.getItem(SIDEBAR_KEY) === '1') {
        document.body.classList.add('sw-sidebar-collapsed');
      }
    } catch (_) {}

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        applySidebarState(!document.body.classList.contains('sw-sidebar-collapsed'));
      }
    });

    refreshIcons();
  }

  /* Global Keyboard Shortcuts: N = new transaction, / = focus search */
  function setupKeyboardShortcuts() {
    const path = (window.location.pathname || '').toLowerCase();
    const isAuth = path.includes('login') || path.includes('create_account') || path.includes('forgot_password') || path.includes('registration_success') || path.includes('404') || path.includes('500') || path.includes('network');
    if (isAuth) return;

    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;

      if (e.key === 'n' || e.key === 'N') {
        if (!path.includes('add_income_expense')) {
          e.preventDefault();
          window.location.href = isMobile() ? 'code__add_income_expense_mobile.html' : 'code__add_income_expense_desktop.html';
        }
      } else if (e.key === '/') {
        const searchEl = document.getElementById('sw-f-search') || document.querySelector('input[type="search"]');
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
        } else {
          e.preventDefault();
          window.location.href = (isMobile() ? 'code__transactions_mobile.html' : 'code__transactions_desktop.html') + '?focus=search';
        }
      }
    });
  }

  /* Floating Action Button disabled on mobile because headers already provide + Add / + Record without overlapping cards/buttons */
  function setupMobileFab() {
    const existing = document.getElementById('sw-mobile-fab');
    if (existing) existing.remove();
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
          } catch (_) {}
          clearAccountUi();
          window.SW_API.clearSessionToken();
          window.location.replace(isMobile() ? 'code__login_mobile.html' : 'code__login_desktop.html');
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

  function syncThemeToggleButton(btn) {
    if (!btn) return;
    const isDark = window.SW_THEME
      ? window.SW_THEME.isDark()
      : document.documentElement.classList.contains('dark');
    const nextLabel = isDark ? 'Light' : 'Dark';
    const aria = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    btn.setAttribute('aria-label', aria);
    btn.setAttribute('title', aria);
    btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    btn.innerHTML =
      '<i data-lucide="' + (isDark ? 'sun' : 'moon') + '" class="w-4 h-4 shrink-0" aria-hidden="true"></i>' +
      '<span class="sw-theme-toggle-label">' + nextLabel + '</span>';
    refreshIcons();
  }

  function mountThemeToggle() {
    if (document.getElementById('sw-theme-toggle')) return;

    const btn = document.createElement('button');
    btn.id = 'sw-theme-toggle';
    btn.type = 'button';
    btn.className = 'sw-theme-toggle';
    syncThemeToggleButton(btn);

    btn.addEventListener('click', function () {
      const currentlyDark = window.SW_THEME
        ? window.SW_THEME.isDark()
        : document.documentElement.classList.contains('dark');
      const next = currentlyDark ? 'light' : 'dark';
      if (window.SW_THEME) {
        window.SW_THEME.set(next);
      } else {
        document.documentElement.classList.toggle('dark', next === 'dark');
        document.documentElement.dataset.swTheme = next;
        document.documentElement.style.colorScheme = next;
        try { window.localStorage.setItem('sw_theme', next); } catch (_) {}
      }
      syncThemeToggleButton(btn);
    });
    window.addEventListener('sw-theme-change', function () { syncThemeToggleButton(btn); });

    const mobileHeader = document.querySelector('.sw-mobile-shell > header');
    const desktopHeader = document.querySelector('aside + div > header');
    const header = mobileHeader || desktopHeader;

    if (header) {
      const last = header.lastElementChild;
      // Replace empty spacer <span class="w-10"></span> on centered mobile sub-page headers
      if (mobileHeader && last && last.tagName === 'SPAN' && last.children.length === 0 && !(last.textContent || '').trim()) {
        last.replaceWith(btn);
      } else if (header.children.length >= 2 && last && last.tagName === 'DIV') {
        last.insertBefore(btn, last.firstChild);
      } else if (header.children.length >= 2 && last) {
        const wrap = document.createElement('div');
        wrap.className = 'flex items-center gap-2 shrink-0';
        header.insertBefore(wrap, last);
        wrap.appendChild(btn);
        wrap.appendChild(last);
      } else {
        header.appendChild(btn);
      }
    } else {
      btn.classList.add('sw-theme-toggle-floating');
      document.body.appendChild(btn);
    }
    refreshIcons();
  }

  document.addEventListener('DOMContentLoaded', function () {
    enforceHiddenModals();
    hydrateBrandLogo();
    setupFixedCollapsibleSidebar();
    mountThemeToggle();
    wireLogoutLinks();
    setupKeyboardShortcuts();
    setupMobileFab();
    refreshIcons();
    // Safety fallback so a page can never stay hidden behind sw-booting
    setTimeout(markReady, 1500);
  });
  window.addEventListener('pageshow', enforceHiddenModals);

  window.SW_UI = {
    showToast,
    showInlineBanner,
    hideInlineBanner,
    buildEmptyState,
    buildSkeleton,
    showSkeleton,
    hydrateUserChrome,
    clearAccountUi,
    markReady,
    showLoadError,
    setButtonLoading,
    enhancePasswordInput,
    setFieldError,
    openModal,
    closeModal,
    wireLogoutLinks,
    refreshIcons,
    hydrateBrandLogo,
    setupFixedCollapsibleSidebar,
    mountThemeToggle,
    toggleSidebar: function () {
      applySidebarState(!document.body.classList.contains('sw-sidebar-collapsed'));
    },
  };
})();

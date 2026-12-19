(function () {
  const { escapeHtml, formatRs, formatMonthLabel, formatMonthShort, CATEGORY_COLORS, CATEGORY_ICONS, CATEGORY_NAMES } = window.SW_FMT;

  let tooltipEl = null;
  let tappedHit = null;
  let tipHideTimer = null;
  let lastTouchTapAt = 0;
  let activeGesture = null;

  function clearTipTimer() {
    if (tipHideTimer) {
      clearTimeout(tipHideTimer);
      tipHideTimer = null;
    }
  }

  function scheduleTipHide(delayMs) {
    clearTipTimer();
    tipHideTimer = setTimeout(hideTip, delayMs || 2500);
  }

  function showTipAt(hit, clientX, clientY) {
    ensureTooltip();
    const raw = hit.getAttribute('data-sw-tip') || '';
    const lines = raw.split('||');
    tooltipEl.innerHTML =
      '<div class="sw-tooltip-title">' + escapeHtml(lines[0] || '') + '</div>' +
      lines.slice(1).map(function (ln) {
        return '<div class="sw-tooltip-row">' + escapeHtml(ln) + '</div>';
      }).join('');
    const pad = 12;
    const x = Math.min(Math.max(clientX, 120), window.innerWidth - 120);
    const y = Math.max(clientY, 76);
    tooltipEl.style.left = x + 'px';
    tooltipEl.style.top = (y - pad) + 'px';
    tooltipEl.classList.add('is-visible');
  }

  function hideTip() {
    clearTipTimer();
    if (tooltipEl) tooltipEl.classList.remove('is-visible');
    if (tappedHit) {
      tappedHit.classList.remove('is-tapped');
      tappedHit = null;
    }
  }

  function toggleTapTip(hit, clientX, clientY) {
    if (tappedHit === hit) {
      hideTip();
      return;
    }
    if (tappedHit) tappedHit.classList.remove('is-tapped');
    tappedHit = hit;
    hit.classList.add('is-tapped');
    const rect = hit.getBoundingClientRect();
    const cx = clientX || (rect.left + rect.width / 2);
    const cy = clientY || rect.top;
    showTipAt(hit, cx, cy);
    scheduleTipHide(2500);
  }

  function ensureTooltip() {
    if (tooltipEl) return tooltipEl;
    tooltipEl = document.createElement('div');
    tooltipEl.className = 'sw-tooltip';
    tooltipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(tooltipEl);

    document.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') {
        if (activeGesture && activeGesture.id === e.pointerId) {
          const dx = e.clientX - activeGesture.x;
          const dy = e.clientY - activeGesture.y;
          if (dx * dx + dy * dy > 100) {
            activeGesture.moved = true;
            hideTip();
          }
        }
        return;
      }
      const hit = e.target && e.target.closest ? e.target.closest('[data-sw-tip]') : null;
      if (!hit) {
        if (!tappedHit) tooltipEl.classList.remove('is-visible');
        return;
      }
      clearTipTimer();
      showTipAt(hit, e.clientX, e.clientY);
    });

    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      const target = e.target;
      const hit = target && target.closest ? target.closest('[data-sw-tip]') : null;
      if (!hit) {
        activeGesture = null;
        hideTip();
        return;
      }
      activeGesture = { id: e.pointerId, x: e.clientX, y: e.clientY, hit: hit, moved: false };
    }, { passive: true });

    document.addEventListener('pointerup', function (e) {
      if (e.pointerType === 'mouse') return;
      const g = activeGesture;
      activeGesture = null;
      if (!g || g.id !== e.pointerId || g.moved) return;
      lastTouchTapAt = Date.now();
      toggleTapTip(g.hit, e.clientX, e.clientY);
    }, { passive: true });

    document.addEventListener('pointercancel', function () {
      activeGesture = null;
      hideTip();
    }, { passive: true });

    document.addEventListener('touchend', function (e) {
      if (Date.now() - lastTouchTapAt < 80) return;
      const target = e.target;
      if (target && target.closest && target.closest('[data-sw-tip]')) return;
      if (tappedHit) hideTip();
    }, { passive: true });

    // Click fallback for mouse/keyboard users (ignores synthetic click right after a touch tap)
    document.addEventListener('click', function (e) {
      if (Date.now() - lastTouchTapAt < 450) return;
      const target = e.target;
      if (target && target.closest && target.closest('button, a, input, select, textarea, label, summary')) {
        hideTip();
        return;
      }
      const hit = target && target.closest ? target.closest('[data-sw-tip]') : null;
      if (!hit) {
        hideTip();
        return;
      }
      toggleTapTip(hit, e.clientX, e.clientY);
    });

    document.addEventListener('pointerleave', function () {
      if (!tappedHit && tooltipEl) tooltipEl.classList.remove('is-visible');
    });
    window.addEventListener('scroll', hideTip, { passive: true, capture: true });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') hideTip();
    });
    return tooltipEl;
  }

  function compactLabel(val) {
    const abs = Math.abs(val);
    if (abs >= 1000000) return (val / 1000000).toFixed(1) + 'M';
    if (abs >= 1000) return Math.round(val / 1000) + 'k';
    return String(Math.round(val));
  }

  /* Distinct SVG fill patterns for category differentiation beyond color alone */
  function buildCategoryPatternDefs(prefix) {
    const p = prefix || 'swp';
    return (
      '<defs>' +
        '<pattern id="' + p + '-0" width="8" height="8" patternUnits="userSpaceOnUse">' +
          '<rect width="8" height="8" fill="' + CATEGORY_COLORS[0] + '"/>' +
          '<path d="M0 8 L8 0" stroke="rgba(255,255,255,0.28)" stroke-width="1.4"/>' +
        '</pattern>' +
        '<pattern id="' + p + '-1" width="8" height="8" patternUnits="userSpaceOnUse">' +
          '<rect width="8" height="8" fill="' + CATEGORY_COLORS[1] + '"/>' +
          '<circle cx="4" cy="4" r="1.4" fill="rgba(255,255,255,0.34)"/>' +
        '</pattern>' +
        '<pattern id="' + p + '-2" width="8" height="8" patternUnits="userSpaceOnUse">' +
          '<rect width="8" height="8" fill="' + CATEGORY_COLORS[2] + '"/>' +
          '<path d="M0 4 H8" stroke="rgba(255,255,255,0.3)" stroke-width="1.4"/>' +
        '</pattern>' +
        '<pattern id="' + p + '-3" width="8" height="8" patternUnits="userSpaceOnUse">' +
          '<rect width="8" height="8" fill="' + CATEGORY_COLORS[3] + '"/>' +
          '<path d="M0 0 L8 8 M8 0 L0 8" stroke="rgba(255,255,255,0.24)" stroke-width="1.1"/>' +
        '</pattern>' +
        '<pattern id="' + p + '-4" width="8" height="8" patternUnits="userSpaceOnUse">' +
          '<rect width="8" height="8" fill="' + CATEGORY_COLORS[4] + '"/>' +
          '<path d="M4 0 V8" stroke="rgba(255,255,255,0.3)" stroke-width="1.4"/>' +
        '</pattern>' +
      '</defs>'
    );
  }

  /* Accessible collapsible text table fallback */
  function buildDataTableFallback(caption, headers, rows) {
    if (!rows || rows.length === 0) return '';
    return (
      '<details class="mt-2 rounded border border-light-outline-variant/80 bg-light-surface-container-low/50 text-body-sm">' +
        '<summary class="cursor-pointer select-none px-3 py-1.5 text-label-sm text-light-on-surface-variant hover:text-light-on-surface">View data table (' + escapeHtml(caption) + ')</summary>' +
        '<div class="overflow-x-auto px-3 pb-2.5">' +
          '<table class="w-full text-left border-collapse mt-1 tabular-nums">' +
            '<caption class="sw-sr-only">' + escapeHtml(caption) + '</caption>' +
            '<thead><tr class="border-b border-light-outline-variant text-label-sm text-light-on-surface-variant">' +
              headers.map(function (h, i) {
                return '<th class="py-1.5 pr-3 font-medium' + (i > 0 ? ' text-right' : '') + '">' + escapeHtml(h) + '</th>';
              }).join('') +
            '</tr></thead>' +
            '<tbody class="divide-y divide-light-outline-variant/50">' +
              rows.map(function (r) {
                return '<tr>' + r.map(function (cell, i) {
                  return '<td class="py-1.5 pr-3' + (i > 0 ? ' text-right' : '') + '">' + escapeHtml(cell) + '</td>';
                }).join('') + '</tr>';
              }).join('') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</details>'
    );
  }

  const GRID_COLOR = 'rgb(var(--sw-c-outline-variant))';
  const AXIS_TEXT = 'rgb(var(--sw-c-on-surface-variant))';
  const MAIN_TEXT = 'rgb(var(--sw-c-on-surface))';
  const SURFACE_BG = 'rgb(var(--sw-c-surface-lowest))';
  const PRIMARY = 'rgb(var(--sw-c-primary))';
  const INCOME = 'rgb(var(--sw-c-income))';
  const EXPENSE = 'rgb(var(--sw-c-expense))';
  const WARNING = 'rgb(var(--sw-c-warning))';

  function chartEmpty(message, actionHref, actionLabel) {
    if (window.SW_UI && window.SW_UI.buildEmptyState) {
      return window.SW_UI.buildEmptyState({
        icon: 'bar-chart-3',
        title: 'No chart data yet',
        description: message,
        href: actionHref || (window.SW_AUTH && window.SW_AUTH.isMobileView() ? 'code__add_income_expense_mobile.html' : 'code__add_income_expense_desktop.html'),
        actionLabel: actionLabel || 'Add transaction',
        actionIcon: 'plus',
      });
    }
    return '<div class="py-10 text-center text-body-sm text-light-on-surface-variant">' + escapeHtml(message) + '</div>';
  }

  function buildSparkline(series) {
    ensureTooltip();
    if (!series || series.length < 2) {
      return '<svg viewBox="0 0 116 34" class="w-28 h-8 sw-chart-svg" role="img" aria-label="Not enough months for a balance trend sparkline yet"><path d="M4 20 L112 20" fill="none" stroke="' + PRIMARY + '" stroke-width="1.75" stroke-dasharray="4 3"/></svg>';
    }
    let running = 0;
    const vals = series.map(function (m) {
      running += (m.totalIncome - m.totalExpenses);
      return { month: m.month, val: running };
    });
    const min = Math.min.apply(null, vals.map(function (v) { return v.val; }));
    const max = Math.max.apply(null, vals.map(function (v) { return v.val; }));
    const range = (max - min) || 1;
    const pts = vals.map(function (v, i) {
      return {
        x: 4 + (i / (vals.length - 1)) * 108,
        y: 27 - ((v.val - min) / range) * 20,
        month: v.month,
        val: v.val,
      };
    });
    const line = pts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
    const area = line + ' L' + pts[pts.length - 1].x.toFixed(1) + ' 32 L' + pts[0].x.toFixed(1) + ' 32 Z';
    const last = pts[pts.length - 1];
    const aria = 'Balance trend across ' + vals.length + ' months, latest cumulative net ' + formatRs(last.val);
    return (
      '<svg viewBox="0 0 116 34" class="w-28 h-8 sw-chart-svg" role="img" aria-label="' + escapeHtml(aria) + '">' +
      '<defs><linearGradient id="swBalGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#0F766E" stop-opacity="0.28"/>' +
      '<stop offset="100%" stop-color="#0F766E" stop-opacity="0.01"/>' +
      '</linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#swBalGrad)"/>' +
      '<path d="' + line + '" fill="none" stroke="' + PRIMARY + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(formatMonthLabel(last.month) + '||Cumulative Net: ' + formatRs(last.val)) + '" cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="3.4" fill="' + PRIMARY + '" stroke="' + SURFACE_BG + '" stroke-width="1.2"/>' +
      '</svg>'
    );
  }

  function buildLineAreaChart(series) {
    ensureTooltip();
    if (!series || series.length === 0) {
      return chartEmpty('Add transactions to view your monthly cash flow trend.');
    }
    const maxVal = Math.max.apply(null, series.map(function (m) { return Math.max(m.totalIncome, m.totalExpenses); }).concat([10000]));
    const yMax = Math.ceil(maxVal / 25000) * 25000;
    const toY = function (v) { return 188 - (v / yMax) * 158; };
    const xStart = 64, xEnd = 524;
    const step = series.length > 1 ? (xEnd - xStart) / (series.length - 1) : 0;

    let grid = '';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
      const val = yMax * t;
      const y = toY(val).toFixed(1);
      grid += '<line x1="52" y1="' + y + '" x2="536" y2="' + y + '" stroke="' + GRID_COLOR + '" stroke-width="1" stroke-dasharray="3 3"/>';
      grid += '<text x="46" y="' + (Number(y) + 4) + '" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="end">' + compactLabel(val) + '</text>';
    });

    const incPts = series.map(function (m, i) { return { x: series.length === 1 ? 294 : xStart + step * i, y: toY(m.totalIncome), m: m }; });
    const expPts = series.map(function (m, i) { return { x: series.length === 1 ? 294 : xStart + step * i, y: toY(m.totalExpenses), m: m }; });

    let body = '';
    if (series.length > 1) {
      const incPath = incPts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
      const expPath = expPts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
      body +=
        '<defs>' +
          '<linearGradient id="swIncArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#15803D" stop-opacity="0.2"/><stop offset="100%" stop-color="#15803D" stop-opacity="0.01"/></linearGradient>' +
          '<linearGradient id="swExpArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#B91C1C" stop-opacity="0.16"/><stop offset="100%" stop-color="#B91C1C" stop-opacity="0.01"/></linearGradient>' +
        '</defs>' +
        '<path d="' + incPath + ' L' + incPts[incPts.length - 1].x.toFixed(1) + ' 188 L' + incPts[0].x.toFixed(1) + ' 188 Z" fill="url(#swIncArea)"/>' +
        '<path d="' + expPath + ' L' + expPts[expPts.length - 1].x.toFixed(1) + ' 188 L' + expPts[0].x.toFixed(1) + ' 188 Z" fill="url(#swExpArea)"/>' +
        '<path d="' + incPath + '" fill="none" stroke="' + INCOME + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="' + expPath + '" fill="none" stroke="' + EXPENSE + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="6 3"/>';
    }

    incPts.forEach(function (p) {
      const net = p.m.totalIncome - p.m.totalExpenses;
      const tip = formatMonthLabel(p.m.month, true) + '||Income: ' + formatRs(p.m.totalIncome) + '||Expenses: ' + formatRs(p.m.totalExpenses) + '||Net: ' + formatRs(net, { showSign: net > 0 });
      body += '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5" fill="' + INCOME + '" stroke="' + SURFACE_BG + '" stroke-width="1.5"/>';
      body += '<text x="' + p.x.toFixed(1) + '" y="212" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="middle">' + escapeHtml(formatMonthShort(p.m.month)) + '</text>';
    });
    expPts.forEach(function (p) {
      const net = p.m.totalIncome - p.m.totalExpenses;
      const tip = formatMonthLabel(p.m.month, true) + '||Expenses: ' + formatRs(p.m.totalExpenses) + '||Income: ' + formatRs(p.m.totalIncome) + '||Net: ' + formatRs(net, { showSign: net > 0 });
      body += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (p.x - 4.5).toFixed(1) + '" y="' + (p.y - 4.5).toFixed(1) + '" width="9" height="9" rx="1.5" fill="' + EXPENSE + '" stroke="' + SURFACE_BG + '" stroke-width="1.5"/>';
    });

    const totalInc = series.reduce(function (a, m) { return a + (m.totalIncome || 0); }, 0);
    const totalExp = series.reduce(function (a, m) { return a + (m.totalExpenses || 0); }, 0);
    const aria = 'Monthly cash flow line chart across ' + series.length + ' months. Total income ' + formatRs(totalInc) + ', total expenses ' + formatRs(totalExp) + '.';
    const rows = series.map(function (m) {
      const net = (m.totalIncome || 0) - (m.totalExpenses || 0);
      return [formatMonthLabel(m.month, true), formatRs(m.totalIncome || 0), formatRs(m.totalExpenses || 0), formatRs(net, { showSign: net > 0 })];
    });
    return '<svg viewBox="0 0 560 228" class="w-full h-auto sw-chart-svg" role="img" aria-label="' + escapeHtml(aria) + '">' + grid + body + '</svg>' +
           buildDataTableFallback('Monthly Cash Flow', ['Month', 'Income', 'Expenses', 'Net'], rows);
  }

  function buildGroupedBarChart(months, opts) {
    ensureTooltip();
    if (!months || months.length === 0) {
      return chartEmpty('Add transactions to view monthly comparisons.');
    }
    const o = opts || {};
    const firstKey = o.firstKey || 'totalIncome';
    const secondKey = o.secondKey || 'totalExpenses';
    const firstLabel = o.firstLabel || 'Income';
    const secondLabel = o.secondLabel || 'Expenses';
    const firstColor = o.firstColor || INCOME;
    const secondColor = o.secondColor || EXPENSE;
    const labelFn = o.labelFn || function (item) { return formatMonthShort(item.month); };
    const titleFn = o.titleFn || function (item) { return formatMonthLabel(item.month, true); };

    const maxVal = Math.max.apply(null, months.map(function (m) {
      return Math.max(Number(m[firstKey]) || 0, Number(m[secondKey]) || 0);
    }).concat([1000]));
    const stepBase = maxVal > 100000 ? 50000 : maxVal > 20000 ? 10000 : 2500;
    const yMax = Math.ceil(maxVal / stepBase) * stepBase;
    const bottomY = 204;
    const chartH = 178;

    let defs = '<defs><pattern id="swBarStripe" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="transparent"/><path d="M0 6 L6 0" stroke="rgba(255,255,255,0.28)" stroke-width="1.4"/></pattern></defs>';
    let grid = '';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
      const y = (bottomY - t * chartH).toFixed(1);
      const val = yMax * t;
      grid += '<line x1="52" y1="' + y + '" x2="540" y2="' + y + '" stroke="' + GRID_COLOR + '" stroke-width="1" stroke-dasharray="' + (t === 0 ? '0' : '3 3') + '"/>';
      grid += '<text x="46" y="' + (Number(y) + 4) + '" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="end">' + compactLabel(val) + '</text>';
    });

    const slot = 488 / months.length;
    const barW = Math.min(26, Math.max(10, slot * 0.29));
    let bars = '';
    months.forEach(function (m, i) {
      const v1 = Number(m[firstKey]) || 0;
      const v2 = Number(m[secondKey]) || 0;
      const cx = 52 + slot * i + slot / 2;
      const h1 = (v1 / yMax) * chartH;
      const h2 = (v2 / yMax) * chartH;
      const c2 = typeof secondColor === 'function' ? secondColor(m) : secondColor;
      const diff = v1 - v2;
      const tip = titleFn(m) + '||' + firstLabel + ': ' + formatRs(v1) + '||' + secondLabel + ': ' + formatRs(v2) + '||Difference: ' + formatRs(diff, { showSign: diff > 0 });
      const b1h = Math.max(v1 > 0 ? 2 : 0, h1);
      const b2h = Math.max(v2 > 0 ? 2 : 0, h2);
      bars += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx - barW - 2).toFixed(1) + '" y="' + (bottomY - h1).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + b1h.toFixed(1) + '" rx="3" fill="' + firstColor + '"/>';
      bars += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx + 2).toFixed(1) + '" y="' + (bottomY - h2).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + b2h.toFixed(1) + '" rx="3" fill="' + c2 + '"/>';
      if (b2h > 4) {
        bars += '<rect pointer-events="none" x="' + (cx + 2).toFixed(1) + '" y="' + (bottomY - h2).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + b2h.toFixed(1) + '" rx="3" fill="url(#swBarStripe)"/>';
      }
      bars += '<text x="' + cx.toFixed(1) + '" y="226" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="middle">' + escapeHtml(labelFn(m)) + '</text>';
    });
    const aria = firstLabel + ' vs ' + secondLabel + ' grouped bar chart with ' + months.length + ' entries.';
    const rows = months.map(function (m) {
      const v1 = Number(m[firstKey]) || 0;
      const v2 = Number(m[secondKey]) || 0;
      return [titleFn(m), formatRs(v1), formatRs(v2), formatRs(v1 - v2, { showSign: v1 > v2 })];
    });
    return '<svg viewBox="0 0 560 240" class="w-full h-auto sw-chart-svg" role="img" aria-label="' + escapeHtml(aria) + '">' + defs + grid + bars + '</svg>' +
           buildDataTableFallback(firstLabel + ' vs ' + secondLabel, ['Period', firstLabel, secondLabel, 'Diff'], rows);
  }

  function buildNetSavingsBarChart(months) {
    ensureTooltip();
    if (!months || months.length === 0) {
      return chartEmpty('No monthly history yet.');
    }
    const vals = months.map(function (m) {
      return { month: m.month, net: (m.totalIncome || 0) - (m.totalExpenses || 0), inc: m.totalIncome || 0, exp: m.totalExpenses || 0 };
    });
    const maxAbs = Math.max.apply(null, vals.map(function (v) { return Math.abs(v.net); }).concat([1000]));
    const hasNeg = vals.some(function (v) { return v.net < 0; });
    const zeroY = hasNeg ? 114 : 168;
    const scaleH = hasNeg ? 78 : 132;
    const slot = 480 / vals.length;
    const barW = Math.min(36, Math.max(14, slot * 0.52));

    let body = '<line x1="48" y1="' + zeroY + '" x2="540" y2="' + zeroY + '" stroke="' + AXIS_TEXT + '" stroke-width="1.2"/>';
    body += '<text x="42" y="' + (zeroY + 4) + '" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="end">0</text>';
    vals.forEach(function (v, i) {
      const cx = 52 + slot * i + slot / 2;
      const h = (Math.abs(v.net) / maxAbs) * scaleH;
      const y = v.net >= 0 ? zeroY - h : zeroY;
      const color = v.net >= 0 ? PRIMARY : EXPENSE;
      const tip = formatMonthLabel(v.month, true) + '||Net: ' + formatRs(v.net, { showSign: v.net > 0 }) + '||Income: ' + formatRs(v.inc) + '||Expenses: ' + formatRs(v.exp);
      body += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx - barW / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(v.net !== 0 ? 3 : 0, h).toFixed(1) + '" rx="3" fill="' + color + '"/>';
      body += '<text x="' + cx.toFixed(1) + '" y="' + (v.net >= 0 ? (y - 6) : (y + h + 14)).toFixed(1) + '" fill="' + color + '" font-size="12" font-weight="600" text-anchor="middle">' + compactLabel(v.net) + '</text>';
      body += '<text x="' + cx.toFixed(1) + '" y="200" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="middle">' + escapeHtml(formatMonthShort(v.month)) + '</text>';
    });
    const rows = vals.map(function (v) {
      return [formatMonthLabel(v.month, true), formatRs(v.net, { showSign: v.net > 0 })];
    });
    return '<svg viewBox="0 0 560 214" class="w-full h-auto sw-chart-svg" role="img" aria-label="Monthly net savings bar chart across ' + vals.length + ' months">' + body + '</svg>' +
           buildDataTableFallback('Monthly Net Savings', ['Month', 'Net Savings'], rows);
  }

  function buildPieChart(items, opts) {
    ensureTooltip();
    const o = opts || {};
    const mode = o.mode === 'pie' ? 'pie' : 'donut';
    const centerLabel = o.centerLabel || 'Total';
    const size = o.size || 184;
    const total = (items || []).reduce(function (acc, it) { return acc + (Number(it.value) || 0); }, 0);
    if (total <= 0) {
      return chartEmpty('No spending data available for this breakdown yet.');
    }
    const uid = 'swpie' + Math.random().toString(36).slice(2, 6);
    const cx = 100, cy = 100, r = 78;
    const nonZero = items.filter(function (it) { return (Number(it.value) || 0) > 0; });

    let shapes = buildCategoryPatternDefs(uid);
    if (mode === 'donut') {
      const circ = 2 * Math.PI * 58;
      let offset = 0;
      nonZero.forEach(function (it) {
        const val = Number(it.value);
        const pct = (val / total) * 100;
        const len = (val / total) * circ;
        const pFill = (typeof it.index === 'number' && it.index >= 0 && it.index < 5)
          ? 'url(#' + uid + '-' + it.index + ')'
          : (it.color || CATEGORY_COLORS[it.index] || '#005A52');
        const tip = it.name + '||' + formatRs(val) + ' (' + pct.toFixed(1) + '%)';
        shapes += '<circle class="sw-chart-hit sw-pie-slice" data-sw-tip="' + escapeHtml(tip) + '" cx="' + cx + '" cy="' + cy + '" r="58" fill="none" stroke="' + pFill + '" stroke-width="24" stroke-dasharray="' + len.toFixed(2) + ' ' + circ.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
        offset += len;
      });
      shapes +=
        '<text x="' + cx + '" y="' + (cy - 5) + '" text-anchor="middle" fill="' + AXIS_TEXT + '" font-size="12">' + escapeHtml(centerLabel) + '</text>' +
        '<text x="' + cx + '" y="' + (cy + 14) + '" text-anchor="middle" fill="' + MAIN_TEXT + '" font-size="12.5" font-weight="600">' + escapeHtml(formatRs(total)) + '</text>';
    } else {
      if (nonZero.length === 1) {
        const it = nonZero[0];
        const pFill = (typeof it.index === 'number' && it.index >= 0 && it.index < 5)
          ? 'url(#' + uid + '-' + it.index + ')'
          : (it.color || CATEGORY_COLORS[it.index] || '#005A52');
        const tip = it.name + '||' + formatRs(it.value) + ' (100.0%)';
        shapes += '<circle class="sw-chart-hit sw-pie-slice" data-sw-tip="' + escapeHtml(tip) + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + pFill + '" stroke="' + SURFACE_BG + '" stroke-width="2"/>';
      } else {
        let angle = -Math.PI / 2;
        nonZero.forEach(function (it) {
          const val = Number(it.value);
          const frac = val / total;
          const nextAngle = angle + frac * Math.PI * 2;
          const x1 = cx + r * Math.cos(angle);
          const y1 = cy + r * Math.sin(angle);
          const x2 = cx + r * Math.cos(nextAngle);
          const y2 = cy + r * Math.sin(nextAngle);
          const largeArc = frac > 0.5 ? 1 : 0;
          const pFill = (typeof it.index === 'number' && it.index >= 0 && it.index < 5)
            ? 'url(#' + uid + '-' + it.index + ')'
            : (it.color || CATEGORY_COLORS[it.index] || '#005A52');
          const tip = it.name + '||' + formatRs(val) + ' (' + (frac * 100).toFixed(1) + '%)';
          const d = 'M ' + cx + ' ' + cy + ' L ' + x1.toFixed(2) + ' ' + y1.toFixed(2) + ' A ' + r + ' ' + r + ' 0 ' + largeArc + ' 1 ' + x2.toFixed(2) + ' ' + y2.toFixed(2) + ' Z';
          shapes += '<path class="sw-chart-hit sw-pie-slice" data-sw-tip="' + escapeHtml(tip) + '" d="' + d + '" fill="' + pFill + '" stroke="' + SURFACE_BG + '" stroke-width="2"/>';
          if (frac >= 0.09) {
            const mid = (angle + nextAngle) / 2;
            const lx = cx + (r * 0.62) * Math.cos(mid);
            const ly = cy + (r * 0.62) * Math.sin(mid);
            shapes += '<text x="' + lx.toFixed(1) + '" y="' + (ly + 4).toFixed(1) + '" text-anchor="middle" fill="#FFFFFF" font-size="12" font-weight="700" pointer-events="none">' + Math.round(frac * 100) + '%</text>';
          }
          angle = nextAngle;
        });
      }
    }

    const summary = nonZero.map(function (it) {
      return it.name + ' ' + formatRs(it.value) + ' (' + (((Number(it.value) || 0) / total) * 100).toFixed(1) + '%)';
    }).join(', ');
    const aria = 'Category ' + mode + ' chart totaling ' + formatRs(total) + ': ' + summary;
    const rows = nonZero.map(function (it) {
      const val = Number(it.value) || 0;
      return [it.name, formatRs(val), ((val / total) * 100).toFixed(1) + '%'];
    });
    return '<svg viewBox="0 0 200 200" style="width:' + size + 'px;height:' + size + 'px" class="mx-auto shrink-0 overflow-visible sw-chart-svg" role="img" aria-label="' + escapeHtml(aria) + '">' + shapes + '</svg>' +
           (o.hideTable ? '' : buildDataTableFallback(centerLabel + ' Breakdown', ['Category', 'Amount', 'Share'], rows));
  }

  function buildHorizontalCategoryBars(items, opts) {
    ensureTooltip();
    const o = opts || {};
    const list = (items || []).slice();
    if (o.sortDesc !== false) {
      list.sort(function (a, b) { return (b.amount || 0) - (a.amount || 0); });
    }
    const maxVal = Math.max.apply(null, list.map(function (c) { return Math.max(c.amount || 0, c.limit || 0); }).concat([0]));
    if (maxVal <= 0) {
      return chartEmpty('No category spending recorded yet.');
    }
    return list.map(function (c) {
      const amt = Number(c.amount) || 0;
      const lim = Number(c.limit) || 0;
      const color = c.color || CATEGORY_COLORS[c.index] || '#005A52';
      const iconName = CATEGORY_ICONS[c.index] || 'layers';
      const w = (amt / maxVal) * 100;
      const markerPos = lim > 0 ? Math.min(100, (lim / maxVal) * 100) : null;
      const tip = c.name + '||Spent: ' + formatRs(amt) + (lim > 0 ? '||Limit: ' + formatRs(lim) : '') + (c.percent !== undefined ? '||Share: ' + Number(c.percent).toFixed(1) + '%' : '');
      return (
        '<div class="flex flex-col gap-1.5 sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" role="group" aria-label="' + escapeHtml(c.name + ': ' + formatRs(amt)) + '">' +
          '<div class="flex items-center justify-between gap-2 text-body-sm">' +
            '<span class="inline-flex items-center gap-2 font-medium text-light-on-surface">' +
              '<span class="w-5 h-5 rounded inline-flex items-center justify-center shrink-0 text-white" style="background:' + color + '"><i data-lucide="' + iconName + '" class="w-3 h-3"></i></span>' +
              escapeHtml(c.name) +
            '</span>' +
            '<span class="tabular-nums text-right text-light-on-surface"><strong>' + formatRs(amt) + '</strong>' + (c.percent !== undefined ? ' <span class="text-light-on-surface-variant">(' + Number(c.percent).toFixed(1) + '%)</span>' : '') + '</span>' +
          '</div>' +
          '<div class="relative w-full h-3 rounded-full bg-light-surface-container-low overflow-visible">' +
            '<div class="h-full rounded-full sw-bar-fill" style="width:' + Math.max(amt > 0 ? 1.5 : 0, w).toFixed(1) + '%;background:' + color + '"></div>' +
            (markerPos !== null ? '<span title="Budget Limit" style="left:' + markerPos.toFixed(1) + '%" class="absolute -top-0.5 -bottom-0.5 w-0.5 bg-light-on-surface/70 rounded"></span>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function buildRadialGauge(percent, opts) {
    ensureTooltip();
    const o = opts || {};
    const raw = Number(percent) || 0;
    const clamped = Math.max(0, Math.min(100, raw));
    const size = o.size || 104;
    const color = o.color || (raw > 100 ? EXPENSE : raw >= 80 ? WARNING : PRIMARY);
    const label = o.label || 'Rate';
    const sub = o.sub || (raw.toFixed(0) + '%');
    const r = 38;
    const circ = 2 * Math.PI * r;
    const dash = (clamped / 100) * circ;
    const tip = label + ': ' + raw.toFixed(1) + '%';
    return (
      '<svg viewBox="0 0 100 100" style="width:' + size + 'px;height:' + size + 'px" class="shrink-0 sw-chart-hit sw-chart-svg" data-sw-tip="' + escapeHtml(tip) + '" role="img" aria-label="' + escapeHtml(label + ' ' + raw.toFixed(1) + ' percent') + '">' +
        '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="' + GRID_COLOR + '" stroke-width="10"/>' +
        '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + dash.toFixed(2) + ' ' + circ.toFixed(2) + '" transform="rotate(-90 50 50)"/>' +
        '<text x="50" y="48" text-anchor="middle" fill="' + MAIN_TEXT + '" font-size="15" font-weight="700">' + escapeHtml(sub) + '</text>' +
        '<text x="50" y="65" text-anchor="middle" fill="' + AXIS_TEXT + '" font-size="12" font-weight="500">' + escapeHtml(label) + '</text>' +
      '</svg>'
    );
  }

  function buildCumulativeBalanceChart(months) {
    ensureTooltip();
    if (!months || months.length === 0) {
      return chartEmpty('Add transactions across months to plot your cumulative balance curve.');
    }
    let running = 0;
    const series = months.map(function (m) {
      const net = (m.totalIncome || 0) - (m.totalExpenses || 0);
      running += net;
      return { month: m.month, val: running, net: net };
    });
    const minVal = Math.min(0, Math.min.apply(null, series.map(function (s) { return s.val; })));
    const maxVal = Math.max(1000, Math.max.apply(null, series.map(function (s) { return s.val; })));
    const pad = (maxVal - minVal) * 0.12;
    const lo = minVal - (minVal < 0 ? pad : 0);
    const hi = maxVal + pad;
    const span = (hi - lo) || 1;
    const toY = function (v) { return 188 - ((v - lo) / span) * 156; };
    const xStart = 60, xEnd = 528;
    const step = series.length > 1 ? (xEnd - xStart) / (series.length - 1) : 0;

    let grid = '';
    [0, 0.33, 0.66, 1].forEach(function (t) {
      const v = lo + span * t;
      const y = toY(v).toFixed(1);
      grid += '<line x1="52" y1="' + y + '" x2="538" y2="' + y + '" stroke="' + GRID_COLOR + '" stroke-width="1" stroke-dasharray="3 3"/>';
      grid += '<text x="46" y="' + (Number(y) + 4) + '" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="end">' + compactLabel(v) + '</text>';
    });

    const pts = series.map(function (s, i) {
      return { x: series.length === 1 ? 294 : xStart + step * i, y: toY(s.val), s: s };
    });
    let body = '';
    if (pts.length > 1) {
      const path = pts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
      const baseLineY = toY(Math.max(0, lo)).toFixed(1);
      body +=
        '<defs><linearGradient id="swCumGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0F766E" stop-opacity="0.24"/><stop offset="100%" stop-color="#0F766E" stop-opacity="0.01"/></linearGradient></defs>' +
        '<path d="' + path + ' L' + pts[pts.length - 1].x.toFixed(1) + ' ' + baseLineY + ' L' + pts[0].x.toFixed(1) + ' ' + baseLineY + ' Z" fill="url(#swCumGrad)"/>' +
        '<path d="' + path + '" fill="none" stroke="' + PRIMARY + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    pts.forEach(function (p) {
      const tip = formatMonthLabel(p.s.month, true) + '||Cumulative Balance: ' + formatRs(p.s.val) + '||Month Net: ' + formatRs(p.s.net, { showSign: p.s.net > 0 });
      body += '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5" fill="' + SURFACE_BG + '" stroke="' + PRIMARY + '" stroke-width="2.2"/>';
      body += '<text x="' + p.x.toFixed(1) + '" y="212" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="middle">' + escapeHtml(formatMonthShort(p.s.month)) + '</text>';
    });
    const rows = series.map(function (s) {
      return [formatMonthLabel(s.month, true), formatRs(s.net, { showSign: s.net > 0 }), formatRs(s.val)];
    });
    return '<svg viewBox="0 0 560 228" class="w-full h-auto sw-chart-svg" role="img" aria-label="Cumulative net balance growth curve ending at ' + escapeHtml(formatRs(running)) + '">' + grid + body + '</svg>' +
           buildDataTableFallback('Cumulative Balance', ['Month', 'Month Net', 'Cumulative'], rows);
  }

  function buildSavingsRateBarChart(months) {
    ensureTooltip();
    if (!months || months.length === 0) {
      return chartEmpty('No monthly history yet.');
    }
    const items = months.map(function (m) {
      const inc = m.totalIncome || 0;
      const exp = m.totalExpenses || 0;
      const rate = inc > 0 ? ((inc - exp) / inc) * 100 : (exp > 0 ? -100 : 0);
      return { month: m.month, rate: rate, inc: inc, exp: exp };
    });
    const maxAbs = Math.max(40, Math.min(100, Math.max.apply(null, items.map(function (x) { return Math.abs(x.rate); }))));
    const hasNeg = items.some(function (x) { return x.rate < 0; });
    const zeroY = hasNeg ? 114 : 168;
    const scaleH = hasNeg ? 76 : 130;
    const slot = 480 / items.length;
    const barW = Math.min(34, Math.max(14, slot * 0.5));

    let body = '<line x1="48" y1="' + zeroY + '" x2="540" y2="' + zeroY + '" stroke="' + AXIS_TEXT + '" stroke-width="1.2"/>';
    body += '<text x="42" y="' + (zeroY + 4) + '" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="end">0%</text>';
    items.forEach(function (it, i) {
      const clamped = Math.max(-100, Math.min(100, it.rate));
      const h = (Math.abs(clamped) / maxAbs) * scaleH;
      const y = clamped >= 0 ? zeroY - h : zeroY;
      const cx = 52 + slot * i + slot / 2;
      const color = clamped >= 25 ? INCOME : clamped >= 10 ? PRIMARY : clamped >= 0 ? WARNING : EXPENSE;
      const tip = formatMonthLabel(it.month, true) + '||Savings Rate: ' + it.rate.toFixed(1) + '%||Income: ' + formatRs(it.inc) + '||Expenses: ' + formatRs(it.exp);
      body += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx - barW / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(clamped !== 0 ? 3 : 0, h).toFixed(1) + '" rx="3" fill="' + color + '"/>';
      body += '<text x="' + cx.toFixed(1) + '" y="' + (clamped >= 0 ? (y - 6) : (y + h + 14)).toFixed(1) + '" fill="' + color + '" font-size="12" font-weight="600" text-anchor="middle">' + Math.round(it.rate) + '%</text>';
      body += '<text x="' + cx.toFixed(1) + '" y="200" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="middle">' + escapeHtml(formatMonthShort(it.month)) + '</text>';
    });
    const rows = items.map(function (it) {
      return [formatMonthLabel(it.month, true), it.rate.toFixed(1) + '%'];
    });
    return '<svg viewBox="0 0 560 214" class="w-full h-auto sw-chart-svg" role="img" aria-label="Monthly savings rate percentage bar chart">' + body + '</svg>' +
           buildDataTableFallback('Savings Rate', ['Month', 'Savings Rate'], rows);
  }

  function buildStackedCategoryBarChart(months) {
    ensureTooltip();
    if (!months || months.length === 0) {
      return chartEmpty('Add expenses to view monthly stacked categories.');
    }
    const uid = 'swstk' + Math.random().toString(36).slice(2, 6);
    const maxTot = Math.max.apply(null, months.map(function (m) { return m.totalExpenses || 0; }).concat([1000]));
    const stepBase = maxTot > 100000 ? 50000 : maxTot > 20000 ? 10000 : 2500;
    const yMax = Math.ceil(maxTot / stepBase) * stepBase;
    const bottomY = 200;
    const chartH = 172;

    let grid = buildCategoryPatternDefs(uid);
    [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
      const y = (bottomY - t * chartH).toFixed(1);
      grid += '<line x1="52" y1="' + y + '" x2="540" y2="' + y + '" stroke="' + GRID_COLOR + '" stroke-width="1" stroke-dasharray="' + (t === 0 ? '0' : '3 3') + '"/>';
      grid += '<text x="46" y="' + (Number(y) + 4) + '" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="end">' + compactLabel(yMax * t) + '</text>';
    });

    const slot = 488 / months.length;
    const barW = Math.min(44, Math.max(16, slot * 0.54));
    let bars = '';
    months.forEach(function (m, i) {
      const cx = 52 + slot * i + slot / 2;
      let curY = bottomY;
      const byCat = m.byCategory || [0, 0, 0, 0, 0];
      for (let c = 0; c < 5; c++) {
        const val = Number(byCat[c]) || 0;
        if (val <= 0) continue;
        const h = (val / yMax) * chartH;
        curY -= h;
        const tip = formatMonthLabel(m.month, true) + ' — ' + CATEGORY_NAMES[c] + '||Amount: ' + formatRs(val) + '||Month Total: ' + formatRs(m.totalExpenses || 0);
        bars += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx - barW / 2).toFixed(1) + '" y="' + curY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, h).toFixed(1) + '" rx="1.5" fill="url(#' + uid + '-' + c + ')" stroke="' + SURFACE_BG + '" stroke-width="0.9"/>';
      }
      bars += '<text x="' + cx.toFixed(1) + '" y="222" fill="' + AXIS_TEXT + '" font-size="12" text-anchor="middle">' + escapeHtml(formatMonthShort(m.month)) + '</text>';
    });
    const legend = CATEGORY_NAMES.map(function (n, idx) {
      return '<span class="inline-flex items-center gap-1.5">' +
        '<span class="w-4 h-4 rounded inline-flex items-center justify-center text-white" style="background:' + CATEGORY_COLORS[idx] + '"><i data-lucide="' + CATEGORY_ICONS[idx] + '" class="w-2.5 h-2.5"></i></span>' +
        escapeHtml(n) + '</span>';
    }).join('');
    const rows = months.map(function (m) {
      const bc = m.byCategory || [0, 0, 0, 0, 0];
      return [formatMonthLabel(m.month, true), formatRs(bc[0]), formatRs(bc[1]), formatRs(bc[2]), formatRs(bc[3]), formatRs(bc[4])];
    });
    return '<svg viewBox="0 0 560 236" class="w-full h-auto sw-chart-svg" role="img" aria-label="Monthly stacked expense categories bar chart across ' + months.length + ' months">' + grid + bars + '</svg>' +
           '<div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-label-sm text-light-on-surface-variant mt-2">' + legend + '</div>' +
           buildDataTableFallback('Category History', ['Month'].concat(CATEGORY_NAMES), rows);
  }

  window.SW_CHARTS = {
    ensureTooltip,
    hideTip,
    buildDataTableFallback,
    buildSparkline,
    buildLineAreaChart,
    buildGroupedBarChart,
    buildNetSavingsBarChart,
    buildPieChart,
    buildHorizontalCategoryBars,
    buildRadialGauge,
    buildCumulativeBalanceChart,
    buildSavingsRateBarChart,
    buildStackedCategoryBarChart,
  };
})();

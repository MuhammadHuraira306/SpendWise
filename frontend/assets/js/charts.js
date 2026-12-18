(function () {
  const { escapeHtml, formatRs, formatMonthLabel, formatMonthShort, CATEGORY_COLORS } = window.SW_FMT;

  let tooltipEl = null;

  function ensureTooltip() {
    if (tooltipEl) return tooltipEl;
    tooltipEl = document.createElement('div');
    tooltipEl.className = 'sw-tooltip';
    tooltipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(tooltipEl);

    document.addEventListener('pointermove', function (e) {
      const hit = e.target && e.target.closest ? e.target.closest('[data-sw-tip]') : null;
      if (!hit) {
        tooltipEl.classList.remove('is-visible');
        return;
      }
      const raw = hit.getAttribute('data-sw-tip') || '';
      const lines = raw.split('||');
      tooltipEl.innerHTML =
        '<div class="sw-tooltip-title">' + escapeHtml(lines[0] || '') + '</div>' +
        lines.slice(1).map(function (ln) {
          return '<div class="sw-tooltip-row">' + escapeHtml(ln) + '</div>';
        }).join('');
      const pad = 12;
      const x = Math.min(Math.max(e.clientX, 110), window.innerWidth - 110);
      const y = Math.max(e.clientY, 72);
      tooltipEl.style.left = x + 'px';
      tooltipEl.style.top = (y - pad) + 'px';
      tooltipEl.classList.add('is-visible');
    });

    document.addEventListener('pointerleave', function () {
      if (tooltipEl) tooltipEl.classList.remove('is-visible');
    });
    window.addEventListener('scroll', function () {
      if (tooltipEl) tooltipEl.classList.remove('is-visible');
    }, { passive: true });
    return tooltipEl;
  }

  function compactLabel(val) {
    const abs = Math.abs(val);
    if (abs >= 1000000) return (val / 1000000).toFixed(1) + 'M';
    if (abs >= 1000) return Math.round(val / 1000) + 'k';
    return String(Math.round(val));
  }

  function buildSparkline(series) {
    ensureTooltip();
    if (!series || series.length < 2) {
      return '<svg viewBox="0 0 116 34" class="w-28 h-8" role="img" aria-label="Balance trend sparkline"><path d="M4 20 L112 20" fill="none" stroke="#005A52" stroke-width="1.75" stroke-dasharray="4 3"/></svg>';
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
    return (
      '<svg viewBox="0 0 116 34" class="w-28 h-8" role="img" aria-label="Balance growth sparkline">' +
      '<defs><linearGradient id="swBalGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#005A52" stop-opacity="0.24"/>' +
      '<stop offset="100%" stop-color="#005A52" stop-opacity="0.01"/>' +
      '</linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#swBalGrad)"/>' +
      '<path d="' + line + '" fill="none" stroke="#005A52" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(formatMonthLabel(last.month) + '||Cumulative Net: ' + formatRs(last.val)) + '" cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="3.2" fill="#005A52" stroke="#FFFFFF" stroke-width="1.2"/>' +
      '</svg>'
    );
  }

  function buildLineAreaChart(series) {
    ensureTooltip();
    if (!series || series.length === 0) {
      return '<div class="py-12 text-center text-body-sm text-light-on-surface-variant">Add transactions to view your monthly cash flow trend.</div>';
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
      grid += '<line x1="48" y1="' + y + '" x2="536" y2="' + y + '" stroke="#E4E0D6" stroke-width="1" stroke-dasharray="3 3"/>';
      grid += '<text x="42" y="' + (Number(y) + 4) + '" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="end">' + compactLabel(val) + '</text>';
    });

    const incPts = series.map(function (m, i) { return { x: series.length === 1 ? 294 : xStart + step * i, y: toY(m.totalIncome), m: m }; });
    const expPts = series.map(function (m, i) { return { x: series.length === 1 ? 294 : xStart + step * i, y: toY(m.totalExpenses), m: m }; });

    let body = '';
    if (series.length > 1) {
      const incPath = incPts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
      const expPath = expPts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
      body +=
        '<defs>' +
          '<linearGradient id="swIncArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#15803D" stop-opacity="0.18"/><stop offset="100%" stop-color="#15803D" stop-opacity="0.01"/></linearGradient>' +
          '<linearGradient id="swExpArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#C23B38" stop-opacity="0.13"/><stop offset="100%" stop-color="#C23B38" stop-opacity="0.01"/></linearGradient>' +
        '</defs>' +
        '<path d="' + incPath + ' L' + incPts[incPts.length - 1].x.toFixed(1) + ' 188 L' + incPts[0].x.toFixed(1) + ' 188 Z" fill="url(#swIncArea)"/>' +
        '<path d="' + expPath + ' L' + expPts[expPts.length - 1].x.toFixed(1) + ' 188 L' + expPts[0].x.toFixed(1) + ' 188 Z" fill="url(#swExpArea)"/>' +
        '<path d="' + incPath + '" fill="none" stroke="#15803D" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="' + expPath + '" fill="none" stroke="#C23B38" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
    }

    incPts.forEach(function (p) {
      const net = p.m.totalIncome - p.m.totalExpenses;
      const tip = formatMonthLabel(p.m.month, true) + '||Income: ' + formatRs(p.m.totalIncome) + '||Expenses: ' + formatRs(p.m.totalExpenses) + '||Net: ' + formatRs(net, { showSign: net > 0 });
      body += '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4.5" fill="#15803D" stroke="#FFFFFF" stroke-width="1.5"/>';
      body += '<text x="' + p.x.toFixed(1) + '" y="210" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="middle">' + escapeHtml(formatMonthShort(p.m.month)) + '</text>';
    });
    expPts.forEach(function (p) {
      const net = p.m.totalIncome - p.m.totalExpenses;
      const tip = formatMonthLabel(p.m.month, true) + '||Expenses: ' + formatRs(p.m.totalExpenses) + '||Income: ' + formatRs(p.m.totalIncome) + '||Net: ' + formatRs(net, { showSign: net > 0 });
      body += '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4.5" fill="#C23B38" stroke="#FFFFFF" stroke-width="1.5"/>';
    });

    return '<svg viewBox="0 0 560 226" class="w-full h-auto" role="img" aria-label="Monthly income vs expenses trend chart">' + grid + body + '</svg>';
  }

  function buildGroupedBarChart(months, opts) {
    ensureTooltip();
    if (!months || months.length === 0) {
      return '<div class="py-12 text-center text-body-sm text-light-on-surface-variant">Add transactions to view monthly comparisons.</div>';
    }
    const o = opts || {};
    const firstKey = o.firstKey || 'totalIncome';
    const secondKey = o.secondKey || 'totalExpenses';
    const firstLabel = o.firstLabel || 'Income';
    const secondLabel = o.secondLabel || 'Expenses';
    const firstColor = o.firstColor || '#15803D';
    const secondColor = o.secondColor || '#C23B38';
    const labelFn = o.labelFn || function (item) { return formatMonthShort(item.month); };
    const titleFn = o.titleFn || function (item) { return formatMonthLabel(item.month, true); };

    const maxVal = Math.max.apply(null, months.map(function (m) {
      return Math.max(Number(m[firstKey]) || 0, Number(m[secondKey]) || 0);
    }).concat([1000]));
    const stepBase = maxVal > 100000 ? 50000 : maxVal > 20000 ? 10000 : 2500;
    const yMax = Math.ceil(maxVal / stepBase) * stepBase;
    const bottomY = 204;
    const chartH = 178;

    let grid = '';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
      const y = (bottomY - t * chartH).toFixed(1);
      const val = yMax * t;
      grid += '<line x1="48" y1="' + y + '" x2="540" y2="' + y + '" stroke="#E4E0D6" stroke-width="1" stroke-dasharray="' + (t === 0 ? '0' : '3 3') + '"/>';
      grid += '<text x="42" y="' + (Number(y) + 4) + '" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="end">' + compactLabel(val) + '</text>';
    });

    const slot = 492 / months.length;
    const barW = Math.min(26, Math.max(10, slot * 0.29));
    let bars = '';
    months.forEach(function (m, i) {
      const v1 = Number(m[firstKey]) || 0;
      const v2 = Number(m[secondKey]) || 0;
      const cx = 48 + slot * i + slot / 2;
      const h1 = (v1 / yMax) * chartH;
      const h2 = (v2 / yMax) * chartH;
      const c2 = typeof secondColor === 'function' ? secondColor(m) : secondColor;
      const diff = v1 - v2;
      const tip = titleFn(m) + '||' + firstLabel + ': ' + formatRs(v1) + '||' + secondLabel + ': ' + formatRs(v2) + '||Difference: ' + formatRs(diff, { showSign: diff > 0 });
      bars += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx - barW - 2).toFixed(1) + '" y="' + (bottomY - h1).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(v1 > 0 ? 2 : 0, h1).toFixed(1) + '" rx="3" fill="' + firstColor + '"/>';
      bars += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx + 2).toFixed(1) + '" y="' + (bottomY - h2).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(v2 > 0 ? 2 : 0, h2).toFixed(1) + '" rx="3" fill="' + c2 + '"/>';
      bars += '<text x="' + cx.toFixed(1) + '" y="224" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="middle">' + escapeHtml(labelFn(m)) + '</text>';
    });
    return '<svg viewBox="0 0 560 238" class="w-full h-auto" role="img" aria-label="Grouped bar comparison chart">' + grid + bars + '</svg>';
  }

  function buildNetSavingsBarChart(months) {
    ensureTooltip();
    if (!months || months.length === 0) {
      return '<div class="py-10 text-center text-body-sm text-light-on-surface-variant">No monthly history yet.</div>';
    }
    const vals = months.map(function (m) {
      return { month: m.month, net: (m.totalIncome || 0) - (m.totalExpenses || 0), inc: m.totalIncome || 0, exp: m.totalExpenses || 0 };
    });
    const maxAbs = Math.max.apply(null, vals.map(function (v) { return Math.abs(v.net); }).concat([1000]));
    const hasNeg = vals.some(function (v) { return v.net < 0; });
    const zeroY = hasNeg ? 112 : 168;
    const scaleH = hasNeg ? 80 : 138;
    const slot = 480 / vals.length;
    const barW = Math.min(36, Math.max(14, slot * 0.52));

    let body = '<line x1="44" y1="' + zeroY + '" x2="540" y2="' + zeroY + '" stroke="#727670" stroke-width="1.2"/>';
    body += '<text x="38" y="' + (zeroY + 4) + '" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="10" text-anchor="end">0</text>';
    vals.forEach(function (v, i) {
      const cx = 48 + slot * i + slot / 2;
      const h = (Math.abs(v.net) / maxAbs) * scaleH;
      const y = v.net >= 0 ? zeroY - h : zeroY;
      const color = v.net >= 0 ? '#005A52' : '#C23B38';
      const tip = formatMonthLabel(v.month, true) + '||Net: ' + formatRs(v.net, { showSign: v.net > 0 }) + '||Income: ' + formatRs(v.inc) + '||Expenses: ' + formatRs(v.exp);
      body += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx - barW / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(v.net !== 0 ? 3 : 0, h).toFixed(1) + '" rx="3" fill="' + color + '"/>';
      body += '<text x="' + cx.toFixed(1) + '" y="' + (v.net >= 0 ? (y - 5) : (y + h + 12)).toFixed(1) + '" fill="' + color + '" font-family="DM Sans, sans-serif" font-size="10" font-weight="600" text-anchor="middle">' + compactLabel(v.net) + '</text>';
      body += '<text x="' + cx.toFixed(1) + '" y="196" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="middle">' + escapeHtml(formatMonthShort(v.month)) + '</text>';
    });
    return '<svg viewBox="0 0 560 210" class="w-full h-auto" role="img" aria-label="Monthly net savings bar chart">' + body + '</svg>';
  }

  function buildPieChart(items, opts) {
    ensureTooltip();
    const o = opts || {};
    const mode = o.mode === 'pie' ? 'pie' : 'donut';
    const centerLabel = o.centerLabel || 'Total';
    const size = o.size || 180;
    const total = (items || []).reduce(function (acc, it) { return acc + (Number(it.value) || 0); }, 0);
    if (total <= 0) {
      return '<div class="py-10 text-center text-body-sm text-light-on-surface-variant">No data available for this chart yet.</div>';
    }
    const cx = 100, cy = 100, r = 78;
    const nonZero = items.filter(function (it) { return (Number(it.value) || 0) > 0; });

    let shapes = '';
    if (mode === 'donut') {
      const circ = 2 * Math.PI * 58;
      let offset = 0;
      nonZero.forEach(function (it) {
        const val = Number(it.value);
        const pct = (val / total) * 100;
        const len = (val / total) * circ;
        const color = it.color || CATEGORY_COLORS[it.index] || '#005A52';
        const tip = it.name + '||' + formatRs(val) + ' (' + pct.toFixed(1) + '%)';
        shapes += '<circle class="sw-chart-hit sw-pie-slice" data-sw-tip="' + escapeHtml(tip) + '" cx="' + cx + '" cy="' + cy + '" r="58" fill="none" stroke="' + color + '" stroke-width="24" stroke-dasharray="' + len.toFixed(2) + ' ' + circ.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
        offset += len;
      });
      shapes +=
        '<text x="' + cx + '" y="' + (cy - 5) + '" text-anchor="middle" fill="#5C605B" font-size="11" font-family="DM Sans, sans-serif">' + escapeHtml(centerLabel) + '</text>' +
        '<text x="' + cx + '" y="' + (cy + 14) + '" text-anchor="middle" fill="#171816" font-size="13" font-weight="600" font-family="DM Sans, sans-serif">' + escapeHtml(formatRs(total)) + '</text>';
    } else {
      // True filled Pie Chart using SVG arc paths
      if (nonZero.length === 1) {
        const it = nonZero[0];
        const color = it.color || CATEGORY_COLORS[it.index] || '#005A52';
        const tip = it.name + '||' + formatRs(it.value) + ' (100.0%)';
        shapes += '<circle class="sw-chart-hit sw-pie-slice" data-sw-tip="' + escapeHtml(tip) + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + color + '" stroke="#FFFFFF" stroke-width="2"/>';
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
          const color = it.color || CATEGORY_COLORS[it.index] || '#005A52';
          const tip = it.name + '||' + formatRs(val) + ' (' + (frac * 100).toFixed(1) + '%)';
          const d = 'M ' + cx + ' ' + cy + ' L ' + x1.toFixed(2) + ' ' + y1.toFixed(2) + ' A ' + r + ' ' + r + ' 0 ' + largeArc + ' 1 ' + x2.toFixed(2) + ' ' + y2.toFixed(2) + ' Z';
          shapes += '<path class="sw-chart-hit sw-pie-slice" data-sw-tip="' + escapeHtml(tip) + '" d="' + d + '" fill="' + color + '" stroke="#FFFFFF" stroke-width="2"/>';
          if (frac >= 0.08) {
            const mid = (angle + nextAngle) / 2;
            const lx = cx + (r * 0.62) * Math.cos(mid);
            const ly = cy + (r * 0.62) * Math.sin(mid);
            shapes += '<text x="' + lx.toFixed(1) + '" y="' + (ly + 3.5).toFixed(1) + '" text-anchor="middle" fill="#FFFFFF" font-size="10" font-weight="600" pointer-events="none" font-family="DM Sans, sans-serif">' + Math.round(frac * 100) + '%</text>';
          }
          angle = nextAngle;
        });
      }
    }

    return '<svg viewBox="0 0 200 200" style="width:' + size + 'px;height:' + size + 'px" class="mx-auto shrink-0 overflow-visible" role="img" aria-label="Category ' + mode + ' chart">' + shapes + '</svg>';
  }

  function buildHorizontalCategoryBars(items, opts) {
    ensureTooltip();
    const o = opts || {};
    const list = (items || []).slice();
    if (o.sortDesc !== false) {
      list.sort(function (a, b) { return (b.amount || 0) - (a.amount || 0); });
    }
    const maxVal = Math.max.apply(null, list.map(function (c) { return Math.max(c.amount || 0, c.limit || 0); }).concat([1]));
    return list.map(function (c) {
      const amt = Number(c.amount) || 0;
      const lim = Number(c.limit) || 0;
      const color = c.color || CATEGORY_COLORS[c.index] || '#005A52';
      const w = (amt / maxVal) * 100;
      const markerPos = lim > 0 ? Math.min(100, (lim / maxVal) * 100) : null;
      const tip = c.name + '||Spent: ' + formatRs(amt) + (lim > 0 ? '||Limit: ' + formatRs(lim) : '') + (c.percent !== undefined ? '||Share: ' + Number(c.percent).toFixed(1) + '%' : '');
      return (
        '<div class="flex flex-col gap-1.5 sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '">' +
          '<div class="flex items-center justify-between gap-2 text-body-sm">' +
            '<span class="inline-flex items-center gap-2 font-medium text-light-on-surface"><span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:' + color + '"></span>' + escapeHtml(c.name) + '</span>' +
            '<span class="tabular-nums text-light-on-surface"><strong>' + formatRs(amt) + '</strong>' + (c.percent !== undefined ? ' <span class="text-light-on-surface-variant">(' + Number(c.percent).toFixed(1) + '%)</span>' : '') + '</span>' +
          '</div>' +
          '<div class="relative w-full h-3 rounded-full bg-light-surface-container-low overflow-visible">' +
            '<div class="h-full rounded-full sw-bar-fill" style="width:' + Math.max(amt > 0 ? 1.5 : 0, w).toFixed(1) + '%;background:' + color + '"></div>' +
            (markerPos !== null ? '<span title="Budget Limit" style="left:' + markerPos.toFixed(1) + '%" class="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[#171816]/60 rounded"></span>' : '') +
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
    const color = o.color || (raw > 100 ? '#C23B38' : raw >= 80 ? '#B45309' : '#005A52');
    const label = o.label || 'Rate';
    const sub = o.sub || (raw.toFixed(0) + '%');
    const r = 38;
    const circ = 2 * Math.PI * r;
    const dash = (clamped / 100) * circ;
    const tip = label + ': ' + raw.toFixed(1) + '%';
    return (
      '<svg viewBox="0 0 100 100" style="width:' + size + 'px;height:' + size + 'px" class="shrink-0 sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" role="img" aria-label="' + escapeHtml(label) + ' gauge">' +
        '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="#EFECE4" stroke-width="10"/>' +
        '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + dash.toFixed(2) + ' ' + circ.toFixed(2) + '" transform="rotate(-90 50 50)"/>' +
        '<text x="50" y="49" text-anchor="middle" fill="#171816" font-size="16" font-weight="700" font-family="Plus Jakarta Sans, DM Sans, sans-serif">' + escapeHtml(sub) + '</text>' +
        '<text x="50" y="64" text-anchor="middle" fill="#5C605B" font-size="9" font-weight="500" font-family="DM Sans, sans-serif">' + escapeHtml(label) + '</text>' +
      '</svg>'
    );
  }

  function buildCumulativeBalanceChart(months) {
    ensureTooltip();
    if (!months || months.length === 0) {
      return '<div class="py-10 text-center text-body-sm text-light-on-surface-variant">Add transactions across months to plot your cumulative balance curve.</div>';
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
      grid += '<line x1="48" y1="' + y + '" x2="538" y2="' + y + '" stroke="#E4E0D6" stroke-width="1" stroke-dasharray="3 3"/>';
      grid += '<text x="42" y="' + (Number(y) + 4) + '" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="10.5" text-anchor="end">' + compactLabel(v) + '</text>';
    });

    const pts = series.map(function (s, i) {
      return { x: series.length === 1 ? 294 : xStart + step * i, y: toY(s.val), s: s };
    });
    let body = '';
    if (pts.length > 1) {
      const path = pts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
      const baseLineY = toY(Math.max(0, lo)).toFixed(1);
      body +=
        '<defs><linearGradient id="swCumGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#005A52" stop-opacity="0.22"/><stop offset="100%" stop-color="#005A52" stop-opacity="0.01"/></linearGradient></defs>' +
        '<path d="' + path + ' L' + pts[pts.length - 1].x.toFixed(1) + ' ' + baseLineY + ' L' + pts[0].x.toFixed(1) + ' ' + baseLineY + ' Z" fill="url(#swCumGrad)"/>' +
        '<path d="' + path + '" fill="none" stroke="#005A52" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    pts.forEach(function (p) {
      const tip = formatMonthLabel(p.s.month, true) + '||Cumulative Balance: ' + formatRs(p.s.val) + '||Month Net: ' + formatRs(p.s.net, { showSign: p.s.net > 0 });
      body += '<circle class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4.5" fill="#FFFFFF" stroke="#005A52" stroke-width="2.2"/>';
      body += '<text x="' + p.x.toFixed(1) + '" y="210" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="middle">' + escapeHtml(formatMonthShort(p.s.month)) + '</text>';
    });

    return '<svg viewBox="0 0 560 226" class="w-full h-auto" role="img" aria-label="Cumulative net balance growth curve">' + grid + body + '</svg>';
  }

  function buildSavingsRateBarChart(months) {
    ensureTooltip();
    if (!months || months.length === 0) {
      return '<div class="py-10 text-center text-body-sm text-light-on-surface-variant">No monthly history yet.</div>';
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
    const scaleH = hasNeg ? 78 : 134;
    const slot = 480 / items.length;
    const barW = Math.min(34, Math.max(14, slot * 0.5));

    let body = '<line x1="44" y1="' + zeroY + '" x2="540" y2="' + zeroY + '" stroke="#727670" stroke-width="1.2"/>';
    body += '<text x="38" y="' + (zeroY + 4) + '" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="10" text-anchor="end">0%</text>';
    items.forEach(function (it, i) {
      const clamped = Math.max(-100, Math.min(100, it.rate));
      const h = (Math.abs(clamped) / maxAbs) * scaleH;
      const y = clamped >= 0 ? zeroY - h : zeroY;
      const cx = 48 + slot * i + slot / 2;
      const color = clamped >= 25 ? '#15803D' : clamped >= 10 ? '#005A52' : clamped >= 0 ? '#B45309' : '#C23B38';
      const tip = formatMonthLabel(it.month, true) + '||Savings Rate: ' + it.rate.toFixed(1) + '%||Income: ' + formatRs(it.inc) + '||Expenses: ' + formatRs(it.exp);
      body += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx - barW / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(clamped !== 0 ? 3 : 0, h).toFixed(1) + '" rx="3" fill="' + color + '"/>';
      body += '<text x="' + cx.toFixed(1) + '" y="' + (clamped >= 0 ? (y - 5) : (y + h + 12)).toFixed(1) + '" fill="' + color + '" font-family="DM Sans, sans-serif" font-size="10" font-weight="600" text-anchor="middle">' + Math.round(it.rate) + '%</text>';
      body += '<text x="' + cx.toFixed(1) + '" y="196" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="middle">' + escapeHtml(formatMonthShort(it.month)) + '</text>';
    });
    return '<svg viewBox="0 0 560 210" class="w-full h-auto" role="img" aria-label="Monthly savings rate bar chart">' + body + '</svg>';
  }

  function buildStackedCategoryBarChart(months) {
    ensureTooltip();
    const catNames = window.SW_FMT.CATEGORY_NAMES;
    if (!months || months.length === 0) {
      return '<div class="py-10 text-center text-body-sm text-light-on-surface-variant">Add expenses to view monthly stacked categories.</div>';
    }
    const maxTot = Math.max.apply(null, months.map(function (m) { return m.totalExpenses || 0; }).concat([1000]));
    const stepBase = maxTot > 100000 ? 50000 : maxTot > 20000 ? 10000 : 2500;
    const yMax = Math.ceil(maxTot / stepBase) * stepBase;
    const bottomY = 200;
    const chartH = 172;

    let grid = '';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
      const y = (bottomY - t * chartH).toFixed(1);
      grid += '<line x1="48" y1="' + y + '" x2="540" y2="' + y + '" stroke="#E4E0D6" stroke-width="1" stroke-dasharray="' + (t === 0 ? '0' : '3 3') + '"/>';
      grid += '<text x="42" y="' + (Number(y) + 4) + '" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="10.5" text-anchor="end">' + compactLabel(yMax * t) + '</text>';
    });

    const slot = 492 / months.length;
    const barW = Math.min(44, Math.max(16, slot * 0.54));
    let bars = '';
    months.forEach(function (m, i) {
      const cx = 48 + slot * i + slot / 2;
      let curY = bottomY;
      const byCat = m.byCategory || [0, 0, 0, 0, 0];
      for (let c = 0; c < 5; c++) {
        const val = Number(byCat[c]) || 0;
        if (val <= 0) continue;
        const h = (val / yMax) * chartH;
        curY -= h;
        const tip = formatMonthLabel(m.month, true) + ' — ' + catNames[c] + '||Amount: ' + formatRs(val) + '||Month Total: ' + formatRs(m.totalExpenses || 0);
        bars += '<rect class="sw-chart-hit" data-sw-tip="' + escapeHtml(tip) + '" x="' + (cx - barW / 2).toFixed(1) + '" y="' + curY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, h).toFixed(1) + '" rx="1.5" fill="' + CATEGORY_COLORS[c] + '" stroke="#FFFFFF" stroke-width="0.8"/>';
      }
      bars += '<text x="' + cx.toFixed(1) + '" y="220" fill="#5C605B" font-family="DM Sans, sans-serif" font-size="11" text-anchor="middle">' + escapeHtml(formatMonthShort(m.month)) + '</text>';
    });
    const legend = catNames.map(function (n, idx) {
      return '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm" style="background:' + CATEGORY_COLORS[idx] + '"></span>' + escapeHtml(n) + '</span>';
    }).join('');
    return '<svg viewBox="0 0 560 234" class="w-full h-auto" role="img" aria-label="Monthly stacked expense categories bar chart">' + grid + bars + '</svg>' +
           '<div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-label-sm text-light-on-surface-variant mt-2">' + legend + '</div>';
  }

  window.SW_CHARTS = {
    ensureTooltip,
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

(function () {
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const CATEGORY_NAMES = ['Food', 'Transportation', 'Education', 'Shopping', 'Entertainment'];
  const CATEGORY_COLORS = ['#0F766E', '#2563EB', '#6D28D9', '#D97706', '#BE185D'];
  const CATEGORY_ICONS = ['utensils', 'car', 'graduation-cap', 'shopping-bag', 'film'];
  const CATEGORY_BADGE_CLASSES = [
    'bg-light-primary-container text-light-on-primary-container',
    'bg-[#DBEAFE] text-[#1E40AF]',
    'bg-[#EDE9FE] text-[#5B21B6]',
    'bg-warning-container text-on-warning-container',
    'bg-[#FCE7F3] text-[#9D174D]',
  ];

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRs(amount, opts) {
    const o = opts || {};
    const num = Number(amount) || 0;
    const normalized = Math.abs(num) < 0.005 ? 0 : num;
    const decimals = (o.decimals !== undefined)
      ? o.decimals
      : (Math.abs(normalized % 1) < 0.005 ? 0 : 2);
    const absStr = Math.abs(normalized).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    const sign = normalized < 0 ? '- ' : (o.showSign && normalized > 0 ? '+ ' : '');
    return sign + 'Rs. ' + absStr;
  }

  function isoToDmy(iso) {
    const parts = String(iso || '').split('-');
    if (parts.length !== 3) return iso;
    return parts[2] + '-' + parts[1] + '-' + parts[0];
  }

  function dmyToIso(dmy) {
    const parts = String(dmy || '').split('-');
    if (parts.length !== 3) return '';
    return parts[2] + '-' + parts[1] + '-' + parts[0];
  }

  function formatDateDisplay(dmy, fmt) {
    const parts = String(dmy || '').split('-');
    if (parts.length !== 3) return dmy || '';
    const dd = parts[0];
    const mm = parts[1];
    const yyyy = parts[2];
    if (fmt === 'DD-MM-YYYY') return dmy;
    if (fmt === 'YYYY-MM-DD') return yyyy + '-' + mm + '-' + dd;
    const mIdx = parseInt(mm, 10) - 1;
    const mName = (mIdx >= 0 && mIdx < 12) ? MONTHS_SHORT[mIdx] : mm;
    return mName + ' ' + parseInt(dd, 10) + ', ' + yyyy;
  }

  function formatMonthLabel(monthKey, longForm) {
    const parts = String(monthKey || '').split('-');
    if (parts.length !== 2) return monthKey || '';
    const idx = parseInt(parts[1], 10) - 1;
    if (idx < 0 || idx > 11) return monthKey;
    return (longForm ? MONTHS_LONG[idx] : MONTHS_SHORT[idx]) + ' ' + parts[0];
  }

  function formatMonthShort(monthKey) {
    const parts = String(monthKey || '').split('-');
    if (parts.length !== 2) return monthKey || '';
    const idx = parseInt(parts[1], 10) - 1;
    return (idx >= 0 && idx < 12) ? MONTHS_SHORT[idx] : monthKey;
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'SW';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  window.SW_FMT = {
    CATEGORY_NAMES,
    CATEGORY_COLORS,
    CATEGORY_ICONS,
    CATEGORY_BADGE_CLASSES,
    escapeHtml,
    formatRs,
    isoToDmy,
    dmyToIso,
    formatDateDisplay,
    formatMonthLabel,
    formatMonthShort,
    todayIso,
    getInitials,
  };
})();

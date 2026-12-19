(function () {
  var THEME_KEY = 'sw_theme'; // 'light' | 'dark' | 'system'

  function getSavedTheme() {
    try {
      var v = window.localStorage.getItem(THEME_KEY);
      if (v === 'light' || v === 'dark' || v === 'system') return v;
    } catch (_) {}
    return 'system';
  }

  function resolveIsDark(pref) {
    if (pref === 'dark') return true;
    if (pref === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function applyTheme(pref) {
    var mode = (pref === 'light' || pref === 'dark' || pref === 'system') ? pref : getSavedTheme();
    var isDark = resolveIsDark(mode);
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.dataset.swTheme = mode;
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    return isDark;
  }

  function setTheme(pref) {
    var mode = (pref === 'light' || pref === 'dark' || pref === 'system') ? pref : 'system';
    try {
      window.localStorage.setItem(THEME_KEY, mode);
    } catch (_) {}
    applyTheme(mode);
    window.dispatchEvent(new CustomEvent('sw-theme-change', { detail: { theme: mode, isDark: resolveIsDark(mode) } }));
  }

  // React to OS theme changes when set to 'system'
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onMqChange = function () {
      if (getSavedTheme() === 'system') {
        var isDark = applyTheme('system');
        window.dispatchEvent(new CustomEvent('sw-theme-change', { detail: { theme: 'system', isDark: isDark } }));
      }
    };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMqChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onMqChange);
  }

  applyTheme(getSavedTheme());

  window.SW_THEME = {
    get: getSavedTheme,
    set: setTheme,
    apply: applyTheme,
    isDark: function () { return document.documentElement.classList.contains('dark'); },
  };
})();

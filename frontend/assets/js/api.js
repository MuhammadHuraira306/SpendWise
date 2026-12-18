(function () {
  const TOKEN_KEY = 'sw_session_token';

  function getSessionToken() {
    try {
      return window.sessionStorage.getItem(TOKEN_KEY) || window.localStorage.getItem(TOKEN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setSessionToken(token, rememberMe) {
    clearSessionToken();
    if (!token) return;
    try {
      if (rememberMe) window.localStorage.setItem(TOKEN_KEY, token);
      else window.sessionStorage.setItem(TOKEN_KEY, token);
    } catch (_) {
      // Storage unavailable; cookie auth still applies
    }
  }

  function clearSessionToken() {
    window.SW_USER = null;
    try {
      window.sessionStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(TOKEN_KEY);
    } catch (_) {}
  }

  async function apiRequest(method, path, body, options) {
    const opts = options || {};
    const fetchOpts = {
      method: method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'X-Requested-With': 'SpendWise',
      },
    };
    if (opts.signal) {
      fetchOpts.signal = opts.signal;
    }
    const token = getSessionToken();
    if (token) {
      fetchOpts.headers['Authorization'] = 'Bearer ' + token;
    }
    if (body !== undefined) {
      fetchOpts.headers['Content-Type'] = 'application/json';
      fetchOpts.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await fetch(path, fetchOpts);
    } catch (networkErr) {
      if (networkErr && networkErr.name === 'AbortError') {
        throw networkErr;
      }
      if (!opts.suppressRedirect) {
        if (window.SW_UI && window.SW_UI.showToast) {
          window.SW_UI.showToast('error', 'Network error', 'Could not reach the SpendWise C++ server.');
        }
      }
      const err = new Error('Network connection error. Please check that the server is running.');
      err.status = 0;
      throw err;
    }

    let data = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        data = await response.json();
      } catch (_) {
        data = null;
      }
    }

    if (!response.ok) {
      const msg = (data && data.error) ? data.error : ('Request failed (' + response.status + ')');
      if (response.status === 401 && !opts.suppress401Redirect) {
        clearSessionToken();
        if (window.SW_UI && window.SW_UI.clearAccountUi) window.SW_UI.clearAccountUi();
        const isMobile = /mobile/i.test(window.location.pathname) || window.innerWidth < 768;
        window.location.replace(isMobile ? 'code__login_mobile.html' : 'code__login_desktop.html');
      }
      const err = new Error(msg);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  window.SW_API = {
    request: apiRequest,
    getSessionToken,
    setSessionToken,
    clearSessionToken,
    get: function (path, opts) { return apiRequest('GET', path, undefined, opts); },
    post: function (path, body, opts) { return apiRequest('POST', path, body, opts); },
    put: function (path, body, opts) { return apiRequest('PUT', path, body, opts); },
    del: function (path, body, opts) { return apiRequest('DELETE', path, body, opts); },
  };
})();

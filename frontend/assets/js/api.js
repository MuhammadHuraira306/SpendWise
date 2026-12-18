(function () {
  function clearSessionToken() {
    window.SW_USER = null;
    try {
      window.sessionStorage.removeItem('sw_session_token');
      window.localStorage.removeItem('sw_session_token');
    } catch (_) {}
  }

  function isMobile() {
    if (window.SW_AUTH && typeof window.SW_AUTH.isMobileView === 'function') {
      return window.SW_AUTH.isMobileView();
    }
    return window.innerWidth < 768;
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
          window.SW_UI.showToast('error', 'Connection error', 'Could not reach the SpendWise server. Please try again.');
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
        window.location.replace(isMobile() ? 'code__login_mobile.html' : 'code__login_desktop.html');
      }
      const err = new Error(msg);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  // Purge any legacy client-stored token from earlier versions
  clearSessionToken();

  window.SW_API = {
    request: apiRequest,
    clearSessionToken,
    get: function (path, opts) { return apiRequest('GET', path, undefined, opts); },
    post: function (path, body, opts) { return apiRequest('POST', path, body, opts); },
    put: function (path, body, opts) { return apiRequest('PUT', path, body, opts); },
    del: function (path, body, opts) { return apiRequest('DELETE', path, body, opts); },
  };
})();

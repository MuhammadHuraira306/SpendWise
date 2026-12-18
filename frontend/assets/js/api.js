(function () {
  async function apiRequest(method, path, body, options) {
    const opts = options || {};
    const fetchOpts = {
      method: method,
      credentials: 'same-origin',
      headers: {},
    };
    if (body !== undefined) {
      fetchOpts.headers['Content-Type'] = 'application/json';
      fetchOpts.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await fetch(path, fetchOpts);
    } catch (networkErr) {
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
        const isMobile = /mobile/i.test(window.location.pathname) || window.innerWidth < 768;
        window.location.href = isMobile ? 'code__login_mobile.html' : 'code__login_desktop.html';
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
    get: function (path, opts) { return apiRequest('GET', path, undefined, opts); },
    post: function (path, body, opts) { return apiRequest('POST', path, body, opts); },
    put: function (path, body, opts) { return apiRequest('PUT', path, body, opts); },
    del: function (path, body, opts) { return apiRequest('DELETE', path, body, opts); },
  };
})();

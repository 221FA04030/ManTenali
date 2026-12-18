/*
 * Starts the first screen's API requests while the app's JavaScript is still
 * downloading (loaded with `async`, so it never blocks the page). Without this,
 * they could only start once all the app code had arrived and run, about 2 s
 * later on a slow phone connection.
 *
 * - Every page: GET /auth/me ("who is signed in?"). Every screen waits for this
 *   answer before it shows anything, so it starts first.
 * - Home only: GET /home and GET /categories.
 *
 * The app picks these up once (features/auth/AuthContext.jsx, features/home/api.js,
 * features/categories/api.js via lib/earlyRequests.js) and falls back to a normal
 * request if they failed or do not match. Kept tiny and dependency-free; plain ES5.
 */
(function () {
  try {
    var get = function (url) {
      var p = fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      });
      p.catch(function () {}); // a failure is handled by the app's own request
      return p;
    };
    // The session answer keeps its status: 401/403 is a real answer (signed out), not a failure.
    var session = fetch('/api/v1/auth/me', { credentials: 'include', headers: { Accept: 'application/json' } }).then(function (res) {
      return res.json().then(
        function (body) {
          return { status: res.status, body: body };
        },
        function () {
          return { status: res.status, body: null };
        },
      );
    });
    session.catch(function () {});
    window.__mtEarly = { at: Date.now(), session: { promise: session } };

    if (window.location.pathname !== '/') return;
    var area = '';
    try {
      area = JSON.parse(window.localStorage.getItem('mt.area') || '""') || '';
    } catch (e) {
      area = '';
    }
    window.__mtEarly.home = { area: area, promise: get('/api/v1/home' + (area ? '?area=' + encodeURIComponent(area) : '')) };
    window.__mtEarly.categories = { promise: get('/api/v1/categories?type=business') };
  } catch (e) {
    /* old browser or blocked storage: the app loads its data normally */
  }
})();

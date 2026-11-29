/*
 * Starts the first screen's API requests while the app's JavaScript is still
 * downloading (loaded with `async`, so it never blocks the page). Without this,
 * GET /home and GET /categories could only start once all the app code had
 * arrived and run, about 2 s later on a slow phone connection.
 *
 * The app picks these up once (features/home/api.js, features/categories/api.js
 * via lib/earlyRequests.js) and falls back to a normal request if they failed or
 * do not match. Kept tiny and dependency-free; plain ES5.
 */
(function () {
  try {
    if (window.location.pathname !== '/') return;
    var area = '';
    try {
      area = JSON.parse(window.localStorage.getItem('mt.area') || '""') || '';
    } catch (e) {
      area = '';
    }
    var get = function (url) {
      var p = fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      });
      p.catch(function () {}); // a failure is handled by the app's own request
      return p;
    };
    window.__mtEarly = {
      at: Date.now(),
      home: { area: area, promise: get('/api/v1/home' + (area ? '?area=' + encodeURIComponent(area) : '')) },
      categories: { promise: get('/api/v1/categories?type=business') },
    };
  } catch (e) {
    /* old browser or blocked storage: the app loads its data normally */
  }
})();

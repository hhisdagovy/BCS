// If Supabase sends a recovery PKCE callback to the site root (or another page)
// instead of reset-password.html, forward query/hash before other auth scripts run.
(function () {
  var path = window.location.pathname || '';
  if (path.indexOf('reset-password') !== -1) return;

  var search = window.location.search || '';
  var hash = window.location.hash || '';
  var hasCode = /[?&]code=/.test(search);
  var isRecovery =
    /(?:^|[?&#])type=recovery(?:&|$)/i.test(search) ||
    /(?:^|[?&#])type=recovery(?:&|$)/i.test(hash);

  if (!hasCode && !isRecovery) return;

  window.location.replace(
    '/reset-password.html' + search + hash
  );
})();
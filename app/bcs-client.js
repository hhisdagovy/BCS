"use strict";
/* BCS alerts app: the data client.
 *
 * The dashboard loads supabase-js from a CDN (esm.sh). This app does
 * not copy that, because an alerts app should not need a third party
 * awake to show a member their own feed, and the prototype he approved
 * made no external requests at all. What the app actually needs from
 * Supabase is small, so it lives here as plain REST: password grant,
 * token refresh, sign-out, one RPC, two PostgREST reads, and the
 * password-reset edge function. Same project, same account, same
 * row-level security as dashboard.bcs.ad. Nothing here decides access;
 * the database does, on every query, from the member's own token.
 *
 * Test seam: window.__BCS_TEST__, honored only on localhost, 127.0.0.1,
 * ::1, *.localhost, or file:. On any other host the object is ignored
 * completely, so it cannot become a back door in production. The exact
 * shape is documented in IMPLEMENTATION.md.
 */
(function () {
  var SESSION_KEY = "bcs-app-session-v1";
  var REMEMBER_KEY = "bcs-app-remember-v1";

  function isLocalHost() {
    if (location.protocol === "file:") return true;
    var h = String(location.hostname || "").toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]" || h.endsWith(".localhost");
  }
  var TEST = (isLocalHost() && window.__BCS_TEST__ && typeof window.__BCS_TEST__ === "object")
    ? window.__BCS_TEST__ : null;

  var base = window.BCS_APP_CONFIG || {};
  var overrides = (TEST && TEST.config) || {};
  var config = {
    supabaseUrl: String(overrides.supabaseUrl || base.supabaseUrl || "").replace(/\/+$/, ""),
    supabasePublishableKey: String(overrides.supabasePublishableKey || base.supabasePublishableKey || ""),
    apiBase: String(overrides.apiBase || base.apiBase || "https://api.bcs.ad").replace(/\/+$/, ""),
    dashboardUrl: String(overrides.dashboardUrl || base.dashboardUrl || "https://dashboard.bcs.ad").replace(/\/+$/, ""),
    demoUrl: String(overrides.demoUrl || base.demoUrl || "https://calendly.com/bluechipsignals/30min")
  };
  /* A surviving placeholder is a deploy that did not fill config.js.
     Say so plainly rather than letting sign-in fail like a password
     problem. Test mode needs no real config, so it skips this gate. */
  var configProblem = null;
  if (!TEST) {
    if (!config.supabaseUrl || config.supabaseUrl.includes("%%")) configProblem = "supabaseUrl";
    else if (!config.supabasePublishableKey || config.supabasePublishableKey.includes("%%")) configProblem = "supabasePublishableKey";
    else if (!/^https:\/\//.test(config.supabaseUrl)) configProblem = "supabaseUrl";
  }

  function ClientError(kind, message, status) {
    var e = new Error(message || kind);
    e.kind = kind; /* offline | rate_limited | invalid_credentials | unconfirmed | session_expired | server | config */
    e.status = status || 0;
    return e;
  }

  /* ---- remember-me and token storage ----
     Remembered sessions live in localStorage, unremembered ones in
     sessionStorage, the same split the dashboard's storage adapter
     makes. The app defaults remember on, because an installed app
     that forgets the member every time iOS kills the process is not
     an alerts app. The preference is per origin, so this choice
     cannot leak into the dashboard. */
  function rememberPreference() {
    try {
      var v = localStorage.getItem(REMEMBER_KEY);
      return v === null ? true : v === "1";
    } catch (_) { return true; }
  }
  function setRememberPreference(on) {
    try { localStorage.setItem(REMEMBER_KEY, on ? "1" : "0"); } catch (_) {}
  }
  function readStore(store) {
    try { var raw = store.getItem(SESSION_KEY); return raw ? JSON.parse(raw) : null; }
    catch (_) { return null; }
  }
  function loadSession() {
    if (TEST && "session" in TEST) {
      var held = readStore(localStorage) || readStore(sessionStorage);
      /* A session stored during this test (a fresh sign-in, say) wins
         over the fixture, so sign-in flows behave like the real app. */
      return held || clone(value(TEST.session)) || null;
    }
    var primary = rememberPreference() ? localStorage : sessionStorage;
    var secondary = rememberPreference() ? sessionStorage : localStorage;
    return readStore(primary) || readStore(secondary);
  }
  function storeSession(session) {
    if (!session) return;
    var primary = rememberPreference() ? localStorage : sessionStorage;
    try { primary.setItem(SESSION_KEY, JSON.stringify(session)); } catch (_) {}
    /* Remembered: keep sessionStorage clean so sign-out is one place.
       Not remembered: drop any remembered copy, so this tab is not
       dual-homed with an older session. */
    try { (rememberPreference() ? sessionStorage : localStorage).removeItem(SESSION_KEY); } catch (_) {}
  }
  function clearStoredSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
    try { sessionStorage.removeItem(SESSION_KEY); } catch (_) {}
  }

  /* The shared hint cookie only picks a nav chip on the public site.
     Nothing trusts it for access, here or anywhere else. */
  function writeMemberHint(on) {
    if (!/(^|\.)bcs\.ad$/.test(location.hostname)) return;
    var cookie = "bcs_member_hint=" + (on ? "1" : "0") + "; Domain=bcs.ad; Path=/; Secure; SameSite=Lax";
    if (!on || rememberPreference()) cookie += "; Max-Age=" + (60 * 60 * 24 * 30);
    try { document.cookie = cookie; } catch (_) {}
  }

  /* ---- test fixture helpers ---- */
  function value(v) { return typeof v === "function" ? v() : v; }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function testDelay() {
    var ms = TEST && Number(TEST.delayMs) || 0;
    return ms ? new Promise(function (r) { setTimeout(r, ms); }) : Promise.resolve();
  }
  function testFailure(name) {
    if (!TEST || !TEST.failures || !(name in TEST.failures)) return null;
    var f = value(TEST.failures[name]);
    if (!f) return null;
    if (f === "offline") return ClientError("offline", "offline", 0);
    if (f === "session_expired") return ClientError("session_expired", "session expired", 401);
    if (typeof f === "string") return ClientError(f, f, 500);
    var status = Number(f.status) || 500;
    return ClientError(f.kind || kindForStatus(status, f.message, f.code), f.message || "test failure", status);
  }
  async function testResult(name, produce) {
    await testDelay();
    var failure = testFailure(name);
    if (failure) throw failure;
    return clone(produce());
  }

  function kindForStatus(status, message, code) {
    var msg = String(message || "").toLowerCase();
    var c = String(code || "").toLowerCase();
    if (status === 429 || msg.includes("too many") || c.includes("rate")) return "rate_limited";
    if (c === "invalid_credentials" || msg.includes("invalid login credentials")) return "invalid_credentials";
    if (c === "email_not_confirmed" || msg.includes("email not confirmed")) return "unconfirmed";
    if (status === 401 || status === 403) return "session_expired";
    return "server";
  }

  /* ---- REST plumbing ---- */
  var session = null;
  var refreshInFlight = null;

  async function rawFetch(url, options) {
    var response;
    try {
      response = await fetch(url, Object.assign({ cache: "no-store" }, options || {}));
    } catch (_) {
      throw ClientError("offline", "The app could not reach BCS.", 0);
    }
    var text = await response.text().catch(function () { return ""; });
    var data = null;
    if (text) { try { data = JSON.parse(text); } catch (_) { data = null; } }
    if (!response.ok) {
      var message = (data && (data.msg || data.message || data.error_description || data.error)) || ("Request failed (" + response.status + ")");
      var code = data && (data.error_code || data.code);
      throw ClientError(kindForStatus(response.status, message, code), String(message), response.status);
    }
    return data;
  }
  function headers(token, extra) {
    return Object.assign({
      "apikey": config.supabasePublishableKey,
      "Authorization": "Bearer " + (token || config.supabasePublishableKey),
      "Content-Type": "application/json"
    }, extra || {});
  }
  function normalizeSession(data) {
    if (!data || !data.access_token || !data.user) return null;
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token || null,
      expires_at: data.expires_at || (data.expires_in ? Math.floor(Date.now() / 1000) + Number(data.expires_in) : null),
      user: data.user
    };
  }

  async function refreshSession() {
    if (TEST) {
      return testResult("refresh", function () {
        if (!session) throw ClientError("session_expired", "no session", 401);
        session = clone(value(TEST.refreshedSession) || session);
        storeSession(session);
        return session;
      });
    }
    if (!session || !session.refresh_token) throw ClientError("session_expired", "no refresh token", 401);
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async function () {
      try {
        var data = await rawFetch(config.supabaseUrl + "/auth/v1/token?grant_type=refresh_token", {
          method: "POST", headers: headers(null),
          body: JSON.stringify({ refresh_token: session.refresh_token })
        });
        var next = normalizeSession(data);
        if (!next) throw ClientError("session_expired", "refresh returned no session", 401);
        session = next;
        storeSession(session);
        return session;
      } catch (e) {
        /* A network drop is not an expired session. Only an answer
           from the auth server gets to end one. */
        if (e.kind === "offline") throw e;
        throw ClientError("session_expired", e.message, e.status || 401);
      } finally { refreshInFlight = null; }
    })();
    return refreshInFlight;
  }

  /* One authenticated call, with the session kept honest: refresh
     shortly before expiry, and on a 401 refresh once and retry. A
     failed refresh surfaces as session_expired, never as empty data. */
  async function authed(run) {
    if (!session) throw ClientError("session_expired", "signed out", 401);
    if (!TEST && session.expires_at && session.expires_at * 1000 - Date.now() < 60000) {
      await refreshSession();
    }
    try {
      return await run(session.access_token);
    } catch (e) {
      if (e.kind !== "session_expired" || TEST) throw e;
      await refreshSession();
      return run(session.access_token);
    }
  }

  function postgrest(path) {
    return authed(function (token) {
      return rawFetch(config.supabaseUrl + "/rest/v1/" + path, { headers: headers(token) });
    });
  }
  function inList(values) {
    return "in.(" + values.map(function (v) { return '"' + String(v).replace(/"/g, "") + '"'; }).join(",") + ")";
  }

  /* Every name here was probed against production on December 21st,
     2026 (HISTORY-SAMPLE.md), because PostgREST refuses the whole
     read with a 400 over one column that does not exist. There is no
     TP3 timestamp or TP3 underlying-price column: a TP3 close stamps
     the close itself, and the detail already reads the exit for it.
     The premium source columns are the same ones the public ledger
     selects, so the app can tell a recorded leg from an estimated
     one with the ledger's own definition rather than a guess. */
  var SIGNAL_COLUMNS = [
    "id", "stock", "price", "status", "signal_title", "contract_type", "strike",
    "premium", "expiration", "timestamp", "tp1_at", "tp2_at",
    "tp1_price", "tp2_price", "tp1_premium", "tp2_premium", "tp3_premium",
    "play_entry", "play_tp1", "play_tp2", "play_tp3", "play_stop", "active_stop_price",
    "exit_reason", "exit_price", "exit_premium", "closed_at",
    "entry_premium_real", "exit_premium_real", "realized_pnl",
    "entry_premium_source", "entry_premium_origin",
    "tp1_premium_source", "tp2_premium_source", "tp3_premium_source",
    "exit_premium_source"
  ].join(",");

  var client = {
    config: config,
    configProblem: configProblem,
    isTest: !!TEST,
    rememberPreference: rememberPreference,
    setRememberPreference: setRememberPreference,
    writeMemberHint: writeMemberHint,
    user: function () { return session ? session.user : null; },
    hasSession: function () { return !!session; },

    /* Restore whatever session this origin holds. An expired access
       token with a refresh token beside it refreshes here, so a cold
       start does not flash the login at a signed-in member. Offline
       keeps the session: the feed will say it could not refresh,
       which is true, instead of asking for a password, which is not
       the problem. */
    async restore() {
      session = loadSession();
      if (!session || !session.user) { session = null; return null; }
      if (TEST) {
        var failure = testFailure("restore");
        if (failure) { if (failure.kind === "session_expired") { session = null; clearStoredSession(); return null; } }
        return session.user;
      }
      if (session.expires_at && session.expires_at * 1000 - Date.now() < 60000 && session.refresh_token) {
        try { await refreshSession(); }
        catch (e) {
          if (e.kind === "session_expired") { session = null; clearStoredSession(); return null; }
        }
      }
      return session.user;
    },

    async signIn(email, password) {
      if (TEST) {
        return testResult("signIn", function () {
          var next = clone(value("signInSession" in TEST ? TEST.signInSession : TEST.session));
          if (!next) throw ClientError("invalid_credentials", "Invalid login credentials", 400);
          session = next;
          storeSession(session);
          return session.user;
        });
      }
      var data = await rawFetch(config.supabaseUrl + "/auth/v1/token?grant_type=password", {
        method: "POST", headers: headers(null),
        body: JSON.stringify({ email: email, password: password })
      });
      session = normalizeSession(data);
      if (!session) throw ClientError("invalid_credentials", "Invalid login credentials", 400);
      storeSession(session);
      writeMemberHint(true);
      /* Cheap insurance against storage eviction on iOS. Granted by
         heuristic, and being a home-screen app is one of the signals. */
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (_) {}
      return session.user;
    },

    /* Local scope, like the dashboard: signing out of the app does not
       revoke the dashboard session. The server call is best effort,
       because a member who taps sign out offline still gets signed
       out on this phone. */
    async signOut() {
      var token = session && session.access_token;
      session = null;
      clearStoredSession();
      writeMemberHint(false);
      if (TEST || !token) return;
      try {
        await rawFetch(config.supabaseUrl + "/auth/v1/logout?scope=local", {
          method: "POST", headers: headers(token), body: "{}"
        });
      } catch (_) {}
    },
    forgetSession: function () { session = null; clearStoredSession(); },

    /* The same edge function the dashboard invokes. It hardcodes the
       recovery redirect to the dashboard on purpose, so the link in
       the email opens dashboard.bcs.ad, and the app's copy says that
       plainly instead of promising a deep link iOS would not honor. */
    async sendPasswordReset(email) {
      if (TEST) return testResult("reset", function () { return value(TEST.reset) || { ok: true }; });
      var token = session && session.access_token;
      return rawFetch(config.supabaseUrl + "/functions/v1/send-password-reset", {
        method: "POST", headers: headers(token),
        body: JSON.stringify({ email: email, redirectTo: config.dashboardUrl + "/reset-password.html" })
      });
    },

    /* Entitlement row by user_id first, normalized email second, the
       dashboard login's exact order. The row names the plan; it never
       decides which engines are unlocked. */
    async entitlement() {
      if (TEST) return testResult("entitlement", function () { return value(TEST.entitlement) || null; });
      var user = session.user;
      var select = "select=entitlement_status,plan,user_id,email,allowed_ticker,allowed_tickers&limit=1";
      var rows = await postgrest("bcs_entitlements?" + select + "&user_id=eq." + encodeURIComponent(user.id));
      if (Array.isArray(rows) && rows[0]) return rows[0];
      var email = String(user.email || "").trim().toLowerCase();
      if (!email) return null;
      rows = await postgrest("bcs_entitlements?" + select + "&email=eq." + encodeURIComponent(email));
      return (Array.isArray(rows) && rows[0]) || null;
    },

    /* The database's own answer to "which engines are mine", the same
       function row-level security calls. The locks on screen and the
       rows the token can read cannot drift, because they are
       literally the same function. */
    async myTickers() {
      if (TEST) return testResult("tickers", function () { return value(TEST.tickers) || []; });
      var data = await authed(function (token) {
        return rawFetch(config.supabaseUrl + "/rest/v1/rpc/bcs_my_signal_tickers", {
          method: "POST", headers: headers(token), body: "{}"
        });
      });
      return Array.isArray(data) ? data : [];
    },

    /* Signals for entitled engines only. Row-level security would
       refuse locked live rows anyway, and closed rows are the public
       track record, but the query still asks only for what the member
       paid for, so locked history never dresses up as theirs. Open
       and closed come as two reads, so a busy closed history cannot
       crowd an open trade out of the feed. */
    async signals(tickers) {
      if (!tickers.length) return [];
      if (TEST) return testResult("signals", function () { return value(TEST.signals) || []; });
      var scope = "bcs_signals?select=" + SIGNAL_COLUMNS + "&stock=" + encodeURIComponent(inList(tickers));
      /* Closed means resolved, the same test the stats and the
         simulator use (resolvedSignals): a non-empty exit reason.
         Status alone let 513 of 1,000 closed rows in with no exit
         reason at all, and a Vigil member's deeper window filled
         with trades that looked like they closed the moment they
         opened. nullslast matters just as much, because Postgres
         puts nulls first on a descending sort and the newest 100
         came back as unresolved rows with no close date. The
         public ledger orders exactly this way. Open trades keep
         their own read and their own heading, untouched by either
         filter. */
      var results = await Promise.all([
        postgrest(scope + "&status=neq.Closed&order=timestamp.desc&limit=100"),
        postgrest(scope + "&status=eq.Closed&exit_reason=not.is.null&exit_reason=neq.&order=closed_at.desc.nullslast&limit=100")
      ]);
      return [].concat(results[0] || [], results[1] || []);
    },

    /* One trade by id, for a push tap that lands outside the loaded
       window. Scoped to entitled engines in the query itself, because
       a closed row is public and the id alone must not unlock it here. */
    async signalById(id, tickers) {
      if (!tickers.length) return null;
      /* bcs_signals.id is a uuid (20260324_bcs_public_site_tables.sql,
         never retyped), and the dispatcher emits that uuid as text.
         A malformed id would make PostgREST refuse the read outright,
         so it becomes an honest miss here instead of a request. */
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ""))) return null;
      if (TEST) {
        return testResult("signalById", function () {
          var rows = value(TEST.signals) || [];
          return rows.find(function (r) { return String(r.id) === String(id); }) || null;
        });
      }
      var rows = await postgrest("bcs_signals?select=" + SIGNAL_COLUMNS +
        "&id=eq." + encodeURIComponent(id) + "&stock=" + encodeURIComponent(inList(tickers)) + "&limit=1");
      return (Array.isArray(rows) && rows[0]) || null;
    },

    /* The newest published edition. Public-read table, read with the
       member's token like everything else. */
    async brief() {
      if (TEST) return testResult("brief", function () { return value(TEST.brief) || null; });
      var now = new Date().toISOString();
      var rows = await postgrest("editorial_briefings?select=slug,edition,issue_no,title,dek,body,read_minutes,published_at" +
        "&status=eq.published&published_at=lte." + encodeURIComponent(now) +
        "&order=published_at.desc&limit=1");
      return (Array.isArray(rows) && rows[0]) || null;
    },

    /* Push seam, sign-out half only: forget this origin's subscription
       on the server while the token still works. The route scopes the
       delete to the caller, and the endpoint belongs to this origin,
       so the dashboard's subscription is never touched from here. */
    async unsubscribePushEndpoint(endpoint) {
      if (TEST || !session || !endpoint) return;
      await rawFetch(config.apiBase + "/api/push/unsubscribe", {
        method: "POST",
        headers: { "Authorization": "Bearer " + session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: endpoint })
      });
    }
  };

  window.BCSClient = client;
})();

"use strict";
/* BCS alerts app service worker: shell cache plus push handlers.
 *
 * The cache holds the shell and only the shell, by allowlist. API and
 * auth responses never enter it, full stop: cross-origin requests
 * (Supabase, api.bcs.ad) pass straight through untouched, and so does
 * any same-origin path that smells like data. The shell is
 * byte-identical for every member and all gating happens in the app
 * against the API, so a cached shell cannot hold one member's page
 * for the next person who signs in. Sign-out clears the caches anyway,
 * and the next load repopulates the shell from the network.
 *
 * Push is a seam here, not a promise. The dispatcher stays off, the
 * app does not enroll anyone yet, and which surface owns push is his
 * call. What exists is the receiving half, lifted from the dashboard
 * worker: show the notification, keep taps on this origin, translate
 * a dashboard deep link into this app's own route, and heal a rotated
 * subscription by telling an open window, since the worker itself
 * never holds a token.
 */
var CACHE = "bcs-alerts-app-v3";
var SHELL = [
  "./", "index.html", "config.js", "bcs-client.js", "app.js",
  "crest.webp", "manifest.webmanifest",
  "icons/bcs-icon-192.png", "icons/bcs-icon-512.png",
  "icons/bcs-icon-maskable-512.png", "icons/apple-touch-icon.png"
];
var DEFAULT_ICON = "icons/apple-touch-icon.png";
var DEFAULT_URL = "/";

/* Data paths, named explicitly even though the allowlist below already
   excludes them. The next person to add offline support should have
   to delete a rule, not just forget one. */
var DATA_PATH = /\/(api|auth|rest|functions|realtime|storage)\//;

function isShellRequest(url) {
  if (url.origin !== self.location.origin) return false;
  if (DATA_PATH.test(url.pathname)) return false;
  var path = url.pathname.replace(/^\//, "");
  if (path === "" ) return true;
  return SHELL.indexOf(path) !== -1;
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; })
          .map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

/* Network first, cache as the offline floor. Only allowlisted shell
   GETs get a respondWith at all; everything else is the browser's
   ordinary network path, which is exactly where member data belongs. */
self.addEventListener("fetch", function (event) {
  if (event.request.method !== "GET") return;
  var url;
  try { url = new URL(event.request.url); } catch (_) { return; }
  if (!isShellRequest(url)) return;
  event.respondWith(
    fetch(event.request).then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); }).catch(function () {});
      }
      return response;
    }).catch(function () {
      return caches.match(event.request).then(function (hit) {
        return hit || caches.match("index.html");
      });
    })
  );
});

/* ---- push ---- */
function safeTarget(value) {
  try {
    var url = new URL(String(value || DEFAULT_URL), self.location.origin);
    /* Path only, always, so a malformed payload cannot send a member
       off this origin. The dispatcher still builds dashboard deep
       links (/dashboard.html?alert=...), and that page does not exist
       here, so the worker translates the path and keeps the alert id.
       Translating here is smaller than touching the sender, and it
       keeps working whichever surface ends up owning push. */
    var path = url.pathname;
    if (path === "/dashboard.html" || path === "/dashboard" || path === "/index.html") path = "/";
    if (path !== "/") path = "/";
    return path + url.search + url.hash;
  } catch (_) {
    return DEFAULT_URL;
  }
}

function notificationFrom(data) {
  var payload = data && typeof data === "object" ? data : {};
  return {
    title: String(payload.title || "Blue Chip Signals").slice(0, 120),
    options: {
      body: String(payload.body || "Open the app to see the alert.").slice(0, 300),
      icon: DEFAULT_ICON,
      badge: DEFAULT_ICON,
      tag: String(payload.tag || "bcs-alert").slice(0, 120),
      renotify: true,
      timestamp: Date.now(),
      data: { url: safeTarget(payload.url) }
    }
  };
}

self.addEventListener("push", function (event) {
  var data = null, payload = event.data;
  try { data = payload ? payload.json() : null; } catch (_) { data = null; }
  if (!data && payload) {
    try { data = { body: payload.text() }; } catch (_) { data = null; }
  }
  var note = notificationFrom(data);
  event.waitUntil(self.registration.showNotification(note.title, note.options));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var target = safeTarget(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clients) {
      /* Reuse the app that's already open. Navigating it keeps one
         signed-in window instead of stacking copies, and the alert id
         survives the trip even if sign-in has to happen first. */
      for (var i = 0; i < clients.length; i += 1) {
        var client = clients[i];
        var path = "";
        try { path = new URL(client.url).pathname; } catch (_) { path = ""; }
        if (path === "/" || path === "/index.html") {
          if ("navigate" in client) {
            return client.navigate(target).then(function (moved) {
              return (moved || client).focus();
            }).catch(function () { return client.focus(); });
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});

/* Browsers rotate subscriptions without asking. Resubscribe with the
   same key, then tell any open window, which owns the member token
   and can save the new endpoint once enrollment exists. */
self.addEventListener("pushsubscriptionchange", function (event) {
  var old = event.oldSubscription;
  var key = old && old.options ? old.options.applicationServerKey : null;
  if (!key) return;
  event.waitUntil(
    self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      .then(function (subscription) {
        return self.clients.matchAll({ type: "window", includeUncontrolled: true })
          .then(function (clients) {
            clients.forEach(function (client) {
              client.postMessage({
                type: "bcs:push-subscription-changed",
                oldEndpoint: old ? old.endpoint : null,
                subscription: subscription.toJSON()
              });
            });
          });
      })
      .catch(function () { /* The next visit re-saves or re-asks. */ })
  );
});

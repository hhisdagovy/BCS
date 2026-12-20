/* Dashboard service worker. December 20th, 2026.
 *
 * This worker exists for two jobs: make the dashboard installable, and
 * carry opt-in alert notifications to the lock screen. It caches
 * nothing on purpose. A stale dashboard showing old signals is worse
 * than a dashboard that needs the network, so there is no fetch
 * handler at all and every load goes to the network exactly as it did
 * before this file existed.
 *
 * Push payload, from the backend: {title, body, url, tag, icon?}.
 * Every field gets a fallback, because a notification with plain words
 * beats a silent failure the browser turns into a generic warning.
 * The url is checked before anyone taps it: same origin only, so a
 * malformed payload can't send a member anywhere else.
 */

var DEFAULT_ICON = '/assets/images/dashboard-icons/apple-touch-icon.png?v=20261220-fullbleed';
var DEFAULT_URL = '/dashboard.html';

function safeUrl(value) {
    try {
        var url = new URL(String(value || DEFAULT_URL), self.location.origin);
        /* Path only, always. A payload that names another origin
           (BCS_PUSH_DASHBOARD_URL set absolute, say) keeps its alert
           deep link without ever sending a member off this origin. */
        return url.pathname + url.search + url.hash;
    } catch (_) {
        return DEFAULT_URL;
    }
}

function notificationFrom(data) {
    var payload = data && typeof data === 'object' ? data : {};
    var title = String(payload.title || 'Blue Chip Signals').slice(0, 120);
    var options = {
        body: String(payload.body || 'Open the dashboard to see the alert.').slice(0, 300),
        icon: payload.icon ? safeUrl(payload.icon) : DEFAULT_ICON,
        badge: DEFAULT_ICON,
        tag: String(payload.tag || 'bcs-alert').slice(0, 120),
        renotify: true,
        timestamp: Date.now(),
        data: { url: safeUrl(payload.url) }
    };
    return { title: title, options: options };
}

self.addEventListener('push', function (event) {
    var data = null;
    try { data = event.data ? event.data.json() : null; } catch (_) { data = null; }
    if (!data && event.data) {
        try { data = { body: event.data.text() }; } catch (_) { data = null; }
    }
    var note = notificationFrom(data);
    event.waitUntil(self.registration.showNotification(note.title, note.options));
});

self.addEventListener('notificationclick', function (event) {
    event.notification.close();
    var target = safeUrl(event.notification.data && event.notification.data.url);
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
            /* Reuse the dashboard that's already open. Navigating it
               keeps one signed-in window instead of stacking copies. */
            for (var i = 0; i < clients.length; i += 1) {
                var client = clients[i];
                var path = '';
                try { path = new URL(client.url).pathname; } catch (_) { path = ''; }
                if (path === '/' || path === '/dashboard.html' || path === '/dashboard') {
                    if ('navigate' in client) {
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

/* Browsers rotate subscriptions without asking. When that happens the
   worker resubscribes with the same key the old subscription used, then
   tells any open dashboard, which owns the member token and can save
   the new endpoint. The worker itself never holds a token. If no
   dashboard is open, push-alerts.js notices the changed endpoint on
   the next visit and re-saves it there. */
self.addEventListener('pushsubscriptionchange', function (event) {
    var old = event.oldSubscription;
    var key = old && old.options ? old.options.applicationServerKey : null;
    if (!key) return;
    event.waitUntil(
        self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
            .then(function (subscription) {
                return self.clients.matchAll({ type: 'window', includeUncontrolled: true })
                    .then(function (clients) {
                        clients.forEach(function (client) {
                            client.postMessage({
                                type: 'bcs:push-subscription-changed',
                                oldEndpoint: old ? old.endpoint : null,
                                subscription: subscription.toJSON()
                            });
                        });
                    });
            })
            .catch(function () { /* Next dashboard visit re-saves or re-asks. */ })
    );
});

/* No cache to clean and nothing to claim. Taking over right away only
   means a fixed notification handler reaches installed dashboards on
   their next load instead of waiting for every window to close. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });

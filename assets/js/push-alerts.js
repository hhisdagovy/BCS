/* Alert notifications for the dashboard. December 20th, 2026.
 *
 * A second, opt-in channel beside Telegram, never a replacement. The
 * point is choice: a member picks which of their Signal Engines can
 * reach this device, and how much the lock screen shows. Telegram
 * stays the primary channel, and nothing here promises timing,
 * because web push can arrive late and Canon owns any claim about it.
 *
 * The settings surface mounts into Settings, Connections, which the
 * dashboard shell already loads from account.html. Member identity
 * keeps its one home. This module only adds the notifications card to
 * that panel when it appears, so the standalone settings page and the
 * dashboard can't drift into two versions of the same controls. Push
 * needs the installed dashboard anyway, so the dashboard is where the
 * switch belongs.
 *
 * Entitlement is the server's call on every send. The list below is
 * whatever GET /api/push/preferences returns, entitled live engines
 * only, and this file never invents a symbol or widens a plan.
 *
 * Permission is asked only from a tap on the switch. Nothing on load
 * prompts, nags, or registers a subscription behind anyone's back.
 */
import { getSupabase } from '/src/lib/supabase-browser.js';

const PRODUCTION = /(^|\.)bcs\.ad$/i.test(location.hostname);
/* Production talks to the same backend the dashboard's price bars use.
   A preview talks to its own origin, so the preview server can proxy
   or stand in for /api/push without a member token ever leaving for a
   host a query string picked. */
const API_BASE = (!PRODUCTION && window.BCS_PUSH_API_BASE) ||
    (PRODUCTION ? 'https://api.bcs.ad' : location.origin);
const SW_PATH = '/dashboard-sw.js';
const ENDPOINT_KEY = 'bcs_push_endpoint';

const state = {
    root: null,
    config: null,
    prefs: null,
    subscription: null,
    registration: null,
    busy: false,
    saveTimer: null,
    installPrompt: window.__bcsInstallPrompt || null,
    error: null,
    loaded: false
};

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
};

/* ---------- device truth ---------- */

function isStandalone() {
    return matchMedia('(display-mode: standalone)').matches ||
        matchMedia('(display-mode: fullscreen)').matches ||
        navigator.standalone === true;
}
function isIos() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
function permission() {
    return 'Notification' in window ? Notification.permission : 'unsupported';
}
/* The one state that decides what the card says first. Order matters:
   an iPhone that hasn't installed the dashboard can't get push at
   all, so install steps beat every other explanation. */
function deviceState() {
    if (!navigator.onLine) return 'offline';
    if (isIos() && !isStandalone()) return 'ios-install';
    if (!pushSupported()) return 'unsupported';
    if (permission() === 'denied') return 'denied';
    if (state.config && !state.config.configured) return 'unconfigured';
    return state.subscription ? 'on' : 'off';
}

/* ---------- backend ---------- */

async function token() {
    const supabase = await getSupabase();
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
}

async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.auth !== false) {
        const access = await token();
        if (!access) throw Object.assign(new Error('signed-out'), { code: 'signed-out' });
        headers.Authorization = `Bearer ${access}`;
    }
    if (options.body) headers['Content-Type'] = 'application/json';
    let response;
    try {
        response = await fetch(API_BASE + path, {
            method: options.method || 'GET',
            headers,
            body: options.body ? JSON.stringify(options.body) : undefined,
            cache: 'no-store',
            signal: AbortSignal.timeout(15000)
        });
    } catch (_) {
        throw Object.assign(new Error('offline'), { code: 'offline' });
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        throw Object.assign(new Error(data?.error || data?.detail || 'request-failed'),
            { code: 'http', status: response.status, data });
    }
    return data || {};
}

const selectedEngines = () =>
    (state.prefs?.engines || []).filter(engine => engine.enabled).map(engine => engine.symbol);

/* ---------- service worker and subscription ---------- */

async function ensureRegistration() {
    if (state.registration) return state.registration;
    if (!('serviceWorker' in navigator)) return null;
    state.registration = await navigator.serviceWorker.register(SW_PATH, { scope: '/' });
    return state.registration;
}

function vapidKey(value) {
    const padded = String(value).replace(/-/g, '+').replace(/_/g, '/')
        .padEnd(Math.ceil(String(value).length / 4) * 4, '=');
    return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
}

async function refreshSubscription() {
    if (!pushSupported()) { state.subscription = null; return null; }
    const registration = await ensureRegistration().catch(() => null);
    state.subscription = registration
        ? await registration.pushManager.getSubscription().catch(() => null) : null;
    return state.subscription;
}

/* A rotated endpoint the worker couldn't report, because no dashboard
   was open when the browser changed it. The member already said yes
   on this device, so saving the new endpoint is bookkeeping, not a
   new opt-in. */
async function healRotatedEndpoint() {
    if (!state.subscription || !state.prefs) return;
    let stored = null;
    try { stored = localStorage.getItem(ENDPOINT_KEY); } catch (_) { /* private mode */ }
    if (!stored || stored === state.subscription.endpoint) return;
    try {
        /* No engines ride along: healing must not rewrite choices with
           today's narrowed plan, and healed_from keeps this surface's
           place in the one-banner order instead of stealing it. */
        await api('/api/push/subscribe', { method: 'POST', body: {
            subscription: state.subscription.toJSON(),
            healed_from_endpoint: stored
        } });
        try { localStorage.setItem(ENDPOINT_KEY, state.subscription.endpoint); } catch (_) { /* ignore */ }
    } catch (_) { /* The next visit tries again. */ }
}

async function turnOn() {
    if (!state.prefs.engines.length) throw new Error('no-engines');
    if (!selectedEngines().length && !state.prefs.preferences_set) {
        /* First yes with nothing picked means all of theirs, said out
           loud in the card. Turning engines off is one tap each. An
           explicit all-off row is a choice, never reversed here. */
        state.prefs.engines.forEach(engine => { engine.enabled = true; });
        say('All your engines are on. Turn off any you don’t want.');
        renderEngines();
    } else if (!selectedEngines().length) {
        say('Every engine is off. Turn on the ones you want alerts for.');
    }
    const granted = await Notification.requestPermission();
    if (granted !== 'granted') throw Object.assign(new Error(granted), { code: granted });
    const registration = await ensureRegistration();
    await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidKey(state.config.vapid_public_key)
    });
    try {
        await api('/api/push/subscribe', { method: 'POST', body: {
            subscription: subscription.toJSON(),
            engines: selectedEngines(),
            detail_level: state.prefs.detail_level
        } });
    } catch (error) {
        /* The browser said yes and the server didn't. Undo the browser
           half so the switch never claims alerts that won't come. */
        await subscription.unsubscribe().catch(() => {});
        throw error;
    }
    state.subscription = subscription;
    try { localStorage.setItem(ENDPOINT_KEY, subscription.endpoint); } catch (_) { /* ignore */ }
}

async function turnOff() {
    const subscription = state.subscription;
    if (!subscription) return;
    await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: subscription.endpoint } });
    await subscription.unsubscribe().catch(() => {});
    state.subscription = null;
    try { localStorage.removeItem(ENDPOINT_KEY); } catch (_) { /* ignore */ }
}

/* Sign-out forgets this device while the token still works, then drops
   the local subscription either way, so a shared phone cannot keep
   buzzing the next person with full-detail alerts. Dashboard logout
   awaits this before ending the session. */
window.BCSUnsubscribePushOnSignOut = async () => {
    try {
        const subscription = state.subscription || await refreshSubscription();
        if (!subscription) return;
        await api('/api/push/unsubscribe', { method: 'POST',
            body: { endpoint: subscription.endpoint } }).catch(() => {});
        await subscription.unsubscribe().catch(() => {});
        state.subscription = null;
        try { localStorage.removeItem(ENDPOINT_KEY); } catch (_) { /* ignore */ }
    } catch (_) { /* Sign-out itself must never hang on push. */ }
};

/* ---------- the card ---------- */

let parts = {};

function say(message, tone) {
    if (!parts.feedback) return;
    parts.feedback.textContent = message || '';
    parts.feedback.dataset.tone = tone || '';
}

function switchControl(label, checked, onChange) {
    const wrap = el('label', 'bcs-push-switch');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!checked;
    input.setAttribute('aria-label', label);
    input.addEventListener('change', () => onChange(input));
    wrap.append(input);
    return { wrap, input };
}

function renderEngines() {
    const list = parts.engines;
    list.replaceChildren();
    const engines = state.prefs?.engines || [];
    parts.engineCount.textContent = engines.length
        ? `${selectedEngines().length} of ${engines.length} on` : '';
    if (!engines.length) {
        list.append(el('p', 'bcs-push-note',
            'Your plan doesn’t include a live Signal Engine yet, so there’s nothing to notify you about.'));
        return;
    }
    for (const engine of engines) {
        const row = el('div', 'bcs-push-engine');
        const name = el('div', 'bcs-push-engine-name');
        name.append(el('strong', '', engine.symbol));
        if (engine.name && engine.name !== engine.symbol) name.append(el('span', '', engine.name));
        const control = switchControl(`${engine.symbol} alert notifications`, engine.enabled, input => {
            engine.enabled = input.checked;
            row.dataset.on = String(input.checked);
            parts.engineCount.textContent = `${selectedEngines().length} of ${engines.length} on`;
            queueSave(() => { engine.enabled = !input.checked; renderEngines(); });
        });
        row.dataset.on = String(!!engine.enabled);
        row.append(name, control.wrap);
        list.append(row);
    }
}

function renderDetail() {
    const level = state.prefs?.detail_level === 'minimal' ? 'minimal' : 'full';
    parts.detail.dataset.level = level;
    for (const button of parts.detail.querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(button.dataset.level === level));
    }
    /* The full example is a real banner, word for word: the META
       entry the owner approved on his phone on December 20th, 2026.
       A made-up strike under the member's own first engine would
       look current and be wrong, so the example stays META and says
       Example beside it. */
    parts.exampleTitle.textContent = level === 'minimal'
        ? 'New META alert' : '🚨 625 Call • META 🚨';
    parts.exampleBody.textContent = level === 'minimal'
        ? 'Open the dashboard to see it.'
        : 'Premium $15.55 · Entry 627.40\nExpires Fri, Dec 4 · Stop 624.20';
}

function renderNotice() {
    const box = parts.notice;
    box.replaceChildren();
    box.hidden = true;
    const kind = deviceState();
    const add = (...nodes) => { box.append(...nodes); box.hidden = false; };
    if (kind === 'ios-install') {
        const steps = el('ol', 'bcs-push-steps');
        for (const step of [
            'Tap Share in Safari.',
            'Tap Add to Home Screen, then Add.',
            'Open BCS from your home screen and sign in.',
            'Come back here and turn alerts on.'
        ]) steps.append(el('li', '', step));
        add(el('strong', '', 'Add the dashboard to your home screen first'),
            el('p', '', 'iPhone only sends notifications to apps on the home screen. It takes about ten seconds, and your engine choices below save now either way.'),
            steps);
    } else if (kind === 'denied') {
        add(el('strong', '', 'Notifications are blocked for this site'),
            el('p', '', isIos()
                ? 'Open iPhone Settings, tap Notifications, find BCS, and turn Allow Notifications on. Then come back here.'
                : 'Open your browser’s site settings for this page, set Notifications to Allow, then reload. We won’t keep asking.'));
    } else if (kind === 'unsupported') {
        add(el('strong', '', 'This browser can’t receive notifications'),
            el('p', '', 'Try the dashboard in Chrome or Edge, or add it to an iPhone or Android home screen. Your choices below still save to your account.'));
    } else if (kind === 'unconfigured') {
        add(el('strong', '', 'Notifications aren’t switched on yet'),
            el('p', '', 'The sending side isn’t set up on the server. Your engine choices save now, and the switch will work once it is.'));
    } else if (kind === 'offline') {
        add(el('strong', '', 'You’re offline'),
            el('p', '', 'Choices can’t save until the connection is back. Nothing here changed.'));
    }
    /* sending is the dispatcher's flag, separate from configured.
       Members can opt in before sending starts, but the card has to
       say so plainly instead of letting them opt into silence. */
    if (kind !== 'unconfigured' && kind !== 'offline' &&
        (state.prefs?.sending === false || state.config?.sending === false)) {
        box.append(el('p', 'bcs-push-sending',
            'Alert sending isn’t switched on yet. Your choices save now, and notifications start when it is.'));
        box.hidden = false;
    }
    if (state.installPrompt && !isStandalone() && kind !== 'ios-install') {
        const button = el('button', 'bs-btn bcs-push-install', 'Install the dashboard');
        button.type = 'button';
        button.addEventListener('click', async () => {
            const prompt = state.installPrompt;
            state.installPrompt = null;
            prompt.prompt();
            await prompt.userChoice.catch(() => {});
            render();
        });
        const row = el('div', 'bcs-push-install-row');
        row.append(el('span', '', 'Installed, the dashboard opens like an app and alerts have somewhere to land.'), button);
        box.append(row);
        box.hidden = false;
    }
}

function renderStatus() {
    const kind = deviceState();
    const count = Number(state.prefs?.subscription_count || 0);
    const devices = count === 1 ? '1 device' : `${count} devices`;
    parts.status.textContent =
        kind === 'on' ? `On for this device · ${devices} in total` :
        kind === 'ios-install' ? (count ? `Not on this iPhone yet · ${devices} in total` : 'Not on this iPhone yet') :
        count ? `Off for this device · ${devices} in total` : 'Off for this device';
    parts.status.dataset.on = String(kind === 'on');
    parts.deviceInput.checked = kind === 'on';
    parts.deviceInput.disabled = state.busy ||
        ['ios-install', 'unsupported', 'denied', 'unconfigured', 'offline'].includes(kind) ||
        !(state.prefs?.engines || []).length;
    parts.test.disabled = state.busy || kind !== 'on';
    parts.test.title = kind === 'on' ? '' : 'Turn alerts on for this device first.';
    state.root.dataset.state = kind;
}

function render() {
    if (!state.root || !state.prefs) return;
    renderEngines();
    renderDetail();
    renderNotice();
    renderStatus();
}

function queueSave(revert) {
    say('Saving…');
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async () => {
        try {
            await api('/api/push/preferences', { method: 'PUT', body: {
                engines: selectedEngines(),
                detail_level: state.prefs.detail_level
            } });
            say('Saved.');
        } catch (_) {
            revert?.();
            say('That didn’t save. Check your connection and try again.', 'error');
        }
    }, 450);
}

async function reloadPrefs() {
    state.prefs = await api('/api/push/preferences');
    state.prefs.engines = Array.isArray(state.prefs.engines) ? state.prefs.engines : [];
    /* Full is the default, matching the backend. Only an explicit
       minimal choice reads as minimal. */
    state.prefs.detail_level = state.prefs.detail_level === 'minimal' ? 'minimal' : 'full';
}

function buildCard() {
    const root = el('section', 'bcs-push');
    root.id = 'bcs-push-alerts';
    root.setAttribute('aria-labelledby', 'bcs-push-title');

    const head = el('div', 'bcs-push-head');
    const titles = el('div');
    const title = el('h3', '', 'Alert notifications');
    title.id = 'bcs-push-title';
    titles.append(title, el('p', '',
        'A second way to hear about an alert, for the engines you pick. Telegram stays your primary channel.'));
    const device = switchControl('Alert notifications on this device', false, async input => {
        if (state.busy) { input.checked = !!state.subscription; return; }
        const wanted = input.checked;
        state.busy = true;
        renderStatus();
        input.checked = wanted;
        say(wanted ? 'Turning alerts on…' : 'Turning alerts off…');
        try {
            if (wanted) await turnOn(); else await turnOff();
            await reloadPrefs().catch(() => {});
            say(wanted
                ? 'Alerts are on for this device. Send a test to see one.'
                : 'Alerts are off for this device. Telegram didn’t change.');
        } catch (error) {
            input.checked = !!state.subscription;
            say(error.code === 'denied'
                ? 'Notifications stayed off. Your browser has them blocked for this site.'
                : error.code === 'default'
                    ? 'No answer, so nothing changed. Tap the switch when you’re ready.'
                    : 'That didn’t work. Check your connection and try again.', 'error');
        } finally {
            state.busy = false;
            render();
        }
    });
    head.append(titles, device.wrap);

    const status = el('p', 'bcs-push-status');
    status.setAttribute('role', 'status');
    const notice = el('div', 'bcs-push-notice');
    notice.hidden = true;

    const engineHead = el('div', 'bcs-push-label');
    const engineCount = el('span', 'bcs-push-count');
    engineHead.append(el('strong', '', 'Signal Engines'), engineCount);
    const engines = el('div', 'bcs-push-engines');

    const detailLabel = el('div', 'bcs-push-label');
    detailLabel.append(el('strong', '', 'On your lock screen'));
    const detail = el('div', 'bcs-push-detail');
    detail.setAttribute('role', 'group');
    detail.setAttribute('aria-label', 'How much an alert shows on your lock screen');
    detail.append(el('span', 'bcs-push-thumb'));
    for (const [level, label] of [['full', 'Full alert'], ['minimal', 'Just the engine']]) {
        const button = el('button', '', label);
        button.type = 'button';
        button.dataset.level = level;
        button.addEventListener('click', () => {
            if (state.prefs.detail_level === level) return;
            const before = state.prefs.detail_level;
            state.prefs.detail_level = level;
            renderDetail();
            queueSave(() => { state.prefs.detail_level = before; renderDetail(); });
        });
        detail.append(button);
    }

    const example = el('div', 'bcs-push-example');
    const icon = document.createElement('img');
    icon.src = '/assets/images/dashboard-icons/apple-touch-icon.png?v=20261220-fullbleed';
    icon.alt = '';
    const exampleText = el('div');
    const exampleTitle = el('strong');
    const exampleBody = el('span');
    exampleText.append(exampleTitle, exampleBody);
    example.append(icon, exampleText, el('small', '', 'Example'));

    const actions = el('div', 'bcs-push-actions');
    const test = el('button', 'bs-btn', 'Send a test');
    test.type = 'button';
    test.addEventListener('click', async () => {
        if (state.busy) return;
        state.busy = true;
        test.dataset.sending = 'true';
        renderStatus();
        say('Sending a test…');
        try {
            /* The backend answers 502 when no device took the test, but
               the counts in that body are exactly what the member needs
               to hear, so read them instead of calling it a connection
               failure. */
            const result = await api('/api/push/test', { method: 'POST', body: {} })
                .catch(error => {
                    if (error.data && 'sent' in error.data) return error.data;
                    throw error;
                });
            const sent = Number(result.sent || 0);
            const failed = Number(result.failed || 0);
            const pruned = Number(result.pruned || 0);
            if (sent > 0) {
                say(sent === 1 ? 'Test sent to 1 device. It should land shortly.'
                    : `Test sent to ${sent} devices. It should land shortly.`);
            } else {
                say(pruned ? 'No device accepted it, and the dead subscription was cleaned up. Turn alerts off and back on here.'
                    : 'No device accepted it. Turn alerts off and back on here, then try again.', 'error');
            }
            if (sent > 0 && (failed || pruned)) {
                say(`${parts.feedback.textContent} ${failed + pruned} other ${failed + pruned === 1 ? 'device' : 'devices'} didn’t take it.`);
            }
            await refreshSubscription();
            await reloadPrefs().catch(() => {});
        } catch (error) {
            say(error.status === 429
                ? 'That’s enough tests for this hour. Try again a little later.'
                : 'The test didn’t go out. Check your connection and try again.', 'error');
        } finally {
            state.busy = false;
            delete test.dataset.sending;
            render();
        }
    });
    const feedback = el('p', 'bcs-push-feedback');
    feedback.setAttribute('role', 'status');
    actions.append(test, feedback);

    /* Canon's exact lines, December 20th, 2026. Timing claims and the
       disclaimer are Canon's wording, not copy to paraphrase here.
       The notification itself stays clean. */
    const fine = el('p', 'bcs-push-fine',
        'Push alerts are sent as soon as a signal is recorded, but your phone and its push service decide when a notification actually appears. An alert can arrive late, and occasionally one may not arrive at all. Telegram stays the primary channel, so keep it on.');
    const disclaimer = el('p', 'bcs-push-fine',
        'Alerts are educational signal ideas, not personalized investment advice, and every trade carries risk.');

    root.append(head, status, notice, engineHead, engines, detailLabel, detail, example, actions, fine, disclaimer);
    parts = { status, notice, engines, engineCount, detail, exampleTitle, exampleBody,
        test, feedback, deviceInput: device.input };
    return root;
}

function showLoadError(root) {
    root.replaceChildren();
    const head = el('div', 'bcs-push-head');
    const titles = el('div');
    titles.append(el('h3', '', 'Alert notifications'),
        el('p', '', navigator.onLine
            ? 'Your notification settings couldn’t load. Telegram didn’t change.'
            : 'You’re offline, so your notification settings can’t load yet.'));
    head.append(titles);
    const retry = el('button', 'bs-btn', 'Try again');
    retry.type = 'button';
    retry.addEventListener('click', () => { state.loaded = false; mount(root.parentElement, root); });
    root.append(head, retry);
}

async function mount(panel, existing) {
    const root = existing || el('section', 'bcs-push');
    if (!existing) {
        root.id = 'bcs-push-alerts';
        root.append(el('p', 'bcs-push-note', 'Loading alert notifications…'));
        const title = panel.querySelector('.bs-panel-title');
        if (title) title.after(root); else panel.prepend(root);
    }
    state.root = root;
    if (state.loaded) { render(); return; }
    try {
        const [config] = await Promise.all([
            api('/api/push/config', { auth: false }),
            refreshSubscription()
        ]);
        state.config = config;
        await reloadPrefs();
        await healRotatedEndpoint();
        state.loaded = true;
        const card = buildCard();
        root.replaceWith(card);
        state.root = card;
        render();
    } catch (_) {
        showLoadError(root);
    }
}

/* ---------- alert deep link ---------- */

/* A tapped notification lands on /dashboard.html?alert=<signal id>,
   with &symbol= when the sender knows it. Rows carry the signal id as
   data-alert-key, so the exact alert opens in the inspector that
   already shows entry, targets, and stop. An alert outside the six
   newest surfaces by filtering the tape to its engine first. */
function openDeepLinkedAlert() {
    const params = new URLSearchParams(location.search);
    const id = params.get('alert') || params.get('signal');
    const symbol = (params.get('symbol') || '').toUpperCase();
    if ((!id && !symbol) || params.get('workspace')) return;
    let done = false;
    let filtered = false;
    /* The sender sends the id alone today. The dashboard's own alerts
       event carries every row with its symbol, so the engine comes
       from there when the URL doesn't name it, and an alert outside
       the six newest still surfaces instead of landing on the list. */
    let knownSymbol = symbol;
    const attempt = () => {
        if (done) return;
        const rows = [...document.querySelectorAll('#dd-alert-list [data-alert-key]')];
        let row = id ? rows.find(item => item.dataset.alertKey === id) : null;
        if (!row && knownSymbol && !filtered) {
            filtered = true;
            document.querySelector(`#db-watch-list [data-symbol="${CSS.escape(knownSymbol)}"]`)?.click();
            requestAnimationFrame(attempt);
            return;
        }
        if (!row && !id && knownSymbol) row = rows[0] || null;
        if (!row) return;
        done = true;
        row.querySelector('.dd-alert-trigger')?.click();
        document.getElementById('dd-alert-stage')
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const url = new URL(location.href);
        ['alert', 'signal', 'symbol'].forEach(key => url.searchParams.delete(key));
        history.replaceState(history.state, '', url);
    };
    document.addEventListener('bcs:dashboard-alerts', event => {
        if (id && !knownSymbol) {
            const match = (event.detail?.rows || []).find(row => String(row.key) === id);
            if (match?.symbol) knownSymbol = String(match.symbol).toUpperCase();
        }
        requestAnimationFrame(attempt);
    });
    const started = Date.now();
    const timer = setInterval(() => {
        attempt();
        if (done || Date.now() - started > 20000) clearInterval(timer);
    }, 600);
    attempt();
}

/* ---------- start ---------- */

window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    state.installPrompt = event;
    if (state.loaded) renderNotice();
});
window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    if (state.loaded) render();
});
window.addEventListener('online', () => { if (state.loaded) render(); });
window.addEventListener('offline', () => { if (state.loaded) render(); });

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', async event => {
        if (event.data?.type !== 'bcs:push-subscription-changed' || !state.prefs) return;
        try {
            let stored = null;
            try { stored = localStorage.getItem(ENDPOINT_KEY); } catch (_) { /* private mode */ }
            await api('/api/push/subscribe', { method: 'POST', body: {
                subscription: event.data.subscription,
                healed_from_endpoint: stored
            } });
            try { localStorage.setItem(ENDPOINT_KEY, event.data.subscription.endpoint); } catch (_) { /* ignore */ }
            await refreshSubscription();
            renderStatus();
        } catch (_) { /* healRotatedEndpoint catches it next visit. */ }
    });
    /* Registering is what makes the dashboard installable. It asks for
       nothing, caches nothing, and waits for idle time. */
    const register = () => ensureRegistration().catch(() => {});
    if ('requestIdleCallback' in window) requestIdleCallback(register, { timeout: 4000 });
    else setTimeout(register, 1200);
}

const settingsSlot = document.getElementById('dd-settings-content');
if (settingsSlot) {
    const look = () => {
        const panel = settingsSlot.querySelector('#panel-connections');
        if (panel && !panel.querySelector('#bcs-push-alerts')) mount(panel);
    };
    new MutationObserver(look).observe(settingsSlot, { childList: true, subtree: true });
    look();
}
openDeepLinkedAlert();

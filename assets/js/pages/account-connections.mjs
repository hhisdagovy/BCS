import { getSupabase, getSupabaseConfig } from '/src/lib/supabase-browser.js';
import { loadingError } from '/assets/js/member-loading.mjs';
import { holdRegion, skeletonRows } from '/assets/js/member-loading-region.mjs';

const byId = id => document.getElementById(id);
let running = false;
let active = false;
let ready = false;
let revision = 0;
let lastData;
let hold = null;

async function invoke(action) {
    const supabase = await getSupabase();
    const { data, error } = await supabase.functions.invoke('trade-desk-mcp/manage', { body: { action } });
    if (error) throw error;
    return data;
}

function forgetKey() {
    const key = byId('desk-agent-key');
    key.value = '';
    key.type = 'password';
    byId('desk-agent-setup').hidden = true;
    byId('desk-agent-copy').textContent = 'Copy key';
}

function render(data) {
    lastData = data;
    const status = byId('desk-agent-status');
    const description = byId('desk-agent-description');
    const available = data?.available === true;
    const connected = data?.connected === true;
    status.textContent = !available ? (connected ? 'Signal access paused' : 'Not available yet') : connected ? 'Signal access on' : 'Not connected';
    description.textContent = !available ? (connected ? 'This key cannot read signals right now. You can still disconnect it.' : 'Read-only access is limited to pilot members.')
        : connected ? 'Your agent key can read eligible BCS signals. It expires ' + new Date(data.expiresAt).toLocaleDateString() + '.'
        : 'Create a key for an MCP client that supports custom authorization headers. Read-only signals; no journal or broker access.';
    byId('desk-agent-create').hidden = !available || connected;
    byId('desk-agent-disconnect').hidden = !connected;
    byId('desk-agent-alerts').hidden = !data?.alertsAvailable && !data?.alertsEnabled;
    byId('desk-agent-alert-toggle').checked = data?.alertsEnabled === true;
}

async function task(action) {
    if (running) return;
    const request = revision;
    running = true;
    const status = byId('desk-agent-feedback');
    byId('desk-agent-alert-toggle').disabled = true;
    byId('desk-agent-create').disabled = true;
    byId('desk-agent-disconnect').disabled = true;
    // The first check used to run underneath a markup claim of "Not
    // available yet", which is an answer, not a placeholder. Now the
    // controls wait as rows, and a recheck with a status already on
    // screen says nothing at all. Actions keep their own feedback line,
    // because a member who clicked Create is owed a word about it.
    if (action === 'status' && !lastData) {
        if (hold) hold.again();
        else hold = holdRegion([document.querySelector('.bs-agent-controls')],
            skeletonRows(2, 'Checking agent access'));
    }
    status.textContent = action === 'status' ? '' : action === 'create' ? 'Creating a key…' : action === 'disconnect' ? 'Disconnecting…' : 'Saving alert preference…';
    try {
        const data = await invoke(action);
        if (!active || request !== revision) return;
        if (action === 'disconnect') {
            forgetKey();
            const latest = await invoke('status').catch(() => ({available:false,connected:false}));
            if (!active || request !== revision) return;
            render(latest);
        } else render(data);
        if (action === 'create' && data.key) {
            const { url } = await getSupabaseConfig();
            if (active && request === revision) {
                byId('desk-agent-endpoint').textContent = new URL('/functions/v1/trade-desk-mcp', url).href;
                byId('desk-agent-key').value = data.key;
                byId('desk-agent-setup').hidden = false;
            }
        }
        status.textContent = action === 'disconnect' ? 'Agent disconnected.' : action === 'alerts-on' ? 'New signal alerts on.' : action === 'alerts-off' ? 'New signal alerts off.' : '';
        if (hold) { const settled = hold; hold = null; await settled.release(); }
    } catch {
        if (!active || request !== revision) return;
        if (lastData) render(lastData);
        else if (hold) {
            await hold.fail(loadingError('Agent access could not be checked.', {
                detail: 'Nothing about your connection changed.',
                retry: 'Try again',
            }), () => { void task('status'); });
            return;
        }
        status.textContent = action === 'status' ? '' : 'Could not complete the request. Try again.';
    } finally {
        running = false;
        byId('desk-agent-alert-toggle').disabled = false;
        byId('desk-agent-create').disabled = false;
        byId('desk-agent-disconnect').disabled = false;
        if (active && request !== revision) void task('status');
    }
}

export function showDeskConnections() {
    active = true;
    if (!ready) {
        ready = true;
        byId('desk-agent-create').addEventListener('click', () => task('create'));
        byId('desk-agent-disconnect').addEventListener('click', () => task('disconnect'));
        byId('desk-agent-alert-toggle').addEventListener('change', event => task(event.target.checked ? 'alerts-on' : 'alerts-off'));
        byId('desk-agent-copy').addEventListener('click', async () => {
            const key = byId('desk-agent-key');
            if (!key.value) return;
            try {
                await navigator.clipboard.writeText(key.value);
                byId('desk-agent-copy').textContent = 'Copied';
            } catch {
                key.type = 'text';
                key.select();
                byId('desk-agent-feedback').textContent = 'Copy the selected key.';
            }
        });
        window.addEventListener('pagehide', forgetKey);
    }
    void task('status');
}

export function hideDeskConnections() {
    if (!active) return;
    active = false;
    revision++;
    forgetKey();
    byId('desk-agent-key').type = 'password';
    byId('desk-agent-feedback').textContent = '';
}

import {layerDeskSections} from './dashboard-desk-deck.mjs?v=trade-desk-research-only';
import {mountWorkspaceSettings, settingsSection} from './dashboard-settings-workspace.mjs?v=1';
import {briefingDestination, renderWorkspaceBriefing} from './dashboard-briefing-workspace.mjs?v=loading-placeholders';
import {loadingGate, loadingMarkup, loadingError} from '../member-loading.mjs';
const main = document.getElementById('main');
const dashboard = document.getElementById('dd-overview-workspace');
const historyView = document.getElementById('dd-history-workspace');
const slot = document.getElementById('dd-history-content');
const status = document.getElementById('dd-history-status');
const back = document.getElementById('dd-return-dashboard');
const briefingView = document.getElementById('dd-briefing-workspace');
const briefingSlot = document.getElementById('dd-briefing-view');
const briefingBack = document.getElementById('dd-briefing-dashboard');
const deskFallback = document.querySelector('[data-workspace-fallback]');
const archiveLink = document.getElementById('dd-briefing-archive-link');
const settingsView = document.getElementById('dd-settings-workspace');
const settingsSlot = document.getElementById('dd-settings-content');
const settingsStatus = document.getElementById('dd-settings-status');
const settingsBack = document.getElementById('dd-settings-back');
const settingsFallback = document.getElementById('dd-settings-fallback');
const isSettingsUrl = () => new URL(location.href).searchParams.get('workspace') === 'settings';
let settingsMount, settingsController, settingsOpener;

const isBriefingUrl = () => new URL(location.href).searchParams.get('workspace') === 'briefings';
const trigger = document.querySelector('[data-open-dashboard-history]');
const deskLinks = [...document.querySelectorAll('[data-open-dashboard-desk]')];
const isDeskUrl = () => new URL(location.href).searchParams.get('workspace') === 'history';
const readDeskView = () => {
    const view = new URL(location.href).searchParams.get('desk');
    return ['overview','activity','sectors','history','plan','trades','analytics'].includes(view) ? view : 'history';
};
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let assets, mounted, animation, epoch = 0;
let savedScroll = 0, archiveScroll = 0, returnFocus = null, authReady = false, motionSequence = 0;
const deskParams = ['historyTicker','historySignal','researchSector','researchTicker','fromSector','activity','from_signal','ticker','direction','entry','strike','expiry'];
const deckChanged = () => document.dispatchEvent(new Event('bcs:workspace-deck-change'));
const surfaces = [dashboard,historyView,briefingView,settingsView];
const visibleSurface = () => surfaces.find(el=>!el.hidden);
const showOnly = destination => surfaces.forEach(el=>{el.hidden=el!==destination;});

// Loading placeholders sit beside the real slot, never inside it. The
// mounts replace their slot's children and unhide it on their own
// schedule, so a skeleton in there would get swapped for half-started
// markup. Beside the slot, the gate owns the whole wait: nothing for a
// fast mount, the settled sheet for a slow one, and an honest error
// with a working retry when the mount fails.
const placeholders = new Map();
function placeholderFor(slotEl) {
    let el = placeholders.get(slotEl);
    if (!el) {
        el = document.createElement('div');
        slotEl.before(el);
        placeholders.set(slotEl, el);
    }
    return el;
}
function wireRetry(holder, retry) {
    holder.querySelector('[data-bcs-retry]')?.addEventListener('click', retry, {once:true});
}

async function changeSurface(destination, apply) {
    const token = ++motionSequence;
    animation?.cancel();
    const source = visibleSurface();
    if (source===settingsView && destination!==settingsView) settingsController?.deactivate();
    const animate = !reduce.matches && source && source !== destination && source.animate;
    main.toggleAttribute('data-workspace-moving', Boolean(animate));
    if (animate) {
        animation = source.animate([
            {opacity:1,transform:'translateY(0)'},{opacity:.68,transform:'translateY(-9px)'}
        ], {duration:110,easing:'ease-in',fill:'forwards'});
        await animation.finished.catch(()=>{});
        if (token!==motionSequence) return;
        animation.cancel();
    }
    apply();
    deckChanged();
    if (animate) {
        animation = destination.animate([
            {opacity:.7,transform:'translateY(18px)'},{opacity:1,transform:'translateY(0)'}
        ], {duration:260,easing:'cubic-bezier(.16,1,.3,1)'});
        await animation.finished.catch(()=>{});
    }
    if (token===motionSequence) main.removeAttribute('data-workspace-moving');
}

async function styleForWorkspace(url) {
    const response = await fetch(url, {signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error('Trade Desk stylesheet unavailable');
    // Keep legacy body/root rules inside the mounted desk, never on the
    // Dashboard, intro, or nav. Other scoped/at-rules remain untouched.
    const css = (await response.text()).replace(/(^|[{}]\s*)body(\.jn-ledger)?(?=\s|::)/gm, '$1#dd-embedded-desk$2')
        .replace(/(^|[{}]\s*):root\s*\{/gm, '$1:scope {');
    return '@scope (#dd-history-content) {\n' + css + '\n}';
}

function prepare() {
    if (assets) return assets;
    assets = fetch('/trade-desk.html', {signal:AbortSignal.timeout(8000)}).then(async response => {
        if (!response.ok) throw new Error('Trade Desk unavailable');
        const parsed = new DOMParser().parseFromString(await response.text(), 'text/html');
        const markup = parsed.querySelector('#journal-main');
        const modal = parsed.getElementById('tradeModal');
        if (!markup?.querySelector('#tab-history') || !modal) throw new Error('Trade Desk markup missing');
        markup.querySelectorAll('script').forEach(script => script.remove());
        modal.querySelectorAll('script').forEach(script => script.remove());
        const styles = [...parsed.querySelectorAll('head link[rel=stylesheet]')]
            .map(link => link.getAttribute('href'))
            .filter(url => /^\/assets\/css\/pages\/(?:trade-desk|trading-journal)[\w.-]*\.css(?:\?|$)/.test(url));
        const scoped = await Promise.all(styles.map(styleForWorkspace));
        return {markup, modal, scoped};
    }).catch(error => { assets = null; throw error; });
    return assets;
}

function mount() {
    if (mounted) return mounted;
    mounted = prepare().then(async ({markup,modal,scoped}) => {
        if (!document.getElementById('dd-embedded-desk-styles')) {
            const style = document.createElement('style');
            style.id = 'dd-embedded-desk-styles';
            style.textContent = scoped.join('\n');
            document.head.append(style);
            if (!document.querySelector('link[href="/assets/css/fontawesome-subset.css"]')) {
                const icons = document.createElement('link');
                icons.rel = 'stylesheet';
                icons.href = '/assets/css/fontawesome-subset.css';
                document.head.append(icons);
            }
        }
        const surface = document.createElement('div');
        surface.className = 'jn-ledger';
        surface.id = 'dd-embedded-desk';
        // There is only one page-level main landmark, owned by the shell.
        const deskContent = document.createElement('div');
        deskContent.id = markup.id;
        deskContent.className = markup.className;
        deskContent.replaceChildren(...markup.childNodes);
        // The embedded scene ends on its last card. Keep the standalone
        // Trade Desk markup and its links intact.
        deskContent.querySelector(':scope > .bcs-legal-note')?.remove();
        // Settings owns Connections. Keep the standalone Desk as a fallback
        // without carrying its redundant shortcut tab into the workspace.
        deskContent.querySelector('[data-journal-tab="connections"]')?.remove();
        deskContent.querySelector('#tab-connections')?.remove();
        surface.append(deskContent,modal);
        layerDeskSections(surface);
        slot.replaceChildren(surface);
        const app = await import('./trade-desk-journal.js?v=20261219-loading');
        await app.startEmbeddedDesk();
        slot.hidden = false;
        deckChanged();
        return app;
    }).catch(error => {
        // Mounting moves the fetched markup's children into the slot, so
        // a failure after that point leaves the cached assets empty.
        // Drop them too, or a retry would mount an empty Desk.
        mounted = null;
        assets = null;
        throw error;
    });
    return mounted;
}

function incoming(element) {
    animation?.cancel();
    if (!reduce.matches && element.animate) {
        animation = element.animate([{opacity:.91},{opacity:1}], {
            duration:180, easing:'cubic-bezier(.2,.65,.25,1)'
        });
    }
}

function restoreDashboard() {
    ++epoch;
    if (visibleSurface()===dashboard && !main.hasAttribute('data-workspace-moving')) return;
    void changeSurface(dashboard,()=>{
        main.dataset.workspace = 'overview';
        main.dataset.deckResumeAt = String(performance.now() + 650);
        showOnly(dashboard);
        window.scrollTo({top:savedScroll, behavior:'instant'});
        returnFocus?.focus({preventScroll:true});
    });
}

function showDesk(restoreY=0) {
    if (!authReady) return;
    if (new URL(location.href).searchParams.get('desk') === 'connections') {
        const url = new URL(location.href);
        url.searchParams.set('workspace','settings');
        url.searchParams.set('section','connections');
        url.searchParams.delete('desk');
        history.replaceState(history.state,'',url);
        showSettings();
        return;
    }
    const current = ++epoch;
    const target = readDeskView();
    if (!historyView.hidden && !main.hasAttribute('data-workspace-moving')) {
        void mounted?.then(app=>{
            if (current!==epoch) return;
            app.selectEmbeddedDeskView(target);
            deckChanged();
            window.scrollTo({top:restoreY,behavior:'instant'});
        }).catch(()=>{});
        return;
    }
    void changeSurface(historyView,()=>{
        main.dataset.workspace = 'history';
        showOnly(historyView);
        window.scrollTo({top:0, behavior:'instant'});
        if (returnFocus?.matches(':focus-visible')) back.focus({preventScroll:true});
        status.textContent = '';
        if (deskFallback) deskFallback.href = '/trade-desk.html#' + target;
        const holder = placeholderFor(slot);
        const attempt = async () => {
            holder.replaceChildren();
            if (deskFallback) deskFallback.hidden = true;
            // The member waits in the room they asked for: the Desk's own
            // tabs with the target lit, a chart sheet for Overview and
            // rows for the rest. Plan and Analytics aren't tabs in the
            // shared markup, so those two show the tabs with none lit.
            const gate = loadingGate(() => {
                if (epoch === current && slot.hidden) {
                    holder.innerHTML = loadingMarkup(target === 'overview' ? 'deskChart' : 'desk',
                        {note:'Loading Trade Desk…', active:target});
                }
            });
            let app;
            try {
                app = await mount();
            } catch {
                await gate.done();
                if (epoch !== current) return;
                slot.hidden = true;
                holder.innerHTML = loadingError('Trade Desk couldn’t load here.',
                    {detail:'Try again, or open the standalone Trade Desk to continue.', retry:'Try again'});
                wireRetry(holder, () => { if (epoch === current) void attempt(); });
                if (deskFallback) deskFallback.hidden = false;
                return;
            }
            // The mount unhid the slot, but nothing has painted yet. Hold
            // the skeleton for the gate's remainder, pick the tab while
            // it's still covered, then swap once.
            if (gate.shown) slot.hidden = true;
            if (epoch === current) app.selectEmbeddedDeskView(target);
            await gate.done();
            if (epoch !== current) return;
            holder.replaceChildren();
            slot.hidden = false;
            status.textContent = '';
            deckChanged();
            if (restoreY) window.scrollTo({top:restoreY,behavior:'instant'});
        };
        void attempt();
    });
}

function deskDestination(target) {
    if(target.origin!==location.origin || !/^\/trade-desk(?:\.html|\/)?$/.test(target.pathname)) return null;
    const tab = target.hash.slice(1) || 'overview';
    if(!['overview','activity','sectors','history','plan','trades','analytics'].includes(tab)) return null;
    return {tab,params:target.searchParams};
}

function activateDesk(link, target) {
    const url = new URL(location.href);
    const tab = link.dataset.openDashboardDesk || target.tab;
    url.searchParams.set('workspace','history');
    url.searchParams.set('desk',tab);
    url.searchParams.delete('issue');
    for(const key of deskParams){
        url.searchParams.delete(key);
        const value=target.params.get(key);
        if(value)url.searchParams.set(key,value);
    }
    if(url.href===location.href) return;
    const detail=link.closest('#dd-alert-inspector');
    const handoff={};
    detail?.dispatchEvent(new CustomEvent('bcs:alert-history-leave',{detail:handoff}));
    rememberDashboard(handoff.opener||link);
    if(Number.isFinite(handoff.scrollY))savedScroll=handoff.scrollY;
    link.closest('dialog[open]')?.close();
    if (historyView.hidden) pushWorkspace(url);
    else history.replaceState(history.state,'',url);
    showDesk();
}

function rememberDashboard(link) {
    if (dashboard.hidden) return;
    savedScroll = scrollY;
    returnFocus = link;
}

function pushWorkspace(url) {
    const depth = dashboard.hidden ? (Number(history.state?.dashboardDepth) || 0) + 1 : 1;
    history.pushState({...history.state, dashboardDepth:depth, dashboardScroll:savedScroll}, '', url);
}

function showBriefings(restoreY=null) {
    if (!authReady) return;
    const current = ++epoch;
    const issue = new URL(location.href).searchParams.get('issue');
    void changeSurface(briefingView,()=>{
        main.dataset.workspace = 'briefings';
        showOnly(briefingView);
        archiveLink.hidden = !issue;
        window.scrollTo({top:0, behavior:'instant'});
        if (returnFocus?.matches(':focus-visible')) briefingBack.focus({preventScroll:true});
        void renderWorkspaceBriefing(briefingSlot,issue,()=>epoch===current).then(()=>{
            if (epoch!==current) return;
            const position = restoreY ?? (!issue ? archiveScroll : 0);
            if (position) window.scrollTo({top:position,behavior:'instant'});
            if (!main.hasAttribute('data-workspace-moving')) incoming(briefingSlot);
        });
    });
}

function selectSettings(section) {
    const url = new URL(location.href);
    url.searchParams.set('section',settingsSection(section));
    history.replaceState(history.state,'',url);
    settingsController?.selectSection(section);
}
function showSettings() {
    if (!authReady) return;
    const current = ++epoch;
    const section = settingsSection(new URL(location.href).searchParams.get('section'));
    void changeSurface(settingsView,()=>{
        main.dataset.workspace = 'settings';
        showOnly(settingsView);
        window.scrollTo({top:0,behavior:'instant'});
        settingsBack.focus({preventScroll:true});
        settingsFallback.href = '/account#'+section;
        settingsStatus.textContent = '';
        const holder = placeholderFor(settingsSlot);
        const attempt = async () => {
            holder.replaceChildren();
            settingsFallback.hidden = true;
            const gate = loadingGate(() => {
                if (epoch !== current || !settingsSlot.hidden) return;
                holder.innerHTML = loadingMarkup('settings', {note:'Loading Settings…'});
                // The shared sheet lights Profile. Light the section the
                // member actually asked for.
                const nav = [...holder.querySelectorAll('.bcs-load-nav span')];
                nav.forEach(el => el.removeAttribute('data-on'));
                nav[['profile','subscription','security','connections'].indexOf(section)]
                    ?.setAttribute('data-on', '');
            });
            let controller;
            try {
                settingsMount ||= mountWorkspaceSettings(settingsSlot,selectSettings).catch(error=>{
                    settingsMount = null;
                    throw error;
                });
                controller = await settingsMount;
            } catch {
                await gate.done();
                if (epoch !== current) return;
                settingsSlot.hidden = true;
                holder.innerHTML = loadingError('Settings couldn’t load here.',
                    {detail:'Try again, or open the standalone Settings to continue.', retry:'Try again'});
                wireRetry(holder, () => { if (epoch === current) void attempt(); });
                settingsFallback.hidden = false;
                return;
            }
            settingsController = controller;
            if (epoch === current) {
                controller.selectSection(settingsSection(new URL(location.href).searchParams.get('section')));
            }
            await gate.done();
            if (epoch !== current) return;
            holder.replaceChildren();
            settingsSlot.hidden = false;
            settingsStatus.textContent = '';
        };
        void attempt();
    });
}
function openSettings(link, target) {
    const priorScroll = scrollY;
    rememberDashboard(link);
    const button = link.closest('nav.nav-workspace')?.querySelector('.nav-member-avatar');
    settingsOpener = button || link;
    if (!dashboard.hidden) returnFocus = settingsOpener;
    if (button?.getAttribute('aria-expanded')==='true') button.click();
    const url = new URL(location.href);
    for (const key of ['desk','issue',...deskParams]) url.searchParams.delete(key);
    url.searchParams.set('workspace','settings');
    url.searchParams.set('section',settingsSection(target.hash.slice(1)));
    if (url.href===location.href) return;
    if (!isSettingsUrl()) {
        history.replaceState({...history.state, settingsReturnScroll:priorScroll},'');
        pushWorkspace(url);
        history.replaceState({...history.state, settingsHasOrigin:true},'');
    } else history.replaceState(history.state,'',url);
    showSettings();
}
function returnFromSettings() {
    if (history.state?.settingsHasOrigin) history.back();
    else returnToDashboard();
}

function returnToDashboard() {
    const depth = Number(history.state?.dashboardDepth) || (history.state?.dashboardHistoryEntry ? 1 : 0);
    if (depth > 0) { history.go(-depth); return; }
    const url = new URL(location.href);
    for (const key of ['workspace','desk','issue','section',...deskParams]) url.searchParams.delete(key);
    history.replaceState(history.state,'',url);
    restoreDashboard();
}

function start() {
    authReady = true;
    if (isDeskUrl() || isBriefingUrl() || isSettingsUrl()) {
        savedScroll = Number(history.state?.dashboardScroll) || 0;
        returnFocus = isDeskUrl() ? trigger : document.querySelector('.dd-market-archive');
        if (isSettingsUrl()) showSettings();
        else if (isDeskUrl()) showDesk();
        else showBriefings();
    }
}

if (main && dashboard && historyView && slot && status && back && trigger && briefingView && settingsView) {
    for (const link of [trigger,...deskLinks]) {
        link.addEventListener('pointerenter', () => { if (authReady) void prepare().catch(() => {}); }, {once:true});
    }
    document.addEventListener('click', event => {
        if (!authReady || event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest('a[href]');
        if (!link) return;
        if (link.matches('nav.nav-workspace .nav-brand-lockup')) {
            if (dashboard.hidden) { event.preventDefault(); returnToDashboard(); }
            else { event.preventDefault(); window.scrollTo({top:0,behavior:'instant'}); }
            return;
        }
        const target = new URL(link.href);
        if (link.closest('nav.nav-workspace .nav-member-dropdown') && target.origin===location.origin && /^\/account(?:\.html|\/)?$/.test(target.pathname)) {
            event.preventDefault();
            openSettings(link,target);
            return;
        }
        const desk = !link.hasAttribute('data-workspace-fallback') && link.closest('#main') && deskDestination(target);
        if(desk){
            event.preventDefault();
            activateDesk(link,desk);
            return;
        }
        if (link.hasAttribute('data-briefing-fallback') || !link.closest('#market-read,#dd-briefing-workspace')) return;
        const destination = target.origin===location.origin && briefingDestination(target);
        if (!destination) return;
        event.preventDefault();
        rememberDashboard(link);
        const url = new URL(location.href);
        if (destination.slug && isBriefingUrl() && !url.searchParams.has('issue')) archiveScroll = scrollY;
        url.searchParams.set('workspace','briefings');
        url.searchParams.delete('desk');
        for(const key of deskParams)url.searchParams.delete(key);
        if (destination.slug) url.searchParams.set('issue',destination.slug);
        else url.searchParams.delete('issue');
        if (url.href===location.href) return;
        pushWorkspace(url);
        showBriefings();
    });
    back.addEventListener('click', returnToDashboard);
    briefingBack.addEventListener('click', returnToDashboard);
    settingsBack.addEventListener('click', returnFromSettings);
    window.addEventListener('popstate', () => {
        const fromSettings = visibleSurface()===settingsView;
        const position = fromSettings ? Number(history.state?.settingsReturnScroll) || 0 : null;
        if (isSettingsUrl()) showSettings();
        else if (isDeskUrl() || isBriefingUrl()) {
            savedScroll = Number(history.state?.dashboardScroll) || savedScroll;
            if (isDeskUrl()) showDesk(position ?? 0);
            else showBriefings(position);
            if (fromSettings) settingsOpener?.focus({preventScroll:true});
        } else restoreDashboard();
    });
    history.scrollRestoration = 'manual';
    if (document.documentElement.classList.contains('bcs-auth-pending')) {
        document.addEventListener('bcs:dashboard-ready', start, {once:true});
    } else start();
}

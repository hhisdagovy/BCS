import { loadingError } from '/assets/js/member-loading.mjs';

export function bindAccountSettings(root, {navigate}={}) {
    const tabs = [...root.querySelectorAll('.acc-tab[data-tab]')];
    const panels = [...root.querySelectorAll('.acc-panel')];
    const byId = id => root.querySelector('#'+id);
    let connections, current = null;
    const resetSecurity = () => {
        byId('passwordForm').reset();
        byId('bse-password').open = false;
    };
    function selectSection(requested) {
        const next = tabs.some(tab => tab.dataset.tab === requested) ? requested : 'profile';
        if (next === current) return;
        if (current === 'security') resetSecurity();
        current = next;
        for (const tab of tabs) {
            const active = tab.dataset.tab === current;
            tab.classList.toggle('active', active);
            if (active) tab.setAttribute('aria-current', 'page');
            else tab.removeAttribute('aria-current');
        }
        for (const panel of panels) panel.hidden = panel.id !== 'panel-' + current;
        if (current === 'connections') loadConnections();
        else connections?.hideDeskConnections();
    }
    function loadConnections() {
        root.querySelector('[data-bcs-conn-error]')?.remove();
        const controls = root.querySelector('.bs-agent-controls');
        if (controls) controls.style.display = '';
        void import('./account-connections.mjs?v=20261219-loading').then(module => {
            connections = module;
            if (current === 'connections') module.showDeskConnections();
        }).catch(() => {
            // A swallowed import failure left this section blank for
            // good, with nothing to click and no way to tell why.
            if (current !== 'connections') return;
            if (!controls) return;
            // Beside the controls, never instead of them, so a retry that
            // lands still has a Create button to wire up.
            controls.style.display = 'none';
            const slot = document.createElement('div');
            slot.dataset.bcsConnError = '';
            slot.innerHTML = loadingError('Connections could not load.', {
                detail: 'The rest of Settings still works.',
                retry: 'Try again',
            });
            controls.after(slot);
            slot.querySelector('[data-bcs-retry]')
                ?.addEventListener('click', loadConnections, { once: true });
        });
    }
    if (navigate) {
        for (const tab of tabs) tab.addEventListener('click',event=>{
            if (event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            navigate(tab.dataset.tab);
        });
    } else {
        const fromHash = () => selectSection(location.hash.slice(1));
        addEventListener('hashchange',fromHash);
        fromHash();
    }

    const profile = byId('profileForm');
    const save = byId('profileSaveBtn');
    const fields = ['firstName', 'lastName', 'phone'].map(id => byId(id));
    const values = () => fields.map(field => field.value.trim());
    let saved;
    function updateSave() {
        save.disabled = !saved || save.getAttribute('aria-busy') === 'true'
            || values().every((value, i) => value === saved[i]);
    }
    profile.addEventListener('input', updateSave);
    document.addEventListener('bcs:account-profile-loaded', () => { saved = values(); updateSave(); });
    document.addEventListener('bcs:account-profile-finished', updateSave);

    const passwordForm = byId('passwordForm');
    const eyes = [...passwordForm.querySelectorAll('.eye-btn')];
    function setVisible(button, visible) {
        const input = byId(button.dataset.target);
        if (!input) return;
        const label = { currentPassword: 'current password', newPassword: 'new password', confirmPassword: 'password confirmation' }[input.id];
        input.type = visible ? 'text' : 'password';
        button.setAttribute('aria-label', (visible ? 'Hide ' : 'Show ') + label);
        button.setAttribute('aria-pressed', String(visible));
        button.querySelector('i').className = visible ? 'fas fa-eye-slash' : 'fas fa-eye';
    }
    for (const button of eyes) {
        button.addEventListener('click', () => setVisible(button, button.getAttribute('aria-pressed') !== 'true'));
    }
    passwordForm.addEventListener('reset', () => { for (const button of eyes) setVisible(button, false); });
    byId('bse-password').addEventListener('toggle', event => {
        if (!event.target.open) for (const button of eyes) setVisible(button, false);
    });
    return {
        selectSection,
        deactivate() {
            if (current === 'security') resetSecurity();
            current = null;
            connections?.hideDeskConnections();
        }
    };
}

if (document.body.classList.contains('settings-account')) {
    bindAccountSettings(document.querySelector('main.bs-settings'));
}

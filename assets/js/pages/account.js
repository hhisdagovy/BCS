(() => {
    const tabs = [...document.querySelectorAll('.acc-tab[data-tab]')];
    const panels = [...document.querySelectorAll('.acc-panel')];

    let connections;
    function selectSection() {
        const requested = location.hash.slice(1);
        const current = tabs.some(tab => tab.dataset.tab === requested) ? requested : 'profile';
        for (const tab of tabs) {
            const active = tab.dataset.tab === current;
            tab.classList.toggle('active', active);
            if (active) tab.setAttribute('aria-current', 'page');
            else tab.removeAttribute('aria-current');
        }
        for (const panel of panels) panel.hidden = panel.id !== 'panel-' + current;
        if (current === 'connections') {
            void import('./account-connections.mjs?v=agent-alerts').then(module => {
                connections = module;
                if (location.hash === '#connections') module.showDeskConnections();
            }).catch(() => {});
        } else connections?.hideDeskConnections();
    }
    addEventListener('hashchange', selectSection);
    selectSection();

    const profile = document.getElementById('profileForm');
    const save = document.getElementById('profileSaveBtn');
    const fields = ['firstName', 'lastName', 'phone'].map(id => document.getElementById(id));
    const values = () => fields.map(field => field.value.trim());
    let saved;
    function updateSave() {
        save.disabled = !saved || save.getAttribute('aria-busy') === 'true'
            || values().every((value, i) => value === saved[i]);
    }
    profile.addEventListener('input', updateSave);
    document.addEventListener('bcs:account-profile-loaded', () => { saved = values(); updateSave(); });
    document.addEventListener('bcs:account-profile-finished', updateSave);

    const passwordForm = document.getElementById('passwordForm');
    const eyes = [...passwordForm.querySelectorAll('.eye-btn')];
    function setVisible(button, visible) {
        const input = document.getElementById(button.dataset.target);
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
    document.getElementById('bse-password').addEventListener('toggle', event => {
        if (!event.target.open) for (const button of eyes) setVisible(button, false);
    });
})();

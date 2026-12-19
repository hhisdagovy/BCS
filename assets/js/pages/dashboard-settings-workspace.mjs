export const settingsSection = value => ['profile','subscription','security','connections'].includes(value) ? value : 'profile';

export async function mountWorkspaceSettings(slot, navigate) {
    const response = await fetch('/account.html',{signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error('Settings markup unavailable');
    const source = new DOMParser().parseFromString(await response.text(),'text/html');
    const settings = source.querySelector('main.bs-settings');
    const stylesheet = source.querySelector('link[href*="/pages/account.css"]');
    if (!settings || !stylesheet) throw new Error('Settings markup incomplete');
    const path = new URL(stylesheet.getAttribute('href'),location.origin+'/account.html');
    if (path.origin!==location.origin || path.pathname!=='/assets/css/pages/account.css') throw new Error('Settings styles unavailable');
    const [css,ui,app] = await Promise.all([
        fetch(path,{signal:AbortSignal.timeout(8000)}),
        import('./account.js?v=shared-workspace'),
        import('./account-app.js?v=20261219-photodrag')
    ]);
    if (!css.ok) throw new Error('Settings styles unavailable');
    if (!document.getElementById('dd-settings-style')) {
        const style = document.createElement('style');
        style.id = 'dd-settings-style';
        style.textContent = '@scope (#dd-settings-content) {\n' + await css.text() + '\n}';
        document.head.append(style);
    }
    if (!document.querySelector('link[href="/assets/css/fontawesome-subset.css"]')) {
        const icons = document.createElement('link');
        icons.rel = 'stylesheet';
        icons.href = '/assets/css/fontawesome-subset.css';
        document.head.append(icons);
    }
    const surface = document.createElement('div');
    surface.className = 'settings-account';
    const content = document.createElement('div');
    content.className = settings.className;
    settings.querySelectorAll('script').forEach(el=>el.remove());
    content.replaceChildren(...settings.childNodes);
    const title = content.querySelector('.bs-settings-header h1');
    if (title) {
        const heading = document.createElement('h2');
        heading.textContent = title.textContent;
        title.replaceWith(heading);
    }
    for (const tab of content.querySelectorAll('.acc-tab[data-tab]')) {
        tab.href = '/account#'+settingsSection(tab.dataset.tab);
    }
    surface.append(content);
    slot.replaceChildren(surface);
    const controller = ui.bindAccountSettings(content,{navigate});
    if (!await app.startAccountPage(content,{embedded:true})) throw new Error('Settings account unavailable');
    return controller;
}

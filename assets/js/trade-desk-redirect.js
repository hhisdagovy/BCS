(() => {
    const tab = document.currentScript.dataset.tab;
    const url = new URL('/trade-desk.html', location.origin);
    url.search = location.search;
    if (url.searchParams.has('ticker')) {
        if (tab === 'history' || tab === 'activity') {
            const key = tab === 'history' ? 'historyTicker' : 'activity';
            if (!url.searchParams.has(key)) url.searchParams.set(key, url.searchParams.get('ticker'));
        }
        url.searchParams.delete('ticker');
    }
    url.hash = tab;
    location.replace(url.href);
})();

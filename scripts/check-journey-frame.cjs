// Exercise both directions on one clock, including every order and recorded event.
module.exports = async function verify(page, frame, row, check, out, width) {
    await page.$eval('#signal-journey', section => section.previousElementSibling.scrollIntoView({behavior:'instant'}));
    await new Promise(resolve => setTimeout(resolve, 150));
    const cents = price => Math.round(Number(price.toFixed(8)) * 100 + 1e-7);
    const open = cents(row.premium), close = cents(row.exit_premium);
    const { start, posts, key } = await frame.evaluate(() => ({
        start: closeTime, posts: cues.slice(1), key: document.body.dataset.story
    }));
    const samples = [
        [1.5, 'notification-entry', row.stock], [5, 'entry', row.signal_title],
        [9.7, 'search', row.stock], [11.4, 'pick', row.contract_type], [23.6, 'monitor', row.stock],
        [start - 1, 'order-close', 'Close position']
    ];
    for (const [at, , id] of posts) {
        const value = cents(row[id + '_premium']);
        samples.push([at - .85, 'banner-' + id, '$' + (value / 100).toFixed(2)]);
        samples.push([at + 1, id, '$' + (value / 100).toFixed(2)]);
    }
    for (const [at, side, price] of [[12.5, 'open', open], [start, 'close', close]]) {
        const action = side === 'open' ? 'Buy to Open' : 'Sell to Close';
        const limit = '$' + (price / 100).toFixed(2);
        for (const [dt, state] of [[2.6, 'ticket'], [5, 'summary'], [7, 'pending'], [8.5, 'filled']]) {
            const details = [row.stock, row.contract_type, limit];
            if (state !== 'pending') details.push('$' + price);
            if (state !== 'filled') details.push(action);
            if (state === 'filled') details.push(side === 'open' ? '1 contract' : '0 contracts');
            samples.push([at + dt, state + '-' + side, ...details]);
        }
    }
    samples.sort((a, b) => a[0] - b[0]);
    for (const [at, id, ...expected] of samples.concat(samples.slice(0, 4).reverse())) {
        const shot = await frame.evaluate(({ at, id }) => {
            tl.pause().seek(at, false);
            const node = document.getElementById(id);
            function shown(n) {
                for (; n; n = n.parentElement) if (+getComputedStyle(n).opacity < .95) return false;
                return true;
            }
            const phone = document.querySelector('#device-front > rect[width="310"]').getBoundingClientRect();
            const home = document.querySelector('#home-indicator').getBoundingClientRect();
            const lines = [...node.querySelectorAll('text')].filter(shown);
            const bad = lines.filter(line => {
                const box = line.getBoundingClientRect();
                return box.left < phone.left + 3 || box.right > phone.right - 3 || box.bottom > home.top;
            }).map(line => line.textContent);
            return { bad, visible: shown(node), text: lines.map(t => t.textContent).join(' '),
                phoneFit: phone.top > 0 && phone.bottom < innerHeight && phone.left > 0 && phone.right < innerWidth,
                isolated: document.querySelectorAll('svg').length === 1 && !document.querySelector('form,button,input'),
                digits: shown(el('digits')), missing: /\bn\/a\b|\b(?:undefined|null|NaN)\b/i.test(document.body.textContent) };
        }, { at, id });
        const label = [key, width, id, at].join(' ');
        check(shot.visible && shot.phoneFit && shot.isolated && !shot.missing, label + ' visibility ' + JSON.stringify(shot));
        check(!shot.bad.length, label + ' clipping ' + shot.bad);
        check(expected.every(value => shot.text.includes(value)), label + ' values ' + shot.text);
        check(shot.digits === id.startsWith('ticket-'), label + ' keypad');
        if ([1440, 390].includes(width)) {
            await new Promise(resolve => setTimeout(resolve, 65));
            const sync = await page.evaluate(() => {
                const stage = document.querySelector('.journey-steps').dataset.stage;
                return document.querySelector('.journey-jump').selectedIndex === Number(stage);
            });
            check(sync, label + ' stage menu out of sync');
            await page.screenshot({path: out + '/' + key + '-' + width + '-' + id + '.png'});
        }
    }
};

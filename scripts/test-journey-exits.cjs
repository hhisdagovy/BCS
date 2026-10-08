// Verify user-visible selection, alert delivery, right-index contact and compact layouts.
const puppeteer = require(process.env.BCS_PUPPETEER_PATH || 'puppeteer-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BCS_PREVIEW_URL || 'http://127.0.0.1:8160/';
const out = require('node:path').resolve(process.env.BCS_JOURNEY_REVIEW_DIR || 'artifacts/journey-exits');
const cases = JSON.parse(fs.readFileSync('assets/animations/signal-journey/exit-stories.json')).cases;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
    const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    let checks = 0;
    const check = (value, message) => { assert.ok(value, message); checks++; };
    const errors = [], warnings = [];
    try {
        fs.mkdirSync(out, { recursive: true });
        const page = await browser.newPage();
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => { if (m.type() === 'warning') warnings.push(m.text()); });
        await page.setViewport({ width: 1440, height: 1000 });
        await page.goto(base, { waitUntil: 'domcontentloaded' });
        await wait(1500);
        await page.$eval('#signal-journey', e => e.scrollIntoView());
        await page.waitForSelector('#signal-journey-frame[data-story-ready]');
        await page.click('#journey-tab-targets');
        await page.waitForFunction(()=>document.getElementById('signal-journey-frame').dataset.storyReady==='targets');
        const getFrame = () => page.frames().find(f => f.url().includes('/animations/signal-journey/'));
        let frame = getFrame();
        const seek = t => frame.evaluate(t => { tl.pause().seek(t, false); }, t);
        const alpha = id => frame.evaluate(id => Number(getComputedStyle(document.getElementById(id)).opacity), id);
        for (const [start, x, y] of [[10.6,149,335],[13.65,228,251],[16.2,157,480],[47.15,149,335],[49.85,228,251],[52,157,480]]) {
            await seek(start + .46);
            const contact = await frame.evaluate(({x,y}) => {
                const finger = document.getElementById('right-index-contact');
                const point = new DOMPoint(138,389).matrixTransform(finger.getScreenCTM());
                const target = new DOMPoint(x,y).matrixTransform(document.getElementById('photo-screen').getScreenCTM());
                return {distance:Math.hypot(point.x-target.x,point.y-target.y), hand:document.getElementById('tap-hand').dataset.hand};
            }, {x,y});
            check(contact.hand === 'right' && contact.distance < .1, 'Right index misses button at ' + start);
            check(await alpha('grip') === 1 && await alpha('tap-hand') === 1, 'Support or index hand disappears at tap ' + start);
        }
        await seek(10.4);
        check(await alpha('grip') === 1, 'Support grip does not lift with the phone');
        check(await frame.$eval('#grip',e=>e.dataset.hand==='left'&&e.dataset.style==='photographic'),'Approved left holding artwork missing');
        check(await frame.$eval('#tap-hand',e=>e.dataset.hand==='right'&&e.dataset.style==='photographic'),'Approved right tapping artwork missing');
        const artwork=await frame.evaluate(()=>{
            const hold=document.getElementById('holding-art'),tap=document.getElementById('tapping-art');
            const h=hold.transform.baseVal.consolidate().matrix,r=tap.transform.baseVal.consolidate().matrix;
            return {uniform:h.a===h.d&&h.b===0&&h.c===0&&r.a===r.d&&r.b===0&&r.c===0,
              images:[...document.querySelectorAll('#grip image,#tap-hand image')].map(e=>e.getAttribute('href')),
              layered:document.getElementById('phone').children[2].id==='grip'&&document.getElementById('phone').children[3].id==='photo-screen'};
        });
        check(artwork.uniform,'Photographic anatomy is skewed or stretched');
        check(artwork.images.join(',')==='motion/holding.png,motion/tapping.png','Approved artwork was replaced');
        check(artwork.layered,'Coded screen layer is not above blank photographic glass');

        check(await frame.$eval('#left-approach image',e=>e.getAttribute('href')==='motion/releasing.png'&&!e.hasAttribute('mask')),'Release still uses a phone-shaped cutout');
        const palm=await frame.evaluate(async()=>{const im=new Image();im.src='motion/releasing.png';await im.decode();const c=document.createElement('canvas');c.width=1536;c.height=1024;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);return [[700,450],[800,500],[680,600]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3]);});
        check(palm.every(a=>a>200),'Release palm contains a transparent gap');
        for(const t of [0,8,21,44.8,55.9]){
            await seek(t);
            check(await alpha('grip')===0&&await alpha('left-approach')===0,'Hand remains attached to resting phone @ '+t);
            check(await frame.$eval('#resting-phone',e=>getComputedStyle(e).opacity==='1'),'Resting hardware disappeared @ '+t);
        }
        for(const t of [9.05,19.65,45.6,55.5]){
            await seek(t);check(await alpha('left-approach')>0,'Pickup/release hand is absent @ '+t);
        }
        // Contact alone misses disappearing arms between taps. Sweep the full interaction.
        let previous=null;
        for(let t=10.55;t<17.6;t+=.08){
            await seek(t);
            const pose=await frame.evaluate(()=>({x:Number(gsap.getProperty('#tap-hand','x')),y:Number(gsap.getProperty('#tap-hand','y')),support:Number(gsap.getProperty('#grip','opacity')),index:Number(gsap.getProperty('#tap-hand','opacity'))}));
            check(pose.support===1&&pose.index===1,'Hand disappears between taps at '+t);
            if(previous)check(Math.hypot(pose.x-previous.x,pose.y-previous.y)<95,'Hand teleports at '+t);
            previous=pose;
        }
        for (const item of cases) {
            const group = ['initial-stop','trailing-stop'].includes(item.key) ? 'stops' : 'session';
            await page.click('#journey-tab-' + group);
            await page.waitForSelector('#signal-journey-frame[data-story-ready]');
            await page.select('#journey-example', item.key);
            await page.waitForFunction(key => document.getElementById('signal-journey-frame').getAttribute('src').includes('/'+key+'.html') && document.getElementById('signal-journey-frame').dataset.storyReady===key, {}, item.key);
            frame = getFrame();
            const meta = await frame.evaluate(() => window.__storyMeta);
            check(await frame.$eval('#photo-screen',e=>{for(let n=e;n instanceof SVGElement;n=n.parentElement)if(getComputedStyle(n).filter!=='none')return false;return true}),'Phone UI is flattened by an ancestor filter '+item.key);
            check(meta.key === item.key, 'Wrong selected example ' + item.key);
            check(await frame.$eval('#holding-art',e=>e.getAttribute('href')==='motion/holding.png'),'Photographic holding layer missing '+item.key);
            check(await frame.$eval('#tap-hand',e=>e.dataset.style==='photographic'),'Photographic tapping layer missing '+item.key);
            check(await page.$eval('#journey-example', e => e.value) === item.key, 'Selector does not match frame');
            for(const [t,x,y] of [[meta.readExit-1.69,149,335],[meta.readExit+1.01,228,251],[meta.closeOrder-.12,157,480]]) {
                await seek(t);
                const distance=await frame.evaluate(({x,y})=>{
                    const a=new DOMPoint(138,389).matrixTransform(document.getElementById('right-index-contact').getScreenCTM());
                    const b=new DOMPoint(x,y).matrixTransform(document.getElementById('photo-screen').getScreenCTM());
                    return Math.hypot(a.x-b.x,a.y-b.y);
                },{x,y});
                check(distance<.1,'Exit index misses projected screen '+item.key+' @ '+t);
            }
            await seek(12.2);
            const entry = await frame.$eval('#channel-entry', e => e.textContent);
            check(entry.includes(item.record.stock) && entry.includes('$'+item.record.strike), 'Entry is not the recorded contract');
            const ui=await frame.$eval('#channel-exit',e=>({text:[...e.querySelectorAll('text')].map(e=>e.textContent).join(' '),crest:e.querySelector('image').getAttribute('href'),chart:e.querySelector('use').getAttribute('href')}));
            check(ui.text.includes(item.record.stock+' | BCS')&&ui.text.includes(item.record.exit_reason),'Native alert reason differs from record '+item.key);
            check(ui.text.includes('Current Price: $'+Number(item.record.exit_price).toFixed(2)),'Native current price differs from record '+item.key);
            check(ui.crest==='crest.webp'&&ui.chart==='#exit-plot','Actual crest or recorded chart attachment missing '+item.key);
            await seek(meta.exitStart + 5.6);
            check(await alpha('notification-exit') === 1, 'Exit does not reach phone ' + item.key);
            check((await frame.$eval('#notification-exit', e => e.textContent)).includes(item.short), 'Exit reason missing on phone ' + item.key);
            const tint=await frame.$eval('#notification-exit .green',e=>getComputedStyle(e).fill);check(tint===(['initial-stop','continuation'].includes(item.key)?'rgb(199, 131, 124)':'rgb(226, 207, 181)'),'Exit alert tint does not match its reason '+item.key);
            await seek(meta.readExit - .6);
            check(await alpha('channel-exit') === 1, 'Exit channel unreadable ' + item.key);
            await seek(meta.closeOrder + .9);
            check(await alpha('close-confirm') === 1, 'Client close missing ' + item.key);
            check(await frame.$eval('#watch-card', e => e.textContent.includes('RECORDED UNDERLYING')), 'Recorded candle source label missing');
            if (item.key === 'trailing-stop' || item.key === 'spy-eod') {
                for (const [time,id] of [[27.2,'notification-tp1'],[34.8,'notification-tp2']]) {
                    await seek(time);check(await alpha(id) === 1, 'Recorded TP alert missing ' + item.key);
                    const marker=id.endsWith('tp1')?'exit-tp1':'exit-tp2';check(await alpha(marker)===1,'TP chart marker missing '+item.key);
                    const prefix=id.endsWith('tp1')?'tp1':'tp2';const notice=await frame.$eval('#'+id,e=>e.textContent);check(notice.includes('$'+Number(item.record[prefix+'_price']).toFixed(2)),'TP price does not match record '+item.key);
                }
            }
            await seek(meta.exitStart+.1);
            const candles=await frame.$$eval('[id^="exit-candle-"]',els=>els.map(e=>({opacity:Number(getComputedStyle(e).opacity),open:Number(e.dataset.open),high:Number(e.dataset.high),low:Number(e.dataset.low),close:Number(e.dataset.close)})));
            check(candles.length>15&&candles.every(b=>b.opacity===1&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close)),'Recorded candles missing or invalid '+item.key);
            check(await alpha('exit-exit')===1,'Recorded exit marker missing '+item.key);
            for (const [width,height] of [[390,844],[320,568],[430,932]]) {
                await page.setViewport({width,height});await wait(160);
                for (const time of [11.06,22,meta.exitStart+5.6,meta.closeOrder+.9]) {
                    await seek(time);await wait(20);
                    const fit = await frame.evaluate(() => {
                        const copy = document.querySelector('.mobile-copy').getBoundingClientRect();
                        const phone = document.querySelector('.mobile-phone').getBoundingClientRect();
                        return { bottom:copy.bottom,top:copy.top,height:document.body.offsetHeight,phone:phone.bottom,overflow:document.documentElement.scrollWidth>innerWidth };
                    });
                    check(!fit.overflow && fit.top >= 0 && fit.bottom <= fit.height + 1 && fit.phone <= fit.height + 1, 'Mobile content clipped ' + item.key + ' ' + width + ' @ ' + time + ' ' + JSON.stringify(fit));
                }
                const fit = await page.$eval('#signal-journey', e => ({height:e.offsetHeight,viewport:window.visualViewport?.height||innerHeight}));
                check(fit.height <= fit.viewport - 96 + 2, 'Section does not fit below nav ' + width);
                await page.$eval('#signal-journey', e => e.scrollIntoView());
                await seek(meta.exitStart - .2);
                if (width === 390) await page.screenshot({path:out+'/'+item.key+'-mobile.png'});
            }
            await page.setViewport({width:1440,height:1000});await wait(160);
            await page.$eval('#signal-journey', e => e.scrollIntoView());
            await seek(meta.exitStart + 5.6);
            await page.screenshot({path:out+'/'+item.key+'-desktop.png'});
        }
        // The finished story advances within its selected group without a Replay button.
        await page.click('#journey-tab-stops');await page.waitForSelector('#signal-journey-frame[data-story-ready]');frame=getFrame();
        await frame.evaluate(() => { tl.pause().seek(window.__journeyDuration-.01,false).play(); });
        await page.waitForFunction(() => document.getElementById('journey-example').value === 'trailing-stop' && document.getElementById('signal-journey-frame').dataset.storyReady === 'trailing-stop');
        check(true,'Auto advance failed');
        await page.focus('#journey-tab-stops');await page.keyboard.press('ArrowRight');await page.waitForSelector('#signal-journey-frame[data-story-ready]');
        check(await page.$eval('#journey-tab-session', e=>e.getAttribute('aria-selected')==='true'&&document.activeElement===e),'Keyboard tab selection failed');
        frame=getFrame();await seek(22);await page.evaluate(()=>scrollTo(0,0));await wait(150);
        check(await frame.evaluate(()=>tl.paused()),'Exit story ignores offscreen pause');
        await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
        for (const item of cases) {
            const group=['initial-stop','trailing-stop'].includes(item.key)?'stops':'session';
            await page.click('#journey-tab-'+group);await page.waitForSelector('#signal-journey-frame[data-story-ready]');
            await page.select('#journey-example',item.key);await page.waitForSelector('#signal-journey-frame[data-story-ready]');frame=getFrame();await wait(80);
            check(await frame.evaluate(()=>tl.paused()&&getComputedStyle(document.querySelector('.static-summary')).display==='block'&&getComputedStyle(document.querySelector('.journey-content')).opacity==='1'),'Cold static summary fails '+item.key);
        }
        check(errors.length===0,'Browser errors: '+errors.join('; '));
        check(warnings.length===0,'Browser warnings: '+warnings.join('; '));
        const report={checks,cases:cases.map(c=>c.key),mobileViewports:[[390,844],[320,568],[430,932]],errors,warnings};
        fs.writeFileSync(out+'/verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
    } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});

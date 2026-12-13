// Verify user-visible selection, alert delivery, recorded candles and compact layouts.
const puppeteer = require(process.env.BCS_PUPPETEER_PATH || 'puppeteer-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BCS_PREVIEW_URL || 'http://127.0.0.1:8160/';
const out = require('node:path').resolve(process.env.BCS_JOURNEY_REVIEW_DIR || 'artifacts/journey-exits');
const cases = JSON.parse(fs.readFileSync('assets/animations/signal-journey/exit-stories.json')).cases;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
    const browser = await puppeteer.launch({ executablePath: process.env.BCS_CHROME_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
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
        for (const item of cases) {
            const group = ['initial-stop','trailing-stop'].includes(item.key) ? 'stops' : 'session';
            await page.click('#journey-tab-' + group);
            await page.waitForSelector('#signal-journey-frame[data-story-ready]');
            await page.select('#journey-example',item.key);
            await page.waitForFunction(key=>document.querySelector('#signal-journey-frame').dataset.storyReady===key,{},item.key);
            frame=getFrame();
            const r=item.record;
            const money=value=>'$'+Number(value).toFixed(2);
            check(await page.$eval('#journey-example',e=>e.value)===item.key,'Selector mismatch');
            const cues=await frame.evaluate(()=>JSON.parse(document.body.dataset.cues).slice(1));
            const levels=['tp1','tp2'].filter(id=>r[id+'_at']).concat('exit');
            check(cues.length===levels.length,'Unrecorded milestone '+item.key);
            await seek(2);
            const notice=await frame.$eval('#notification-entry',e=>e.textContent);
            check(notice.includes(r.stock+' | BCS')&&notice.includes(money(r.price)),'Incorrect entry alert');
            await seek(5);
            const entry=await frame.$eval('#entry',e=>e.textContent);
            check(entry.includes('$'+r.strike)&&entry.includes(money(r.price)),'Incorrect entry contract');
            for (const [i,id] of levels.entries()) {
                const [at]=cues[i];
                await seek(at+.8);
                const data=await frame.evaluate(id=>{
                    const g=document.getElementById(id);
                    return {text:[...g.querySelectorAll('.caption text')].map(t=>t.textContent).join('\n'),stamp:g.querySelector('.message-time').textContent,visible:g.querySelector('.caption').getBoundingClientRect().bottom<=innerHeight+1&&getComputedStyle(g).opacity==='1',
                        bars:[...g.querySelectorAll('[data-last]')].filter(e=>+getComputedStyle(e).opacity===1).map(e=>+e.dataset.last)};
                },id);
                const ts=id==='exit'?r.closed_at:r[id+'_at'];
                const stamp=new Date(ts).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
                check(data.stamp===stamp,'Wrong event time '+item.key);
                check(data.visible&&data.text.includes(money(r[id+'_price'])),'Update price mismatch '+item.key);
                check(data.text.includes(id==='exit'?({'Initial Stop Hit':'Initial stop','Trailing Stop Hit':'Trailing stop','Thursday Force Close':'Thursday close','SPY End Of Day Close':'Session close'})[r.exit_reason]:id.toUpperCase()),'Incorrect reason '+item.key+' '+data.text);
                check(data.bars.length>0&&data.bars.every(last=>last+60000<=Date.parse(ts)),'Lookahead in '+item.key);
            }
            for (const [width,height] of [[390,844],[320,568],[430,932],[1440,1000]]) {
                await page.setViewport({width,height});await wait(180);
                await page.$eval('#signal-journey',e=>e.scrollIntoView());
                await require('./check-journey-frame.cjs')(page,frame,r,check,out,width);
                const fit=await page.$eval('#signal-journey',e=>e.querySelector("iframe").offsetHeight<=e.offsetHeight&&document.documentElement.scrollWidth<=innerWidth);
                check(fit,'Section overflow '+item.key+' '+width);
                for(const time of [2,7.5,14.4,cues.at(-1)[0]+1]){
                    await seek(time);
                    const visible=await frame.evaluate(()=>{
                        const box=document.querySelector('#device-front > rect[width="310"]').getBoundingClientRect();
                        const home=document.querySelector('#home-indicator').getBoundingClientRect();
                        const text=[...document.querySelectorAll('#notification-entry text,.caption text')];
                        return box.left>0&&box.top>0&&box.right<innerWidth&&box.bottom<innerHeight&&home.bottom<box.bottom&&home.top>box.top+.94*box.height&&text.every(t=>t.getBBox().x+t.getBBox().width<=284);
                    });
                    check(visible,'Text or phone clipped '+item.key+' '+width+' '+time);
                }
                if(width===390)await page.screenshot({path:out+'/'+item.key+'-mobile.png'});
            }
        }
        // The finished story advances within its selected group without a Replay button.
        await page.click('#journey-tab-stops');await page.waitForSelector('#signal-journey-frame[data-story-ready]');frame=getFrame();
        await frame.evaluate(() => { tl.pause().seek(window.__journeyDuration-.01,false).play(); });
        await page.waitForFunction(() => document.getElementById('journey-example').value === 'trailing-stop' && document.getElementById('signal-journey-frame').dataset.storyReady === 'trailing-stop');
        check(true,'Auto advance failed');
        await page.focus('#journey-tab-stops');await page.keyboard.press('ArrowRight');await page.waitForSelector('#signal-journey-frame[data-story-ready]');
        check(await page.$eval('#journey-tab-session', e=>e.getAttribute('aria-selected')==='true'&&document.activeElement===e),'Keyboard tab selection failed');
        frame=getFrame();await seek(9);await page.evaluate(()=>scrollTo(0,0));await wait(150);
        check(await frame.evaluate(()=>tl.paused()),'Exit story ignores offscreen pause');
        await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
        for (const item of cases) {
            const group=['initial-stop','trailing-stop'].includes(item.key)?'stops':'session';
            await page.click('#journey-tab-'+group);await page.waitForSelector('#signal-journey-frame[data-story-ready]');
            await page.select('#journey-example',item.key);await page.waitForSelector('#signal-journey-frame[data-story-ready]');frame=getFrame();await wait(80);
            check(await frame.evaluate(()=>tl.paused()&&getComputedStyle(document.querySelector('.static-summary')).display==='block'&&getComputedStyle(document.querySelector('.static-summary')).opacity==='1'),'Cold static summary fails '+item.key);
        }
        check(errors.length===0,'Browser errors: '+errors.join('; '));
        check(warnings.length===0,'Browser warnings: '+warnings.join('; '));
        const report={checks,cases:cases.map(c=>c.key),mobileViewports:[[390,844],[320,568],[430,932]],errors,warnings};
        fs.writeFileSync(out+'/verification-exits.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
    } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});

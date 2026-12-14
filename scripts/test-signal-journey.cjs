const puppeteer=require(process.env.BCS_PUPPETEER_PATH||'puppeteer-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.BCS_PREVIEW_URL||'http://127.0.0.1:8160/';
const out=require('node:path').resolve(process.env.BCS_JOURNEY_REVIEW_DIR||'artifacts/signal-journey');fs.mkdirSync(out,{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.BCS_CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let checks=0;const check=(value,message)=>{assert.ok(value,message);checks++};
 try{
  const page=await browser.newPage();const errors=[],warnings=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='warning')warnings.push(m.text())});
  await page.setViewport({width:1440,height:500});
  await page.evaluateOnNewDocument(()=>{window.__journeyCLS=0;new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__journeyCLS+=e.value}).observe({type:'layout-shift',buffered:true})});
  await page.goto(base,{waitUntil:'domcontentloaded'});await wait(1200);
  check(await page.$eval('#signal-journey-frame',e=>!e.hasAttribute('src') || e.getBoundingClientRect().top <= innerHeight + 350),'Animation eagerly loads outside preload margin');
  check(await page.evaluate(()=>!window.gsap&&!window.__timelines),'Story globals escaped into homepage');
  const sectionOrder=await page.evaluate(()=>{const a=document.getElementById('tapeHero'),b=document.getElementById('signal-journey'),c=document.getElementById('numbers');return Boolean(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING)&&Boolean(b.compareDocumentPosition(c)&Node.DOCUMENT_POSITION_FOLLOWING)});
  check(sectionOrder,'Journey placement differs from approved plan');
  await page.setViewport({width:1440,height:1000});
  await page.waitForSelector('.journey-ready');
  check(await page.$eval('#signal-journey-frame', f => f.loading !== 'lazy' && scrollY === 0 &&
    f.contentDocument.getElementById('order-open').style.display === 'none'),
    'Prepare the phone before scrolling, with inactive screens out of layout');
  const poses = await page.evaluate(async () => {
    const plane = document.querySelector('.telegram-flight svg');
    const transforms = new Set();
    const observer = new MutationObserver(() => transforms.add(plane.style.transform));
    observer.observe(plane, { attributes: true, attributeFilter: ['style'] });
    scrollTo({top: 100, behavior: 'instant'});
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
    observer.disconnect();
    return transforms.size;
  });
  check(poses > 1, 'One wheel step must have intermediate flight positions');
  await page.$eval('#signal-journey',e=>e.scrollIntoView({block:'start'}));
  await page.waitForSelector('.signal-journey-head.plane-landed');
  check(await page.$eval('#tapeHero', e => getComputedStyle(e).opacity === '0'),
    'A covered opening must stop painting');
  await page.waitForSelector('.journey-ready');await page.click('#journey-tab-targets');await page.waitForFunction(()=>document.getElementById('signal-journey-frame').dataset.storyReady==='targets');const frame=page.frames().find(f=>f.url().includes('/animations/signal-journey/'));
  await frame.waitForFunction(()=>!!window.__timelines?.journey);await wait(350);
  check(await frame.evaluate(()=>!tl.paused()&&tl.time()>0),'Viewport did not start playback');
  const seek=async t=>frame.evaluate(t=>{tl.pause().seek(t,false)},t);
  await page.click('#journey-pause');await wait(90);
  check(await frame.evaluate(()=>tl.paused()),'Pause did not stop the replay');
  for (const index of [5, 1, 3, 0]) {
   await page.click('.journey-steps li:nth-child(' + (index + 1) + ') button');
   await page.waitForFunction(i=>document.querySelector('.journey-steps').dataset.stage===String(i),{},index);
   check(await frame.evaluate(()=>tl.paused()), 'Seek resumed paused playback');
  }
  await page.click('#journey-pause');await wait(90);
  check(await frame.evaluate(()=>!tl.paused()),'Play did not resume the replay');
  await page.click('#journey-replay');await wait(100);
  check(await frame.evaluate(()=>!tl.paused()&&tl.time()<1),'Replay failed');
  check(await frame.$eval('#notification-entry',e=>e.textContent.includes('CRM | BCS')&&e.textContent.includes('♦️ PUT MOMENTUM ♦️')),'Entry banner missing');
  check(await frame.$eval('#exit',e=>e.textContent.includes('🎯 TP3 HIT | (+93.1%) 🎯')&&e.textContent.includes('$172.67')),'Recorded close missing');
  check(!await frame.$('#broker-buy,#broker-close,#tap-hand,#pipeline,#signal-packet,.phone-closeup'),'Legacy scene returned');
  for(const width of [1440,1024,768,390,320]){
   await page.setViewport({width,height:width===320?568:width===390?844:1000});await wait(200);
   await page.$eval('#signal-journey',e=>e.scrollIntoView());
   check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Homepage overflow '+width);
   check(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Frame overflow '+width);
   if (width === 390) {
    await page.select('.journey-jump', '4');
    await page.waitForFunction(()=>document.querySelector('.journey-steps').dataset.stage==='4');
    check(await frame.evaluate(()=>getComputedStyle(el('banner-exit')).opacity==='1'),'Mobile stage jump failed');
   }
   const row = require('../assets/animations/signal-journey/crm-tp3.json').row;
   await require('./check-journey-frame.cjs')(page,frame,row,check,out,width);
   const height=await frame.evaluate(()=>document.body.getBoundingClientRect().height);
   check(await page.$eval('#signal-journey-frame',(e,h)=>Math.abs(e.clientHeight-h)<1,height),'Parent frame height mismatch '+width);
  }
  check(await frame.evaluate(()=>['open','close'].every(k=>document.getElementById('order-'+k).textContent.includes('Simulated order'))&&!document.querySelector('form,button,input,a')),'Order illustration must stay inert');
  check(await frame.evaluate(()=>Object.keys(window.__timelines).length===1),'Multiple story clocks');
  await page.setViewport({width:1440,height:1000});await page.$eval('#signal-journey',e=>e.scrollIntoView());await frame.evaluate(()=>{tl.play()});await wait(100);check(await frame.evaluate(()=>!tl.paused()),'Playback failed');
  await page.evaluate(()=>scrollTo(0,0));await wait(150);check(await frame.evaluate(()=>tl.paused()),'Offscreen playback continues');
  check(await page.$eval('#tapeHero', e => getComputedStyle(e).opacity === '1' &&
    !e.hasAttribute('data-covered')), 'Opening must return on reverse scroll');
  const frozen=await frame.evaluate(()=>tl.time());await wait(120);check(await frame.evaluate(()=>tl.time())===frozen,'Offscreen clock moves');
  await page.$eval('#signal-journey',e=>e.scrollIntoView());await wait(150);check(await frame.evaluate(()=>!tl.paused()),'Return to viewport did not resume');
  await frame.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});check(await frame.evaluate(()=>tl.paused()),'Hidden-tab pause failed');
  await frame.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});check(await frame.evaluate(()=>!tl.paused()),'Visible-tab resume failed');
  await seek(await frame.evaluate(()=>tl.duration()-.01));await frame.evaluate(()=>{tl.play()});await wait(180);check(await frame.evaluate(()=>tl.time()<1),'Automatic loop failed');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await wait(150);
  check(await frame.evaluate(()=>tl.paused()),'Reduced motion still plays');
  check(await frame.evaluate(()=>getComputedStyle(document.querySelector('.static-summary')).display==='block'),'Static summary missing');
  check(await frame.evaluate(()=>document.querySelector('.static-summary').textContent.includes('TP1')&&document.querySelector('.static-summary').textContent.includes('TP2')&&document.querySelector('.static-summary').textContent.includes('TP3')),'Incomplete static journey');
  check(await frame.evaluate(()=>['Buy to open','Sell to close','$385','$743','Position closed'].every(t=>document.querySelector('.static-summary').textContent.includes(t))),'Static order transcript incomplete');
  check(!await frame.$('#journey-toggle'),'Removed control returned in reduced motion');
  const coldReducedPage=await browser.newPage();await coldReducedPage.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await coldReducedPage.goto(base+'assets/animations/signal-journey/',{waitUntil:'domcontentloaded'});await coldReducedPage.waitForFunction(()=>!!window.__timelines?.journey);
  check(await coldReducedPage.evaluate(()=>getComputedStyle(document.querySelector('.static-summary')).opacity==='1'),'Cold reduced-motion summary is transparent');
  check(await coldReducedPage.evaluate(()=>tl.paused()&&getComputedStyle(document.querySelector('.journey-stage')).display==='none'&&document.querySelector('.static-summary').getBoundingClientRect().height>0),'Cold reduced-motion story does not show static summary');
  await coldReducedPage.close();
  check(await page.evaluate(()=>!document.body.textContent.includes('ANIMATION PREVIEW')),'Draft label leaked');
  check(await frame.evaluate(()=>!document.body.textContent.includes('ANIMATION PREVIEW')),'Draft/replay chrome leaked');
  // Neither comparison view should move the journey below it.
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  for(const width of [1440,1280,390,320]){
    await page.setViewport({width,height:1000});
    const stable=await page.evaluate(()=>{
      const top=()=>document.getElementById('signal-journey').offsetTop;
      const initial=top();
      const center=selector=>{
        const rect=document.querySelector(selector).getBoundingClientRect();
        return rect.left+rect.width/2;
      };
      if(Math.abs(center('.opening-tools')-center('.opening-switch'))>1) return false;
      if(document.querySelector('.opening-play,.opening-context')) return false;
      const name=document.querySelector('.nav-brand-line-1');
      if(innerWidth>768 && name.offsetHeight>parseFloat(getComputedStyle(name).lineHeight)+1) return false;
      const buttons=[...document.querySelectorAll('.opening-switch button')];
      return buttons.length===2 && buttons.every(button=>{
        button.click();
        const pane=document.getElementById(button.getAttribute('aria-controls'));
        return !pane.hidden && top()===initial && document.documentElement.scrollWidth===innerWidth;
      });
    });
    check(stable,'Check wordmark, comparison controls and journey position at '+width);
  }
  const stats=await page.evaluate(async()=>{const {getSupabase}=await import('/src/lib/supabase-browser.js');const client=await getSupabase();const {data,error}=await client.rpc('bcs_signals_marketing_stats');return {ok:!error,rendered:document.getElementById('numHero').textContent,hasData:!!data,cls:window.__journeyCLS}});
  check(stats.ok&&stats.hasData&&stats.rendered!=='0','Existing public homepage data failed');
  check(errors.length===0,'Browser errors: '+errors.join('; '));check(warnings.length===0,'Browser warnings: '+warnings.join('; '));
  const files=['assets/logos/CRM.svg','assets/animations/signal-journey/journey.css','assets/animations/signal-journey/index.html','assets/animations/signal-journey/journey-player.js','assets/animations/signal-journey/gsap.min.js','assets/animations/signal-journey/crest.webp','assets/js/pages/index-journey.js'];const payload=files.reduce((sum,f)=>sum+fs.statSync(f).size,0);
  check(payload<210000,'Runtime assets unexpectedly large');
  const report={checks,viewports:[1440,1024,768,390,320],publicData:stats,rawRuntimeBytes:payload,errors,warnings,base};fs.writeFileSync(out+'/verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

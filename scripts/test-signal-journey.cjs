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
  check(await page.$eval('#signal-journey-frame',e=>!e.hasAttribute('src')),'Animation eagerly loads outside preload margin');
  check(await page.evaluate(()=>!window.gsap&&!window.__timelines),'Story globals escaped into homepage');
  const sectionOrder=await page.evaluate(()=>{const a=document.getElementById('tapeHero'),b=document.getElementById('signal-journey'),c=document.querySelector('.closed-tape-section');return Boolean(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING)&&Boolean(b.compareDocumentPosition(c)&Node.DOCUMENT_POSITION_FOLLOWING)});
  check(sectionOrder,'Journey placement differs from approved plan');
  await page.setViewport({width:1440,height:1000});await page.$eval('#signal-journey',e=>e.scrollIntoView({block:'start'}));
  await page.waitForSelector('.journey-ready');await page.click('#journey-tab-targets');await page.waitForFunction(()=>document.getElementById('signal-journey-frame').dataset.storyReady==='targets');const frame=page.frames().find(f=>f.url().includes('/animations/signal-journey/'));
  await frame.waitForFunction(()=>!!window.__timelines?.journey);await wait(350);
  check(await frame.evaluate(()=>!tl.paused()&&tl.time()>0),'Viewport did not start playback');
  const seek=async t=>frame.evaluate(t=>{tl.pause().seek(t,false)},t);
  await page.click('#journey-pause');await wait(90);
  check(await frame.evaluate(()=>tl.paused()),'Pause did not stop the replay');
  await page.click('#journey-pause');await wait(90);
  check(await frame.evaluate(()=>!tl.paused()),'Play did not resume the replay');
  check(await frame.$eval('#notification-entry',e=>e.textContent.includes('CRM | BCS')&&e.textContent.includes('♦️ PUT MOMENTUM ♦️')),'Entry banner missing');
  check(await frame.$eval('#exit',e=>e.textContent.includes('TP3 HIT')&&e.textContent.includes('Stock Price: $172.67')),'Recorded close missing');
  check(!await frame.$('#broker-buy,#broker-close,#tap-hand,#pipeline,#signal-packet,.phone-closeup'),'Legacy scene returned');
  for(const width of [1440,1024,768,390,320]){
   await page.setViewport({width,height:width===320?568:width===390?844:1000});await wait(200);
   await page.$eval('#signal-journey',e=>e.scrollIntoView());
   check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Homepage overflow '+width);
   check(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Frame overflow '+width);
   const samples=[5,6,9,12.56,13.75,14.2,14.4,14.6,16.5,18.5,20,22.5,24.5,26,27.35,29.5,33.5,37.5,41,45.5,49.5,52,54,56];
   for(const time of samples){
    await seek(time - 5);
    const shot=await frame.evaluate(()=>{
     const get=id=>document.getElementById(id);
     const phone=get('device-front');
     const bounds=phone.querySelector('rect[width="310"]').getBoundingClientRect();
     const home=get('home-indicator').getBoundingClientRect();
     const visible=e=>{
      for(let el=e;el;el=el.parentElement)if(+getComputedStyle(el).opacity<.95)return false;
      return true;
     };
     const shown=[phone,...phone.querySelectorAll('[id]')].filter(visible).map(e=>e.id);
     const current=[...document.querySelectorAll('#thread>g')].findLast(e=>+getComputedStyle(e).opacity===1);
     const lines=[...current.querySelectorAll('.caption text')];
     const header=document.querySelector('#channel > rect:last-of-type').getBoundingClientRect();
     const matrix=get('channel').getCTM();
     const identity=phone.getCTM().inverse().multiply(matrix);
     const app=get('order-open'), close=get('order-close');
     const broker=visible(close)?close:app;
     const labels=[...broker.querySelectorAll('text')].filter(visible);
     const outside=labels.filter(e=>{
       const {x,y,width,height}=e.getBBox();
       const box=phone.getCTM().inverse().multiply(e.getCTM());
       return box.a*x+box.e<10 || box.a*(x+width)+box.e>300 || box.d*(y+height)+box.f>644;
     }).map(e=>e.textContent);
     const ticket=broker.id==='order-open'?'open':'close';
     const state=['status','summary','ticket','position','pick','search'].map(k=>get(k+'-'+ticket)||get(k)).find(e=>e&&visible(e));
     return {
      shown, outside, active:state?.id,
      text:state&&[...state.querySelectorAll('text')].filter(visible).map(e=>e.textContent),
      caption:lines.map(e=>e.textContent).join('\n'),step:current.id,
      time:current.querySelector('.message-time').textContent,
      rows:current.querySelectorAll('rect[fill="#165236"]').length,
      centered:Math.abs(identity.e)<.1&&Math.abs(identity.a-1)<.001,
      fits:current.querySelector("image").getBoundingClientRect().top>=header.bottom &&
        current.querySelector(".message-time").getBoundingClientRect().bottom<home.top &&
        lines.filter(e=>e.textContent).every(e=>{
         const rect=e.getBoundingClientRect();
         return rect.top>=header.bottom-.5 && rect.bottom<=innerHeight+1 &&
           e.getBBox().x+e.getBBox().width<248 &&
           getComputedStyle(e).fontWeight===(e===lines[0] || (current.id==='exit'&&e===lines[2]) ? '700':'400');
        }),
      count:document.querySelectorAll('#device-front').length,
      surfaces:document.querySelectorAll('svg, use:not([href="#plot-entry"]), canvas, video, image:not([href="crest.webp"]):not([href="../../logos/CRM.svg"])').length,
      engine:!!get('engine'),
      fixed:bounds.left>=2 && bounds.right<=innerWidth-2 && bounds.top>0 && bounds.bottom<innerHeight && home.bottom<bounds.bottom && home.top>bounds.top+bounds.height*.94,
      resting:phone.getCTM().b<-.01,
      candles:current.querySelectorAll('[data-last]').length
     };
    });
    const has=id=>shot.shown.includes(id);
    const at=' at '+time+' / '+width;
    check(shot.surfaces===1&&shot.count===1&&shot.fixed,'Chassis clipped or duplicated'+at);
    check(!shot.engine&&has('device-front'),'Scene visibility'+at);
    check(shot.resting===(time===29.5||time===33.5),'Unexpected phone motion'+at);
    if(time===6)check(has('notification-entry'),'Entry notice missing');
    if(time===37.5)check(has('notification-exit')&&has('morning'),'Next-day handoff missing');
    const post={
     9:['entry',60,0,'10:30 AM','♦️ PUT MOMENTUM ♦️','178.72','3.85'],
     29.5:['tp1',20,1,'12:10 PM','🎯 TP1 HIT | (+15.6%) 🎯','177.16','4.45'],
     33.5:['tp2',46,2,'2:20 PM','🎯 TP2 HIT | (+50.6%) 🎯','175.59','5.80'],
     41:['exit',70,3,'9:50 AM','💸 POSITION CLOSED 💸\n\n🎯 TP3 HIT | (+93.1%) 🎯','172.67','7.43']
    }[time];
    if(post){
     const [step,bars,rows,stamp,title,stock,mark]=post;
     check(has('channel')&&shot.centered&&shot.fits,'Telegram clipped or off center'+at);
     check(shot.step===step&&shot.candles===bars&&shot.rows===rows&&shot.time===stamp,'Chart/time mismatch'+at);
     check(shot.caption===title+'\n\nStock Price: $'+stock+'\n\nStock: CRM\nStrike: $180\nExp: Dec 11\nPremium: $'+mark+'\n\nBlue Chip Signals','Post differs'+at);
    }
    if([13.75,14.2,14.4,14.6].includes(time)){
     check(has('letters')&&has('letter-C')&&has('letter-M')===(time>=14.2)&&has('result')===(time>=14.4),'Typed search'+at);
    }
    if(time===16.5)check(has('pick')&&!has('letters')&&shot.text.includes('CRM $180 Put')&&shot.text.includes('Dec 11, 2026'),'Selection mismatch');
    if(time===45.5)check(has('position')&&shot.text.includes('1 contract')&&shot.text.includes('Your simulated position is still open.'),'Signal closed the order');
    const phase={20:'ticket',22.5:'summary',24.5:'pending',26:'filled',49.5:'ticket',52:'summary',54:'pending',56:'filled'}[time];
    if(phase){
     const closing=time>40;
     const id=closing?'close':'open',side=closing?'Sell to Close':'Buy to Open';
     const limit=closing?'$7.43':'$3.85',amount=closing?'$743':'$385',flow=closing?'credit':'debit';
     check(has('order-'+id)&&has(phase+'-'+id)&&shot.outside.length===0,'Missing or clipped broker state '+shot.outside+at);
     check(shot.text.includes('CRM $180 Put')&&shot.text.includes('Dec 11, 2026'),'Contract changed'+at);
     if(phase==='ticket'||phase==='summary'){
      check(shot.text.includes(side)&&shot.text.includes(limit)&&shot.text.includes(amount)&&shot.text.includes('Estimated '+flow),'Wrong limit or amount'+at);
      check(shot.text.includes(phase==='ticket'?'1':'1 contract')&&has('digits')===(phase==='ticket'),'Quantity/keypad'+at);
     }else{
      check(shot.text.includes(side+' · 1 at '+limit),'Wrong submitted order'+at);
      check(has('pending-'+id)!==has('filled-'+id),'Pending and fill conflated'+at);
      if(phase==='filled')check(shot.text.includes(amount+' '+flow+' before fees')&&shot.text.includes(closing?'Position closed · 0 contracts':'Position open · 1 contract'),'Wrong simulated position'+at);
     }
    }
   }
   const height=await frame.evaluate(()=>document.body.getBoundingClientRect().height);
   check(await page.$eval('#signal-journey-frame',(e,h)=>Math.abs(e.clientHeight-h)<1,height),'Parent frame height mismatch '+width);
  }
  check(await frame.evaluate(()=>['open','close'].every(k=>document.getElementById('order-'+k).textContent.includes('Simulated order'))&&!document.querySelector('form,button,input,a')),'Order illustration must stay inert');
  check(await frame.evaluate(()=>Object.keys(window.__timelines).length===1),'Multiple story clocks');
  await page.setViewport({width:1440,height:1000});await page.$eval('#signal-journey',e=>e.scrollIntoView());await frame.evaluate(()=>tl.play());await wait(100);check(await frame.evaluate(()=>!tl.paused()),'Playback failed');
  await page.evaluate(()=>scrollTo(0,0));await wait(150);check(await frame.evaluate(()=>tl.paused()),'Offscreen playback continues');
  const frozen=await frame.evaluate(()=>tl.time());await wait(120);check(await frame.evaluate(()=>tl.time())===frozen,'Offscreen clock moves');
  await page.$eval('#signal-journey',e=>e.scrollIntoView());await wait(150);check(await frame.evaluate(()=>!tl.paused()),'Return to viewport did not resume');
  await frame.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});check(await frame.evaluate(()=>tl.paused()),'Hidden-tab pause failed');
  await frame.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});check(await frame.evaluate(()=>!tl.paused()),'Visible-tab resume failed');
  await seek(await frame.evaluate(()=>tl.duration()-.01));await frame.evaluate(()=>{tl.play()});await wait(180);check(await frame.evaluate(()=>tl.time()<1),'Automatic loop failed');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await wait(150);
  check(await frame.evaluate(()=>tl.paused()),'Reduced motion still plays');
  check(await frame.evaluate(()=>getComputedStyle(document.querySelector('.static-summary')).display==='block'),'Static summary missing');
  check(await frame.evaluate(()=>document.querySelector('.static-summary').textContent.includes('TP1')&&document.querySelector('.static-summary').textContent.includes('TP2')&&document.querySelector('.static-summary').textContent.includes('TP3')),'Incomplete static journey');
  check(await frame.evaluate(()=>['Buy to Open','Sell to Close','$385 debit','$743 credit','No contracts remain'].every(t=>document.querySelector('.static-summary').textContent.includes(t))),'Static order transcript incomplete');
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
  for(const width of [1440,390,320]){
    await page.setViewport({width,height:1000});
    const stable=await page.evaluate(()=>{
      const top=()=>document.getElementById('signal-journey').offsetTop;
      const initial=top();
      const buttons=[...document.querySelectorAll('.opening-switch button')];
      return buttons.length===2 && buttons.every(button=>{
        button.click();
        const pane=document.getElementById(button.getAttribute('aria-controls'));
        return !pane.hidden && top()===initial && document.documentElement.scrollWidth===innerWidth;
      });
    });
    check(stable,'Comparison shifted the journey at '+width);
  }
  const stats=await page.evaluate(async()=>{const {getSupabase}=await import('/src/lib/supabase-browser.js');const client=await getSupabase();const {data,error}=await client.rpc('bcs_signals_marketing_stats');return {ok:!error,rendered:document.getElementById('numHero').textContent,hasData:!!data,cls:window.__journeyCLS}});
  check(stats.ok&&stats.hasData&&stats.rendered!=='0','Existing public homepage data failed');
  check(errors.length===0,'Browser errors: '+errors.join('; '));check(warnings.length===0,'Browser warnings: '+warnings.join('; '));
  const files=['assets/logos/CRM.svg','assets/animations/signal-journey/index.html','assets/animations/signal-journey/journey-player.js','assets/animations/signal-journey/gsap.min.js','assets/animations/signal-journey/crest.webp','assets/js/pages/index-journey.js'];const payload=files.reduce((sum,f)=>sum+fs.statSync(f).size,0);
  check(payload<210000,'Runtime assets unexpectedly large');
  const report={checks,viewports:[1440,1024,768,390,320],publicData:stats,rawRuntimeBytes:payload,errors,warnings,base};fs.writeFileSync(out+'/verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

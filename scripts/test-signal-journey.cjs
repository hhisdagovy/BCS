const puppeteer=require(process.env.BCS_PUPPETEER_PATH||'puppeteer-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const base=process.env.BCS_PREVIEW_URL||'http://127.0.0.1:8160/';
const out=require('node:path').resolve(process.env.BCS_JOURNEY_REVIEW_DIR||'artifacts/signal-journey');fs.mkdirSync(out,{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await puppeteer.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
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
  check(await frame.$eval('#photo-screen',e=>{for(let n=e;n instanceof SVGElement;n=n.parentElement)if(getComputedStyle(n).filter!=='none')return false;return true}),'Phone screen has a rasterizing ancestor filter');
  check(await frame.$eval('#channel-exit',e=>e.textContent.includes('TP3 Final Target')&&e.textContent.includes('Current Price: $725.54')&&e.querySelector('image').getAttribute('href')==='crest.webp'&&e.querySelector('use').getAttribute('href')==='#plot'),'Native target alert facts or recorded attachment missing');
  check(!await frame.$('.journey-captions,.journey-controls,#journey-toggle'),'Marked lower strip remains');
  const seek=async t=>{await frame.evaluate(t=>{tl.pause().seek(t);},t)};
  const alpha=async id=>frame.evaluate(id=>Number(getComputedStyle(document.getElementById(id)).opacity),id);
  for(const [time,id] of [[12.2,'channel-entry'],[15.2,'broker-buy'],[17.7,'buy-confirm'],[27.95,'notification-tp1'],[35.79,'notification-tp2'],[45.25,'notification-exit'],[48.7,'channel-exit'],[51.3,'broker-close'],[53.8,'close-confirm']]){await seek(time);check(await alpha(id)===1,id+' missing');}
  for(const [name,t] of [['one',22.69923],['two',30.53299],['three',39.2]]){
   await seek(t-.02);check(await alpha('chart-hit-'+name)===0,name+' chart marker shown early');
   await seek(t+.4);check(await alpha('chart-hit-'+name)===1&&await alpha('target-'+name)===1,name+' chart/target mismatch');
  }
  for(const [name,t] of [['origin',1.5],['telegram',6.8],['origin',23.1],['telegram',26.2],['origin',31],['telegram',34],['origin',40.2],['telegram',43.5]]){
   await seek(t);const delta=await frame.evaluate(name=>{const g=document.getElementById(name),a=g.querySelector('circle').getBoundingClientRect(),b=g.querySelector('.'+name+'-ring').getBoundingClientRect();return Math.abs((a.left+a.right-b.left-b.right)/2)+Math.abs((a.top+a.bottom-b.top-b.bottom)/2)},name);check(delta<.1,name+' ring drifts');
  }
  for(const width of [1440,1024,768,390,320]){
   await page.setViewport({width,height:1000});await wait(150);await seek(35.8);
   check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Homepage overflow '+width);
   check(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Frame overflow '+width);
   const layout=await frame.evaluate(()=>{const d=document.querySelector('.desktop-scene'),mobile=document.querySelector('.mobile-scenes');return {sceneBottom:document.querySelector('.journey-stage').getBoundingClientRect().bottom,desktop:getComputedStyle(d).position==='static',mobile:getComputedStyle(mobile).display!=='none',body:document.body.getBoundingClientRect().height}});
   check(Math.abs(layout.body-layout.sceneBottom)<1,'Empty lower strip remains '+width);
   await seek(53.8);
   const centerDelta=await frame.evaluate(()=>{
    const rect=document.querySelector('#actions-exit > rect');
    if(innerWidth>=768){const a=document.querySelector('#origin > circle').getBoundingClientRect(),b=document.querySelector('#telegram > circle').getBoundingClientRect(),c=rect.getBoundingClientRect();return Math.abs((c.left+c.right)/2-(a.left+a.right+b.left+b.right)/4);}
    const copy=document.querySelector('.mobile-copy').getBoundingClientRect(),phone=document.querySelector('.mobile-phone').getBoundingClientRect();
    return copy.left>=phone.right&&copy.bottom<=document.body.offsetHeight&&copy.top>=0?0:Infinity;
   });
   check(centerDelta<1,'Exit card misses logo midpoint '+width);
   const frameWidth=await page.$eval('#signal-journey-frame',e=>e.clientWidth);
   check(layout.mobile===(frameWidth<768),'Wrong responsive scene '+width);
   check(await page.$eval('#signal-journey-frame',(e,h)=>Math.abs(e.getBoundingClientRect().height-h)<1,layout.body),'Parent frame height mismatch '+width);
   if(width===1440||width===390||width===320){await page.$eval('#signal-journey',e=>e.scrollIntoView());await page.screenshot({path:`${out}/homepage-${width}.png`});await page.$eval('#signal-journey',e=>e.scrollIntoView());const element=await page.$('#signal-journey');await element.screenshot({path:`${out}/journey-${width}.png`});}
  }
  // Reuse the source SVG through mobile viewports; there is only one timeline.
  check(await frame.evaluate(()=>Object.keys(window.__timelines).length===1),'Multiple story clocks');
  await page.setViewport({width:1440,height:1000});await page.$eval('#signal-journey',e=>e.scrollIntoView());await frame.evaluate(()=>tl.play());await wait(100);check(await frame.evaluate(()=>!tl.paused()),'Playback failed');
  await page.evaluate(()=>scrollTo(0,0));await wait(150);check(await frame.evaluate(()=>tl.paused()),'Offscreen playback continues');
  const frozen=await frame.evaluate(()=>tl.time());await wait(120);check(await frame.evaluate(()=>tl.time())===frozen,'Offscreen clock moves');
  await page.$eval('#signal-journey',e=>e.scrollIntoView());await wait(150);check(await frame.evaluate(()=>!tl.paused()),'Return to viewport did not resume');
  await frame.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});check(await frame.evaluate(()=>tl.paused()),'Hidden-tab pause failed');
  await frame.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});check(await frame.evaluate(()=>!tl.paused()),'Visible-tab resume failed');
  await seek(55.99);await frame.evaluate(()=>{tl.play()});await wait(180);check(await frame.evaluate(()=>tl.time()<1),'Automatic loop failed');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await wait(150);
  check(await frame.evaluate(()=>tl.paused()),'Reduced motion still plays');
  check(await frame.evaluate(()=>getComputedStyle(document.querySelector('.static-summary')).display==='block'),'Static summary missing');
  check(await frame.evaluate(()=>document.querySelector('.static-summary').textContent.includes('TP1')&&document.querySelector('.static-summary').textContent.includes('TP2')&&document.querySelector('.static-summary').textContent.includes('TP3')),'Incomplete static journey');
  check(!await frame.$('#journey-toggle'),'Removed control returned in reduced motion');
  const coldReducedPage=await browser.newPage();await coldReducedPage.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await coldReducedPage.goto(base+'assets/animations/signal-journey/',{waitUntil:'domcontentloaded'});await coldReducedPage.waitForFunction(()=>!!window.__timelines?.journey);
  check(await coldReducedPage.evaluate(()=>getComputedStyle(document.getElementById('journey-content')).opacity==='1'),'Cold reduced-motion summary is transparent');
  check(await coldReducedPage.evaluate(()=>tl.paused()&&getComputedStyle(document.querySelector('.journey-stage')).display==='none'&&document.querySelector('.static-summary').getBoundingClientRect().height>0),'Cold reduced-motion story does not show static summary');
  await coldReducedPage.close();
  check(await page.evaluate(()=>!document.body.textContent.includes('ANIMATION PREVIEW')),'Draft label leaked');
  check(await frame.evaluate(()=>!document.querySelector('.journey-content').textContent.includes('ANIMATION PREVIEW')),'Draft/replay chrome leaked');
  // Compare existing hero geometry with current main at both breakpoints.
  const baseline=execFileSync('git',['show','origin/main:index.html'],{encoding:'utf8'});
  const geometry=async p=>p.evaluate(()=>{const ids=['tapeHero','tapePaneClarity','tapePaneChaos','anatomyAlertCard'];return ids.map(id=>{const r=document.getElementById(id).getBoundingClientRect();return [id,r.width,r.height]})});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  const baselinePage=await browser.newPage();await baselinePage.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await baselinePage.setRequestInterception(true);baselinePage.on('request',r=>{if(r.url()===base+'?baseline=1')r.respond({status:200,contentType:'text/html',body:baseline});else r.continue()});
  for(const width of [1440,390]){await page.setViewport({width,height:1000});await baselinePage.setViewport({width,height:1000});await baselinePage.goto(base+'?baseline=1',{waitUntil:'domcontentloaded'});await wait(1000);const a=await geometry(page),b=await geometry(baselinePage);check(JSON.stringify(a)===JSON.stringify(b),'Existing comparison geometry changed '+width);}
  const stats=await page.evaluate(async()=>{const {getSupabase}=await import('/src/lib/supabase-browser.js');const client=await getSupabase();const {data,error}=await client.rpc('bcs_signals_marketing_stats');return {ok:!error,rendered:document.getElementById('numHero').textContent,hasData:!!data,cls:window.__journeyCLS}});
  check(stats.ok&&stats.hasData&&stats.rendered!=='0','Existing public homepage data failed');
  check(errors.length===0,'Browser errors: '+errors.join('; '));check(warnings.length===0,'Browser warnings: '+warnings.join('; '));
  const files=['assets/animations/signal-journey/index.html','assets/animations/signal-journey/journey-player.js','assets/animations/signal-journey/gsap.min.js','assets/animations/signal-journey/crest.webp','assets/js/pages/index-journey.js'];const payload=files.reduce((sum,f)=>sum+fs.statSync(f).size,0);
  check(payload<210000,'Runtime assets unexpectedly large');
  const report={checks,viewports:[1440,1024,768,390,320],publicData:stats,rawRuntimeBytes:payload,errors,warnings,base};fs.writeFileSync(out+'/verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

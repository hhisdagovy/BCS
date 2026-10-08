const p=require(process.env.BCS_PUPPETEER_PATH||'puppeteer-core');
const assert=require('node:assert/strict');const fs=require('node:fs');
const base=process.env.BCS_PREVIEW_URL||'http://127.0.0.1:8162/';
const out=process.env.BCS_JOURNEY_REVIEW_DIR||'/workspace/BCS-journey-review/photo-motion';fs.mkdirSync(out,{recursive:true});
(async()=>{const b=await p.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++};try{const page=await b.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
for(const [width,height] of [[1440,1000],[320,568],[390,844],[430,932]]){
 await page.setViewport({width,height});await page.goto(base,{waitUntil:'domcontentloaded'});await page.$eval('#signal-journey',e=>e.scrollIntoView());await page.waitForFunction(()=>document.getElementById('signal-journey-frame').dataset.storyReady==='motion');const f=page.frames().find(f=>f.url().includes('/signal-journey/motion.html'));await f.waitForFunction(()=>!!window.__motionTimeline);await new Promise(r=>setTimeout(r,400));
 check(await f.evaluate(()=>!tl.paused()&&tl.time()>0),'Motion did not autoplay');
 for(const [t,key] of [[4,'alert'],[6.45,'review']]){await f.evaluate(t=>{tl.pause().seek(t,false)},t);const d=await f.evaluate(key=>{const c=document.getElementById('photo-index-contact');const a=new DOMPoint(734,420).matrixTransform(c.getScreenCTM());const g=document.getElementById('device-carrier');const target=window.__motionTargets[key];const q=new DOMPoint(target.x,target.y).matrixTransform(g.getScreenCTM());const rect=document.querySelector(key==='review'?'#review-button':'.alert').getBoundingClientRect();return {distance:Math.hypot(a.x-q.x,a.y-q.y),inside:a.x>=rect.left&&a.x<=rect.right&&a.y>=rect.top&&a.y<=rect.bottom}},key);check(d.distance<.5,'Index contact drift');check(d.inside,'Index missed visible control');}
 check(await page.$eval('.journey-tabs',e=>e.scrollWidth<=e.clientWidth+1),'Mobile tabs overflow');
 check(await f.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Frame horizontal overflow');
 const h=await page.$eval('#signal-journey-frame',e=>e.getBoundingClientRect().height);if(width<768)check(h<=height-96,'Mobile frame exceeds budget');
 check(await f.evaluate(()=>document.getElementById('screen-channel').textContent.includes('25 Sep 2026')&&document.getElementById('screen-channel').textContent.includes('$14.02')),'Recorded screen facts missing');
 await f.evaluate(()=>{tl.pause().seek(2.6,false)});check(await f.evaluate(()=>Math.abs(gsap.getProperty('#device-carrier','y'))<.01),'Pickup did not settle');
 await f.evaluate(()=>{tl.pause().seek(9.5,false)});check(await f.evaluate(()=>Math.abs(gsap.getProperty('#device-carrier','y')-90)<.01),'Setdown did not settle');
 await f.evaluate(()=>{tl.pause().seek(6.45,false)});await page.screenshot({path:out+'/homepage-'+width+'.png',fullPage:false});
}
await page.click('#journey-tab-targets');await page.waitForFunction(()=>document.getElementById('signal-journey-frame').dataset.storyReady==='targets');await page.click('#journey-tab-motion');await page.waitForFunction(()=>document.getElementById('signal-journey-frame').dataset.storyReady==='motion');checks++;
await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await page.goto(base+'assets/animations/signal-journey/motion.html');check(await page.$eval('.summary',e=>getComputedStyle(e).display!=='none'),'Reduced summary hidden');check(await page.evaluate(()=>tl.paused()),'Reduced playback active');check(errors.length===0,errors.join('\n'));console.log(checks+' motion checks passed');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});

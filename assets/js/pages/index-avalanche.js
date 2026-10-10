/* Homepage comparison: an illustrative group conversation, not recorded alerts. */
(() => {
 const hero=document.getElementById('tapeHero'),scene=document.querySelector('.chaos-avalanche');
 if(!hero||!scene)return;
 const stack=scene.querySelector('.av-stack'),thread=scene.querySelector('.av-thread'),count=scene.querySelector('.av-count b'),status=scene.querySelector('.av-status'),typing=scene.querySelector('.av-typing-indicator'),typingName=scene.querySelector('.av-typing-name');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const members={
  Desk:['TD','#342431','#e3b3c8'],Alex:['AL','#213338','#9bc9cc'],Sam:['SA','#302839','#bfb0de'],Jordan:['JO','#343021','#d3c193'],Riley:['RI','#293224','#b8caa3']
 };
 const messages=[
  ['Desk','SPY CALL. Entry details coming. Watch the next update.','alert'],
  ['Alex','Which strike and expiry? Same as the last alert?','reply'],
  ['Sam','Is there a stop for SPY?','question','SPY CALL · Entry details coming.'],
  ['Desk','NVDA CALL. New setup just dropped.','alert'],
  ['Jordan','Already moving. Is it too late to take NVDA?','reply'],
  ['Riley','Wait, did anyone get the SPY contract?','question'],
  ['Desk','TSLA PUT. Watching this one now.','alert'],
  ['Jordan','TSLA or NVDA? Which one are we following?','reply'],
  ['Desk','AMZN CALL. Who is taking this?','alert'],
  ['Alex','I am still in SPY. Anyone have the exit?','question','SPY CALL · Entry details coming.'],
  ['Riley','Taking AMZN. What expiry?','reply'],
  ['Desk','META CALL. Moving to the next trade.','alert'],
  ['Sam','Can we get a SPY update first?','question'],
  ['Desk','Back to NVDA. New entry above.','alert']
 ];
 const arrivals=messages.map((_,i)=>i===0?0:1500+i*1750),resetAt=arrivals.at(-1)+5000,loopAt=resetAt+700;
 let elapsed=0,last=performance.now(),inView=true,resetting=false,completed=false,depth=0,frame=null;
 function positionThread(){thread.style.transform=reduced.matches?'translateY(0)':`translateY(-${Math.max(0,thread.offsetHeight-stack.clientHeight)}px)`;}
 function addMessage(index){
  const [name,body,kind,quote]=messages[index],[initials,bg,color]=members[name],card=document.createElement('article');
  card.className='av-message';card.dataset.kind=kind;card.dataset.own=String(name==='Alex');card.style.setProperty('--member-bg',bg);card.style.setProperty('--member-color',color);
  const minute=41+Math.floor(index/4),time=`09:${minute}`;
  // All conversation copy is authored locally; no live messages are injected here.
  card.innerHTML=`<span class="av-avatar" aria-hidden="true">${initials}</span><div class="av-message-content"><div class="av-message-meta"><b>${name==='Desk'?'Trade Desk':name}</b><time>${time}</time></div><div class="av-bubble">${quote?`<div class="av-quote"><b>Replying to Trade Desk</b>${quote}</div>`:''}<p>${body}</p></div></div>`;
  thread.append(card);depth=index+1;count.textContent=String(depth);positionThread();
  status.textContent=depth>=10?'SPY exit unanswered. New trades keep coming.':'One SPY alert. The conversation moves on.';
 }
 function clear(){
  thread.querySelectorAll('.av-message').forEach(card=>card.remove());depth=0;resetting=false;completed=false;stack.classList.remove('av-reset');thread.style.transform='translateY(0)';stack.scrollTop=0;count.textContent='1';status.textContent='One SPY alert. The conversation moves on.';typing.hidden=true;
 }
 function renderTime(time){
  if(time<resetAt){
   while(depth<messages.length&&time>=arrivals[depth])addMessage(depth);
   typing.hidden=depth===messages.length||arrivals[depth]-time>1100;
   if(!typing.hidden)typingName.textContent=messages[depth][0]==='Desk'?'Trade Desk':messages[depth][0];
  }else if(!completed){completed=true;typing.hidden=true;status.textContent='SPY still has no exit. See the difference with BCS.';hero.dispatchEvent(new Event('bcs:chat-complete'));}
 }
 function visiblePane(){return matchMedia('(max-width:768px)').matches?!document.getElementById('tapeTrack').classList.contains('show-clarity'):parseFloat(getComputedStyle(hero).getPropertyValue('--split'))>=30;}
 function active(){return !completed&&!reduced.matches&&!document.hidden&&inView&&visiblePane();}
 function tick(now){
  if(active()){elapsed+=Math.min(now-last,100);if(elapsed>=loopAt){elapsed=0;clear();}renderTime(elapsed);}
  last=now;frame=requestAnimationFrame(tick);
 }
 function staticSummary(){clear();[0,1,9,11,13].forEach(addMessage);count.textContent=String(messages.length);positionThread();typing.hidden=true;elapsed=arrivals.at(-1);}
 document.addEventListener('visibilitychange',()=>{last=performance.now();});
 new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;last=performance.now();},{threshold:.05}).observe(hero);
 addEventListener('resize',positionThread);
 hero.addEventListener('bcs:comparison-without',()=>{elapsed=0;if(reduced.matches)staticSummary();else{clear();renderTime(0);}last=performance.now();});
 reduced.addEventListener('change',()=>{if(reduced.matches)staticSummary();else{elapsed=0;clear();renderTime(0);}last=performance.now();});
 clear();if(reduced.matches)staticSummary();else renderTime(0);
 frame=requestAnimationFrame(tick);
 if(['localhost','127.0.0.1'].includes(location.hostname))window.__avalanchePreview={seek(ms){clear();elapsed=Math.max(0,Math.min(loopAt-100,ms));renderTime(elapsed);last=performance.now();},get state(){return {elapsed,depth,resetting,completed,active:active()};}};
 addEventListener('pagehide',()=>cancelAnimationFrame(frame),{once:true});
})();

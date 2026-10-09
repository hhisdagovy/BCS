/* Isolated homepage preview. All chat messages and counts are illustrative. */
(() => {
 const hero=document.getElementById('tapeHero'),stage=document.querySelector('#tapePaneChaos .chaos-stage');
 if(!hero||!stage)return;
 hero.classList.add('concept-preview','cp-refined');hero.dataset.side='chaos';
 stage.removeAttribute('aria-hidden');stage.querySelector('.chaos-message-rain').setAttribute('aria-hidden','true');
 const controls=document.createElement('div');controls.className='cp-controls';
 controls.innerHTML='<p class="cp-eyebrow">Notification avalanche · Draft 2</p><div class="cp-sides" role="group" aria-label="Compare service sides"><button data-side="chaos" aria-pressed="true">Without Blue Chip Signals</button><button data-side="clarity" aria-pressed="false">With Blue Chip Signals</button></div>';
 hero.append(controls);
 const scene=document.createElement('div');scene.className='cp-scene';
 scene.innerHTML=`<h2>The signal disappears in the noise.</h2><p class="cp-description">One alert. A room full of replies. Still no clear exit.</p><div class="av-heading"><span>Illustrative signal room</span><div class="av-count"><b>1</b> unread</div></div><div class="av-stack" data-depth="0"><article class="av-original"><div class="cp-meta"><span>Original alert</span><span>09:41</span></div><div class="cp-symbol">SPY · CALL</div><div class="cp-detail">Entry details coming. Watch the next update.</div><div class="av-gaps"><span>Stop not provided</span><span>Exit not provided</span></div></article><div class="av-typing"><span class="av-status">A new signal arrives.</span><span class="av-typing-indicator" hidden>Someone is typing<span class="av-dots" aria-hidden="true"><i></i><i></i><i></i></span></span></div></div><div class="av-end"><strong>Read the alert. Then the room takes over.</strong><p>Contract questions. Entry corrections. More messages to follow.</p></div><div class="av-tools"><small>Illustrative messages and counts. No recorded trade or performance claim.</small><button type="button" class="av-pause">Pause</button></div>`;
 stage.append(scene);
 [controls,scene].forEach(el=>['pointerdown','mousedown','touchstart'].forEach(event=>el.addEventListener(event,e=>e.stopPropagation())));
 document.querySelector('#tapeMobileToggle [data-target="chaos"]')?.click();
 const stack=scene.querySelector('.av-stack'),count=scene.querySelector('.av-count b'),status=scene.querySelector('.av-status'),typing=scene.querySelector('.av-typing-indicator'),ending=scene.querySelector('.av-end'),pause=scene.querySelector('.av-pause');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 controls.querySelector('.cp-eyebrow').textContent='Notification avalanche · Draft 3';
 scene.querySelector('h2').textContent='The next trade takes over.';
 scene.querySelector('.cp-description').textContent='The room moves to the next ticker. Your original trade still needs an exit.';
 const focus=document.createElement('div');focus.className='av-room-focus';
 focus.innerHTML='<span class="av-focus-ticker">Following SPY</span><span class="av-unresolved" hidden>SPY · exit unanswered</span>';
 scene.querySelector('.av-heading').before(focus);
 const focusTicker=focus.querySelector('.av-focus-ticker'),unresolved=focus.querySelector('.av-unresolved');
 const messages=[
  ['SPY · Contract question','Same strike as the last alert?','The original SPY instructions are still incomplete.','SPY','reply'],
  ['NVDA · New alert','NVDA CALL. New setup just dropped.','The room jumps to NVDA. No SPY follow-up.','NVDA','trade'],
  ['TSLA · New alert','TSLA PUT. Watch this one instead.','Another ticker takes over the conversation.','TSLA','trade'],
  ['AMZN · New alert','AMZN CALL. Who is taking this?','Three new setups. SPY is slipping out of view.','AMZN','trade'],
  ['SPY · Unanswered question','Anyone have the exit for SPY?','The original trade still has no close update.','SPY','question'],
  ['META · New alert','META CALL. Moving to the next trade.','A fresh alert lands on top of the SPY question.','META','trade'],
  ['NVDA · New mention','Back to NVDA. New entry above.','The room moves on. The SPY question is buried.','NVDA','trade']
 ];
 const arrivals=[3200,5200,6900,8500,10200,12400,14000],counts=[1,8,14,23,31,42,56,67];
 const resetAt=18300,loopAt=19400;
 let elapsed=0,last=performance.now(),paused=false,inView=true,resetting=false,depth=0,frame=null;
 const cards=[];
 function positionCards(){
  cards.forEach((card,i)=>{
   const age=cards.length-1-i,rotation=[-2.1,1.5,-1.2,1.8,-.8,1.2,-1.5][i];
   const y=60+age*25,x=[-7,9,-4,6,0,8,-6][i],scale=1-age*.018;
   card.style.zIndex=String(10+i);card.style.transform=`translate(${x}px,${y}px) rotate(${rotation}deg) scale(${scale})`;
   card.style.opacity=String(Math.max(.48,1-age*.13));
   card.style.visibility=age>4?'hidden':'visible';
  });
  stack.dataset.depth=String(depth);
 }
 function addMessage(index,animate=true){
  const [label,title,body,ticker,kind]=messages[index],card=document.createElement('article');card.className='av-message';card.dataset.final=String(index===messages.length-1);card.dataset.kind=kind;card.dataset.ticker=ticker;
  card.innerHTML=`<div class="av-message-meta"><span>${label}</span><span>now</span></div><strong>${title}</strong><p>${body}</p>`;
  if(animate){card.style.transform='translate(30px,-32px) rotate(4deg) scale(.98)';card.style.opacity='0';}
  stack.insertBefore(card,stack.querySelector('.av-typing'));cards.push(card);depth=cards.length;
  // Flush the entrance before moving the intact layers to their settled positions.
  if(animate)card.getBoundingClientRect();
  positionCards();count.textContent=String(counts[depth]);
  focusTicker.textContent=(kind==='question'?'Asking about ':'Following ')+ticker;
  unresolved.hidden=depth<2;
  status.textContent=['','SPY details are still unclear.','The room switches to NVDA.','TSLA pulls the attention away.','Now everyone is talking about AMZN.','Someone remembers the SPY trade.','META covers the unanswered question.','Another NVDA update. SPY is forgotten.'][depth];
  typing.hidden=depth===messages.length;
  if(depth>=2){ending.querySelector('strong').textContent='The room moved on. SPY did not get an exit.';ending.querySelector('p').textContent='New tickers keep arriving. The original trade remains unresolved.';}
  if(depth===messages.length){ending.querySelector('strong').textContent='67 unread. SPY still has no exit.';ending.querySelector('p').textContent='Five new trade alerts. The original question is buried underneath.';}
 }
 function clear(){
  cards.forEach(card=>card.remove());cards.length=0;depth=0;resetting=false;stack.classList.remove('av-reset');stack.dataset.depth='0';count.textContent='1';status.textContent='A new signal arrives.';typing.hidden=true;focusTicker.textContent='Following SPY';unresolved.hidden=true;ending.querySelector('strong').textContent='One SPY alert. Then the room moves on.';ending.querySelector('p').textContent='The next ticker arrives before the first trade gets a follow-up.';
 }
 function renderTime(time){
  if(time<resetAt){
   typing.hidden=time<1900||depth===messages.length;
   while(depth<messages.length&&time>=arrivals[depth])addMessage(depth,!reduced.matches);
  }else if(!resetting){resetting=true;stack.classList.add('av-reset');typing.hidden=true;status.textContent='The next alert starts it again.';}
 }
 function active(){return !paused&&!reduced.matches&&!document.hidden&&inView&&hero.dataset.side==='chaos';}
 function tick(now){
  if(active()){elapsed+=Math.min(now-last,100);if(elapsed>=loopAt){elapsed=0;clear();}renderTime(elapsed);}
  last=now;frame=requestAnimationFrame(tick);
 }
 function staticSummary(){clear();messages.forEach((_,i)=>addMessage(i,false));elapsed=15000;}
 pause.addEventListener('click',()=>{paused=!paused;pause.textContent=paused?'Play':'Pause';pause.setAttribute('aria-pressed',String(paused));last=performance.now();});
 controls.addEventListener('click',event=>{const btn=event.target.closest('[data-side]');if(!btn)return;hero.dataset.side=btn.dataset.side;document.getElementById('tapeTrack').classList.toggle('show-clarity',btn.dataset.side==='clarity');controls.querySelectorAll('[data-side]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));last=performance.now();});
 document.addEventListener('visibilitychange',()=>{last=performance.now();});
 new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;last=performance.now();},{threshold:.05}).observe(hero);
 reduced.addEventListener('change',()=>{if(reduced.matches)staticSummary();else{elapsed=0;clear();}last=performance.now();});
 if(reduced.matches)staticSummary();
 frame=requestAnimationFrame(tick);
 window.__avalanchePreview={seek(ms){clear();elapsed=Math.max(0,Math.min(loopAt-100,ms));renderTime(elapsed);last=performance.now();},get state(){return {elapsed,depth,paused,resetting,active:active()};}};
 if(!reduced.matches)clear();
 addEventListener('pagehide',()=>cancelAnimationFrame(frame),{once:true});
})();

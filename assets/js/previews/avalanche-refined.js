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
 const messages=[
  ['Contract question','Same strike as the last alert?','Two messages. Two different contracts.'],
  ['Entry correction','Wait. Use the new entry.','The price changed while you were reading.'],
  ['New mention','Already moved. Still entering?','Replies keep arriving before an answer.'],
  ['Room update','Another alert is coming.','The first trade is still open.'],
  ['Unanswered question','Where is the exit?','42 unread. No exit instructions.']
 ];
 const arrivals=[3200,5200,6700,7900,8900],counts=[1,8,14,23,31,42];
 let elapsed=0,last=performance.now(),paused=false,inView=true,resetting=false,depth=0,frame=null;
 const cards=[];
 function positionCards(){
  cards.forEach((card,i)=>{
   const age=cards.length-1-i,rotation=[-2.1,1.5,-1.2,1.8,-.8][i];
   const y=60+age*25,x=[-7,9,-4,6,0][i],scale=1-age*.018;
   card.style.zIndex=String(10+i);card.style.transform=`translate(${x}px,${y}px) rotate(${rotation}deg) scale(${scale})`;
   card.style.opacity=String(Math.max(.48,1-age*.13));
  });
  stack.dataset.depth=String(depth);
 }
 function addMessage(index,animate=true){
  const [label,title,body]=messages[index],card=document.createElement('article');card.className='av-message';card.dataset.final=String(index===4);
  card.innerHTML=`<div class="av-message-meta"><span>${label}</span><span>now</span></div><strong>${title}</strong><p>${body}</p>`;
  if(animate){card.style.transform='translate(30px,-32px) rotate(4deg) scale(.98)';card.style.opacity='0';}
  stack.insertBefore(card,stack.querySelector('.av-typing'));cards.push(card);depth=cards.length;
  // Flush the entrance before moving the intact layers to their settled positions.
  if(animate)card.getBoundingClientRect();
  positionCards();count.textContent=String(counts[depth]);
  status.textContent=['','The first question arrives.','The entry changes.','The replies accelerate.','Another alert takes over.','The exit question stays unanswered.'][depth];
  typing.hidden=depth===5;
  if(depth===5){ending.querySelector('strong').textContent='42 unread. Still no exit plan.';ending.querySelector('p').textContent='The original alert is buried. The position is still yours.';}
 }
 function clear(){
  cards.forEach(card=>card.remove());cards.length=0;depth=0;resetting=false;stack.classList.remove('av-reset');stack.dataset.depth='0';count.textContent='1';status.textContent='A new signal arrives.';typing.hidden=true;ending.querySelector('strong').textContent='Read the alert. Then the room takes over.';ending.querySelector('p').textContent='Contract questions. Entry corrections. More messages to follow.';
 }
 function renderTime(time){
  if(time<13000){
   typing.hidden=time<1900||depth===5;
   while(depth<5&&time>=arrivals[depth])addMessage(depth,!reduced.matches);
  }else if(!resetting){resetting=true;stack.classList.add('av-reset');typing.hidden=true;status.textContent='The next alert starts it again.';}
 }
 function active(){return !paused&&!reduced.matches&&!document.hidden&&inView&&hero.dataset.side==='chaos';}
 function tick(now){
  if(active()){elapsed+=Math.min(now-last,100);if(elapsed>=14100){elapsed=0;clear();}renderTime(elapsed);}
  last=now;frame=requestAnimationFrame(tick);
 }
 function staticSummary(){clear();messages.forEach((_,i)=>addMessage(i,false));elapsed=10000;}
 pause.addEventListener('click',()=>{paused=!paused;pause.textContent=paused?'Play':'Pause';pause.setAttribute('aria-pressed',String(paused));last=performance.now();});
 controls.addEventListener('click',event=>{const btn=event.target.closest('[data-side]');if(!btn)return;hero.dataset.side=btn.dataset.side;document.getElementById('tapeTrack').classList.toggle('show-clarity',btn.dataset.side==='clarity');controls.querySelectorAll('[data-side]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));last=performance.now();});
 document.addEventListener('visibilitychange',()=>{last=performance.now();});
 new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;last=performance.now();},{threshold:.05}).observe(hero);
 reduced.addEventListener('change',()=>{if(reduced.matches)staticSummary();else{elapsed=0;clear();}last=performance.now();});
 if(reduced.matches)staticSummary();
 frame=requestAnimationFrame(tick);
 window.__avalanchePreview={seek(ms){clear();elapsed=Math.max(0,Math.min(14000,ms));renderTime(elapsed);last=performance.now();},get state(){return {elapsed,depth,paused,resetting,active:active()};}};
 addEventListener('pagehide',()=>cancelAnimationFrame(frame),{once:true});
})();

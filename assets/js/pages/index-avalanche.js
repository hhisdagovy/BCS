/* Homepage comparison: illustrative notification avalanche, not recorded alerts. */
(() => {
 const hero=document.getElementById('tapeHero'),scene=document.querySelector('.chaos-avalanche');
 if(!hero||!scene)return;
 // Size the whole desktop composition to the approved frame, independently of the divider.
 function sizeScene(){scene.style.setProperty('--av-scale',String(Math.max(1,Math.min(1060,hero.clientWidth-96)/540)));}
 sizeScene();
 addEventListener('resize',sizeScene);
 const stack=scene.querySelector('.av-stack'),count=scene.querySelector('.av-count b'),status=scene.querySelector('.av-status'),typing=scene.querySelector('.av-typing-indicator');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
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
 let elapsed=0,last=performance.now(),inView=true,resetting=false,depth=0,frame=null;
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
  status.textContent=['','SPY details are still unclear.','The room switches to NVDA.','TSLA pulls the attention away.','Now everyone is talking about AMZN.','Someone remembers the SPY trade.','META covers the unanswered question.','Another NVDA update. SPY is forgotten.'][depth];
  typing.hidden=depth===messages.length;
 }
 function clear(){
  cards.forEach(card=>card.remove());cards.length=0;depth=0;resetting=false;stack.classList.remove('av-reset');stack.dataset.depth='0';count.textContent='1';status.textContent='A new signal arrives.';typing.hidden=true;
 }
 function renderTime(time){
  if(time<resetAt){
   typing.hidden=time<1900||depth===messages.length;
   while(depth<messages.length&&time>=arrivals[depth])addMessage(depth,!reduced.matches);
  }else if(!resetting){resetting=true;stack.classList.add('av-reset');typing.hidden=true;status.textContent='The next alert starts it again.';}
 }
 function visiblePane(){return !matchMedia('(max-width:768px)').matches&&parseFloat(getComputedStyle(hero).getPropertyValue('--split'))>=30;}
 function active(){return !reduced.matches&&!document.hidden&&inView&&visiblePane();}
 function tick(now){
  if(active()){elapsed+=Math.min(now-last,100);if(elapsed>=loopAt){elapsed=0;clear();}renderTime(elapsed);}
  last=now;frame=requestAnimationFrame(tick);
 }
 function staticSummary(){clear();messages.forEach((_,i)=>addMessage(i,false));elapsed=15000;}
 document.addEventListener('visibilitychange',()=>{last=performance.now();});
 new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;last=performance.now();},{threshold:.05}).observe(hero);
 reduced.addEventListener('change',()=>{if(reduced.matches)staticSummary();else{elapsed=0;clear();}last=performance.now();});
 if(reduced.matches)staticSummary();
 frame=requestAnimationFrame(tick);
 if(['localhost','127.0.0.1'].includes(location.hostname))window.__avalanchePreview={seek(ms){clear();elapsed=Math.max(0,Math.min(loopAt-100,ms));renderTime(elapsed);last=performance.now();},get state(){return {elapsed,depth,resetting,active:active()};}};
 if(!reduced.matches)clear();
 addEventListener('pagehide',()=>cancelAnimationFrame(frame),{once:true});
})();

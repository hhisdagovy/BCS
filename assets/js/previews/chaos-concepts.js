/* Review only. Illustrative messages, not recorded alerts or performance proof. */
(() => {
 const hero=document.getElementById('tapeHero');
 const stage=document.querySelector('#tapePaneChaos .chaos-stage');
 if(!hero||!stage)return;
 hero.classList.add('concept-preview');hero.dataset.side='chaos';
 stage.removeAttribute('aria-hidden');stage.querySelector('.chaos-message-rain').setAttribute('aria-hidden','true');
 const control=document.createElement('div');control.className='cp-controls';
 control.innerHTML=`<p class="cp-eyebrow">Three directions · design preview</p><div class="cp-tabs" role="group" aria-label="Compare designs"><button data-concept="story" aria-pressed="true">01 · Trade falling apart</button><button data-concept="avalanche" aria-pressed="false">02 · Notification avalanche</button><button data-concept="ticket" aria-pressed="false">03 · Missing pieces</button></div><div class="cp-sides" role="group" aria-label="Compare service sides"><button data-side="chaos" aria-pressed="true">Without BCS</button><button data-side="clarity" aria-pressed="false">With BCS</button></div><p class="cp-note">Illustrative scenario. Compare the animation, then switch to the existing BCS side.</p>`;
 hero.append(control);
 // Stop the production scrubber from treating preview buttons as drag gestures.
 for(const event of ['pointerdown','mousedown','touchstart'])control.addEventListener(event,e=>e.stopPropagation());
 const scene=document.createElement('div');scene.className='cp-scene';stage.append(scene);
 for(const event of ['pointerdown','mousedown','touchstart'])scene.addEventListener(event,e=>e.stopPropagation());
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let concept=new URLSearchParams(location.search).get('concept')||'story';
 if(!['story','avalanche','ticket'].includes(concept))concept='story';
 let step=0,timer=null,paused=false,visible=true;
 const log=[['09:41','CALL entry posted'],['09:42','Wait. Different strike.'],['09:43','Entry moved. Use the new price.'],['09:44','Where is the stop?'],['09:45','Original message deleted.']];
 const alerts=[['8 new replies','Same contract or the new one?','The entry message is still above.'],['New mention','Price moved. Still entering?','A reply to a reply to the alert.'],['Room update','Wait for the next message.','No exit instructions included.'],['26 unread','Which alert are we following?','The original instructions are buried.'],['Typing…','Another update is coming.','You are still looking for the stop.']];
 const ticket=[{contract:'SPY · CALL',entry:'Not specified',message:'“SPY calls. Details coming.”',field:'contract'},{contract:'Strike changed',entry:'Not specified',message:'“Wrong contract. Use the other strike.”',field:'contract'},{contract:'Strike changed',entry:'Entry moved',message:'“Price already moved. New entry above.”',field:'entry'},{contract:'CALL or PUT?',entry:'Entry moved again',message:'“Wait. Was that a put? Which entry?”',field:'entry'},{contract:'Message deleted',entry:'Unavailable',message:'“Original alert removed.”',field:'contract'}];
 const progress=()=>`<div class="cp-progress" aria-hidden="true">${log.map((_,i)=>`<span class="${i<=step?'done':''}"></span>`).join('')}</div>`;
 function draw(){
  if(concept==='story'){
   scene.innerHTML=`<h2>One trade. Five versions.</h2><p class="cp-description">Every correction makes the original instructions harder to follow.</p>${progress()}<div class="cp-card"><div class="cp-meta"><span>Illustrative alert</span><span>09:41</span></div><div class="cp-symbol" style="${step===4?'text-decoration:line-through;opacity:.45':''}">SPY · CALL</div><div class="cp-detail">${step===4?'This message has been deleted.':'Entry posted. Contract and risk details to follow.'}</div><span class="cp-stamp">${step===0?'Instructions incomplete':step===4?'Deleted':'Edited '+step+' '+(step===1?'time':'times')}</span></div><div class="cp-log">${log.slice(1,step+1).map(([time,words],i)=>`<div class="cp-log-row ${i<step-1?'old':''}"><time>${time}</time><strong>${words}</strong></div>`).join('')}</div><p class="cp-footer">${step===4?'The conversation moved on. The plan never arrived.':'The next message changes the trade.'}<span>Contract unclear · stop missing · exit unknown</span></p>`;
  }else if(concept==='avalanche'){
   scene.innerHTML=`<h2>The alert gets buried.</h2><p class="cp-description">More notifications. Less certainty about what to do next.</p>${progress()}<div class="cp-unread"><span>Illustrative signal room</span><span><b>${[1,8,14,26,42][step]}</b> unread</span></div><div class="cp-avalanche"><div class="cp-card"><div class="cp-meta"><span>Original alert</span><span>09:41</span></div><div class="cp-symbol">SPY · CALL</div><div class="cp-detail">Your trade instructions started here.</div><span class="cp-stamp">Stop not provided</span></div>${alerts.slice(0,step+1).map(([label,title,body],i)=>`<div class="cp-alert" data-index="${i}"><small>${label}</small><strong>${title}</strong><p>${body}</p></div>`).join('')}</div><p class="cp-footer">${step===4?'42 messages. Still no complete plan.':'The original alert slips further out of view.'}<span>Illustrated notification counts</span></p>`;
  }else{
   const t=ticket[step];
   scene.innerHTML=`<h2>A trade with missing pieces.</h2><p class="cp-description">Four things you need to follow a trade. Messages keep changing only two.</p>${progress()}<div class="cp-card"><div class="cp-meta"><span>Illustrative trade ticket</span><span>09:4${step+1}</span></div><div class="cp-ticket-heading"><div class="cp-symbol">SPY</div><span class="cp-ticket-state">Incomplete</span></div><div class="cp-fields"><div class="cp-field ${t.field==='contract'?'changed':''}"><label>Contract</label><div class="cp-value">${t.contract}</div></div><div class="cp-field ${t.field==='entry'?'changed':''}"><label>Entry</label><div class="cp-value">${t.entry}</div></div><div class="cp-field missing"><label>Stop</label><div class="cp-value">Still missing</div></div><div class="cp-field missing"><label>Exit</label><div class="cp-value">Still missing</div></div></div><div class="cp-incoming"><small>Latest message</small><p>${t.message}</p></div></div><p class="cp-footer">A busy room does not complete the ticket.<span>Illustrated scenario · no recorded trade data</span></p>`;
  }
  const pause=document.createElement('button');pause.className='cp-pause';pause.textContent=paused?'Play animation':'Pause animation';pause.onclick=()=>{paused=!paused;restart();};scene.append(pause);
  control.querySelectorAll('[data-concept]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.concept===concept)));
 }
 function restart(){clearInterval(timer);draw();if(!paused&&!reduce.matches&&!document.hidden&&visible&&hero.dataset.side==='chaos')timer=setInterval(()=>{step=(step+1)%5;draw();},2800);}
 control.addEventListener('click',e=>{
  const btn=e.target.closest('button');if(!btn)return;
  if(btn.dataset.concept){concept=btn.dataset.concept;step=0;const url=new URL(location);url.searchParams.set('concept',concept);history.replaceState(null,'',url);hero.dataset.side='chaos';}
  else hero.dataset.side=btn.dataset.side;
  document.getElementById('tapeTrack').classList.toggle('show-clarity',hero.dataset.side==='clarity');
  control.querySelectorAll('[data-side]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.side===hero.dataset.side)));
  restart();
 });
 // Cancel the homepage's short mobile intro before it replaces a chosen preview.
 document.querySelector('#tapeMobileToggle [data-target="chaos"]')?.click();
 document.addEventListener('visibilitychange',restart);reduce.addEventListener('change',restart);
 new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;restart();},{threshold:.05}).observe(hero);
 if(reduce.matches)step=4;
 window.__chaosConceptPreview={select(key,index=0){concept=key;step=index;restart();},get state(){return {concept,step,paused};}};
 restart();
})();

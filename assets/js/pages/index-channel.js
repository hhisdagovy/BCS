/* A recorded channel example. Prices and candle attachments come from the archived trade. */
(async () => {
 const hero=document.getElementById('tapeHero'),scene=document.querySelector('.bcs-channel');
 if(!hero||!scene)return;
 const viewport=scene.querySelector('.bc-viewport'),thread=scene.querySelector('.bc-thread'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const clock=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}),date=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',day:'numeric',month:'long',year:'numeric'});
 const money=x=>'$'+Number(x).toFixed(2);
 let row,bars;
 try {
  const response=await fetch('assets/animations/signal-journey/recorded-trade.json');if(!response.ok)throw new Error('Archive unavailable');
  const data=await response.json();row=data.row;bars=data.candles.bars;
  if(row.stock!=='META'||row.contract_type!=='Call'||!bars.length||['price','premium','strike','tp1_price','tp2_price','exit_price'].some(k=>!Number.isFinite(Number(row[k]))))throw new Error('Invalid recorded example');
 } catch {thread.textContent='Recorded channel example unavailable.';return;}
 const entry=Date.parse(row.timestamp),end=Date.parse(row.closed_at),events=[{time:entry,kind:'signal',price:Number(row.price)},{time:Date.parse(row.tp1_at),kind:'tp1',price:Number(row.tp1_price)},{time:Date.parse(row.tp2_at),kind:'tp2',price:Number(row.tp2_price)},{time:end,kind:'tp3',price:Number(row.exit_price)}];
 if(events.some((event,i)=>!Number.isFinite(event.time)||(i&&event.time<events[i-1].time)))return;
 const points=bars.filter(b=>b[0]>=entry-20*60000&&b[0]+60000<=end);
 const low=Math.min(...points.map(b=>b[3]),Number(row.price))*.998,high=Math.max(...points.map(b=>b[2]),Number(row.exit_price))*1.002;
 const x=t=>35+(t-(entry-20*60000))/(end-(entry-20*60000))*570,y=p=>153-(p-low)/(high-low)*116;
 function chart(event,index){
  // Only completed minute candles available by this alert time appear in its attachment.
  const visible=points.filter(b=>b[0]+60000<=event.time),bodyWidth=4;
  const candles=visible.map(([t,o,h,l,c])=>{const color=c>=o?'#7dbd98':'#bf7d81';return `<path d="M${x(t)} ${y(h)}V${y(l)}" stroke="${color}" stroke-width="1"/><rect x="${x(t)-bodyWidth/2}" y="${y(Math.max(o,c))}" width="${bodyWidth}" height="${Math.max(1,Math.abs(y(o)-y(c)))}" fill="${color}"/>`;}).join('');
  const targets=events.slice(1).map((e,i)=>`<path d="M35 ${y(e.price)}H640" stroke="${i<index?'#77ba98':'#394b43'}" stroke-dasharray="3 4"/><text x="645" y="${y(e.price)+3}" font-size="9" fill="${i<index?'#91d5ae':'#748577'}">TP${i+1}</text>`).join('');
  return `<svg class="bc-chart" viewBox="0 0 720 185" role="img" aria-label="Recorded META minute candles through ${clock.format(event.time)}"><text x="35" y="21" fill="#bfae86" font-size="10">Blue Chip Signals · META · 1 minute</text><text x="35" y="174" fill="#84919d" font-size="9">Recorded underlying · ${clock.format(event.time)} ET</text><path d="M35 40H640M35 78H640M35 116H640M35 154H640" stroke="#1c2830"/>${targets}${candles}<image href="assets/images/crest-logo.webp" x="673" y="9" width="24" height="24"/></svg>`;
 }
 let depth=0,elapsed=0,last=performance.now(),inView=true,frame;
 const arrivals=[0,6500,13000,19500],loopAt=27500;
 function positionThread(){thread.style.transform=reduced.matches?'translateY(0)':`translateY(-${Math.max(0,thread.offsetHeight-viewport.clientHeight)}px)`;}
 function addPost(index){
  const event=events[index],post=document.createElement('article');post.className='bc-post';post.dataset.event=event.kind;
  const contract=`META ${money(row.strike)} C`,expiry=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'}).format(new Date(row.expiration+'T12:00:00Z'));
  let copy;
  if(index===0)copy=`<p><b>META · CALL</b></p><p>Contract: ${money(row.strike)} C · ${expiry}<br>Alerted Premium: ${money(row.premium)}<br>Underlying: ${money(row.price)}</p><p>VWAP: ${money(row.vwap)} · MFI: ${Number(row.mfi).toFixed(2)}<br>Volume: ${Number(row.volume).toLocaleString('en-US')}</p>`;
  else if(index<3)copy=`<p>🎯 ${contract} has reached TP${index} LEVEL</p><p>Current Price: ${money(event.price)}</p><p>Adjust position accordingly<br>Stay tuned for updates</p><p>Blue Chip Signals</p>`;
  else copy=`<p>${contract} closed</p><p>- Reason: "TP3 Final Target"</p><p>Current Price: ${money(event.price)}</p><p>Blue Chip Signals</p>`;
  post.innerHTML=`<div class="bc-post-title">META | BCS</div>${chart(event,index)}<div class="bc-post-copy">${copy}</div><div class="bc-post-time">${clock.format(event.time)} ET</div>`;
  thread.append(post);depth++;positionThread();
 }
 function clear(){thread.innerHTML=`<div class="bc-day"><span>${date.format(entry)}</span></div>`;depth=0;thread.style.transform='translateY(0)';viewport.scrollTop=0;}
 function renderTime(time){while(depth<events.length&&time>=arrivals[depth])addPost(depth);}
 function active(){const mobile=matchMedia('(max-width:768px)').matches;return !reduced.matches&&!document.hidden&&inView&&(mobile?document.getElementById('tapeTrack').classList.contains('show-clarity'):parseFloat(getComputedStyle(hero).getPropertyValue('--split'))<=70);}
 function tick(now){if(active()){elapsed+=Math.min(now-last,100);if(elapsed>=loopAt){elapsed=0;clear();}renderTime(elapsed);}last=now;frame=requestAnimationFrame(tick);}
 function reset(){elapsed=0;clear();if(reduced.matches)events.forEach((_,i)=>addPost(i));else renderTime(0);positionThread();last=performance.now();}
 hero.addEventListener('bcs:comparison-with',reset);
 reset();new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;last=performance.now();},{threshold:.05}).observe(hero);
 addEventListener('resize',positionThread);document.addEventListener('visibilitychange',()=>last=performance.now());reduced.addEventListener('change',reset);
 frame=requestAnimationFrame(tick);addEventListener('pagehide',()=>cancelAnimationFrame(frame),{once:true});
 if(['localhost','127.0.0.1'].includes(location.hostname))window.__channelPreview={seek(ms){clear();elapsed=ms;renderTime(ms);last=performance.now();},get state(){return{depth,elapsed,active:active()};}};
})();

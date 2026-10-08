// All views follow the same paused, seekable story clock.
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let inView=false;
const meta=window.__storyMeta;
const mobileTitle=document.getElementById('mobile-stage-title');
const mobileText=document.getElementById('mobile-stage-text');
const mobileSteps=document.querySelectorAll('.mobile-step');
let lastStage='';
function updateStory(){
 const t=tl.time();
 let stage=t<8?'delivery':t<13?'read':t<16.7?'account':t<19.6?'order':t<meta.exitStart?'watch':t<meta.readExit?'alert':t<meta.closeOrder?'exit':'closed';
 mobileSteps.forEach((e,i)=>e.classList.toggle('done',t>=[11.95,14.95,17.5][i]));
 if(stage===lastStage)return;lastStage=stage;
 const words={delivery:['BCS → Telegram','The alert travels to your phone.'],read:['Read the signal','Check the ticker, direction and contract.'],account:['Open your account','You choose when to place the order.'],order:['Place the trade','Review the order, then submit.'],watch:[meta.mobileWatchTitle||meta.watchTitle,meta.mobileWatchText||meta.watchText],alert:[meta.mobileWatchTitle||meta.exitTitle,'Exit alert delivered to Telegram.'],exit:['Close the position','Open your account and submit the close.'],closed:['Close submitted','The illustrated trade is complete.']};
 mobileTitle.textContent=words[stage][0];mobileText.textContent=words[stage][1];
 document.body.dataset.stage=stage;
 const day=document.getElementById('lock-day');if(day&&meta.endDay&&t>=meta.exitStart)day.textContent=meta.endDay;
}
function reconcile(){
 const play=inView&&!document.hidden&&!reduced.matches;
 if(play)tl.play(tl.time()>=window.__journeyDuration?0:tl.time());else tl.pause();
 updateStory();
}
addEventListener('message',event=>{
 if(event.source!==parent||event.origin!==location.origin)return;
 if(event.data?.type==='bcs-journey-visibility'){inView=event.data.visible===true;reconcile();}
 if(event.data?.type==='bcs-journey-layout'){
  const h=Number(event.data.height);if(Number.isFinite(h)&&h>=280&&h<=500){document.documentElement.style.setProperty('--mobile-height',h+'px');reportHeight();}
 }
});
document.addEventListener('visibilitychange',reconcile);
reduced.addEventListener('change',()=>{reconcile();reportHeight()});
tl.from('#journey-content',{opacity:0,duration:.4,ease:'sine.out'},.1);
tl.to('#journey-content',{opacity:0,duration:.4,ease:'sine.in'},window.__journeyDuration-.4);
tl.eventCallback('onUpdate',updateStory);
tl.eventCallback('onComplete',()=>{
 if(!inView||document.hidden||reduced.matches)return;
 if(meta.key==='targets')tl.play(0);
 else parent.postMessage({type:'bcs-journey-next',key:meta.key},location.origin);
});
function reportHeight(){parent.postMessage({type:'bcs-journey-height',height:Math.ceil(document.body.getBoundingClientRect().height)},location.origin)}
new ResizeObserver(reportHeight).observe(document.body);
parent.postMessage({type:'bcs-journey-ready',key:meta.key},location.origin);
reconcile();

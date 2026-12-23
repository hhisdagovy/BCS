import {getSupabase} from '/src/lib/supabase-browser.js';
import {tickerLogo,playDashboardMotion,dashboardScrollBehavior} from './dashboard-ui.mjs?v=2';
import {LIVE_TICKERS,lockedEngineOffer} from '/assets/js/channel-access.js?v=20261219-lockedcardcard';

const $=id=>document.getElementById(id);
const widget=$('db-market-svg');
const tape=$('db-watch-list');
const zone='America/New_York';
const etDate=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
const etClock=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'});
const etTime=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const scanTime=new Intl.DateTimeFormat('en-US',{timeZone:zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const etShort=new Intl.DateTimeFormat('en-US',{timeZone:zone,month:'short',day:'numeric'});
const etWeekday=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short'});
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
// The tape starts as the live fleet from the shared roster, then the
// member's access answer reorders it: their engines first, locks after.
// NVDA is shadow, so it only appears for staff or a legacy pick.
let symbols=LIVE_TICKERS.slice();
let access=null;
const isLocked=symbol=>Boolean(access&&access.locked.includes(symbol));
const endpoint='https://api.bcs.ad/api/replay/bars';
const svgNS='http://www.w3.org/2000/svg';
let plotWidth=0, plotHeight=0;
const cache=new Map();
// The endpoint serves one-minute bars one session at a time, about
// sixty days back, today refreshed at most once a minute. Larger
// bars are aggregated here from those minutes, anchored at the
// 9:30 open, so every timeframe is the same real data at a
// different grain. Sessions widen with the grain so the plot stays
// readable, and nothing beyond ten sessions is offered, because a
// daily chart would mean dozens of per-day fetches for history the
// endpoint only keeps for about sixty days.
const TIMEFRAMES={'1m':{minutes:1,sessions:1,label:'1m bars'},'5m':{minutes:5,sessions:1,label:'5m bars'},'15m':{minutes:15,sessions:5,label:'15m bars'},'30m':{minutes:30,sessions:5,label:'30m bars'},'1h':{minutes:60,sessions:10,label:'1h bars'}};
let choice='all', chartRange='1m', shown=[], rendered=[], displayedRange='1m', status='all', requestId=0, started=false;
try{const saved=localStorage.getItem('bcs-chart-timeframe');if(TIMEFRAMES[saved])chartRange=saved;}catch{}
const chartStill=matchMedia('(prefers-reduced-motion: reduce)');
let plotAnim=0,cursorAnim=0,cursorAt=null,chartPainted=false,chartSignature='';
let sectorCapture=window.bcsDashboardSectorCapture||null, sectorRange='session', weekly=[];
let weekFetch=null, sectorChoice='', sectorRequest=0, alerts=null, alertSignature='', alertPnlRefresh=[], sentiment=[];
let alertPaint=0, sentimentRequest=null;
let chartTimer=null, chartFailures=0, chartLastBar=0, chartCaptionBase='';

function make(tag,text){
    const el=document.createElement(tag);if(text)el.textContent=text;return el;
}
const fmtPct=n=>(n>0?'+':'')+n.toFixed(2)+'%';
function priceTone(n){return n>0?'up':n<0?'down':'';}
function dates(limit){
    const base=Date.parse(etDate.format(new Date())+'T12:00:00Z');
    const out=[];
    for(let i=0;out.length<limit;i++){
        const day=new Date(base-i*86400000);
        if(day.getUTCDay()!==0&&day.getUTCDay()!==6)out.push(day.toISOString().slice(0,10));
    }
    return out;
}
export function tradableBars(rows,day){
    if(!Array.isArray(rows))return [];
    const map=new Map();
    for(const row of rows){
        if(!Array.isArray(row)||row.length<5||typeof row[0]!=='number'||typeof row[4]!=='number'||!Number.isFinite(row[0])||!Number.isFinite(row[4])||row[4]<=0)continue;
        const real=n=>typeof n==='number'&&Number.isFinite(n)&&n>0?n:row[4];
        const d=new Date(row[0]);
        if(!Number.isFinite(d.valueOf())||etDate.format(d)!==day)continue;
        const t=etTime.format(d);
        if(t<'09:30'||t>='16:00')continue;
        map.set(row[0],{time:row[0],price:row[4],open:real(row[1]),high:real(row[2]),low:real(row[3]),day});
    }
    return [...map.values()].sort((a,b)=>a.time-b.time);
}
async function readDay(symbol,day,force=false){
    const key=symbol+':'+day;
    const saved=cache.get(key);
    if(!force&&saved&&Date.now()-saved.at<(day===dates(1)[0]?60000:30*60000))return saved.promise;
    const promise=(async()=>{
        const response=await fetch(endpoint+'?'+new URLSearchParams({symbol,date:day}),{signal:AbortSignal.timeout(14000)});
        if(!response.ok)throw Error('Price bars unavailable');
        const data=await response.json();
        return tradableBars(data.bars,day);
    })();
    cache.set(key,{at:Date.now(),promise});
    try{return await promise;}catch(error){cache.delete(key);throw error;}
}
function aggregateBars(bars,minutes){
    if(minutes===1)return bars;
    const buckets=new Map();
    for(const b of bars){
        const [h,m]=etTime.format(b.time).split(':').map(Number);
        const key=b.day+':'+Math.floor((h*60+m-570)/minutes);
        const open=buckets.get(key);
        if(!open)buckets.set(key,{...b,endTime:b.time});
        else{open.high=Math.max(open.high,b.high);open.low=Math.min(open.low,b.low);open.price=b.price;open.endTime=b.time;}
    }
    return [...buckets.values()];
}
function svg(tag,attrs){
    const el=document.createElementNS(svgNS,tag);
    Object.entries(attrs).forEach(([key,value])=>el.setAttribute(key,String(value)));return el;
}
function readPoint(index,visible,instant=false){
    const point=shown[index],xy=rendered[index];if(!point||!xy)return;
    const text=(TIMEFRAMES[displayedRange].sessions>1?etShort.format(point.time)+' · ':'')+etClock.format(point.time)+' ET · '+currency.format(point.price);
    const output=$('db-chart-readout');output.textContent=text;output.hidden=!visible;
    const scrub=$('db-chart-scrub');scrub.value=String(index);scrub.setAttribute('aria-valuetext',text);
    $('db-chart-crosshair').setAttribute('visibility',visible?'visible':'hidden');
    $('db-chart-guide').setAttribute('visibility',visible?'visible':'hidden');
    $('db-chart-beam').style.opacity=visible?'1':'0';
    // The readout answers at once. Pointer scrubbing places the
    // beam instantly under the pointer; keyboard steps keep a
    // short exponential settle. No layout reads, and reduced
    // motion snaps.
    const place=([x,y])=>{
        // Transform only. Writing geometry attributes every frame
        // repainted the whole SVG on a phone; the cursor group,
        // guide, and beam each carry their own transform.
        $('db-chart-crosshair').setAttribute('transform','translate('+x.toFixed(2)+' '+y.toFixed(2)+')');
        $('db-chart-guide').setAttribute('transform','translate('+x.toFixed(2)+' 0)');
        $('db-chart-beam').setAttribute('transform','translate('+(x-9).toFixed(2)+' 0)');
    };
    cancelAnimationFrame(cursorAnim);
    if(instant||chartStill.matches||!cursorAt||!visible){cursorAt=xy.slice();place(cursorAt);return;}
    let last=performance.now();
    const step=()=>{
        // The frame timestamp can predate the pointer event that
        // scheduled this step when the main thread is busy. A
        // negative step extrapolates the cursor off the plot, so
        // the settle clock is clamped to real elapsed time.
        const now=performance.now();
        const dt=Math.min(50,Math.max(0,now-last));last=now;
        const k=1-Math.exp(-dt/55);
        cursorAt=cursorAt.map((v,i)=>v+(xy[i]-v)*k);place(cursorAt);
        if(Math.hypot(xy[0]-cursorAt[0],xy[1]-cursorAt[1])>.15)cursorAnim=requestAnimationFrame(step);
        else{cursorAt=xy.slice();place(cursorAt);}
    };
    cursorAnim=requestAnimationFrame(step);
}
function releaseChartSkeleton(){
    $('db-chart-skeleton').hidden=true;
    for(const id of ['db-chart-price','db-chart-move']){
        const element=$(id);
        if(element.classList.contains('bcs-skeleton'))element.textContent='—';
        element.classList.remove('bcs-skeleton','dd-sk-quote','dd-sk-move');
    }
}
function drawPlot(bars, requested, force=false, motion='none') {
    // Measure the actual plot, not the viewport. One SVG unit stays one
    // CSS pixel so the price markers and pointer never stretch.
    const {width,height}=widget.getBoundingClientRect();
    if (!width || !height || (!force && width===plotWidth && height===plotHeight)) return false;
    plotWidth=width;
    plotHeight=height;
    const dims={left:8,right:width-8,top:16,bottom:height-16,width,height};
    widget.setAttribute('viewBox','0 0 '+width+' '+height);
    // The guide stands on its own transform, so it spans the plot
    // exactly, the same height as the beam, instead of running
    // through the timeframe row and the time axis.
    $('db-chart-guide').setAttribute('y1',dims.top);
    $('db-chart-guide').setAttribute('y2',dims.bottom);
    const first=bars[0],last=bars.at(-1);
    const min=Math.min(...bars.map(b=>b.low??b.price)),max=Math.max(...bars.map(b=>b.high??b.price));
    const pad=Math.max((max-min)*.12,last.price*.0003),lo=min-pad,hi=max+pad;
    const daySpan=last.time-first.time||1;
    const single=TIMEFRAMES[requested].sessions===1;
    const pos=(b,i)=>single?(b.time-first.time)/daySpan:i/(bars.length-1);
    const previous=rendered;
    rendered=bars.map((b,i)=>[
        dims.left+pos(b,i)*(dims.right-dims.left),
        dims.bottom-(b.price-lo)/(hi-lo)*(dims.bottom-dims.top)
    ]);
    // S1, Levels, settled as the chart. The line is a fine bright
    // core over a soft falloff, light rather than mass, so minute
    // detail survives at phone width. One render path serves every
    // moment: first paint, a timeframe morph, and a new bar
    // settling in all draw the same exact bars.
    const beam=$('db-chart-beam');
    beam.setAttribute('y',dims.top);beam.setAttribute('height',dims.bottom-dims.top);
    const lineEl=$('db-chart-line'),glowEl=$('db-chart-glow'),fillEl=$('db-chart-fill'),
        clipEl=$('db-chart-clip-path'),pointEl=$('db-chart-point'),haloEl=$('db-chart-halo');
    const paintPoints=points=>{
        // One decimal is under a device pixel at phone scale, and the
        // shorter path strings are half the per-frame string work.
        let line='';
        for(let i=0;i<points.length;i++)
            line+=(i?'L':'M')+points[i][0].toFixed(1)+' '+points[i][1].toFixed(1);
        lineEl.setAttribute('d',line);
        glowEl.setAttribute('d',line);
        const fillShape=line+'L'+points.at(-1)[0].toFixed(1)+' '+dims.bottom+'L'+points[0][0].toFixed(1)+' '+dims.bottom+'Z';
        fillEl.setAttribute('d',fillShape);
        clipEl.setAttribute('d',fillShape);
        const [lastX,lastY]=points.at(-1);
        pointEl.setAttribute('cx',lastX);pointEl.setAttribute('cy',lastY);
        haloEl.setAttribute('cx',lastX);haloEl.setAttribute('cy',lastY);
    };
    cancelAnimationFrame(plotAnim);
    const morphing=motion==='morph'&&previous.length>1&&!chartStill.matches;
    if(morphing){
        // The chart eases between shapes instead of cutting. Each new
        // point starts where the old line sat at the same share of
        // the plot, which also lets the scale adjust gently when a
        // new minute lands. Points only, never a layout read.
        // Mid-morph frames draw a sampled line, about one point per
        // two plot pixels, and the final frame paints every bar.
        // Rebuilding four full paths of 390 points a frame was the
        // phone's frame budget gone before paint even started.
        const at=f=>{const p=f*(previous.length-1),i=Math.min(previous.length-2,Math.floor(p)),k=p-i;
            return previous[i].map((v,j)=>v+(previous[i+1][j]-v)*k);};
        const stride=Math.max(1,Math.ceil(rendered.length/Math.min(180,Math.max(90,dims.width/2))));
        const sample=[];
        for(let i=0;i<rendered.length;i+=stride)sample.push(i);
        if(sample.at(-1)!==rendered.length-1)sample.push(rendered.length-1);
        const from=sample.map(i=>at(rendered.length>1?i/(rendered.length-1):0));
        const delta=sample.map((idx,i)=>[rendered[idx][0]-from[i][0],rendered[idx][1]-from[i][1]]);
        const frame=from.map(p=>p.slice()),t0=performance.now(),dur=520;
        const step=now=>{
            // Ease in and out. The old quintic ease-out spent most of
            // its travel in the first frames, which read as a jump
            // followed by a crawl on a phone.
            const t=Math.max(0,Math.min(1,(now-t0)/dur));
            const e=t<.5?4*t*t*t:1-((-2*t+2)**3)/2;
            for(let i=0;i<frame.length;i++){
                frame[i][0]=from[i][0]+delta[i][0]*e;
                frame[i][1]=from[i][1]+delta[i][1]*e;
            }
            if(t<1){paintPoints(frame);plotAnim=requestAnimationFrame(step);}
            else{paintPoints(rendered);paintAxes();}
        };
        paintPoints(from);plotAnim=requestAnimationFrame(step);
    }else{
        paintPoints(rendered);
        if(motion==='draw'&&!chartStill.matches){
            // First data draws itself in once, left to right, with the
            // fill and levels arriving under it. Then it rests.
            lineEl.setAttribute('pathLength','1');
            lineEl.animate([{strokeDasharray:'1',strokeDashoffset:'1'},{strokeDasharray:'1',strokeDashoffset:'0'}],
                {duration:760,easing:'cubic-bezier(.22,1,.36,1)'});
            for(const id of ['db-chart-glow','db-chart-fill','db-chart-levels','db-chart-point','db-chart-halo'])
                $(id).animate([{opacity:0},{opacity:1}],{duration:560,delay:180,easing:'ease-out',fill:'backwards'});
        }
    }
    // Axes rebuild after a morph settles, not on its first frame.
    // Replacing grid and label nodes mid-animation forced layout
    // into the same frames the line needed for paint.
    function paintAxes(){
    let indices;
    if(single)indices=[0,...[.25,.5,.75].map(part=>Math.round((bars.length-1)*part)),bars.length-1];
    else{
        const starts=[0,...bars.map((b,i)=>i&&b.day!==bars[i-1].day?i:null).filter(i=>i!=null)];
        const step=Math.max(1,Math.ceil(starts.length/5));
        indices=starts.filter((_,i)=>i%step===0);
    }
    const grid=[],prices=[];
    for(const index of new Set(indices)){
        const v=svg('line',{x1:rendered[index][0],x2:rendered[index][0],y1:dims.top,y2:dims.bottom});
        v.setAttribute('class','dd-grid-v');grid.push(v);
    }
    for(let i=0;i<5;i++){
        const y=dims.top+(dims.bottom-dims.top)*i/4;
        const h=svg('line',{x1:dims.left,x2:dims.right,y1:y,y2:y});h.setAttribute('class','dd-grid-h');grid.push(h);
        const tick=make('span',currency.format(hi-(hi-lo)*i/4));
        tick.style.top=(y/dims.height*100)+'%';prices.push(tick);
    }
    $('db-chart-grid').replaceChildren(...grid);$('db-price-axis').replaceChildren(...prices);
    // The same five labelled price levels inside the
    // silhouette, so every interior line is a price on the axis.
    $('db-chart-levels').replaceChildren(...[0,1,2,3,4].map(i=>{
        const y=dims.top+(dims.bottom-dims.top)*i/4;
        return svg('line',{x1:dims.left,x2:dims.right,y1:y,y2:y});
    }));
    $('db-time-axis').replaceChildren(...[...new Set(indices)].map((index,i,items)=>{
        const tick=make('span',single?etClock.format(bars[index].time):etShort.format(bars[index].time));
        tick.className=i===0?'edge-start':i===items.length-1?'edge-end':i===Math.floor(items.length/2)?'':'minor-tick';
        tick.style.left=(rendered[index][0]/dims.width*100)+'%';return tick;
    }));
    }
    if(!morphing)paintAxes();
    return true;
}

// The bars are one-minute bars and the backend refreshes today at most
// once a minute, so a minute is the honest live cadence. The caption
// names the newest bar on screen and only claims live while bars are
// actually arriving inside that cadence.
function marketClock(now=new Date()){
    const [hours,mins]=etTime.format(now).split(':').map(Number);
    return {stamp:hours*60+mins,weekend:['Sat','Sun'].includes(etWeekday.format(now)),today:etDate.format(now)};
}
function paintChartFreshness(){
    const caption=$('db-chart-caption');
    if(!caption||!chartLastBar)return;
    const now=new Date(), {stamp,weekend,today}=marketClock(now);
    const open=!weekend&&stamp>=570&&stamp<960;
    const age=now-chartLastBar;
    const lastDay=etDate.format(new Date(chartLastBar));
    const at=etClock.format(chartLastBar)+' ET';
    let state,label;
    if(open&&lastDay===today&&age<=150000){state='live';label='Live · updated '+at;}
    else if(open&&lastDay===today){state='stale';label='Delayed · '+at;}
    else if(open){state='stale';label='Waiting · last '+etShort.format(chartLastBar)+' '+at;}
    else{state='closed';label='Closed · '+etShort.format(chartLastBar)+' '+at;}
    caption.dataset.state=state;
    caption.textContent=(chartCaptionBase?chartCaptionBase+' · ':'')+label;
}
function scheduleChartRefresh(){
    clearTimeout(chartTimer);
    if(!started||document.hidden)return;
    const {stamp,weekend}=marketClock();
    const open=!weekend&&stamp>=570&&stamp<960;
    const nearOpen=!weekend&&stamp>=560&&stamp<570;
    let delay=open||nearOpen?60000:300000;
    if(chartFailures)delay=Math.min(300000,60000*2**chartFailures);
    chartTimer=setTimeout(()=>loadChart(false,{silent:true}),delay);
}
function paintChart(bars,motion,requested,symbol,silent=false){
    shown=bars;displayedRange=requested;
    $('db-chart-title-text').textContent=symbol==='SPY'?'SPY · S&P 500 ETF':symbol;
    const logoSlot=$('db-chart-logo');
    if(logoSlot.dataset.symbol!==symbol){
        logoSlot.dataset.symbol=symbol;
        logoSlot.replaceChildren(tickerLogo(symbol));
    }
    const first=bars[0],last=bars.at(-1);
    releaseChartSkeleton();
    $('db-chart-frame').hidden=false;$('db-chart-state').hidden=true;
    drawPlot(bars,requested,true,!chartPainted?'draw':'morph');
    chartPainted=true;
    $('db-chart-price').textContent=currency.format(last.price);
    const move=(last.price/first.price-1)*100;
    $('db-chart-move').textContent=fmtPct(move);$('db-chart-move').dataset.tone=priceTone(move);
    $('db-chart-move').title='Change from the first plotted price';
    const days=[...new Set(bars.map(b=>b.day))].length;
    chartCaptionBase=TIMEFRAMES[requested].label+(days>1?' · '+days+' sessions':'');
    chartLastBar=last.endTime??last.time;
    paintChartFreshness();
    const scrub=$('db-chart-scrub');
    const inspecting=!motion&&Number(scrub.value)<Number(scrub.max);
    const keepIndex=inspecting?Math.min(Number(scrub.value),bars.length-1):bars.length-1;
    scrub.max=String(bars.length-1);
    readPoint(keepIndex,inspecting&&!$('db-chart-readout').hidden);
}
async function loadChart(motion=false,{silent=false}={}){
    if(!started)return;
    const symbol=choice==='all'?'SPY':choice, id=++requestId;
    const requested=chartRange;
    const frame=$('db-chart-frame'), state=$('db-chart-state'), external=$('db-chart-external');
    const keepChart=!frame.hidden;
    external.hidden=true;
    external.href='https://www.tradingview.com/chart/?symbol='+encodeURIComponent(symbol);
    if(!silent){
        $('db-chart-readout').hidden=true;
        frame.setAttribute('aria-busy','true');
        state.hidden=false;
        state.classList.add('dd-chart-overlay');
        $('db-chart-skeleton').hidden=keepChart;
        state.textContent='Loading '+symbol+' '+requested+'…';
    }
    const unavailable=(message)=>{
        releaseChartSkeleton();
        state.classList.toggle('dd-chart-overlay',keepChart);
        state.textContent=message;
        if(keepChart){
            const fallback=make('a','Open TradingView ↗');
            fallback.className='dd-link';fallback.href=external.href;
            state.append(' ',fallback);
        }else external.hidden=false;
    };
    try{
        const result=[];
        const target=TIMEFRAMES[requested].sessions;
        const candidates=dates(target+5),today=dates(1)[0];
        // Sessions load four at a time instead of one after another.
        // A ten-session timeframe used to spend its first second
        // waiting on sequential fetches while the bead had already
        // landed, which read as the animation stalling.
        for(let i=0;i<candidates.length&&result.length<target;i+=4){
            if(id!==requestId)return;
            const batch=await Promise.all(candidates.slice(i,i+4).map(day=>
                readDay(symbol,day,silent&&day===today)));
            for(const bars of batch){
                if(bars.length&&result.length<target)result.unshift(bars);
            }
        }
        if(id!==requestId)return;
        const bars=aggregateBars(result.flat(),TIMEFRAMES[requested].minutes);
        if(bars.length<2){if(!silent)unavailable('Not enough '+symbol+' bars.');return;}
        chartFailures=0;
        const signature=symbol+requested+bars.length+':'+(bars.at(-1).endTime??bars.at(-1).time)+':'+bars.at(-1).price+':'+Math.min(...bars.map(b=>b.low))+':'+Math.max(...bars.map(b=>b.high));
        // A refresh that changes nothing moves nothing. The caption
        // still ages honestly.
        if(silent&&signature===chartSignature){paintChartFreshness();return;}
        chartSignature=signature;
        paintChart(bars,motion,requested,symbol,silent);
    }catch{
        if(id===requestId){
            chartFailures++;
            if(silent)paintChartFreshness();else unavailable(symbol+' price bars unavailable.');
        }
    }finally{
        if(id===requestId){frame.removeAttribute('aria-busy');scheduleChartRefresh();}
    }
}

const pnlDollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2,minimumFractionDigits:0});

function setAlertPnl(value,dollars,empty='Unavailable'){
    if(dollars!=null)dollars=Math.round(dollars*100)/100;
    value.textContent=dollars==null?empty:(dollars>0?'+':dollars<0?'−':'')+(Number.isInteger(dollars)?pnlDollars:currency).format(Math.abs(dollars));
    value.dataset.tone=dollars==null?'':priceTone(dollars);
}

function alertTime(iso){
    const ts=Date.parse(iso);
    if(!Number.isFinite(ts))return 'Not recorded';
    const value=make('time',scanTime.format(ts)+' ET');value.dateTime=iso;
    return value;
}

let inspectedAlertKey=null,alertReturnY=null,alertHeightMotion=null,stopAlertSettle=null;
const alertStage=$('dd-alert-stage'),alertTrack=$('dd-alert-track');
const alertSummary=$('dd-alert-summary'),alertInspector=$('dd-alert-inspector'),alertBack=$('dd-alert-back');
const alertDetailBody=$('dd-alert-detail-body');
const alertReducedMotion=matchMedia('(prefers-reduced-motion: reduce)');

function changeAlertPane(open,focus,{instant=false}={}){
    stopAlertSettle?.();
    const animated=!instant&&!alertReducedMotion.matches&&alertStage.getClientRects().length>0;
    const from=alertStage.getBoundingClientRect().height;
    alertHeightMotion?.cancel();
    alertStage.toggleAttribute('data-alert-instant',!animated);
    alertStage.dataset.view=open?'detail':'list';
    alertSummary.inert=open;
    alertInspector.inert=!open;
    const to=alertStage.getBoundingClientRect().height;
    alertStage.removeAttribute('data-alert-instant');
    if(animated&&alertStage.animate&&Math.abs(from-to)>.5){
        alertHeightMotion=alertStage.animate([{height:from+'px'},{height:to+'px'}],
            {duration:420,easing:'cubic-bezier(.22,1,.36,1)'});
    }
    const finish=()=>{
        stopAlertSettle?.();
        if(!open)alertDetailBody.replaceChildren();
        if(alertStage.getClientRects().length&&
            (document.activeElement===document.body||alertStage.contains(document.activeElement)))focus?.();
    };
    if(!animated){finish();return;}
    const onEnd=event=>{
        if(event.target===alertTrack&&event.propertyName==='transform')finish();
    };
    // If the browser never settles the slide, do not leave the active
    // controls offscreen and the visible ones inert.
    const fallback=setTimeout(()=>{
        alertStage.setAttribute('data-alert-instant','');
        alertHeightMotion?.cancel();
        alertTrack.getBoundingClientRect();
        alertStage.removeAttribute('data-alert-instant');
        finish();
    },500);
    stopAlertSettle=()=>{
        clearTimeout(fallback);
        alertTrack.removeEventListener('transitionend',onEnd);
        stopAlertSettle=null;
    };
    alertTrack.addEventListener('transitionend',onEnd);
}
function paintAlertDetail(title,detail){
    const titleEl=$('dd-alert-detail-title');
    const expAt=title.indexOf(' · EXP:');
    const head=expAt>0?title.slice(0,expAt):title;
    const strikeAt=head.indexOf(' · $');
    const parts=[];
    if(strikeAt>0){
        const strike=make('span',head.slice(strikeAt+3));strike.className='dd-alert-detail-strike';
        parts.push(head.slice(0,strikeAt+3),strike);
    }else parts.push(head);
    if(expAt>0){
        const exp=make('span',title.slice(expAt+3));exp.className='dd-alert-detail-exp';
        parts.push(exp);
    }
    titleEl.replaceChildren(...parts);
    alertDetailBody.replaceChildren(detail);
}
function inspectAlert(key,title,detail){
    if(inspectedAlertKey!==null)return;
    inspectedAlertKey=key;
    paintAlertDetail(title,detail);
    changeAlertPane(true,()=>{
        const inset=parseFloat(getComputedStyle(alertStage).getPropertyValue('--dd-deck-inset'))||0;
        const top=alertBack.getBoundingClientRect().top;
        if(top<inset+8){
            alertReturnY=scrollY;
            window.scrollBy({top:top-inset-16,behavior:'instant'});
        }
        alertBack.focus({preventScroll:true});
    });
}
function alertListTrigger(key){
    const row=[...$('dd-alert-list').children].find(item=>item.dataset.alertKey===key);
    return row?.querySelector('.dd-alert-trigger')||$('dd-alert-filters').querySelector('[aria-pressed="true"]');
}
function exitAlert({restore=true,instant=false}={}){
    if(inspectedAlertKey===null)return;
    const key=inspectedAlertKey;
    const y=alertReturnY;
    inspectedAlertKey=null;
    alertReturnY=null;
    changeAlertPane(false,restore?()=>{
        if(y!==null)window.scrollTo({top:y,behavior:'instant'});
        alertListTrigger(key)?.focus({preventScroll:true});
    }:null,{instant});
}
alertInspector.addEventListener('bcs:alert-history-leave',event=>{
    if(inspectedAlertKey===null)return;
    event.detail.opener=alertListTrigger(inspectedAlertKey);
    event.detail.scrollY=alertReturnY??scrollY;
    exitAlert({restore:false,instant:true});
});
alertBack.addEventListener('click',()=>exitAlert());
document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.defaultPrevented||inspectedAlertKey===null||!alertStage.getClientRects().length)return;
    if(event.target!==document.body&&!alertStage.contains(event.target))return;
    event.preventDefault();
    exitAlert();
});

function renderLockedEngine(symbol){
    const root=$('dd-alert-list');
    root.removeAttribute('aria-busy');
    $('dd-alert-progress').textContent='';
    $('dd-open-alerts').textContent='';
    $('dd-alert-count').textContent=symbol+' is locked in your plan';
    if(inspectedAlertKey!==null)exitAlert({instant:true});
    alertSignature='locked:'+symbol+':'+(access?.plan||'');
    const offer=lockedEngineOffer(symbol,access);
    const panel=make('div');panel.className='dd-locked-engine';
    // One frosted card instead of text floating in the alert list. The
    // coverage rail does the explaining: every live engine as a tick,
    // gold where this plan reaches, faint where it doesn't, and the
    // engine you're looking at ringed. No blurred alerts, because the
    // honest version of "you don't have this" is a map, not a tease.
    const head=make('div');head.className='dd-locked-head';
    const mark=make('span');mark.className='dd-locked-mark';mark.append(tickerLogo(symbol));
    const name=make('div');name.className='dd-locked-name';
    name.append(make('strong',symbol),make('span','Signal Engine · Live'));
    const pill=make('span');pill.className='dd-locked-pill';
    pill.append(lockMark(),make('span','Locked'));
    head.append(mark,name,pill);
    const line=make('p',offer.line);line.className='dd-locked-line';
    const rail=make('div');rail.className='dd-locked-rail';
    rail.setAttribute('role','img');
    const mine=access?.entitled||[], fleet=access?.display||LIVE_TICKERS;
    rail.setAttribute('aria-label',(access?.label||'Your plan')+' covers '+mine.length+' of '+fleet.length+' engines. '+symbol+' is not one of them.');
    for(const ticker of fleet){
        const tick=make('span');
        tick.className='dd-locked-tick'+(mine.includes(ticker)?' yours':'')+(ticker===symbol?' here':'');
        tick.title=ticker;
        rail.append(tick);
    }
    const count=make('p');count.className='dd-locked-count';
    const yours=make('span');yours.className='dd-locked-count-yours';
    yours.textContent=(access?.label||'Your plan')+' · '+mine.length+' of '+fleet.length;
    count.append(yours,make('span','Chart open · Alerts, stops, targets locked'));
    const link=make('a',offer.action+' ↗');link.className='dd-locked-action';link.href=offer.href;
    panel.append(head,line,rail,count,link);
    root.replaceChildren(panel);
}
function lockMark(){
    const span=make('span');span.className='dd-lock';span.setAttribute('aria-hidden','true');
    span.innerHTML='<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor" stroke="none"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
    return span;
}
function filterAlerts(motion=false){
    if(choice!=='all'&&isLocked(choice)){renderLockedEngine(choice);return;}
    if(!alerts)return;
    const root=$('dd-alert-list'),progress=$('dd-alert-progress');
    root.removeAttribute('aria-busy');
    const matching=alerts.rows.filter(row=>choice==='all'||row.symbol===choice);
    const open=matching.filter(row=>!row.closed).length;
    $('dd-open-alerts').textContent=open?String(open):'';
    const rows=matching.filter(row=>status==='all'||(status==='closed')===!!row.closed).slice(0,6);
    const signature=JSON.stringify([alerts.unavailable,alerts.filtered,rows]);
    if(signature===alertSignature){alertPnlRefresh.forEach(refresh=>refresh());return;}
    const paint=++alertPaint;
    alertSignature=signature;alertPnlRefresh=[];
    progress.textContent='';
    if(inspectedAlertKey!==null&&!rows.some(row=>row.key===inspectedAlertKey))exitAlert();
    $('dd-alert-count').textContent=rows.length+' recent alerts';
    if(!rows.length){
        // An empty alert list is a state of the session, not a stray
        // sentence. The first line says where the market is, the
        // second says when signals return, and the mark only lights
        // while the engines are actually watching.
        const message=alerts.unavailable?'Alerts are temporarily unavailable. Check back in a few minutes.':noAlertsMessage();
        const cut=message.indexOf('. ');
        const empty=make('div');empty.className='dd-alert-empty';
        empty.dataset.state=alerts.unavailable?'unavailable':message.startsWith('No signals yet')?'watching':'closed';
        const mark=make('span');mark.className='dd-empty-mark';mark.setAttribute('aria-hidden','true');
        empty.append(mark,make('strong',cut>0?message.slice(0,cut+1):message));
        if(cut>0)empty.append(make('span',message.slice(cut+2)));
        empty.lastChild.className=cut>0?'dd-empty-next':'';
        root.replaceChildren(empty);if(motion)playDashboardMotion(root);return;
    }
    root.replaceChildren(...rows.map(row=>{
        const item=make('div');item.className='dd-alert';item.dataset.alertKey=row.key;
        const summary=make('button');summary.type='button';summary.className='dd-alert-trigger';
        summary.setAttribute('aria-controls','dd-alert-inspector');
        const direction=String(row.direction||'').toUpperCase();
        const identity=make('span');identity.className='dd-alert-identity';
        const expShort=row.expiration?String(row.expiration).slice(5).replace('-','/'):null;
        const titleEl=make('strong');titleEl.className='dd-alert-row-title';
        const dirEl=make('span',direction);
        const strikeEl=make('span','$'+row.strike);strikeEl.className='dd-alert-detail-strike';
        titleEl.append(row.symbol+' · ',dirEl);
        if(row.strike>0)titleEl.append(' · ',strikeEl);
        if(expShort)titleEl.append(' · '+expShort);
        identity.append(titleEl);
        if(row.label)identity.append(make('span',row.label));
        const targets=make('div');targets.className='dd-alert-targets';
        // Every column keeps a mark row under its number, filled
        // or not, so the four numbers share one baseline and
        // nothing moves when a target lands. A check means the
        // target was reached. The stop turns red only when it
        // actually fired. A red cross under the stop means TP3
        // finished the trade and the stop never will fire, so
        // the stop number itself stays white. A trade that
        // reached TP1 and then stopped keeps its check and its
        // red stop, because both really happened, while a time
        // close earns no mark and no red it did not earn.
        const outcomeMark=kind=>{
            const mark=make('i');mark.className='dd-alert-mark';mark.setAttribute('aria-hidden','true');
            if(kind)mark.dataset.mark=kind;
            if(kind==='check')mark.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6.5"/></svg>';
            if(kind==='cross')mark.innerHTML='<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';
            return mark;
        };
        const stop=make('span');stop.className='dd-alert-target dd-alert-stop';
        const stopHit=!!row.stop?.hit;
        const finalHit=!!row.levels[2]?.hit;
        stop.dataset.hit=String(stopHit);
        if(finalHit&&!stopHit)stop.dataset.settled='tp3';
        stop.append(make('span','Stop loss'),make('b',row.stop?.level==null?'—':currency.format(row.stop.level)),
            outcomeMark(finalHit&&!stopHit?'cross':null));
        if(stopHit)stop.title='Stop loss hit';
        else if(finalHit)stop.title='TP3 reached, stop never hit';
        else if(row.stop?.live)stop.title='Live trailing stop';
        if(stopHit||finalHit){
            const spoken=make('span',stopHit?'stop loss hit':'TP3 reached, stop never hit');
            spoken.className='dd-visually-hidden';stop.append(spoken);
        }
        targets.append(stop);
        row.levels.forEach(({level,hit},i)=>{
            const label='TP'+(i+1);
            const target=make('span');target.className='dd-alert-target dd-alert-tp'+(i+1);
            target.dataset.hit=String(hit);
            target.append(make('span',label),make('b',level==null?'—':currency.format(level)),
                outcomeMark(hit?'check':null));
            if(hit){
                target.title=label+' reached';
                const spoken=make('span',label+' reached');
                spoken.className='dd-visually-hidden';target.append(spoken);
            }
            targets.append(target);
        });
        const badge=make('span');badge.className='dd-alert-pnl';
        // A settled figure stays bare. A figure derived from a modeled
        // or unprovenanced premium carries its estimate label in the
        // list, the same honesty the detail gives each leg, and a
        // closed row with no honest number names the missing premium
        // instead of showing a bare dash.
        const closedLabel=row.pnlEstimated?'P&L est.'
            :row.pnl==null?(row.pnlMissing==='exit'?'No exit premium'
                :row.pnlMissing==='entry'?'No entry premium':'No premiums')
            :'Realized P&L';
        const value=make('strong'),pnlLabel=make('small',row.closed?closedLabel:'Open P&L est.');
        if(row.closed&&!row.pnlEstimated&&row.pnl!=null)pnlLabel.className='dd-visually-hidden';
        if(row.pnlEstimated)badge.title='Estimated from the entry and exit premiums. Open the alert for each premium source.';
        if(row.closed&&row.pnl==null)badge.classList.add('dd-alert-pnl-missing');
        badge.append(value,pnlLabel);
        setAlertPnl(value,row.pnl);
        const markNote=make('p',row.entryPremiumKind==='modeled'
            ?'Entry premium is modeled, so open P&L is unavailable.'
            :Number.isFinite(row.entryPremium)&&row.entryPremiumKind!=='real'
                ?'Entry premium source is unproven, so open P&L is unavailable.'
                :'Recorded entry premium unavailable.');
        function showEstimate(estimate){
            if(estimate&&Number.isFinite(estimate.dollars)&&Number.isFinite(estimate.markedAt)){
                const asOf=scanTime.format(estimate.markedAt)+' ET';
                setAlertPnl(value,estimate.dollars);
                pnlLabel.textContent=estimate.fresh?'Open P&L est.':'Last scan P&L';
                badge.title='Scanner premium as of '+asOf;
                markNote.textContent='Scanner premium '+currency.format(estimate.mark)+' · '+asOf+' · P&L per contract';
            }else{
                setAlertPnl(value,null);
                pnlLabel.textContent='Open P&L est.';
                badge.removeAttribute('title');
                markNote.textContent='No usable scanner premium recorded since this alert opened.';
            }
        }
        if(row.readOpenPnl){
            value.textContent='Loading…';
            markNote.textContent='Checking the scanner for the latest premium.';
            value.classList.add('bcs-skeleton','dd-sk-pnl');
            let pending=false;
            const refresh=async()=>{
                if(!item.isConnected||pending)return;
                pending=true;
                let timer;
                try {
                    // The pricing module and quote are separate awaits. A
                    // stuck module must not keep the visible progress forever.
                    const estimate=await Promise.race([row.readOpenPnl(),new Promise(resolve=>{
                        timer=setTimeout(()=>resolve(null),14000);
                    })]);
                    if(item.isConnected)showEstimate(estimate);
                }catch{if(item.isConnected)showEstimate(null);}
                finally{clearTimeout(timer);pending=false;value.classList.remove('bcs-skeleton','dd-sk-pnl');}
            };
            alertPnlRefresh.push(refresh);
        }
        const arrow=make('span','›');arrow.className='dd-alert-chevron';arrow.setAttribute('aria-hidden','true');
        const premium=value=>Number.isFinite(value)&&value>=0?currency.format(value):'Not recorded';
        // Each leg carries its own provenance word when the row proves
        // one, so a modeled exit never reads as a real quote beside a
        // real entry. The number itself stays bare and large.
        const premiumLabel=(label,value,kind)=>Number.isFinite(value)&&value>=0&&(kind==='real'||kind==='modeled')
            ?label+' · '+kind:label;
        summary.append(tickerLogo(row.symbol),identity,badge,arrow);
        const detail=make('div');detail.className='dd-alert-detail';
        const descriptor=[row.label,row.name].filter(Boolean).join(' · ');
        if(descriptor)detail.append(make('p',descriptor));
        const execution=make('div');execution.className='dd-alert-detail-facts';
        const fact=(label,value)=>{
            const wrapper=make('span');
            wrapper.append(make('small',label),typeof value==='string'?make('strong',value):value);
            return wrapper;
        };
        execution.append(fact('Entry time',alertTime(row.entryAt)),
            fact(premiumLabel('Entry premium',row.entryPremium,row.entryPremiumKind),premium(row.entryPremium)),
            fact('Exit time',row.closed?alertTime(row.exitAt):'Pending'),
            fact(row.closed?premiumLabel('Exit premium',row.exitPremium,row.exitPremiumKind):'Exit premium',
                row.closed?premium(row.exitPremium):'Pending'));
        detail.append(execution);
        const plans=make('section');plans.className='dd-alert-detail-targets';
        plans.append(make('h4','Stop loss and targets'),
            (row.levels.some(({level,hit})=>level!=null||hit)||row.stop?.level!=null)?targets:make('p','Not recorded'));
        detail.append(plans);
        if(!row.closed)detail.append(markNote);
        const link=make('a',alerts.filtered?'View '+row.symbol+' chart ↗':'Open in History ↗');link.className='dd-link';
        if(alerts.filtered){
            link.href='#tv-spy-chart';link.addEventListener('click',event=>{event.preventDefault();exitAlert({restore:false});selectSymbol(row.symbol,true);});
        }else link.href='/trade-desk.html?'+new URLSearchParams({historyTicker:row.symbol})+'#history';
        detail.append(link);
        item.append(summary);
        const expDate=row.expiration?new Date(row.expiration+'T12:00:00'):null;
        const expText=expDate?expDate.toLocaleDateString('en-US',{month:'short'})+' '+expDate.getDate()+(['th','st','nd','rd'][(expDate.getDate()%100>10&&expDate.getDate()%100<14)?0:Math.min(expDate.getDate()%10,4)]||'th')+' '+expDate.getFullYear():null;
        const detailTitle=[row.symbol,direction||null,row.strike>0?'$'+row.strike+' STRIKE':null,expText?'EXP: '+expText.toUpperCase():null].filter(Boolean).join(' · ');
        summary.addEventListener('click',()=>inspectAlert(row.key,detailTitle,detail));
        if(inspectedAlertKey===row.key)paintAlertDetail(detailTitle,detail);
        return item;
    }));
    if(alertPnlRefresh.length){
        progress.textContent='Loading P&L…';
        Promise.allSettled(alertPnlRefresh.map(refresh=>refresh())).then(()=>{
            if(paint===alertPaint)progress.textContent='';
        });
    }
    if(motion)playDashboardMotion(root);
}
function selectSymbol(symbol,scroll=false){
    if(symbol!=='all'&&!/^[A-Z0-9]{1,6}$/.test(symbol||''))return;
    const changed=choice!==symbol;
    choice=symbol;
    if(symbol!=='all'&&!tape.querySelector('[data-symbol="'+symbol+'"]'))addTicker(symbol);
    for(const btn of tape.children)btn.setAttribute('aria-pressed',String(btn.dataset.symbol===choice));
    if(changed)filterAlerts(true);
    if(scroll){started=true;document.getElementById('tv-spy-chart').scrollIntoView({block:'start',behavior:dashboardScrollBehavior()});}
    if(changed||scroll)loadChart(true);
}
function addTicker(symbol){
    const btn=make('button');btn.type='button';btn.dataset.symbol=symbol;btn.setAttribute('aria-pressed',String(symbol===choice));
    const locked=symbol!=='all'&&isLocked(symbol);
    if(locked){btn.classList.add('dd-tape-locked');btn.setAttribute('aria-label',symbol+', locked in your plan');}
    btn.append(tickerLogo(symbol),make('b',symbol==='all'?(access?.locked.length?'Yours':'All'):symbol));
    if(locked)btn.append(lockMark());
    btn.addEventListener('click',()=>selectSymbol(symbol));tape.append(btn);
}
function renderTape(){
    tape.replaceChildren();
    ['all',...symbols].forEach(addTicker);
    tape.querySelector('.dd-tape-locked')?.classList.add('dd-tape-lock-start');
    const note=$('dd-access-note');
    if(!note||!access)return;
    note.replaceChildren();
    if(access.viewAs){
        note.append(make('span',(access.label||access.viewAs)+' preview · '+access.locked.length+' locked · '));
        const exit=make('a','Staff view');exit.href=location.pathname;note.append(exit);
    }else if(access.locked.length&&access.label){
        note.textContent=access.label+' · '+access.entitled.length+(access.entitled.length===1?' engine':' engines')+' · '+access.locked.length+' locked';
    }else if(access.isStaff){
        note.textContent='Staff · the whole fleet, NVDA included';
    }
}
function applyAccess(next){
    if(!next)return;
    access=next;symbols=access.display.slice();
    if(choice!=='all'&&!symbols.includes(choice))choice='all';
    renderTape();renderBreadth();filterAlerts();
}
function renderBreadth(){
    if (!Array.isArray(window.bcsDashboardQuotes)) return;
    const stat=$('dd-breadth');
    stat.classList.remove('bcs-skeleton','dd-sk-stat');
    stat.removeAttribute('aria-busy');
    const all=window.bcsDashboardQuotes.filter(q=>symbols.includes(q.sym)&&Number.isFinite(q.change)&&q.asOf>0);
    const valid=all.filter(q=>etDate.format(new Date(q.asOf*1000))===etDate.format(new Date(Math.max(...all.map(row=>row.asOf))*1000)));
    const advancing=valid.filter(q=>q.change>0), falling=valid.filter(q=>q.change<0);
    stat.textContent=valid.length?advancing.length+' / '+valid.length:'—';
    $('dd-breadth-detail').textContent=valid.length?advancing.length+' up · '+falling.length+' down · '+(valid.length-advancing.length-falling.length)+' unchanged, among signal channels with quotes.':'No comparable channel quotes are available.';
}
function renderSectors(motion=false){
    const root=$('dd-sector-list'), detail=$('dd-sector-detail'), summary=$('dd-final-sector');
    root.removeAttribute('aria-busy');
    const rows=sectorRange==='week'?weekly:(sectorCapture?.rows||[]);
    const valid=rows.filter(r=>r.relative_return_pct!=null&&r.relative_return_pct!==''&&Number.isFinite(Number(r.relative_return_pct)))
        .sort((a,b)=>Number(b.relative_return_pct)-Number(a.relative_return_pct));
    detail.hidden=true;detail.replaceChildren();
    if(!valid.length){
        if(summary) summary.textContent='Sector moves unavailable';
        const note=make('p',sectorRange==='week'?'No weekly averages available.':'No comparable sector data.');note.className='dd-state';
        root.replaceChildren(note);if(motion)playDashboardMotion(root);return;
    }
    const entries=[...new Set([...valid.slice(0,3),valid.at(-1)])];
    const hi=Math.max(1,...entries.map(r=>Math.abs(r.relative_return_pct)));
    const names={'Communication Services':'Communication','Consumer Discretionary':'Consumer Disc.','Information Technology':'Technology'};
    if(summary) {
        const extremes=[...new Set([valid[0],valid.at(-1)])];
        summary.textContent=extremes.map(row=>(names[row.sector_name]||row.sector_name||row.etf)+' '+fmtPct(Number(row.relative_return_pct))).join(' · ');
    }
    $('dd-context-leader').textContent=(names[valid[0].sector_name]||valid[0].sector_name||valid[0].etf)+' '+fmtPct(Number(valid[0].relative_return_pct));
    root.replaceChildren(...entries.map(row=>{
        const btn=make('button'), pct=Number(row.relative_return_pct);
        btn.type='button';btn.className='dd-sector-row';btn.setAttribute('aria-expanded',String(sectorChoice===row.etf));
        const track=make('span'),bar=make('i');
        track.className='dd-sector-track';track.setAttribute('aria-hidden','true');
        bar.className=pct<0?'negative':'positive';bar.style.setProperty('--score',Math.abs(pct)/hi*48+'%');track.append(bar);
        const value=make('strong',fmtPct(pct));value.className=pct<0?'negative':'positive';
        btn.append(make('span',names[row.sector_name]||row.sector_name||row.etf),track,value);
        const link=make('a','Explore '+row.etf+' in Trade Desk ↗');
        link.className='dd-link';link.href='/trade-desk.html?'+new URLSearchParams({researchSector:row.etf})+'#sectors';
        if(sectorChoice===row.etf){detail.append(make('p',sectorRange==='week'?'Average relative move across five available sessions.':'Move relative to SPY.'),link);detail.hidden=false;}
        btn.addEventListener('click',()=>{sectorChoice=sectorChoice===row.etf?'':row.etf;renderSectors(true);root.children[entries.indexOf(row)]?.focus({preventScroll:true});});
        return btn;
    }));
    if(motion)playDashboardMotion(sectorChoice?detail:root);
}
async function loadSentiment(){
    const root=$('dd-sentiment-days'),word=$('dd-sentiment-word');
    try{
        const response=await fetch('https://production.dataviz.cnn.io/index/fearandgreed/graphdata',{signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw Error();
        const data=await response.json();
        const good=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100;
        const recent=(data.fear_and_greed_historical?.data||[]).filter(r=>good(r.y)&&Number.isFinite(r.x)).sort((a,b)=>a.x-b.x).slice(-5);
        const current=data.fear_and_greed;
        const latest=recent.at(-1);
        if(good(current?.score)){
            const stamp=Date.parse(current.timestamp);
            const entry={x:Number.isFinite(stamp)?stamp:Date.now(),y:current.score,rating:current.rating};
            if(latest&&etDate.format(latest.x)===etDate.format(entry.x)) recent[recent.length-1]=entry;
            else recent.push(entry);
        }
        sentiment=recent.slice(-5);if(!sentiment.length)throw Error();
        const display=(i)=>{
            const item=sentiment[i],score=Math.round(item.y);
            $('dd-sentiment-score').firstChild.replaceWith(document.createTextNode(score+' '));
            $('dd-sentiment-history').style.setProperty('--sentiment',score+'%');
            word.textContent=(item.rating||'CNN Fear & Greed')+' · '+etShort.format(item.x);
            [...root.children].forEach((btn,idx)=>btn.setAttribute('aria-pressed',String(idx===i)));
        };
        root.replaceChildren(...sentiment.map((item,i)=>{
            const btn=make('button');btn.type='button';btn.className='dd-sentiment-day';
            const bar=make('i');bar.style.setProperty('--height',item.y+'%');
            btn.append(make('span',String(Math.round(item.y))),bar,make('span',etWeekday.format(item.x)));
            btn.addEventListener('click',()=>display(i));return btn;
        }));
        display(sentiment.length-1);
    }catch{
        word.textContent='CNN sentiment is unavailable.';
        $('dd-sentiment-history').classList.add('dd-sentiment-unavailable');
        $('dd-sentiment-score').querySelector('.dd-sk-stat')?.replaceWith(document.createTextNode('— '));
    }finally{$('dd-sentiment-score').removeAttribute('aria-busy');}
}
function ensureSentiment(){
    if(!sentimentRequest)sentimentRequest=loadSentiment().finally(()=>{sentimentRequest=null;});
    return sentimentRequest;
}
function paintSession(){
    const now=new Date(),hr=now.getHours();
    $('dashDate').textContent=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'}).format(now);
    $('greetingText').textContent=hr<12?'Good Morning':hr<17?'Good Afternoon':'Good Evening';
    const [hours,mins]=etTime.format(now).split(':').map(Number);
    const thresholds=[240,570,765,900,960], stamp=hours*60+mins;
    const weekend=['Sat','Sun'].includes(etWeekday.format(now));
    const next=thresholds.findIndex(t=>t>stamp);
    const active=next<0?4:Math.max(0,next-1);
    const position=weekend||next===0?0:next<0?100:25*(active+(stamp-thresholds[active])/(thresholds[next]-thresholds[active]));
    const rail=$('sessRailWrap');
    rail.style.setProperty('--rail-position',position+'%');rail.style.setProperty('--rail-position-mobile',position+'%');
    rail.dataset.inactive=String(weekend||stamp<240);
    $('sessRailFill').style.width=position+'%';
    [...$('sessRailMarks').children].forEach((mark,i)=>mark.classList.toggle('now',!weekend&&i===active));
}
async function sectorWeek(){
    if(weekFetch)return weekFetch;
    weekFetch=(async()=>{
        const client=await getSupabase();
        const threshold=new Date(Date.now()-9*86400000).toISOString().slice(0,10);
        const {data,error}=await client.from('sector_flow_daily').select('market_date,sector_name,etf,close_relative_return_pct').eq('timeframe','session')
            .gte('market_date',threshold).order('market_date',{ascending:false}).limit(121);
        if(error||!Array.isArray(data))return;
        const days=[...new Set(data.map(row=>row.market_date))].slice(0,5);
        const groups=new Map();
        for(const row of data){
            if(!days.includes(row.market_date)||row.close_relative_return_pct==null||!Number.isFinite(Number(row.close_relative_return_pct)))continue;
            const group=groups.get(row.etf)||{etf:row.etf,sector_name:row.sector_name,values:new Map()};
            group.values.set(row.market_date,Number(row.close_relative_return_pct));groups.set(row.etf,group);
        }
        weekly=[...groups.values()].filter(group=>group.values.size===5).map(group=>({...group,
            relative_return_pct:[...group.values.values()].reduce((sum,n)=>sum+n,0)/5}));
    })().catch(()=>{});
    return weekFetch;
}

if(widget&&tape){
    renderTape();
    document.addEventListener('bcs:dashboard-access',event=>applyAccess(event.detail));
    if(window.bcsDashboardAccess)applyAccess(window.bcsDashboardAccess);
    tape.addEventListener('keydown',event=>{
        const items=[...tape.querySelectorAll('button')], index=items.indexOf(event.target);
        if(index<0||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
        event.preventDefault();
        const next=event.key==='Home'?0:event.key==='End'?items.length-1:Math.min(items.length-1,Math.max(0,index+(event.key==='ArrowRight'?1:-1)));
        items[next].focus();items[next].click();
    });
    const chartRegion=$('tv-spy-chart');
    const observer=new IntersectionObserver(entries=>{
        if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();if(!started){started=true;loadChart();}}
    },{rootMargin:'160px'});
    observer.observe(chartRegion);
    document.getElementById('dashboard-market-spy')?.addEventListener('click',()=>selectSymbol('SPY',true));
    document.addEventListener('bcs:dashboard-symbol',event=>selectSymbol(event.detail?.symbol,event.detail?.scroll));
    document.querySelectorAll('[data-db-chart-range]').forEach(btn=>{
        btn.setAttribute('aria-pressed',String(btn.dataset.dbChartRange===chartRange));
        btn.addEventListener('click',()=>{
            if(chartRange===btn.dataset.dbChartRange)return;chartRange=btn.dataset.dbChartRange;
            try{localStorage.setItem('bcs-chart-timeframe',chartRange);}catch{}
            document.querySelectorAll('[data-db-chart-range]').forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
            loadChart(true);
        });
    });
    const scrub=$('db-chart-scrub');
    let resizeFrame=0;
    new ResizeObserver(()=>{
        cancelAnimationFrame(resizeFrame);
        resizeFrame=requestAnimationFrame(()=>{
            if (shown.length && drawPlot(shown,displayedRange)) {
                readPoint(Number(scrub.value),!$('db-chart-readout').hidden,true);
            }
        });
    }).observe(widget);
    // The scrub is a range input for the keyboard, but a native
    // range only drags by its thumb, and this thumb is invisible
    // and parked at the last bar. On a phone that meant touching
    // the chart did nothing unless the finger found that one spot.
    // Pointer handling owns the gesture instead: wherever the
    // finger lands is where the beam goes, measured once per
    // gesture, nearest bar by binary search, placed instantly so
    // the beam sits under the finger. touch-action stays pan-y,
    // so a vertical swipe still scrolls the page and cancels the
    // scrub rather than fighting it.
    let scrubbing=false,scrubRect=null,scrubX=0,scrubStart=null,scrubValue=0,scrubPointerFocus=false;
    const setScrubPointerFocus=value=>{scrubPointerFocus=value;scrub.classList.toggle('scrub-pointer-focus',value);};
    const scrubIndex=clientX=>{
        const x=clientX-scrubRect.left;
        let lo=0,hi=rendered.length-1;
        while(lo<hi){
            const mid=(lo+hi)>>1;
            if(rendered[mid][0]<x)lo=mid+1;else hi=mid;
        }
        if(lo>0&&Math.abs(rendered[lo-1][0]-x)<Math.abs(rendered[lo][0]-x))lo--;
        return lo;
    };
    scrub.addEventListener('pointerdown',event=>{
        if(!rendered.length)return;
        scrubRect=widget.getBoundingClientRect();
        scrubX=event.clientX;
        scrubStart={x:event.clientX,y:event.clientY,id:event.pointerId};
        scrubValue=scrub.value;setScrubPointerFocus(true);
        // A mouse claims at once. A finger waits for direction:
        // horizontal belongs to the scrub, vertical scrolls the
        // page, and a tap still lands on the bar it touched.
        if(event.pointerType==='mouse'){
            event.preventDefault();
            scrubbing=true;
            try{scrub.setPointerCapture(event.pointerId);}catch{}
            scrub.focus({preventScroll:true});
            readPoint(scrubIndex(scrubX),true,true);
        }
    });
    scrub.addEventListener('pointermove',event=>{
        if(!rendered.length)return;
        if(scrubbing){scrubX=event.clientX;readPoint(scrubIndex(scrubX),true,true);return;}
        if(scrubStart&&event.pointerId===scrubStart.id){
            const dx=event.clientX-scrubStart.x,dy=event.clientY-scrubStart.y;
            if(Math.hypot(dx,dy)<6)return;
            if(Math.abs(dy)>Math.abs(dx)){scrubStart=null;return;}
            scrubbing=true;
            scrubX=event.clientX;
            try{scrub.setPointerCapture(event.pointerId);}catch{}
            scrub.focus({preventScroll:true});
            readPoint(scrubIndex(scrubX),true,true);
            return;
        }
        if(event.pointerType!=='mouse'||event.buttons)return;
        scrubRect=widget.getBoundingClientRect();
        // A mouse reads the bar under it. The readout already
        // answers instantly, so the beam lands instantly too,
        // instead of trailing dozens of bars behind the pointer.
        readPoint(scrubIndex(event.clientX),true,true);
    });
    const endScrub=event=>{
        if(scrubStart&&event?.pointerId===scrubStart.id&&!scrubbing){
            scrubX=event.clientX;
            scrub.focus({preventScroll:true});
            readPoint(scrubIndex(scrubX),true,true);
        }
        scrubbing=false;scrubStart=null;
    };
    scrub.addEventListener('pointerup',endScrub);
    scrub.addEventListener('pointercancel',()=>{scrubbing=false;scrubStart=null;});
    // The native thumb mapping still fires input during a gesture
    // and would overwrite the finger's index with its own offset
    // one. While scrubbing, the finger wins; the keyboard path
    // through input stays untouched.
    scrub.addEventListener('input',()=>{
        if(scrubbing)readPoint(scrubIndex(scrubX),true,true);
        else if(scrubStart)scrub.value=scrubValue;
        else readPoint(Number(scrub.value),true);
    });
    scrub.addEventListener('keydown',()=>setScrubPointerFocus(false));
    scrub.addEventListener('focus',()=>readPoint(Number(scrub.value),true));
    scrub.addEventListener('blur',()=>{setScrubPointerFocus(false);readPoint(Number(scrub.value),false);});
    scrub.addEventListener('pointerleave',event=>{
        if(scrubbing)return;
        // A mouse click focuses the scrub as an implementation
        // detail, so leaving the chart still clears the readout.
        // Keyboard focus and a touch tap keep their point pinned.
        const keyboardPinned=document.activeElement===scrub&&!scrubPointerFocus;
        if(event.pointerType==='mouse'&&!keyboardPinned)readPoint(Number(scrub.value),false);
        else if(document.activeElement!==scrub)readPoint(Number(scrub.value),false);
    });
    document.querySelectorAll('[data-db-alert]').forEach(btn=>btn.addEventListener('click',()=>{
        if(status===btn.dataset.dbAlert)return;
        status=btn.dataset.dbAlert;document.querySelectorAll('[data-db-alert]').forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
        filterAlerts(true);
    }));
    document.addEventListener('bcs:dashboard-alerts',event=>{alerts=event.detail;filterAlerts();});
    const narrow=matchMedia('(max-width:700px)'), toggle=$('dd-context-toggle');
    const sentimentDetails=$('dd-sentiment-history');
    const layout=(open)=>{
        const visible=!narrow.matches||open;
        toggle.setAttribute('aria-expanded',String(visible));
        $('dd-context-body').hidden=!visible;$('dd-sector-range').hidden=!visible;
        toggle.closest('aside').classList.toggle('dd-context-open',visible);
    };
    const applyContextDefaults=()=>{
        layout(false);
        sentimentDetails.open=!narrow.matches;
    };
    applyContextDefaults();
    narrow.addEventListener('change',applyContextDefaults);
    toggle.addEventListener('click',()=>{
        const open=toggle.getAttribute('aria-expanded')!=='true';layout(open);
        if(open)playDashboardMotion($('dd-context-body'));
    });
    document.addEventListener('bcs:dashboard-sectors',event=>{sectorCapture=event.detail;renderSectors();});
    document.querySelectorAll('[data-sector-range]').forEach(btn=>btn.addEventListener('click',async()=>{
        if(sectorRange===btn.dataset.sectorRange)return;
        const id=++sectorRequest;
        sectorRange=btn.dataset.sectorRange;sectorChoice='';
        document.querySelectorAll('[data-sector-range]').forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
        if(sectorRange==='week')await sectorWeek();
        if(id===sectorRequest)renderSectors(true);
    }));
    const breadth=$('dd-breadth-toggle');
    breadth.addEventListener('click',()=>{
        const detail=$('dd-breadth-detail');detail.hidden=!detail.hidden;
        breadth.setAttribute('aria-expanded',String(!detail.hidden));
        breadth.querySelector('i').textContent=detail.hidden?'+':'−';
        if(!detail.hidden)playDashboardMotion(detail);
    });
    document.addEventListener('bcs:dashboard-quotes',renderBreadth);
    sentimentDetails.addEventListener('toggle',()=>{
        if(!sentimentDetails.open||document.documentElement.classList.contains('bcs-auth-pending'))return;
        if(!sentiment.length)ensureSentiment();
        playDashboardMotion($('dd-sentiment-days'));
    });
    const onReady=()=>ensureSentiment();
    if (document.documentElement.classList.contains('bcs-auth-pending')) document.addEventListener('bcs:dashboard-ready',onReady,{once:true});
    else if ($('dd-member-error').hidden) onReady();
    paintSession();setInterval(paintSession,60000);
    setInterval(paintChartFreshness,30000);
    document.addEventListener('visibilitychange',()=>{
        if(document.hidden){clearTimeout(chartTimer);return;}
        if(started)loadChart(false,{silent:true});
    });
    if(sectorCapture)renderSectors();
    renderBreadth();
}

function noAlertsMessage(){
  const now=new Date();
  const et=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'numeric',minute:'2-digit',hour12:false}).formatToParts(now);
  const get=t=>et.find(x=>x.type===t)?.value;
  const day=get('weekday'),mins=Number(get('hour'))*60+Number(get('minute'));
  if(day==='Sat'||day==='Sun')return 'Market is closed for the weekend. New signals start Monday at 9:30 AM ET.';
  if(mins<570)return 'Market opens at 9:30 AM ET. Signals appear here as setups trigger.';
  if(mins>=960)return 'Market is closed for today. New signals start tomorrow at 9:30 AM ET.';
  return 'No signals yet today. Setups are being watched and alerts appear here as they trigger.';
}

import {getSupabase} from '/src/lib/supabase-browser.js';

const $=id=>document.getElementById(id);
const widget=$('db-market-svg');
const tape=$('db-watch-list');
const zone='America/New_York';
const etDate=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
const etClock=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'});
const etTime=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const etShort=new Intl.DateTimeFormat('en-US',{timeZone:zone,month:'short',day:'numeric'});
const etWeekday=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short'});
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const symbols=['SPY','AAPL','AMZN','AMD','CRM','GOOGL','META','MSFT','NVDA','SPCX','TSLA','TSM'];
const logos={AAPL:'AAPL.svg',AMZN:'AMZN.png',AMD:'AMD.svg',CRM:'CRM.svg',GOOGL:'GOOGL.svg',META:'META.svg',MSFT:'MSFT.svg',NVDA:'NVDA.png',SPCX:'SPCX.png',SPY:'SPY.png',TSLA:'TSLA.svg',TSM:'TSM.svg'};
const endpoint='https://api.bluechipsignals.online/api/replay/bars';
const svgNS='http://www.w3.org/2000/svg';
const dims={left:7,right:571,top:18,bottom:184,width:578,height:200};
const cache=new Map();
let choice='all', chartRange='day', shown=[], rendered=[], status='all', requestId=0, started=false;
let sectorCapture=window.bcsDashboardSectorCapture||null, sectorRange='session', weekly=[];
let weekFetch=null;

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
        const d=new Date(row[0]);
        if(!Number.isFinite(d.valueOf())||etDate.format(d)!==day)continue;
        const t=etTime.format(d);
        if(t<'09:30'||t>='16:00')continue;
        map.set(row[0],{time:row[0],price:row[4],day});
    }
    return [...map.values()].sort((a,b)=>a.time-b.time);
}
async function readDay(symbol,day){
    const key=symbol+':'+day;
    const saved=cache.get(key);
    if(saved&&Date.now()-saved.at<(day===dates(1)[0]?60000:30*60000))return saved.promise;
    const promise=(async()=>{
        const response=await fetch(endpoint+'?'+new URLSearchParams({symbol,date:day}),{signal:AbortSignal.timeout(14000)});
        if(!response.ok)throw Error('Price bars unavailable');
        const data=await response.json();
        return tradableBars(data.bars,day);
    })();
    cache.set(key,{at:Date.now(),promise});
    try{return await promise;}catch(error){cache.delete(key);throw error;}
}
function svg(tag,attrs){
    const el=document.createElementNS(svgNS,tag);
    Object.entries(attrs).forEach(([key,value])=>el.setAttribute(key,String(value)));return el;
}
function readPoint(index,visible){
    const point=shown[index],xy=rendered[index];if(!point||!xy)return;
    const text=(chartRange==='week'?etShort.format(point.time)+' · ':'')+etClock.format(point.time)+' ET · '+currency.format(point.price);
    const output=$('db-chart-readout');output.textContent=text;output.hidden=!visible;
    const scrub=$('db-chart-scrub');scrub.value=String(index);scrub.setAttribute('aria-valuetext',text);
    $('db-chart-crosshair').setAttribute('visibility',visible?'visible':'hidden');
    const [x,y]=xy;
    $('db-chart-guide').setAttribute('x1',x);$('db-chart-guide').setAttribute('x2',x);
    $('db-chart-cursor').setAttribute('cx',x);$('db-chart-cursor').setAttribute('cy',y);
}
function paintChart(bars){
    shown=bars;
    const first=bars[0],last=bars.at(-1);
    const min=Math.min(...bars.map(b=>b.price)),max=Math.max(...bars.map(b=>b.price));
    const pad=Math.max((max-min)*.12,last.price*.0003),lo=min-pad,hi=max+pad;
    const daySpan=last.time-first.time||1;
    const pos=(b,i)=>chartRange==='day'?(b.time-first.time)/daySpan:i/(bars.length-1);
    rendered=bars.map((b,i)=>[
        dims.left+pos(b,i)*(dims.right-dims.left),
        dims.bottom-(b.price-lo)/(hi-lo)*(dims.bottom-dims.top)
    ]);
    const line=rendered.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');
    $('db-chart-line').setAttribute('d',line);
    $('db-chart-fill').setAttribute('d',line+' L'+dims.right+' '+dims.bottom+' L'+dims.left+' '+dims.bottom+' Z');
    const grid=[],prices=[];
    for(let i=0;i<5;i++){
        const y=dims.top+(dims.bottom-dims.top)*i/4;
        grid.push(svg('line',{x1:dims.left,x2:dims.right,y1:y,y2:y}));
        const tick=make('span',currency.format(hi-(hi-lo)*i/4));
        tick.style.top=(y/dims.height*100)+'%';prices.push(tick);
    }
    $('db-chart-grid').replaceChildren(...grid);$('db-price-axis').replaceChildren(...prices);
    const indices=chartRange==='day'?[0,Math.round((bars.length-1)/2),bars.length-1]
        :[...new Set([0,...bars.map((b,i)=>i&&b.day!==bars[i-1].day ? i : null).filter(i=>i!=null).slice(0,-1),bars.length-1])];
    $('db-time-axis').replaceChildren(...[...new Set(indices)].map((index,i,items)=>{
        const tick=make('span',chartRange==='day'?etClock.format(bars[index].time):etWeekday.format(bars[index].time));
        tick.className=i===0?'is-first':i===items.length-1?'is-last':i===Math.floor(items.length/2)?'is-middle':'';
        tick.style.left=(rendered[index][0]/dims.width*100)+'%';return tick;
    }));
    $('db-chart-frame').hidden=false;$('db-chart-state').hidden=true;
    $('db-chart-price').textContent=currency.format(last.price);
    const move=(last.price/first.price-1)*100;
    $('db-chart-move').textContent=fmtPct(move);$('db-chart-move').dataset.tone=priceTone(move);
    $('db-chart-move').title='Change from the first plotted price';
    const days=[...new Set(bars.map(b=>b.day))].length;
    $('db-chart-caption').textContent=(chartRange==='week'?days+' available sessions':etShort.format(last.time))+' · regular session ET';
    $('db-chart-scrub').max=String(bars.length-1);
    readPoint(bars.length-1,false);
}
async function loadChart(){
    if(!started)return;
    const symbol=choice==='all'?'SPY':choice, id=++requestId;
    const requested=chartRange;
    $('db-chart-title').textContent=symbol;
    $('db-chart-external').href='https://www.tradingview.com/chart/?symbol='+encodeURIComponent(symbol);
    $('db-chart-frame').hidden=true;$('db-chart-readout').hidden=true;
    $('db-chart-price').textContent='—';$('db-chart-move').textContent='';
    $('db-chart-caption').textContent='Available price bars · ET';
    const state=$('db-chart-state');state.hidden=false;state.textContent='Loading available price bars…';
    try{
        const result=[];
        const target=requested==='week'?5:1;
        for(const day of dates(requested==='week'?8:4)){
            if(id!==requestId)return;
            const bars=await readDay(symbol,day);
            if(bars.length)result.unshift(bars);
            if(result.length===target)break;
        }
        if(id!==requestId)return;
        const bars=result.flat();
        if(bars.length<2){state.textContent='Not enough regular-session bars are available.';return;}
        paintChart(bars);
    }catch{
        if(id===requestId)state.textContent='Price bars are temporarily unavailable. Open the TradingView chart.';
    }
}

function filterAlerts(){
    const container=$('sig-activity-list');if(!container)return;
    let visible=0;
    for(const row of container.querySelectorAll('[data-db-symbol]')){
        row.hidden=(choice!=='all'&&row.dataset.dbSymbol!==choice)||(status!=='all'&&row.dataset.dbState!==status);
        if(!row.hidden)visible++;
        if(row.nextElementSibling?.classList.contains('db-alert-detail'))row.nextElementSibling.hidden=row.hidden;
    }
    $('db-alert-empty').hidden=visible>0||!container.querySelector('[data-db-symbol]');
}
function selectSymbol(symbol,scroll=false){
    if(symbol!=='all'&&!/^[A-Z0-9]{1,6}$/.test(symbol||''))return;
    choice=symbol;
    if(symbol!=='all'&&!tape.querySelector('[data-symbol="'+symbol+'"]'))addTicker(symbol);
    for(const btn of tape.children)btn.setAttribute('aria-pressed',String(btn.dataset.symbol===choice));
    filterAlerts();if(scroll){started=true;document.getElementById('tv-spy-chart').scrollIntoView({block:'start',behavior:'smooth'});}
    loadChart();
}
function addTicker(symbol){
    const btn=make('button');btn.type='button';btn.dataset.symbol=symbol;btn.setAttribute('aria-pressed',String(symbol===choice));
    if(logos[symbol]){const img=make('img');img.src='/assets/logos/'+logos[symbol];img.alt='';img.loading='lazy';img.addEventListener('error',()=>img.remove(),{once:true});btn.append(img);}
    btn.append(make('span',symbol==='all'?'All':symbol));
    btn.addEventListener('click',()=>selectSymbol(symbol));tape.append(btn);
}
function renderSectors(){
    const root=$('db-sector-rows');if(!root)return;
    const rows=sectorRange==='week'?weekly:(sectorCapture?.rows||[]);
    const valid=rows.filter(r=>r.relative_return_pct!==null&&r.relative_return_pct!==''&&Number.isFinite(Number(r.relative_return_pct)))
        .sort((a,b)=>Number(b.relative_return_pct)-Number(a.relative_return_pct));
    if(!valid.length){root.replaceChildren(make('p',sectorRange==='week'?'No weekly capture averages available.':'Waiting for comparable sector data.'));return;}
    const entries=[...new Set([valid[0],valid[1],valid.at(-1)].filter(Boolean))];
    root.replaceChildren(...entries.map(row=>{
        const line=make('div');line.className='db-sector-line';
        const link=make('a',row.sector_name||row.etf);
        link.href='/trade-desk.html?'+new URLSearchParams({researchSector:row.etf})+'#sectors';
        const value=make('strong',fmtPct(Number(row.relative_return_pct)));
        value.dataset.tone=priceTone(Number(row.relative_return_pct));line.append(link,value);
        return line;
    }));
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
    ['all',...symbols].forEach(addTicker);
    const chartRegion=$('tv-spy-chart');
    const observer=new IntersectionObserver(entries=>{
        if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();started=true;loadChart();}
    },{rootMargin:'160px'});
    observer.observe(chartRegion);
    document.getElementById('dashboard-market-spy')?.addEventListener('click',()=>selectSymbol('SPY'));
    document.addEventListener('bcs:dashboard-symbol',event=>selectSymbol(event.detail?.symbol,event.detail?.scroll));
    document.querySelectorAll('[data-db-chart-range]').forEach(btn=>btn.addEventListener('click',()=>{
        if(chartRange===btn.dataset.dbChartRange)return;chartRange=btn.dataset.dbChartRange;
        document.querySelectorAll('[data-db-chart-range]').forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
        loadChart();
    }));
    const scrub=$('db-chart-scrub');
    scrub.addEventListener('input',()=>readPoint(Number(scrub.value),true));
    scrub.addEventListener('focus',()=>readPoint(Number(scrub.value),true));
    scrub.addEventListener('blur',()=>readPoint(Number(scrub.value),false));
    scrub.addEventListener('pointermove',event=>{
        if(event.pointerType!=='mouse'||event.buttons||!rendered.length)return;
        const matrix=widget.getScreenCTM();if(!matrix)return;
        const x=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()).x;
        const closest=rendered.reduce((best,point,i)=>Math.abs(point[0]-x)<Math.abs(rendered[best][0]-x)?i:best,0);
        readPoint(closest,true);
    });
    scrub.addEventListener('pointerleave',()=>{if(document.activeElement!==scrub)readPoint(Number(scrub.value),false);});
    document.querySelectorAll('[data-db-alert]').forEach(btn=>btn.addEventListener('click',()=>{
        status=btn.dataset.dbAlert;document.querySelectorAll('[data-db-alert]').forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
        filterAlerts();
    }));
    const activity=$('sig-activity-list');
    if(activity)new MutationObserver(filterAlerts).observe(activity,{childList:true});
    const narrow=matchMedia('(max-width:820px)');
    const context=document.querySelector('.db-context-toggle');
    const layout=()=>{if(context)context.open=!narrow.matches;};layout();narrow.addEventListener('change',layout);
    document.addEventListener('bcs:dashboard-sectors',event=>{sectorCapture=event.detail;renderSectors();});
    document.querySelectorAll('[data-db-sector-range]').forEach(btn=>btn.addEventListener('click',async()=>{
        sectorRange=btn.dataset.dbSectorRange;
        document.querySelectorAll('[data-db-sector-range]').forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
        if(sectorRange==='week')await sectorWeek();
        renderSectors();
    }));
    const score=$('fg-value-num');
    if(score)new MutationObserver(()=>{
        $('db-sentiment-score').textContent=score.textContent.trim()||'—';
    }).observe(score,{childList:true,characterData:true,subtree:true});
    renderSectors();
}

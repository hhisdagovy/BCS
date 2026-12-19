import { getSupabase } from '/src/lib/supabase-browser.js';
import { validateSnapshotRows } from './sector-flow-core.mjs';
import { loadingGate, loadingMarkup, loadingError } from '/assets/js/member-loading.mjs';

const tickerSector = { AAPL:'XLK', MSFT:'XLK', NVDA:'XLK', CRM:'XLK', AMD:'XLK',
    META:'XLC', GOOGL:'XLC', AMZN:'XLY', TSLA:'XLY', JPM:'XLF' };
const api = 'https://api.bluechipsignals.online/api/darkpool/sweep';
const dateET = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const stampET = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const pct = n => (Number(n)>0?'+':'') + Number(n).toFixed(2) + '%';
const presentNumber = n => n !== null && n !== undefined && n !== '' && Number.isFinite(Number(n));
const node = (tag,text,cls) => {
    const el=document.createElement(tag);
    if (text) el.textContent=text;
    if (cls) el.className=cls;
    return el;
};
function marketDay(value) {
    if (typeof value !== 'string') return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date=new Date(value);
    return Number.isFinite(date.valueOf()) ? dateET.format(date) : null;
}
async function snapshot(client,timeframe) {
    const latest = await client.from('sector_flow_snapshots').select('captured_at')
        .eq('timeframe',timeframe).order('captured_at',{ascending:false}).limit(1).maybeSingle();
    // A failed read throws. It used to come back as an empty array, and
    // the card then told the member there were no captures yet, which
    // nobody had established.
    if (latest.error) throw latest.error;
    if (!latest.data?.captured_at) return [];
    const {data,error}=await client.from('sector_flow_snapshots')
        .select('captured_at,market_date,timeframe,etf,sector_name,relative_return_pct,heat_score,confidence,data_status')
        .eq('timeframe',timeframe).eq('captured_at',latest.data.captured_at);
    if (error) throw error;
    return validateSnapshotRows(data,timeframe).ok ? data : [];
}
export function comparableSectorRows(short,long) {
    if (!short.length || !long.length) return [];
    const start = short[0], end = long[0];
    const dates = [marketDay(start.market_date || start.captured_at),marketDay(end.market_date || end.captured_at)];
    const interval = Math.abs(Date.parse(start.captured_at)-Date.parse(end.captured_at));
    if (!dates[0] || dates[0]!==dates[1] || !Number.isFinite(interval) || interval>10*60000) return [];
    const shortMap=new Map(short.map(row=>[row.etf,row]));
    return long.filter(row=>presentNumber(shortMap.get(row.etf)?.relative_return_pct)&&presentNumber(row.relative_return_pct)
        && shortMap.get(row.etf)?.data_status!=='missing' && row.data_status!=='missing')
        .map(row=>({...row,short:shortMap.get(row.etf).relative_return_pct}))
        .sort((a,b)=>b.relative_return_pct-a.relative_return_pct);
}
async function readActivity(day) {
    try {
        const response=await fetch(api,{signal:AbortSignal.timeout(9000)});
        if (!response.ok) return null;
        const result=await response.json();
        if (!result.symbols || Array.isArray(result.symbols) || typeof result.symbols !== 'object') return null;
        const fallback = result.market_date || result.session_date || result.as_of || result.date;
        const rows = Object.entries(result.symbols).filter(([,row]) => row);
        const sameDay = rows.filter(([,row]) => marketDay(row.as_of || fallback)===day);
        return Object.fromEntries(sameDay.length ? sameDay : rows);
    } catch { return null; }
}
async function readAlerts(client,day,through,canPlan,engines) {
    if (!canPlan) return null;
    // (2026-12-19) Alert counts follow the same entitlement as the
    // dashboard. A locked engine's count is still signal data, so the
    // query only asks for engines this member owns.
    const scope = Object.keys(tickerSector).filter(ticker=>(engines||[]).includes(ticker));
    if (!scope.length) return [];
    try {
        const at = Date.parse(through);
        const {data,error}=await client.from('bcs_signals').select('stock,timestamp,signal_title')
            .in('stock',scope).gte('timestamp',new Date(at-6*3600000).toISOString()).lte('timestamp',through)
            .order('timestamp',{ascending:false}).limit(200);
        return !error && Array.isArray(data) ? data.filter(row=>marketDay(row.timestamp)===day) : null;
    } catch {return null;}
}
function bridge(params,tab) {
    const url=new URL('/trade-desk.html',location.origin);
    for (const [key,value] of Object.entries(params)) url.searchParams.set(key,value);
    url.hash=tab;
    return url.pathname+url.search+url.hash;
}
export async function mountSectorResearch({canPlan,engines}) {
    const root=document.getElementById('desk-sector-research');
    if (!root) return;
    const full=document.getElementById('sdr-analysis');
    root.hidden=false;
    // A route change remounts this card over evidence that's already on
    // screen. That refresh stays quiet and swaps when the new read
    // lands. Only a card with nothing in it earns a skeleton.
    const gate=root.dataset.bcsLoaded ? null : loadingGate(()=>{
        root.innerHTML=loadingMarkup('detail',{note:'Sector evidence'});
    });
    try {
        const client = await getSupabase();
        const [short,long]=await Promise.all([snapshot(client,'30m'),snapshot(client,'1h')]);
        const rows=comparableSectorRows(short,long);
        if (!rows.length) {
            await gate?.done();
            root.textContent='No comparable 30-minute and 1-hour captures yet.';
            delete root.dataset.bcsLoaded;
            full.open=true; return;
        }
        const captured=rows[0].captured_at, day=marketDay(rows[0].market_date || captured);
        const [activity,alerts]=await Promise.all([readActivity(day),readAlerts(client,day,captured,canPlan,engines)]);
        const params=new URLSearchParams(location.search);
        const matches = row => Object.keys(tickerSector).filter(ticker=>tickerSector[ticker]===row.etf)
            .filter(ticker=>presentNumber(activity?.[ticker]?.dark_pool_activity_pct)||alerts?.some(signal=>signal.stock===ticker));
        const covered=rows.filter(row=>matches(row).length);
        const leading=covered.find(row=>Number(row.relative_return_pct)>0) || rows.find(row=>Number(row.relative_return_pct)>0) || rows[0];
        const trailing=[...covered].reverse().find(row=>Number(row.relative_return_pct)<0) || [...rows].reverse().find(row=>Number(row.relative_return_pct)<0);
        const requested=rows.find(row=>row.etf===params.get('researchSector'));
        const shortList=[...new Set([requested,leading,trailing,...covered,rows[1],rows[2]].filter(Boolean))].slice(0,3);
        let active=requested || leading, selected=params.get('researchTicker') || matches(active)[0];
        let showingAll=false;
        const title=node('h3','Where to look');
        const list=node('div','','sdr-research-list');
        const panel=node('div','','sdr-research-evidence');
        const more=node('button','Show all sectors','sdr-research-more');more.type='button';more.setAttribute('aria-expanded','false');
        const render = () => {
            for (const row of list.children) row.setAttribute('aria-pressed',String(row.dataset.etf===active.etf));
            panel.replaceChildren(node('h3',active.sector_name),node('p','30M '+pct(active.short)+' · 1H '+pct(active.relative_return_pct)+' vs SPY'));
            const names=Object.keys(tickerSector).filter(ticker=>tickerSector[ticker]===active.etf);
            if (!names.length) {panel.append(node('p','Sector context only. No covered tickers in this group.'));return;}
            const labels=node('div','','sdr-research-line sdr-research-columns');
            labels.append(node('span','Ticker'),node('span','Unusual activity'),node('span','BCS alerts'));
            panel.append(labels);
            names.forEach(ticker=>{
                const match=activity?.[ticker]?.dark_pool_activity_pct;
                const signals=alerts?.filter(row=>row.stock===ticker) || [];
                const parts=[ticker, presentNumber(match)?pct(match):'—',signals.length?String(signals.length)+(signals.length===1?' alert':' alerts'):'—'];
                const item=node('details','','sdr-research-item');
                item.open=ticker===selected;
                const summary=node('summary','','sdr-research-line');
                parts.forEach(part=>summary.append(node('span',part)));
                item.append(summary);
                const detail=node('div','','sdr-research-actions');
                if (presentNumber(match)) {
                    const link=node('a','Open Activity ↗');
                    link.href=bridge({activity:ticker,fromSector:active.etf},'activity'); detail.append(link);
                }
                if (signals.length) {
                    const link=node('a','Open History ↗');
                    link.href=bridge({historyTicker:ticker},'history');detail.append(link);
                }
                if (canPlan && (presentNumber(match) || signals.length)) {
                    const plan=node('button','Start plan');
                    plan.type='button';plan.addEventListener('click',()=>{
                        const notes=[active.sector_name+' ('+active.etf+') · '+stampET.format(new Date(captured)),
                            'vs SPY: 30M '+pct(active.short)+' · 1H '+pct(active.relative_return_pct)];
                        if (presentNumber(match)) notes.push('Unusual Activity: '+pct(match)+' vs typical volume.');
                        if (signals.length) notes.push('Matching BCS alerts: '+signals.length+'.');
                        window.openDeskResearchPlan(ticker,notes.join('\n'));
                    });detail.append(plan);
                }
                if (!detail.childElementCount) detail.append(node('span','No matching Activity or alerts in this capture.'));
                item.append(detail);panel.append(item);
            });
        };
        function drawList() {
            list.replaceChildren(...(showingAll?rows:shortList).map(row=>{
                const button=node('button');button.type='button';button.dataset.etf=row.etf;
                const count=matches(row).length;
                const name=node('span','','sdr-sector-name');
                name.append(node('strong',row.sector_name),node('small',row.etf+' · '+(count?count+(count===1?' match':' matches'):'No ticker match')));
                const value=node('span',pct(row.relative_return_pct),Number(row.relative_return_pct)<0?'sdr-down':'sdr-up');
                button.append(name,value);
                button.addEventListener('click',()=>{active=row;selected=matches(row)[0];render();});
                return button;
            }));
            render();
        }
        more.addEventListener('click',()=>{
            showingAll=!showingAll;
            if(!showingAll&&!shortList.includes(active)){active=leading;selected=matches(active)[0];}
            more.textContent=showingAll?'Show shortlist':'Show all sectors';
            more.setAttribute('aria-expanded',String(showingAll));drawList();
        });
        drawList();
        const left=node('div','','sdr-research-shortlist');left.append(title,list);
        if(rows.length>shortList.length)left.append(more);
        const layout=node('div','','sdr-research-grid');layout.append(left,panel);
        const info=node('p',stampET.format(new Date(captured))+' capture','sdr-research-time');
        await gate?.done();
        root.replaceChildren(info,layout);
        root.dataset.bcsLoaded='';
    } catch {
        await gate?.done();
        // Evidence already on screen outlives a failed refresh.
        if (root.dataset.bcsLoaded) return;
        root.innerHTML=loadingError('Sector evidence could not load.',{
            detail:'The full analysis is below.',
            retry:'Try again',
        });
        root.querySelector('[data-bcs-retry]')?.addEventListener('click',
            ()=>{ root.innerHTML=''; void mountSectorResearch({canPlan,engines}); },{once:true});
        full.open=true;
    }
}

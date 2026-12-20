import { getSupabase } from '/src/lib/supabase-browser.js';

const allowedSources = /(?:^|\.)(reuters\.com|apnews\.com|sec\.gov|federalreserve\.gov|bls\.gov|bea\.gov|cmegroup\.com|nyse\.com|nasdaq\.com)$/i;
const stripMarkup = text => String(text || '').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/<[^>]*>|[*_#]/g,'').replace(/\s+/g,' ').trim();
const newLink = (label, href) => {
    const el=document.createElement('a');el.href=href;el.className='dd-link';el.textContent=label+' ↗';return el;
};
function findLeadSources(body) {
    const links=[];
    // Evidence from the lead story, not unrelated links from the bottom of the edition.
    const opening=String(body || '').split(/^\s*\*\*Sources\b/im)[0].slice(0,4300);
    for (const match of opening.matchAll(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g)) {
        let url;
        try {url=new URL(match[2]);} catch {continue;}
        if (!allowedSources.test(url.hostname) || links.some(l=>l.host===url.hostname)) continue;
        const brand = /reuters\.com$/i.test(url.hostname) ? 'Reuters'
            : /apnews\.com$/i.test(url.hostname) ? 'AP'
            : /sec\.gov$/i.test(url.hostname) ? 'SEC filing' : stripMarkup(match[1]);
        links.push({label:brand.slice(0,45),href:url.href,host:url.hostname});
        if (links.length===2) break;
    }
    return links;
}
const briefingDate = new Intl.DateTimeFormat('en-US',{
    timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'
});

async function marketRead() {
    const title=document.getElementById('dashboard-market-title');
    if (!title) return;
    const slide=document.getElementById('dashboard-market-story');
    const summary=document.getElementById('dashboard-market-summary');
    const time=document.getElementById('dashboard-market-time');
    const sources=document.getElementById('dashboard-market-sources');
    const controls=document.getElementById('dashboard-market-controls');
    const [newer,older]=controls.querySelectorAll('button');
    const position=document.getElementById('dashboard-market-position');
    const announcement=document.getElementById('dashboard-market-announcement');
    try {
        const client=await getSupabase();
        const {data,error}=await client.from('editorial_briefings').select('slug,edition,title,dek,body,published_at')
            .eq('status','published').in('edition',['morning','postmarket']).lte('published_at',new Date().toISOString())
            .order('published_at',{ascending:false}).limit(6).abortSignal(AbortSignal.timeout(12000));
        if (error) throw error;
        const issues=(data || []).map(row=>({
            ...row,
            headline:stripMarkup(row.title).replace(/^[A-Za-z]+\s+\d{1,2}(?:st|nd|rd|th)?\s*[:–—-]\s*/,''),
            date:new Date(row.published_at)
        })).filter(row=>row.slug && row.headline && Number.isFinite(row.date.valueOf()));
        if (!issues.length) throw Error('No published briefings');

        let current=0;
        let animation;
        function paint(interactive=false) {
            const issue=issues[current];
            title.textContent=issue.headline;
            // Variant A wears the edition's own photograph, the same
            // image the Briefing Desk carries for this slug, so the
            // card changes with the story instead of decorating it.
            // A missing hero leaves the dark card, never a broken frame.
            const photo=document.getElementById('dashboard-market-photo');
            if (photo) {
                const src='/assets/images/brief-heroes/'+encodeURIComponent(issue.slug)+'.jpg';
                if (photo.dataset.src!==src) {
                    photo.dataset.src=src;
                    photo.classList.remove('is-ready');
                    photo.onload=()=>photo.classList.add('is-ready');
                    photo.onerror=()=>photo.removeAttribute('src');
                    photo.src=src;
                }
            }
            summary.textContent=stripMarkup(issue.dek);
            time.dateTime=issue.date.toISOString();
            time.textContent=briefingDate.format(issue.date);
            const label=issue.edition==='postmarket' ? 'Full post-market briefing' : 'Full morning briefing';
            sources.replaceChildren(newLink(label,'/briefing?slug='+encodeURIComponent(issue.slug)));
            for (const link of findLeadSources(issue.body)) {
                if (link.label==='Reuters') summary.append(' ',newLink(link.label,link.href));
                else sources.append(newLink(link.label,link.href));
            }
            newer.setAttribute('aria-disabled',String(current===0));
            older.setAttribute('aria-disabled',String(current===issues.length-1));
            position.textContent=(current+1)+' / '+issues.length;
            if (interactive) {
                announcement.textContent='Headline '+(current+1)+' of '+issues.length+': '+issue.headline;
                animation?.cancel();
                if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                    animation=slide.animate([{opacity:.48},{opacity:1}],{duration:160,easing:'ease-out'});
                }
            }
        }
        function step(delta) {
            const next=current+delta;
            if (next<0 || next>=issues.length) return false;
            current=next;
            paint(true);
            return true;
        }
        paint();
        if (issues.length<2) return;
        controls.hidden=false;
        controls.addEventListener('click',event=>{
            const button=event.target.closest('[data-briefing-step]');
            if (button) step(Number(button.dataset.briefingStep));
        });
        controls.addEventListener('keydown',event=>{
            if (event.key!=='ArrowLeft' && event.key!=='ArrowRight') return;
            event.preventDefault();
            step(event.key==='ArrowLeft' ? -1 : 1);
        });

        // Leave vertical scrolling and pinch zoom to the browser.
        let swipe;
        let suppressClickUntil=0;
        slide.classList.add('has-briefing-swipe');
        slide.addEventListener('pointerdown',event=>{
            if (event.pointerType!=='touch') return;
            swipe=event.isPrimary ? {id:event.pointerId,x:event.clientX,y:event.clientY} : null;
            suppressClickUntil=0;
        });
        slide.addEventListener('pointercancel',()=>{swipe=null;});
        slide.addEventListener('pointerup',event=>{
            if (swipe?.id!==event.pointerId) return;
            const x=event.clientX-swipe.x;
            const y=event.clientY-swipe.y;
            swipe=null;
            if (Math.abs(x)<45 || Math.abs(x)<1.4*Math.abs(y)) return;
            suppressClickUntil=performance.now()+350;
            step(x<0 ? 1 : -1);
        });
        slide.addEventListener('click',event=>{
            if (!event.detail || performance.now()>=suppressClickUntil) return;
            event.preventDefault();
            event.stopPropagation();
        },true);
    } catch {
        title.textContent='Briefings unavailable';
        sources.replaceChildren(newLink('Browse briefings','/briefings'));
    } finally {
        document.getElementById('dd-briefing-loading').hidden=true;
        title.hidden=false;
    }
}
const marketQuote=document.getElementById('dashboard-market-spy');
function renderSpy(quote) {
    if (!marketQuote) return;
    const value=marketQuote.querySelector('strong');
    const hasValue=typeof quote?.change==='number' && Number.isFinite(quote.change) && Number.isFinite(quote.asOf) && quote.asOf>0;
    value.textContent=hasValue ? (quote.change>=0?'+':'')+quote.change.toFixed(2)+'%' : '—';
    value.dataset.side=hasValue ? (quote.change>=0?'positive':'negative') : '';
    if (hasValue) marketQuote.title='SPY quote as of '+new Intl.DateTimeFormat('en-US',
        {timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(quote.asOf*1000));
    else marketQuote.removeAttribute('title');
    const ghost=document.getElementById('dashboard-market-ghost');
    if (ghost) ghost.textContent=hasValue ? value.textContent : '';
}

// Three variants for the card, December 19th. A is the edition's
// photograph, B is light on water, C is the session itself. The
// switcher only flips one attribute, so the story, the swipe, and
// the controls never move between variants, and the choice sticks
// for the next visit while he decides.
const readCard=document.getElementById('market-read');
const variantButtons=[...document.querySelectorAll('[data-read-pick]')];
function setReadVariant(variant) {
    if (!readCard || !['a','b','c'].includes(variant)) return;
    readCard.dataset.readVariant=variant;
    for (const button of variantButtons) button.setAttribute('aria-pressed',String(button.dataset.readPick===variant));
    try { localStorage.setItem('bcs-market-read-variant',variant); } catch {}
}
for (const button of variantButtons) button.addEventListener('click',()=>setReadVariant(button.dataset.readPick));
try {
    const asked=new URLSearchParams(location.search).get('read');
    setReadVariant(asked || localStorage.getItem('bcs-market-read-variant') || 'a');
} catch { setReadVariant('a'); }

// Variant C draws the real SPY session, copied from the chart below
// once that chart has its data. The copy only happens while the
// chart is showing SPY, so switching the chart to another engine
// never relabels this line, and an empty session draws nothing
// rather than inventing a shape.
function copySpySession() {
    const title=document.getElementById('db-chart-title-text')?.textContent || '';
    if (!/^\s*SPY\b/.test(title)) return;
    const line=document.getElementById('db-chart-line')?.getAttribute('d');
    const fill=document.getElementById('db-chart-fill')?.getAttribute('d');
    if (!line) return;
    document.getElementById('dashboard-market-line')?.setAttribute('d',line);
    if (fill) document.getElementById('dashboard-market-line-fill')?.setAttribute('d',fill);
    readCard?.classList.add('has-session-line');
}
const chartLine=document.getElementById('db-chart-line');
if (chartLine) new MutationObserver(copySpySession).observe(chartLine,{attributes:true,attributeFilter:['d']});
copySpySession();
document.addEventListener('bcs:spy-quote',event=>renderSpy(event.detail));
renderSpy(window.bcsDashboardSpyQuote);
marketRead();

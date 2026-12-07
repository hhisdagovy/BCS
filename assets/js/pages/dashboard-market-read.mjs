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
async function marketRead() {
    const title=document.getElementById('dashboard-market-title');
    if (!title) return;
    try {
        const client=await getSupabase();
        const {data,error}=await client.from('editorial_briefings').select('slug,title,dek,body,published_at')
            .eq('status','published').eq('edition','morning').lte('published_at',new Date().toISOString())
            .order('published_at',{ascending:false}).limit(1).maybeSingle();
        if (error || !data?.title || !data.slug) throw Error('No published morning briefing');
        const ts=new Date(data.published_at);
        if (!Number.isFinite(ts.valueOf())) throw Error('Invalid published date');
        title.textContent=stripMarkup(data.title).replace(/^[A-Za-z]+\s+\d{1,2}(?:st|nd|rd|th)?\s*[:–—-]\s*/,'');
        const summary=document.getElementById('dashboard-market-summary');
        summary.textContent=stripMarkup(data.dek);
        const time=document.getElementById('dashboard-market-time');
        time.dateTime=ts.toISOString();
        time.textContent=new Intl.DateTimeFormat('en-US',{
            timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'
        }).format(ts);
        const sources=document.getElementById('dashboard-market-sources');
        sources.append(newLink('Full morning briefing','/briefing?slug='+encodeURIComponent(data.slug)));
        for (const l of findLeadSources(data.body)) {
            if (l.label==='Reuters') summary.append(' ',newLink(l.label,l.href));
            else sources.append(newLink(l.label,l.href));
        }
    } catch {
        title.textContent='Morning briefing unavailable';
        document.getElementById('dashboard-market-sources').append(newLink('Browse briefings','/briefings'));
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
}
document.addEventListener('bcs:spy-quote',event=>renderSpy(event.detail));
renderSpy(window.bcsDashboardSpyQuote);
marketRead();

// Shared rendering for the ticker tape, activity table and recent alerts.
export const TICKER_LOGOS=Object.freeze({
    AAPL:'AAPL.svg',AMD:'AMD.svg',AMZN:'AMZN.png',AVGO:'AVGO.png',
    BABA:'BABA.png',COIN:'COIN.png',CRM:'CRM.svg',GOOGL:'GOOGL.svg',GOOG:'GOOGL.svg',
    JPM:'JPM.png',META:'META.svg',MSFT:'MSFT.svg',NFLX:'NFLX.svg',NVDA:'NVDA.png',
    ORCL:'ORCL.png',PLTR:'PLTR.png',QQQ:'QQQ.png',SPCX:'SPCX.png',SPY:'SPY.png',
    TSLA:'TSLA.svg',TSM:'TSM.svg',
});

export function tickerLogo(symbol){
    const badge=document.createElement('span');
    badge.className='dd-logo';badge.setAttribute('aria-hidden','true');badge.dataset.symbol=String(symbol||'').toUpperCase();
    const ticker=String(symbol||'').toUpperCase();
    badge.textContent=ticker==='ALL'?'◎':ticker.slice(0,2);
    const file=Object.hasOwn(TICKER_LOGOS,ticker)?TICKER_LOGOS[ticker]:null;
    if (!file) return badge;
    const image=document.createElement('img');image.alt='';image.decoding='async';
    if(ticker==='AAPL')image.className='dd-invert';
    if(ticker==='SPY')image.className='dd-native-mark';
    image.addEventListener('load',()=>badge.replaceChildren(image),{once:true});
    image.src='/assets/logos/'+file;
    return badge;
}

const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const running=new WeakMap();

// Keep interaction feedback in place. Repeated clicks start from the current
// opacity rather than resetting to a dim, translated frame.
export function playDashboardMotion(node){
    if(!node)return;
    const active=running.get(node);
    if(reduced.matches||!node.animate){active?.cancel();return;}
    const from=active&&active.playState==='running'?Number(getComputedStyle(node).opacity):.96;
    active?.cancel();
    const next=node.animate([{opacity:from},{opacity:1}],{duration:150,easing:'ease-out'});
    running.set(node,next);
    next.onfinish=next.oncancel=()=>{if(running.get(node)===next)running.delete(node);};
}

export function dashboardScrollBehavior(){return reduced.matches?'instant':'smooth';}

"use strict";
/* BCS alerts app, the real shell.
 *
 * This is the iOS prototype he approved, transformed rather than
 * redesigned: same rooms, same gestures, same glyphs. What changed is
 * who decides things. The plan comes from the entitlement row, the
 * locks come from bcs_my_signal_tickers(), and the feed asks only for
 * engines that function returned. There is no plan picker and no
 * client-side filtering standing in for a lock, because row-level
 * security in production is the lock and this file just refuses to
 * ask for more than the member paid for.
 *
 * Closed trades are the public track record. The app still queries
 * entitled engines only, so locked history never dresses up as the
 * member's, and no copy here claims closed trades are hidden.
 */
const $=id=>document.getElementById(id), reduced=matchMedia('(prefers-reduced-motion: reduce)');
const ROOMS=['alerts','brief','engines','history'], NAMES={alerts:'Alerts',brief:'Brief',engines:'Engines',history:'History'};
let room='alerts', lastDir=1;
const wideMQ=matchMedia('(min-width:1000px)');
const client=window.BCSClient;

/* One constant, shown wherever the app talks about freshness. It stays
   until live data is verified in a real market session, and then this
   single line swaps to Canon's live wording (kept in
   IMPLEMENTATION.md). Nothing else in the shell makes a timing claim,
   so nothing else has to change that day. */
const LIVE_NOTE="Live alerts for your plan, with Telegram as the primary channel.";

/* The static roster carries names and carriers only, never alert data.
   Order and membership mirror the generated dashboard roster
   (assets/js/tickers.js, itself generated from tickers.ts), and NVDA
   appears only when the database says a legacy pick or a staff
   account holds it. A roster change moves tickers.ts, the SQL
   function, and this list together. */
const LIVE_ENGINES=['SPY','TSLA','META','AAPL','AMZN','CRM','SPCX','MSFT','GOOGL','TSM','AMD'];
const SIGNUM_ENGINES=['SPY','TSLA','META','AAPL','MSFT','AMZN'];
const ENGINE_NAMES={SPY:'S&P 500 ETF Trust',TSLA:'Tesla, Inc.',META:'Meta Platforms',AAPL:'Apple Inc.',AMZN:'Amazon.com, Inc.',CRM:'Salesforce, Inc.',SPCX:'SpaceX',MSFT:'Microsoft Corporation',GOOGL:'Alphabet Inc.',TSM:'Taiwan Semiconductor',AMD:'Advanced Micro Devices',NVDA:'NVIDIA Corporation'};
const SIGNUM_LINE='SPY, AAPL, TSLA, META, MSFT, and AMZN.';
const carriersFor=s=>SIGNUM_ENGINES.includes(s)?['Signum','Oculus']:['Oculus'];
const carrierWords=s=>carriersFor(s).join(' and ');

const BLOCKED=new Set(['inactive','revoked','provisioning_failed','canceled','cancelled']);
const PLAN_LABELS={single:'Vigil',bundle:'Signum',full:'Oculus',oculus:'Oculus'};

/* Member state. Null until the server answers, and the rooms render
   nothing before that, so a slow answer can never flash another
   plan's shape. clearMemberData() is the one way out. */
let member=null;      /* {user, entitlement, entitled[], label, sub, isStaff, hasPlan} */
let trades={};        /* id -> row, entitled engines only */
let events=[];        /* derived, newest first */
let briefRow=null, briefState='loading'; /* loading | ok | empty | error */
let feedState='loading';                 /* loading | ok | error */
let lastGoodAt=null, refreshProblem=null, deepLinkMiss=false;
let CONTRACTS={};

const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ET=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
const DAY=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric'});
const FULL=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'long',month:'long',day:'numeric'});
const num=v=>{const n=Number(v);return v==null||v===''||!Number.isFinite(n)?null:n;};
/* The track record's formatter, exactly (fmtMoney: plain toFixed).
   The app used to add an epsilon before rounding, which is arguably
   more correct and put 70 of 572 sampled figures a cent away from
   the public ledger. Same ledger, same numbers wins. */
const r2=n=>Number(n).toFixed(2);
const money=n=>num(n)==null?'–':'$'+r2(n), price=n=>num(n)==null?'–':r2(n);
/* PostgREST sends null for a target that was never hit, and new
   Date(null) is the 1970 epoch rather than an invalid date. Without
   the guard every open trade grew a phantom TP2 dated December 31st,
   1969. Missing means missing. */
const when=v=>{if(v==null||v==='')return null;const d=new Date(v);return Number.isNaN(d.getTime())?null:d;};

/* Sketch's glyphs. Emoji earn their place on the lock screen, where
   Apple gives us nothing else. Inside an app that can draw, alerts
   carry drawn marks in tinted squircles, and TP1 against TP2 reads
   from the chevron count alone. The lock is Sketch's too; the
   prototype's text symbol rendered differently on every platform. */
const GLYPH={"entry": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3v3\"/><path d=\"M6.5 5.5l1.8 1.8M17.5 5.5l-1.8 1.8\"/><path d=\"M7 18a5 5 0 0 1 10 0z\"/><path d=\"M4.5 18h15\"/><path d=\"M6 21h12\"/></svg>", "tp1": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 17l8-6 8 6\"/><circle cx=\"12\" cy=\"7\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\"/></svg>", "tp2": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 13l8-6 8 6\"/><path d=\"M4 19l8-6 8 6\"/></svg>", "tp3": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16l-5.1 2.7 1-5.7-4.1-4 5.7-.8z\"/><path d=\"M5 21h14\"/></svg>", "close": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 4h8l4 4v8l-4 4H8l-4-4V8z\"/><path d=\"M9.5 12h5\"/></svg>", "lock": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"6\" y=\"10.5\" width=\"12\" height=\"9\" rx=\"2.5\"/><path d=\"M9 10.5V8a3 3 0 0 1 6 0v2.5\"/><circle cx=\"12\" cy=\"15\" r=\"1.3\" fill=\"currentColor\" stroke=\"none\"/></svg>"};
const accentCls=e=>e.kind==='entry'?'k-entry':e.kind==='tp1'||e.kind==='tp2'?'k-tp':e.tp3?'k-tp3':'k-close';
const glyphKey=e=>e.kind==='close'?(e.tp3?'tp3':'close'):e.kind;
const glyph=e=>'<span class="mark" aria-hidden="true">'+GLYPH[glyphKey(e)]+'</span>';
const alertHead=e=>glyph(e)+'<span class="t">'+esc(e.title)+'</span>';

/* ---- events, derived from the trade row ----
   One row per trade, mutated in place as the trade lives, so the feed
   derives entry, targets, and close the way the approved push copy
   does. The dollars travel as a number beside the words, never inside
   them: the prototype regex-multiplied signed amounts out of prose,
   which is correct only while that prose carries exactly one delta,
   and a member's money deserves better than that bet. */
/* ---- premium provenance, the ledger's definition ----
   Canon's ruling, December 21st, 2026, with her exact lines in one
   place below. Estimated figures can sit in History only as labelled
   premiums, never as a dollar figure. Recorded legs get illustrated
   dollars; a trade with an estimated, pre-recorded, or missing leg
   shows without one, because the weakest leg governs the whole
   trade. Each leg still carries its own label.

   What counts as recorded is the public ledger's realPremiumReturn,
   leg by leg: entry at or after November 30th, 2026, 11:05 AM ET,
   and the leg taken from a live quote midpoint or last price, with
   the entry also from a live or stored quote rather than an unknown
   provenance. The modeled source never counts as real. A premium
   with no source at all is not recorded either, whatever number the
   column carries, so it renders the way a missing leg does. */
const PREMIUM_COPY={
  historyHeader:"Closed alerts from the public ledger, losses included. Premiums are recorded where we have them and labelled as estimated where we don't. Recorded premiums aren't member fills, and past alerts don't promise future ones.",
  estimatedLabel:'Estimated premium',
  estimatedDetail:"This premium comes from an options pricing model, not a recorded quote, so we don't show a dollar change for this trade.",
  preRecordedLabel:'Before recorded premiums',
  preRecordedDetail:"This alert predates our recorded premiums, which begin November 30th, 2026. Any premium shown is estimated, and we don't show a dollar change for this trade.",
  missingLabel:'Not recorded',
  missingDetail:"No premium was recorded for this leg, so there's no change to show."
};
const REAL_PREMIUM_START=Date.parse('2026-11-30T16:05:00Z');
const REAL_PREMIUM_SOURCES=new Set(['midpoint','lastPrice']);
const REAL_PREMIUM_ORIGINS=new Set(['moomoo_live','moomoo_store']);
const preRecordedTrade=t=>{const at=when(t.timestamp);return !!at&&at.getTime()<REAL_PREMIUM_START;};
function premiumLeg(t,leg){
  /* A TP3 close records the exit as the TP3 premium in the live
     route, but older rows may carry only the exit. Either way it is
     one leg with one source, so the fallback takes both together. */
  if(leg==='tp3'&&num(t.tp3_premium)==null&&t.status==='Closed'&&closeWords(t).tp3)
    return {...premiumLeg(t,'exit'),leg:'tp3'};
  const raw=leg==='entry'?(num(t.entry_premium_real)??num(t.premium))
    :leg==='exit'?(num(t.exit_premium_real)??num(t.exit_premium))
    :num(t[leg+'_premium']);
  const source=String(t[leg+'_premium_source']||'').trim()||null;
  const missing={leg,kind:'missing',value:null,source};
  if(raw==null||raw<=0||!when(t.timestamp))return missing;
  /* Pre-recorded trades are estimated for every display rule, even
     when a later column carries a number that looks observed. */
  if(preRecordedTrade(t))return {leg,kind:'preRecorded',value:raw,source};
  if(source==='bs_model')return {leg,kind:'estimated',value:raw,source};
  if(REAL_PREMIUM_SOURCES.has(source)
    &&(leg!=='entry'||REAL_PREMIUM_ORIGINS.has(String(t.entry_premium_origin||'').trim())))
    return {leg,kind:'recorded',value:raw,source};
  return missing;
}
/* The legs a trade actually presents: entry, every target it hit,
   and the exit once it closed. An unhit target has no leg to judge,
   and a TP3 close presents its exit once, not twice. */
function presentedLegs(t){
  const legs=[premiumLeg(t,'entry')];
  [1,2].forEach(n=>{ if(when(t['tp'+n+'_at']))legs.push(premiumLeg(t,'tp'+n)); });
  if(t.status==='Closed')legs.push(premiumLeg(t,'exit'));
  return legs;
}
const dollarAllowed=t=>presentedLegs(t).every(l=>l.kind==='recorded');
function premiumNote(t){
  const legs=presentedLegs(t), notes=[];
  if(preRecordedTrade(t))notes.push(PREMIUM_COPY.preRecordedDetail);
  else if(legs.some(l=>l.kind==='estimated'))notes.push(PREMIUM_COPY.estimatedDetail);
  if(legs.some(l=>l.kind==='missing'))notes.push(PREMIUM_COPY.missingDetail);
  return notes.join(' ');
}
/* One leg as words. Estimated sits beside its figure, missing says
   so instead of a dash, and pre-recorded carries its label unless
   the surrounding line already says it once for the whole trade. */
function legFigure(l,labelPre=true){
  if(l.kind==='missing')return PREMIUM_COPY.missingLabel;
  if(l.kind==='estimated')return money(l.value)+' ('+PREMIUM_COPY.estimatedLabel+')';
  if(l.kind==='preRecorded'&&labelPre)return money(l.value)+' ('+PREMIUM_COPY.preRecordedLabel+')';
  return money(l.value);
}
const deltaFor=(from,to)=>(from==null||to==null)?null:Number(((to-from)*100).toFixed(2));
const contractWord=t=>{const c=String(t.contract_type||'').trim();return {call:'Call',put:'Put'}[c.toLowerCase()]||c;};
const strikeWord=t=>{const n=num(t.strike);return n==null?'':(Number.isInteger(n)?String(n):String(n));};
function expirationWords(t){
  const raw=String(t.expiration||'').trim().slice(0,10);
  if(!raw)return null;
  const exp=when(raw+'T12:00:00Z'); if(!exp)return 'Expires '+raw;
  const entry=when(t.timestamp);
  const etDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
  /* Push copy says "Expires today" because it fires that day. In a
     feed a member reads later that would be a lie, so the same fact
     reads as same-day expiry. */
  if(entry&&etDay.format(entry)===raw)return 'Same-day expiry';
  return 'Expires '+DAY.format(exp);
}
function premiumLine(t,legName){
  const entry=premiumLeg(t,'entry'), later=premiumLeg(t,legName);
  const pre=preRecordedTrade(t);
  if(entry.value!=null&&later.value!=null){
    const text=legFigure(entry,false)+' → '+legFigure(later,false)
      +(pre?' · '+PREMIUM_COPY.preRecordedLabel:'');
    /* The weakest leg governs: any estimated, pre-recorded, or
       missing leg anywhere on the trade removes every dollar
       change, not just this pair's. */
    return {text,delta:dollarAllowed(t)?deltaFor(entry.value,later.value):null};
  }
  const head=[strikeWord(t),contractWord(t)].filter(Boolean).join(' ');
  const parts=[head];
  if(entry.value!=null)parts.push(legFigure(entry,false)+' entry');
  else parts.push(PREMIUM_COPY.missingLabel);
  if(later.value!=null)parts.push(legFigure(later,false)+' '+(legName==='exit'?'exit':legName.toUpperCase()));
  else parts.push(PREMIUM_COPY.missingLabel);
  if(pre)parts.push(PREMIUM_COPY.preRecordedLabel);
  return {text:parts.filter(Boolean).join(' · '),delta:null};
}
/* A close stamped before its entry is a data typo the ledger repairs
   (resolveClosedAt), and the app now repairs it the same way: prefer
   a target at or after entry, else pin to the entry. */
function resolveClosedAt(t){
  const entry=when(t.timestamp); if(!entry)return when(t.closed_at);
  const closed=when(t.closed_at);
  if(closed&&closed>=entry)return closed;
  const after=[when(t.tp2_at),when(t.tp1_at)].filter(d=>d&&d>=entry).sort((a,b)=>b-a);
  return after[0]||entry;
}
const isResolvedOrOpen=t=>t.status!=='Closed'||!!String(t.exit_reason||'').trim();
function closeWords(t){
  const reason=String(t.exit_reason||'').trim(), key=reason.toLowerCase(), s=t.stock;
  const p=num(t.exit_price), after=t.tp2_at?' after TP2':t.tp1_at?' after TP1':'';
  const at=(text,suffix='')=>p!=null?'Closed · '+text+' at '+price(p)+suffix:'Closed · '+text+suffix;
  if(key.includes('tp3')||key.includes('final target'))return {title:s+' • TP3',tp3:true,line:p!=null?at('Final target'):'Closed · Final target hit'};
  if(key.includes('trailing'))return {title:s+' • Trailing',line:at('Trailing stop')};
  if(key.includes('thursday'))return {title:s+' • Thursday',line:p!=null?'Closed at '+price(p)+after:'Closed Thursday'+after};
  if(key.includes('friday')||key.includes('end of day')||key.includes('eod'))return {title:s+' • Friday',line:at('End of day')};
  if(key.includes('continuation')||key.includes('next'))return {title:s+' • Next day',line:at('Continuation failed')};
  if(key.includes('stop'))return {title:s+' • Stop',line:p!=null?at('Initial stop'):'Closed · Initial stop hit'};
  if(reason)return {title:s+' • Closed',line:at(reason)};
  return {title:s+' • Closed',line:p!=null?'Closed at '+price(p):'Closed'};
}
function eventsFor(t){
  const out=[], closed=t.status==='Closed';
  const entryAt=when(t.timestamp);
  if(entryAt){
    const head=[strikeWord(t),contractWord(t)].filter(Boolean).join(' ');
    const first=[];
    { const leg=premiumLeg(t,'entry');
      first.push(leg.kind==='missing'?PREMIUM_COPY.missingLabel:'Premium '+legFigure(leg)); }
    if(num(t.price)!=null)first.push('Entry '+price(t.price));
    const second=[];
    if(expirationWords(t))second.push(expirationWords(t));
    if(num(t.play_stop)!=null)second.push('Stop '+price(t.play_stop));
    out.push({id:t.id+'-entry',trade:t.id,kind:'entry',tp3:false,at:entryAt,stock:t.stock,
      title:head?head+' • '+t.stock:t.stock,
      lines:[first.join(' · '),second.join(' · ')].filter(Boolean).map(text=>({text}))});
  }
  [1,2].forEach(n=>{
    const at=when(t['tp'+n+'_at']); if(!at)return;
    const p=num(t['tp'+n+'_price']), which=n===1?'First':'Second';
    let line2=p!=null?which+' target at '+price(p):which+' target hit';
    if(!closed)line2+=' · Still open';
    out.push({id:t.id+'-tp'+n,trade:t.id,kind:'tp'+n,tp3:false,at,stock:t.stock,
      title:t.stock+' • TP'+n,
      lines:[premiumLine(t,'tp'+n),{text:line2}].filter(Boolean)});
  });
  if(closed){
    const at=resolveClosedAt(t);
    if(at){ const c=closeWords(t);
      out.push({id:t.id+'-close',trade:t.id,kind:'close',tp3:!!c.tp3,at,stock:t.stock,title:c.title,
        lines:[premiumLine(t,'exit'),{text:c.line}].filter(Boolean)}); }
  }
  return out;
}
/* Illustrated dollars. The count is the member's, the premium change
   is the recorded one, and the label says illustrated whenever the
   count isn't one. Nothing totals these into a running balance. */
const contractsFor=sym=>Math.max(1,Math.min(50,CONTRACTS[sym]||1));
function deltaHtml(delta,sym){
  if(delta==null)return '';
  const n=contractsFor(sym), v=Math.round(delta*n*100)/100;
  const sign=v>=0?'+':'−', abs=Math.abs(v);
  const amount=abs.toLocaleString('en-US',{minimumFractionDigits:abs%1?2:0,maximumFractionDigits:abs%1?2:0});
  const label=n===1?'':' illustrated on '+n+' contracts';
  return ' · <span class="'+(v>=0?'pos':'neg')+'">'+sign+'$'+amount+'</span>'+esc(label);
}
const bodyHtml=e=>e.lines.map(l=>esc(l.text)+deltaHtml(l.delta??null,e.stock)).join('\n');

/* ---- account-scoped contracts ----
   Position sizing changes every dollar figure on screen, so it is
   keyed by account id and cleared on sign-out. On a shared phone the
   next member never sees their alerts in someone else's money. */
const contractsKey=()=>member?'bcs-app-contracts:'+member.user.id:null;
function loadContracts(){ CONTRACTS={}; try{const k=contractsKey(); if(k)CONTRACTS=JSON.parse(localStorage.getItem(k)||'{}')||{};}catch(_){} }
function saveContracts(){ try{const k=contractsKey(); if(k)localStorage.setItem(k,JSON.stringify(CONTRACTS));}catch(_){} }

/* ---- clearing the member out of the app ---- */
function clearMemberData(){
  member=null; trades={}; events=[]; briefRow=null; briefState='loading'; feedState='loading';
  lastGoodAt=null; refreshProblem=null; deepLinkMiss=false; CONTRACTS={}; deskPicked=false;
  ROOMS.forEach(r=>{ $(r+'-scroll').innerHTML=''; $(r+'-sub').textContent=''; });
  $('detail').innerHTML=''; $('detail').classList.remove('live');
  $('sheetbody').innerHTML=''; sheet.classList.remove('live'); scrim.classList.remove('on');
  document.body.classList.remove('signed-in');
}
async function clearCaches(){
  try{ if(window.caches){ const keys=await caches.keys(); await Promise.all(keys.map(k=>caches.delete(k))); } }catch(_){}
}
/* Sign-out, in the order that matters: forget this origin's push
   subscription on the server while the token still works, drop the
   local subscription so this phone cannot buzz the next person with
   someone else's alerts, then clear account storage, caches, and the
   session. The dashboard's subscription belongs to another origin and
   is never touched from here; which surface owns push is his call. */
async function signOut(){
  const key=contractsKey();
  try{
    if('serviceWorker' in navigator){
      const reg=await navigator.serviceWorker.getRegistration();
      const sub=reg&&reg.pushManager?await reg.pushManager.getSubscription():null;
      if(sub){ await client.unsubscribePushEndpoint(sub.endpoint).catch(()=>{}); await sub.unsubscribe().catch(()=>{}); }
    }
  }catch(_){}
  try{ if(key)localStorage.removeItem(key); }catch(_){}
  clearMemberData();
  await clearCaches();
  await client.signOut();
  showLogin();
}
/* A session that ends mid-use clears member data first, then asks for
   the password over an empty shell. The room survives, so signing back
   in returns the member to where they were. */
function sessionExpired(){
  const wasRoom=room;
  clearMemberData();
  client.forgetSession();
  showLogin({notice:'Your session ended. Sign in again and you will land back in '+NAMES[wasRoom]+'.',returnTo:wasRoom});
}
function handleDataError(e){
  if(e&&e.kind==='session_expired'){ sessionExpired(); return true; }
  return false;
}

/* ---- auth screens ---- */
function authShell(inner){
  return '<div class="auth-col"><img class="auth-crest" src="crest.webp" alt="">'
    +'<div class="auth-brand">Blue Chip<br>Signals</div>'+inner+'</div>';
}
function showChecking(){
  /* Crest on black, nothing else. Without this a signed-in member
     sees a login flash on every cold start. */
  $('auth').innerHTML='<div class="auth-checking"><img src="crest.webp" alt="Blue Chip Signals"></div>';
}
function showConfigProblem(){
  $('auth').innerHTML=authShell('<h1>Not configured yet</h1>'
    +'<p class="lead">This deploy did not fill in the Supabase configuration, so sign-in cannot work. That is a deploy step, not a problem with your account.</p>'
    +'<p class="auth-error">Missing: '+esc(client.configProblem||'config')+' in config.js. Fill the placeholders the way the dashboard build does, then reload.</p>'
    +'<a class="quiet-btn" href="'+esc(client.config.dashboardUrl)+'">Open the dashboard instead</a>');
}
function loginErrorWords(e){
  if(!e)return 'Something went wrong. Please try again.';
  if(e.kind==='offline')return 'The app could not reach BCS. Check your connection and try again. Your password was not the problem.';
  if(e.kind==='rate_limited')return 'Too many sign-in attempts. Wait a few minutes, then try again.';
  if(e.kind==='unconfirmed')return 'This email has not been confirmed yet. Open the confirmation link we sent, then sign in.';
  if(e.kind==='invalid_credentials')return 'That email and password do not match an account. Check both and try again.';
  return 'Sign-in did not go through. Please try again in a moment.';
}
function showLogin(opts={}){
  document.body.classList.remove('signed-in');
  $('auth').innerHTML=authShell(
    '<h1>Sign in</h1>'
    +'<p class="lead">The same email and password as your dashboard. One account, so there is nothing new to create here.</p>'
    +(opts.notice?'<p class="auth-error" role="status">'+esc(opts.notice)+'</p>':'')
    +'<form id="login-form" novalidate>'
    +'<div class="auth-group">'
    +'<div class="auth-row"><label for="login-email">Email</label><input id="login-email" name="email" type="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" inputmode="email" placeholder="you@example.com" required></div>'
    +'<div class="auth-row"><label for="login-password">Password</label><input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Your dashboard password" required></div>'
    +'</div>'
    +'<label class="auth-remember"><input id="login-remember" type="checkbox"'+(client.rememberPreference()?' checked':'')+'> Keep me signed in</label>'
    +'<div id="login-error"></div>'
    +'<button class="gold-btn" id="login-submit" type="submit">Sign in</button>'
    +'</form>'
    +'<button class="quiet-btn" id="login-forgot" type="button">Forgot password?</button>'
    +'<p class="auth-note">Signing in here for the first time is expected, even if the dashboard knows you. The app keeps its own session on this phone.</p>');
  const form=$('login-form'), email=$('login-email'), password=$('login-password'), submit=$('login-submit');
  let busy=false;
  form.addEventListener('submit',async ev=>{
    ev.preventDefault(); if(busy)return;
    const address=email.value.trim();
    if(!address||!password.value){ $('login-error').innerHTML='<p class="auth-error">Enter your email and password.</p>'; (address?password:email).focus(); return; }
    busy=true; submit.disabled=true;
    submit.innerHTML='<span class="spin" aria-hidden="true"></span> Signing you in';
    $('login-error').innerHTML='';
    client.setRememberPreference($('login-remember').checked);
    try{
      await client.signIn(address,password.value);
      await enterApp(opts.returnTo);
    }catch(e){
      busy=false; submit.disabled=false; submit.textContent='Sign in';
      $('login-error').innerHTML='<p class="auth-error" role="alert">'+esc(loginErrorWords(e))+'</p>';
      password.focus(); password.select();
    }
  });
  $('login-forgot').onclick=()=>showReset(email.value.trim(),opts);
  keepAboveKeyboard();
}
function showReset(prefill,opts={}){
  $('auth').innerHTML=authShell(
    '<h1>Reset password</h1>'
    +'<p class="lead">We will email you a reset link. The link opens the dashboard, where you set the new password, and then you sign back in here with it. It is one account, so the new password works in both places right away.</p>'
    +'<form id="reset-form" novalidate><div class="auth-group">'
    +'<div class="auth-row"><label for="reset-email">Email</label><input id="reset-email" name="email" type="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" inputmode="email" placeholder="you@example.com" value="'+esc(prefill||'')+'" required></div>'
    +'</div><div id="reset-message"></div>'
    +'<button class="gold-btn" id="reset-submit" type="submit">Email me the link</button></form>'
    +'<button class="quiet-btn" id="reset-back" type="button">Back to sign in</button>');
  let busy=false;
  $('reset-form').addEventListener('submit',async ev=>{
    ev.preventDefault(); if(busy)return;
    const address=$('reset-email').value.trim();
    if(!address){ $('reset-message').innerHTML='<p class="auth-error">Enter your email address.</p>'; return; }
    busy=true; const submit=$('reset-submit'); submit.disabled=true;
    submit.innerHTML='<span class="spin" aria-hidden="true"></span> Sending';
    try{
      const data=await client.sendPasswordReset(address);
      if(data&&data.error)throw new Error(data.error);
      $('reset-message').innerHTML='<p class="auth-ok" role="status">If an account exists for that email, a reset link is on its way. It opens dashboard.bcs.ad, and your new password signs you in here too.</p>';
      submit.textContent='Link sent';
    }catch(e){
      busy=false; submit.disabled=false; submit.textContent='Email me the link';
      $('reset-message').innerHTML='<p class="auth-error" role="alert">'+esc(e&&e.kind==='offline'?'The app could not reach BCS. Check your connection and try again.':'The reset email did not go through. Please try again in a moment.')+'</p>';
    }
  });
  $('reset-back').onclick=()=>showLogin(opts);
  keepAboveKeyboard();
}
/* The first input in a fixed-body shell. The auth column scrolls on
   its own, and the visual viewport tells us how much room the keyboard
   took, so the gold button never ends up underneath it. panShift()
   below stays the helper for anything that measures rects mid-pan. */
function keepAboveKeyboard(){
  const auth=$('auth');
  const apply=()=>{
    const vv=window.visualViewport;
    auth.style.paddingBottom=vv?Math.max(0,innerHeight-vv.height-vv.offsetTop)+'px':'';
  };
  apply();
  if(window.visualViewport){ window.visualViewport.onresize=apply; window.visualViewport.onscroll=apply; }
  auth.querySelectorAll('input').forEach(input=>input.addEventListener('focus',()=>{
    setTimeout(()=>{ apply(); input.scrollIntoView({block:'center',behavior:reduced.matches?'auto':'smooth'}); },260);
  }));
}
function showSetupIncomplete(user,reason){
  document.body.classList.remove('signed-in');
  $('auth').innerHTML=authShell(
    '<h1>Finish setup first</h1>'
    +'<p class="lead">'+esc(reason)+' Setup lives on the dashboard, where Telegram linking and your engine pick already work, so the app does not grow a second copy of it.</p>'
    +'<a class="gold-btn" href="'+esc(client.config.dashboardUrl+'/welcome-setup.html')+'">Finish setup on the dashboard</a>'
    +'<button class="quiet-btn" id="setup-retry" type="button">I finished, check again</button>'
    +'<p class="auth-note">Signed in as '+esc(user.email||'')+'</p>'
    +'<button class="quiet-btn" id="setup-signout" type="button">Sign out</button>');
  $('setup-retry').onclick=()=>{ showChecking(); enterApp(); };
  $('setup-signout').onclick=()=>signOut();
}
function showAccountProblem(user,retry){
  document.body.classList.remove('signed-in');
  $('auth').innerHTML=authShell(
    '<h1>We could not load your plan</h1>'
    +'<p class="lead">You are signed in, but BCS did not answer when the app asked which engines are yours. The app will not guess at that, because a guess here either locks you out of what you paid for or gives away what you did not.</p>'
    +'<button class="gold-btn" id="problem-retry" type="button">Try again</button>'
    +'<p class="auth-note">Signed in as '+esc(user.email||'')+'</p>'
    +'<button class="quiet-btn" id="problem-signout" type="button">Sign out</button>');
  $('problem-retry').onclick=retry;
  $('problem-signout').onclick=()=>signOut();
}

/* ---- the login decision, ported from the dashboard ----
   Same three answers login-app.js reaches, in this shell's own rooms:
   entitled goes to Alerts, setup incomplete goes to the dashboard,
   blocked gets the inactive notice plus a sign-out. An account with
   no plan is the one place the app answers differently on purpose:
   locked engines and a demo route, per Canon, instead of onboarding
   for a purchase that never happened. */
async function enterApp(returnTo){
  const user=client.user();
  if(!user){ showLogin(); return; }
  let entitlement,tickers;
  try{
    [entitlement,tickers]=await Promise.all([client.entitlement(),client.myTickers()]);
  }catch(e){
    if(e&&e.kind==='session_expired'){ clearMemberData(); client.forgetSession(); showLogin({notice:'Your session ended. Sign in again.'}); return; }
    showAccountProblem(user,()=>{ showChecking(); enterApp(returnTo); });
    return;
  }
  const granted=[...new Set((tickers||[]).map(s=>String(s).trim().toUpperCase()).filter(s=>ENGINE_NAMES[s]))];
  /* Staff get the whole channel set from the SQL function, NVDA
     included, which no member plan can produce. That is the tell, and
     it keeps a staff account without an entitlement row out of the
     setup screen. Everyone else intersects with the live eleven here
     too, so a legacy Vigil NVDA pick can never open shadow rows. */
  const isStaff=LIVE_ENGINES.every(s=>granted.includes(s))&&granted.includes('NVDA');
  const entitled=isStaff?granted:granted.filter(s=>LIVE_ENGINES.includes(s));
  const status=String(entitlement?.entitlement_status||'').toLowerCase();
  const plan=String(entitlement?.plan||entitlement?.plan_key||'').toLowerCase();

  if(!isStaff&&entitlement&&BLOCKED.has(status)){
    clearMemberData();
    await client.signOut();
    showLogin({notice:'This account is inactive. Contact support@bcs.ad if you need help.'});
    return;
  }
  if(!isStaff&&entitlement){
    const setupCompleted=(user.user_metadata||{}).setup_completed===true;
    const allowed=String(entitlement.allowed_ticker||'').trim();
    const list=Array.isArray(entitlement.allowed_tickers)?entitlement.allowed_tickers.filter(Boolean):[];
    if(status==='pending_channel_selection'||(plan==='single'&&!allowed&&list.length===0)){
      showSetupIncomplete(user,'Your plan is waiting on an engine pick.');
      return;
    }
    if(!setupCompleted&&status==='active'){
      showSetupIncomplete(user,'Your account is active, and setup is not finished yet.');
      return;
    }
  }
  const hasPlan=isStaff||(status==='active'&&entitled.length>0);
  let label,sub;
  if(isStaff){ label='Staff'; sub='Every live engine, plus NVDA history'; }
  else if(!hasPlan){ label='No plan yet'; sub='Engines stay locked until a plan covers them'; }
  else if(plan==='single'){ label='Vigil'+(entitled[0]?' · '+entitled[0]:''); sub='One engine of your choosing'; }
  else if(plan==='bundle'){ label='Signum'; sub=SIGNUM_LINE; }
  else { label=PLAN_LABELS[plan]||'Oculus'; sub='Every live engine'; }

  member={user,entitlement,entitled:hasPlan?entitled:[],label,sub,isStaff,hasPlan,plan};
  loadContracts();
  document.body.classList.add('signed-in');
  $('auth').innerHTML='';
  if(returnTo&&ROOMS.includes(returnTo))room=returnTo;
  document.body.dataset.room=room;
  document.querySelectorAll('.room').forEach(s=>s.classList.toggle('on',s.id==='room-'+room));
  document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on',t.dataset.room===room));
  document.querySelectorAll('#dots i').forEach(x=>x.classList.toggle('on',x.dataset.room===room));
  $('dots-name').textContent=NAMES[room]; moveGlass();
  renderAll();
  await refreshAll();
  await honorDeepLink();
  startPolling();
}

/* ---- data ---- */
let pollTimer=null, refreshing=false;
function startPolling(){
  if(pollTimer)return;
  /* Thirty seconds while visible, the dashboard's cadence, plus a
     refetch when the app comes back or the network does. A hidden app
     does not need a fresh list, and it definitely does not need the
     list rebuilt under it. */
  pollTimer=setInterval(()=>{ if(!document.hidden&&member)refreshAll(); },30000);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&member)refreshAll(); });
  window.addEventListener('online',()=>{ if(member)refreshAll(); });
}
async function refreshAll(){
  if(!member||refreshing)return;
  refreshing=true;
  document.querySelectorAll('.refresh').forEach(b=>b.classList.add('busy'));
  const problems=[];
  /* No plan means no signal query at all. There is nothing entitled
     to ask for, and asking anyway is how locked data finds a way in. */
  const feedJob=member.entitled.length?client.signals(member.entitled).then(rows=>{
    const mine=new Set(member.entitled), next={};
    (rows||[]).forEach(row=>{
      const stock=String(row.stock||'').trim().toUpperCase();
      /* The query and row-level security already scoped this. The
         check stays anyway, because it costs nothing and it can only
         ever narrow. */
      if(!mine.has(stock)||!row.id)return;
      /* The query already requires an exit reason for closed rows.
         This catches a whitespace-only reason, which SQL inequality
         cannot see, and it can only ever narrow. */
      if(!isResolvedOrOpen(row))return;
      next[row.id]={...row,stock};
    });
    trades=next;
    events=Object.values(trades).flatMap(eventsFor).sort((a,b)=>b.at-a.at);
    feedState='ok'; lastGoodAt=new Date();
  }).catch(e=>{ problems.push(e); if(feedState!=='ok')feedState='error'; }):Promise.resolve().then(()=>{ feedState='ok'; });
  const briefJob=client.brief().then(row=>{
    briefRow=row&&String(row.body||'').trim()?row:null;
    briefState=briefRow?'ok':'empty';
  }).catch(e=>{ problems.push(e); if(briefState!=='ok')briefState='error'; });
  await Promise.all([feedJob,briefJob]);
  refreshing=false;
  document.querySelectorAll('.refresh').forEach(b=>b.classList.remove('busy'));
  if(!member)return;
  const expired=problems.find(e=>e&&e.kind==='session_expired');
  if(expired){ sessionExpired(); return; }
  /* A failed refresh keeps the last good data and says so, with the
     time it was good. Looking exactly like success is the one thing
     it must not do. */
  refreshProblem=problems.length?(problems[0].kind==='offline'?'offline':'server'):null;
  renderAll();
}
function freshnessWords(){
  if(refreshProblem&&lastGoodAt)return 'Couldn’t refresh, showing '+ET.format(lastGoodAt)+' ET';
  if(refreshProblem)return 'Couldn’t reach BCS';
  return lastGoodAt?'Updated '+ET.format(lastGoodAt)+' ET':'';
}

/* ---- rendering ---- */
const openTrades=()=>Object.values(trades).filter(t=>t.status!=='Closed')
  .sort((a,b)=>(when(b.timestamp)||0)-(when(a.timestamp)||0));
const closedTrades=()=>Object.values(trades).filter(t=>t.status==='Closed')
  .sort((a,b)=>(resolveClosedAt(b)||0)-(resolveClosedAt(a)||0));
const latestEventFor=id=>events.find(e=>e.trade===id);
function eventRow(e,timeWords){
  return '<button class="row '+accentCls(e)+'" data-trade="'+esc(e.trade)+'"><span class="main">'+alertHead(e)
    +'<div class="b">'+bodyHtml(e)+'</div></span><time>'+esc(timeWords)+'</time></button>';
}
function demoCard(){
  return '<div class="demo-card"><div class="t">See it working first</div>'
    +'<div class="b">A demo walks the engines, the alerts, and the recorded ledger with a person, so you can judge the thing itself instead of a sales page.</div>'
    +'<a class="gold-btn" href="'+esc(client.config.demoUrl)+'" target="_blank" rel="noopener">Book a demo</a></div>';
}
function renderAll(){
  if(!member)return;
  renderAlerts(); renderEngines(); renderHistory(); renderBrief();
  bindRows();
}
function renderAlerts(){
  const box=$('alerts-scroll');
  if(!member.hasPlan){
    $('alerts-sub').textContent=member.label+' · '+(member.user.email||'');
    box.innerHTML='<div class="empty"><div class="t">No alerts on this account yet</div>'
      +'<div class="b">Your account works, and no plan covers an engine on it right now. The engines are in the Engines room, locked and named plainly.</div></div>'
      +demoCard()+'<div class="note">'+esc(LIVE_NOTE)+'</div>';
    return;
  }
  if(feedState==='loading'){ $('alerts-sub').textContent='Loading your engines'; box.innerHTML=''; return; }
  if(feedState==='error'&&!events.length){
    $('alerts-sub').textContent='Couldn’t reach BCS';
    box.innerHTML='<div class="empty"><div class="t">Your alerts did not load</div>'
      +'<div class="b">The app could not reach BCS, so it will not show you an empty feed and call it a quiet day. Telegram still has everything.</div>'
      +'<button class="gold-btn" data-retry type="button">Try again</button></div>';
    return;
  }
  const open=openTrades();
  // No engine count beside the plan name: Canon ruled Oculus is "Every live
  // engine", never a count, and a derived count still reads as one.
  $('alerts-sub').textContent=[member.label,
    freshnessWords()].filter(Boolean).join(' · ');
  let h='';
  if(deepLinkMiss)h+='<p class="status-note">That alert is not in your feed. It may belong to an engine your plan does not cover, or it may have aged out of the loaded window.</p>';
  if(!events.length){
    h+='<div class="empty"><div class="t">Quiet so far</div>'
      +'<div class="b">No recorded alerts on your engines in the loaded window. When one of them fires, the alert lands here and in Telegram.</div></div>';
    box.innerHTML=h+'<div class="note">'+esc(LIVE_NOTE)+'</div>';
    return;
  }
  const latest=events[0];
  h+='<button class="latest '+accentCls(latest)+'" data-trade="'+esc(latest.trade)+'">'+glyph(latest)
    +'<div class="when">Latest · '+DAY.format(latest.at)+' · '+ET.format(latest.at)+' ET</div>'
    +'<div class="t">'+esc(latest.title)+'</div><div class="b">'+bodyHtml(latest)+'</div></button>';
  /* Open trades get their own heading, never mixed into the closed
     story. A member holding a position should never have to work out
     which rows are still alive. */
  h+='<div class="day">Open trades</div>';
  if(open.length){
    h+='<div class="card">'+open.map(t=>{
      const e=latestEventFor(t.id)||eventsFor(t)[0];
      return e?eventRow(e,ET.format(e.at)):'';
    }).join('')+'</div>';
  }else{
    h+='<div class="card"><div class="kv"><span>Nothing open on your engines right now</span></div></div>';
  }
  h+='<div class="day">Recent alerts</div>';
  let day='';
  events.slice(1,70).forEach(e=>{
    const d=DAY.format(e.at);
    if(d!==day){ h+='<div class="day">'+d+'</div>'; day=d; }
    h+=eventRow(e,ET.format(e.at));
  });
  h+='<div class="note">'+esc(LIVE_NOTE)+'</div>';
  box.innerHTML=h;
}
function renderEngines(){
  $('engines-sub').textContent=member.label+' · '+member.sub;
  const fleet=LIVE_ENGINES.slice();
  member.entitled.forEach(s=>{ if(!fleet.includes(s))fleet.push(s); });
  const mine=fleet.filter(s=>member.entitled.includes(s));
  const locked=fleet.filter(s=>!member.entitled.includes(s));
  const engRow=s=>{
    const last=events.find(e=>e.stock===s);
    return '<button class="eng" data-engine="'+s+'"><span class="mono">'+s[0]+'</span><span><div class="sym">'+s+'</div><div class="nm">'+esc(ENGINE_NAMES[s])+'</div></span><span class="end">'+(last?DAY.format(last.at)+'<br>last alert':'no recent alert')+'</span></button>';
  };
  let g='';
  if(mine.length)g+='<div class="day">Yours</div><div class="card">'+mine.map(engRow).join('')+'</div>';
  if(locked.length){
    /* Locked means symbol, name, and carrier. No last-alert date,
       because a date tells a member exactly when an engine they do
       not pay for fired, and that is a teaser whether anyone meant
       it as one or not. */
    g+='<div class="day">'+(member.hasPlan?'Not in '+esc(member.label.split(' ')[0]):'Locked engines')+'</div><div class="card">'
      +locked.map(s=>'<button class="eng locked" data-locked="'+s+'"><span class="mono">'+GLYPH.lock+'</span><span><div class="sym">'+s+'</div><div class="nm">'+esc(ENGINE_NAMES[s])+'</div></span><span class="end">'+esc(carrierWords(s))+'<br>'+(carriersFor(s).length>1?'carry it':'carries it')+'</span></button>').join('')
      +'</div>';
  }
  if(member.plan==='bundle')g+='<div class="note">Signum covers '+esc(SIGNUM_LINE)+'</div>';
  if(!member.hasPlan)g+=demoCard();
  $('engines-scroll').innerHTML=g;
}
function renderHistory(){
  const box=$('history-scroll');
  if(!member.hasPlan){
    $('history-sub').textContent='Locked until a plan covers an engine';
    box.innerHTML='<div class="empty"><div class="t">No history of your own yet</div>'
      +'<div class="b">Closed alerts sit in the public ledger for anyone to check. This room shows the engines your plan covers, once a plan covers one.</div></div>'+demoCard();
    return;
  }
  if(feedState==='loading'){ $('history-sub').textContent='Loading'; box.innerHTML=''; return; }
  const closed=closedTrades();
  /* 100 is the query window, not a count. SPY alone has far more
     closed rows than the window, and the subtitle admits it. */
  $('history-sub').textContent='From the latest 100 closed trades on your engines';
  let h='<div class="note" style="padding:2px 6px 12px">'+esc(PREMIUM_COPY.historyHeader)+'</div>';
  if(!closed.length){
    h+=feedState==='error'
      ?'<div class="empty"><div class="t">History did not load</div><div class="b">The app could not reach BCS. Pull down to try again.</div><button class="gold-btn" data-retry type="button">Try again</button></div>'
      :'<div class="empty"><div class="t">Nothing closed yet</div><div class="b">No closed trades on your engines in the loaded window. Open trades live in Alerts, under their own heading.</div></div>';
    box.innerHTML=h; return;
  }
  h+='<div class="day">Closed trades</div><div class="card">'+closed.map(t=>{
    const e=events.find(x=>x.trade===t.id&&x.kind==='close')||eventsFor(t).slice(-1)[0];
    return e?eventRow(e,DAY.format(e.at)):'';
  }).join('')+'</div>';
  box.innerHTML=h;
}
function bindRows(){
  document.querySelectorAll('[data-trade]').forEach(b=>b.onclick=()=>openTrade(b.dataset.trade));
  document.querySelectorAll('[data-engine]').forEach(b=>b.onclick=()=>engineSheet(b.dataset.engine));
  document.querySelectorAll('[data-locked]').forEach(b=>b.onclick=()=>lockedSheet(b.dataset.locked));
  document.querySelectorAll('[data-retry]').forEach(b=>b.onclick=()=>refreshAll());
  deskDefault();
}

/* ---- Brief ----
   The body column is raw edition text, and the dashboard's renderer
   passes staff-authored HTML through. This app does not: an HTML body
   gets reduced to its text first, then every line is escaped before
   the small markdown pass (section headers, bullets, bold) builds
   markup the app wrote itself. A parser will age as editions change
   shape, and the failure mode here is plain paragraphs, never a
   script. The ticker array stays off screen on purpose, because
   ingest tags the same six names on every edition and the app should
   not present that as the engines this brief covers. */
function briefText(raw){
  let text=String(raw||'');
  if(/<(p|h[1-6]|ul|ol|div|br)\b/i.test(text)){
    const doc=new DOMParser().parseFromString(
      text.replace(/<\/(p|div|h[1-6]|li)>/gi,'\n\n').replace(/<br\s*\/?>/gi,'\n'),'text/html');
    doc.querySelectorAll('script,style').forEach(el=>el.remove());
    text=doc.body?doc.body.textContent||'':'';
  }
  return text.replace(/^BCS\s+Briefing[^]*?20\d{2}\s+/,'').trim();
}
function briefInline(line){
  return esc(line)
    .replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>')
    .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g,'$1');
}
function briefSections(text){
  const sections=[]; let current={header:null,lines:[]};
  text.split('\n').forEach(line=>{
    const trimmed=line.trim();
    const m=trimmed.match(/^\*\*([^*]+)\*\*\s*:?\s*$/)||trimmed.match(/^#{1,3}\s+(.+)$/);
    if(m){ if(current.header||current.lines.join('').trim())sections.push(current); current={header:m[1].trim(),lines:[]}; }
    else current.lines.push(line);
  });
  if(current.header||current.lines.join('').trim())sections.push(current);
  return sections;
}
function briefBodyHtml(lines){
  const blocks=[]; let para=[],list=[];
  const flushPara=()=>{ if(para.length){ blocks.push('<p>'+briefInline(para.join(' '))+'</p>'); para=[]; } };
  const flushList=()=>{ if(list.length){ blocks.push('<ul>'+list.map(x=>'<li>'+briefInline(x)+'</li>').join('')+'</ul>'); list=[]; } };
  lines.forEach(line=>{
    const t=line.trim();
    if(!t){ flushPara(); flushList(); return; }
    const bullet=t.match(/^(?:[-•☐✓])\s+(.+)$/);
    if(bullet){ flushPara(); list.push((t.startsWith('✓')?'✓ ':'')+bullet[1]); return; }
    flushList(); para.push(t);
  });
  flushPara(); flushList();
  return blocks.join('');
}
function renderBrief(){
  const box=$('brief-scroll');
  if(briefState==='loading'){ $('brief-sub').textContent='Loading the newest edition'; box.innerHTML=''; return; }
  if(briefState==='error'){
    $('brief-sub').textContent='Couldn’t reach BCS';
    box.innerHTML='<div class="empty"><div class="t">The brief did not load</div>'
      +'<div class="b">The app could not reach BCS, so this room stays honest instead of blank. Pull down to try again.</div>'
      +'<button class="gold-btn" data-retry type="button">Try again</button></div>';
    return;
  }
  if(briefState==='empty'||!briefRow){
    $('brief-sub').textContent='No edition published yet';
    box.innerHTML='<div class="empty"><div class="t">Nothing published yet</div>'
      +'<div class="b">The newest edition lands here on its own once it publishes. Pull down to check.</div></div>';
    return;
  }
  const b=briefRow, published=when(b.published_at);
  $('brief-sub').textContent=[b.edition,published?DAY.format(published):null,
    b.read_minutes?b.read_minutes+' min read':null].filter(Boolean).join(' · ');
  let h='<div class="brief-title">'+esc(b.title||'The BCS Brief')+'</div>';
  if(b.dek)h+='<p class="brief-dek">'+esc(b.dek)+'</p>';
  h+='<div class="brief-meta">The BCS Desk'+(published?' · '+FULL.format(published):'')+'</div>';
  h+=briefSections(briefText(b.body)).map(section=>{
    const body=briefBodyHtml(section.lines);
    if(!body&&!section.header)return '';
    return '<div class="brief-card">'+(section.header?'<h2>'+esc(section.header)+'</h2>':'')+body+'</div>';
  }).join('');
  box.innerHTML=h;
}

/* ---- pushed trade detail, edge-swipe back ---- */
function openTrade(id){
  const t=trades[id]; if(!t)return;
  const evs=events.filter(e=>e.trade===id).slice().sort((a,b)=>a.at-b.at);
  const d=$('detail'), closed=t.status==='Closed';
  const targetRow=(n)=>{
    const planned=num(t['play_tp'+n]);
    /* There is no TP3 timestamp or price column in production: a
       TP3 close stamps the close itself, and its exit is the touch. */
    if(n===3&&closed&&closeWords(t).tp3){
      const at=resolveClosedAt(t);
      return [num(t.exit_price)!=null?price(t.exit_price):null,'premium '+legFigure(premiumLeg(t,'tp3')),
        at?ET.format(at)+' ET':null].filter(Boolean).join(' · ');
    }
    const at=n===3?null:when(t['tp'+n+'_at']);
    if(at)return [num(t['tp'+n+'_price'])!=null?price(t['tp'+n+'_price']):null,
      'premium '+legFigure(premiumLeg(t,'tp'+n)),ET.format(at)+' ET'].filter(Boolean).join(' · ');
    if(closed)return planned!=null?'not reached · level '+price(planned):'not reached';
    return planned!=null?'level '+price(planned):'–';
  };
  const rows=[
    ['Entry',[num(t.price)!=null?price(t.price):null,'premium '+legFigure(premiumLeg(t,'entry'))].filter(Boolean).join(' · ')],
    ['TP1',targetRow(1)],
    ['TP2',targetRow(2)],
    ['TP3',targetRow(3)]
  ];
  if(closed){
    rows.push(['Exit',[num(t.exit_price)!=null?price(t.exit_price):null,'premium '+legFigure(premiumLeg(t,'exit'))].filter(Boolean).join(' · ')]);
    rows.push(['Closed',esc(t.exit_reason||'–')]);
  }else{
    /* An open trade says so, with the stop that is actually live. The
       trailing stop wins over the planned one, because that is the
       number the engine is defending right now. */
    const stop=num(t.active_stop_price)??num(t.play_stop);
    rows.push(['Stop',stop!=null?price(stop)+(num(t.active_stop_price)!=null?' · trailing':''):'–']);
    rows.push(['Status','Open'+(t.tp2_at?' · after TP2':t.tp1_at?' · after TP1':'')]);
  }
  d.innerHTML='<header class="head"><button class="back" id="dback"><span class="chev">‹</span>'+NAMES[room]+'</button>'
   +'<div class="kicker">'+esc(t.signal_title||'Signal Engine')+'</div><h1>'+esc(t.stock)+' <em>'+esc(contractWord(t))+'</em></h1>'
   +'<div class="sub">'+esc(strikeWord(t))+' '+esc(contractWord(t))+' · '+esc(expirationWords(t)||'expiry not recorded')+' · '+esc(closed?'Closed':'Open')+'</div></header>'
   +'<div class="scroll"><div class="card" style="padding:8px 17px"><div class="tl">'
   +evs.map(e=>'<div class="step '+accentCls(e)+'"><div>'+alertHead(e)+'<div class="b">'+bodyHtml(e)+'\n'+DAY.format(e.at)+' · '+ET.format(e.at)+' ET</div></div></div>').join('')
   +'</div></div><div class="day">The contract</div><div class="card">'
   +rows.map(([k,v])=>'<div class="kv"><span>'+k+'</span><b>'+v+'</b></div>').join('')
   +'</div>'+(premiumNote(t)?'<div class="note">'+esc(premiumNote(t))+'</div>':'')+'</div>';
  d.classList.add('live'); d.style.transition='none'; d.style.transform='translateX(102%)';
  if(wideMQ.matches){ deskPicked=true; d.style.transition='none'; d.style.transform='none'; if(navigator.vibrate)navigator.vibrate(2); return; }
  setUnder(1,0); requestAnimationFrame(()=>requestAnimationFrame(()=>{ d.style.transition='transform .42s cubic-bezier(.22,1,.36,1)'; d.style.transform='none'; setUnder(0,420); }));
  $('dback').onclick=()=>closeTrade(); edgeSwipeBack(d);
  if(navigator.vibrate)navigator.vibrate(2);
}
function underRoom(){ return $('room-'+room); }
function setUnder(p,ms){ const u=underRoom(); if(!u)return;
  u.style.transition=ms?('transform '+ms+'ms cubic-bezier(.22,1,.36,1),filter '+ms+'ms'):'none';
  u.style.transform='translateX('+(-innerWidth*.25*(1-p))+'px)';
  u.style.filter='brightness('+(0.55+0.45*p)+')'; }
function clearUnder(){ const u=underRoom(); if(u){u.style.transition='';u.style.transform='';u.style.filter='';} }
let deskPicked=false;
function deskDefault(){ if(!wideMQ.matches||!member||deskPicked)return;
  if(events[0])openTrade(events[0].trade); else deskEmpty(); }
function deskEmpty(){ $('detail').innerHTML='<div class="desk-empty"><div><img src="crest.webp" alt=""><div class="t">Pick an alert</div><div class="b">The trade opens here, entry to exit, with the list still beside it. Keys 1 to 4 move between rooms.</div></div></div>'; }
function closeTrade(v){
  if(wideMQ.matches){ deskEmpty(); return; }
  const d=$('detail'), ms=Math.max(220,Math.min(460, v? (innerWidth-Math.max(0,parseFloat((d.style.transform.match(/translateX\(([\d.]+)px\)/)||[])[1])||0))/Math.max(.4,v) : 360));
  d.style.transition='transform '+ms+'ms cubic-bezier(.22,1,.36,1)'; d.style.transform='translateX(102%)';
  setUnder(1,ms);
  setTimeout(()=>{d.classList.remove('live');d.style.boxShadow='';clearUnder();},ms+20);
}
function edgeSwipeBack(box){
  let g=null;
  box.ontouchstart=e=>{ const t=e.touches[0]; if(t.clientX>32||e.touches.length!==1)return;
    g={x:t.clientX,y:t.clientY,dx:0,live:false,pts:[{x:t.clientX,t:performance.now()}]}; };
  box.ontouchmove=e=>{ if(!g)return; const t=e.touches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
    if(!g.live){ if(Math.abs(dy)>14&&Math.abs(dy)>Math.abs(dx)){g=null;return;} if(dx<10)return;
      g.live=true; box.style.transition='none';
      box.style.boxShadow='inset 1px 0 0 rgba(215,184,135,.75),inset 3px 0 0 rgba(179,161,125,.18),-24px 0 60px rgba(0,0,0,.55)'; }
    g.dx=Math.max(0,dx); g.pts.push({x:t.clientX,t:performance.now()}); if(g.pts.length>6)g.pts.shift();
    box.style.transform='translateX('+g.dx+'px)'; setUnder(Math.min(1,g.dx/innerWidth),0);
    if(e.cancelable)e.preventDefault(); };
  const end=()=>{ if(!g)return; const {dx,live,pts}=g; g=null; if(!live)return;
    const a=pts[0], b=pts[pts.length-1], v=(b.x-a.x)/Math.max(1,b.t-a.t);
    if(v<-0.45){ /* flick back cancels from anywhere */ }
    else if(v>0.45||dx>innerWidth/3){ closeTrade(v); return; }
    const ms=Math.max(200,Math.min(440,dx/Math.max(.35,Math.abs(v)||.6)));
    box.style.transition='transform '+ms+'ms cubic-bezier(.22,1.12,.36,1)'; box.style.transform='none';
    setUnder(0,ms); setTimeout(()=>box.style.boxShadow='',ms); };
  box.ontouchend=end; box.ontouchcancel=end;
}
/* Safari keyboard pan guard (Wick, December 20th). Safari measures
   rects from the visible top while Chrome uses the layout top, so a
   rect written into a fixed element during a keyboard pan lands a
   full pan away. */
function panShift(){ const q=document.createElement('div');
  q.style.cssText='position:fixed;top:0;left:0;width:1px;height:1px;visibility:hidden;pointer-events:none';
  document.body.appendChild(q); const y=q.getBoundingClientRect().top; q.remove(); return y; }
function toLayout(rect){ const s=panShift(); return {top:rect.top-s,left:rect.left,bottom:rect.bottom-s,right:rect.right,width:rect.width,height:rect.height}; }

/* ---- rooms, tab bar or swipe (Lumen gestures, as approved) ---- */
function showRoom(name){
  if(!ROOMS.includes(name))return;
  if(name===room){ $(name+'-scroll')?.scrollTo({top:0,behavior:'smooth'}); return; }
  lastDir=ROOMS.indexOf(name)>=ROOMS.indexOf(room)?1:-1; room=name; document.body.dataset.room=name;
  document.querySelectorAll('.tab').forEach(t=>{ const on=t.dataset.room===name; t.classList.toggle('on',on);
    if(on&&!reduced.matches){t.classList.remove('pop');void t.offsetWidth;t.classList.add('pop');} });
  document.querySelectorAll('#dots i').forEach(x=>x.classList.toggle('on',x.dataset.room===name));
  $('dots-name').textContent=NAMES[name]; moveGlass();
  document.querySelectorAll('.room').forEach(s=>s.classList.toggle('on',s.id==='room-'+name));
  const el=$('room-'+name);
  if(el&&!reduced.matches)el.animate([{opacity:0,transform:'translateX('+(lastDir*26)+'px)'},{opacity:1,transform:'none'}],{duration:340,easing:'cubic-bezier(.22,1,.36,1)'});
  if(navigator.vibrate)navigator.vibrate(2);
}
function moveGlass(){ const i=ROOMS.indexOf(room); $('tabglass').style.transform='translateX('+(i*100)+'%)'; }
document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>{ if(!tabDragMoved) showRoom(t.dataset.room); });
let tabDragMoved=false;
(function tabDrag(){
  const bar=$('tabbar'), glass=$('tabglass'); let g=null;
  bar.addEventListener('touchstart',e=>{
    const t=e.touches[0], r=bar.getBoundingClientRect();
    g={x:t.clientX, r, w:(r.width-6)/ROOMS.length, i:ROOMS.indexOf(room), dx:0}; tabDragMoved=false;
  },{passive:true});
  bar.addEventListener('touchmove',e=>{
    if(!g)return; const dx=e.touches[0].clientX-g.x;
    if(Math.abs(dx)<6&&!tabDragMoved)return;
    tabDragMoved=true; bar.classList.add('dragging'); g.dx=dx;
    const px=Math.max(0,Math.min(g.w*(ROOMS.length-1), g.i*g.w+dx));
    glass.style.transform='translateX('+px+'px)';
    const near=Math.round(px/g.w);
    document.querySelectorAll('.tab').forEach((t,j)=>t.classList.toggle('on',j===near));
    if(e.cancelable)e.preventDefault();
  },{passive:false});
  const end=()=>{
    if(!g)return; const {w,i,dx}=g; g=null; bar.classList.remove('dragging');
    if(!tabDragMoved)return;
    const px=Math.max(0,Math.min(w*(ROOMS.length-1),i*w+dx)), near=Math.round(px/w);
    glass.style.transform='translateX('+px+'px)';
    requestAnimationFrame(()=>{ if(ROOMS[near]===room) moveGlass(); else showRoom(ROOMS[near]); });
    setTimeout(()=>tabDragMoved=false,350);
  };
  bar.addEventListener('touchend',end); bar.addEventListener('touchcancel',end);
})();
document.querySelectorAll('#dots i').forEach(x=>x.onclick=()=>showRoom(x.dataset.room));
function navMode(){return localStorage.getItem('bcs-nav')||'tabs'}
function setNav(m){document.body.dataset.nav=m;try{localStorage.setItem('bcs-nav',m);}catch(_){}}
setNav(navMode());
(function swipeRooms(){
  let g=null;
  document.addEventListener('touchstart',e=>{
    if(!member||navMode()!=='swipe'||$('detail').classList.contains('live')||$('sheet').classList.contains('live')||e.touches.length!==1)return;
    const t=e.touches[0]; if(t.clientX>30&&t.clientX<innerWidth-30)return;
    g={x:t.clientX,y:t.clientY,dx:0,at:performance.now(),live:false};
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!g)return; const t=e.touches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
    if(!g.live){ if(Math.abs(dy)>16&&Math.abs(dy)>Math.abs(dx)){g=null;return;} if(Math.abs(dx)<14)return; g.live=true; }
    g.dx=dx; const i=ROOMS.indexOf(room);
    const resist=(i===0&&dx>0)||(i===ROOMS.length-1&&dx<0)?dx*.28:dx;
    g.el=$('room-'+room); if(g.el)g.el.style.transform='translateX('+resist+'px)';
    if(e.cancelable)e.preventDefault();
  },{passive:false});
  const end=()=>{ if(!g)return; const {dx,live,el,at}=g; g=null; if(!live)return;
    if(el)el.style.transform=''; const i=ROOMS.indexOf(room), flick=Math.abs(dx)>42&&performance.now()-at<280;
    if((dx<-72||(flick&&dx<0))&&i<ROOMS.length-1)showRoom(ROOMS[i+1]);
    else if((dx>72||(flick&&dx>0))&&i>0)showRoom(ROOMS[i-1]);
    else if(el&&!reduced.matches)el.animate([{transform:'translateX('+(dx*.6)+'px)'},{transform:'none'}],{duration:360,easing:'cubic-bezier(.22,1.25,.36,1)'}); };
  document.addEventListener('touchend',end); document.addEventListener('touchcancel',end);
})();
/* ---- pull to refresh, every room including Brief ---- */
function pullToRefresh(scroller){
  let g=null,busy=false; const ptr=$('ptr');
  scroller.addEventListener('touchstart',e=>{ if(!member||scroller.scrollTop>0||busy||e.touches.length!==1)return;
    g={y:e.touches[0].clientY,x:e.touches[0].clientX,d:0}; },{passive:true});
  scroller.addEventListener('touchmove',e=>{ if(!g)return;
    const dy=e.touches[0].clientY-g.y,dx=e.touches[0].clientX-g.x;
    if(dy<=0||Math.abs(dx)>Math.abs(dy)){g.d=0;ptr.style.opacity=0;return;}
    g.d=Math.min(dy*.55,92); ptr.style.opacity=Math.min(g.d/46,1);
    ptr.style.transform='translateY('+g.d+'px) rotate('+(g.d*3.2)+'deg)';
    if(e.cancelable)e.preventDefault(); },{passive:false});
  const end=async()=>{ if(!g)return; const d=g.d; g=null;
    if(d<54){ptr.style.transition='all .3s';ptr.style.opacity=0;ptr.style.transform='';setTimeout(()=>ptr.style.transition='',320);return;}
    busy=true; ptr.classList.add('spin'); const t0=Date.now();
    await refreshAll();
    await new Promise(r=>setTimeout(r,Math.max(0,420-(Date.now()-t0))));
    ptr.classList.remove('spin'); ptr.style.opacity=0; ptr.style.transform=''; busy=false; };
  scroller.addEventListener('touchend',end); scroller.addEventListener('touchcancel',end);
}
ROOMS.forEach(r=>pullToRefresh($(r+'-scroll')));
document.querySelectorAll('.refresh').forEach(b=>b.onclick=()=>refreshAll());
wideMQ.addEventListener('change',()=>{ clearUnder(); $('detail').style.transform='';
  if(wideMQ.matches){ deskPicked=false; deskDefault(); } else $('detail').classList.remove('live'); });
/* Keyboard is first class on desktop: 1 to 4 rooms, R refreshes,
   Escape steps back. Never while someone is typing. */
document.addEventListener('keydown',e=>{
  if(!member||e.metaKey||e.ctrlKey)return;
  const tag=(document.activeElement||{}).tagName;
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;
  if(wideMQ.matches&&e.key>='1'&&e.key<='4')showRoom(ROOMS[+e.key-1]);
  else if(e.key==='r'||e.key==='R')refreshAll();
  else if(e.key==='Escape'){ if(sheet.classList.contains('live'))closeSheet(); else if(wideMQ.matches){ deskPicked=false; deskDefault(); } } });

/* ---- sheet with detents ---- */
const sheet=$('sheet'), scrim=$('scrim'); let detent=.92;
const sheetY=d=>(0.92-d)*innerHeight;
function openSheet(html,d=.92){
  $('sheetbody').innerHTML=html; $('sheetbody').scrollTop=0; detent=d;
  sheet.classList.add('live'); scrim.classList.add('on');
  sheet.style.transition='none'; sheet.style.transform='translateY(105%)';
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    sheet.style.transition='transform .48s cubic-bezier(.22,1.08,.36,1)';
    sheet.style.transform='translateY('+sheetY(detent)+'px)'; }));
}
function closeSheet(){ scrim.classList.remove('on');
  sheet.style.transition='transform .38s cubic-bezier(.3,.7,.3,1)'; sheet.style.transform='translateY(105%)';
  setTimeout(()=>sheet.classList.remove('live'),400); }
scrim.onclick=closeSheet;
(function sheetDrag(){
  let g=null; const grab=$('grab'), body=$('sheetbody');
  const start=e=>{ const t=e.touches?e.touches[0]:e;
    g={y:t.clientY,base:sheetY(detent),dy:0,at:performance.now(),fromBody:e.currentTarget===body};
    sheet.style.transition='none'; };
  grab.addEventListener('touchstart',start,{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!g||!sheet.classList.contains('live'))return;
    const dy=e.touches[0].clientY-g.y;
    if(g.fromBody&&dy<0){g=null;return;}
    g.dy=dy; sheet.style.transform='translateY('+Math.max(sheetY(.92)-14,g.base+dy)+'px)';
    scrim.style.opacity=Math.max(0,1-Math.max(0,dy)/(innerHeight*.5));
    if(e.cancelable&&(dy>4||!g.fromBody))e.preventDefault();
  },{passive:false});
  const end=()=>{ if(!g)return; const {dy,at}=g; g=null; scrim.style.opacity='';
    const v=dy/Math.max(1,performance.now()-at), shown=detent-dy/innerHeight;
    sheet.style.transition='transform .44s cubic-bezier(.22,1.1,.36,1)';
    if(shown<.3||v>1.1){closeSheet();return;}
    detent=.92;
    sheet.style.transform='translateY('+sheetY(detent)+'px)'; };
  document.addEventListener('touchend',end); document.addEventListener('touchcancel',end);
})();
function engineSheet(s){
  const evs=events.filter(e=>e.stock===s).slice(0,6);
  openSheet('<div class="kicker">Signal Engine</div><h2>'+s+'</h2><p>'+esc(ENGINE_NAMES[s])+' · in '+esc(member.label)+'</p>'
   +'<div class="day">Recent alerts</div><div class="card">'
   +(evs.map(e=>'<button class="row '+accentCls(e)+'" data-t="'+esc(e.trade)+'"><span class="main">'+alertHead(e)+'<div class="b">'+bodyHtml(e)+'</div></span><time>'+DAY.format(e.at)+'</time></button>').join('')||'<div class="kv"><span>No recent alert in the loaded window</span></div>')
   +'</div><div class="note">'+esc(LIVE_NOTE)+'</div>',.72);
  $('sheetbody').querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{closeSheet();setTimeout(()=>openTrade(b.dataset.t),120)});
}
function lockedSheet(s){
  const carriers=carriersFor(s);
  const planWords=member.hasPlan?member.label.split(' ')[0]:'your account';
  /* Canon's wording, word for word. Two carriers conjugate honestly,
     because a Signum engine a Vigil member does not hold is carried
     by Signum and Oculus both. */
  const line=s+" isn't in "+planWords+'. '+carrierWords(s)+' '+(carriers.length>1?'carry':'carries')+' it, and its alerts would appear here and in Telegram.';
  openSheet('<div class="kicker">Signal Engine</div><h2>'+s+'</h2><p>'+esc(ENGINE_NAMES[s])+'</p>'
   +'<p>'+esc(line)+'</p>'
   +'<div class="note">Locked engines show their name only. We don\'t blur or tease their numbers.</div>'
   +(member.hasPlan?'':'<a class="gold-btn" href="'+esc(client.config.demoUrl)+'" target="_blank" rel="noopener">Book a demo</a>'),.42);
}
function settingsSheet(){
  if(!member)return;
  openSheet('<div class="kicker">Blue Chip Signals</div><h2>Settings</h2>'
   +'<p>'+esc(member.user.email||'')+'<br>'+esc(member.label)+' · '+esc(member.sub)+'</p>'
   +(member.entitled.length
     ?'<div class="day">Your contracts</div><p>Enter a contract count and alerts illustrate the recorded premium change at that size. It isn\'t your fill or your result, it leaves out fees and slippage, and it isn\'t a recommendation about how many contracts to trade.</p><div class="card">'
      +member.entitled.map(sym=>'<div class="kv"><span><b style="color:var(--ink)">'+sym+'</b> · '+esc(ENGINE_NAMES[sym])+'</span><span class="stepper"><button data-dec="'+sym+'" aria-label="Fewer '+sym+' contracts">−</button><b id="ct-'+sym+'">'+contractsFor(sym)+'</b><button data-inc="'+sym+'" aria-label="More '+sym+' contracts">+</button></span></div>').join('')
      +'</div>'
     :demoCard())
   +'<div class="day">Navigation</div><div class="pick">'
   +'<button data-nav-pick="tabs" class="'+(navMode()==='tabs'?'on':'')+'"><span class="letter">A</span><b>Tab bar</b><small>Alerts, Brief, Engines and History always one thumb away.</small></button>'
   +'<button data-nav-pick="swipe" class="'+(navMode()==='swipe'?'on':'')+'"><span class="letter">B</span><b>Swipe rooms</b><small>No bar. Swipe in from an edge, dots keep your place.</small></button></div>'
   +'<a class="sheet-link" href="'+esc(client.config.dashboardUrl)+'">Open the dashboard<span>›</span></a>'
   +'<button class="signout" id="settings-signout" type="button">Sign out</button>'
   +'<div class="note">'+esc(LIVE_NOTE)+'</div>',.92);
  $('sheetbody').querySelectorAll('[data-inc],[data-dec]').forEach(b=>b.onclick=()=>{
    const sym=b.dataset.inc||b.dataset.dec, n=contractsFor(sym)+(b.dataset.inc?1:-1);
    CONTRACTS[sym]=Math.max(1,Math.min(50,n)); saveContracts();
    $('ct-'+sym).textContent=CONTRACTS[sym]; renderAll(); if(navigator.vibrate)navigator.vibrate(2); });
  $('sheetbody').querySelectorAll('[data-nav-pick]').forEach(b=>b.onclick=()=>{
    setNav(b.dataset.navPick);
    $('sheetbody').querySelectorAll('[data-nav-pick]').forEach(x=>x.classList.toggle('on',x===b));
    if(navigator.vibrate)navigator.vibrate(2); });
  $('settings-signout').onclick=()=>signOut();
}
document.querySelectorAll('.gear').forEach(b=>b.onclick=settingsSheet);

/* ---- push tap deep link ----
   Only the alert id rides in the URL; the alert itself still comes
   through auth and row-level security. The id gets captured before
   the auth check and held in sessionStorage, because a freshly
   installed app may take a tapped notification through sign-in first,
   and the tap should still land on the trade. */
const DEEP_KEY='bcs-app-deep-link';
function captureDeepLink(){
  try{
    const params=new URLSearchParams(location.search);
    const alert=params.get('alert');
    if(alert){
      sessionStorage.setItem(DEEP_KEY,JSON.stringify({alert,symbol:params.get('symbol')||null}));
      history.replaceState(null,'',location.pathname);
    }
  }catch(_){}
}
async function honorDeepLink(){
  let held=null;
  try{ held=JSON.parse(sessionStorage.getItem(DEEP_KEY)||'null'); sessionStorage.removeItem(DEEP_KEY); }catch(_){}
  if(!held||!held.alert||!member)return;
  if(!trades[held.alert]&&member.entitled.length){
    try{
      const row=await client.signalById(held.alert,member.entitled);
      const stock=row?String(row.stock||'').trim().toUpperCase():null;
      if(row&&member.entitled.includes(stock)&&isResolvedOrOpen(row)){
        trades[row.id]={...row,stock};
        events=Object.values(trades).flatMap(eventsFor).sort((a,b)=>b.at-a.at);
        renderAll();
      }
    }catch(e){ if(handleDataError(e))return; }
  }
  if(trades[held.alert]){
    deepLinkMiss=false;
    room='alerts'; document.body.dataset.room=room;
    document.querySelectorAll('.room').forEach(s=>s.classList.toggle('on',s.id==='room-alerts'));
    document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on',t.dataset.room==='alerts'));
    openTrade(held.alert);
  }else{
    deepLinkMiss=true; renderAlerts(); bindRows();
  }
}

/* ---- boot ---- */
captureDeepLink();
try{ const back=sessionStorage.getItem('bcs-room'); if(back&&ROOMS.includes(back)){ sessionStorage.removeItem('bcs-room'); room=back; } }catch(_){}
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
(async function boot(){
  showChecking();
  if(client.configProblem){ showConfigProblem(); return; }
  const user=await client.restore().catch(()=>null);
  if(!user){ showLogin(); return; }
  await enterApp();
})();

/* A tab kept open all night never makes a next load, so old code can
   wear current data. Watch our own file with cheap HEADs and reload
   once nobody is mid-anything, keeping the room. A focused input is
   mid-anything in the sharpest sense: this must never reload over a
   half-typed password. */
(async function selfUpdate(){
  if(location.protocol==='file:'||client.isTest)return;
  const stamp=async()=>{ try{ const r=await fetch(location.pathname,{method:'HEAD',cache:'no-store'});
    return r.headers.get('etag')||r.headers.get('last-modified'); }catch(e){ return null; } };
  let mine=await stamp(); if(!mine)return;
  setInterval(async()=>{ const now=await stamp();
    if(!now||now===mine)return;
    const active=document.activeElement;
    if(active&&/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))return;
    if(sheet.classList.contains('live')||document.querySelector('.dragging'))return;
    try{ sessionStorage.setItem('bcs-room',room); }catch(_){}
    location.reload(); },45000);
})();

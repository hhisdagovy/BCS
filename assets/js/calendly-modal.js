/* Book a Demo opens the calendar right here, on every page.
   One delegated listener catches Calendly links and book-demo links
   wherever they sit, so new pages get the modal for free. The calendar
   loads only on the first click, and a plain link stays under the card
   in case the embed ever refuses to load.

   The sheet is a sibling of the pricing checkout sheet, not a second
   design system: the same dark frosted glass, the same lit top lip,
   the same moonlit pool behind the crest, one light source bright at
   the top and left. The left column carries the pitch because the
   person reading it already talked to us and wants to know what the
   thirty minutes actually shows. The right column carries the
   calendar.

   Calendly's panel renders white on the current plan. Tested on
   December 18th, 2026 against the real embed: background_color,
   text_color, and primary_color are all ignored, so this file doesn't
   send them and doesn't pretend. hide_event_type_details=1 does work,
   and it matters, because without it Calendly stacks its own full
   event description above the calendar and pushes the calendar below
   the fold at column width, on top of repeating the pitch our left
   column already makes. What's left is a clean white calendar, framed
   on purpose as a lit card on the glass.

   The same card renders inline on book-demo.html, through the
   [data-bcs-demo] mount below, so the page and the modal can't drift
   apart. */
(function () {
    var CAL = 'https://calendly.com/bluechipsignals/30min';
    var embed = CAL + '?embed_type=Inline&embed_domain=' + location.hostname +
        '&hide_gdpr_banner=1&hide_event_type_details=1';

    /* Assets resolve from this script's own address, so the modal
       works the same at the root, under /playbook/, and on a preview
       server that isn't bcs.ad. */
    var here = (document.currentScript && document.currentScript.src) || '';
    var ROOT = here.replace(/assets\/js\/calendly-modal\.js.*$/, '');
    if (ROOT === here) ROOT = '/';

    var ICON = function (paths) {
        return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" ' +
            'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
    };
    var ICONS = {
        /* A signal card: the frame, the entry line, the mark where it fired. */
        signal: ICON('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M6.5 15.5l3.4-3.6 2.6 2.2 4.9-5.4"/><circle cx="17.4" cy="8.7" r="1.15" fill="currentColor" stroke="none"/>'),
        /* The ledger: rows, and the check that says every one of them stays. */
        ledger: ICON('<path d="M5 4.5h14M5 9.5h9M5 14.5h11"/><path d="M14.6 18.6l2.2 2.2 3.7-4.2"/>'),
        /* Sizing: a measure against the account, not a guess. */
        size: ICON('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none"/>')
    };

    var CSS = `
.bcs-cal{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:20px;box-sizing:border-box;
  background:rgba(3,4,7,.62);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);
  opacity:0;transition:opacity .3s ease}
/* December 17th, 2026: display:grid overrode the browser's own
   [hidden] rule, so the closed modal stayed on screen invisibly and
   ate every click on production. These two lines are the hotfix.
   They stay, in this order, whatever else changes here. */
.bcs-cal[hidden]{display:none}
.bcs-cal:not(.open){pointer-events:none}
.bcs-cal.open{opacity:1}

/* The sheet itself borrows the checkout sheet's values rather than
   inventing a third glass system: the same ink gradient running away
   from the light, the same frost, the same hairline and radius. */
.bcs-demo-card{position:relative;width:min(1080px,100%);display:flex;flex-direction:column;box-sizing:border-box;
  border-radius:26px;overflow:clip;color:#e8e9ec;text-align:center;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
  background:linear-gradient(165deg,rgba(32,35,42,.93),rgba(16,18,22,.95) 46%,rgba(11,13,16,.97));
  -webkit-backdrop-filter:blur(18px) saturate(160%) brightness(1.08);
  backdrop-filter:blur(18px) saturate(160%) brightness(1.08);
  border:1px solid rgba(205,220,240,.09);
  box-shadow:0 34px 90px rgba(0,0,0,.62),0 4px 18px rgba(0,0,0,.4)}
/* The cap has to be a length, not a percentage. A percentage against
   a grid area that sizes to the card itself is circular, and a short
   laptop window let the sheet run 117px past the bottom edge with the
   footer unreachable. Measured at 1280x700, December 18th, 2026. */
.bcs-cal .bcs-demo-card{max-height:calc(100dvh - 40px);min-height:0}
.bcs-cal .bcs-demo-card{transform:translateY(26px) scale(.99);opacity:.4;
  transition:transform .46s cubic-bezier(.32,.72,.24,1),opacity .3s ease}
.bcs-cal.open .bcs-demo-card{transform:none;opacity:1}

/* The lit top lip, the checkout sheet's own geometry. The light sits
   high and to the left here, since that's where the pool is, so the
   warm corner leads and the right end falls away. A mask fades the
   whole lip out, because the artwork continues underneath it and no
   hard line should ever come into view. */
.bcs-demo-rim{position:absolute;inset:0 0 auto;height:60px;z-index:4;pointer-events:none;
  border-radius:inherit;box-shadow:inset 0 2px 3px -2px #eef7ff8a;
  background:
    radial-gradient(ellipse 46% 100% at 22% 0,#e8f3ff33,transparent 72%),
    linear-gradient(#dbeaff40,#aec8e61a 14%,#6886a50d 42%,transparent 78%),
    radial-gradient(ellipse 20% 90% at 1% 0,#fff3d83d,transparent),
    radial-gradient(ellipse 18% 76% at 97% 0,#ceecff1f,transparent);
  -webkit-backdrop-filter:blur(16px) saturate(165%) brightness(1.12);
  backdrop-filter:blur(16px) saturate(165%) brightness(1.12);
  -webkit-mask-image:linear-gradient(180deg,#000 0,#000 22%,rgba(0,0,0,.62) 52%,rgba(0,0,0,.24) 78%,transparent 100%);
  mask-image:linear-gradient(180deg,#000 0,#000 22%,rgba(0,0,0,.62) 52%,rgba(0,0,0,.24) 78%,transparent 100%)}
.bcs-demo-rim::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1px 1px 0;
  background:linear-gradient(108deg,#ecf6ffdc,#f7ecd995 9%,#bbd6f52b 32%,#e0efff66 61%,#b9d4f52b 82%,#fff6e2a8);
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  mask-composite:exclude}

.bcs-cal-x{position:absolute;top:16px;right:16px;z-index:6;width:38px;height:38px;border-radius:50%;
  border:1px solid rgba(213,229,250,.18);background:rgba(10,13,20,.55);color:#e8e9ec;box-shadow:0 4px 14px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,246,226,.18);
  font-size:18px;line-height:1;cursor:pointer;display:grid;place-items:center;
  -webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
  transition:background .18s,border-color .18s,transform .12s}
.bcs-cal-x:hover{background:rgba(24,29,42,.75);border-color:rgba(226,207,181,.45)}
.bcs-cal-x:active{transform:scale(.94)}
.bcs-cal-x:focus-visible{outline:2px solid #E2CFB5;outline-offset:2px}

.bcs-demo-scroll{min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;
  scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.25) transparent}
.bcs-demo-grid{display:grid;grid-template-columns:400px 1fr;min-height:0}

/* The pitch column. The moonlit pool runs to the rounded edge and
   dissolves toward the calendar, the way the checkout summary does,
   and a soft ink ellipse settles the middle of the art so the words
   stay legible while the bloom keeps the corners. */
.bcs-demo-pitch{position:relative;padding:44px 40px 36px;
  border-right:1px solid rgba(255,255,255,.09);
  background:linear-gradient(180deg,rgba(255,255,255,.05),transparent 55%)}
.bcs-demo-pool{position:absolute;inset:0 0 auto;height:540px;pointer-events:none;overflow:clip;
  -webkit-mask-image:linear-gradient(90deg,black 72%,transparent 99%);
  mask-image:linear-gradient(90deg,black 72%,transparent 99%)}
.bcs-demo-pool img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:16% 0;filter:brightness(.82) saturate(.88);
  -webkit-mask-image:linear-gradient(180deg,#000 46%,rgba(0,0,0,.72) 66%,rgba(0,0,0,.34) 82%,rgba(0,0,0,.10) 92%,transparent 99%);
  mask-image:linear-gradient(180deg,#000 46%,rgba(0,0,0,.72) 66%,rgba(0,0,0,.34) 82%,rgba(0,0,0,.10) 92%,transparent 99%)}
.bcs-demo-pool .bcs-demo-caustics{opacity:.5;mix-blend-mode:screen;transform:scale(1.12)}
@media (prefers-reduced-motion:no-preference){
  .bcs-cal.open .bcs-demo-caustics,[data-bcs-demo] .bcs-demo-caustics{animation:bcs-demo-drift 16s ease-in-out infinite alternate}
  @keyframes bcs-demo-drift{from{transform:scale(1.12) translate3d(-1.6%,0,0);opacity:.34}
    to{transform:scale(1.12) translate3d(1.6%,1.2%,0);opacity:.58}}}
.bcs-demo-pitch::before{content:"";position:absolute;inset:0;pointer-events:none;
  background:
    radial-gradient(ellipse 94% 310px at 42% 232px,rgba(5,8,14,.68),rgba(5,8,14,.42) 56%,rgba(5,8,14,.1) 82%,transparent 97%),
    linear-gradient(180deg,transparent 120px,rgba(6,8,13,.16) 300px,rgba(6,8,13,.3) 470px,transparent 640px)}
.bcs-demo-pitch>*:not(.bcs-demo-pool){position:relative}
.bcs-demo-brand{display:flex;align-items:center;justify-content:center;gap:9px}
.bcs-demo-brand img{width:28px;height:28px;filter:drop-shadow(0 1px 8px rgba(4,8,16,.85))}
.bcs-demo-brand span{font-size:.68rem;letter-spacing:.24em;color:#e6dcc4;
  text-shadow:0 1px 10px rgba(4,8,16,.9),0 0 3px rgba(4,8,16,.8)}
.bcs-demo-pitch h2{margin:22px 0 0;font:400 2.15rem/1.14 "Times New Roman",Times,serif;
  letter-spacing:-.015em;color:#faf9f6;text-shadow:0 1px 18px rgba(4,8,16,.65)}
.bcs-demo-lede{margin:14px auto 0;font-size:.95rem;line-height:1.6;color:#d0d3d9;max-width:30ch;text-shadow:0 1px 12px rgba(4,8,16,.8)}
.bcs-demo-rule{width:72px;height:1px;margin:18px auto 0;
  background:linear-gradient(90deg,transparent,rgba(226,207,181,.9),transparent)}
.bcs-demo-points{list-style:none;margin:20px 0 0;padding:0;display:grid;gap:16px}
.bcs-demo-points li{display:flex;flex-direction:column;gap:8px;align-items:center}
.bcs-demo-ico{flex:none;width:42px;height:42px;border-radius:50%;display:grid;place-items:center;
  color:#E2CFB5;border:1px solid rgba(226,207,181,.32);
  background:radial-gradient(circle at 32% 26%,rgba(226,207,181,.2),rgba(226,207,181,.05) 62%,rgba(9,11,15,.35));
  box-shadow:inset 0 1px 0 rgba(255,246,226,.28),0 6px 16px rgba(0,0,0,.35)}
.bcs-demo-ico svg{width:20px;height:20px}
.bcs-demo-points h3{margin:1px 0 0;font-size:.98rem;font-weight:600;letter-spacing:-.01em;color:#faf9f6}
.bcs-demo-points p{margin:4px auto 0;max-width:34ch;font-size:.875rem;line-height:1.55;color:#a9adb6}
.bcs-demo-quiet{display:inline-flex;align-items:center;gap:8px;margin-top:24px;height:44px;padding:0 20px;
  border-radius:999px;border:1px solid rgba(220,232,250,.22);background:rgba(255,255,255,.05);
  color:#e8e9ec;font-size:.88rem;font-weight:550;text-decoration:none;
  transition:background .18s,border-color .18s,transform .12s}
.bcs-demo-quiet:hover{background:rgba(255,255,255,.1);border-color:rgba(226,207,181,.5);color:#faf9f6}
.bcs-demo-quiet:active{transform:scale(.985)}
.bcs-demo-quiet svg{width:15px;height:15px;color:#E2CFB5}

/* The calendar column. Calendly is white and it stays white, so the
   frame treats it as a lit card sitting on the glass: warm paper
   behind it, a gold hairline, a soft pool of light above it, and the
   shadow a real card would cast. */
.bcs-demo-book{position:relative;padding:52px 36px 30px;display:flex;flex-direction:column;min-width:0}
.bcs-demo-book::before{content:"";position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(ellipse 78% 300px at 50% 6%,rgba(226,207,181,.1),transparent 70%)}
.bcs-demo-book>*{position:relative}
.bcs-demo-book h2{margin:0;padding:0 40px;font:400 1.72rem/1.18 "Times New Roman",Times,serif;
  letter-spacing:-.015em;color:#faf9f6}
.bcs-demo-sub{margin:10px auto 0;font-size:.92rem;line-height:1.6;color:#a9adb6;max-width:46ch}
.bcs-demo-frame{position:relative;margin-top:24px;border-radius:18px;overflow:clip;background:#f8f7f4;
  border:1px solid rgba(226,207,181,.4);
  box-shadow:0 22px 50px rgba(0,0,0,.5),0 2px 10px rgba(0,0,0,.35),inset 0 0 0 1px rgba(255,255,255,.7);
  height:556px;flex:none}
.bcs-demo-frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#fff}
.bcs-demo-load{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:16px;
  color:#6b6f78;font-size:.9rem;background:linear-gradient(165deg,#fdfcf9,#f1efe9)}
.bcs-demo-load i{width:40px;height:40px;border-radius:50%;border:2px solid rgba(179,161,125,.28);
  border-top-color:#b3a17d;animation:bcs-demo-spin .8s linear infinite}
@keyframes bcs-demo-spin{to{transform:rotate(360deg)}}
.bcs-demo-foot{margin-top:16px;text-align:center;font-size:.8rem;line-height:1.55;color:#8b8f97}
.bcs-demo-foot a{color:#E2CFB5;text-decoration:none;border-bottom:1px solid rgba(226,207,181,.35)}
.bcs-demo-foot a:hover{border-bottom-color:#E2CFB5}
.bcs-demo-risk{margin-top:10px;text-align:center;font-size:.72rem;line-height:1.55;color:#6e737d}

/* Phones and narrow windows. The calendar comes first, because the
   person tapped Book a Demo to book, and a pitch they have to scroll
   past is a toll booth. A compact crest and headline hold the brand
   at the top, the calendar sits right under it, and the three points
   follow for whoever wants them. */
@media (max-width:880px){
  .bcs-demo-grid{grid-template-columns:1fr}
  .bcs-demo-book{order:-1;padding:0 20px 8px}
  /* No gold pool above the calendar on phones. On desktop that radial
     sits inside a column that starts at the sheet's top edge, but here
     the booking section starts mid-sheet, and the gradient was already
     near its bright centre at that top edge. Measured at 393px: the
     row above the boundary read (58,69,86) at centre, the row below
     (70,79,93), a one-pixel step across the sheet, which is the hard
     line he circled twice on December 18th, 2026. The flower above
     already does the lighting here, so the glow simply goes. */
  .bcs-demo-book::before{display:none}
  .bcs-demo-book h2{font-size:1.5rem;padding:0}
  .bcs-demo-frame{height:min(560px,72dvh);margin-top:18px;border-radius:16px}
  .bcs-demo-pitch{border-right:0;padding:34px 24px 40px}
  .bcs-demo-pitch h2{display:none}
  .bcs-demo-pitch .bcs-demo-brand,.bcs-demo-pitch .bcs-demo-rule{display:none}
  .bcs-demo-lede{max-width:none;margin-top:0;font:400 1.32rem/1.3 "Times New Roman",Times,serif;color:#faf9f6}
  /* The bottom half closes the way the footer does. The pool flips
     on Y and anchors to the bottom edge, so the bloom and its light
     rise from below and dissolve upward into the dark, and the sheet
     opens and closes on the same flower. His call, Dec 18th, 2026. */
  .bcs-demo-pitch{background:radial-gradient(ellipse 90% 340px at 50% 108%,rgba(190,214,240,.16),rgba(226,207,181,.06) 46%,transparent 72%)}
  .bcs-demo-pitch .bcs-demo-pool{inset:auto 0 0;height:480px;transform:scaleY(-1);-webkit-mask-image:none;mask-image:none}
  .bcs-demo-pool img{object-position:50% 18%;
    -webkit-mask-image:linear-gradient(180deg,transparent 0,rgba(0,0,0,.5) 12%,#000 26%,rgba(0,0,0,.55) 55%,rgba(0,0,0,.16) 82%,transparent 98%);
    mask-image:linear-gradient(180deg,transparent 0,rgba(0,0,0,.5) 12%,#000 26%,rgba(0,0,0,.55) 55%,rgba(0,0,0,.16) 82%,transparent 98%)}
  .bcs-demo-pitch::before{z-index:1;background:
    radial-gradient(ellipse 100% 340px at 50% 82%,rgba(5,8,14,.46),rgba(5,8,14,.24) 58%,transparent 96%),
    linear-gradient(0deg,rgba(6,8,13,.1),rgba(6,8,13,.18) 38%,transparent 72%)}
  .bcs-demo-pitch>*:not(.bcs-demo-pool){z-index:2}
  .bcs-demo-points{gap:20px}
  /* The compact brand strip above the calendar, phones only. */
  /* No clip here. The pool is taller than the mast on purpose, so
     its fade finishes behind the booking heading instead of getting
     cut at the mast's bottom edge, which read as a hard line across
     the sheet on his phone, December 18th, 2026. The grid sits above
     it, so the words never go under the art. */
  .bcs-demo-mast{display:block;position:relative;padding:26px 20px 20px}
  .bcs-demo-grid{position:relative;z-index:1}
}
.bcs-demo-mast{display:none}
@media (max-width:880px){
  .bcs-demo-mast{display:block}
  .bcs-demo-mast .bcs-demo-pool{inset:0 0 auto;height:320px;-webkit-mask-image:none;mask-image:none}
  .bcs-demo-mast .bcs-demo-pool img{object-position:50% 0;
    -webkit-mask-image:linear-gradient(180deg,#000 20%,rgba(0,0,0,.66) 44%,rgba(0,0,0,.32) 66%,rgba(0,0,0,.1) 84%,transparent 97%);
    mask-image:linear-gradient(180deg,#000 20%,rgba(0,0,0,.66) 44%,rgba(0,0,0,.32) 66%,rgba(0,0,0,.1) 84%,transparent 97%)}
  .bcs-demo-mast::before{content:"";position:absolute;inset:0 0 auto;height:320px;pointer-events:none;
    background:radial-gradient(ellipse 100% 200px at 42% 70px,rgba(5,8,14,.72),rgba(5,8,14,.4) 60%,transparent 97%)}
  .bcs-demo-mast>*:not(.bcs-demo-pool){position:relative}
  .bcs-demo-mast p{margin:16px auto 0;font:400 1.32rem/1.22 "Times New Roman",Times,serif;color:#faf9f6;
    letter-spacing:-.01em;max-width:24ch;text-shadow:0 1px 14px rgba(4,8,16,.7)}
}
@media (max-width:640px){
  .bcs-cal{padding:0}
  .bcs-cal .bcs-demo-card{height:100dvh;max-height:100dvh;border-radius:0;border:0;width:100%}
  .bcs-demo-rim{height:45px}
  .bcs-cal-x{top:calc(12px + env(safe-area-inset-top));right:14px}
  .bcs-demo-mast{padding-top:calc(24px + env(safe-area-inset-top))}
  .bcs-demo-pitch{padding-bottom:calc(40px + env(safe-area-inset-bottom))}
}
@media (prefers-reduced-motion:reduce){
  .bcs-cal,.bcs-cal .bcs-demo-card{transition:none}
  .bcs-demo-load i{animation-duration:1.6s}}
`;

    function ensureCSS() {
        if (document.getElementById('bcs-demo-css')) return;
        var style = document.createElement('style');
        style.id = 'bcs-demo-css';
        style.textContent = CSS;
        document.head.appendChild(style);
    }

    function pool() {
        return '<div class="bcs-demo-pool" aria-hidden="true">' +
            '<img src="' + ROOT + 'assets/images/ornaments/checkout-moon-pool.webp" alt="" decoding="async">' +
            '<img class="bcs-demo-caustics" src="' + ROOT + 'assets/images/ornaments/checkout-caustics.webp" alt="" decoding="async"></div>';
    }
    function brand() {
        return '<div class="bcs-demo-brand"><img src="' + ROOT + 'assets/images/crest-logo.webp" alt="">' +
            '<span>BLUE CHIP SIGNALS</span></div>';
    }

    /* DRAFT COPY, December 18th, 2026, awaiting approval. Every claim
       here is checkable on the site itself: the dashboard and the
       track record are public, premiums are recorded from live quotes
       and modeled trades say so, and the account-size slider already
       prices channels by what an alert costs. Nothing promises a
       result. */
    function cardHTML(withClose) {
        return '<div class="bcs-demo-card">' +
            '<div class="bcs-demo-rim" aria-hidden="true"></div>' +
            (withClose ? '<button class="bcs-cal-x" type="button" aria-label="Close">&times;</button>' : '') +
            '<div class="bcs-demo-scroll">' +
            '<div class="bcs-demo-mast">' + pool() + brand() +
            '<p>See the Algo work before you pay for it.</p></div>' +
            '<div class="bcs-demo-grid">' +
            '<section class="bcs-demo-pitch">' + pool() + brand() +
            '<h2>See the Algo work before you pay for it.</h2>' +
            '<p class="bcs-demo-lede">Thirty minutes, one to one. No pitch deck, no pressure at the end.</p>' +
            '<div class="bcs-demo-rule" aria-hidden="true"></div>' +
            '<ul class="bcs-demo-points">' +
            '<li><span class="bcs-demo-ico">' + ICONS.signal + '</span><div>' +
            '<h3>The live dashboard</h3>' +
            '<p>You watch the Signal Engines scan the market and see exactly what an alert looks like: entry, stop, target, and the reason it fired.</p></div></li>' +
            '<li><span class="bcs-demo-ico">' + ICONS.ledger + '</span><div>' +
            '<h3>The whole track record</h3>' +
            '<p>Every trade stays in the ledger, winners and losers. Premiums come from live quotes, and modeled trades say so.</p></div></li>' +
            '<li><span class="bcs-demo-ico">' + ICONS.size + '</span><div>' +
            '<h3>Sized to your account</h3>' +
            '<p>We match channels to what you put on a trade, from about $256 an alert on SPY to about $1,835 on AMD.</p></div></li>' +
            '</ul>' +
            '<a class="bcs-demo-quiet" href="' + ROOT + 'track-record">See the track record ' +
            ICON('<path d="M5 12h13m0 0l-5-5m5 5l-5 5"/>') + '</a>' +
            '</section>' +
            '<section class="bcs-demo-book">' +
            '<h2>Book a demo or an onboarding session</h2>' +
            '<p class="bcs-demo-sub">Pick a time that suits you. The session runs 30 minutes over video, and the invite lands in your inbox right away.</p>' +
            '<div class="bcs-demo-frame"><div class="bcs-demo-load"><i></i><span>Loading the calendar</span></div></div>' +
            '<p class="bcs-demo-foot">Calendar not loading? <a href="' + CAL + '" target="_blank" rel="noopener">Open it directly</a></p>' +
            '<p class="bcs-demo-risk">Educational market ideas, not personalized investment advice. Options trading involves substantial risk.</p>' +
            '</section>' +
            '</div></div></div>';
    }

    /* Calendly lays itself out once, from the width it measures while
       it loads, and it doesn't reliably reflow after that. Seen on a
       real Mac Chrome, December 18th, 2026: the sheet opened in a
       narrow window and Calendly painted a roughly 100px column,
       "Select a Day" one syllable per line with the ribbon on the
       left, while headless Chromium reflowed fine in every test. So
       we don't trust its reflow at all. The calendar mounts only
       after the frame width is stable across two frames, and a
       ResizeObserver remounts it when the frame later changes width
       by more than 80px from the width it mounted at. Small drags
       don't cross that line, so a booking in progress survives them,
       and the observer only acts while the frame is actually visible,
       so a closed sheet never reloads itself in a loop. */
    function mountCalendar(card) {
        var host = card.querySelector('.bcs-demo-frame');
        if (!host || host.dataset.calWatch) return;
        host.dataset.calWatch = '1';
        var mountedAt = 0, timer = null, mounts = 0, heals = 0, awaitingHeight = false;
        function width() { return Math.round(host.getBoundingClientRect().width); }
        function place() {
            var w = width();
            if (!w) return;
            mountedAt = w;
            mounts += 1;
            host.dataset.calMounts = mounts;
            host.dataset.calWidth = w;
            awaitingHeight = true;
            var old = host.querySelector('iframe');
            if (old) old.remove();
            var frame = document.createElement('iframe');
            frame.src = embed;
            frame.title = 'Calendly booking calendar';
            frame.setAttribute('loading', 'eager');
            frame.addEventListener('load', function () {
                var load = host.querySelector('.bcs-demo-load');
                if (load) load.remove();
                /* If the frame changed size while Calendly was still
                   loading, what it measured is already stale. */
                check();
            });
            host.appendChild(frame);
        }
        function check() {
            clearTimeout(timer);
            timer = setTimeout(function () {
                var w = width();
                if (!w || !host.querySelector('iframe')) return;
                if (Math.abs(w - mountedAt) > 80) place();
            }, 350);
        }
        /* First mount waits for a stable width: two animation frames
           agreeing means the open transition and any grid reflow are
           done, so Calendly measures the box it will actually live in. */
        (function settle(last, tries) {
            requestAnimationFrame(function () {
                var w = width();
                if (w && w === last) { place(); return; }
                if (tries > 40) { if (w) place(); return; }
                settle(w, tries + 1);
            });
        })(-1, 0);
        if ('ResizeObserver' in window) new ResizeObserver(check).observe(host);
        /* Self-heal, because we can't see inside a cross-origin frame
           but Calendly tells us how tall it thinks it is. A correct
           calendar reports about 602px. Squeezed into a column it
           hadn't measured yet, the same calendar reported 966px in
           testing, since everything stacks. So the first real height
           after each mount is a health check: absurdly tall in a
           frame that's plainly wide enough means it measured the
           wrong box, and it gets one fresh mount at the real width.
           Later heights are ignored, because the booking form is
           legitimately tall and nobody loses a half-filled form. */
        window.addEventListener('message', function (e) {
            if (e.origin !== 'https://calendly.com' || !awaitingHeight) return;
            var frame = host.querySelector('iframe');
            if (!frame || e.source !== frame.contentWindow) return;
            var d = e.data || {};
            if (d.event !== 'calendly.page_height') return;
            var h = parseInt((d.payload || {}).height, 10);
            if (!h || h < 300) return;
            awaitingHeight = false;
            host.dataset.calHeight = h;
            if (h > 780 && width() >= 300 && heals < 3) {
                heals += 1;
                host.dataset.calHeals = heals;
                setTimeout(place, 250);
            }
        });
    }

    var modal, lastFocus, closeTimer;

    function build() {
        ensureCSS();
        modal = document.createElement('div');
        modal.className = 'bcs-cal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Book a demo');
        modal.hidden = true;
        modal.innerHTML = cardHTML(true);
        modal.addEventListener('click', function (e) {
            if (e.target === modal || e.target.closest('.bcs-cal-x')) close();
        });
        document.body.appendChild(modal);
    }
    function open() {
        if (!modal) build();
        clearTimeout(closeTimer);
        modal.hidden = false;
        /* The calendar mounts only after the sheet has real size.
           Mounted while hidden, Calendly measured a narrow box and
           painted "Select a Date" one syllable per line, and it
           never recovered. Seen on his screen, December 18th, 2026. */
        void modal.offsetWidth;
        mountCalendar(modal);
        /* Two frames, so the browser paints the closed state first and
           the sheet actually travels instead of appearing. */
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { modal.classList.add('open'); });
        });
        document.documentElement.style.overflow = 'clip';
        modal.querySelector('.bcs-cal-x').focus({ preventScroll: true });
    }
    function close() {
        if (!modal || modal.hidden) return;
        modal.classList.remove('open');
        document.documentElement.style.overflow = '';
        /* pointer-events die with .open, so the page takes clicks
           again the instant closing starts. hidden follows once the
           fade finishes, and open() cancels this timer, so a fast
           reopen can't be hidden out from under itself. */
        clearTimeout(closeTimer);
        closeTimer = setTimeout(function () { modal.hidden = true; }, 320);
        if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && modal && !modal.hidden) close();
    });
    document.addEventListener('click', function (e) {
        var a = e.target.closest('a[href]');
        if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        if (a.closest('.bcs-cal')) return;
        var href = a.getAttribute('href') || '';
        var isCal = href.indexOf('calendly.com/bluechipsignals') > -1;
        var isDemo = /(^|\/)book-demo(\.html|\/)?([?#]|$)/.test(href);
        if (!isCal && !isDemo) return;
        // On the booking page itself the calendar already sits inline.
        if (isDemo && /book-demo/.test(location.pathname)) return;
        e.preventDefault();
        lastFocus = a;
        open();
    });
    window.BCSBookDemo = open;

    /* book-demo.html carries the same card inline. The calendar waits
       until the card is near the screen, so the page paints first. */
    function mountInline() {
        var host = document.querySelector('[data-bcs-demo]');
        if (!host || host.firstElementChild) return;
        ensureCSS();
        host.innerHTML = cardHTML(false);
        var card = host.firstElementChild;
        if ('IntersectionObserver' in window) {
            var io = new IntersectionObserver(function (entries) {
                if (entries.some(function (x) { return x.isIntersecting; })) {
                    io.disconnect();
                    mountCalendar(card);
                }
            }, { rootMargin: '320px' });
            io.observe(card);
        } else {
            mountCalendar(card);
        }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mountInline);
    } else {
        mountInline();
    }

    /* ?demo=1 opens the sheet on arrival. Email and follow-up links
       can land someone straight on the calendar instead of asking
       them to find the button again. */
    if (/[?&]demo=1(&|$)/.test(location.search) && !/book-demo/.test(location.pathname)) {
        var start = function () { setTimeout(open, 350); };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    }
})();

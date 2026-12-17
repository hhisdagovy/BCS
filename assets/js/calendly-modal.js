/* Book a Demo opens the calendar right here, on every page.
   One delegated listener catches Calendly links and book-demo links
   wherever they sit, so new pages get the modal for free. The calendar
   loads only on the first click, and a plain link stays in the modal
   footer in case the embed ever refuses to load. */
(function () {
    var CAL = 'https://calendly.com/bluechipsignals/30min';
    var embed = CAL + '?embed_type=Inline&embed_domain=' + location.hostname +
        '&hide_gdpr_banner=1&hide_landing_page_details=0' +
        '&background_color=0a0f1c&text_color=ffffff&primary_color=c9b037';
    var modal, frame, lastFocus, closeTimer;

    function build() {
        var style = document.createElement('style');
        style.textContent =
            '.bcs-cal{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:14px;' +
            'background:rgb(3 5 10/.38);-webkit-backdrop-filter:blur(16px) saturate(150%);backdrop-filter:blur(16px) saturate(150%);' +
            'opacity:0;transition:opacity .22s ease}' +
            '.bcs-cal.open{opacity:1}' +
            '.bcs-cal[hidden]{display:none}' +
            '.bcs-cal:not(.open){pointer-events:none}' +
            '.bcs-cal-card{width:min(1020px,100%);height:min(760px,100%);display:flex;flex-direction:column;' +
            'border-radius:22px;overflow:clip;background:rgb(18 24 40/.42);-webkit-backdrop-filter:blur(22px) saturate(170%);backdrop-filter:blur(22px) saturate(170%);' +
            'box-shadow:inset 0 1px 1px #fff8e655,inset 0 0 0 1px #d5e5fa2e,0 30px 80px rgb(0 0 0/.6);' +
            'transform:translateY(14px) scale(.985);transition:transform .26s cubic-bezier(.22,1,.36,1)}' +
            '.bcs-cal.open .bcs-cal-card{transform:none}' +
            '.bcs-cal-head{display:flex;align-items:center;gap:12px;padding:14px 18px 10px}' +
            '.bcs-cal-head b{font:700 1rem/1.2 inherit;color:#fff;letter-spacing:.01em}' +
            '.bcs-cal-head span{color:#c9b037;font-size:.72rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase}' +
            '.bcs-cal-x{margin-left:auto;width:38px;height:38px;border-radius:50%;border:1px solid #d5e5fa2e;' +
            'background:rgb(255 255 255/.06);color:#fff;font-size:17px;cursor:pointer;line-height:1}' +
            '.bcs-cal-x:hover{background:rgb(255 255 255/.12)}' +
            '.bcs-cal-body{flex:1;min-height:0;position:relative}' +
            '.bcs-cal-body iframe{position:absolute;inset:0;width:100%;height:100%;border:0}' +
            '.bcs-cal-load{position:absolute;inset:0;display:grid;place-items:center;color:#9fb0c9;font-size:.9rem}' +
            '.bcs-cal-foot{padding:8px 18px 12px;text-align:center;font-size:.78rem;color:#7d8ca3}' +
            '.bcs-cal-foot a{color:#c9b037}' +
            '@media(max-width:640px){.bcs-cal{padding:0}.bcs-cal-card{height:100dvh;border-radius:0}}' +
            '@media(prefers-reduced-motion:reduce){.bcs-cal,.bcs-cal-card{transition:none}}';
        document.head.appendChild(style);
        modal = document.createElement('div');
        modal.className = 'bcs-cal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Book a demo');
        modal.innerHTML =
            '<div class="bcs-cal-card"><div class="bcs-cal-head">' +
            '<button class="bcs-cal-x" aria-label="Close">&times;</button></div>' +
            '<div class="bcs-cal-body"><div class="bcs-cal-load">Loading the calendar…</div></div>' +
            '<div class="bcs-cal-foot">Calendar not loading? <a href="' + CAL + '" target="_blank" rel="noopener">Open it directly</a></div></div>';
        modal.addEventListener('click', function (e) {
            if (e.target === modal || e.target.closest('.bcs-cal-x')) close();
        });
        document.body.appendChild(modal);
    }
    function open() {
        if (!modal) build();
        if (!frame) {
            frame = document.createElement('iframe');
            frame.src = embed;
            frame.title = 'Calendly booking calendar';
            frame.setAttribute('loading', 'eager');
            frame.addEventListener('load', function () {
                modal.querySelector('.bcs-cal-load')?.remove();
            });
            modal.querySelector('.bcs-cal-body').appendChild(frame);
        }
        clearTimeout(closeTimer);
        modal.hidden = false;
        requestAnimationFrame(function () { modal.classList.add('open'); });
        document.documentElement.style.overflow = 'clip';
        modal.querySelector('.bcs-cal-x').focus();
    }
    function close() {
        modal.classList.remove('open');
        document.documentElement.style.overflow = '';
        closeTimer = setTimeout(function () { modal.hidden = true; }, 230);
        lastFocus?.focus?.();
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
})();

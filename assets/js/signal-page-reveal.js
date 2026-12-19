(function () {
    /* Why marquee shift */
    function setWhyMarqueeShift() {
        var track = document.querySelector('.sp-why-track');
        if (!track) return;
        var cards = track.querySelectorAll('.sp-why-card:not([aria-hidden])');
        var totalPx = 0;
        cards.forEach(function (card) {
            var style = window.getComputedStyle(card);
            totalPx += card.offsetWidth + parseFloat(style.marginRight || 0);
        });
        track.style.setProperty('--sp-why-shift', '-' + totalPx + 'px');
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', setWhyMarqueeShift);
    } else {
        setWhyMarqueeShift();
    }
    window.addEventListener('resize', setWhyMarqueeShift);

    /* Section scroll reveal. The script arms the hidden state itself, and
       only once it knows an observer exists to undo it, so a browser or a
       failed load can never leave a section sitting at opacity zero. The
       observer also reaches a little past the fold and fires on any contact
       at all, because a tall section on a phone shouldn't have to get 8%
       of itself on screen before its first line appears. */
    var revealEls = document.querySelectorAll('.sp-reveal');
    if (!('IntersectionObserver' in window)) {
        revealEls.forEach(function (el) { el.classList.add('sp-visible'); });
        return;
    }
    document.documentElement.classList.add('sp-reveal-armed');
    var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
            if (e.isIntersecting) { e.target.classList.add('sp-visible'); obs.unobserve(e.target); }
        });
    }, { threshold: 0, rootMargin: '0px 0px 12% 0px' });
    revealEls.forEach(function (el) { obs.observe(el); });
})();

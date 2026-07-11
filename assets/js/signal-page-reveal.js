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

    /* Section scroll reveal */
    var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
            if (e.isIntersecting) { e.target.classList.add('sp-visible'); obs.unobserve(e.target); }
        });
    }, { threshold: 0.08 });
    document.querySelectorAll('.sp-reveal').forEach(function (el) { obs.observe(el); });
})();

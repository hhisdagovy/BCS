// Homepage interaction logic

document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener('click', function (event) {
        var href = this.getAttribute('href');
        if (!href || href === '#') return;
        var target = document.querySelector(href);
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: 'smooth' });
    });
});

(function initHeroVideoLoop() {
    var video = document.getElementById('bcsHeroVideo');
    if (!video) return;

    var fadeSeconds = 0.5;
    var replayDelayMs = 100;
    var frameId = 0;
    var replayTimer = 0;
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function cancelFrame() {
        if (!frameId) return;
        window.cancelAnimationFrame(frameId);
        frameId = 0;
    }

    function setStaticFrame() {
        window.clearTimeout(replayTimer);
        cancelFrame();
        video.pause();
        video.style.opacity = video.readyState >= 2 ? '0.68' : '0';
    }

    function paintOpacity() {
        if (video.paused || video.ended || !Number.isFinite(video.duration)) {
            frameId = 0;
            return;
        }

        var fadeIn = Math.min(1, video.currentTime / fadeSeconds);
        var fadeOut = Math.min(1, (video.duration - video.currentTime) / fadeSeconds);
        var opacity = Math.max(0, Math.min(fadeIn, fadeOut));
        video.style.opacity = opacity.toFixed(3);
        frameId = window.requestAnimationFrame(paintOpacity);
    }

    function startFadeLoop() {
        if (reduceMotion.matches) {
            setStaticFrame();
            return;
        }
        cancelFrame();
        frameId = window.requestAnimationFrame(paintOpacity);
    }

    function playFromStart() {
        if (reduceMotion.matches) {
            setStaticFrame();
            return;
        }

        window.clearTimeout(replayTimer);
        cancelFrame();
        video.style.opacity = '0';
        video.currentTime = 0;

        var playAttempt = video.play();
        if (playAttempt && typeof playAttempt.then === 'function') {
            playAttempt.then(startFadeLoop).catch(function () {
                video.style.opacity = '0';
            });
        } else {
            startFadeLoop();
        }
    }

    function handleReady() {
        if (reduceMotion.matches) {
            setStaticFrame();
            return;
        }
        if (video.paused) playFromStart();
        else startFadeLoop();
    }

    video.addEventListener('loadeddata', handleReady, { once: true });
    video.addEventListener('play', startFadeLoop);
    video.addEventListener('ended', function () {
        cancelFrame();
        video.style.opacity = '0';
        replayTimer = window.setTimeout(playFromStart, replayDelayMs);
    });
    video.addEventListener('error', function () {
        window.clearTimeout(replayTimer);
        cancelFrame();
        video.style.opacity = '0';
    });

    function handleMotionPreference() {
        if (reduceMotion.matches) setStaticFrame();
        else playFromStart();
    }

    if (reduceMotion.addEventListener) {
        reduceMotion.addEventListener('change', handleMotionPreference);
    } else if (reduceMotion.addListener) {
        reduceMotion.addListener(handleMotionPreference);
    }

    if (video.readyState >= 2) handleReady();

    window.addEventListener('pagehide', function () {
        window.clearTimeout(replayTimer);
        cancelFrame();
    }, { once: true });
})();

(function initMarketStatus() {
    var status = document.getElementById('marketStatus');
    if (!status) return;

    function update() {
        var now = new Date();
        var ny = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
        var day = ny.getDay();
        var minutes = ny.getHours() * 60 + ny.getMinutes();
        var open = 9 * 60 + 30;
        var close = 16 * 60;
        var isWeekday = day >= 1 && day <= 5;
        var isOpen = isWeekday && minutes >= open && minutes < close;

        if (isOpen) {
            var remaining = close - minutes;
            var hours = Math.floor(remaining / 60);
            var mins = remaining % 60;
            status.innerHTML = '<span class="dot-open">●</span> Markets Open · '
                + (hours ? hours + 'h ' : '') + mins + 'm to close';
        } else {
            status.innerHTML = '<span class="dot-closed">●</span> Markets Closed';
        }
    }

    update();
    window.setInterval(update, 60000);
})();

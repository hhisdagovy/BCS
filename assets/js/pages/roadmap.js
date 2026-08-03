(function () {
    'use strict';

    var journey = document.querySelector('.rm-journey');
    var track = document.getElementById('rm-track');
    var routePath = document.getElementById('rm-route-path');
    var vessel = document.getElementById('rm-vessel');
    var stages = Array.prototype.slice.call(document.querySelectorAll('[data-roadmap-stage]'));

    if (!journey || !track || !routePath || !vessel || stages.length === 0) return;

    var routeLength = routePath.getTotalLength();
    var framePending = false;

    function clamp(value, min, max) {
        return Math.min(Math.max(value, min), max);
    }

    function renderJourney() {
        framePending = false;

        var scrollRange = Math.max(journey.offsetHeight - window.innerHeight, 1);
        var progress = clamp(-journey.getBoundingClientRect().top / scrollRange, 0, 1);
        var point = routePath.getPointAtLength(routeLength * progress);

        track.style.transform = 'translateX(' + (-80 * progress) + '%)';
        vessel.style.left = (point.x / 10) + '%';
        vessel.style.top = (point.y / 3) + '%';

        stages.forEach(function (stage) {
            var stageX = Number(stage.getAttribute('data-x'));
            stage.classList.toggle('is-reached', point.x + 0.5 >= stageX);
        });
    }

    function requestRender() {
        if (framePending) return;
        framePending = true;
        window.requestAnimationFrame(renderJourney);
    }

    window.addEventListener('scroll', requestRender, { passive: true });
    window.addEventListener('resize', function () {
        routeLength = routePath.getTotalLength();
        requestRender();
    });
    window.addEventListener('pageshow', requestRender);

    renderJourney();
})();

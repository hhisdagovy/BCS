/*
 * Scan counter for the iceberg section's "HUNDREDS OF SCANS" point: a
 * labelled lifetime estimate, "~82,000 scans since 2025 and counting".
 * The total is an estimated base from the engine schedules before
 * September 2026 plus scans recorded line by line since, so it ticks up
 * by genuine scans during a session. The tilde and the method line are
 * the basis Hamza approved this on. Don't remove either.
 *
 * Self-contained on purpose. Mount it with one element and one script tag:
 *
 *   <div data-scan-counter></div>
 *   <script src="assets/js/scan-counter.js" defer></script>
 *
 * data-endpoint on the mount overrides the API URL, which is how the test
 * harness points it at a local server. There is no fallback number anywhere
 * in this file. If the endpoint doesn't answer with a real count, the
 * counter shows nothing at all rather than a zero or something invented.
 */
(function () {
  'use strict';

  var DEFAULT_ENDPOINT = 'https://api.bcs.ad/api/scans/total';
  var POLL_MS = 30000;
  var FETCH_TIMEOUT_MS = 8000;

  var CSS = [
    // Reserved height, so the counter arriving never shoves the label around.
    '.bcs-scan-counter{font-family:Inter,system-ui,sans-serif;min-height:56px;opacity:0;visibility:hidden;transition:opacity .6s ease}',
    '.bcs-scan-counter.is-shown{opacity:1;visibility:visible}',
    '.bcs-scan-counter__row{display:flex;align-items:baseline;gap:10px}',
    '.bcs-scan-counter__dot{flex:none;width:6px;height:6px;border-radius:50%;background:#B3A17D;align-self:center;opacity:0}',
    '.bcs-scan-counter.is-live .bcs-scan-counter__dot{opacity:1}',
    '.bcs-scan-counter__dot.is-pulsing{animation:bcs-scan-pulse 1.1s ease-out 1}',
    '@keyframes bcs-scan-pulse{0%{box-shadow:0 0 0 0 rgba(179,161,125,.55)}100%{box-shadow:0 0 0 12px rgba(179,161,125,0)}}',
    '.bcs-scan-counter__number{color:#E2CFB5;font-size:34px;font-weight:600;line-height:1;letter-spacing:-.01em;font-variant-numeric:tabular-nums;font-feature-settings:"tnum" 1}',
    '.bcs-scan-counter__label{margin-top:6px;color:#A0A0A0;font-size:12px;font-weight:500;letter-spacing:.14em;text-transform:uppercase}',
    '.bcs-scan-counter__method{margin-top:5px;color:#828282;font-size:10.5px;font-weight:400;letter-spacing:.02em;line-height:1.4}',
    '@media (prefers-reduced-motion: reduce){.bcs-scan-counter{transition:none}.bcs-scan-counter__dot.is-pulsing{animation:none}}'
  ].join('\n');

  function ensureStyles() {
    if (document.getElementById('bcs-scan-counter-styles')) return;
    var style = document.createElement('style');
    style.id = 'bcs-scan-counter-styles';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];

  function formatSessionDate(iso) {
    var parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!parts) return '';
    var day = parseInt(parts[3], 10);
    var suffix = (day % 10 === 1 && day !== 11) ? 'st'
      : (day % 10 === 2 && day !== 12) ? 'nd'
      : (day % 10 === 3 && day !== 13) ? 'rd' : 'th';
    return MONTHS[parseInt(parts[2], 10) - 1] + ' ' + day + suffix;
  }

  function validPayload(data) {
    return data
      && Number.isInteger(data.total) && data.total > 0
      && Number.isInteger(data.recorded) && data.recorded > 0
      && Number.isInteger(data.estimated_base) && data.estimated_base > 0
      && data.total === data.recorded + data.estimated_base
      && /^\d{4}-\d{2}-\d{2}$/.test(data.session_date || '')
      && typeof data.live === 'boolean';
  }

  function mount(el) {
    if (!el || el.dataset.scanCounterMounted) return null;
    el.dataset.scanCounterMounted = '1';
    ensureStyles();

    var endpoint = el.getAttribute('data-endpoint') || DEFAULT_ENDPOINT;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    var shown = null;       // last confirmed payload
    var displayed = null;   // number currently on screen
    var visible = false;
    var timer = null;
    var walkFrame = null;
    var lastFetchAt = 0;

    el.classList.add('bcs-scan-counter');
    el.setAttribute('aria-live', 'off');
    el.innerHTML =
      '<div class="bcs-scan-counter__row">' +
        '<span class="bcs-scan-counter__dot" aria-hidden="true"></span>' +
        '<span class="bcs-scan-counter__number"></span>' +
      '</div>' +
      '<div class="bcs-scan-counter__text">' +
        '<div class="bcs-scan-counter__label"></div>' +
        '<div class="bcs-scan-counter__method"></div>' +
      '</div>';
    var dot = el.querySelector('.bcs-scan-counter__dot');
    var number = el.querySelector('.bcs-scan-counter__number');
    var label = el.querySelector('.bcs-scan-counter__label');
    var method = el.querySelector('.bcs-scan-counter__method');

    function renderNumber(value) {
      displayed = value;
      number.textContent = '~' + value.toLocaleString('en-US');
    }

    function stopWalk() {
      if (walkFrame) cancelAnimationFrame(walkFrame);
      walkFrame = null;
    }

    // Walk through a real burst one scan at a time. Every step is a scan
    // that actually happened, so this only presents a cluster legibly
    // instead of jumping, which reads as a glitch.
    function walkTo(target) {
      stopWalk();
      if (reduced.matches || displayed === null || target <= displayed) {
        renderNumber(target);
        return;
      }
      var from = displayed;
      var steps = target - from;
      var duration = Math.min(2000, Math.max(400, steps * 130));
      dot.classList.remove('is-pulsing');
      void dot.offsetWidth; // restart the one quiet pulse
      dot.classList.add('is-pulsing');
      var start = null;
      function frame(now) {
        if (start === null) start = now;
        var t = Math.min(1, (now - start) / duration);
        var eased = 1 - Math.pow(1 - t, 3); // ease-out, things settle
        renderNumber(from + Math.round(steps * eased));
        if (t < 1) {
          walkFrame = requestAnimationFrame(frame);
        } else {
          walkFrame = null;
          renderNumber(target);
        }
      }
      walkFrame = requestAnimationFrame(frame);
    }

    function apply(data) {
      var hadNumber = displayed !== null;
      shown = data;
      el.classList.toggle('is-live', data.live);
      label.textContent = 'Scans since 2025, and counting';
      method.textContent = 'Estimated before Sept 2026 · recorded scan by scan since';
      if (hadNumber) {
        walkTo(data.total);
      } else {
        stopWalk();
        renderNumber(data.total);
      }
      // Fade in on the next frame so the first paint has the real number.
      requestAnimationFrame(function () { el.classList.add('is-shown'); });
      schedule();
    }

    function hide() {
      // No real answer, no counter. A later poll can bring it back.
      stopWalk();
      shown = null;
      displayed = null;
      el.classList.remove('is-shown', 'is-live');
      }

    function schedule() {
      if (timer) clearTimeout(timer);
      timer = null;
      if (shown && shown.live && visible && !document.hidden) {
        timer = setTimeout(fetchNow, POLL_MS);
      }
    }

    function fetchNow() {
      lastFetchAt = Date.now();
      var options = { cache: 'no-store' };
      if (window.AbortSignal && AbortSignal.timeout) {
        options.signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
      }
      return fetch(endpoint, options)
        .then(function (res) {
          if (!res.ok) throw new Error('scan counter ' + res.status);
          return res.json();
        })
        .then(function (data) {
          if (!validPayload(data)) throw new Error('scan counter payload');
          apply(data);
        })
        .catch(function () {
          var wasLive = shown && shown.live;
          hide();
          if (wasLive && visible && !document.hidden) {
            timer = setTimeout(fetchNow, POLL_MS);
          }
        });
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) {
          if (Date.now() - lastFetchAt >= POLL_MS || !shown) fetchNow();
          else schedule();
        } else {
          schedule();
        }
      }, { rootMargin: '120px' }).observe(el);
    } else {
      visible = true;
      fetchNow();
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
        timer = null;
      } else if (visible && Date.now() - lastFetchAt >= POLL_MS) {
        fetchNow();
      }
    });

    // Returned for the test harness. The site only needs the mount point.
    return { refresh: fetchNow, el: el };
  }

  function init() {
    document.querySelectorAll('[data-scan-counter]').forEach(mount);
  }

  window.BCSScanCounter = { mount: mount, formatSessionDate: formatSessionDate };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

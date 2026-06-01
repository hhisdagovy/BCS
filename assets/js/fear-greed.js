// fear-greed.js
(function(){
  const CNN_API_URL = 'https://production.dataviz.cnn.io/index/fearandgreed/graphdata';
  const ALT_API_URL = 'https://api.alternative.me/fng/?limit=2&format=json';
  const REFRESH  = 300000; // 5 min

  /* ── Needle animation (SVG attribute -  immune to CSS scaling issues) ── */
  let _needleAngle = -90; // tracks current angle for smooth re-animation
  let _needleRaf   = null;

  function animateNeedle(targetAngle) {
    const startAngle = _needleAngle;
    const startTime  = performance.now();
    const duration   = 1200;

    function easeOutBack(t) {
      // spring-like overshoot matching the original cubic-bezier feel
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    if (_needleRaf) cancelAnimationFrame(_needleRaf);

    function step(now) {
      const t      = Math.min((now - startTime) / duration, 1);
      const eased  = t < 1 ? easeOutBack(t) : 1;
      const angle  = startAngle + (targetAngle - startAngle) * eased;
      const needle = document.getElementById('fg-needle');
      // SVG rotate(angle, cx, cy) always uses SVG user-coordinates regardless of CSS scaling
      if (needle) needle.setAttribute('transform', `rotate(${angle.toFixed(2)}, 150, 130)`);
      if (t < 1) { _needleRaf = requestAnimationFrame(step); }
      else        { _needleAngle = targetAngle; _needleRaf = null; }
    }

    _needleRaf = requestAnimationFrame(step);
  }

  /* ── Zone helpers ── */
  function zoneFor(val) {
    if (val <= 25) return { idx: 0, label: 'Extreme Fear', color: '#ef4444' };
    if (val <= 45) return { idx: 1, label: 'Fear',         color: '#f97316' };
    if (val <= 55) return { idx: 2, label: 'Neutral',      color: '#c9b037' };
    if (val <= 75) return { idx: 3, label: 'Greed',        color: '#84cc16' };
    return             { idx: 4, label: 'Extreme Greed', color: '#22c55e' };
  }

  function applyToGauge(value) {
    const val  = parseInt(value, 10);
    const zone = zoneFor(val);

    /* Needle: value 0 → −90°, value 100 → +90°  (SVG attribute, pivot at 150,130) */
    animateNeedle((val / 100) * 180 - 90);

    /* Big number */
    const numEl = document.getElementById('fg-value-num');
    if (numEl) {
      numEl.textContent = val;
      numEl.style.color  = zone.color;
    }

    /* Zone badge */
    const badge  = document.getElementById('fg-zone-badge');
    const labelEl = document.getElementById('fg-class');
    if (badge) {
      badge.style.color       = zone.color;
      badge.style.borderColor = zone.color;
      badge.style.background  = zone.color + '18';
    }
    if (labelEl) labelEl.textContent = zone.label;

    /* Zone chips: highlight active, dim others */
    document.querySelectorAll('.fg-zone-chip').forEach(chip => {
      const active = parseInt(chip.dataset.zone, 10) === zone.idx;
      chip.classList.toggle('fg-active', active);
    });
  }

  /* Legacy SVG text elements (kept for backward compat with old gauge markup) */
  function applyLegacy(value, classification) {
    const v = document.getElementById('fg-value');
    const l = document.getElementById('fg-class');
    if (v && v !== document.getElementById('fg-value-num')) v.textContent = value;
    if (l && !l.closest('#fg-zone-badge')) l.textContent = classification;
  }

  function applyDelta(today, yesterday) {
    const deltaEl = document.getElementById('fg-delta');
    if (!deltaEl) return;
    const diff = today - yesterday;
    if (diff === 0) { deltaEl.textContent = 'vs Yesterday: no change'; deltaEl.style.color = 'rgba(255,255,255,0.35)'; return; }
    const sign  = diff > 0 ? '+' : '';
    const arrow = diff > 0 ? '↑' : '↓';
    const color = diff > 0 ? '#4ade80' : '#ef4444';
    deltaEl.textContent = 'vs Yesterday: ' + sign + diff + ' ' + arrow;
    deltaEl.style.color = color;
  }

  function setSourceNote(text) {
    const noteEl = document.querySelector('.fg-card-note');
    if (!noteEl) return;
    noteEl.textContent = text;
  }

  function asInt(value) {
    const n = parseFloat(value);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  async function fetchCnnFG() {
    const res = await fetch(CNN_API_URL, {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      referrer: 'https://www.cnn.com/markets/fear-and-greed',
      referrerPolicy: 'strict-origin-when-cross-origin',
      headers: { 'Accept': 'application/json' }
    });
    if (!res.ok) throw new Error('cnn-network');
    const json = await res.json();
    const root = json && json.fear_and_greed ? json.fear_and_greed : null;
    if (!root) throw new Error('cnn-parse');

    const today = asInt(root.score);
    const yesterday = asInt(root.previous_close);
    if (today == null) throw new Error('cnn-score');
    return { today, yesterday };
  }

  async function fetchAltFG() {
    const res = await fetch(ALT_API_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error('alt-network');
    const json = await res.json();
    const items = json && json.data;
    if (!items || !items[0]) throw new Error('alt-parse');

    const today = asInt(items[0].value);
    const yesterday = items[1] ? asInt(items[1].value) : null;
    if (today == null) throw new Error('alt-score');
    return { today, yesterday, classification: items[0].value_classification || '' };
  }

  async function fetchFG() {
    try {
      let payload = null;
      let source = 'cnn';
      try {
        payload = await fetchCnnFG();
      } catch (_) {
        source = 'alternative';
        payload = await fetchAltFG();
      }

      const today = payload.today;
      const yesterday = payload.yesterday;

      applyLegacy(String(today), payload.classification || zoneFor(today).label);
      applyToGauge(today);
      if (yesterday !== null) applyDelta(today, yesterday);
      if (window.updateFearGreed) window.updateFearGreed(today);
      if (source === 'cnn') {
        setSourceNote('CNN Business Fear & Greed Index · refreshes every 5 min');
      } else {
        setSourceNote('Alternative.me Fear & Greed (fallback) · refreshes every 5 min');
      }
    } catch (e) {
      const numEl  = document.getElementById('fg-value-num');
      const labelEl = document.getElementById('fg-class');
      if (numEl)  numEl.textContent  = '-';
      if (labelEl) labelEl.textContent = 'Unavailable';
    }
  }

  fetchFG();
  setInterval(fetchFG, REFRESH);
})();

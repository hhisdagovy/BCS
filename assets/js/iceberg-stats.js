/*
 * The counters under the iceberg: eight cards, fed by one aggregate
 * endpoint. The shipped scan counter set
 * the pattern here, so this file generalizes it rather than inventing a
 * second temperament. Real values only, polling only while the section
 * is visible and the market is open, and stillness wherever the data
 * hasn't actually changed.
 *
 * Every figure rolls the way the hero premium does, digit by digit,
 * live counters and static copy alike, straight from the old
 * recorded value to the new one. That replaced the walks and
 * count-ups this file used to run, and the replacement is the
 * point: a counter ticking through intermediate values shows
 * numbers nobody recorded, however real the endpoints were. Each
 * figure reserves its exact width while hidden, then rolls in when
 * its card arrives; nothing holds zero, because a visible zero
 * that jumps to full width is exactly the glitch station 07 had.
 * Nothing here derives motion from the
 * clock or the scroll, because no figure in this section is scrubbed:
 * values change when a poll lands or a card arrives, and only then.
 *
 * The static HTML is the honest floor. If no payload ever arrives, it
 * stands as written, and this file holds no fallback scan number to
 * paper over the gap. If a poll fails after a good payload, the last
 * confirmed values stay up with their dates and the live dots come
 * down. Hide what claims to be live, keep what admits its date.
 *
 * Counts only, always. The whitelist below picks named aggregate
 * fields and drops everything else before rendering begins, so a
 * symbol, direction, strike, premium, dollar figure, or vendor name
 * can't reach the page even if a payload somehow carried one.
 */
(function () {
  'use strict';

  var DEFAULT_ENDPOINT = 'https://api.bcs.ad/api/iceberg/stats';
  var POLL_MS = 30000;
  var FETCH_TIMEOUT_MS = 8000;
  var METHOD_LINE = 'Est. before Sept 2026 · recorded since';

  // The exact field list from the brief, group by group. A field that
  // isn't named here doesn't exist as far as this file is concerned,
  // and a named field with the wrong shape gets dropped just as quietly.
  var SCHEMA = {
    market: { state: 'state', as_of_et: 'time', session_date: 'date' },
    scans: {
      total: 'count', recorded: 'count', estimated_base: 'count',
      recorded_since: 'date', today: 'count', refused_total: 'count',
      live: 'flag'
    },
    session: {
      date: 'date', state: 'state', scans: 'count',
      entries_allowed: 'count', entry_location_vetoes: 'count',
      weekly_gate_suppressions: 'count', candidates: 'count',
      alerts: 'count'
    },
    prints: {
      engine_names_total: 'count', names: 'count', as_of_et: 'time',
      final: 'flag', estimate: 'flag', date: 'date', session_date: 'date'
    },
    sweep: { symbols: 'count', history_days_per_symbol: 'count', date: 'date' },
    book: {
      variant_open: 'count', variant_closed: 'count',
      variant_fires: 'count', managed_trades: 'count', as_of: 'date'
    },
    fleet: { shadow_engines: 'count', observers: 'count', as_of: 'date' },
    build: {
      tests: 'count', tests_as_of: 'date', trading_days: 'count',
      months: 'count', sunday_reviews: 'count', briefings: 'count'
    }
  };

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday',
    'Friday', 'Saturday'];

  /* ---- Sanitizing: the only door a payload walks through ---- */

  function cleanCount(value) {
    // Counts are non-negative integers. A string, a float, an array of
    // names where a count belongs: all dropped, none coerced.
    if (!Number.isInteger(value) || value < 0 || value > 999999999999) return undefined;
    return value;
  }

  function realDate(year, month, day) {
    var probe = new Date(Date.UTC(year, month - 1, day));
    return probe.getUTCFullYear() === year
      && probe.getUTCMonth() === month - 1
      && probe.getUTCDate() === day;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Eastern parts for a real instant. The server may hand us UTC, and
  // the session it belongs to is still the Eastern one.
  function easternParts(instant) {
    var parts = {};
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: 'numeric', minute: '2-digit', hour12: true
    }).formatToParts(instant).forEach(function (part) {
      parts[part.type] = part.value;
    });
    return parts;
  }

  var ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

  function cleanDate(value) {
    if (typeof value !== 'string') return undefined;
    var m = ISO.exec(value);
    if (!m || !realDate(+m[1], +m[2], +m[3])) return undefined;
    if (m[7]) {
      // A zoned instant can sit on a different Eastern date than the
      // one written down, so the Eastern date wins.
      var instant = new Date(value.replace(' ', 'T'));
      if (isNaN(instant.getTime())) return undefined;
      var p = easternParts(instant);
      return p.year + '-' + p.month + '-' + p.day;
    }
    return m[1] + '-' + m[2] + '-' + m[3];
  }

  function formatTime(hour, minute) {
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return undefined;
    var suffix = hour < 12 ? 'AM' : 'PM';
    var twelve = hour % 12 === 0 ? 12 : hour % 12;
    return twelve + ':' + pad(minute) + ' ' + suffix + ' ET';
  }

  // The one string a payload can contribute, and only after it proves
  // it's a time. We rebuild the text ourselves either way, so no free
  // form server text ever lands in the DOM.
  function cleanTime(value) {
    if (typeof value !== 'string') return undefined;
    var m = /^(\d{1,2}):(\d{2})\s*([AaPp][Mm])(?:\s*ET)?$/.exec(value);
    if (m) {
      var hour = +m[1];
      if (hour < 1 || hour > 12) return undefined;
      if (/[Pp]/.test(m[3]) && hour !== 12) hour += 12;
      if (/[Aa]/.test(m[3]) && hour === 12) hour = 0;
      return formatTime(hour, +m[2]);
    }
    m = /^(\d{1,2}):(\d{2})(?:\s*ET)?$/.exec(value);
    if (m) return formatTime(+m[1], +m[2]);
    m = ISO.exec(value);
    if (m && m[4] !== undefined) {
      if (m[7]) {
        var instant = new Date(value.replace(' ', 'T'));
        if (isNaN(instant.getTime())) return undefined;
        var p = easternParts(instant);
        return p.hour + ':' + p.minute + ' ' + p.dayPeriod + ' ET';
      }
      // No zone means the field is Eastern wall time, as its name says.
      return formatTime(+m[4], +m[5]);
    }
    return undefined;
  }

  function cleanState(value) {
    if (typeof value !== 'string') return undefined;
    var state = value.toLowerCase();
    if (state === 'open' || state === 'closed' || state === 'weekend') return state;
    if (state === 'live') return 'open';
    if (state === 'final' || state === 'complete' || state === 'completed') return 'closed';
    return undefined;
  }

  function sanitize(payload) {
    if (!payload || typeof payload !== 'object') return null;
    var clean = {};
    var any = false;
    Object.keys(SCHEMA).forEach(function (group) {
      var source = payload[group];
      if (!source || typeof source !== 'object' || Array.isArray(source)) return;
      var picked = {};
      Object.keys(SCHEMA[group]).forEach(function (field) {
        var kind = SCHEMA[group][field];
        var value = kind === 'count' ? cleanCount(source[field])
          : kind === 'date' ? cleanDate(source[field])
          : kind === 'time' ? cleanTime(source[field])
          : kind === 'state' ? cleanState(source[field])
          : typeof source[field] === 'boolean' ? source[field] : undefined;
        if (value !== undefined) picked[field] = value;
      });
      if (Object.keys(picked).length) {
        clean[group] = picked;
        any = true;
      }
    });
    return any ? clean : null;
  }

  /* ---- Dates and words ---- */

  function formatDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    var day = +m[3];
    var suffix = (day % 10 === 1 && day !== 11) ? 'st'
      : (day % 10 === 2 && day !== 12) ? 'nd'
      : (day % 10 === 3 && day !== 13) ? 'rd' : 'th';
    return MONTHS[+m[2] - 1] + ' ' + day + suffix + ', ' + m[1];
  }

  function dayName(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    return DAYS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
  }

  function todayEastern() {
    var p = easternParts(new Date());
    return p.year + '-' + p.month + '-' + p.day;
  }

  function plural(n, one, many) { return n === 1 ? one : many; }

  /* ---- Small DOM helpers, nodes and text only ---- */

  function add(parent, children) {
    (Array.isArray(children) ? children : [children]).forEach(function (child) {
      if (child === null || child === undefined || child === false) return;
      if (Array.isArray(child)) { add(parent, child); return; }
      parent.appendChild(typeof child === 'string'
        ? document.createTextNode(child) : child);
    });
    return parent;
  }

  function setContent(el, children) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return add(el, children);
  }

  function para(children) {
    return add(document.createElement('p'), children);
  }

  function liveDot() {
    var dot = document.createElement('span');
    dot.className = 'ice-live-dot';
    dot.setAttribute('aria-hidden', 'true');
    return dot;
  }

  // Clauses arrive as functions of "am I first", because a dropped
  // gate clause shouldn't leave a lowercase sentence or a stray comma
  // behind it.
  function joinClauses(clauses) {
    var out = [];
    clauses.forEach(function (clause, i) {
      if (i > 0) out.push(i === clauses.length - 1 ? ', and ' : ', ');
      out.push(clause(i === 0));
    });
    return out;
  }

  function init() {
    var section = document.getElementById('underneath')
      || document.querySelector('.iceberg-section');
    if (!section) return;

    var endpoint = section.getAttribute('data-stats-endpoint') || DEFAULT_ENDPOINT;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    var marketLine = section.querySelector('[data-ice-market]');
    var cards = {};
    section.querySelectorAll('[data-ice-card]').forEach(function (card) {
      cards[card.getAttribute('data-ice-card')] = card;
    });

    var shown = null;      // last confirmed, sanitized payload
    var stale = false;     // a poll failed since that payload landed
    var visible = false;
    var timer = null;
    var lastFetchAt = 0;
    var counters = {};
    var countupWatcher = null;

    // index-iceberg.js may have wrapped each card's children in
    // .ice-card-body, and under reduced motion it doesn't. Querying
    // within the card reads the same either way.
    function parts(card) {
      return {
        title: card.querySelector('.ice-card-title'),
        text: card.querySelector('.ice-card-text'),
        meta: card.querySelector('.ice-card-meta')
      };
    }

    function setMeta(meta, children) {
      if (!meta) return;
      if (!children) {
        setContent(meta, []);
        meta.hidden = true;
        return;
      }
      setContent(meta, children);
      meta.hidden = false;
    }

    /* ---- Counters, registered by kind ---- */

    function cardActive(card) {
      // No pin means no stations to wait for, so every card counts.
      if (!section.classList.contains('ice-live') || !card) return true;
      var style = window.getComputedStyle(card);
      if (style.visibility !== 'visible') return false;
      // Phones drive --ice-a and leave the card itself at full opacity
      // for the frost, while desktop fades the card. Trust whichever
      // signal the section is actually driving.
      var driven = card.style.getPropertyValue('--ice-a');
      if (driven !== '') return parseFloat(driven) > 0.35;
      // Before the section's first frame nothing is driven yet, and a
      // phone card's stylesheet opacity is 1 for the frost. Reading
      // that as active fired every count-up on arrival (measured in
      // the harness: the variant book was already at 141 of 148 with
      // the intro still up), so an undriven card simply isn't active.
      if (card.style.opacity === '') return false;
      return parseFloat(style.opacity) > 0.35;
    }

    // One temperament for every figure, slowed a little at his call on
    // December 18th: the hero premium's 500ms read brisk down here,
    // where the cards are the whole show, so the iceberg settles in
    // 800ms with the stagger eased up to match. A poll lands every
    // 30 seconds at the fastest, so nothing can interrupt a roll
    // that hasn't finished, and a rapid manual change still cancels
    // cleanly.
    var ROLL_MS = 800;
    var LEAVE_MS = 610;
    var STAGGER_MS = 45;

    function formatFigure(value, options) {
      return (options.prefix || '') + (options.format === 'millions'
        ? (value / 1000000).toFixed(1).replace(/\.0$/, '') + 'M'
        : value.toLocaleString('en-US'));
    }

    function counterFor(key) {
      return counters[key] || (counters[key] = {
        el: null, card: null, dot: null, anims: [], roll: 0,
        arrived: false, pending: false,
        displayedText: null, displayedValue: null,
        targetText: null, targetValue: null
      });
    }

    function paintPlain(counter, text) {
      counter.displayedText = text;
      if (counter.el) {
        counter.el.style.visibility = '';
        counter.el.textContent = text;
      }
    }

    function pulse(counter) {
      if (!counter.dot || reduced.matches) return;
      counter.dot.classList.remove('is-pulsing');
      void counter.dot.offsetWidth; // restart the one quiet pulse
      counter.dot.classList.add('is-pulsing');
    }

    // The hero premium's roll, lifted from index-opening.mjs. On a
    // change, only changed digits move: the tilde, commas, decimal
    // point, the M, and every unchanged digit stay put, digits rise
    // when the value went up and fall when it went down, and the old
    // digit blurs out one way while the new one arrives from the
    // other. It goes straight from the old figure to the new one,
    // never through values in between. On arrival (oldText null)
    // there is no old figure, so the characters simply roll into
    // seats that were already holding the figure's exact width.
    function animateFigure(counter, el, roll, oldText, text, rise) {
      el.style.visibility = '';
      var spans = text.split('').map(function (ch) {
        var span = document.createElement('span');
        span.className = 'ice-ch';
        span.textContent = ch;
        return span;
      });
      setContent(el, spans);
      spans.forEach(function (span, i) {
        // Align from the right, so separators keep their place when a
        // figure gains or loses a digit.
        var oldCh = oldText ? oldText[oldText.length - text.length + i] : null;
        if (oldText && (!/\d/.test(span.textContent) || oldCh === span.textContent)) return;
        var timing = { duration: ROLL_MS, delay: i * STAGGER_MS,
          easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' };
        var fresh = document.createElement('span');
        fresh.className = 'ice-new';
        fresh.textContent = span.textContent;
        span.textContent = '';
        span.appendChild(fresh);
        counter.anims.push(fresh.animate([
          { transform: 'translateY(' + rise + 'em)', opacity: 0, filter: 'blur(2px)' },
          { transform: 'none', opacity: 1, filter: 'blur(0)' }], timing));
        if (oldCh && /\d/.test(oldCh)) {
          var old = document.createElement('span');
          old.className = 'ice-old';
          old.setAttribute('aria-hidden', 'true');
          old.textContent = oldCh;
          span.appendChild(old);
          var leaving = old.animate([
            { transform: 'none', opacity: 1, filter: 'blur(0)' },
            { transform: 'translateY(' + -rise + 'em)', opacity: 0, filter: 'blur(2px)' }],
            Object.assign({}, timing, { duration: LEAVE_MS }));
          leaving.finished.then(function () { old.remove(); })
            .catch(function () { old.remove(); });
          counter.anims.push(leaving);
        }
      });
      // Settled means plain text again, no seats left behind. The
      // roll number guards the cleanup, so a canceled roll can't
      // wipe the one that replaced it, and the captured element
      // means a rebuild's fresh span is never touched by an old roll.
      Promise.allSettled(counter.anims.map(function (a) { return a.finished; }))
        .then(function () {
          if (counter.roll === roll) el.textContent = text;
        });
    }

    function startRoll(counter, oldText, text, rise) {
      (counter.anims || []).forEach(function (anim) { anim.cancel(); });
      counter.anims = [];
      var roll = ++counter.roll;
      var el = counter.el;
      if (!el || !el.animate) { paintPlain(counter, text); return; }
      // Cards rebuild on each payload, so a counter often rebinds to
      // a span that isn't in the document yet, and an animation
      // started on a disconnected node finishes before anyone sees
      // it. Hold the right width for one frame, then roll.
      if (!el.isConnected) {
        el.textContent = oldText || text;
        el.style.visibility = oldText ? '' : 'hidden';
        requestAnimationFrame(function () {
          if (counter.roll === roll && counter.el === el) {
            animateFigure(counter, el, roll, oldText, text, rise);
          }
        });
        return;
      }
      animateFigure(counter, el, roll, oldText, text, rise);
    }

    function arrive(counter) {
      counter.pending = false;
      counter.arrived = true;
      counter.displayedValue = counter.targetValue;
      var text = counter.targetText;
      counter.displayedText = text;
      startRoll(counter, null, text, .55);
    }

    // A light check only while figures are waiting on their card.
    // The section's own frame loop owns the geometry; we just ask,
    // often enough that the roll starts with the card's fade rather
    // than noticeably after it.
    function watchArrivals() {
      if (countupWatcher) return;
      countupWatcher = setInterval(function () {
        var waiting = false;
        Object.keys(counters).forEach(function (key) {
          var counter = counters[key];
          if (!counter.pending) return;
          if (reduced.matches) {
            counter.pending = false;
            counter.arrived = true;
            counter.displayedValue = counter.targetValue;
            paintPlain(counter, counter.targetText);
          } else if (!document.hidden && cardActive(counter.card)) {
            arrive(counter);
          } else {
            waiting = true;
          }
        });
        if (!waiting) {
          clearInterval(countupWatcher);
          countupWatcher = null;
        }
      }, 60);
    }

    // Every figure in the section comes through here, live counters
    // and static copy alike, and every one of them animates. Before
    // its card arrives, a figure reserves its exact final width
    // while hidden. That reservation is the station 07 fix: the lab
    // used to hold a visible "0M", then jump to the full width of
    // 366 in one frame while the digits were still invisible, which
    // stranded the M out on its own. Nothing here holds zero, and
    // nothing changes width when a roll starts, so the unit, the
    // leaders, and the phone margins never move. After arrival, a
    // figure rolls only when a payload actually changes it.
    function setFigure(counter, text, value) {
      counter.targetText = text;
      counter.targetValue = value;
      if (reduced.matches) {
        counter.arrived = true;
        counter.pending = false;
        counter.displayedValue = value;
        paintPlain(counter, text);
        return;
      }
      if (!counter.arrived) {
        if (counter.el) {
          counter.el.textContent = text;
          counter.el.style.visibility = 'hidden';
        }
        if (!document.hidden && cardActive(counter.card)) {
          arrive(counter);
        } else {
          counter.pending = true;
          watchArrivals();
        }
        return;
      }
      counter.pending = false;
      if (counter.displayedText === text) {
        counter.displayedValue = value;
        paintPlain(counter, text);
        return;
      }
      pulse(counter);
      var oldText = counter.displayedText;
      var oldValue = counter.displayedValue;
      counter.displayedText = text;
      counter.displayedValue = value;
      startRoll(counter, oldText, text,
        value !== null && oldValue !== null && value < oldValue ? -.55 : .55);
    }

    // Cards rebuild their copy on each payload, since clauses come and
    // go with the gates. The counter object survives the rebuild and
    // rebinds to the fresh span, which is what lets a roll start from
    // the number already on screen instead of from nothing. The kind
    // in the call sites still says what a count is, but it no longer
    // chooses different motion: arrival is arrival, and a poll
    // either changed the number or it didn't.
    function num(key, kind, value, options) {
      options = options || {};
      var counter = counterFor(key);
      if (options.card) counter.card = options.card;
      counter.dot = options.dot || null;
      var span = document.createElement('span');
      span.className = 'ice-num' + (options.title ? ' ice-num--title' : '');
      counter.el = span;
      setFigure(counter, formatFigure(value, options), value);
      return span;
    }

    // A figure the copy owns rather than the payload: 12 versions,
    // 80 trades tested, the lab's 11.5M bars. It never changes on a
    // poll, so it rolls once when its card arrives, straight to the
    // figure as written. Static doesn't mean still anymore; he asked
    // for all of the numbers, twice.
    function still(key, text, card) {
      var counter = counterFor(key);
      counter.card = card;
      counter.dot = null;
      var span = document.createElement('span');
      span.className = 'ice-num';
      counter.el = span;
      setFigure(counter, text, null);
      return span;
    }

    /* ---- One market state for the whole section ---- */

    function marketMode(data) {
      var market = data.market || {};
      var scans = data.scans || {};
      var session = data.session || {};
      if (market.state === 'open' || scans.live === true) return 'open';
      if (market.state) return market.state;
      if (session.state) return session.state;
      if (scans.live === false) return 'closed';
      return null;
    }

    function isLive(data) {
      return !!data && ((data.market || {}).state === 'open'
        || (data.scans || {}).live === true);
    }

    function context(data) {
      var mode = marketMode(data);
      return {
        data: data,
        mode: mode || 'closed', // undated confidence is worse than a date
        hasMode: !!mode,
        open: mode === 'open',
        live: mode === 'open' && !stale,
        stale: stale,
        sessionDate: (data.session || {}).date || (data.market || {}).session_date,
        asOf: (data.market || {}).as_of_et
      };
    }

    function asOfSuffix(time) { return time ? ' · as of ' + time : ''; }

    function renderMarketLine(ctx) {
      if (!marketLine || !ctx.hasMode) return;
      var date = ctx.sessionDate;
      if (ctx.open) {
        // No dot and no capsule on this line, at his call. The cards
        // keep their dots; the head's status is bare text.
        setContent(marketLine, [
          (ctx.live ? 'Live' : 'Last confirmed') + (ctx.asOf ? ' · ' + ctx.asOf : '')]);
      } else if (ctx.mode === 'weekend') {
        setContent(marketLine, [date ? dayName(date) + "'s numbers" : "The last session"]);
      } else if (date && date === todayEastern()) {
        setContent(marketLine, ["Market closed · Today's final numbers"]);
      } else {
        setContent(marketLine, ['Market closed' + (date ? ' · ' + dayName(date) + "'s numbers" : '')]);
      }
      marketLine.hidden = false;
    }

    /* ---- The eight cards: numbers first, words last ----
       One dominant figure or one clear relationship per card, a
       tracked label, a hairline stat row where secondary counts earn
       their place, and a tiny stamp that admits the date. Support
       text gets one short line, never a paragraph. */

    function el(tag, cls, children) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      return add(node, children || []);
    }
    function hero(value, label, long) {
      return el('span', 'ice-hero', [
        el('span', 'ice-hero-num' + (long ? ' is-long' : ''), [value]),
        el('span', 'ice-hero-label', [label])]);
    }
    function support(line) { return el('p', 'ice-support', [line]); }
    function statRow(items) {
      items = items.filter(Boolean);
      if (!items.length) return null;
      return el('div', 'ice-statrow', items.map(function (item) {
        return el('span', 'ice-stat', [
          el('span', 'ice-stat-value', [item[0]]),
          el('span', 'ice-stat-label', [item[1]])]);
      }));
    }
    function ratio(a, labelA, b, labelB) {
      return el('span', 'ice-ratio', [
        el('span', 'ice-ratio-side', [el('span', 'ice-hero-num is-white', [a]),
          el('span', 'ice-hero-label', [labelA])]),
        el('span', 'ice-ratio-side', [el('span', 'ice-hero-num', [b]),
          el('span', 'ice-hero-label', [labelB])])]);
    }

    // 1. The funnel. Bars draw to the scan count's scale, so hundreds
    // shrinking to a few alerts reads before any label does. A zero
    // day keeps its zero, in gold, where everyone can see it.
    function renderSession(ctx) {
      var card = cards['1'];
      var s = ctx.data.session;
      if (!card || !s || s.scans === undefined
        || s.candidates === undefined || s.alerts === undefined) return;
      var p = parts(card);
      var dot = ctx.live ? liveDot() : null;
      var at = { card: card, dot: dot };
      var rows = [
        [num('session-scans', 'walk', s.scans, at),
          ['Scans · ', still('session-names', '20', card), ' names'], s.scans, false]
      ];
      // The regime's verdict, not the clock's permission, so the
      // label says regime rather than implying entries were open.
      if (s.entries_allowed) {
        rows.push([num('session-entries', 'walk', s.entries_allowed, at),
          'Regime allowed', s.entries_allowed, false]);
      }
      rows.push([num('session-candidates', 'step', s.candidates, at),
        'Candidates', s.candidates, false]);
      // The label carries the day, because it's the first thing read
      // and it frames the funnel beside it. A date in the footnote
      // arrives too late to do that job. The word follows the real
      // session, though: a weekend payload holds the last session,
      // and calling that today would be a lie on a page whose whole
      // pitch is honesty. No date and no open market means no claim.
      var isToday = ctx.sessionDate
        ? ctx.sessionDate === todayEastern() : ctx.open;
      rows.push([num('session-alerts', 'step', s.alerts, at),
        plural(s.alerts, 'Alert', 'Alerts')
          + (isToday ? ' today' : ctx.sessionDate ? ' last session' : ''),
        s.alerts, true]);

      if (p.title) setContent(p.title, [el('span', 'ice-funnel', rows.map(function (row) {
        var bar = document.createElement('i');
        bar.style.width = (s.scans ? Math.max(0, Math.min(100, row[2] / s.scans * 100)) : 0) + '%';
        return el('span', 'ice-funnel-row' + (row[3] ? ' is-final' : ''), [
          el('span', 'ice-funnel-num', [row[0]]),
          el('span', 'ice-funnel-side', [
            el('span', 'ice-funnel-label', [row[1]]),
            el('span', 'ice-funnel-bar', [bar])])]);
      }))]);
      // The story in one line, and it's arithmetic on the fields
      // above it, never a claim typed by hand. A zero day doesn't
      // get softened: the refusal is the product, so it says so,
      // in whichever tense the session is actually in.
      var refused = Math.max(0, s.scans - s.alerts);
      // "So far" while the market's open, since the count's still
      // moving and the line shouldn't sound finished. The label
      // already said which day this is, so the story doesn't repeat
      // it, apart from a past zero day, where "that day" is what
      // keeps the refusal attached to its date.
      // The sentence's figures are counters too, not text typed into
      // a string. They're the same recorded counts as the funnel
      // above them, so they roll on the same poll that moves it.
      var story = s.alerts
        ? [(ctx.open ? 'So far, ' : ''),
            num('story-refused', 'step', refused, { card: card }),
            " no's. ",
            num('story-alerts', 'step', s.alerts, { card: card }),
            ' ' + plural(s.alerts, 'yes', 'yeses') + '.']
        : ctx.open ? "So far, it hasn't said yes once."
        : isToday ? 'It said yes to nothing.'
          : 'That day, it said yes to nothing.';
      if (p.text) setContent(p.text, [support(story)]);
      setMeta(p.meta, ctx.open
        ? [dot, (ctx.live ? 'Live' : 'Last confirmed') + asOfSuffix(ctx.asOf)]
        : ['Final' + (ctx.sessionDate ? ' · ' + formatDate(ctx.sessionDate) : '')]);
    }

    // 2. The monument. Tilde and the tiny basis line stay, because
    // they're what this total was approved on.
    function renderScans(ctx) {
      var card = cards['2'];
      var s = ctx.data.scans;
      if (!card || !s || !s.total) return;
      var p = parts(card);
      var dot = ctx.live ? liveDot() : null;
      if (p.title) setContent(p.title, [hero(
        num('scans-total', 'walk', s.total, { card: card, dot: dot, prefix: '~' }),
        'Scans since 2025', true)]);

      // Today is exact, and it hides on weekends rather than showing
      // a zero that would lie by framing.
      var today = null;
      if (s.today !== undefined && (ctx.open
        || (ctx.mode === 'closed' && ctx.sessionDate === todayEastern()))) {
        today = [num('scans-today', 'walk', s.today, { card: card, dot: dot }), 'Today'];
      }
      if (p.text) setContent(p.text, [
        support("Almost all of them got a no."),
        statRow([today, [still('names-total', '20', card), 'Names'],
          [still('hours-a-day', '~120', card), 'Hours a day']])]);
      var stamp = ctx.open
        ? (ctx.live ? 'Live' : 'Last confirmed') + asOfSuffix(ctx.asOf)
        : 'As of the close' + (ctx.sessionDate ? ' · ' + formatDate(ctx.sessionDate) : '');
      setMeta(p.meta, [dot, stamp, el('br'), METHOD_LINE]);
    }

    // 3. The gates stay static in the HTML. The anecdote doesn't
    // tick on a poll, but its figures still roll in on arrival,
    // through the data-ice-fig registration below.

    // 4. Twelve ways. Opens step plainly, since they fall as well.
    function renderBook(ctx) {
      var card = cards['4'];
      var b = ctx.data.book;
      if (!card || !b || !b.variant_closed) return;
      var p = parts(card);
      var dot = ctx.live && b.variant_open !== undefined ? liveDot() : null;
      if (p.title) setContent(p.title, [hero(still('paper-versions', '12', card), 'Paper versions per fire')]);
      if (p.text) setContent(p.text, [
        support('Each fire is graded against eleven other versions.'),
        statRow([
          [num('variant-closed', 'countup', b.variant_closed, { card: card }), 'Closed'],
          b.variant_fires
            ? [num('variant-fires', 'countup', b.variant_fires, { card: card }), 'Fires'] : null,
          b.variant_open !== undefined
            ? [num('variant-open', 'step', b.variant_open, { card: card, dot: dot }),
              ctx.open ? 'Open now' : 'Open'] : null])]);
      setMeta(p.meta, b.as_of || dot
        ? [dot, (dot ? 'Open trades live · ' : '')
          + (b.as_of ? 'Book as of ' + formatDate(b.as_of) : '')] : null);
    }

    // 5. Shadow. Dated static copy stands until fleet fields arrive,
    // and no live-engine count appears here in any state.
    function renderFleet(ctx) {
      var card = cards['5'];
      var f = ctx.data.fleet;
      if (!card || !f || !f.shadow_engines) return;
      var p = parts(card);
      if (p.title) setContent(p.title, [ratio(
        num('shadow-engines', 'step', f.shadow_engines, { card: card }),
        'Shadow engines', still('shadow-alerts', '0', card), 'Alerts sent')]);
      if (p.text) setContent(p.text, [support('Whole engines are still being told no.')]);
      setMeta(p.meta, f.as_of ? [formatDate(f.as_of)] : null);
    }

    // 6. The sweep. The print count is dark-pool prints across the
    // engine names only, so its label carries that scope; the symbol
    // sweep beside it stays its own stat. No names count in the
    // payload means no scope claim either, never a guessed one.
    // Prints step plainly and carry their estimate tag.
    function renderSweep(ctx) {
      var card = cards['6'];
      var sweep = ctx.data.sweep || {};
      var prints = ctx.data.prints || {};
      if (!card || (!sweep.symbols && !prints.engine_names_total)) return;
      var p = parts(card);
      var printsDate = prints.date || prints.session_date
        || (prints.final ? ctx.sessionDate : undefined);
      // The publisher's evening prints are often still flagged
      // not-final, because the authoritative file lands the next
      // morning. A dated estimate admits exactly what it is, so it
      // shows with its date rather than vanishing after the close.
      var showPrints = !!prints.engine_names_total && !!printsDate;
      var dot = ctx.live && showPrints && !prints.final
        && printsDate === todayEastern() ? liveDot() : null;

      if (p.title) setContent(p.title, [showPrints
        ? hero(num('prints-total', 'step', prints.engine_names_total,
            { card: card, dot: dot, format: 'millions' }),
            ['Dark-pool prints',
              prints.names
                ? [' · ', num('prints-names', 'step', prints.names, { card: card }), ' names']
                : ''])
        : hero(num('sweep-symbols', 'countup', sweep.symbols, { card: card }),
            'Symbols swept nightly')]);
      if (p.text) setContent(p.text, [
        support('All of it watched nightly. None of it allowed to fire.'),
        statRow([
          showPrints && sweep.symbols
            ? [num('sweep-symbols', 'countup', sweep.symbols, { card: card }),
              'Symbols swept nightly'] : null,
          [still('trades-tested', '80', card), 'Trades tested']])]);

      var meta = [];
      if (showPrints) {
        meta.push(ctx.open && !prints.final && printsDate === todayEastern()
          ? 'Estimate' + (prints.as_of_et ? ' · as of ' + prints.as_of_et : '')
          : 'Estimate · ' + formatDate(printsDate));
      } else if (sweep.date) {
        meta.push('Evening sweep · ' + formatDate(sweep.date));
      }
      setMeta(p.meta, meta.length ? [dot, meta.join(' · ')] : null);
    }

    // 7. Our own lab. The records roll in once, then never move.
    function renderLab(ctx) {
      var card = cards['7'];
      var b = ctx.data.build;
      if (!card || !b || !b.tests) return;
      var p = parts(card);
      if (p.title) setContent(p.title, [hero(
        [num('lab-records', 'countup', 366, { card: card }),
         el('span', 'ice-hero-unit', ['M'])], 'Options records')]);
      if (p.text) setContent(p.text, [
        support("Our own lab couldn't beat the engine. We say no to ourselves, too."),
        statRow([[still('lab-bars', '11.5M', card), 'One-minute bars'],
          [num('tests', 'countup', b.tests, { card: card }), 'Automated tests']])]);
      setMeta(p.meta, ['Closed September 25th, 2026'
        + (b.tests_as_of ? ' · Tests ' + formatDate(b.tests_as_of) : '')]);
    }

    // 8. The months, cashing in every no above it. Refused runs tick live, the rest steps.
    function renderMonths(ctx) {
      var card = cards['8'];
      var b = ctx.data.build || {};
      var refused = (ctx.data.scans || {}).refused_total;
      if (!card || (!b.months && !b.trading_days && !b.sunday_reviews && !refused)) return;
      var p = parts(card);
      var dot = ctx.live && refused ? liveDot() : null;
      if (p.title && b.months) setContent(p.title, [hero(
        num('months', 'step', b.months, { card: card }), 'Months underneath')]);
      if (p.text) setContent(p.text, [
        support(['Learning when to say no.',
          el('span', 'ice-listen', ['So when it says yes, listen.'])]),
        statRow([
        b.trading_days
          ? [num('trading-days', 'step', b.trading_days, { card: card }), 'Trading days'] : null,
        b.sunday_reviews
          ? [num('sunday-reviews', 'step', b.sunday_reviews, { card: card }), 'Sunday reviews'] : null,
        refused
          ? [num('refused-total', 'walk', refused, { card: card, dot: dot }), 'Bad runs refused'] : null])]);
      setMeta(p.meta, ctx.open && refused
        ? [dot, (ctx.live ? 'Live' : 'Last confirmed') + asOfSuffix(ctx.asOf)]
        : (ctx.sessionDate ? ['As of ' + formatDate(ctx.sessionDate)] : null));
    }

    function render() {
      if (!shown) return;
      var ctx = context(shown);
      renderMarketLine(ctx);
      renderSession(ctx);
      renderScans(ctx);
      renderBook(ctx);
      renderFleet(ctx);
      renderSweep(ctx);
      renderLab(ctx);
      renderMonths(ctx);
    }

    /* ---- Fetching: one fetch, visible and live only ---- */

    function schedule() {
      if (timer) clearTimeout(timer);
      timer = null;
      if (isLive(shown) && visible && !document.hidden) {
        timer = setTimeout(fetchNow, POLL_MS);
      }
    }

    function apply(payload) {
      var clean = sanitize(payload);
      if (!clean) return false;
      // Groups replace whole, so a new session can't inherit the old
      // one's gate counts. A group the payload didn't carry keeps its
      // last dated values instead of blanking its card.
      if (!shown) shown = {};
      Object.keys(clean).forEach(function (group) { shown[group] = clean[group]; });
      stale = false;
      render();
      schedule();
      return true;
    }

    function fetchNow() {
      lastFetchAt = Date.now();
      var options = { cache: 'no-store' };
      if (window.AbortSignal && AbortSignal.timeout) {
        options.signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
      }
      return fetch(endpoint, options)
        .then(function (res) {
          if (!res.ok) throw new Error('iceberg stats ' + res.status);
          return res.json();
        })
        .then(function (data) {
          if (!apply(data)) throw new Error('iceberg stats payload');
        })
        .catch(function () {
          // No payload yet means the static HTML stands untouched.
          // After a good one, the same values re-render without their
          // live claims, and a live session keeps trying on cadence.
          if (!shown) return;
          stale = true;
          render();
          schedule();
        });
    }

    // The static HTML's figures register themselves, so the honest
    // floor animates too and a card the payload later rebuilds
    // rebinds the same counter instead of animating twice. The
    // station kickers get the same quiet arrival. Dates stay text,
    // since a rolling date reads as broken rather than alive, and
    // the market line's time isn't a figure anyone reads as data.
    section.querySelectorAll('[data-ice-fig]').forEach(function (span) {
      var card = span;
      while (card && !(card.getAttribute && card.getAttribute('data-ice-card'))) {
        card = card.parentNode;
      }
      var counter = counterFor(span.getAttribute('data-ice-fig'));
      counter.card = card;
      counter.el = span;
      setFigure(counter, span.textContent.trim(), null);
    });
    Object.keys(cards).forEach(function (n) {
      var kicker = cards[n].querySelector('.ice-card-kicker');
      if (!kicker) return;
      var counter = counterFor('kicker-' + n);
      counter.card = cards[n];
      counter.el = kicker;
      setFigure(counter, kicker.textContent.trim(), null);
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) {
          if (Date.now() - lastFetchAt >= POLL_MS || !shown) fetchNow();
          else schedule();
        } else {
          schedule();
        }
      }, { rootMargin: '120px' }).observe(section);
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

    // For the test harness: feed a second payload and watch the
    // digits roll up, roll down, and settle clean. The site needs neither.
    window.BCSIcebergStats = { refresh: fetchNow, apply: apply, sanitize: sanitize };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

/*
 * The counters under the iceberg: eight cards and the bridge into The
 * Numbers, fed by one aggregate endpoint. The shipped scan counter set
 * the pattern here, so this file generalizes it rather than inventing a
 * second temperament. Real values only, polling only while the section
 * is visible and the market is open, and stillness wherever the data
 * hasn't actually changed.
 *
 * Motion follows what a count is, not how lively we want the page to
 * feel. Monotonic event counts walk between fetched values, because
 * every step happened. Candidates, alerts, open variant trades, and
 * prints step plainly, because they can arrive all at once, fall, or
 * get corrected by the evening file. A few closed totals count up once
 * when their card arrives and then never perform again. Nothing here
 * derives motion from the clock, and nothing invents an increment
 * between polls.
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
  var COUNTUP_MS = 1200;
  var METHOD_LINE = 'Estimated before Sept 2026 · recorded scan by scan since';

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
    var bridge = document.querySelector('[data-ice-bridge]');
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
      if (driven !== '') return parseFloat(driven) > 0.5;
      // Before the section's first frame nothing is driven yet, and a
      // phone card's stylesheet opacity is 1 for the frost. Reading
      // that as active fired every count-up on arrival (measured in
      // the harness: the variant book was already at 141 of 148 with
      // the intro still up), so an undriven card simply isn't active.
      if (card.style.opacity === '') return false;
      return parseFloat(style.opacity) > 0.5;
    }

    function paint(counter, value) {
      counter.displayed = value;
      if (counter.el) {
        counter.el.textContent = counter.prefix + value.toLocaleString('en-US');
      }
    }

    function stopFrame(counter) {
      if (counter.frame) cancelAnimationFrame(counter.frame);
      counter.frame = null;
    }

    function pulse(counter) {
      if (!counter.dot || reduced.matches) return;
      counter.dot.classList.remove('is-pulsing');
      void counter.dot.offsetWidth; // restart the one quiet pulse
      counter.dot.classList.add('is-pulsing');
    }

    // Walk through a real burst one event at a time, exactly as the
    // shipped scan counter does. A correction downward isn't a walk
    // in reverse, it's the real number, so it lands plainly.
    function walkTo(counter, target) {
      stopFrame(counter);
      if (reduced.matches || counter.displayed === null || target <= counter.displayed) {
        paint(counter, target);
        return;
      }
      var from = counter.displayed;
      var steps = target - from;
      var duration = Math.min(2000, Math.max(400, steps * 130));
      pulse(counter);
      var start = null;
      function frame(now) {
        if (start === null) start = now;
        var t = Math.min(1, (now - start) / duration);
        var eased = 1 - Math.pow(1 - t, 3); // ease-out, things settle
        paint(counter, from + Math.round(steps * eased));
        if (t < 1) {
          counter.frame = requestAnimationFrame(frame);
        } else {
          counter.frame = null;
          paint(counter, target);
        }
      }
      counter.frame = requestAnimationFrame(frame);
    }

    function startCountup(counter) {
      counter.pending = false;
      if (reduced.matches) {
        counter.counted = true;
        paint(counter, counter.target);
        return;
      }
      var start = null;
      function frame(now) {
        if (start === null) start = now;
        var t = Math.min(1, (now - start) / COUNTUP_MS);
        var eased = 1 - Math.pow(1 - t, 3);
        // The target reads live, so a poll mid-count still ends the
        // animation exactly on the newest fetched value.
        paint(counter, Math.round(counter.target * eased));
        if (t < 1) {
          counter.frame = requestAnimationFrame(frame);
        } else {
          counter.frame = null;
          counter.counted = true;
          paint(counter, counter.target);
        }
      }
      counter.frame = requestAnimationFrame(frame);
    }

    // A light check only while count-ups are waiting on their card.
    // The section's own frame loop owns the geometry; we just ask.
    function watchCountups() {
      if (countupWatcher) return;
      countupWatcher = setInterval(function () {
        var waiting = false;
        Object.keys(counters).forEach(function (key) {
          var counter = counters[key];
          if (!counter.pending) return;
          if (reduced.matches || (!document.hidden && cardActive(counter.card))) {
            startCountup(counter);
          } else {
            waiting = true;
          }
        });
        if (!waiting) {
          clearInterval(countupWatcher);
          countupWatcher = null;
        }
      }, 150);
    }

    function setCounter(counter, value) {
      counter.target = value;
      if (counter.kind === 'walk') {
        if (counter.displayed !== null) paint(counter, counter.displayed);
        walkTo(counter, value);
        return;
      }
      if (counter.kind === 'countup' && !counter.counted) {
        if (counter.frame) {
          paint(counter, counter.displayed); // fresh span, same count
          return; // already counting, the target just moved
        }
        if (reduced.matches) {
          counter.counted = true;
          paint(counter, value);
          return;
        }
        paint(counter, 0);
        if (!document.hidden && cardActive(counter.card)) {
          startCountup(counter);
        } else {
          counter.pending = true;
          watchCountups();
        }
        return;
      }
      // Step, and also every count-up after its one performance.
      // Alerts land the instant a poll confirms them, never smoothed
      // into existence early, and opens fall as plainly as they rise.
      stopFrame(counter);
      counter.pending = false;
      if (counter.displayed !== null && counter.displayed !== value) pulse(counter);
      paint(counter, value);
    }

    // Cards rebuild their copy on each payload, since clauses come and
    // go with the gates. The counter object survives the rebuild and
    // rebinds to the fresh span, which is what lets a walk start from
    // the number already on screen instead of from nothing.
    function num(key, kind, value, options) {
      options = options || {};
      var counter = counters[key];
      if (!counter) {
        counter = counters[key] = {
          kind: kind, el: null, card: null, displayed: null, target: null,
          frame: null, pending: false, counted: false, prefix: '', dot: null
        };
      }
      counter.kind = kind;
      if (options.card) counter.card = options.card;
      counter.prefix = options.prefix || '';
      counter.dot = options.dot || null;
      var span = document.createElement('span');
      span.className = 'ice-num' + (options.title ? ' ice-num--title' : '');
      counter.el = span;
      setCounter(counter, value);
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
        var line = ctx.live
          ? "The market's open. These numbers are live"
          : "The market's open. These are the last numbers we could confirm";
        setContent(marketLine, [
          ctx.live ? liveDot() : null,
          line + (ctx.asOf ? ', as of ' + ctx.asOf : '') + '.'
        ]);
      } else if (ctx.mode === 'weekend') {
        setContent(marketLine, [date
          ? "The engines rest when the market does. " + dayName(date) + "'s numbers:"
          : 'The engines rest when the market does.']);
      } else if (date && date === todayEastern()) {
        setContent(marketLine, ["Market's closed. These are today's final numbers."]);
      } else if (date) {
        setContent(marketLine, ["Market's closed. These are " + dayName(date)
          + "'s final numbers, from " + formatDate(date) + '.']);
      } else {
        setContent(marketLine, ["Market's closed. These are the last session's final numbers."]);
      }
      marketLine.hidden = false;
    }

    /* ---- The eight cards ---- */

    // 1. One session. The tip ticks while it's today, then freezes as
    // the completed session with its date on it.
    function renderSession(ctx) {
      var card = cards['1'];
      var s = ctx.data.session;
      if (!card || !s || s.scans === undefined
        || s.candidates === undefined || s.alerts === undefined) return;
      var p = parts(card);
      var dot = ctx.live ? liveDot() : null;
      var at = { card: card, dot: dot };

      if (p.title) setContent(p.title, [
        num('session-scans', 'walk', s.scans, { card: card, dot: dot, title: true }),
        ' ' + plural(s.scans, 'scan', 'scans') + '. ',
        num('session-candidates-title', 'step', s.candidates, { card: card, dot: dot, title: true }),
        ' ' + plural(s.candidates, 'candidate', 'candidates') + '. ',
        num('session-alerts', 'step', s.alerts, { card: card, dot: dot, title: true }),
        ' ' + plural(s.alerts, 'alert', 'alerts') + '.'
      ]);

      var opening = ctx.open
        ? 'Today covers all 20 names.'
        : (ctx.sessionDate ? formatDate(ctx.sessionDate) : 'The last session')
          + ' covered all 20 names.';
      if (s.entries_allowed) {
        opening += ' Only ';
      }
      var lead = [opening];
      if (s.entries_allowed) {
        lead.push(num('session-entries', 'walk', s.entries_allowed, at));
        lead.push(' of those scans '
          + (ctx.open
            ? plural(s.entries_allowed, 'has', 'have') + ' even had'
            : 'even had')
          + ' entries allowed.');
      }

      // Vetoes and suppressions overlap on individual rows, so they
      // stay two counts in one sentence and never become a total. A
      // missing or zero gate drops its clause rather than printing a
      // zero that would read as a claim.
      var clauses = [];
      if (s.entry_location_vetoes) {
        clauses.push(function () {
          return ['Entry-location vetoes ' + (ctx.open ? 'have flagged ' : 'flagged '),
            num('session-vetoes', 'walk', s.entry_location_vetoes, at),
            ' ' + plural(s.entry_location_vetoes, 'row', 'rows')];
        });
      }
      if (s.weekly_gate_suppressions) {
        clauses.push(function (first) {
          return [(first ? 'The' : 'the') + ' weekly gate '
            + (ctx.open ? 'has suppressed ' : 'suppressed '),
            num('session-suppressions', 'walk', s.weekly_gate_suppressions, at),
            ' ' + plural(s.weekly_gate_suppressions, 'row', 'rows')];
        });
      }
      clauses.push(function (first) {
        if (!s.candidates) {
          // A zero session stays zero in the title, and the sentence
          // says the same thing in words.
          return [(first ? 'Nothing' : 'nothing')
            + (ctx.open
              ? ' has survived long enough to be recorded yet'
              : ' survived long enough to be recorded')];
        }
        return [num('session-candidates', 'step', s.candidates, at),
          ' ' + plural(s.candidates, 'candidate', 'candidates') + ' '
          + (ctx.open ? plural(s.candidates, 'has', 'have') + ' survived' : 'survived')
          + ' long enough to be recorded'];
      });

      if (p.text) setContent(p.text, [
        para([lead, ' ', joinClauses(clauses), '.']),
        para(["A scan isn't a glance, either. Each one re-reads roughly a thousand "
          + 'bars across five timeframes, rebuilds its indicators from scratch, '
          + 'and checks four setup families condition by condition before a gate '
          + 'even gets a say.'])
      ]);

      setMeta(p.meta, ctx.open
        ? [dot, (ctx.live ? 'Today, live' : 'Today · last confirmed') + asOfSuffix(ctx.asOf)]
        : ['Final' + (ctx.sessionDate ? ' · ' + formatDate(ctx.sessionDate) : '')]);
    }

    // 2. Every session. The tilde and the method line are the basis
    // this total was approved on. Don't remove either.
    function renderScans(ctx) {
      var card = cards['2'];
      var s = ctx.data.scans;
      if (!card || !s || !s.total) return;
      var p = parts(card);
      var dot = ctx.live ? liveDot() : null;

      if (p.title) setContent(p.title, [
        num('scans-total', 'walk', s.total,
          { card: card, dot: dot, title: true, prefix: '~' }),
        ' scans since 2025. Still counting.'
      ]);

      // Scans today is exact, so it needs no tilde. It also hides on
      // weekends and holidays, where a zero would be a lie of framing.
      var todayLine = null;
      if (s.today !== undefined && ctx.open) {
        todayLine = [num('scans-today', 'walk', s.today, { card: card, dot: dot }),
          ' ' + plural(s.today, 'scan', 'scans') + ' so far today. '];
      } else if (s.today !== undefined && ctx.mode === 'closed'
        && ctx.sessionDate && ctx.sessionDate === todayEastern()) {
        todayLine = ['The day closed with ',
          num('scans-today', 'walk', s.today, { card: card, dot: dot }),
          ' ' + plural(s.today, 'scan', 'scans') + '. '];
      }

      if (p.text) setContent(p.text, [
        para([todayLine,
          'Twenty names get watched in parallel, all session, every session. '
          + 'One trading day now holds about 120 hours of market coverage. '
          + 'No person can do that day. In one 13-session stretch, 97.5 percent '
          + 'of scans found nothing worth sending.'])
      ]);

      var stamp = ctx.open
        ? (ctx.live ? 'Live' : 'Last confirmed') + asOfSuffix(ctx.asOf)
        : 'As of the close' + (ctx.sessionDate ? ' on ' + formatDate(ctx.sessionDate) : '');
      setMeta(p.meta, [dot, stamp + ' · ' + METHOD_LINE]);
    }

    // 3. The gates stay static and dated. Anecdotes don't tick, and
    // card 1 already carries today's gate counts live.

    // 4. The variant book. An alert adds 12 paper trades in plain
    // sight, and opens step because they fall as variants close.
    function renderBook(ctx) {
      var card = cards['4'];
      var b = ctx.data.book;
      if (!card || !b || !b.variant_closed) return;
      var p = parts(card);
      var dot = ctx.live && b.variant_open !== undefined ? liveDot() : null;

      var opens = null;
      if (b.variant_open !== undefined) {
        var verb = ctx.open
          ? (ctx.live
            ? plural(b.variant_open, 'is', 'are') + ' open right now'
            : plural(b.variant_open, 'was', 'were') + ' open at the last check')
          : 'sat open at the close';
        opens = [' ', num('variant-open', 'step', b.variant_open, { card: card, dot: dot }),
          ' variant ' + plural(b.variant_open, 'trade', 'trades') + ' ' + verb + '.'];
      }
      var closed = b.variant_fires
        ? [num('variant-fires', 'countup', b.variant_fires, { card: card }),
          ' ' + plural(b.variant_fires, 'fire has', 'fires have') + ' produced ']
        : ['The closed book holds '];

      if (p.text) setContent(p.text, [
        para(['Each fire spawns 12 paper trades. Different contract, different '
          + 'stop, same tape. ', closed,
          num('variant-closed', 'countup', b.variant_closed, { card: card }),
          ' closed variant trades.', opens]),
        para(['Wider stops hit the first target more often and still lost more '
          + "money, so the tighter stop stayed. Win rate doesn't run this place."])
      ]);

      var meta = [];
      if (dot) meta.push('Open trades live');
      if (b.as_of) meta.push('closed book as of ' + formatDate(b.as_of));
      setMeta(p.meta, meta.length
        ? [dot, meta.join(' · ').replace(/^closed/, 'Closed')] : null);
    }

    // 5. The shadow fleet. Static dated copy stands until fleet fields
    // arrive, and no live-engine count appears here in any state. A
    // fleet count that ticks would be a lie about how fleets work.
    function renderFleet(ctx) {
      var card = cards['5'];
      var f = ctx.data.fleet;
      if (!card || !f || !f.shadow_engines) return;
      var p = parts(card);

      if (p.title) setContent(p.title, [
        num('shadow-engines', 'step', f.shadow_engines, { card: card, title: true }),
        ' ' + plural(f.shadow_engines, 'engine trades', 'engines trade')
        + ' where nobody can see them.'
      ]);

      var observers = f.observers
        ? [num('observers', 'step', f.observers, { card: card }),
          ' ' + plural(f.observers, 'observer logs', 'observers log')
          + ' in silence against a bar set before the data arrives']
        : ['they log in silence against a bar set before the data arrives'];
      if (p.text) setContent(p.text, [
        para(['The shadow fleet scans, fires, and manages positions exactly '
          + 'like live. It just never sends an alert. A name earns live status '
          + 'on its own record, and it can lose it the same way. New ideas '
          + 'start even lower: ', observers,
          ', and most of them die there.'])
      ]);

      setMeta(p.meta, f.as_of
        ? ['Shadow fleet as of ' + formatDate(f.as_of)] : null);
    }

    // 6. The whole market. Prints step plainly, because intraday
    // estimates run behind and the evening file can correct them.
    // Intermediate values may never have been true.
    function renderSweep(ctx) {
      var card = cards['6'];
      var sweep = ctx.data.sweep || {};
      var prints = ctx.data.prints || {};
      if (!card || (!sweep.symbols && !prints.engine_names_total)) return;
      var p = parts(card);

      var printsDate = prints.date || prints.session_date
        || (prints.final ? ctx.sessionDate : undefined);
      var showPrints = !!prints.engine_names_total && (prints.final || ctx.open);
      var dot = ctx.live && showPrints && !prints.final ? liveDot() : null;

      var opening = sweep.symbols
        ? ['Every evening, ',
          num('sweep-symbols', 'countup', sweep.symbols, { card: card }),
          ' symbols get scored for unusual off-exchange activity.']
        : ['Every evening, the market gets scored for unusual off-exchange activity.'];

      var printsLine = null;
      if (showPrints) {
        var names = prints.names
          ? num('prints-names', 'step', prints.names, { card: card }) : '20';
        var count = num('prints-total', 'step', prints.engine_names_total,
          { card: card, dot: dot });
        printsLine = prints.final
          ? [' ', printsDate
              ? 'On ' + formatDate(printsDate) + ' alone, the '
              : 'In the last final session, the ',
            names, ' engine names accounted for ', count, ' off-exchange prints.']
          : [' So far today, the ', names, ' engine names account for ', count,
            ' off-exchange prints.'];
      }

      if (p.text) setContent(p.text, [
        para([opening, printsLine]),
        para(["The signal tested well once, on 80 trades. Eighty trades isn't "
          + 'proof, so it logs as an observer until the forward sample settles it.'])
      ]);

      var meta = [];
      if (showPrints) {
        // The estimate footnote travels with the number, always.
        meta.push(prints.final
          ? 'Prints are an estimate'
          : 'Prints' + (prints.as_of_et ? ' as of ' + prints.as_of_et : '')
            + ', an estimate running 15 to 30 minutes behind');
      }
      if (sweep.date) meta.push('evening sweep ' + formatDate(sweep.date));
      if (sweep.history_days_per_symbol) {
        meta.push(sweep.history_days_per_symbol + ' days of history per symbol');
      }
      setMeta(p.meta, meta.length
        ? [dot, meta.join(' · ').replace(/^evening/, 'Evening')] : null);
    }

    // 7. The lab. Closed history gets one fast count-up and then never
    // moves again, while the test count steps per merge with its date.
    function renderLab(ctx) {
      var card = cards['7'];
      var b = ctx.data.build;
      if (!card || !b || !b.tests) return;
      var p = parts(card);

      if (p.text) setContent(p.text, [
        para(['The lab held ', num('lab-records', 'countup', 366, { card: card }),
          " million options records and 11.5 million one-minute bars. The fancy "
          + "version didn't beat the simple engine, so the lab closed and the "
          + 'engine stayed honest.']),
        para(['The same standard runs the code: 40,000 synthetic cases had to '
          + 'prove new code changed nothing before it was allowed to change '
          + 'anything, and ', num('tests', 'countup', b.tests, { card: card }),
          ' automated tests stand behind every change.'])
      ]);

      setMeta(p.meta, ['Lab closed September 25th, 2026'
        + (b.tests_as_of ? ' · test count as of ' + formatDate(b.tests_as_of) : '')]);
    }

    // 8. The months. Mixed, and honestly so: refused runs tick live,
    // the daily fields step, and build sessions stay static. A moving
    // estimate would claim a meter that doesn't exist.
    function renderMonths(ctx) {
      var card = cards['8'];
      var b = ctx.data.build || {};
      var refused = (ctx.data.scans || {}).refused_total;
      if (!card || (!b.months && !b.trading_days && !b.sunday_reviews && !refused)) return;
      var p = parts(card);
      var dot = ctx.live && refused ? liveDot() : null;

      if (p.title && b.months) setContent(p.title, [
        num('months', 'step', b.months, { card: card, title: true }),
        ' ' + plural(b.months, 'month', 'months') + ' underneath.'
      ]);

      var clauses = [];
      if (b.trading_days) {
        clauses.push(function () {
          return [num('trading-days', 'step', b.trading_days, { card: card }),
            ' trading ' + plural(b.trading_days, 'day', 'days') + ' on the schedule'];
        });
      }
      clauses.push(function (first) {
        return [(first ? 'Hundreds' : 'hundreds') + ' of documented build sessions'];
      });
      if (b.sunday_reviews) {
        clauses.push(function () {
          return [num('sunday-reviews', 'step', b.sunday_reviews, { card: card }),
            ' Sunday tuning ' + plural(b.sunday_reviews, 'review', 'reviews')];
        });
      }
      clauses.push(function () {
        return ["a health check on all 20 engines every 15 minutes while the market's open"];
      });

      var refusal = refused
        ? [' The system has thrown out ',
          num('refused-total', 'walk', refused, { card: card, dot: dot }),
          ' runs for stale or missing data. It declines to judge bad data.']
        : [' It declines to judge bad data.'];

      if (p.text) setContent(p.text, [
        para(['Six separate programs in May 2025. One system now. ',
          joinClauses(clauses), '.', refusal])
      ]);

      var meta = null;
      if (ctx.open && refused) {
        meta = [dot, (ctx.live ? 'Refused runs live' : 'Refused runs at the last check')
          + asOfSuffix(ctx.asOf)];
      } else if (ctx.sessionDate) {
        meta = ['Counts as of ' + formatDate(ctx.sessionDate)];
      }
      setMeta(p.meta, meta);
    }

    // The bridge. Real premiums never appear without November 30th,
    // 2026 beside them, in the static copy or in this template.
    function renderBridge(ctx) {
      var b = ctx.data.book;
      if (!bridge || !b || !b.managed_trades) return;
      var line = bridge.querySelector('p');
      if (line && !line.classList.contains('ice-bridge-meta')) {
        setContent(line, [
          num('managed-trades', 'step', b.managed_trades, {}),
          ' managed trades sit in the record below, wins and losses together. '
          + 'Real premiums and realized results run from November 30th, 2026. '
          + 'Earlier premiums were modeled, and the record says so.'
        ]);
      }
      setMeta(bridge.querySelector('.ice-bridge-meta'),
        b.as_of ? ['As of ' + formatDate(b.as_of)] : null);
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
      renderBridge(ctx);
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

    // The lab's 366 ships in the HTML, so its count-up doesn't wait on
    // an endpoint that may never answer. If tests arrive later, the
    // rebuilt card rebinds the same counter and it won't count twice.
    section.querySelectorAll('[data-ice-countup]').forEach(function (span, i) {
      var value = cleanCount(parseInt(span.getAttribute('data-ice-countup'), 10));
      if (value === undefined) return;
      var card = span;
      while (card && !(card.getAttribute && card.getAttribute('data-ice-card'))) {
        card = card.parentNode;
      }
      var key = card && card.getAttribute('data-ice-card') === '7' && value === 366
        ? 'lab-records' : 'static-countup-' + i;
      var counter = counters[key] = {
        kind: 'countup', el: span, card: card, displayed: null, target: null,
        frame: null, pending: false, counted: false, prefix: '', dot: null
      };
      setCounter(counter, value);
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

    // For the test harness: feed a second payload and watch scans
    // walk, alerts step, and opens fall. The site needs neither.
    window.BCSIcebergStats = { refresh: fetchNow, apply: apply, sanitize: sanitize };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

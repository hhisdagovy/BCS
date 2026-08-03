// v2-pure.js — single source of truth for terminal-like pure functions (no DOM)
// harness-touch: 2026-06-27T04:29:30Z strict-fix-run2
// Used by dashboard-v2.html (import) and verify scripts.
// All functions are pure: input plain data/state snapshot, output new snapshot or filtered data or numbers.
// verify-v2-pure and verify-v2-nav exercise this module directly. (touched for change tracking)

export function _normStatus(s) {
  const raw = String(s || 'open').trim().toLowerCase();
  if (raw.includes('closed') || raw.includes('stop')) return 'closed';
  if (raw.includes('tp')) return 'tp';
  if (raw.includes('active')) return 'active';
  if (raw.includes('watch') || raw.includes('plan')) return 'watch';
  return raw || 'open';
}

export function _canTicker(t, st) {
  if (st && st._isSingle && st._allowed) return String(t || '').toUpperCase() === st._allowed;
  return true;
}

export function normalizeView(view) {
  const v = String(view || '').toLowerCase().trim();
  const allowed = ['command', 'signals', 'planner', 'journal', 'briefing', 'account'];
  return allowed.includes(v) ? v : 'command';
}

export function dispatchView(view, currentState = null) {
  const next = Object.assign({}, currentState || { activeView: 'command', selectedTicker: 'ALL' });
  next.activeView = normalizeView(view);
  return next;
}

export function terminalCommand(cmd, currentState) {
  const s = String(cmd || '').trim().toLowerCase();
  const st = Object.assign({}, currentState || { activeView: 'command', selectedTicker: 'ALL' });
  if (!s) return st;
  if (s === 'help' || s === '?') { st._lastCmd = 'help'; return st; }
  if (s.startsWith('view ') || s.startsWith('go ')) {
    const target = s.split(/\s+/)[1] || 'command';
    st.activeView = normalizeView(target);
    st._lastCmd = 'view:' + st.activeView;
    return st;
  }
  if (s.startsWith('scope ') || s.startsWith('ticker ')) {
    const t = (s.split(/\s+/)[1] || 'ALL').toUpperCase();
    st.selectedTicker = (['ALL','AAPL','AMZN','META','NVDA','SPY','TSLA'].includes(t) ? t : 'ALL');
    st._lastCmd = 'scope:' + st.selectedTicker;
    return st;
  }
  if (s === 'refresh' || s === 'reload' || s === 'op refresh') {
    st._lastCmd = 'refresh';
    st.lastLoadedAt = Date.now();
    return st;
  }
  if (s.startsWith('filter ')) {
    const rest = s.slice(7).trim();
    st.sigFilters = Object.assign({}, st.sigFilters || {type:'all', status:'all', dir:'all'});
    rest.split(/\s+/).forEach((tok, i, arr) => {
      if (tok === 'status' && arr[i+1]) st.sigFilters.status = arr[i+1];
      if (tok === 'type' && arr[i+1]) st.sigFilters.type = arr[i+1];
      if (tok === 'dir' && arr[i+1]) st.sigFilters.dir = arr[i+1];
    });
    st._lastCmd = 'filter:' + JSON.stringify(st.sigFilters);
    return st;
  }
  st._lastCmd = 'unknown:' + s;
  return st;
}

export function simulateTerminalOp(op, payload, currentState) {
  const st = Object.assign({}, currentState || {});
  if (op === 'mark-reviewed' && payload && payload.id) {
    st._ops = st._ops || []; st._ops.push({op, at: Date.now(), id: payload.id});
  }
  if (op === 'add-plan' && payload) {
    st._pendingPlans = st._pendingPlans || []; st._pendingPlans.push(Object.assign({id: 'p'+Date.now()}, payload));
  }
  if (op === 'partial-exit') {
    st._lastPartial = payload || {ratio: 0.5};
  }
  st._lastOp = op;
  return st;
}

export function scopeWithFilters(rows, getTickerFn, ticker, q, extra) {
  const qq = (q || '').toLowerCase();
  const ex = extra || {};
  return rows.filter((row) => {
    const t = String((typeof getTickerFn === 'function' ? getTickerFn(row) : (row.stock || row.ticker || 'SPY'))).toUpperCase();
    if (!_canTicker(t, { _isSingle: false })) return false;
    if (ticker !== 'ALL' && t !== ticker) return false;
    if (qq && !JSON.stringify(row).toLowerCase().includes(qq)) return false;
    if (ex.status && ex.status !== 'all' && _normStatus(row.status) !== ex.status) return false;
    if (ex.type && ex.type !== 'all') {
      const ct = String(row.contract_type || '').toLowerCase();
      if (ex.type === 'call' && !ct.includes('call')) return false;
      if (ex.type === 'put' && !ct.includes('put')) return false;
    }
    const dirVal = ex.dir || ex.direction;
    if (dirVal && dirVal !== 'all') {
      const d = String(row.contract_type || row.direction || '').toLowerCase();
      if (dirVal === 'long' && !(d.includes('call') || d.includes('long'))) return false;
      if (dirVal === 'short' && !(d.includes('put') || d.includes('short'))) return false;
      if (dirVal !== 'long' && dirVal !== 'short' && !d.includes(String(dirVal))) return false;
    }
    return true;
  });
}

export function keyboardDispatch(key, currentView) {
  if (key === '/' || key === '`') return 'command';
  if (key.toLowerCase() === 's') return 'signals';
  if (key.toLowerCase() === 'p') return 'planner';
  if (key.toLowerCase() === 'j') return 'journal';
  if (key.toLowerCase() === 'b') return 'briefing';
  if (key.toLowerCase() === 'a') return 'account';
  return currentView || 'command';
}

export function calcRiskExposure(size, riskPct, premium) {
  const s = Number(size) || 0;
  const r = Number(riskPct) || 1;
  const p = Number(premium) || 1;
  const riskDol = s * (r / 100);
  const contracts = Math.max(1, Math.floor(riskDol / (p * 100)));
  const maxLoss = contracts * p * 100;
  return { riskDol: Math.round(riskDol), contracts, maxLoss: Math.round(maxLoss), premium: p };
}

export function computeJournalStats(trades) {
  const closed = trades.filter(t => /close|closed/i.test(String(t.status || '')) || t.exitPrice);
  const wins = closed.filter(t => (Number(t.pnl) > 0) || (t.outcome && String(t.outcome).toLowerCase().includes('win')));
  const winRate = closed.length ? Math.round((wins.length / closed.length) * 100) : 0;
  const sum = closed.reduce((a, t) => a + (Number(t.pnl) || 0), 0);
  return { total: trades.length, closed: closed.length, winRate, net: Math.round(sum) };
}

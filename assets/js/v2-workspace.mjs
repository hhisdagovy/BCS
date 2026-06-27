/**
 * Shared Intelligence Deck workspace persistence.
 * Mirrors trade-planner.html + trading-journal.html Supabase upsert patterns.
 */

const PLANS_KEY = 'bcs_trade_plans';
const TRADES_KEY = 'bluechip_trades';
const PENDING_JOURNAL_KEY = 'bcs_pending_journal_trade';

export function readJsonArray(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

export async function loadMemberWorkspace(supabase, userId) {
  let plans = readJsonArray(PLANS_KEY);
  let trades = readJsonArray(TRADES_KEY);

  if (!userId) return { plans, trades };

  try {
    const { data, error } = await supabase
      .from('bcs_member_app_state')
      .select('trade_plans, journal_trades')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;

    if (Array.isArray(data?.trade_plans) && data.trade_plans.length) {
      plans = data.trade_plans;
      localStorage.setItem(PLANS_KEY, JSON.stringify(plans));
    } else if (plans.length) {
      await savePlans(supabase, userId, plans);
    }

    if (Array.isArray(data?.journal_trades) && data.journal_trades.length) {
      trades = data.journal_trades;
      localStorage.setItem(TRADES_KEY, JSON.stringify(trades));
    } else {
      const localTrades = readJsonArray(TRADES_KEY);
      if (localTrades.length) {
        trades = localTrades;
        await saveTrades(supabase, userId, trades);
        localStorage.removeItem(TRADES_KEY);
      }
    }
  } catch (err) {
    console.warn('[V2 workspace] load fallback:', err?.message || err);
    plans = readJsonArray(PLANS_KEY);
    trades = readJsonArray(TRADES_KEY);
  }

  return { plans, trades };
}

export async function savePlans(supabase, userId, plans) {
  const list = Array.isArray(plans) ? plans : [];
  localStorage.setItem(PLANS_KEY, JSON.stringify(list));
  if (!userId) return { ok: true, localOnly: true };
  try {
    const { error } = await supabase.from('bcs_member_app_state').upsert(
      {
        user_id: userId,
        trade_plans: list,
        trade_plans_updated: new Date().toISOString(),
        updated_at: new Date().toISOString()
      },
      { onConflict: 'user_id' }
    );
    if (error) throw error;
    return { ok: true };
  } catch (err) {
    console.error('[V2 workspace] savePlans:', err);
    return { ok: false, error: err };
  }
}

export async function saveTrades(supabase, userId, trades) {
  const list = Array.isArray(trades) ? trades : [];
  localStorage.setItem(TRADES_KEY, JSON.stringify(list));
  if (!userId) return { ok: true, localOnly: true };
  try {
    const { error } = await supabase.from('bcs_member_app_state').upsert(
      {
        user_id: userId,
        journal_trades: list,
        journal_last_updated: new Date().toISOString(),
        updated_at: new Date().toISOString()
      },
      { onConflict: 'user_id' }
    );
    if (error) throw error;
    return { ok: true };
  } catch (err) {
    console.error('[V2 workspace] saveTrades:', err);
    return { ok: false, error: err };
  }
}

export function setPendingJournalTrade(payload) {
  try {
    localStorage.setItem(PENDING_JOURNAL_KEY, JSON.stringify(payload));
    return true;
  } catch (_) {
    return false;
  }
}

export function getPendingJournalTrade() {
  try {
    const raw = localStorage.getItem(PENDING_JOURNAL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function clearPendingJournalTrade() {
  try {
    localStorage.removeItem(PENDING_JOURNAL_KEY);
  } catch (_) {}
}

export async function invokeMember(supabase, action, payload = {}) {
  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || !sessionData?.session) throw new Error('No session');
  const { data, error } = await supabase.functions.invoke('member-onboarding', {
    headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    body: { action, ...payload }
  });
  if (error) throw error;
  if (data && typeof data === 'object' && 'state' in data) return data.state;
  if (data && typeof data === 'object' && 'data' in data) return data.data;
  return data;
}

export async function loadBriefings(supabase) {
  const { data, error } = await supabase
    .from('editorial_briefings')
    .select('slug, edition, issue_no, title, dek, tickers, read_minutes, published_at')
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .limit(40);
  if (error) throw error;
  return data || [];
}

export async function loadSiteAnnouncement(supabase) {
  try {
    const { data, error } = await supabase
      .from('bcs_site_documents')
      .select('content, updated_at')
      .eq('id', 'site')
      .maybeSingle();
    if (error) throw error;
    const doc = data?.content;
    if (!doc || typeof doc !== 'object') return null;
    const msg = doc.announcement || doc.banner || doc.message;
    return msg ? String(msg).trim() : null;
  } catch (_) {
    return null;
  }
}

const SIGNAL_PAGE_SIZE = 50;

export async function fetchSignalsPage(supabase, { cursor, allowedTicker, limit = SIGNAL_PAGE_SIZE } = {}) {
  let q = supabase
    .from('bcs_signals')
    .select('*')
    .order('timestamp', { ascending: false })
    .limit(limit);
  if (allowedTicker) q = q.eq('stock', allowedTicker);
  if (cursor) q = q.lt('timestamp', cursor);
  const { data, error } = await q;
  if (error) throw error;
  const rows = Array.isArray(data) ? data : [];
  return {
    rows,
    hasMore: rows.length === limit,
    cursor: rows.length ? rows[rows.length - 1].timestamp : cursor || null
  };
}

export async function fetchSignalStats(supabase, allowedTicker) {
  let q = supabase
    .from('bcs_signals')
    .select('stock, contract_type, status, exit_reason, timestamp')
    .order('timestamp', { ascending: false })
    .limit(500);
  if (allowedTicker) q = q.eq('stock', allowedTicker);
  const { data, error } = await q;
  if (error) throw error;
  const rows = data || [];
  const closed = rows.filter((r) => {
    const s = String(r.status || '').toLowerCase();
    return s.includes('closed') || s.includes('stop') || s.includes('tp');
  });
  const wins = closed.filter((r) => {
    const er = String(r.exit_reason || '').toLowerCase();
    return er.includes('tp') || er.includes('target');
  });
  return {
    total: rows.length,
    closed: closed.length,
    open: rows.length - closed.length,
    winRate: closed.length ? Math.round((wins.length / closed.length) * 100) : 0
  };
}

export { SIGNAL_PAGE_SIZE };
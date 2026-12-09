"""Signal ingest, history, and Telegram webhook routes."""

import json
import os
import re
import uuid
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from flask import jsonify, request

from app_state import state
from routes.auth import admin_required
from engine_weather import build_weather_report

app = state.app

# The Moomoo collector sweeps all 20 symbols every 5 minutes and writes
# one JSONL file per symbol. The Flask process runs as opc and the store
# lives under /root, so the service account needs read+execute on that
# path at deploy time (see the PR body for the exact commands). The dir
# is overridable for tests.
QUOTE_STORE_DIR = os.environ.get(
    'QUOTE_STORE_DIR',
    '/root/variant-tools/screeners/market_data/quote_store',
)
QUOTE_SYMBOL_RE = re.compile(r'^[A-Z]{1,5}$')
QUOTE_EXPIRY_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')


UUID_RE = re.compile(
    r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
    re.IGNORECASE,
)

def _upsert_signal_to_supabase(external_id, stock, price, vwap, mfi, contract_type,
                               strike_price, premium, expiration, volume,
                               signal_title=None, play=None,
                               premium_source=None, premium_origin=None):
    """Insert into public.bcs_signals (service role bypasses RLS). Raises on failure.

    premium_source is the quoting method (midpoint / bs_model / lastPrice);
    premium_origin is the data source (moomoo_live / moomoo_store / yahoo).
    Both are stored as the entry provenance (entry_premium_source /
    entry_premium_origin) so a close can later tell whether the entry leg
    was real or modeled. Absent keys are left null."""
    if not state.supabase:
        raise RuntimeError('Supabase not configured — cannot write signals')
    payload = {
        'stock': stock,
        'contract_type': contract_type,
        'price': float(price) if price is not None else None,
        'premium': float(premium) if premium is not None else None,
        'strike': float(strike_price) if strike_price is not None else None,
        'expiration': str(expiration) if expiration else None,
        'vwap': float(vwap) if vwap is not None else None,
        'mfi': float(mfi) if mfi is not None else None,
        'volume': int(volume or 0),
        'timestamp': datetime.now(timezone.utc).isoformat(),
        'external_id': external_id,
        'signal_title': signal_title,
        'status': 'Open',
        'tp1_at': None, 'tp1_price': None,
        'tp2_at': None, 'tp2_price': None,
        'exit_reason': None, 'exit_price': None, 'closed_at': None,
        'play_entry': None, 'play_tp1': None, 'play_tp2': None,
        'play_tp3': None, 'play_stop': None, 'play_logged_at': None,
        'entry_premium_source': premium_source,
        'entry_premium_origin': premium_origin,
    }
    # Planned play snapshot for trade replay: the original levels as they were
    # at signal time (underlying prices from the engine's build_tp_levels).
    # tp1_price/tp2_price stay reserved for ACTUAL touch prices.
    if play:
        try:
            payload['play_entry'] = _play_num(play.get('entry'))
            payload['play_tp1'] = _play_num(play.get('tp1'))
            payload['play_tp2'] = _play_num(play.get('tp2'))
            payload['play_tp3'] = _play_num(play.get('tp3'))
            payload['play_stop'] = _play_num(play.get('stop'))
            payload['play_logged_at'] = datetime.now(timezone.utc).isoformat()
        except (TypeError, ValueError, AttributeError):
            app.logger.warning('[BCS] Ignoring malformed play snapshot on signal insert')
    try:
        state.supabase.table('bcs_signals').upsert(payload, on_conflict='external_id').execute()
    except Exception as exc:
        app.logger.error(f'[BCS] Supabase signal upsert failed: {exc}')
        raise


def _play_num(value):
    """Coerce a play-snapshot level to float, or None when absent."""
    if value is None or value == '':
        return None
    return float(value)


def _stock_from_channel_title(title):
    """Extract stock ticker from a Telegram channel title like 'TSLA | BCS'."""
    if not title:
        return None
    m = re.search(r'^([A-Z]{1,6})\s*[|\u2502]', title)
    return m.group(1).upper() if m else None


def _parse_entry_v2_format(text, channel_stock=None):
    """
    Parse the redesigned entry alert format (2026-10-12), e.g.:
        <b>❇️ CALL REVERSAL ❇️</b>
        Stock Price: $382.21
        Strike: $380
        Exp: Oct 16
        Premium: $6.92
        Blue Chip Signals
    The header carries direction but no ticker; stock comes from the
    Telegram channel title when absent from the text.
    Returns a dict ready to insert, or None.
    """
    try:
        clean = re.sub(r'<[^>]+>', '', text or '')
        lines = [l.strip() for l in clean.strip().splitlines() if l.strip()]
        if not lines:
            return None
        header = lines[0]
        # New header has no ticker: "❇️ CALL REVERSAL ❇️"
        h_m = re.search(r'[\u2747\u2666]️?\s*(CALL|PUT)\s+(.+?)\s*[\u2747\u2666]️?', header, re.IGNORECASE)
        if not h_m:
            return None
        direction = h_m.group(1).capitalize()
        strategy = h_m.group(2).strip().title()
        # Ticker priority: in-text Stock: line > old PR#95 headers > channel title
        s_m = re.search(r'^Stock:\s*([A-Z]{1,6})\s*$', clean, re.IGNORECASE | re.MULTILINE)
        t_m = re.search(r'[\u2747\u2666]️?\s*([A-Z]{1,6})\s+(CALL|PUT)', header, re.IGNORECASE)
        stock = s_m.group(1).upper() if s_m else (t_m.group(1).upper() if t_m else channel_stock)
        if not stock:
            return None
        sp_m = re.search(r'Stock Price:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        strike_m = re.search(r'Strike:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        exp_m = re.search(r'Exp:\s*([A-Za-z]{3})\s+(\d{1,2})', clean, re.IGNORECASE)
        prem_m = re.search(r'Premium:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        if not (sp_m and strike_m and exp_m and prem_m):
            return None
        mon_str = exp_m.group(1).capitalize()
        day = int(exp_m.group(2))
        year = datetime.now().year
        try:
            exp_date = datetime.strptime(f'{mon_str} {day} {year}', '%b %d %Y')
        except ValueError:
            return None
        return {
            'stock':         stock,
            'price':         float(sp_m.group(1)),
            'vwap':          None,
            'mfi':           None,
            'contract_type': direction,
            'strike_price':  float(strike_m.group(1)),
            'premium':       float(prem_m.group(1)),
            'expiration':    exp_date.strftime('%Y-%m-%d'),
            'volume':        0,
            'signal_title':  f'{direction} {strategy}',
        }
    except Exception:
        return None


def _parse_tp_v2_format(text, channel_stock=None):
    """
    Parse the redesigned TP alert format (2026-10-12), e.g.:
        🎯 TP1 HIT | (+12.6%) 🎯
        Stock Price: $385.10
        Strike: $380
        Exp: Oct 16
        Premium: $7.79
    Returns {stock, strike, tp_level, premium_pct, premium} or None.
    contract_type is resolved from the open signal by the caller.
    """
    try:
        clean = re.sub(r'<[^>]+>', '', text or '')
        # TP3 closes also contain "TP3 HIT" but have POSITION CLOSED; exclude them
        if 'POSITION CLOSED' in clean.upper():
            return None
        tp_m = re.search(r'TP([123])\s+HIT', clean, re.IGNORECASE)
        if not tp_m:
            return None
        strike_m = re.search(r'Strike:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        if not strike_m:
            return None
        s_m = re.search(r'^Stock:\s*([A-Z]{1,6})\s*$', clean, re.IGNORECASE | re.MULTILINE)
        t_m = re.search(r'([A-Z]{2,6})\s+\$[\d.]+\s+(CALL|PUT)', clean, re.IGNORECASE)
        stock = s_m.group(1).upper() if s_m else (t_m.group(1).upper() if t_m else channel_stock)
        if not stock:
            return None
        pct_m = re.search(r'\(([+-]?[\d.]+)%\)', clean)
        prem_m = re.search(r'Premium:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        return {
            'stock':       stock,
            'strike':      float(strike_m.group(1)),
            'tp_level':    f'TP{tp_m.group(1)}',
            'premium_pct': float(pct_m.group(1)) if pct_m else None,
            'premium':     float(prem_m.group(1)) if prem_m else None,
        }
    except Exception:
        return None


def _parse_close_v2_format(text, channel_stock=None):
    """
    Parse the redesigned close alert formats (2026-10-12), e.g.:
        <b>💸 POSITION CLOSED 💸</b> / <b>🎯 TP3 HIT | (+37.3%) 🎯</b> → TP3 Final Target
        <b>❗️POSITION CLOSED❗️</b> / <b>🚨 INITIAL STOP | (-35.2%) 🚨</b> → Initial Stop Hit
    Returns {stock, strike, reason, exit_price, exit_premium, premium_pct} or None.
    contract_type is resolved from the open signal by the caller.
    """
    try:
        clean = re.sub(r'<[^>]+>', '', text or '')
        if 'POSITION CLOSED' not in clean.upper():
            return None
        reason = None
        upper = clean.upper()
        if 'TP3 HIT' in upper:
            reason = 'TP3 Final Target'
        elif 'TRAILING STOP' in upper:
            reason = 'Trailing Stop Hit'
        elif 'INITIAL STOP' in upper or 'STOPPED OUT' in upper:
            reason = 'Initial Stop Hit'
        elif 'END OF DAY' in upper:
            reason = 'END OF DAY'
        if not reason:
            return None
        strike_m = re.search(r'Strike:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        if not strike_m:
            return None
        s_m = re.search(r'^Stock:\s*([A-Z]{1,6})\s*$', clean, re.IGNORECASE | re.MULTILINE)
        t_m = re.search(r'([A-Z]{2,6})\s+\$[\d.]+\s+(CALL|PUT)', clean, re.IGNORECASE)
        stock = s_m.group(1).upper() if s_m else (t_m.group(1).upper() if t_m else channel_stock)
        if not stock:
            return None
        sp_m = re.search(r'Stock Price:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        prem_m = re.search(r'Premium:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        pct_m = re.search(r'\(([+-]?[\d.]+)%\)', clean)
        return {
            'stock':        stock,
            'strike':       float(strike_m.group(1)),
            'reason':       reason,
            'exit_price':   float(sp_m.group(1)) if sp_m else None,
            'exit_premium': float(prem_m.group(1)) if prem_m else None,
            'premium_pct':  float(pct_m.group(1)) if pct_m else None,
        }
    except Exception:
        return None


def insert_signal(stock, price, vwap, mfi, contract_type, strike_price, premium, expiration,
                  volume=0, signal_title=None, play=None,
                  premium_source=None, premium_origin=None):
    """Write one signal to Supabase bcs_signals. Returns external_id (UUID string)."""
    external_id = str(uuid.uuid4())
    _upsert_signal_to_supabase(
        external_id, stock, price, vwap, mfi, contract_type,
        strike_price, premium, expiration, volume,
        signal_title=signal_title,
        play=play,
        premium_source=premium_source,
        premium_origin=premium_origin,
    )
    return external_id

def parse_tp_message(text, channel_stock=None):
    """
    Parse a TP milestone alert, e.g.:
        NVDA $210.00 P has reached TP1 LEVEL
        Current Price: $201.47
    Returns {stock, strike, contract_type, tp_level, current_price} or None.
    """
    try:
        m = re.search(
            r'([A-Z]{1,6})\s+\$?([\d.]+)\s+([CP])\s+has reached\s+(TP\d+)\s+LEVEL',
            text, re.IGNORECASE,
        )
        if m:
            price_m = re.search(r'Current Price:\s*\$?([\d.]+)', text)
            cp = m.group(3).upper()
            return {
                'stock':         m.group(1).upper(),
                'strike':        float(m.group(2)),
                'contract_type': 'Call' if cp == 'C' else 'Put',
                'tp_level':      m.group(4).upper(),   # 'TP1', 'TP2', 'TP3'
                'current_price': float(price_m.group(1)) if price_m else None,
            }
        # 2026-10-12 format: TP HIT with premium pct + Stock Price/Strike lines
        v2 = _parse_tp_v2_format(text, channel_stock=channel_stock)
        if v2:
            return v2
        # New format (PR #95): "TP1 HIT" header + "SPY $775 CALL - Oct 9" contract line.
        # HTML tags stripped first since alerts are sent with parse_mode="HTML".
        clean = re.sub(r'<[^>]+>', '', text)
        tp_m = re.search(r'(TP[123])\s+HIT', clean)
        c_m = re.search(r'([A-Z]{1,6})\s+\$([\d.]+)\s+(CALL|PUT)', clean, re.IGNORECASE)
        if tp_m and c_m:
            cp = c_m.group(3).upper()
            return {
                'stock':         c_m.group(1).upper(),
                'strike':        float(c_m.group(2)),
                'contract_type': 'Call' if cp == 'CALL' else 'Put',
                'tp_level':      tp_m.group(1).upper(),
                'current_price': None,
            }
        return None
    except Exception:
        return None


def parse_close_message(text, channel_stock=None):
    """
    Parse a close/stop alert, e.g.:
        NVDA $210.00 P closed
        - Reason: "TP3 Final Target"
        Current Price: $199.79
    Returns {stock, strike, contract_type, reason, exit_price} or None.
    """
    try:
        m = re.search(
            r'([A-Z]{1,6})\s+\$?([\d.]+)\s+([CP])\s+closed',
            text, re.IGNORECASE,
        )
        reason_m = re.search(r'Reason:\s+"([^"]+)"', text)
        price_m  = re.search(r'Current Price:\s*\$?([\d.]+)', text)
        if m and reason_m:
            cp = m.group(3).upper()
            return {
                'stock':         m.group(1).upper(),
                'strike':        float(m.group(2)),
                'contract_type': 'Call' if cp == 'C' else 'Put',
                'reason':        reason_m.group(1).strip(),
                'exit_price':    float(price_m.group(1)) if price_m else None,
            }
        # 2026-10-12 format: POSITION CLOSED header + reason line + Stock Price/Strike
        v2 = _parse_close_v2_format(text, channel_stock=channel_stock)
        if v2:
            return v2
        # New format (PR #95): status header + "SPY $775 CALL - Oct 9" contract line.
        # No price or explicit reason line; reason is inferred from the header.
        clean = re.sub(r'<[^>]+>', '', text)
        c_m = re.search(r'([A-Z]{1,6})\s+\$([\d.]+)\s+(CALL|PUT)', clean, re.IGNORECASE)
        if not c_m:
            return None
        reason = None
        if 'Position Closed' in clean and 'TP3 HIT' in clean:
            reason = 'TP3 Final Target'
        elif 'TRAILING STOP' in clean:
            reason = 'Trailing Stop Hit'
        elif 'STOPPED OUT' in clean:
            reason = 'Initial Stop Hit'
        elif 'END OF DAY' in clean:
            reason = 'END OF DAY'
        if not reason:
            return None
        cp = c_m.group(3).upper()
        return {
            'stock':         c_m.group(1).upper(),
            'strike':        float(c_m.group(2)),
            'contract_type': 'Call' if cp == 'CALL' else 'Put',
            'reason':        reason,
            'exit_price':    None,
        }
    except Exception:
        return None


def _resolve_open_contract_type(stock, strike):
    """Find the most recent OPEN signal for stock+strike and return its contract_type.
    Used when the alert text carries no CALL/PUT direction (2026-10-12 formats).
    Returns None when Supabase is unavailable or no open signal matches."""
    if not state.supabase:
        return None
    try:
        res = (
            state.supabase.table('bcs_signals')
            .select('contract_type')
            .eq('stock', stock)
            .eq('strike', float(strike))
            .eq('status', 'Open')
            .order('timestamp', desc=True)
            .limit(1)
            .execute()
        )
        rows = res.data or []
        return rows[0]['contract_type'] if rows else None
    except Exception as exc:
        app.logger.error(f'[BCS] _resolve_open_contract_type failed: {exc}')
        return None


def update_signal_status(stock, strike, contract_type, updates, status_filter=None, exclude_status=None):
    """Find the most recent matching signal in bcs_signals and apply updates.

    When status_filter is given (e.g. 'Open'), only rows with that status are
    considered. When exclude_status is given, rows with that status are
    skipped (e.g. 'Closed' keeps TP/close updates on the live position while
    never touching closed history). Returns the updated signal id, or None
    when nothing matched.
    """
    if not state.supabase:
        app.logger.error('[BCS] update_signal_status skipped — Supabase not configured')
        return None
    try:
        q = (
            state.supabase.table('bcs_signals')
            .select('id')
            .eq('stock', stock)
            .eq('strike', float(strike))
            .eq('contract_type', contract_type)
        )
        if status_filter:
            q = q.eq('status', status_filter)
        if exclude_status:
            q = q.neq('status', exclude_status)
        res = q.order('timestamp', desc=True).limit(1).execute()
        rows = res.data or []
        if rows:
            signal_id = rows[0]['id']
            state.supabase.table('bcs_signals').update(updates).eq('id', signal_id).execute()
            app.logger.info(f'[BCS] Updated signal {signal_id} → {updates}')
            return signal_id
        app.logger.warning(f'[BCS] update_signal_status: no match for {stock} ${strike} {contract_type}')
        return None
    except Exception as exc:
        app.logger.error(f'[BCS] Supabase update_signal_status failed: {exc}')
        return None



@app.route('/api/signals/new', methods=['POST'])
def create_signal():
    api_key = os.environ.get('SIGNAL_API_KEY', '')
    if not api_key or request.headers.get('X-Api-Key') != api_key:
        return jsonify({'error': 'Unauthorized'}), 401
    try:
        data = request.get_json()
        
        required = ['stock', 'price', 'vwap', 'mfi', 'contract']
        if not all(field in data for field in required):
            return jsonify({'error': 'Missing required fields'}), 400
        
        contract = data['contract']

        signal_id = insert_signal(
            stock=data['stock'],
            price=data['price'],
            vwap=data['vwap'],
            mfi=data['mfi'],
            contract_type=contract['type'],
            strike_price=contract['strike'],
            premium=contract['premium'],
            expiration=contract['expiration'],
            volume=contract.get('volume', 0),
            signal_title=data.get('signal_title'),
            play=data.get('play'),
            premium_source=data.get('premium_source'),
            premium_origin=data.get('premium_origin'),
        )

        return jsonify({
            'success': True,
            'signal_id': signal_id,
            'message': f'Signal for {data["stock"]} saved successfully'
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500

def _normalize_tp_level(raw):
    """Normalize a TP level to 1, 2, or 3. Accepts ints and 'TP1'/'tp1' strings."""
    if raw is None:
        return None
    s = str(raw).strip().lower().replace('tp', '')
    return int(s) if s in ('1', '2', '3') else None


@app.route('/api/signals/tp-update', methods=['POST'])
def tp_update():
    """TP milestone or position-close update for the latest OPEN signal row.

    Called by the screeners via signal_api.post_tp_update / post_close_update
    right after a live Telegram alert is sent. X-Api-Key auth, same key as
    POST /api/signals/new.

    TP payload:
      {"kind": "tp", "stock": "TSLA", "strike": 380, "contract_type": "Call",
       "tp_level": 1, "current_price": 385.10,
       "premium": 7.79, "premium_source": "midpoint"}
    Close payload:
      {"kind": "close", "stock": "TSLA", "strike": 380, "contract_type": "Call",
       "reason": "Initial Stop Hit", "exit_price": 378.25,
       "exit_premium": 4.50, "exit_premium_source": "midpoint"}
    Real P&L close fields (PR #131 engine side, stored verbatim when present):
      {"exit_premium_origin": "moomoo_live", "entry_premium_real": 9.15,
       "exit_premium_real": 11.45, "realized_pnl": 230.0,
       "premium_source": "moomoo_live", "premium_modeled": false}
    The _real fields and realized_pnl are null on modeled trades.
    Live trailing stop payload (engine PR #163, position_watch):
      {"kind": "stop", "stock": "GOOGL", "strike": 287.5,
       "contract_type": "Put", "active_stop_price": 283.47}
    Stores the engine's current trailing stop on the latest open row.
    A dumb passthrough: the engine computes the stop, the backend only
    writes the number. Requires the active_stop_price column on
    bcs_signals (DDL: ALTER TABLE bcs_signals ADD COLUMN
    active_stop_price NUMERIC).
    """
    api_key = os.environ.get('SIGNAL_API_KEY', '')
    if not api_key or request.headers.get('X-Api-Key') != api_key:
        return jsonify({'error': 'Unauthorized'}), 401
    try:
        data = request.get_json(silent=True) or {}
        kind = str(data.get('kind') or '').lower()

        for field in ('stock', 'strike', 'contract_type'):
            if data.get(field) is None:
                return jsonify({'error': 'Missing required field: %s' % field}), 400

        stock = data['stock']
        contract_type = data['contract_type']
        now = datetime.now(timezone.utc).isoformat()

        if kind == 'tp':
            tp_level = _normalize_tp_level(data.get('tp_level'))
            if not tp_level:
                return jsonify({'error': "Invalid tp_level; use 1, 2, 3 or 'TP1'/'TP2'/'TP3'"}), 400
            key = 'tp%d' % tp_level
            updates = {'status': 'TP%d' % tp_level, '%s_at' % key: now}
            if data.get('current_price') is not None:
                updates['%s_price' % key] = data['current_price']
            if data.get('premium') is not None:
                updates['%s_premium' % key] = data['premium']
                updates['%s_premium_source' % key] = data.get('premium_source') or 'api'
            signal_id = update_signal_status(
                stock, data['strike'], contract_type, updates, exclude_status='Closed')
            if not signal_id:
                return jsonify({'error': 'No open position matched'}), 404
            return jsonify({'ok': True, 'signal_id': signal_id, 'updated': 'TP%d' % tp_level})

        if kind == 'stop':
            if data.get('active_stop_price') is None:
                return jsonify({'error': 'Missing required field: active_stop_price'}), 400
            updates = {'active_stop_price': data['active_stop_price']}
            signal_id = update_signal_status(
                stock, data['strike'], contract_type, updates, exclude_status='Closed')
            if not signal_id:
                return jsonify({'error': 'No open position matched'}), 404
            return jsonify({'ok': True, 'signal_id': signal_id, 'updated': 'stop'})

        if kind == 'close':
            reason = data.get('reason')
            if not reason:
                return jsonify({'error': 'Missing required field: reason'}), 400
            updates = {'status': 'Closed', 'exit_reason': reason, 'closed_at': now}
            if data.get('exit_price') is not None:
                updates['exit_price'] = data['exit_price']
            if data.get('exit_premium') is not None:
                updates['exit_premium'] = data['exit_premium']
                updates['exit_premium_source'] = data.get('exit_premium_source') or 'api'
            # TP3 closes: the exit premium IS the TP3 premium. Record it as
            # tp3_premium so the full premium trail (entry -> tp1 -> tp2 ->
            # tp3/exit) is queryable. Mirrors the Telegram-parser close path
            # below, which is not the live route (the engine posts here
            # directly), so without this tp3_premium stayed NULL on every row.
            if reason == 'TP3 Final Target' and data.get('exit_premium') is not None:
                updates['tp3_premium'] = data['exit_premium']
                updates['tp3_premium_source'] = data.get('exit_premium_source') or 'api'
            # Real P&L (PR #131 engine side): the engine classifies the pair
            # and sends these verbatim. Stored only when present.
            if data.get('exit_premium_origin') is not None:
                updates['exit_premium_origin'] = data['exit_premium_origin']
            if data.get('entry_premium_real') is not None:
                updates['entry_premium_real'] = data['entry_premium_real']
            if data.get('exit_premium_real') is not None:
                updates['exit_premium_real'] = data['exit_premium_real']
            if data.get('realized_pnl') is not None:
                updates['realized_pnl'] = data['realized_pnl']
            if data.get('premium_source') is not None:
                updates['premium_source'] = data['premium_source']
            if data.get('premium_modeled') is not None:
                updates['premium_modeled'] = data['premium_modeled']
            signal_id = update_signal_status(
                stock, data['strike'], contract_type, updates, exclude_status='Closed')
            if not signal_id:
                return jsonify({'error': 'No open position matched'}), 404
            return jsonify({'ok': True, 'signal_id': signal_id, 'closed': reason})

        return jsonify({'error': "kind must be 'tp', 'close' or 'stop'"}), 400
    except Exception as e:
        app.logger.error('[BCS] tp-update failed: %s' % e)
        return jsonify({'error': str(e)}), 500


def _signals_json_from_supabase_rows(rows):
    out = []
    for row in rows or []:
        ts = row.get('timestamp')
        if hasattr(ts, 'isoformat'):
            ts_str = ts.isoformat()
        else:
            ts_str = str(ts) if ts else ''
        out.append({
            'id': row.get('id'),
            'stock': row.get('stock'),
            'price': row.get('price'),
            'vwap': row.get('vwap'),
            'mfi': row.get('mfi'),
            'signal_title': row.get('signal_title'),
            'status':       row.get('status') or 'Open',
            'tp1_at':       str(row['tp1_at']) if row.get('tp1_at') else None,
            'tp2_at':       str(row['tp2_at']) if row.get('tp2_at') else None,
            # The touch prices corroborate the touch timestamps. A tp1_at with
            # no tp1_price is an unconfirmed stamp, and the dashboard needs
            # both to classify a win the same way the site does.
            'tp1_price':    row.get('tp1_price'),
            'tp2_price':    row.get('tp2_price'),
            # Planned TP/stop levels (PR #155 engine side, PR #156
            # backfill): the levels the trade is trying to get to. The
            # dashboard dots read these, never the stamped touch prices.
            # Null on rows the engine wrote before the play payload
            # existed; the dots show a dash for those, never a guess.
            'play_entry':   row.get('play_entry'),
            'play_tp1':     row.get('play_tp1'),
            'play_tp2':     row.get('play_tp2'),
            'play_tp3':     row.get('play_tp3'),
            'play_stop':    row.get('play_stop'),
            # Live trailing stop (engine PR #163): the engine's current
            # stop while the position is open. The dashboard detail reads
            # it verbatim and falls back to play_stop while it is null.
            'active_stop_price': row.get('active_stop_price'),
            'play_logged_at': row.get('play_logged_at'),
            'exit_reason':  row.get('exit_reason'),
            'exit_price':   row.get('exit_price'),
            'closed_at':    str(row['closed_at']) if row.get('closed_at') else None,
            # Real P&L (PR #131 engine side, PR #753 backend side): the
            # display layer reads these verbatim. realized_pnl is dollars
            # per contract and is present only when both premium legs are
            # real; a modeled trade carries None here, never a dollar figure.
            'entry_premium_source': row.get('entry_premium_source'),
            'entry_premium_origin': row.get('entry_premium_origin'),
            'exit_premium_origin':  row.get('exit_premium_origin'),
            'entry_premium_real':   row.get('entry_premium_real'),
            'exit_premium_real':    row.get('exit_premium_real'),
            'realized_pnl':         row.get('realized_pnl'),
            'premium_source':       row.get('premium_source'),
            'premium_modeled':      row.get('premium_modeled'),
            'contract': {
                'type': row.get('contract_type'),
                'strike': row.get('strike'),
                'premium': row.get('premium'),
                'expiration': row.get('expiration'),
                'volume': row.get('volume') or 0,
            },
            'timestamp': ts_str,
            'context_json': row.get('context_json'),
        })
    return out


@app.route('/api/signals/latest')
def get_latest_signals():
    limit = request.args.get('limit', 50, type=int)

    if not state.supabase:
        return jsonify({'error': 'Signal store unavailable'}), 503

    try:
        res = (
            state.supabase.table('bcs_signals')
            .select('*')
            .order('timestamp', desc=True)
            .limit(limit)
            .execute()
        )
        return jsonify({'signals': _signals_json_from_supabase_rows(res.data)})
    except Exception as e:
        app.logger.error(f'[BCS] Supabase /api/signals/latest failed: {e}')
        return jsonify({'error': 'Failed to load signals'}), 500


@app.route('/api/signals/engine-weather')
def get_engine_weather():
    """Read recorded closed R without changing signals or engine execution."""
    try:
        response = jsonify(build_weather_report())
        response.headers['Cache-Control'] = 'no-store'
        return response
    except (OSError, ValueError):
        app.logger.exception('[BCS] Engine weather unavailable')
        return jsonify({'error': 'Engine results unavailable'}), 503


def _quote_mid(row):
    """The quote's mark: bid/ask midpoint, falling back to last."""
    try:
        bid = float(row.get('bid'))
        ask = float(row.get('ask'))
        return (bid + ask) / 2.0
    except (TypeError, ValueError):
        pass
    try:
        last = row.get('last')
        return float(last) if last is not None else None
    except (TypeError, ValueError):
        return None


def _read_latest_quote(symbol, strike, expiry, direction):
    """Latest stored sweep row for one contract, or None.

    The store is one JSONL file per symbol, newest last; scanning from
    the end makes the first match the latest sweep. The stored
    implied_volatility is a PERCENT (50.579 means 50.579%); sigma is
    the decimal the Black-Scholes pricer needs. A missing or unreadable
    file is a plain no-quote, never an error: the site models the value
    instead.
    """
    path = os.path.join(QUOTE_STORE_DIR, symbol + '_quotes.jsonl')
    try:
        with open(path, 'r', encoding='utf-8') as f:
            lines = f.readlines()
    except OSError:
        return None
    for line in reversed(lines):
        line = line.strip()
        if not line:
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        try:
            if (str(row.get('symbol', '')).upper() != symbol
                    or abs(float(row.get('strike')) - strike) > 1e-9
                    or str(row.get('expiry')) != expiry
                    or str(row.get('direction', '')).upper() != direction):
                continue
        except (TypeError, ValueError):
            continue
        mid = _quote_mid(row)
        if mid is None:
            continue
        iv = row.get('implied_volatility')
        try:
            sigma = float(iv) / 100.0 if iv is not None else None
        except (TypeError, ValueError):
            sigma = None
        ts_et = str(row.get('ts_et') or '')
        age_min = None
        try:
            quoted_at = datetime.strptime(ts_et, '%Y-%m-%d %H:%M:%S').replace(
                tzinfo=ZoneInfo('America/New_York'))
            age_min = round(
                (datetime.now(timezone.utc) - quoted_at).total_seconds() / 60.0, 1)
            age_min = max(0.0, age_min)
        except (TypeError, ValueError):
            pass
        return {
            'symbol': symbol,
            'contract': row.get('contract'),
            'direction': direction,
            'strike': strike,
            'expiry': expiry,
            'bid': row.get('bid'),
            'ask': row.get('ask'),
            'last': row.get('last'),
            'mid': mid,
            'implied_volatility': iv,
            'sigma': sigma,
            'ts_et': ts_et,
            'age_min': age_min,
            'source': 'stored',
        }
    return None


@app.route('/api/signals/latest-quote')
def get_latest_quote():
    """Latest stored quote for one open contract, or {"quote": null}.

    Query: symbol, strike, expiry (YYYY-MM-DD), type (Call/Put). Reads
    the collector's quote store only; never touches Supabase. A null
    quote means the site models the value from the live share price.
    """
    symbol = (request.args.get('symbol') or '').strip().upper()
    direction = (request.args.get('type') or '').strip().upper()
    expiry = (request.args.get('expiry') or '').strip()
    try:
        strike = float(request.args.get('strike'))
    except (TypeError, ValueError):
        strike = None
    if (not QUOTE_SYMBOL_RE.match(symbol) or strike is None or strike <= 0
            or not QUOTE_EXPIRY_RE.match(expiry) or direction not in ('CALL', 'PUT')):
        return jsonify({'error': 'symbol, strike, expiry (YYYY-MM-DD) and type (Call/Put) are required'}), 400
    response = jsonify({'quote': _read_latest_quote(symbol, strike, expiry, direction)})
    response.headers['Cache-Control'] = 'no-store'
    return response

@app.route('/api/signals/<signal_id>', methods=['DELETE'])
@admin_required
def delete_signal(signal_id):
    try:
        sid = str(signal_id)
        if not state.supabase:
            return jsonify({'error': 'Signal store unavailable'}), 503
        if not UUID_RE.match(sid):
            return jsonify({'error': 'Invalid signal id — expected UUID'}), 400
        state.supabase.table('bcs_signals').delete().eq('id', sid).execute()
        return jsonify({'success': True, 'deleted_id': sid})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/signals/all', methods=['DELETE'])
@admin_required
def delete_all_signals():
    try:
        if not state.supabase:
            return jsonify({'error': 'Signal store unavailable'}), 503
        res = (
            state.supabase.table('bcs_signals')
            .delete()
            .gte('timestamp', '1970-01-01T00:00:00+00:00')
            .execute()
        )
        deleted = getattr(res, 'count', None) or 'all'
        return jsonify({'success': True, 'deleted_count': deleted})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ============================================
# TELEGRAM WEBHOOK
# ============================================

def _parse_signal_message_new_format(text, channel_stock=None):
    """
    Parse the PR #95 redesigned entry alert format, e.g.:
        <b>❇️ SPY CALL MOMENTUM ❇️</b>
        SPY $775 CALL - Oct 9
        Entry: $776.16
        Premium: $2.30
    Also handles ticker-less headers (pre-PR#95 transitional format):
        ✳️ CALL REVERSAL CONFIRMED ✳️
        TSLA: $380 CALL · EXP: OCT 16
        Entry: $382.21
        Premium: $6.92
    Returns a dict ready to insert, or None if parsing fails.
    """
    try:
        from datetime import datetime
        clean = re.sub(r'<[^>]+>', '', text or '')
        lines = [l.strip() for l in clean.strip().splitlines() if l.strip()]
        if not lines:
            return None
        # Header: emoji-framed, e.g. "❇️ SPY CALL MOMENTUM ❇️" or "♦️ TSLA PUT REVERSAL ♦️"
        # Also handles ticker-less: "✳️ CALL REVERSAL CONFIRMED ✳️"
        header = lines[0]
        h_m = re.search(r'[❇️♦️✳️]\s*([A-Z]{1,6})\s+(CALL|PUT)\s+(.+?)\s*[❇️♦️✳️]', header, re.IGNORECASE)
        stock_from_header = None
        if h_m:
            stock_from_header = h_m.group(1).upper()
            direction = h_m.group(2).capitalize()
            strategy = h_m.group(3).strip().title()
        else:
            # Ticker-less header: "✳️ CALL REVERSAL CONFIRMED ✳️"
            h_m2 = re.search(r'[❇️♦️✳️]\s*(CALL|PUT)\s+(.+?)\s*[❇️♦️✳️]', header, re.IGNORECASE)
            if not h_m2:
                return None
            direction = h_m2.group(1).capitalize()
            strategy = h_m2.group(2).strip().title()
        signal_title_val = f'{direction} {strategy}'
        # Contract line: "SPY $775 CALL - Oct 9" or "SPY $775 CALL · EXP: OCT 9"
        # Also handles colon: "TSLA: $380 CALL · EXP: OCT 16"
        c_m = None
        for line in lines[1:]:
            c_m = re.search(
                r'([A-Z]{1,6}):?\s+\$([\d.]+)\s+(CALL|PUT)\s*[-·]\s*(?:EXP:\s*)?([A-Za-z]{3})\s+(\d{1,2})',
                line, re.IGNORECASE,
            )
            if c_m:
                break
        if not c_m:
            return None
        # Ticker priority: header > contract line > channel
        stock = stock_from_header or c_m.group(1).upper() or channel_stock
        if not stock:
            return None
        strike = float(c_m.group(2))
        contract_type = 'Call' if c_m.group(3).upper() == 'CALL' else 'Put'
        # Expiry: "Oct 9" -> current-year ISO date
        mon_str = c_m.group(4).capitalize()
        day = int(c_m.group(5))
        year = datetime.now().year
        try:
            exp_date = datetime.strptime(f'{mon_str} {day} {year}', '%b %d %Y')
        except ValueError:
            return None
        expiration = exp_date.strftime('%Y-%m-%d')
        # Entry and Premium lines
        entry_m = re.search(r'Entry:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        premium_m = re.search(r'Premium:\s*\$?([\d.]+)', clean, re.IGNORECASE)
        if not entry_m or not premium_m:
            return None
        return {
            'stock':         stock,
            'price':         float(entry_m.group(1)),
            'vwap':          None,
            'mfi':           None,
            'contract_type': contract_type,
            'strike_price':  strike,
            'premium':       float(premium_m.group(1)),
            'expiration':    expiration,
            'volume':        0,
            'signal_title':  signal_title_val,
        }
    except Exception:
        return None


def parse_signal_message(text, channel_stock=None):
    """
    Parse a signal message in the format sent by all 6 signal channels, e.g.:
        🚨 TSLA Put Momentum Signal
        Price: $396.55
        VWAP: $397.08
        MFI: 35.96
        Suggested Contract:
        Ticker: TSLA
        C/P: Put
        Strike Price: $400.00
        Premium: $6.69
        Volume: 26973
        Exp: 2026-03-09
    Returns a dict ready to insert, or None if parsing fails.
    """
    try:
        # PR #95 redesigned format first (emoji-framed header, no VWAP/MFI fields)
        v2_fmt = _parse_entry_v2_format(text, channel_stock=channel_stock)
        if v2_fmt:
            return v2_fmt
        new_fmt = _parse_signal_message_new_format(text, channel_stock=channel_stock)
        if new_fmt:
            return new_fmt
        # Matches signal titles like:
        # "🚨 TSLA Call Momentum Signal"
        # "🚨 TSLA Put Reversal Bounce Signal"
        # "🚨 TSLA Call Reversal Confirmed Signal"
        # i.e., allow one-or-more words between direction and "Signal".
        title_line = (text or '').strip().splitlines()[0] if (text or '').strip() else ''
        stock_match = re.search(
            r'(?:^|\s)🚨?\s*([A-Z]{1,6})\s+(Call|Put|Buy|Sell)\s+.+?\s+Signal\b',
            title_line,
            re.IGNORECASE,
        )
        # Extract the strategy label between direction keyword and "Signal"
        # e.g. "Call Reversal Confirmed Signal" → "Call Reversal Confirmed"
        #      "Put Momentum Signal"            → "Put Momentum"
        title_type_match = re.search(
            r'(?:Call|Put|Buy|Sell)\s+(.+?)\s+Signal\b',
            title_line,
            re.IGNORECASE,
        )
        signal_title_val = None
        if stock_match and title_type_match:
            direction = stock_match.group(2).capitalize()
            strategy  = title_type_match.group(1).strip().title()
            signal_title_val = f'{direction} {strategy}'
        price   = re.search(r'Price:\s*\$?([\d.]+)', text)
        vwap    = re.search(r'VWAP:\s*\$?([\d.]+)', text)
        mfi     = re.search(r'MFI:\s*([\d.]+)', text)
        cp      = re.search(r'C/P:\s*(\w+)', text)
        strike  = re.search(r'Strike Price:\s*\$?([\d.]+)', text)
        premium = re.search(r'Premium:\s*\$?([\d.]+)', text)
        volume  = re.search(r'Volume:\s*([\d]+)', text)
        exp     = re.search(r'Exp:\s*(\S+)', text)

        if not all([stock_match, price, vwap, mfi, cp, strike, premium, exp]):
            return None

        contract_type = cp.group(1).strip()
        if contract_type.lower() == 'call':
            contract_type = 'Call'
        elif contract_type.lower() == 'put':
            contract_type = 'Put'

        return {
            'stock':         stock_match.group(1).upper(),
            'price':         float(price.group(1)),
            'vwap':          float(vwap.group(1)),
            'mfi':           float(mfi.group(1)),
            'contract_type': contract_type,
            'strike_price':  float(strike.group(1)),
            'premium':       float(premium.group(1)),
            'expiration':    exp.group(1),
            'volume':        int(volume.group(1)) if volume else 0,
            'signal_title':  signal_title_val,
        }
    except Exception:
        return None


@app.route('/telegram/webhook', methods=['POST'])
def telegram_webhook():
    # Verify secret token set in Railway env vars. Fail closed: when the
    # secret is unset, reject all calls instead of accepting unauthenticated
    # POSTs that could inject signals into Supabase bcs_signals.
    webhook_secret = os.environ.get('TELEGRAM_WEBHOOK_SECRET', '')
    if not webhook_secret:
        return jsonify({'error': 'Webhook secret not configured'}), 503
    incoming = request.headers.get('X-Telegram-Bot-Api-Secret-Token', '')
    if incoming != webhook_secret:
        return jsonify({'error': 'Unauthorized'}), 401

    update = request.get_json(silent=True)
    if not update:
        return jsonify({'ok': True})

    # channel_post is the update type for messages the bot sends to a channel
    post = update.get('channel_post') or update.get('message')
    if not post:
        return jsonify({'ok': True})

    text = post.get('text', '') or post.get('caption', '')
    if not text:
        return jsonify({'ok': True})

    # 2026-10-12 formats omit the ticker; recover it from the channel title
    # (e.g. "TSLA | BCS"). Falls back to None when unavailable.
    chat = post.get('chat') or {}
    channel_stock = _stock_from_channel_title(chat.get('title'))

    _clean = re.sub(r'<[^>]+>', '', text)
    _upper = _clean.upper()
    looks_like_tp    = ('has reached TP' in text and 'LEVEL' in text) or \
                       (re.search(r'TP[123]\s+HIT', _clean) and 'POSITION CLOSED' not in _upper)
    looks_like_close = ('closed' in text and 'Reason:' in text) or \
                       ('POSITION CLOSED' in _upper) or \
                       ('TRAILING STOP' in _upper) or \
                       ('STOPPED OUT' in _upper) or \
                       ('END OF DAY' in _upper)
    # Check signal last — "Blue Chip Signals" footer makes 'Signal' appear in
    # TP and close messages too, so the more-specific checks must win.
    _new_fmt_header = bool(re.search(r'[❇◆]\s*[A-Z]{1,6}\s+(CALL|PUT)', _clean))
    looks_like_signal = (not looks_like_tp and not looks_like_close and 'Signal' in text) or \
                        (not looks_like_tp and not looks_like_close and _new_fmt_header)

    if not (looks_like_signal or looks_like_tp or looks_like_close):
        return jsonify({'ok': True})

    # ── New signal ────────────────────────────────────────────────────────────
    if looks_like_signal:
        signal = parse_signal_message(text, channel_stock=channel_stock)
        if not signal:
            return jsonify({'ok': True, 'note': 'Signal message received but could not be parsed'})
        try:
            signal_id = insert_signal(
                stock=signal['stock'],
                price=signal['price'],
                vwap=signal['vwap'],
                mfi=signal['mfi'],
                contract_type=signal['contract_type'],
                strike_price=signal['strike_price'],
                premium=signal['premium'],
                expiration=signal['expiration'],
                volume=signal['volume'],
                signal_title=signal.get('signal_title'),
            )
            return jsonify({'ok': True, 'signal_id': signal_id})
        except Exception as e:
            return jsonify({'ok': False, 'error': str(e)}), 500

    # ── TP milestone ──────────────────────────────────────────────────────────
    if looks_like_tp:
        tp = parse_tp_message(text, channel_stock=channel_stock)
        if not tp:
            return jsonify({'ok': True, 'note': 'TP message received but could not be parsed'})
        if not tp.get('contract_type'):
            tp['contract_type'] = _resolve_open_contract_type(tp['stock'], tp['strike'])
        if not tp.get('contract_type'):
            return jsonify({'ok': True, 'note': 'TP message parsed but no open signal matched'})
        now = datetime.now(timezone.utc).isoformat()
        tp_level_lower = tp['tp_level'].lower()
        updates = {'status': tp['tp_level'], f"{tp_level_lower}_at": now}
        if tp.get('current_price') is not None and tp_level_lower in ('tp1', 'tp2'):
            updates[f"{tp_level_lower}_price"] = tp['current_price']
        # 2026-10-12: persist the quoted option premium from the alert so the
        # track record can compute premium-based P&L. Source is the alert text
        # (engine quotes via midpoint before sending).
        if tp.get('premium') is not None:
            updates[f"{tp_level_lower}_premium"] = tp['premium']
            updates[f"{tp_level_lower}_premium_source"] = 'alert'
        update_signal_status(tp['stock'], tp['strike'], tp['contract_type'], updates)
        return jsonify({'ok': True, 'updated': tp['tp_level']})

    # ── Close / stop ──────────────────────────────────────────────────────────
    if looks_like_close:
        cl = parse_close_message(text, channel_stock=channel_stock)
        if not cl:
            return jsonify({'ok': True, 'note': 'Close message received but could not be parsed'})
        if not cl.get('contract_type'):
            cl['contract_type'] = _resolve_open_contract_type(cl['stock'], cl['strike'])
        if not cl.get('contract_type'):
            return jsonify({'ok': True, 'note': 'Close message parsed but no open signal matched'})
        updates = {
            'status':      'Closed',
            'exit_reason': cl['reason'],
            'exit_price':  cl['exit_price'],
            'closed_at':   datetime.now(timezone.utc).isoformat(),
        }
        # 2026-10-12: persist the quoted option premium from the close alert.
        # For TP3 closes also record it as tp3_premium so the full premium
        # trail (entry -> tp1 -> tp2 -> tp3/exit) is queryable.
        if cl.get('exit_premium') is not None:
            updates['exit_premium'] = cl['exit_premium']
            updates['exit_premium_source'] = 'alert'
            if cl['reason'] == 'TP3 Final Target':
                updates['tp3_premium'] = cl['exit_premium']
                updates['tp3_premium_source'] = 'alert'
        update_signal_status(cl['stock'], cl['strike'], cl['contract_type'], updates)
        return jsonify({'ok': True, 'closed': cl['reason']})

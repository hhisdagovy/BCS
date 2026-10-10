"""Signal ingest, history, and Telegram webhook routes."""

import os
import re
import uuid
from datetime import datetime, timezone

from flask import jsonify, request

from app_state import state
from routes.auth import admin_required
from engine_weather import build_weather_report

app = state.app


UUID_RE = re.compile(
    r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
    re.IGNORECASE,
)

def _upsert_signal_to_supabase(external_id, stock, price, vwap, mfi, contract_type,
                               strike_price, premium, expiration, volume,
                               signal_title=None, play=None):
    """Insert into public.bcs_signals (service role bypasses RLS). Raises on failure."""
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


def insert_signal(stock, price, vwap, mfi, contract_type, strike_price, premium, expiration,
                  volume=0, signal_title=None, play=None):
    """Write one signal to Supabase bcs_signals. Returns external_id (UUID string)."""
    external_id = str(uuid.uuid4())
    _upsert_signal_to_supabase(
        external_id, stock, price, vwap, mfi, contract_type,
        strike_price, premium, expiration, volume,
        signal_title=signal_title,
        play=play,
    )
    return external_id

def parse_tp_message(text):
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


def parse_close_message(text):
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


def update_signal_status(stock, strike, contract_type, updates):
    """Find the most recent matching signal in bcs_signals and apply updates."""
    if not state.supabase:
        app.logger.error('[BCS] update_signal_status skipped — Supabase not configured')
        return
    try:
        res = (
            state.supabase.table('bcs_signals')
            .select('id')
            .eq('stock', stock)
            .eq('strike', float(strike))
            .eq('contract_type', contract_type)
            .order('timestamp', desc=True)
            .limit(1)
            .execute()
        )
        rows = res.data or []
        if rows:
            signal_id = rows[0]['id']
            state.supabase.table('bcs_signals').update(updates).eq('id', signal_id).execute()
            app.logger.info(f'[BCS] Updated signal {signal_id} → {updates}')
        else:
            app.logger.warning(f'[BCS] update_signal_status: no match for {stock} ${strike} {contract_type}')
    except Exception as exc:
        app.logger.error(f'[BCS] Supabase update_signal_status failed: {exc}')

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
        )

        return jsonify({
            'success': True,
            'signal_id': signal_id,
            'message': f'Signal for {data["stock"]} saved successfully'
        })
        
    except Exception as e:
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
            'exit_reason':  row.get('exit_reason'),
            'exit_price':   row.get('exit_price'),
            'closed_at':    str(row['closed_at']) if row.get('closed_at') else None,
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

def _parse_signal_message_new_format(text):
    """
    Parse the PR #95 redesigned entry alert format, e.g.:
        <b>❇️ SPY CALL MOMENTUM ❇️</b>
        SPY $775 CALL - Oct 9
        Entry: $776.16
        Premium: $2.30
    Returns a dict ready to insert, or None if parsing fails.
    """
    try:
        from datetime import datetime
        clean = re.sub(r'<[^>]+>', '', text or '')
        lines = [l.strip() for l in clean.strip().splitlines() if l.strip()]
        if not lines:
            return None
        # Header: emoji-framed, e.g. "❇️ SPY CALL MOMENTUM ❇️" or "♦️ TSLA PUT REVERSAL ♦️"
        header = lines[0]
        h_m = re.search(r'[❇️♦️]\s*([A-Z]{1,6})\s+(CALL|PUT)\s+(.+?)\s*[❇️♦️]', header, re.IGNORECASE)
        if not h_m:
            return None
        stock = h_m.group(1).upper()
        direction = h_m.group(2).capitalize()
        strategy = h_m.group(3).strip().title()
        signal_title_val = f'{direction} {strategy}'
        # Contract line: "SPY $775 CALL - Oct 9" or "SPY $775 CALL · EXP: OCT 9"
        c_m = None
        for line in lines[1:]:
            c_m = re.search(
                r'([A-Z]{1,6})\s+\$([\d.]+)\s+(CALL|PUT)\s*[-·]\s*(?:EXP:\s*)?([A-Za-z]{3})\s+(\d{1,2})',
                line, re.IGNORECASE,
            )
            if c_m:
                break
        if not c_m:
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


def parse_signal_message(text):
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
        new_fmt = _parse_signal_message_new_format(text)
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

    _clean = re.sub(r'<[^>]+>', '', text)
    looks_like_tp    = ('has reached TP' in text and 'LEVEL' in text) or \
                       (re.search(r'TP[123]\s+HIT', _clean) and 'Position Closed' not in _clean)
    looks_like_close = ('closed' in text and 'Reason:' in text) or \
                       ('Position Closed' in _clean) or \
                       ('TRAILING STOP' in _clean) or \
                       ('STOPPED OUT' in _clean) or \
                       ('END OF DAY' in _clean)
    # Check signal last — "Blue Chip Signals" footer makes 'Signal' appear in
    # TP and close messages too, so the more-specific checks must win.
    _new_fmt_header = bool(re.search(r'[❇◆]\s*[A-Z]{1,6}\s+(CALL|PUT)', _clean))
    looks_like_signal = (not looks_like_tp and not looks_like_close and 'Signal' in text) or \
                        (not looks_like_tp and not looks_like_close and _new_fmt_header)

    if not (looks_like_signal or looks_like_tp or looks_like_close):
        return jsonify({'ok': True})

    # ── New signal ────────────────────────────────────────────────────────────
    if looks_like_signal:
        signal = parse_signal_message(text)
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
        tp = parse_tp_message(text)
        if not tp:
            return jsonify({'ok': True, 'note': 'TP message received but could not be parsed'})
        now = datetime.now(timezone.utc).isoformat()
        tp_level_lower = tp['tp_level'].lower()
        updates = {'status': tp['tp_level'], f"{tp_level_lower}_at": now}
        if tp.get('current_price') is not None and tp_level_lower in ('tp1', 'tp2'):
            updates[f"{tp_level_lower}_price"] = tp['current_price']
        update_signal_status(tp['stock'], tp['strike'], tp['contract_type'], updates)
        return jsonify({'ok': True, 'updated': tp['tp_level']})

    # ── Close / stop ──────────────────────────────────────────────────────────
    if looks_like_close:
        cl = parse_close_message(text)
        if not cl:
            return jsonify({'ok': True, 'note': 'Close message received but could not be parsed'})
        updates = {
            'status':      'Closed',
            'exit_reason': cl['reason'],
            'exit_price':  cl['exit_price'],
            'closed_at':   datetime.now(timezone.utc).isoformat(),
        }
        update_signal_status(cl['stock'], cl['strike'], cl['contract_type'], updates)
        return jsonify({'ok': True, 'closed': cl['reason']})

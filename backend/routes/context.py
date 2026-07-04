"""Signal context patch route and matching helpers."""

import json
import os
import re
from datetime import datetime, timedelta, timezone

from flask import jsonify, request

from app_state import state
from signal_story import build_context_payload, parse_ticker_biases_from_body

app = state.app


def _context_polish_enabled() -> bool:
    return os.environ.get('CONTEXT_POLISH_ENABLED', 'false').strip().lower() in {
        '1', 'true', 'yes', 'on',
    }


def _gemini_context_model() -> str:
    return os.environ.get('GEMINI_CONTEXT_MODEL', 'gemini-2.5-flash-lite').strip()


def _normalize_strike(value):
    if value is None:
        return None
    try:
        return round(float(value), 4)
    except (TypeError, ValueError):
        return None


def _fetch_briefing_voice_for_ticker(ticker: str):
    """Return (note, bias) from today's published morning briefing_desk row."""
    if not state.supabase:
        return None, None
    tk = str(ticker or '').strip().upper()
    if not tk:
        return None, None
    try:
        today = datetime.now(timezone.utc).date().isoformat()
        res = (
            state.supabase.table('briefing_desk')
            .select('ticker_biases, body, published_at, edition')
            .eq('edition', 'morning')
            .eq('status', 'published')
            .gte('published_at', f'{today}T00:00:00+00:00')
            .order('published_at', desc=True)
            .limit(3)
            .execute()
        )
        rows = getattr(res, 'data', None) or []
        for row in rows:
            biases = row.get('ticker_biases') or {}
            if isinstance(biases, str):
                try:
                    biases = json.loads(biases)
                except json.JSONDecodeError:
                    biases = {}
            if not biases and row.get('body'):
                biases = parse_ticker_biases_from_body(row.get('body'))
            entry = biases.get(tk) if isinstance(biases, dict) else None
            if entry:
                return entry.get('note'), entry.get('bias')
        return None, None
    except Exception as exc:
        app.logger.error(f'[BCS] briefing voice lookup failed (non-fatal): {exc}')
        return None, None


def _count_signals_this_week(stock: str):
    if not state.supabase:
        return 0, None
    try:
        now = datetime.now(timezone.utc)
        week_start = now - timedelta(days=now.weekday())
        week_start = week_start.replace(hour=0, minute=0, second=0, microsecond=0)
        res = (
            state.supabase.table('bcs_signals')
            .select('status, exit_reason, tp1_at, tp2_at, timestamp')
            .eq('stock', stock)
            .gte('timestamp', week_start.isoformat())
            .order('timestamp', desc=True)
            .execute()
        )
        rows = getattr(res, 'data', None) or []
        last_outcome = None
        if len(rows) > 1:
            prev = rows[1]
            if prev.get('tp2_at'):
                last_outcome = 'the prior TP2 hit'
            elif prev.get('tp1_at'):
                last_outcome = 'the prior TP1 hit'
            elif str(prev.get('status', '')).lower() == 'closed':
                last_outcome = (prev.get('exit_reason') or 'the prior close').replace('_', ' ')
        return len(rows), last_outcome
    except Exception as exc:
        app.logger.error(f'[BCS] week signal count failed (non-fatal): {exc}')
        return 0, None


def _parse_context_json_field(raw):
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return {}
    return {}


def _row_matches_contract(row, *, strike_val, exp, stock_u):
    row_stock = str(row.get('stock') if isinstance(row, dict) else row[1] or '').strip().upper()
    if row_stock != stock_u:
        return False
    row_strike = row.get('strike') if isinstance(row, dict) else row[2]
    if _normalize_strike(row_strike) != strike_val:
        return False
    row_exp = str((row.get('expiration') if isinstance(row, dict) else row[3]) or '').strip()
    if exp and row_exp and row_exp != exp:
        return False
    status = str((row.get('status') if isinstance(row, dict) else row[4]) or 'Open').lower()
    if status == 'closed':
        return False
    return True


def _pick_context_match_row(candidates, trade_id):
    trade_key = str(trade_id or '').strip()
    if trade_key:
        for row in candidates:
            ctx = _parse_context_json_field(row.get('context_json'))
            if str(ctx.get('trade_id') or '').strip() == trade_key:
                return row, 'matched_trade_id'
        for row in candidates:
            ctx = _parse_context_json_field(row.get('context_json'))
            if not ctx:
                return row, 'matched_trade_id_new'
    if candidates:
        return candidates[0], 'matched_window'
    return None, 'not_found'


def _find_signal_row_for_context(stock, strike, expiration, trade_id=None, *, window_minutes: int = 180):
    strike_val = _normalize_strike(strike)
    exp = str(expiration or '').strip()
    stock_u = str(stock or '').strip().upper()
    if not stock_u or strike_val is None:
        return None, 'missing_match_keys'

    # Backfill/manual POST with trade_id: match open contract without a tight time window.
    lookup_window = window_minutes if not trade_id else 60 * 24 * 14
    trade_key = str(trade_id or '').strip()

    if not state.supabase:
        return None, 'supabase_unconfigured'

    try:
        if trade_key:
            ext_res = (
                state.supabase.table('bcs_signals')
                .select('id, stock, strike, expiration, status, timestamp, context_json')
                .eq('external_id', trade_key)
                .limit(1)
                .execute()
            )
            ext_rows = getattr(ext_res, 'data', None) or []
            if ext_rows:
                row = ext_rows[0]
                if _row_matches_contract(row, strike_val=strike_val, exp=exp, stock_u=stock_u):
                    return row, 'matched_external_id'
        since = (datetime.now(timezone.utc) - timedelta(minutes=lookup_window)).isoformat()
        res = (
            state.supabase.table('bcs_signals')
            .select('id, stock, strike, expiration, status, timestamp, context_json')
            .eq('stock', stock_u)
            .gte('timestamp', since)
            .order('timestamp', desc=True)
            .limit(25)
            .execute()
        )
        candidates = [
            row for row in (getattr(res, 'data', None) or [])
            if _row_matches_contract(row, strike_val=strike_val, exp=exp, stock_u=stock_u)
        ]
        return _pick_context_match_row(candidates, trade_id)
    except Exception as exc:
        app.logger.error(f'[BCS] context row lookup failed: {exc}')
        return None, 'lookup_error'


def _save_context_json(signal_row_id, context_payload: dict):
    if not state.supabase:
        raise RuntimeError('Supabase not configured — cannot save context_json')
    state.supabase.table('bcs_signals').update({
        'context_json': context_payload,
    }).eq('id', signal_row_id).execute()


@app.route('/api/signals/context', methods=['POST'])
def patch_signal_context():
    """Patch context_json onto an existing signal row (VPS posts after Telegram send)."""
    api_key = os.environ.get('SIGNAL_API_KEY', '')
    if not api_key or request.headers.get('X-Api-Key') != api_key:
        return jsonify({'error': 'Unauthorized'}), 401

    try:
        data = request.get_json(silent=True) or {}
        stock = data.get('stock') or data.get('ticker')
        strike = data.get('strike')
        expiration = data.get('expiry') or data.get('expiration')
        if not stock or strike is None:
            return jsonify({'error': 'stock and strike are required'}), 400

        vps_facts = data.get('context') or data
        trade_id = data.get('trade_id') or vps_facts.get('trade_id')
        row, match_status = _find_signal_row_for_context(
            stock, strike, expiration, trade_id=trade_id,
        )
        if not row:
            return jsonify({
                'ok': False,
                'match': match_status,
                'note': 'Signal row not found yet; webhook may arrive later. Retry.',
            }), 202

        stock_u = str(stock).strip().upper()
        briefing_note, briefing_bias = _fetch_briefing_voice_for_ticker(stock_u)
        week_count, last_outcome = _count_signals_this_week(stock_u)

        context_payload = build_context_payload(
            vps_facts={
                **vps_facts,
                'ticker': stock_u,
                'stock': stock_u,
                'trade_id': data.get('trade_id') or vps_facts.get('trade_id'),
            },
            briefing_note=briefing_note,
            briefing_bias=briefing_bias,
            signals_this_week=week_count,
            last_outcome=last_outcome,
            polish_enabled=_context_polish_enabled(),
            gemini_api_key=os.environ.get('GEMINI_API_KEY', '').strip(),
            gemini_model=_gemini_context_model(),
        )

        signal_id = row.get('id') if isinstance(row, dict) else row['id']
        _save_context_json(signal_id, context_payload)

        return jsonify({
            'ok': True,
            'signal_id': signal_id,
            'match': match_status,
            'story_draft': context_payload.get('story_draft'),
            'story_member': context_payload.get('story_member'),
            'polish': context_payload.get('polish'),
        })
    except Exception as exc:
        app.logger.error(f'[BCS] patch_signal_context failed: {exc}')
        return jsonify({'error': str(exc)}), 500

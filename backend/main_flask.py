# harness-visible:2026-07-01T06:30:00Z
"""
Blue Chip Signals Backend - Flask Version
Simple and reliable backend for managing trading signals
"""

from flask import Flask, request, jsonify, render_template_string, redirect, session, make_response
from flask_cors import CORS
from datetime import datetime, timezone, timedelta
import sqlite3
import json
import re
import os
import uuid
import subprocess
import threading
import time
from pathlib import Path
from functools import wraps

from signal_story import build_context_payload, parse_ticker_biases_from_body

UUID_RE = re.compile(
    r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
    re.IGNORECASE,
)

app = Flask(__name__)
REPO_ROOT = Path(__file__).resolve().parents[1]
PRODUCTION_READY_COMMAND = [
    'python', 'agent_system/scanner/main.py', '--repo-path', '.',
    '--plan', '--scheduled', '--github-summary',
]
PRODUCTION_READY_TIMEOUT_SECONDS = int(os.environ.get('PRODUCTION_READY_TIMEOUT_SECONDS', '300'))
# The scan CLI returns its readiness GRADE as the process exit code, not a
# pass/fail: 0=ready, 1=warnings, 2=not-ready, 3=blocked. All four mean the scan
# ran to completion. Anything else (4=internal error, 124=timeout, 125=could not
# launch) is an actual execution failure.
_SCAN_GRADE_EXITS = (0, 1, 2, 3)
_production_ready_lock = threading.Lock()
FLASK_SECRET_KEY = os.environ.get('FLASK_SECRET_KEY', '')
if not FLASK_SECRET_KEY:
    # Fail closed: an empty key signs session cookies with '', making the
    # admin_logged_in session forgeable. Refuse to boot rather than fail open.
    raise RuntimeError('FLASK_SECRET_KEY is not set. Refusing to start with an empty session signing key.')
app.secret_key = FLASK_SECRET_KEY
CORS(app, resources={r"/api/*": {"origins": "*"}})

# ── Supabase service role — public.bcs_signals ──
_supabase = None
try:
    _sb_url = os.environ.get('SUPABASE_URL', '').strip()
    _sb_key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '').strip()
    if _sb_url and _sb_key:
        from supabase import create_client

        _supabase = create_client(_sb_url, _sb_key)
        app.logger.info('[BCS] Supabase client initialised — signals sync to public.bcs_signals.')
    else:
        app.logger.warning(
            '[BCS] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — '
            'Telegram/API still write SQLite; set env vars so member history uses bcs_signals.'
        )
except Exception as _e:
    app.logger.error(f'[BCS] Supabase init failed: {_e}')

# Initialize database
def init_db():
    conn = sqlite3.connect('signals.db')
    c = conn.cursor()
    
    c.execute('''
        CREATE TABLE IF NOT EXISTS signals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            stock TEXT NOT NULL,
            price REAL NOT NULL,
            vwap REAL NOT NULL,
            mfi REAL NOT NULL,
            contract_type TEXT NOT NULL,
            strike_price REAL NOT NULL,
            premium REAL NOT NULL,
            expiration TEXT NOT NULL,
            volume INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    
    conn.commit()

    # Add signal_title column to existing tables that pre-date this column.
    try:
        c.execute("ALTER TABLE signals ADD COLUMN signal_title TEXT")
        conn.commit()
    except Exception:
        pass

    # Add status-tracking columns (TP milestones and close/stop).
    for col_def in [
        "status TEXT DEFAULT 'Open'",
        "tp1_at DATETIME",
        "tp2_at DATETIME",
        "exit_reason TEXT",
        "exit_price REAL",
        "closed_at DATETIME",
        "context_json TEXT",
    ]:
        try:
            c.execute(f"ALTER TABLE signals ADD COLUMN {col_def}")
            conn.commit()
        except Exception:
            pass

    conn.close()

init_db()


def _mirror_signal_to_supabase(signal_uuid, stock, price, vwap, mfi, contract_type,
                               strike_price, premium, expiration, volume,
                               signal_title=None):
    """Insert into public.bcs_signals (service role bypasses RLS)."""
    if not _supabase:
        return
    try:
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
            'external_id': signal_uuid,
            'signal_title': signal_title,
            'status': 'Open',
            'tp1_at': None, 'tp1_price': None,
            'tp2_at': None, 'tp2_price': None,
            'exit_reason': None, 'exit_price': None, 'closed_at': None,
        }
        _supabase.table('bcs_signals').upsert(payload, on_conflict='external_id').execute()
    except Exception as _e:
        app.logger.error(f'[BCS] Supabase mirror failed (non-fatal): {_e}')


def insert_signal(stock, price, vwap, mfi, contract_type, strike_price, premium, expiration,
                  volume=0, signal_title=None):
    """
    Write one signal to SQLite (always) and mirror to Supabase bcs_signals when configured.
    Returns the new SQLite row id.
    """
    signal_uuid = str(uuid.uuid4())  # stable per-signal ID; survives Railway SQLite resets

    conn = sqlite3.connect('signals.db')
    c = conn.cursor()
    c.execute(
        '''INSERT INTO signals
           (stock, price, vwap, mfi, contract_type, strike_price, premium, expiration, volume, signal_title)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
        (stock, price, vwap, mfi, contract_type, strike_price, premium, expiration, volume, signal_title)
    )
    conn.commit()
    signal_id = c.lastrowid
    conn.close()

    _mirror_signal_to_supabase(
        signal_uuid, stock, price, vwap, mfi, contract_type,
        strike_price, premium, expiration, volume,
        signal_title=signal_title,
    )

    return signal_id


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
    if not _supabase:
        return None, None
    tk = str(ticker or '').strip().upper()
    if not tk:
        return None, None
    try:
        today = datetime.now(timezone.utc).date().isoformat()
        res = (
            _supabase.table('briefing_desk')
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
    if not _supabase:
        return 0, None
    try:
        now = datetime.now(timezone.utc)
        week_start = now - timedelta(days=now.weekday())
        week_start = week_start.replace(hour=0, minute=0, second=0, microsecond=0)
        res = (
            _supabase.table('bcs_signals')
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


def _sqlite_row_to_dict(row):
    return {
        'id': row[0],
        'stock': row[1],
        'strike': row[2],
        'expiration': row[3],
        'status': row[4],
        'timestamp': row[5],
        'context_json': row[6],
    }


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

    if _supabase:
        try:
            if trade_key:
                ext_res = (
                    _supabase.table('bcs_signals')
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
                _supabase.table('bcs_signals')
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

    conn = sqlite3.connect('signals.db')
    c = conn.cursor()
    c.execute(
        '''
        SELECT id, stock, strike_price, expiration, status, timestamp, context_json
        FROM signals
        WHERE stock = ? AND timestamp >= datetime('now', ?)
        ORDER BY timestamp DESC
        LIMIT 25
        ''',
        (stock_u, f'-{int(window_minutes)} minutes'),
    )
    candidates = [
        _sqlite_row_to_dict(row) for row in c.fetchall()
        if _row_matches_contract(row, strike_val=strike_val, exp=exp, stock_u=stock_u)
    ]
    conn.close()
    return _pick_context_match_row(candidates, trade_id)


def _save_context_json(signal_row_id, context_payload: dict):
    if _supabase:
        _supabase.table('bcs_signals').update({
            'context_json': context_payload,
        }).eq('id', signal_row_id).execute()
        return
    conn = sqlite3.connect('signals.db')
    c = conn.cursor()
    c.execute(
        'UPDATE signals SET context_json = ? WHERE id = ?',
        (json.dumps(context_payload), signal_row_id),
    )
    conn.commit()
    conn.close()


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
        price_m = re.search(r'Current Price:\s*\$?([\d.]+)', text)
        if not m:
            return None
        cp = m.group(3).upper()
        return {
            'stock':         m.group(1).upper(),
            'strike':        float(m.group(2)),
            'contract_type': 'Call' if cp == 'C' else 'Put',
            'tp_level':      m.group(4).upper(),   # 'TP1', 'TP2', 'TP3'
            'current_price': float(price_m.group(1)) if price_m else None,
        }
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
        if not m or not reason_m:
            return None
        cp = m.group(3).upper()
        return {
            'stock':         m.group(1).upper(),
            'strike':        float(m.group(2)),
            'contract_type': 'Call' if cp == 'C' else 'Put',
            'reason':        reason_m.group(1).strip(),
            'exit_price':    float(price_m.group(1)) if price_m else None,
        }
    except Exception:
        return None


def update_signal_status(stock, strike, contract_type, updates):
    """
    Find the most recent signal matching stock+strike+contract_type and apply
    the updates dict to it.  Supabase is the primary store; SQLite is best-effort
    (it resets on every Railway deploy).
    """
    # ── Supabase ──────────────────────────────────────────────────────────────
    if _supabase:
        try:
            res = (
                _supabase.table('bcs_signals')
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
                _supabase.table('bcs_signals').update(updates).eq('id', signal_id).execute()
                app.logger.info(f'[BCS] Updated signal {signal_id} → {updates}')
            else:
                app.logger.warning(f'[BCS] update_signal_status: no match for {stock} ${strike} {contract_type}')
        except Exception as _e:
            app.logger.error(f'[BCS] Supabase update_signal_status failed (non-fatal): {_e}')

    # ── SQLite (best-effort) ──────────────────────────────────────────────────
    try:
        conn = sqlite3.connect('signals.db')
        c = conn.cursor()
        c.execute(
            'SELECT id FROM signals WHERE stock=? AND strike_price=? AND contract_type=? ORDER BY timestamp DESC LIMIT 1',
            (stock, float(strike), contract_type),
        )
        row = c.fetchone()
        if row:
            set_clause = ', '.join(f'{k}=?' for k in updates)
            c.execute(
                f'UPDATE signals SET {set_clause} WHERE id=?',
                (*updates.values(), row[0]),
            )
            conn.commit()
        conn.close()
    except Exception as _e:
        app.logger.error(f'[BCS] SQLite update_signal_status failed (non-fatal): {_e}')


# Admin authentication decorator
def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not session.get('admin_logged_in'):
            return redirect('/admin/login')
        return f(*args, **kwargs)
    return decorated_function

# ============================================
# API ENDPOINTS
# ============================================

@app.route('/')
def home():
    return jsonify({
        'status': 'online',
        'service': 'Blue Chip Signals Backend',
        'version': '1.0.0'
    })



def _json_error(message, status):
    return jsonify({'ok': False, 'error': message}), status


def _current_bearer_token():
    auth = request.headers.get('Authorization', '')
    if auth.lower().startswith('bearer '):
        return auth[7:].strip()
    return ''


def _supabase_staff_from_token(token):
    if not token or _supabase is None:
        return False
    try:
        user_res = _supabase.auth.get_user(token)
        user = getattr(user_res, 'user', None)
        user_id = getattr(user, 'id', None)
        if not user_id:
            return False
        staff = _supabase.table('bcs_site_staff').select('user_id').eq('user_id', user_id).limit(1).execute()
        if getattr(staff, 'data', None):
            return True
        profile = _supabase.table('profiles').select('role').eq('id', user_id).limit(1).execute()
        rows = getattr(profile, 'data', None) or []
        role = rows[0].get('role') if rows else None
        return role in ('admin', 'staff', 'owner', 'super_admin')
    except Exception as exc:
        app.logger.warning(f'[BCS] Production Ready staff check failed: {exc}')
        return False


def _require_agents_staff():
    if session.get('admin_logged_in'):
        return None
    if _supabase_staff_from_token(_current_bearer_token()):
        return None
    return _json_error('Staff access required.', 403)


def _production_ready_status(exit_code, overall_status):
    status = str(overall_status or '').strip()
    # 'failed' only when the scan did not complete. A completed scan that grades
    # the repo as blocked/not-ready/warnings is 'flagged', not failed.
    if exit_code not in _SCAN_GRADE_EXITS:
        return 'failed'
    if status == 'production_ready':
        return 'success'
    return 'flagged'


def _write_production_ready_supabase(snapshot, run_row):
    if _supabase is None:
        return {'snapshot_id': None, 'run_id': None, 'error': 'Supabase service client is not configured.'}
    result = {'snapshot_id': None, 'run_id': None, 'error': None}
    try:
        snap = _supabase.table('platform_snapshots').insert(snapshot).execute()
        snap_rows = getattr(snap, 'data', None) or []
        if snap_rows:
            result['snapshot_id'] = snap_rows[0].get('id')
        run = _supabase.table('agent_runs').insert(run_row).execute()
        run_rows = getattr(run, 'data', None) or []
        if run_rows:
            result['run_id'] = run_rows[0].get('id')
    except Exception as exc:
        result['error'] = str(exc)
    return result


@app.route('/api/agents/run-production-ready', methods=['POST'])
def run_production_ready():
    auth_error = _require_agents_staff()
    if auth_error:
        return auth_error
    if not _production_ready_lock.acquire(blocking=False):
        return _json_error('Production Ready is already running.', 409)

    started_at_dt = datetime.now(timezone.utc)
    started_at = started_at_dt.isoformat()
    stdout = ''
    stderr = ''
    exit_code = 125  # assume "did not run" until the subprocess sets a real code
    timed_out = False
    try:
        proc = subprocess.run(
            PRODUCTION_READY_COMMAND,
            cwd=str(REPO_ROOT),
            text=True,
            capture_output=True,
            timeout=PRODUCTION_READY_TIMEOUT_SECONDS,
            check=False,
        )
        stdout = proc.stdout[-12000:]
        stderr = proc.stderr[-12000:]
        exit_code = int(proc.returncode)
    except subprocess.TimeoutExpired as exc:
        timed_out = True
        stdout = (exc.stdout or '')[-12000:] if isinstance(exc.stdout, str) else ''
        stderr = ((exc.stderr or '') if isinstance(exc.stderr, str) else '') + '\nProduction Ready scan timed out.'
        exit_code = 124
    except Exception as exc:
        stderr = str(exc)
        exit_code = 125  # could-not-launch sentinel, kept out of the grade range
    finally:
        finished_at_dt = datetime.now(timezone.utc)
        duration_ms = int((finished_at_dt - started_at_dt).total_seconds() * 1000)
        finished_at = finished_at_dt.isoformat()
        _production_ready_lock.release()

    from agent_system.scanner.dashboard_adapter import build_platform_snapshot

    snapshot = build_platform_snapshot()
    raw = dict(snapshot.get('raw') or {})
    report = raw.get('production_ready_report') or {}
    overall_status = raw.get('overall_status') or report.get('overall_status')
    status = _production_ready_status(exit_code, overall_status)
    critical = int(snapshot.get('critical_open') or 0)
    high = int(snapshot.get('high_open') or 0)
    medium = int(snapshot.get('medium_open') or 0)
    fixed = int(snapshot.get('fixed_total') or 0)
    score = int(snapshot.get('hygiene_score') or 0)
    summary = f'Production Ready scan completed. Status: {overall_status or status}. Score: {score}. Critical: {critical}. High: {high}. Medium: {medium}.'
    run_row = {
        'agent_slug': 'production-ready',
        'run_type': 'scan',
        'status': status,
        'summary': summary,
        'report_path': 'agent_system/scanner/data/latest/production_ready_report.md',
        'critical': critical,
        'high': high,
        'medium': medium,
        'fixed': fixed,
    }

    snapshot.setdefault('raw', {})
    snapshot['raw']['run_result'] = {
        'started_at': started_at,
        'finished_at': finished_at,
        'duration_ms': duration_ms,
        'exit_code': exit_code,
        'timed_out': timed_out,
    }
    write_result = _write_production_ready_supabase(snapshot, run_row)

    response = {
        'ok': (not timed_out) and exit_code in _SCAN_GRADE_EXITS,
        'command': ' '.join(PRODUCTION_READY_COMMAND),
        'stdout': stdout,
        'stderr': stderr,
        'exit_code': exit_code,
        'started_at': started_at,
        'finished_at': finished_at,
        'duration_ms': duration_ms,
        'timed_out': timed_out,
        'status': status,
        'summary': summary,
        'snapshot': snapshot,
        'run': run_row,
        'supabase': write_result,
    }
    if write_result.get('error'):
        log_path = REPO_ROOT / 'agent_system' / 'scanner' / 'data' / 'latest' / 'run_result.json'
        log_path.write_text(json.dumps(response, indent=2), encoding='utf-8')
    return jsonify(response), (200 if response['ok'] else 500)


# ============================================
# FRED PROXY  (avoids CORS on browser fetches)
# ============================================

import urllib.request as _urllib_req

FRED_KEY = os.environ.get('FRED_API_KEY', '')
FRED_BASE = 'https://api.stlouisfed.org/fred'

def _fred_get(path, params):
    """Fetch a FRED endpoint server-side and return parsed JSON."""
    import json as _json
    qs = '&'.join(f'{k}={v}' for k, v in params.items())
    url = f'{FRED_BASE}/{path}?api_key={FRED_KEY}&file_type=json&{qs}'
    with _urllib_req.urlopen(url, timeout=8) as r:
        return _json.loads(r.read().decode())

@app.route('/api/fred/rate')
def fred_rate():
    """Return the current Fed funds target range and the date it was last changed."""
    if not FRED_KEY:
        return jsonify({'error': 'FRED_API_KEY not configured'}), 503
    try:
        up = _fred_get('series/observations', {'series_id': 'DFEDTARU', 'sort_order': 'desc', 'limit': '750'})
        lo = _fred_get('series/observations', {'series_id': 'DFEDTARL', 'sort_order': 'desc', 'limit': '750'})

        up_obs = [o for o in up.get('observations', []) if o['value'] != '.']
        lo_obs = [o for o in lo.get('observations', []) if o['value'] != '.']
        if not up_obs or not lo_obs:
            return jsonify({'error': 'No data'}), 502

        upper = float(up_obs[0]['value'])
        lower = float(lo_obs[0]['value'])

        since = up_obs[-1]['date']
        for i in range(1, len(up_obs)):
            if float(up_obs[i]['value']) != upper:
                since = up_obs[i - 1]['date']
                break

        return jsonify({
            'range': f"{lower:.2f}–{upper:.2f}%",
            'since': since,
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 502


@app.route('/api/fred/calendar')
def fred_calendar():
    """Return the next scheduled release dates for CPI, PPI, and the jobs report."""
    if not FRED_KEY:
        return jsonify({'error': 'FRED_API_KEY not configured'}), 503

    from datetime import date as _date
    today = _date.today().isoformat()

    releases = [
        {'key': 'cpi',  'id': 10, 'name': 'CPI & Core CPI', 'icon': 'fa-receipt'},
        {'key': 'ppi',  'id': 46, 'name': 'PPI',            'icon': 'fa-industry'},
        {'key': 'jobs', 'id': 50, 'name': 'Jobs Report',    'icon': 'fa-briefcase'},
    ]

    out = []
    try:
        for r in releases:
            data = _fred_get('release/dates', {
                'release_id': r['id'],
                'include_release_dates_with_no_data': 'true',
                'sort_order': 'asc',
                'realtime_start': today,
                'limit': '6',
            })
            dates = [d['date'] for d in data.get('release_dates', [])]
            nxt = next((d for d in dates if d >= today), None)
            if nxt:
                out.append({'name': r['name'], 'icon': r['icon'], 'date': nxt})

        out.sort(key=lambda x: x['date'])
        return jsonify({'releases': out})
    except Exception as e:
        return jsonify({'error': str(e)}), 502


# Inflation trio — proxied server-side (BLS key in browser config was invalid;
# FRED fallback keeps the dashboard live when BLS rejects the key).
BLS_KEY = os.environ.get('BLS_API_KEY', '')

INFLATION_SERIES = (
    {'id': 'CUUR0000SA0',    'fred_id': 'CPIAUCSL'},
    {'id': 'CUUR0000SA0L1E', 'fred_id': 'CPILFESL'},
    {'id': 'WPSFD4',         'fred_id': 'PPIFDS'},
)


def _yoy_from_monthly_values(values):
    """values: newest-first floats; needs >= 13 for Y/Y, >= 14 for delta."""
    if len(values) < 13:
        return None
    curr = values[0]
    yr0 = values[12]
    if yr0 == 0:
        return None
    yoy = ((curr - yr0) / yr0) * 100
    delta = None
    if len(values) >= 14:
        prev = values[1]
        yr1 = values[13]
        if yr1 != 0:
            prev_yoy = ((prev - yr1) / yr1) * 100
            delta = yoy - prev_yoy
    return {
        'yoy': f'{yoy:.1f}',
        'delta': f'{delta:.2f}' if delta is not None else None,
    }


def _format_month_label(iso_date):
    try:
        dt = datetime.strptime(iso_date[:10], '%Y-%m-%d')
        return dt.strftime('%b %Y')
    except ValueError:
        return iso_date


def _inflation_from_fred(series_id):
    data = _fred_get('series/observations', {
        'series_id': series_id,
        'sort_order': 'desc',
        'limit': '16',
    })
    obs = [o for o in data.get('observations', []) if o.get('value') not in ('.', '', None)]
    if len(obs) < 13:
        return None
    values = [float(o['value']) for o in obs]
    stats = _yoy_from_monthly_values(values)
    if not stats:
        return None
    stats['date'] = _format_month_label(obs[0]['date'])
    return stats


def _inflation_from_bls(series_id):
    if not BLS_KEY:
        return None
    import json as _json
    now = datetime.now()
    payload = _json.dumps({
        'seriesid': [series_id],
        'startyear': str(now.year - 2),
        'endyear': str(now.year),
        'registrationkey': BLS_KEY,
    }).encode()
    req = _urllib_req.Request(
        'https://api.bls.gov/publicAPI/v2/timeseries/data/',
        data=payload,
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    with _urllib_req.urlopen(req, timeout=10) as r:
        body = _json.loads(r.read().decode())
    if body.get('status') != 'REQUEST_SUCCEEDED':
        return None
    pts = body['Results']['series'][0]['data']
    if len(pts) < 13:
        return None
    values = [float(p['value']) for p in pts]
    stats = _yoy_from_monthly_values(values)
    if not stats:
        return None
    stats['date'] = f"{pts[0]['periodName']} {pts[0]['year']}"
    return stats


@app.route('/api/econ/inflation')
def econ_inflation():
    """Return CPI, Core CPI, and PPI Y/Y readings for the dashboard econ cards."""
    if not FRED_KEY:
        return jsonify({'error': 'Macro data not configured'}), 503

    out = {}
    source = 'fred'
    for spec in INFLATION_SERIES:
        row = _inflation_from_bls(spec['id'])
        if row:
            source = 'bls'
        else:
            row = _inflation_from_fred(spec['fred_id'])
        if row:
            out[spec['id']] = row

    if not out:
        return jsonify({'error': 'Inflation data unavailable'}), 502
    return jsonify({'series': out, 'source': source})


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

    if _supabase:
        try:
            res = (
                _supabase.table('bcs_signals')
                .select('*')
                .order('timestamp', desc=True)
                .limit(limit)
                .execute()
            )
            return jsonify({'signals': _signals_json_from_supabase_rows(res.data)})
        except Exception as e:
            app.logger.error(f'[BCS] Supabase /api/signals/latest failed, falling back to SQLite: {e}')

    conn = sqlite3.connect('signals.db')
    c = conn.cursor()

    c.execute('''
        SELECT id, stock, price, vwap, mfi,
               contract_type, strike_price, premium, expiration, volume,
               timestamp, signal_title,
               status, tp1_at, tp2_at, exit_reason, exit_price, closed_at,
               context_json
        FROM signals
        ORDER BY timestamp DESC
        LIMIT ?
    ''', (limit,))

    signals = []
    for row in c.fetchall():
        ctx = row[18]
        if isinstance(ctx, str) and ctx:
            try:
                ctx = json.loads(ctx)
            except json.JSONDecodeError:
                pass
        signals.append({
            'id': row[0],
            'stock': row[1],
            'price': row[2],
            'vwap': row[3],
            'mfi': row[4],
            'signal_title': row[11],
            'status':       row[12] or 'Open',
            'tp1_at':       row[13],
            'tp2_at':       row[14],
            'exit_reason':  row[15],
            'exit_price':   row[16],
            'closed_at':    row[17],
            'contract': {
                'type': row[5],
                'strike': row[6],
                'premium': row[7],
                'expiration': row[8],
                'volume': row[9]
            },
            'timestamp': row[10],
            'context_json': ctx,
        })

    conn.close()
    return jsonify({'signals': signals})

@app.route('/api/signals/<signal_id>', methods=['DELETE'])
@admin_required
def delete_signal(signal_id):
    try:
        sid = str(signal_id)
        if _supabase and UUID_RE.match(sid):
            _supabase.table('bcs_signals').delete().eq('id', sid).execute()
            return jsonify({'success': True, 'deleted_id': sid})

        try:
            iid = int(sid)
        except ValueError:
            return jsonify({'error': 'Invalid signal id'}), 400

        conn = sqlite3.connect('signals.db')
        c = conn.cursor()
        c.execute('DELETE FROM signals WHERE id = ?', (iid,))
        deleted = c.rowcount
        conn.commit()
        conn.close()
        if deleted == 0:
            return jsonify({'error': 'Signal not found'}), 404
        return jsonify({'success': True, 'deleted_id': iid})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/signals/all', methods=['DELETE'])
@admin_required
def delete_all_signals():
    try:
        deleted = 0
        if _supabase:
            res = (
                _supabase.table('bcs_signals')
                .delete()
                .gte('timestamp', '1970-01-01T00:00:00+00:00')
                .execute()
            )
            # Supabase returns minimal body; count approximate
            deleted = getattr(res, 'count', None) or 'all'

        conn = sqlite3.connect('signals.db')
        c = conn.cursor()
        c.execute('DELETE FROM signals')
        sqlite_deleted = c.rowcount
        conn.commit()
        conn.close()
        return jsonify({'success': True, 'deleted_count': sqlite_deleted, 'supabase_cleared': bool(_supabase)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ============================================
# TELEGRAM WEBHOOK
# ============================================

def parse_signal_message(text):
    """
    Parse a signal message in the format sent by all 6 bots, e.g.:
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
    # POSTs that could inject signals into SQLite + Supabase bcs_signals.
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

    looks_like_tp    = 'has reached TP' in text and 'LEVEL' in text
    looks_like_close = 'closed' in text and 'Reason:' in text
    # Check signal last — "Blue Chip Signals" footer makes 'Signal' appear in
    # TP and close messages too, so the more-specific checks must win.
    looks_like_signal = not looks_like_tp and not looks_like_close and 'Signal' in text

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


# ============================================
# ADMIN PANEL
# ============================================

@app.route('/admin/login', methods=['GET', 'POST'])
def admin_login():
    if request.method == 'POST':
        password = request.form.get('password')
        admin_password = os.environ.get('ADMIN_PASSWORD', '')
        # Fail closed: when ADMIN_PASSWORD is unset/empty, reject all logins
        # instead of authenticating an empty submitted password as admin.
        if admin_password and password == admin_password:
            session['admin_logged_in'] = True
            return redirect('/admin')
        else:
            return render_template_string(ADMIN_LOGIN_HTML, error=True)
    
    return render_template_string(ADMIN_LOGIN_HTML, error=False)

@app.route('/admin/logout')
def admin_logout():
    session.pop('admin_logged_in', None)
    return redirect('/admin/login')

@app.route('/admin')
@admin_required
def admin_dashboard():
    recent_signals = []
    total_signals = 0
    signals_today = 0

    if _supabase:
        try:
            start_day = datetime.now(timezone.utc).replace(
                hour=0, minute=0, second=0, microsecond=0
            ).isoformat()
            day_res = (
                _supabase.table('bcs_signals')
                .select('id')
                .gte('timestamp', start_day)
                .execute()
            )
            signals_today = len(day_res.data or [])

            cnt_res = _supabase.table('bcs_signals').select('*', count='exact').execute()
            total_signals = getattr(cnt_res, 'count', None) or 0

            res = (
                _supabase.table('bcs_signals')
                .select('*')
                .order('timestamp', desc=True)
                .limit(20)
                .execute()
            )
            for row in res.data or []:
                ts = row.get('timestamp')
                if hasattr(ts, 'strftime'):
                    ts_str = ts.strftime('%Y-%m-%d %H:%M')
                else:
                    ts_str = str(ts)[:16] if ts else '-'
                recent_signals.append({
                    'doc_id': str(row.get('id')),
                    'sqlite_id': None,
                    'stock': row.get('stock', ''),
                    'price': row.get('price') or 0,
                    'vwap': row.get('vwap') or 0,
                    'mfi': row.get('mfi') or 0,
                    'contract_type': row.get('contract_type', ''),
                    'strike': row.get('strike') or 0,
                    'premium': row.get('premium') or 0,
                    'timestamp': ts_str,
                })
        except Exception as e:
            app.logger.error(f'[BCS] admin dashboard Supabase: {e}')

    # Fall back to SQLite if Supabase unavailable or empty
    if not recent_signals:
        try:
            conn = sqlite3.connect('signals.db')
            c = conn.cursor()
            c.execute('SELECT COUNT(*) FROM signals')
            total_signals = c.fetchone()[0]
            c.execute('SELECT COUNT(*) FROM signals WHERE DATE(timestamp) = DATE("now")')
            signals_today = c.fetchone()[0]
            c.execute('''
                SELECT id, stock, price, vwap, mfi, contract_type, strike_price,
                       premium, expiration, timestamp
                FROM signals ORDER BY timestamp DESC LIMIT 20
            ''')
            for row in c.fetchall():
                recent_signals.append({
                    'doc_id':        None,
                    'sqlite_id':     row[0],
                    'stock':         row[1],
                    'price':         row[2],
                    'vwap':          row[3],
                    'mfi':           row[4],
                    'contract_type': row[5],
                    'strike':        row[6],
                    'premium':       row[7],
                    'timestamp':     row[9].split('.')[0] if row[9] and '.' in row[9] else (row[9] or '-'),
                })
            conn.close()
        except Exception:
            pass

    return render_template_string(ADMIN_DASHBOARD_HTML,
                                   total_signals=total_signals,
                                   signals_today=signals_today,
                                   recent_signals=recent_signals)

def _iter_supabase_auth_users(per_page=200):
    """Yield every Supabase Auth user, paging through the admin API."""
    page = 1
    while True:
        users = _supabase.auth.admin.list_users(page=page, per_page=per_page) or []
        if not users:
            return
        for u in users:
            yield u
        if len(users) < per_page:
            return
        page += 1


def _find_supabase_user_by_email(email):
    target = (email or '').strip().lower()
    if not target:
        return None
    for u in _iter_supabase_auth_users():
        if (getattr(u, 'email', '') or '').lower() == target:
            return u
    return None


@app.route('/admin/demo-accounts', methods=['GET', 'POST'])
@admin_required
def demo_accounts():
    message = None
    error   = None

    if request.method == 'POST':
        action = request.form.get('action', '').strip()
        email  = request.form.get('email', '').strip().lower()

        if not email:
            error = 'Please enter an email address.'
        elif not _supabase:
            error = 'Supabase is not configured on this server (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing).'
        else:
            try:
                user = _find_supabase_user_by_email(email)
                if not user:
                    error = f'No Supabase Auth user found for {email}.'
                else:
                    uid = user.id
                    existing_metadata = dict(getattr(user, 'user_metadata', {}) or {})
                    if action == 'add':
                        existing_metadata['is_demo'] = True
                        _supabase.auth.admin.update_user_by_id(
                            uid, {'user_metadata': existing_metadata}
                        )
                        message = f'✓ {email} is now a demo account.'
                    elif action == 'remove':
                        existing_metadata['is_demo'] = False
                        _supabase.auth.admin.update_user_by_id(
                            uid, {'user_metadata': existing_metadata}
                        )
                        message = f'✓ Demo status removed from {email}.'
                    else:
                        error = 'Unknown action.'
            except Exception as e:
                error = f'Error: {e}'

    # Fetch current demo accounts
    demo_users = []
    if _supabase:
        try:
            for u in _iter_supabase_auth_users():
                meta = getattr(u, 'user_metadata', {}) or {}
                if meta.get('is_demo') is True:
                    demo_users.append({'email': u.email or u.id, 'uid': u.id})
        except Exception as e:
            error = (error or '') + f' (list fetch error: {e})'

    return render_template_string(DEMO_ACCOUNTS_HTML,
                                  demo_users=demo_users,
                                  message=message,
                                  error=error)


@app.route('/admin/post-signal', methods=['GET', 'POST'])
@admin_required
def post_signal():
    if request.method == 'POST':
        insert_signal(
            stock=request.form['stock'].upper().strip(),
            price=float(request.form['price']),
            vwap=float(request.form['vwap']),
            mfi=float(request.form['mfi']),
            contract_type=request.form['contract_type'],
            strike_price=float(request.form['strike']),
            premium=float(request.form['premium']),
            expiration=request.form['expiration'],
            volume=int(request.form.get('volume', 0))
        )
        return redirect('/admin')
    
    return render_template_string(POST_SIGNAL_HTML)



@app.route('/admin/manage-signals')
@admin_required
def manage_signals():
    signals = []
    error = None
    if _supabase:
        try:
            res = (
                _supabase.table('bcs_signals')
                .select('*')
                .order('timestamp', desc=True)
                .limit(100)
                .execute()
            )
            for row in res.data or []:
                ts = row.get('timestamp')
                if hasattr(ts, 'strftime'):
                    ts_str = ts.strftime('%Y-%m-%d %H:%M')
                elif ts:
                    ts_str = str(ts)[:16]
                else:
                    ts_str = '-'
                signals.append({
                    'doc_id': str(row.get('id')),
                    'stock': row.get('stock', ''),
                    'price': row.get('price') or 0,
                    'contract_type': row.get('contract_type', ''),
                    'strike': row.get('strike') or 0,
                    'premium': row.get('premium') or 0,
                    'expiration': row.get('expiration', ''),
                    'timestamp': ts_str,
                })
        except Exception as e:
            error = str(e)
    else:
        error = 'Supabase is not configured (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).'
    return render_template_string(MANAGE_SIGNALS_HTML, signals=signals, error=error)


@app.route('/admin/manage-signals/<uuid:doc_id>/edit', methods=['GET', 'POST'])
@admin_required
def edit_supabase_signal(doc_id):
    if not _supabase:
        return 'Supabase not configured', 500

    sid = str(doc_id)
    EST = timezone(timedelta(hours=-5))

    if request.method == 'POST':
        ts_raw = request.form.get('signal_timestamp', '')
        try:
            new_ts = datetime.strptime(ts_raw, '%Y-%m-%dT%H:%M').replace(
                tzinfo=EST
            ).astimezone(timezone.utc)
        except ValueError:
            new_ts = None
        update_data = {
            'stock': request.form['stock'].upper(),
            'price': float(request.form['price']),
            'vwap': float(request.form['vwap']),
            'mfi': float(request.form['mfi']),
            'contract_type': request.form['contract_type'],
            'strike': float(request.form['strike']),
            'premium': float(request.form['premium']),
            'expiration': request.form['expiration'],
            'volume': int(request.form.get('volume', 0)),
        }
        if new_ts:
            update_data['timestamp'] = new_ts.isoformat()
        _supabase.table('bcs_signals').update(update_data).eq('id', sid).execute()
        return redirect('/admin/manage-signals')

    res = _supabase.table('bcs_signals').select('*').eq('id', sid).execute()
    rows = res.data or []
    if not rows:
        return 'Signal not found', 404
    data = rows[0]
    ts = data.get('timestamp')
    if isinstance(ts, str):
        try:
            ts_p = datetime.fromisoformat(ts.replace('Z', '+00:00'))
            ts_local = ts_p.astimezone(EST).strftime('%Y-%m-%dT%H:%M')
        except ValueError:
            ts_local = ts[:16].replace(' ', 'T') if ts else ''
    elif hasattr(ts, 'astimezone'):
        ts_local = ts.astimezone(EST).strftime('%Y-%m-%dT%H:%M')
    elif ts:
        ts_local = str(ts)[:16].replace(' ', 'T')
    else:
        ts_local = ''
    signal = {
        'id': sid,
        'stock': data.get('stock', ''),
        'price': data.get('price', 0),
        'vwap': data.get('vwap', 0),
        'mfi': data.get('mfi', 0),
        'contract_type': data.get('contract_type', 'Call'),
        'strike_price': data.get('strike', 0),
        'premium': data.get('premium', 0),
        'expiration': data.get('expiration', ''),
        'volume': data.get('volume', 0),
        'timestamp_local': ts_local,
    }
    return render_template_string(
        EDIT_SIGNAL_HTML,
        signal=signal,
        form_action='/admin/manage-signals/' + sid + '/edit',
    )


@app.route('/admin/manage-signals/<uuid:doc_id>/delete', methods=['POST'])
@admin_required
def delete_supabase_signal(doc_id):
    if not _supabase:
        return jsonify({'error': 'Supabase not configured'}), 500
    try:
        _supabase.table('bcs_signals').delete().eq('id', str(doc_id)).execute()
        return redirect('/admin/manage-signals')
    except Exception as e:
        return str(e), 500


# ============================================
# MORNING BRIEF — Thought Web auto-ingest
# ============================================
#
# POST /api/morning-brief/ingest
#   X-Api-Key: <MORNING_BRIEF_INGEST_KEY>
#   { "raw_text": "...", "briefing_date": "YYYY-MM-DD", "title": "..." }
#
# Extracts a graph from raw briefing text using keyword/regex pattern matching
# (same dictionary as the frontend mockExtraction.ts), accumulates it on top of
# the previous day's graph_json, then persists via save_thought_web_snapshot RPC.
#
# Called each morning by the Claude Code scheduled session
# "bcs-morning-brief-ingest". Run manually with:
#   curl -X POST https://<railway>/api/morning-brief/ingest \
#        -H "X-Api-Key: $MORNING_BRIEF_INGEST_KEY" \
#        -H "Content-Type: application/json" \
#        -d '{"raw_text": "..."}'

_POST_MARKET_MARKER = "\n\n---\n\n**Post-Market Update"

_BRIEF_NODE_DEFS = [
    {
        'canonicalKey': 'asset:spy', 'label': 'SPY', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'mixed', 'importance': 5,
        'summary': 'S&P 500 ETF — broadest liquid expression of U.S. equity risk appetite.',
        'ticker': 'SPY', 'assetSymbol': 'SPY',
        'patterns': [r'\$SPY\b', r'\bSPY\b', r'\bS&P(?:\s*500)?\b', r'\bbroad market\b'],
    },
    {
        'canonicalKey': 'asset:qqq', 'label': 'QQQ', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'bullish', 'importance': 5,
        'summary': 'Nasdaq 100 ETF — primary proxy for large-cap AI and technology leadership.',
        'ticker': 'QQQ', 'assetSymbol': 'QQQ',
        'patterns': [r'\$QQQ\b', r'\bQQQ\b', r'\bNasdaq(?:\s*100)?\b', r'\btech index\b'],
    },
    {
        'canonicalKey': 'asset:btc', 'label': 'Bitcoin', 'nodeType': 'asset',
        'topic': 'crypto', 'sentiment': 'bullish', 'importance': 5,
        'summary': 'Bitcoin — high-beta liquidity barometer shaped by ETF demand and risk appetite.',
        'ticker': 'BTC', 'assetSymbol': 'BTC',
        'patterns': [r'\$BTC\b', r'\bBTC\b', r'\bBitcoin\b', r'\bcrypto(?:currency)?\b'],
    },
    {
        'canonicalKey': 'asset:oil', 'label': 'Oil', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'bullish', 'importance': 4,
        'summary': 'Crude oil transmits geopolitical supply risk into inflation and equity margins.',
        'ticker': 'CL', 'assetSymbol': 'OIL',
        'patterns': [r'\bcrude(?:\s+oil)?\b', r'\bWTI\b', r'\bBrent\b', r'\boil\b'],
    },
    {
        'canonicalKey': 'asset:nvda', 'label': 'NVDA', 'nodeType': 'asset',
        'topic': 'ai_tech', 'sentiment': 'bullish', 'importance': 5,
        'summary': 'NVDA — liquid market expression of AI infrastructure demand.',
        'ticker': 'NVDA', 'assetSymbol': 'NVDA',
        'patterns': [r'\$NVDA\b', r'\bNVDA\b', r'\bNvidia shares?\b', r'\bNvidia stock\b'],
    },
    {
        'canonicalKey': 'asset:aapl', 'label': 'AAPL', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'neutral', 'importance': 4,
        'summary': 'AAPL — consumer-tech bellwether and largest S&P 500 weight.',
        'ticker': 'AAPL', 'assetSymbol': 'AAPL',
        'patterns': [r'\$AAPL\b', r'\bAAPL\b', r'\bApple stock\b', r'\bApple shares?\b'],
    },
    {
        'canonicalKey': 'asset:tsla', 'label': 'TSLA', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'mixed', 'importance': 4,
        'summary': 'TSLA — high-beta growth name sensitive to sentiment and rate environment.',
        'ticker': 'TSLA', 'assetSymbol': 'TSLA',
        'patterns': [r'\$TSLA\b', r'\bTSLA\b', r'\bTesla stock\b', r'\bTesla shares?\b'],
    },
    {
        'canonicalKey': 'asset:amzn', 'label': 'AMZN', 'nodeType': 'asset',
        'topic': 'markets', 'sentiment': 'bullish', 'importance': 4,
        'summary': 'AMZN — cloud and e-commerce leader with AI infrastructure exposure.',
        'ticker': 'AMZN', 'assetSymbol': 'AMZN',
        'patterns': [r'\$AMZN\b', r'\bAMZN\b', r'\bAmazon stock\b', r'\bAmazon shares?\b'],
    },
    {
        'canonicalKey': 'asset:meta', 'label': 'META', 'nodeType': 'asset',
        'topic': 'ai_tech', 'sentiment': 'bullish', 'importance': 4,
        'summary': 'META — social media dominant driving AI-powered ad monetisation.',
        'ticker': 'META', 'assetSymbol': 'META',
        'patterns': [r'\$META\b', r'\bMETA\b', r'\bMeta stock\b', r'\bMeta shares?\b'],
    },
    {
        'canonicalKey': 'company:nvidia', 'label': 'NVIDIA', 'nodeType': 'company',
        'topic': 'ai_tech', 'sentiment': 'positive', 'importance': 5,
        'summary': 'NVIDIA anchors the AI compute supply chain and technology earnings expectations.',
        'ticker': 'NVDA',
        'patterns': [r'\bNVIDIA\b', r'\bBlackwell\b', r'\bAI chips?\b', r'\bGPU demand\b'],
    },
    {
        'canonicalKey': 'company:anthropic', 'label': 'Anthropic', 'nodeType': 'company',
        'topic': 'startups', 'sentiment': 'positive', 'importance': 4,
        'summary': 'Anthropic represents frontier-model competition and investor demand for AI startups.',
        'patterns': [r'\bAnthropic\b', r'\bClaude\b', r'\bfrontier model\b'],
    },
    {
        'canonicalKey': 'country:iran', 'label': 'Iran', 'nodeType': 'country',
        'topic': 'geopolitics', 'sentiment': 'negative', 'importance': 4,
        'summary': 'Iran is a focal point for Middle East escalation and energy supply disruption.',
        'patterns': [r'\bIran\b', r'\bIranian\b', r'\bTehran\b'],
    },
    {
        'canonicalKey': 'country:china', 'label': 'China', 'nodeType': 'country',
        'topic': 'geopolitics', 'sentiment': 'mixed', 'importance': 4,
        'summary': 'China shapes global supply chains, trade policy, and technology competition.',
        'patterns': [r'\bChina\b', r'\bChinese\b', r'\bBeijing\b', r'\bPBoC\b'],
    },
    {
        'canonicalKey': 'concept:risk_appetite', 'label': 'Risk Appetite', 'nodeType': 'concept',
        'topic': 'markets', 'sentiment': 'mixed', 'importance': 5,
        'summary': 'Cross-asset willingness to accept risk links equities, crypto, and macro.',
        'patterns': [r'\brisk appetite\b', r'\brisk[- ]on\b', r'\brisk[- ]off\b',
                     r'\binvestor sentiment\b', r'\bmarket sentiment\b'],
    },
    {
        'canonicalKey': 'concept:inflation_risk', 'label': 'Inflation Risk', 'nodeType': 'concept',
        'topic': 'macro', 'sentiment': 'negative', 'importance': 4,
        'summary': 'Renewed inflation pressure can delay easing and compress valuation multiples.',
        'patterns': [r'\binflation(?:ary)?\b', r'\bprice pressures?\b', r'\bCPI\b', r'\bPCE\b'],
    },
    {
        'canonicalKey': 'concept:etf_flows', 'label': 'ETF Flows', 'nodeType': 'concept',
        'topic': 'crypto', 'sentiment': 'positive', 'importance': 4,
        'summary': 'ETF creations and redemptions provide a visible institutional demand signal.',
        'patterns': [r'\bETF flows?\b', r'\bETF inflows?\b', r'\bspot Bitcoin ETF\b'],
    },
    {
        'canonicalKey': 'concept:ai_capex_cycle', 'label': 'AI Capex Cycle', 'nodeType': 'concept',
        'topic': 'ai_tech', 'sentiment': 'positive', 'importance': 4,
        'summary': 'Hyperscaler infrastructure spending sustains demand across chips and data centers.',
        'patterns': [r'\bAI capex\b', r'\bcapital spending\b', r'\bdata cent(?:er|re)\b',
                     r'\bhyperscaler\b'],
    },
    {
        'canonicalKey': 'concept:venture_funding', 'label': 'Venture Funding', 'nodeType': 'concept',
        'topic': 'startups', 'sentiment': 'positive', 'importance': 3,
        'summary': 'Private funding appetite shows where investors expect durable startup growth.',
        'patterns': [r'\bventure(?: capital)?\b', r'\bstartup funding\b', r'\bfunding round\b',
                     r'\bSeries [A-F]\b'],
    },
    {
        'canonicalKey': 'macro:middle_east_tension', 'label': 'Middle East Tension',
        'nodeType': 'macro', 'topic': 'geopolitics', 'sentiment': 'negative', 'importance': 5,
        'summary': 'Regional escalation raises supply disruption probability and volatility.',
        'patterns': [r'\bMiddle East\b', r'\bgeopolitical tensions?\b',
                     r'\bregional escalation\b', r'\bStrait of Hormuz\b'],
    },
    {
        'canonicalKey': 'macro:rate_cut_expectations', 'label': 'Rate Cut Expectations',
        'nodeType': 'macro', 'topic': 'macro', 'sentiment': 'positive', 'importance': 4,
        'summary': 'Expected policy easing supports duration-sensitive assets.',
        'patterns': [r'\brate cuts?\b', r'\bFed easing\b', r'\blower rates?\b', r'\bdovish\b'],
    },
    {
        'canonicalKey': 'macro:fed_policy', 'label': 'Fed Policy',
        'nodeType': 'macro', 'topic': 'macro', 'sentiment': 'neutral', 'importance': 5,
        'summary': 'Federal Reserve monetary policy decisions drive rates and cross-asset pricing.',
        'patterns': [r'\bFederal Reserve\b', r'\bFOMC\b', r'\bFed\b', r'\bPowell\b',
                     r'\bmonetary policy\b'],
    },
    {
        'canonicalKey': 'strategy:vwap_mfi_momentum', 'label': 'VWAP + MFI Momentum',
        'nodeType': 'strategy', 'topic': 'markets', 'sentiment': 'bullish', 'importance': 4,
        'summary': 'BCS momentum setup: VWAP acceptance combined with money flow confirmation.',
        'patterns': [r'\bVWAP\b', r'\bMFI\b', r'\bmoney flow\b', r'\bmomentum setup\b'],
    },
    {
        'canonicalKey': 'strategy:reversal_bounce', 'label': 'Reversal Bounce',
        'nodeType': 'strategy', 'topic': 'markets', 'sentiment': 'bullish', 'importance': 3,
        'summary': 'BCS reversal setup: exhaustion, support confirmation, and reclaim after pullback.',
        'patterns': [r'\breversal bounce\b', r'\bbounce setup\b', r'\breclaim\b',
                     r'\borderly pullback\b'],
    },
]

_BRIEF_EDGE_DEFS = [
    {
        'source': 'company:nvidia', 'target': 'asset:qqq',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 5, 'confidence': 0.92, 'timeHorizon': 'medium_term', 'sentiment': 'bullish',
        'summary': 'NVIDIA earnings and AI leadership support the largest technology weights in QQQ.',
        'patterns': [r'\bNVIDIA\b', r'\bNVDA\b', r'\bAI chips?\b', r'\bQQQ\b'],
    },
    {
        'source': 'company:nvidia', 'target': 'asset:nvda',
        'relationshipType': 'drives', 'direction': 'directed',
        'strength': 5, 'confidence': 0.98, 'timeHorizon': 'immediate', 'sentiment': 'bullish',
        'summary': 'Company execution and demand expectations directly drive NVDA shares.',
        'patterns': [r'\bNVIDIA\b', r'\bNVDA\b', r'\bBlackwell\b'],
    },
    {
        'source': 'company:nvidia', 'target': 'concept:ai_capex_cycle',
        'relationshipType': 'reinforces', 'direction': 'directed',
        'strength': 4, 'confidence': 0.86, 'timeHorizon': 'medium_term', 'sentiment': 'positive',
        'summary': 'Accelerator demand reinforces expectations for sustained AI infrastructure spending.',
        'patterns': [r'\bAI capex\b', r'\bGPU demand\b', r'\bhyperscaler\b'],
    },
    {
        'source': 'concept:ai_capex_cycle', 'target': 'asset:qqq',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 4, 'confidence': 0.83, 'timeHorizon': 'medium_term', 'sentiment': 'bullish',
        'summary': 'Durable AI infrastructure spending supports technology revenue expectations.',
        'patterns': [r'\bAI capex\b', r'\bcapital spending\b', r'\bdata cent(?:er|re)\b'],
    },
    {
        'source': 'company:anthropic', 'target': 'concept:venture_funding',
        'relationshipType': 'attracts', 'direction': 'directed',
        'strength': 4, 'confidence': 0.84, 'timeHorizon': 'medium_term', 'sentiment': 'positive',
        'summary': 'Frontier-model competition continues to attract large venture and strategic commitments.',
        'patterns': [r'\bAnthropic\b', r'\bClaude\b', r'\bfunding round\b', r'\bventure\b'],
    },
    {
        'source': 'country:iran', 'target': 'asset:oil',
        'relationshipType': 'increases_risk_for', 'direction': 'directed',
        'strength': 5, 'confidence': 0.91, 'timeHorizon': 'immediate', 'sentiment': 'negative',
        'summary': 'Escalation involving Iran raises the risk premium embedded in crude oil.',
        'patterns': [r'\bIran\b', r'\bTehran\b', r'\bStrait of Hormuz\b'],
    },
    {
        'source': 'country:iran', 'target': 'macro:middle_east_tension',
        'relationshipType': 'intensifies', 'direction': 'directed',
        'strength': 5, 'confidence': 0.90, 'timeHorizon': 'immediate', 'sentiment': 'negative',
        'summary': 'Iran-related developments intensify broader regional geopolitical tension.',
        'patterns': [r'\bIran\b', r'\bregional escalation\b', r'\bMiddle East\b'],
    },
    {
        'source': 'asset:oil', 'target': 'asset:spy',
        'relationshipType': 'pressures', 'direction': 'directed',
        'strength': 4, 'confidence': 0.79, 'timeHorizon': 'short_term', 'sentiment': 'bearish',
        'summary': 'Rising oil prices pressure SPY through inflation expectations and margin compression.',
        'patterns': [r'\boil prices?\b', r'\bcrude\b', r'\benergy costs?\b', r'\bSPY\b'],
    },
    {
        'source': 'asset:oil', 'target': 'concept:inflation_risk',
        'relationshipType': 'elevates', 'direction': 'directed',
        'strength': 4, 'confidence': 0.87, 'timeHorizon': 'short_term', 'sentiment': 'negative',
        'summary': 'Higher energy costs elevate headline inflation risk and complicate the policy path.',
        'patterns': [r'\boil prices?\b', r'\benergy costs?\b', r'\binflation\b'],
    },
    {
        'source': 'concept:etf_flows', 'target': 'asset:btc',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 5, 'confidence': 0.93, 'timeHorizon': 'short_term', 'sentiment': 'bullish',
        'summary': 'Positive spot ETF flows create direct incremental demand for Bitcoin.',
        'patterns': [r'\bETF flows?\b', r'\bETF inflows?\b', r'\bspot Bitcoin ETF\b'],
    },
    {
        'source': 'macro:middle_east_tension', 'target': 'concept:inflation_risk',
        'relationshipType': 'increases_risk_for', 'direction': 'directed',
        'strength': 4, 'confidence': 0.85, 'timeHorizon': 'short_term', 'sentiment': 'negative',
        'summary': 'Middle East tension elevates inflation risk through energy and freight channels.',
        'patterns': [r'\bMiddle East\b', r'\bgeopolitical tensions?\b', r'\bsupply disruption\b'],
    },
    {
        'source': 'concept:inflation_risk', 'target': 'macro:rate_cut_expectations',
        'relationshipType': 'delays', 'direction': 'directed',
        'strength': 4, 'confidence': 0.88, 'timeHorizon': 'medium_term', 'sentiment': 'negative',
        'summary': 'Sticky inflation can delay the timing and magnitude of expected policy easing.',
        'patterns': [r'\binflation\b', r'\brate cuts?\b', r'\bFed easing\b'],
    },
    {
        'source': 'macro:rate_cut_expectations', 'target': 'asset:qqq',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 4, 'confidence': 0.82, 'timeHorizon': 'medium_term', 'sentiment': 'bullish',
        'summary': 'Lower expected rates support long-duration growth exposure concentrated in QQQ.',
        'patterns': [r'\brate cuts?\b', r'\blower rates?\b', r'\bdovish\b', r'\bQQQ\b'],
    },
    {
        'source': 'macro:fed_policy', 'target': 'asset:spy',
        'relationshipType': 'shapes', 'direction': 'directed',
        'strength': 5, 'confidence': 0.90, 'timeHorizon': 'medium_term', 'sentiment': 'neutral',
        'summary': 'Federal Reserve policy decisions shape equity risk premiums and broad market levels.',
        'patterns': [r'\bFOMC\b', r'\bFed\b', r'\bPowell\b', r'\bSPY\b'],
    },
    {
        'source': 'concept:risk_appetite', 'target': 'asset:btc',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 4, 'confidence': 0.80, 'timeHorizon': 'short_term', 'sentiment': 'bullish',
        'summary': 'Improving risk appetite tends to support Bitcoin and high-beta liquidity assets.',
        'patterns': [r'\brisk appetite\b', r'\brisk[- ]on\b', r'\bBitcoin\b', r'\bBTC\b'],
    },
    {
        'source': 'concept:risk_appetite', 'target': 'asset:spy',
        'relationshipType': 'supports', 'direction': 'directed',
        'strength': 4, 'confidence': 0.84, 'timeHorizon': 'short_term', 'sentiment': 'bullish',
        'summary': 'Broader risk appetite supports participation and multiple expansion in SPY.',
        'patterns': [r'\brisk appetite\b', r'\brisk[- ]on\b', r'\bSPY\b', r'\bS&P\b'],
    },
    {
        'source': 'strategy:vwap_mfi_momentum', 'target': 'asset:spy',
        'relationshipType': 'signals', 'direction': 'directed',
        'strength': 4, 'confidence': 0.78, 'timeHorizon': 'immediate', 'sentiment': 'bullish',
        'summary': 'VWAP acceptance and improving money flow signal near-term SPY momentum.',
        'relatedStrategy': 'vwap_mfi_momentum', 'tradeDirection': 'long',
        'patterns': [r'\bVWAP\b', r'\bMFI\b', r'\bmoney flow\b', r'\bmomentum setup\b'],
    },
    {
        'source': 'strategy:reversal_bounce', 'target': 'asset:qqq',
        'relationshipType': 'signals', 'direction': 'directed',
        'strength': 3, 'confidence': 0.70, 'timeHorizon': 'immediate', 'sentiment': 'bullish',
        'summary': 'Support confirmation and a reclaim signal a possible QQQ reversal bounce.',
        'relatedStrategy': 'reversal_bounce', 'tradeDirection': 'long',
        'patterns': [r'\breversal bounce\b', r'\bbounce setup\b', r'\breclaim\b',
                     r'\borderly pullback\b'],
    },
    {
        'source': 'country:china', 'target': 'asset:spy',
        'relationshipType': 'affects', 'direction': 'directed',
        'strength': 4, 'confidence': 0.80, 'timeHorizon': 'medium_term', 'sentiment': 'mixed',
        'summary': 'China trade and growth dynamics shape U.S. corporate earnings and broad equity risk.',
        'patterns': [r'\bChina\b', r'\btariffs?\b', r'\btrade war\b', r'\bsupply chain\b'],
    },
]

_FALLBACK_NODE_KEYS = [
    'asset:spy', 'asset:qqq', 'asset:btc', 'asset:oil', 'company:nvidia',
    'concept:risk_appetite', 'concept:inflation_risk', 'macro:middle_east_tension',
]

_FALLBACK_EDGE_KEYS = {
    'company:nvidia|supports|asset:qqq',
    'asset:oil|pressures|asset:spy',
    'concept:etf_flows|supports|asset:btc',
    'macro:middle_east_tension|increases_risk_for|concept:inflation_risk',
    'concept:risk_appetite|supports|asset:spy',
}

_TOPIC_LABELS = {
    'markets': 'Market Risk', 'ai_tech': 'AI & Technology', 'crypto': 'Digital Assets',
    'geopolitics': 'Geopolitical Risk', 'business': 'Business', 'startups': 'Startup Capital',
    'sports': 'Sports Attention', 'macro': 'Macro Policy', 'other': 'Other Signals',
}
_TOPIC_SUMMARIES = {
    'markets': 'Equity leadership, cross-asset risk appetite, and tactical market setups.',
    'ai_tech': 'AI infrastructure demand, semiconductor leadership, and technology earnings.',
    'crypto': 'Bitcoin demand, institutional flows, and liquidity-sensitive risk appetite.',
    'geopolitics': 'Regional escalation, supply disruption, and geopolitical volatility.',
    'business': 'Company execution and corporate developments shaping the graph.',
    'startups': 'Private funding, frontier AI competition, and startup investor appetite.',
    'sports': 'League and team attention cycles with media and consumer relevance.',
    'macro': 'Inflation pressure, monetary policy expectations, and economic transmission.',
    'other': 'Relevant briefing concepts outside the primary topic taxonomy.',
}


def _brief_matches_any(text, patterns):
    return any(re.search(p, text, re.IGNORECASE) for p in patterns)


def _brief_find_sentence(sentences, patterns, fallback):
    for s in sentences:
        if _brief_matches_any(s, patterns):
            return s[:280]
    return fallback[:280]


def _brief_extract(raw_text, briefing_date=None, title=None, source_system=None):
    """Return (extracted_graph_dict, top_themes_list) from raw briefing text."""
    if source_system is None:
        source_system = 'Morning Brief'
    today_str = briefing_date or str(datetime.now(timezone.utc).date())
    sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+|\n+', raw_text.replace('\r', '')) if s.strip()]
    fallback = sentences[0] if sentences else raw_text[:280]

    # Determine which nodes are directly mentioned
    matched_keys = {d['canonicalKey'] for d in _BRIEF_NODE_DEFS if _brief_matches_any(raw_text, d['patterns'])}

    # Select edges where both endpoints are mentioned OR the edge pattern matches
    node_def_map = {d['canonicalKey']: d for d in _BRIEF_NODE_DEFS}
    selected_edges = [
        e for e in _BRIEF_EDGE_DEFS
        if (e['source'] in matched_keys and e['target'] in matched_keys)
        or _brief_matches_any(raw_text, e['patterns'])
    ]

    # Fall back to default graph if very little matched
    if len(matched_keys) < 2 and len(selected_edges) < 2:
        for k in _FALLBACK_NODE_KEYS:
            matched_keys.add(k)
        for e in _BRIEF_EDGE_DEFS:
            ek = f"{e['source']}|{e['relationshipType']}|{e['target']}"
            if ek in _FALLBACK_EDGE_KEYS and e not in selected_edges:
                selected_edges.append(e)

    # Pull in nodes required by edges
    all_node_keys = set(matched_keys)
    for e in selected_edges:
        all_node_keys.add(e['source'])
        all_node_keys.add(e['target'])

    nodes = []
    for d in _BRIEF_NODE_DEFS:
        if d['canonicalKey'] not in all_node_keys:
            continue
        mention = _brief_find_sentence(sentences, d['patterns'], fallback)
        node = {
            'canonicalKey': d['canonicalKey'],
            'label': d['label'],
            'nodeType': d['nodeType'],
            'topic': d['topic'],
            'sentiment': d['sentiment'],
            'importance': d['importance'],
            'summary': d['summary'],
            'sourceSystem': source_system,
            'mentionText': mention,
        }
        if d.get('ticker'):
            node['ticker'] = d['ticker']
        if d.get('assetSymbol'):
            node['assetSymbol'] = d['assetSymbol']
        nodes.append(node)

    node_key_set = {n['canonicalKey'] for n in nodes}
    edges = []
    for e in selected_edges:
        if e['source'] not in node_key_set or e['target'] not in node_key_set:
            continue
        evidence = _brief_find_sentence(sentences, e['patterns'], fallback)
        edge = {
            'source': e['source'],
            'target': e['target'],
            'relationshipType': e['relationshipType'],
            'direction': e['direction'],
            'strength': e['strength'],
            'confidence': e['confidence'],
            'timeHorizon': e['timeHorizon'],
            'sentiment': e['sentiment'],
            'summary': e['summary'],
            'evidenceText': evidence,
        }
        if e.get('relatedStrategy'):
            edge['relatedStrategy'] = e['relatedStrategy']
        if e.get('tradeDirection'):
            edge['tradeDirection'] = e['tradeDirection']
        edges.append(edge)

    # Build top themes
    from collections import defaultdict
    edge_counts = defaultdict(int)
    node_topics = {n['canonicalKey']: n['topic'] for n in nodes}
    for e in edges:
        src_t = node_topics.get(e['source'])
        tgt_t = node_topics.get(e['target'])
        if src_t:
            edge_counts[src_t] += 1
        if tgt_t and tgt_t != src_t:
            edge_counts[tgt_t] += 1

    grouped = defaultdict(list)
    for n in nodes:
        grouped[n['topic']].append(n)

    ranked = sorted(
        [
            (topic, tnodes, sum(n['importance'] for n in tnodes) * 10 + edge_counts.get(topic, 0) * 4)
            for topic, tnodes in grouped.items()
        ],
        key=lambda x: (-x[2], x[0]),
    )
    highest = ranked[0][2] if ranked else 1
    top_themes = [
        {
            'key': f'theme:{topic}',
            'label': _TOPIC_LABELS.get(topic, topic),
            'topic': topic,
            'score': max(1, round((score / highest) * 100)),
            'summary': _TOPIC_SUMMARIES.get(topic, ''),
            'nodeKeys': [n['canonicalKey'] for n in sorted(tnodes, key=lambda n: -n['importance'])],
        }
        for topic, tnodes, score in ranked[:4]
    ]

    extracted_graph = {'nodes': nodes, 'edges': edges}
    return extracted_graph, top_themes


def _build_graph_json(extracted_graph, base_graph_json, briefing_date):
    """Merge extracted nodes/edges on top of the base cumulative graph. Returns graph_json dict."""
    now_ts = datetime.now(timezone.utc).isoformat()

    # Index existing nodes by canonicalKey
    existing_nodes = {n['canonicalKey']: n for n in base_graph_json.get('nodes', [])}
    existing_edges = {}
    for e in base_graph_json.get('edges', []):
        key = f"{e['sourceNodeId']}|{e['targetNodeId']}|{e['relationshipType']}|{e['direction']}"
        existing_edges[key] = e

    # Upsert nodes
    for ext_node in extracted_graph.get('nodes', []):
        ck = ext_node['canonicalKey']
        if ck in existing_nodes:
            n = existing_nodes[ck]
            n['lastSeen'] = max(n.get('lastSeen', briefing_date), briefing_date)
            n['mentionCount'] = n.get('mentionCount', 1) + 1
            n['importance'] = max(n.get('importance', 1), ext_node.get('importance', 3))
            n['updatedAt'] = now_ts
        else:
            existing_nodes[ck] = {
                'id': str(uuid.uuid4()),
                'canonicalKey': ck,
                'label': ext_node['label'],
                'nodeType': ext_node['nodeType'],
                'topic': ext_node['topic'],
                'sentiment': ext_node['sentiment'],
                'importance': ext_node['importance'],
                'summary': ext_node['summary'],
                'firstSeen': briefing_date,
                'lastSeen': briefing_date,
                'mentionCount': 1,
                'createdAt': now_ts,
                'updatedAt': now_ts,
                **({'ticker': ext_node['ticker']} if ext_node.get('ticker') else {}),
                **({'assetSymbol': ext_node['assetSymbol']} if ext_node.get('assetSymbol') else {}),
                **({'sourceSystem': ext_node['sourceSystem']} if ext_node.get('sourceSystem') else {}),
            }

    node_id_by_key = {ck: n['id'] for ck, n in existing_nodes.items()}

    # Upsert edges
    for ext_edge in extracted_graph.get('edges', []):
        src_id = node_id_by_key.get(ext_edge['source'])
        tgt_id = node_id_by_key.get(ext_edge['target'])
        if not src_id or not tgt_id or src_id == tgt_id:
            continue
        direction = ext_edge['direction']
        # Canonicalize undirected/bidirectional by sorted key
        if direction != 'directed' and src_id > tgt_id:
            src_id, tgt_id = tgt_id, src_id
        ekey = f"{src_id}|{tgt_id}|{ext_edge['relationshipType']}|{direction}"
        if ekey in existing_edges:
            e = existing_edges[ekey]
            e['strength'] = min(5, max(e.get('strength', 1), ext_edge.get('strength', 1)) + 1)
            e['lastSeen'] = max(e.get('lastSeen', briefing_date), briefing_date)
            e['mentionCount'] = e.get('mentionCount', 1) + 1
            e['updatedAt'] = now_ts
        else:
            existing_edges[ekey] = {
                'id': str(uuid.uuid4()),
                'sourceNodeId': src_id,
                'targetNodeId': tgt_id,
                'relationshipType': ext_edge['relationshipType'],
                'direction': direction,
                'strength': ext_edge.get('strength', 1),
                'confidence': ext_edge.get('confidence', 0.5),
                'timeHorizon': ext_edge.get('timeHorizon', 'unknown'),
                'sentiment': ext_edge.get('sentiment', 'neutral'),
                'summary': ext_edge.get('summary', ''),
                'firstSeen': briefing_date,
                'lastSeen': briefing_date,
                'mentionCount': 1,
                'createdAt': now_ts,
                'updatedAt': now_ts,
                **({'relatedStrategy': ext_edge['relatedStrategy']} if ext_edge.get('relatedStrategy') else {}),
                **({'tradeDirection': ext_edge['tradeDirection']} if ext_edge.get('tradeDirection') else {}),
            }

    return {
        'nodes': list(existing_nodes.values()),
        'edges': list(existing_edges.values()),
    }


def _derive_brief_title(raw_text):
    first_line = next(
        (ln.strip() for ln in raw_text.splitlines() if ln.strip()), ''
    )
    if first_line and len(first_line) <= 96:
        return first_line[:240]
    return 'Morning Intelligence Brief'


def _normalize_brief_sources(raw_sources):
    """Reduce a sources payload to a clean list of short publisher labels.

    Accepts either a list of strings or a single string. The string form may be
    a flat comma list ("CNBC, Reuters") or a multi-line "Sources & Context"
    block where each line is `- Publisher (date) — takeaway — https://url`. We
    keep only the publisher label: split on newlines first, then commas/
    semicolons, strip markdown bullets, and drop everything from the first
    separator (em dash, " - ", or a URL) onward so a node's sourceSystem stamp
    stays a clean attribution, not a wall of prose and links.
    """
    # Build candidate lines. Multi-line input is one source per line (commas
    # there are intra-line prose); a flat single-line string is a comma list.
    lines = []
    if isinstance(raw_sources, str):
        lines = raw_sources.splitlines() if '\n' in raw_sources \
            else re.split(r'[;,]+', raw_sources)
    elif isinstance(raw_sources, (list, tuple)):
        for item in raw_sources:
            text = str(item)
            lines.extend(text.splitlines() if '\n' in text else [text])

    labels = []
    seen = set()
    for line in lines:
        label = line.strip()
        if not label:
            continue
        # Strip leading markdown bullet/heading and surrounding emphasis stars
        label = re.sub(r'^\s*(?:#+|\*+|[-•])\s*', '', label).strip().strip('*').strip()
        # Skip the section header line itself
        if re.match(r'(?i)^sources?\b.*context', label) and len(label) < 40:
            continue
        # Keep only the publisher: cut at the first em/en dash, " - ", or URL
        label = re.split(r'\s+[—–]\s+|\s+-\s+|https?://', label, maxsplit=1)[0]
        # Drop a trailing date parenthetical like "(Jun 17)"
        label = re.sub(r'\s*\([^)]*\)\s*$', '', label)
        label = label.strip().strip('.,;:').strip()
        if not label:
            continue
        label = label[:60]
        key = label.lower()
        if key in seen:
            continue
        seen.add(key)
        labels.append(label)
        if len(labels) >= 12:
            break
    return labels


def _derive_editorial_dek(raw_text):
    """Extract a ~180-char standfirst from the first substantive sentence."""
    for line in raw_text.splitlines():
        line = line.strip()
        # Skip the heading line (starts with "BCS Briefing"), even when the
        # source wrapped it in markdown bold ("**BCS Briefing ...**").
        bare = line.strip('*').strip()
        if not line or bare.startswith('BCS Briefing') or line.startswith('#'):
            continue
        # Strip markdown bold markers
        line = re.sub(r'\*\*[^*]+\*\*:\s*', '', line).strip()
        if len(line) > 30:
            return line[:180].rstrip(' .,') + ('…' if len(line) > 180 else '')
    return ''


def _estimate_read_minutes(raw_text):
    words = len(raw_text.split())
    return max(1, round(words / 200))


def _editorial_title(title, edition):
    """Edition-correct title for the public editorial_briefings row.

    The internal `title` carried through ingest can be the morning brief's
    title reused for continuity (see the post-market `existing_title`
    fallback above) or a stray markdown-bold wrapper from the source text.
    Neither should leak onto the public Briefing Desk: force the
    Pre-Market/Post-Market tag to match `edition` and strip a "**...**" wrap.
    """
    t = (title or '').strip()
    if t.startswith('**') and t.endswith('**') and len(t) > 4:
        t = t[2:-2].strip()
    label = 'Post-Market' if edition == 'postmarket' else 'Pre-Market'
    t = re.sub(r'\(Pre-Market\)|\(Post-Market\)', f'({label})', t, flags=re.IGNORECASE)
    return t[:240]


@app.route('/api/morning-brief/ingest', methods=['POST'])
def morning_brief_ingest():
    """Auto-ingest a morning brief into the Daily Thought Web and editorial_briefings."""
    ingest_key = os.environ.get('MORNING_BRIEF_INGEST_KEY', '')
    if not ingest_key or request.headers.get('X-Api-Key') != ingest_key:
        return jsonify({'error': 'Unauthorized'}), 401

    if not _supabase:
        return jsonify({'error': 'Supabase not configured'}), 503

    data = request.get_json(silent=True) or {}
    raw_text = (data.get('raw_text') or '').strip()
    if not raw_text:
        return jsonify({'error': 'raw_text is required'}), 400

    briefing_type = (data.get('briefing_type') or 'pre').strip().lower()
    if briefing_type not in ('pre', 'post'):
        return jsonify({'error': "briefing_type must be 'pre' or 'post'"}), 400

    from datetime import date as _date_cls
    today_str = str(_date_cls.today())
    briefing_date = (data.get('briefing_date') or today_str).strip()
    if not re.match(r'^\d{4}-\d{2}-\d{2}$', briefing_date):
        return jsonify({'error': 'briefing_date must be YYYY-MM-DD'}), 400

    # 'pre' → 'morning', 'post' → 'postmarket'
    briefing_type = (data.get('briefing_type') or 'pre').strip().lower()
    edition = 'morning' if briefing_type in ('pre', 'morning') else 'postmarket'

    title = (data.get('title') or _derive_brief_title(raw_text)).strip()[:240]
    sources = _normalize_brief_sources(data.get('sources', []))
    source_system = ', '.join(sources) if sources else 'BCS Briefing'

    try:
        # Look up today's snapshot (+ linked briefing) so a post-market brief can
        # extend it rather than overwrite it.
        today_snapshot = (
            _supabase.table('daily_snapshots')
            .select('graph_json, briefing_id')
            .eq('snapshot_date', briefing_date)
            .limit(1)
            .execute()
        )
        today_row = today_snapshot.data[0] if today_snapshot.data else None

        if briefing_type == 'post' and today_row:
            # EXTEND today: graph delta merges onto today's existing graph, and
            # the post text is appended under a "Post-Market Update" header.
            base_graph_json = today_row.get('graph_json') or {}
            # Pull the morning brief's text/title to append to and preserve.
            existing_text = ''
            existing_title = ''
            brief_id = today_row.get('briefing_id')
            if brief_id:
                existing_brief = (
                    _supabase.table('briefings')
                    .select('raw_text, title')
                    .eq('id', brief_id)
                    .limit(1)
                    .execute()
                )
                if existing_brief.data:
                    existing_text = existing_brief.data[0].get('raw_text') or ''
                    existing_title = existing_brief.data[0].get('title') or ''
            # Strip any prior post-market block so re-runs don't stack up.
            lead = existing_text.find(_POST_MARKET_MARKER)
            if lead != -1:
                existing_text = existing_text[:lead].rstrip()
            stored_text = (
                existing_text
                + f"{_POST_MARKET_MARKER} — {briefing_date}**\n"
                + raw_text
            ).strip() if existing_text else raw_text
            if existing_title:
                title = existing_title[:240]
            source_type = 'post_market'
            # Extract only the post delta so today's graph grows, not double-counts.
            extracted_graph, _ = _brief_extract(raw_text, briefing_date, title, source_system)
            # Recompute themes from the full combined text for an up-to-date snapshot.
            _, top_themes = _brief_extract(stored_text, briefing_date, title, source_system)
        else:
            # pre-market (or post with no prior snapshot): merge onto the previous
            # day's cumulative graph — the standard start-of-day snapshot.
            prev_snapshot = (
                _supabase.table('daily_snapshots')
                .select('graph_json, snapshot_date')
                .lt('snapshot_date', briefing_date)
                .order('snapshot_date', desc=True)
                .limit(1)
                .execute()
            )
            base_graph_json = {}
            if prev_snapshot.data:
                base_graph_json = prev_snapshot.data[0].get('graph_json') or {}
            stored_text = raw_text
            source_type = 'post_market' if briefing_type == 'post' else 'morning_brief'
            extracted_graph, top_themes = _brief_extract(raw_text, briefing_date, title, source_system)

        graph_json = _build_graph_json(extracted_graph, base_graph_json, briefing_date)

        _supabase.rpc('save_thought_web_snapshot', {
            'p_briefing_date': briefing_date,
            'p_title': title,
            'p_raw_text': stored_text,
            'p_source_type': source_type,
            'p_extracted_graph': extracted_graph,
            'p_graph_json': graph_json,
            'p_top_themes': top_themes,
        }).execute()

        # Dual-write to editorial_briefings so the /briefings page picks it up.
        # Upsert on slug so re-running the same day updates rather than errors.
        slug = f'bcs-{edition}-{briefing_date}'
        _supabase.table('editorial_briefings').upsert({
            'slug': slug,
            'edition': edition,
            'title': _editorial_title(title, edition),
            'dek': _derive_editorial_dek(raw_text),
            'body': raw_text,
            'tickers': ['AAPL', 'AMZN', 'META', 'NVDA', 'SPY', 'TSLA'],
            'read_minutes': _estimate_read_minutes(raw_text),
            'status': 'published',
            'published_at': f'{briefing_date}T09:00:00+00:00' if edition == 'morning' else f'{briefing_date}T21:35:00+00:00',
        }, on_conflict='slug').execute()

        return jsonify({
            'success': True,
            'briefing_type': briefing_type,
            'snapshot_date': briefing_date,
            'nodes': len(graph_json['nodes']),
            'edges': len(graph_json['edges']),
            'themes': len(top_themes),
        })

    except Exception as exc:
        app.logger.error(f'[bcs-briefing] ingest failed: {exc}')
        return jsonify({'error': str(exc)}), 500


# ============================================
# HTML TEMPLATES
# ============================================

ADMIN_LOGIN_HTML = '''
<!DOCTYPE html>
<html>
<head>
    <title>Admin Login - Blue Chip Signals</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #0a0e27;
            color: #fff;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
        }
        .login-box {
            background: rgba(26, 31, 46, 0.8);
            border: 1px solid rgba(179, 161, 125, 0.3);
            border-radius: 16px;
            padding: 3rem;
            width: 100%;
            max-width: 400px;
        }
        h1 {
            color: #b3a17d;
            margin-bottom: 2rem;
            text-align: center;
        }
        input {
            width: 100%;
            padding: 1rem;
            background: rgba(179, 161, 125, 0.1);
            border: 1px solid rgba(179, 161, 125, 0.3);
            border-radius: 8px;
            color: #fff;
            margin-bottom: 1rem;
            font-size: 1rem;
        }
        input:focus {
            outline: none;
            border-color: #b3a17d;
        }
        button {
            width: 100%;
            padding: 1rem;
            background: linear-gradient(135deg, #b3a17d, #E2CFB5);
            color: #000;
            border: none;
            border-radius: 8px;
            font-size: 1rem;
            font-weight: 600;
            cursor: pointer;
        }
        button:hover {
            transform: translateY(-2px);
        }
        .error {
            color: #ff3b3b;
            margin-bottom: 1rem;
            text-align: center;
        }
    </style>
</head>
<body>
    <div class="login-box">
        <h1>Admin Login</h1>
        {% if error %}
        <p class="error">Invalid password. Please try again.</p>
        {% endif %}
        <form method="POST">
            <input type="password" name="password" placeholder="Enter admin password" required>
            <button type="submit">Login</button>
        </form>
    </div>
</body>
</html>
'''

ADMIN_DASHBOARD_HTML = '''
<!DOCTYPE html>
<html>
<head>
    <title>Admin Dashboard - Blue Chip Signals</title>
    <link rel="stylesheet" href="https://bluechipsignals.online/assets/css/fontawesome-subset.css">
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { 
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #0a0e27;
            color: #fff;
            padding: 2rem;
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 2rem;
        }
        h1 { color: #b3a17d; }
        .stats {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 1rem;
            margin-bottom: 2rem;
        }
        .stat-card {
            background: rgba(179, 161, 125, 0.1);
            border: 1px solid rgba(179, 161, 125, 0.3);
            border-radius: 10px;
            padding: 1.5rem;
        }
        .stat-value {
            font-size: 2rem;
            font-weight: bold;
            color: #b3a17d;
        }
        .stat-label {
            color: #aaa;
            font-size: 0.9rem;
        }
        .signals-table {
            background: rgba(26, 31, 46, 0.5);
            border-radius: 10px;
            padding: 1.5rem;
            overflow-x: auto;
        }
        table {
            width: 100%;
            border-collapse: collapse;
        }
        th, td {
            padding: 1rem;
            text-align: left;
            border-bottom: 1px solid rgba(179, 161, 125, 0.2);
        }
        th {
            color: #b3a17d;
            font-weight: 600;
        }
        .btn {
            padding: 0.6rem 1.2rem;
            background: linear-gradient(135deg, #b3a17d, #E2CFB5);
            color: #000;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            text-decoration: none;
            display: inline-block;
            font-weight: 600;
        }
        .btn:hover {
            transform: translateY(-2px);
        }
        .logout-btn {
            background: rgba(255, 59, 59, 0.2);
            color: #ff3b3b;
            border: 1px solid #ff3b3b;
        }
        .danger-btn {
            background: rgba(255, 59, 59, 0.15);
            color: #ff3b3b;
            border: 1px solid rgba(255,59,59,0.4);
            padding: 0.35rem 0.75rem;
            border-radius: 6px;
            cursor: pointer;
            font-size: 0.8rem;
            font-weight: 600;
        }
        .danger-btn:hover { background: rgba(255,59,59,0.28); }
        .edit-btn {
            background: rgba(179, 161, 125, 0.15);
            color: #b3a17d;
            border: 1px solid rgba(179,161,125,0.4);
            padding: 0.35rem 0.75rem;
            border-radius: 6px;
            cursor: pointer;
            font-size: 0.8rem;
            font-weight: 600;
            text-decoration: none;
            display: inline-block;
            margin-right: 0.4rem;
        }
        .edit-btn:hover { background: rgba(179,161,125,0.28); }
        .stock-badge {
            padding: 0.3rem 0.8rem;
            border-radius: 5px;
            font-weight: bold;
            font-size: 0.9rem;
        }
        .stock-tsla { background: #E82127; }
        .stock-meta { background: #1877F2; }
        .stock-aapl { background: #999999; }
        .stock-spy { background: #b3a17d; color: #000; }
        .stock-nvda { background: #76B900; }
        .stock-amzn { background: #FF9900; }
        .clear-bar {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 1rem;
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>Admin Dashboard</h1>
        <div>
            <a href="/admin/post-signal" class="btn" style="margin-right: 0.75rem;">Post Signal</a>
            <a href="/admin/manage-signals" class="btn" style="margin-right: 0.75rem; background: rgba(91,158,255,0.15); color: #5b9eff; border: 1px solid rgba(91,158,255,0.4);">Manage Signals</a>
            <a href="/admin/demo-accounts" class="btn" style="margin-right: 0.75rem; background: rgba(201,176,55,0.15); color: #c9b037; border: 1px solid rgba(201,176,55,0.4);">Demo Accounts</a>
            <a href="/admin/logout" class="btn logout-btn">Logout</a>
        </div>
    </div>
    
    <div class="stats">
        <div class="stat-card">
            <div class="stat-value">{{ total_signals }}</div>
            <div class="stat-label">Total Signals</div>
        </div>
        <div class="stat-card">
            <div class="stat-value">{{ signals_today }}</div>
            <div class="stat-label">Signals Today</div>
        </div>
    </div>
    
    <div class="signals-table">
        <div class="clear-bar">
            <h2 style="color: #b3a17d;">Recent Signals</h2>
            <button class="danger-btn" onclick="clearAllSignals()">🗑 Clear All Signals</button>
        </div>
        <table>
            <thead>
                <tr>
                    <th>Stock</th>
                    <th>Price</th>
                    <th>VWAP</th>
                    <th>MFI</th>
                    <th>Contract</th>
                    <th>Strike</th>
                    <th>Premium</th>
                    <th>Time</th>
                    <th></th>
                </tr>
            </thead>
            <tbody id="signals-tbody">
                {% for signal in recent_signals %}
                <tr id="row-{{ signal.doc_id or signal.sqlite_id }}">
                    <td><span class="stock-badge stock-{{ signal.stock|lower }}">{{ signal.stock }}</span></td>
                    <td>${{ "%.2f"|format(signal.price) }}</td>
                    <td>${{ "%.2f"|format(signal.vwap) }}</td>
                    <td>{{ "%.2f"|format(signal.mfi) }}</td>
                    <td>{{ signal.contract_type }}</td>
                    <td>${{ "%.2f"|format(signal.strike) }}</td>
                    <td>${{ "%.2f"|format(signal.premium) }}</td>
                    <td>{{ signal.timestamp }}</td>
                    <td style="white-space:nowrap;">
                        <a href="/admin/manage-signals/{{ signal.doc_id }}/edit" class="edit-btn">Edit</a>
                        <form method="POST" action="/admin/manage-signals/{{ signal.doc_id }}/delete"
                              style="display:inline;" onsubmit="return confirm('Delete this signal?');">
                            <button type="submit" class="danger-btn">Delete</button>
                        </form>
                    </td>
                </tr>
                {% endfor %}
            </tbody>
        </table>
    </div>
    <script>
        async function deleteSignal(id) {
            if (!confirm('Delete signal #' + id + '?')) return;
            const res = await fetch('/api/signals/' + id, { method: 'DELETE' });
            if (res.ok) {
                document.getElementById('row-' + id)?.remove();
            } else {
                alert('Failed to delete signal.');
            }
        }
        async function clearAllSignals() {
            if (!confirm('Delete ALL signals? This cannot be undone.')) return;
            const res = await fetch('/api/signals/all', { method: 'DELETE' });
            if (res.ok) {
                document.getElementById('signals-tbody').innerHTML =
                    '<tr><td colspan="9" style="color:#aaa;text-align:center;padding:1.5rem;">No signals</td></tr>';
            } else {
                alert('Failed to clear signals.');
            }
        }
    </script>
</body>
</html>
'''

DEMO_ACCOUNTS_HTML = '''
<!DOCTYPE html>
<html>
<head>
    <title>Demo Accounts - Admin</title>
    <link rel="stylesheet" href="https://bluechipsignals.online/assets/css/fontawesome-subset.css">
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            background: #0a0e27; color: #fff; padding: 2rem;
        }
        .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem; }
        h1 { color: #b3a17d; }
        .btn {
            padding: 0.6rem 1.2rem;
            background: linear-gradient(135deg, #b3a17d, #E2CFB5);
            color: #000; border: none; border-radius: 8px;
            cursor: pointer; text-decoration: none;
            display: inline-block; font-weight: 600;
        }
        .btn:hover { transform: translateY(-2px); }
        .btn-ghost {
            background: rgba(179,161,125,0.12);
            color: #b3a17d;
            border: 1px solid rgba(179,161,125,0.35);
        }
        .logout-btn { background: rgba(255,59,59,0.2); color: #ff3b3b; border: 1px solid #ff3b3b; }
        .card {
            background: rgba(26,31,46,0.7);
            border: 1px solid rgba(179,161,125,0.2);
            border-radius: 12px; padding: 1.75rem; margin-bottom: 1.5rem;
        }
        h2 { color: #b3a17d; margin-bottom: 1rem; font-size: 1rem; text-transform: uppercase; letter-spacing: 0.06em; }
        .form-row { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }
        input[type="email"] {
            flex: 1; min-width: 220px;
            padding: 0.7rem 1rem;
            background: rgba(179,161,125,0.08);
            border: 1px solid rgba(179,161,125,0.3);
            border-radius: 8px; color: #fff; font-size: 0.95rem;
        }
        input[type="email"]:focus { outline: none; border-color: #b3a17d; }
        .msg-success {
            background: rgba(46,125,50,0.15); border: 1px solid rgba(76,175,80,0.3);
            color: #81c784; border-radius: 8px; padding: 0.7rem 1rem; margin-bottom: 1rem;
        }
        .msg-error {
            background: rgba(255,59,59,0.12); border: 1px solid rgba(255,59,59,0.3);
            color: #ff6b6b; border-radius: 8px; padding: 0.7rem 1rem; margin-bottom: 1rem;
        }
        .demo-list { display: flex; flex-direction: column; gap: 0.6rem; }
        .demo-row {
            display: flex; align-items: center; justify-content: space-between;
            background: rgba(201,176,55,0.07); border: 1px solid rgba(201,176,55,0.2);
            border-radius: 8px; padding: 0.75rem 1rem; gap: 1rem;
        }
        .demo-email { color: #c9b037; font-weight: 600; font-size: 0.9rem; }
        .demo-uid   { color: rgba(255,255,255,0.3); font-size: 0.72rem; font-family: monospace; }
        .remove-btn {
            background: rgba(255,59,59,0.12); color: #ff6b6b;
            border: 1px solid rgba(255,59,59,0.3); border-radius: 6px;
            padding: 0.3rem 0.8rem; cursor: pointer; font-size: 0.8rem; font-weight: 600;
            white-space: nowrap;
        }
        .remove-btn:hover { background: rgba(255,59,59,0.25); }
        .empty { color: rgba(255,255,255,0.3); font-size: 0.88rem; padding: 0.5rem 0; }
        .note { color: rgba(255,255,255,0.35); font-size: 0.78rem; margin-top: 0.75rem; line-height: 1.5; }
    </style>
</head>
<body>
    <div class="header">
        <h1><i class="fas fa-eye" style="color:#c9b037;margin-right:0.5rem;"></i> Demo Accounts</h1>
        <div>
            <a href="/admin/post-signal" class="btn btn-ghost" style="margin-right:0.75rem;">Post Signal</a>
            <a href="/admin" class="btn btn-ghost" style="margin-right:0.75rem;">Dashboard</a>
            <a href="/admin/logout" class="btn logout-btn">Logout</a>
        </div>
    </div>

    {% if message %}
    <div class="msg-success"><i class="fas fa-circle-check"></i> {{ message }}</div>
    {% endif %}
    {% if error %}
    <div class="msg-error"><i class="fas fa-circle-exclamation"></i> {{ error }}</div>
    {% endif %}

    <!-- Add demo account -->
    <div class="card">
        <h2>Make an Account a Demo</h2>
        <form method="POST" class="form-row">
            <input type="email" name="email" placeholder="user@example.com" required>
            <input type="hidden" name="action" value="add">
            <button type="submit" class="btn">Make Demo</button>
        </form>
        <p class="note">
            <i class="fas fa-circle-info"></i>
            The account must already exist in Supabase Auth.
            This sets <code>user_metadata.is_demo: true</code> so they see mock data on all pages.
        </p>
    </div>

    <!-- Current demo accounts -->
    <div class="card">
        <h2>Current Demo Accounts</h2>
        {% if demo_users %}
        <div class="demo-list">
            {% for u in demo_users %}
            <div class="demo-row">
                <div>
                    <div class="demo-email"><i class="fas fa-eye" style="font-size:0.75rem;margin-right:0.4rem;"></i>{{ u.email }}</div>
                    <div class="demo-uid">uid: {{ u.uid }}</div>
                </div>
                <form method="POST" style="margin:0;">
                    <input type="hidden" name="email" value="{{ u.email }}">
                    <input type="hidden" name="action" value="remove">
                    <button type="submit" class="remove-btn" onclick="return confirm(\'Remove demo status from {{ u.email }}?\')">
                        <i class="fas fa-xmark"></i> Remove
                    </button>
                </form>
            </div>
            {% endfor %}
        </div>
        {% else %}
        <p class="empty">No demo accounts configured yet.</p>
        {% endif %}
    </div>
</body>
</html>
'''

POST_SIGNAL_HTML = '''
<!DOCTYPE html>
<html>
<head>
    <title>Post Signal - Admin</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #0a0e27;
            color: #fff;
            padding: 2rem;
        }
        .container { max-width: 800px; margin: 0 auto; }
        h1 { color: #b3a17d; margin-bottom: 2rem; }
        .form-group { margin-bottom: 1.5rem; }
        label { display: block; margin-bottom: 0.5rem; color: #b3a17d; }
        input, select {
            width: 100%;
            padding: 0.8rem;
            background: rgba(179, 161, 125, 0.1);
            border: 1px solid rgba(179, 161, 125, 0.3);
            border-radius: 8px;
            color: #fff;
            font-size: 1rem;
        }
        button {
            padding: 1rem 2rem;
            background: linear-gradient(135deg, #b3a17d, #E2CFB5);
            color: #000;
            border: none;
            border-radius: 8px;
            font-weight: 600;
            cursor: pointer;
        }
        .back-btn {
            background: rgba(179, 161, 125, 0.2);
            color: #b3a17d;
            margin-left: 1rem;
            text-decoration: none;
            display: inline-block;
            padding: 1rem 2rem;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>Post New Signal</h1>
        <form method="POST">
            <div class="form-group">
                <label for="stock">Stock Symbol</label>
                <input type="text" name="stock" id="stock" placeholder="e.g. AAPL, SPY, NVDA"
                       required style="text-transform:uppercase;">
            </div>
            <div class="form-group">
                <label for="price">Price</label>
                <input type="number" step="0.01" name="price" id="price" required>
            </div>
            <div class="form-group">
                <label for="vwap">VWAP</label>
                <input type="number" step="0.01" name="vwap" id="vwap" required>
            </div>
            <div class="form-group">
                <label for="mfi">MFI</label>
                <input type="number" step="0.01" name="mfi" id="mfi" required>
            </div>
            <div class="form-group">
                <label for="contract_type">Contract Type</label>
                <select name="contract_type" id="contract_type" required>
                    <option value="Call">Call</option>
                    <option value="Put">Put</option>
                </select>
            </div>
            <div class="form-group">
                <label for="strike">Strike Price</label>
                <input type="number" step="0.01" name="strike" id="strike" required>
            </div>
            <div class="form-group">
                <label for="premium">Premium</label>
                <input type="number" step="0.01" name="premium" id="premium" required>
            </div>
            <div class="form-group">
                <label for="expiration">Expiration (YYYY-MM-DD)</label>
                <input type="date" name="expiration" id="expiration" required>
            </div>
            <div class="form-group">
                <label for="volume">Volume (Optional)</label>
                <input type="number" name="volume" id="volume" placeholder="0">
            </div>
            <button type="submit">Post Signal</button>
            <a href="/admin" class="back-btn">Back to Dashboard</a>
        </form>
    </div>
</body>
</html>
'''

MANAGE_SIGNALS_HTML = '''
<!DOCTYPE html>
<html>
<head>
    <title>Manage Signals - Admin</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #0a0e27; color: #fff; padding: 2rem;
        }
        .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem; }
        h1 { color: #b3a17d; }
        .btn {
            padding: 0.6rem 1.2rem;
            background: linear-gradient(135deg, #b3a17d, #E2CFB5);
            color: #000; border: none; border-radius: 8px;
            cursor: pointer; text-decoration: none; display: inline-block; font-weight: 600;
        }
        .btn:hover { opacity: 0.9; }
        .back-btn {
            background: rgba(179,161,125,0.15); color: #b3a17d;
            border: 1px solid rgba(179,161,125,0.3);
        }
        .table-wrap { background: rgba(26,31,46,0.5); border-radius: 10px; padding: 1.5rem; overflow-x: auto; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: 0.9rem 1rem; text-align: left; border-bottom: 1px solid rgba(179,161,125,0.15); }
        th { color: #b3a17d; font-weight: 600; }
        .stock-badge {
            padding: 0.25rem 0.7rem; border-radius: 5px; font-weight: bold; font-size: 0.85rem;
            background: rgba(179,161,125,0.2); color: #b3a17d;
        }
        .edit-btn {
            background: rgba(179,161,125,0.15); color: #b3a17d;
            border: 1px solid rgba(179,161,125,0.4);
            padding: 0.3rem 0.7rem; border-radius: 6px; font-size: 0.8rem;
            font-weight: 600; text-decoration: none; display: inline-block; margin-right: 0.4rem;
        }
        .edit-btn:hover { background: rgba(179,161,125,0.28); }
        .danger-btn {
            background: rgba(255,59,59,0.15); color: #ff3b3b;
            border: 1px solid rgba(255,59,59,0.4);
            padding: 0.3rem 0.7rem; border-radius: 6px; cursor: pointer;
            font-size: 0.8rem; font-weight: 600;
        }
        .danger-btn:hover { background: rgba(255,59,59,0.28); }
        .error { color: #ff3b3b; margin-bottom: 1rem; }
        .empty { color: #aaa; text-align: center; padding: 2rem; }
    </style>
</head>
<body>
    <div class="header">
        <h1>Manage Signals (Supabase)</h1>
        <a href="/admin" class="btn back-btn">← Back to Dashboard</a>
    </div>
    {% if error %}
    <p class="error">Error: {{ error }}</p>
    {% endif %}
    <div class="table-wrap">
        <table>
            <thead>
                <tr>
                    <th>Stock</th>
                    <th>Price</th>
                    <th>Contract</th>
                    <th>Strike</th>
                    <th>Premium</th>
                    <th>Expiration</th>
                    <th>Time</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
                {% for s in signals %}
                <tr id="row-{{ s.doc_id }}">
                    <td><span class="stock-badge">{{ s.stock }}</span></td>
                    <td>${{ "%.2f"|format(s.price) }}</td>
                    <td>{{ s.contract_type }}</td>
                    <td>${{ "%.2f"|format(s.strike) }}</td>
                    <td>${{ "%.2f"|format(s.premium) }}</td>
                    <td>{{ s.expiration }}</td>
                    <td>{{ s.timestamp }}</td>
                    <td style="white-space:nowrap;">
                        <a href="/admin/manage-signals/{{ s.doc_id }}/edit" class="edit-btn">Edit</a>
                        <form method="POST" action="/admin/manage-signals/{{ s.doc_id }}/delete"
                              style="display:inline;"
                              onsubmit="return confirm('Delete this signal?');">
                            <button type="submit" class="danger-btn">Delete</button>
                        </form>
                    </td>
                </tr>
                {% else %}
                <tr><td colspan="8" class="empty">No signals in bcs_signals (check Railway env + Supabase).</td></tr>
                {% endfor %}
            </tbody>
        </table>
    </div>
</body>
</html>
'''

EDIT_SIGNAL_HTML = '''
<!DOCTYPE html>
<html>
<head>
    <title>Edit Signal - Admin</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #0a0e27;
            color: #fff;
            padding: 2rem;
        }
        .container { max-width: 800px; margin: 0 auto; }
        h1 { color: #b3a17d; margin-bottom: 0.5rem; }
        .subtitle { color: #aaa; margin-bottom: 2rem; font-size: 0.9rem; }
        .form-group { margin-bottom: 1.5rem; }
        label { display: block; margin-bottom: 0.5rem; color: #b3a17d; }
        input, select {
            width: 100%;
            padding: 0.8rem;
            background: rgba(179, 161, 125, 0.1);
            border: 1px solid rgba(179, 161, 125, 0.3);
            border-radius: 8px;
            color: #fff;
            font-size: 1rem;
        }
        .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
        button[type="submit"] {
            padding: 1rem 2rem;
            background: linear-gradient(135deg, #b3a17d, #E2CFB5);
            color: #000;
            border: none;
            border-radius: 8px;
            font-weight: 600;
            cursor: pointer;
        }
        button[type="submit"]:hover { opacity: 0.9; }
        .back-btn {
            background: rgba(179, 161, 125, 0.2);
            color: #b3a17d;
            border: 1px solid rgba(179,161,125,0.3);
            margin-left: 1rem;
            text-decoration: none;
            display: inline-block;
            padding: 1rem 2rem;
            border-radius: 8px;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>Edit Signal{% if signal.id %} #{{ signal.id }}{% endif %}</h1>
        <p class="subtitle">Changes are saved immediately and reflected on the website.</p>
        <form method="POST" {% if form_action %}action="{{ form_action }}"{% endif %}>
            <div class="form-group">
                <label for="stock">Stock Symbol</label>
                <input type="text" name="stock" id="stock"
                       value="{{ signal.stock }}" required style="text-transform:uppercase;">
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label for="price">Price ($)</label>
                    <input type="number" step="0.01" name="price" id="price"
                           value="{{ signal.price }}" required>
                </div>
                <div class="form-group">
                    <label for="vwap">VWAP ($)</label>
                    <input type="number" step="0.01" name="vwap" id="vwap"
                           value="{{ signal.vwap }}" required>
                </div>
            </div>
            <div class="form-group">
                <label for="mfi">MFI</label>
                <input type="number" step="0.01" name="mfi" id="mfi"
                       value="{{ signal.mfi }}" required>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label for="contract_type">Contract Type</label>
                    <select name="contract_type" id="contract_type" required>
                        <option value="Call" {{ 'selected' if signal.contract_type == 'Call' }}>Call</option>
                        <option value="Put"  {{ 'selected' if signal.contract_type == 'Put'  }}>Put</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="strike">Strike Price ($)</label>
                    <input type="number" step="0.01" name="strike" id="strike"
                           value="{{ signal.strike_price }}" required>
                </div>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label for="premium">Premium ($)</label>
                    <input type="number" step="0.01" name="premium" id="premium"
                           value="{{ signal.premium }}" required>
                </div>
                <div class="form-group">
                    <label for="volume">Volume</label>
                    <input type="number" name="volume" id="volume"
                           value="{{ signal.volume }}">
                </div>
            </div>
            <div class="form-group">
                <label for="expiration">Expiration Date</label>
                <input type="date" name="expiration" id="expiration"
                       value="{{ signal.expiration }}" required>
            </div>
            <div class="form-group">
                <label for="signal_timestamp">Signal Date &amp; Time (EST)</label>
                <input type="datetime-local" name="signal_timestamp" id="signal_timestamp"
                       value="{{ signal.timestamp_local }}" required>
            </div>
            <button type="submit">Save Changes</button>
            <a href="{{ form_action.rsplit('/', 2)[0] if form_action else '/admin' }}" class="back-btn">Cancel</a>
        </form>
    </div>
</body>
</html>
'''

if __name__ == '__main__':
    import os
    port = int(os.environ.get('PORT', 5001))
    print("\n🚀 Blue Chip Signals Backend Starting...")
    print(f"📊 Admin Panel: http://0.0.0.0:{port}/admin")
    print(f"📡 API: http://0.0.0.0:{port}/api/signals/new\n")
    app.run(debug=False, host='0.0.0.0', port=port)

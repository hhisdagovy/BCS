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
               status, tp1_at, tp2_at, exit_reason, exit_price, closed_at
        FROM signals
        ORDER BY timestamp DESC
        LIMIT ?
    ''', (limit,))

    signals = []
    for row in c.fetchall():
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
            'timestamp': row[10]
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
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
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
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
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

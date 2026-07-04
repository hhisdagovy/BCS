# harness-visible:2026-07-01T06:30:00Z
"""Blue Chip Signals Flask backend entrypoint."""

import os
import sys
import types
from pathlib import Path

from flask import Flask
from flask_cors import CORS

from app_state import state
from services.supabase_client import get_supabase, init_supabase, set_supabase

app = Flask(__name__)
REPO_ROOT = Path(__file__).resolve().parents[1]
state.app = app
state.repo_root = REPO_ROOT

FLASK_SECRET_KEY = os.environ.get('FLASK_SECRET_KEY', '')
if not FLASK_SECRET_KEY:
    raise RuntimeError(
        'FLASK_SECRET_KEY is not set. Refusing to start with an empty session signing key.'
    )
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
        app.logger.info('[BCS] Supabase client initialised — bcs_signals is the sole signal store.')
    else:
        app.logger.error(
            '[BCS] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — '
            'signal ingest, context patch, and member history require Supabase.'
        )
except Exception as _e:
    app.logger.error(f'[BCS] Supabase init failed: {_e}')

def _upsert_signal_to_supabase(external_id, stock, price, vwap, mfi, contract_type,
                               strike_price, premium, expiration, volume,
                               signal_title=None):
    """Insert into public.bcs_signals (service role bypasses RLS). Raises on failure."""
    if not _supabase:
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
    }
    try:
        _supabase.table('bcs_signals').upsert(payload, on_conflict='external_id').execute()
    except Exception as exc:
        app.logger.error(f'[BCS] Supabase signal upsert failed: {exc}')
        raise


def insert_signal(stock, price, vwap, mfi, contract_type, strike_price, premium, expiration,
                  volume=0, signal_title=None):
    """Write one signal to Supabase bcs_signals. Returns external_id (UUID string)."""
    external_id = str(uuid.uuid4())
    _upsert_signal_to_supabase(
        external_id, stock, price, vwap, mfi, contract_type,
        strike_price, premium, expiration, volume,
        signal_title=signal_title,
    )
    return external_id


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

    if not _supabase:
        return None, 'supabase_unconfigured'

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


def _save_context_json(signal_row_id, context_payload: dict):
    if not _supabase:
        raise RuntimeError('Supabase not configured — cannot save context_json')
    _supabase.table('bcs_signals').update({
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
    """Find the most recent matching signal in bcs_signals and apply updates."""
    if not _supabase:
        app.logger.error('[BCS] update_signal_status skipped — Supabase not configured')
        return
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
    except Exception as exc:
        app.logger.error(f'[BCS] Supabase update_signal_status failed: {exc}')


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


def _current_git_version():
    for env_name in ('RAILWAY_GIT_COMMIT_SHA', 'GITHUB_SHA'):
        value = os.environ.get(env_name, '').strip()
        if value:
            return value[:12]
    try:
        return subprocess.check_output(
            ['git', 'rev-parse', '--short', 'HEAD'],
            cwd=str(REPO_ROOT),
            text=True,
            stderr=subprocess.DEVNULL,
            timeout=2,
        ).strip() or 'unknown'
    except Exception:
        return 'unknown'


def _supabase_health_ok():
    if not _supabase:
        return False
    try:
        _supabase.table('bcs_signals').select('id').limit(1).execute()
        return True
    except Exception as exc:
        app.logger.warning(f'[BCS] Supabase health check failed: {exc}')
        return False


@app.route('/api/health')
def api_health():
    return jsonify({
        'ok': True,
        'supabase': _supabase_health_ok(),
        'version': _current_git_version(),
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
from routes.auth import (  # noqa: E402,F401
    _current_bearer_token,
    _json_error,
    _require_agents_staff,
    _supabase_staff_from_token,
    admin_required,
)
from routes.context import (  # noqa: E402,F401
    _context_polish_enabled,
    _count_signals_this_week,
    _fetch_briefing_voice_for_ticker,
    _find_signal_row_for_context,
    _gemini_context_model,
    _normalize_strike,
    _parse_context_json_field,
    _pick_context_match_row,
    _row_matches_contract,
    _save_context_json,
    patch_signal_context,
)
from routes.econ import (  # noqa: E402,F401
    econ_inflation,
    fred_calendar,
    fred_rate,
)
from routes.signals import (  # noqa: E402,F401
    UUID_RE,
    _signals_json_from_supabase_rows,
    _upsert_signal_to_supabase,
    create_signal,
    delete_all_signals,
    delete_signal,
    get_latest_signals,
    insert_signal,
    parse_close_message,
    parse_signal_message,
    parse_tp_message,
    telegram_webhook,
    update_signal_status,
)
from routes.admin import (  # noqa: E402,F401
    ADMIN_DASHBOARD_HTML,
    ADMIN_LOGIN_HTML,
    DEMO_ACCOUNTS_HTML,
    EDIT_SIGNAL_HTML,
    MANAGE_SIGNALS_HTML,
    POST_SIGNAL_HTML,
    admin_dashboard,
    admin_login,
    admin_logout,
    delete_supabase_signal,
    demo_accounts,
    edit_supabase_signal,
    manage_signals,
    post_signal,
)
from routes.briefing import morning_brief_ingest  # noqa: E402,F401


def __getattr__(name):
    if name == '_supabase':
        return get_supabase()
    raise AttributeError(name)


class _MainFlaskModule(types.ModuleType):
    def __setattr__(self, name, value):
        if name == '_supabase':
            set_supabase(value)
            return
        super().__setattr__(name, value)


sys.modules[__name__].__class__ = _MainFlaskModule


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5001))
    print('\nBlue Chip Signals Backend Starting...')
    print(f'Admin Panel: http://0.0.0.0:{port}/admin')
    print(f'API: http://0.0.0.0:{port}/api/signals/new\n')
    app.run(debug=False, host='0.0.0.0', port=port)

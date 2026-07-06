"""Agent command-center backend routes."""

import json
import os
import subprocess
import threading
from datetime import datetime, timezone

from flask import jsonify

from app_state import state
from routes.auth import _json_error, _require_agents_staff

app = state.app
REPO_ROOT = state.repo_root


REPO_ROOT = state.repo_root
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
    if state.supabase is None:
        return {'snapshot_id': None, 'run_id': None, 'error': 'Supabase service client is not configured.'}
    result = {'snapshot_id': None, 'run_id': None, 'error': None}
    try:
        snap = state.supabase.table('platform_snapshots').insert(snapshot).execute()
        snap_rows = getattr(snap, 'data', None) or []
        if snap_rows:
            result['snapshot_id'] = snap_rows[0].get('id')
        run = state.supabase.table('agent_runs').insert(run_row).execute()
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

@app.route('/')
def home():
    return jsonify({
        'status': 'online',
        'service': 'Blue Chip Signals Backend',
        'version': '1.0.0'
    })

# harness-visible:2026-07-01T06:30:00Z
"""Blue Chip Signals Flask backend entrypoint."""

import os
import subprocess
import sys
import types
from pathlib import Path

from flask import Flask, jsonify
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
CORS(app, resources={r'/api/*': {'origins': '*'}})

init_supabase(app)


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
    if state.supabase is None:
        return False
    try:
        state.supabase.table('bcs_signals').select('id').limit(1).execute()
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


@app.route('/api/ready')
def api_ready():
    supabase_ok = _supabase_health_ok()
    return jsonify({
        'ok': supabase_ok,
        'supabase': supabase_ok,
        'version': _current_git_version(),
    }), 200 if supabase_ok else 503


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
    _upsert_signal_to_supabase,
    create_signal,
    delete_all_signals,
    delete_signal,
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
from routes.sector import sector_constituents  # noqa: E402,F401
from routes.darkpool import darkpool_data  # noqa: E402,F401
from routes.scans import scans_total  # noqa: E402,F401
from routes.iceberg import iceberg_stats  # noqa: E402,F401
from routes.shadow_latest import shadow_latest_trades  # noqa: E402,F401
from routes.replay import replay_bars  # noqa: E402,F401
from routes.push import (  # noqa: E402,F401
    push_config,
    push_preferences,
    push_preferences_save,
    push_subscribe,
    push_test,
    push_unsubscribe,
)
from routes.public_snapshot import public_snapshot  # noqa: E402,F401
from routes.agents import home, run_production_ready  # noqa: E402,F401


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

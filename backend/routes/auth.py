"""Shared Flask auth helpers."""

from functools import wraps

from flask import jsonify, redirect, request, session

from app_state import state


def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not session.get('admin_logged_in'):
            return redirect('/admin/login')
        return f(*args, **kwargs)
    return decorated_function

def _json_error(message, status):
    return jsonify({'ok': False, 'error': message}), status


def _current_bearer_token():
    auth = request.headers.get('Authorization', '')
    if auth.lower().startswith('bearer '):
        return auth[7:].strip()
    return ''


def _supabase_staff_from_token(token):
    if not token or state.supabase is None:
        return False
    try:
        user_res = state.supabase.auth.get_user(token)
        user = getattr(user_res, 'user', None)
        user_id = getattr(user, 'id', None)
        if not user_id:
            return False
        # Same rule as bcs_is_staff_user() and _shared/staff.ts: an inactive
        # profiles row revokes everything, site-staff row included. A user
        # with no CRM profile can still pass on bcs_site_staff alone.
        profile = state.supabase.table('profiles').select('role,active').eq('id', user_id).limit(1).execute()
        rows = getattr(profile, 'data', None) or []
        row = rows[0] if rows else None
        if row is not None and row.get('active') is not True:
            return False
        staff = state.supabase.table('bcs_site_staff').select('user_id').eq('user_id', user_id).limit(1).execute()
        if getattr(staff, 'data', None):
            return True
        role = str((row or {}).get('role') or '').strip().lower()
        return role in ('admin', 'staff', 'owner', 'super_admin', 'superadmin')
    except Exception as exc:
        state.app.logger.warning(f'[BCS] Production Ready staff check failed: {exc}')
        return False


def _require_agents_staff():
    if session.get('admin_logged_in'):
        return None
    if _supabase_staff_from_token(_current_bearer_token()):
        return None
    return _json_error('Staff access required.', 403)


def _member_signal_tickers(token):
    """Engines this token may read live, or None when auth is unavailable.

    The answer comes from public.bcs_my_signal_tickers(), the same SQL
    function the bcs_signals RLS policy reads, called with the member's
    own JWT. Keeping a Python copy of the plan rules here is how the
    dashboard ended up clearing a stale nine channels for Signum, so
    Flask asks the database instead of deciding. A bad or expired token
    reads as an empty list. None means the database could not be asked,
    which callers treat as fail-closed, never as access.
    """
    import json as _json
    import os as _os
    import urllib.error as _urlerr
    import urllib.request as _urlreq

    base = _os.environ.get('SUPABASE_URL', '').strip().rstrip('/')
    api_key = (
        _os.environ.get('VITE_SUPABASE_PUBLISHABLE_KEY', '').strip()
        or _os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '').strip()
    )
    if not token or not base or not api_key:
        return None
    req = _urlreq.Request(
        base + '/rest/v1/rpc/bcs_my_signal_tickers',
        data=b'{}',
        method='POST',
        headers={
            'apikey': api_key,
            'Authorization': 'Bearer ' + token,
            'Content-Type': 'application/json',
        },
    )
    try:
        with _urlreq.urlopen(req, timeout=5) as resp:
            data = _json.loads(resp.read().decode('utf-8'))
    except _urlerr.HTTPError as exc:
        # PostgREST answers 401/403 for a token it will not accept. That
        # is a decision, not an outage: this caller holds no engines.
        if exc.code in (401, 403):
            return []
        state.app.logger.warning('[BCS] Signal entitlement RPC failed: %s' % exc.code)
        return None
    except Exception as exc:
        state.app.logger.warning('[BCS] Signal entitlement RPC unavailable: %s' % exc)
        return None
    if not isinstance(data, list):
        return None
    return [str(t).strip().upper() for t in data if str(t).strip()]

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
        staff = state.supabase.table('bcs_site_staff').select('user_id').eq('user_id', user_id).limit(1).execute()
        if getattr(staff, 'data', None):
            return True
        profile = state.supabase.table('profiles').select('role').eq('id', user_id).limit(1).execute()
        rows = getattr(profile, 'data', None) or []
        role = rows[0].get('role') if rows else None
        return role in ('admin', 'staff', 'owner', 'super_admin')
    except Exception as exc:
        state.app.logger.warning(f'[BCS] Production Ready staff check failed: {exc}')
        return False


def _require_agents_staff():
    if session.get('admin_logged_in'):
        return None
    if _supabase_staff_from_token(_current_bearer_token()):
        return None
    return _json_error('Staff access required.', 403)

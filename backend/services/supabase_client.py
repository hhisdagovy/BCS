"""Supabase service-role client setup for the Flask backend."""

import os

from app_state import state


def init_supabase(app):
    state.supabase = None
    try:
        sb_url = os.environ.get('SUPABASE_URL', '').strip()
        sb_key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '').strip()
        if sb_url and sb_key:
            from supabase import create_client

            state.supabase = create_client(sb_url, sb_key)
            app.logger.info('[BCS] Supabase client initialised. bcs_signals is the sole signal store.')
        else:
            app.logger.error(
                '[BCS] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set. '
                'Signal ingest, context patch, and member history require Supabase.'
            )
    except Exception as exc:
        app.logger.error(f'[BCS] Supabase init failed: {exc}')
    return state.supabase


def get_supabase():
    return state.supabase


def set_supabase(client):
    state.supabase = client
    return state.supabase

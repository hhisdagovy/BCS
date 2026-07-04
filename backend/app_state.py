"""Shared Flask application state.

Route modules import this object after main_flask creates the app. Tests can
replace the Supabase client through main_flask._supabase, which forwards here.
"""


class AppState:
    app = None
    repo_root = None
    supabase = None


state = AppState()

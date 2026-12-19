"""Admin HTML routes for the Flask backend."""

import hmac
import os
from datetime import datetime, timedelta, timezone

from flask import jsonify, redirect, render_template_string, request, session

from app_state import state
from routes.auth import admin_required
from routes.signals import insert_signal

app = state.app


@app.route('/admin/login', methods=['GET', 'POST'])
def admin_login():
    if request.method == 'POST':
        password = request.form.get('password')
        admin_password = os.environ.get('ADMIN_PASSWORD', '')
        # Fail closed: when ADMIN_PASSWORD is unset/empty, reject all logins
        # instead of authenticating an empty submitted password as admin.
        if admin_password and hmac.compare_digest(password, admin_password):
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

    if state.supabase:
        try:
            start_day = datetime.now(timezone.utc).replace(
                hour=0, minute=0, second=0, microsecond=0
            ).isoformat()
            day_res = (
                state.supabase.table('bcs_signals')
                .select('id')
                .gte('timestamp', start_day)
                .execute()
            )
            signals_today = len(day_res.data or [])

            cnt_res = state.supabase.table('bcs_signals').select('*', count='exact').execute()
            total_signals = getattr(cnt_res, 'count', None) or 0

            res = (
                state.supabase.table('bcs_signals')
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

    return render_template_string(ADMIN_DASHBOARD_HTML,
                                   total_signals=total_signals,
                                   signals_today=signals_today,
                                   recent_signals=recent_signals)

def _iter_supabase_auth_users(per_page=200):
    """Yield every Supabase Auth user, paging through the admin API."""
    page = 1
    while True:
        users = state.supabase.auth.admin.list_users(page=page, per_page=per_page) or []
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
        elif not state.supabase:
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
                        state.supabase.auth.admin.update_user_by_id(
                            uid, {'user_metadata': existing_metadata}
                        )
                        message = f'✓ {email} is now a demo account.'
                    elif action == 'remove':
                        existing_metadata['is_demo'] = False
                        state.supabase.auth.admin.update_user_by_id(
                            uid, {'user_metadata': existing_metadata}
                        )
                        message = f'✓ Demo status removed from {email}.'
                    else:
                        error = 'Unknown action.'
            except Exception as e:
                error = f'Error: {e}'

    # Fetch current demo accounts
    demo_users = []
    if state.supabase:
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
    if state.supabase:
        try:
            res = (
                state.supabase.table('bcs_signals')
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
    if not state.supabase:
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
        state.supabase.table('bcs_signals').update(update_data).eq('id', sid).execute()
        return redirect('/admin/manage-signals')

    res = state.supabase.table('bcs_signals').select('*').eq('id', sid).execute()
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
    if not state.supabase:
        return jsonify({'error': 'Supabase not configured'}), 500
    try:
        state.supabase.table('bcs_signals').delete().eq('id', str(doc_id)).execute()
        return redirect('/admin/manage-signals')
    except Exception as e:
        return str(e), 500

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
                <tr id="row-{{ signal.doc_id }}">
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

"""Member push alert routes: subscribe a phone, choose engines, test it.

Push is a second opt-in channel beside Telegram, and per-engine choice
is the point, so these routes exist mostly to record that choice safely.
Identity comes only from the verified Supabase token. The body never
carries a user id or an email the server believes, and requested engines
get intersected with what the database says the plan covers, here at
save time and again at send time in services/push.py, because save-time
checks go stale the day a plan lapses.

    GET  /api/push/config       public VAPID key, or configured: false
    GET  /api/push/preferences  entitled live engines with their toggles
    POST /api/push/subscribe    store this device plus the choices
    PUT  /api/push/preferences  change the choices
    POST /api/push/unsubscribe  forget this device
    POST /api/push/test         send a test to your own devices
"""

from datetime import datetime, timedelta, timezone

from flask import jsonify, request

from app_state import state
from routes.auth import _current_bearer_token, _json_error
from services import push as push_svc
from services import webpush

app = state.app


def _member():
    """(user_id, email, pushable, error_response) for the caller's token.

    The email comes from the verified token, never the body, because the
    entitlement function uses it for the email-linked row member
    onboarding can leave behind. Pushable is already intersected with
    the live eleven, so a legacy NVDA pick reads as no pushable engine
    rather than a toggle that silently never fires.
    """
    token = _current_bearer_token()
    if not token:
        return None, None, None, _json_error("Sign in first.", 401)
    if state.supabase is None:
        return None, None, None, _json_error("Push alerts aren't available right now.", 503)
    try:
        user = getattr(state.supabase.auth.get_user(token), "user", None)
    except Exception:
        user = None
    user_id = getattr(user, "id", None)
    if not user_id:
        return None, None, None, _json_error("Sign in first.", 401)
    email = getattr(user, "email", None)
    pushable = push_svc.pushable_tickers(state.supabase, user_id, email)
    if pushable is None:
        return None, None, None, _json_error("Push alerts aren't available right now.", 503)
    return str(user_id), email, pushable, None


def _state_payload(user_id, pushable):
    prefs = push_svc.get_preferences(state.supabase, user_id)
    enabled = set(push_svc.enabled_engines(prefs, pushable))
    subs = push_svc.subscriptions_for(state.supabase, user_id)
    return {
        "ok": True,
        "detail_level": push_svc.clean_detail((prefs or {}).get("detail_level")),
        # Entitled live engines only. Listing the rest as locked toggles
        # would turn a settings screen into an upsell, and a shadow name
        # doesn't belong on it at all.
        "engines": [{
            "symbol": t,
            "name": push_svc.ENGINE_NAMES.get(t, t),
            "entitled": True,
            "enabled": t in enabled,
        } for t in pushable],
        "subscription_count": len(subs),
        "has_subscription": bool(subs),
        # Lets the card tell a first yes (no row, all entitled on) from
        # an explicit all-off row it must never silently reverse.
        "preferences_set": prefs is not None,
        "sending": push_svc.dispatcher_enabled(),
    }


@app.route("/api/push/config")
def push_config():
    cfg = webpush.vapid_config()
    return jsonify({
        "vapid_public_key": cfg["public"] if cfg else None,
        "configured": bool(cfg),
        # Extra beyond the original contract, on purpose: the toggles
        # should be able to say alerts aren't sending yet instead of
        # letting a member opt into silence.
        "sending": push_svc.dispatcher_enabled(),
    })


@app.route("/api/push/preferences", methods=["GET"])
def push_preferences():
    user_id, _email, pushable, error = _member()
    if error:
        return error
    return jsonify(_state_payload(user_id, pushable))


@app.route("/api/push/preferences", methods=["PUT"])
def push_preferences_save():
    user_id, _email, pushable, error = _member()
    if error:
        return error
    data = request.get_json(silent=True) or {}
    engines = push_svc.filter_engines(data.get("engines"), pushable)
    if engines is None:
        return _json_error("Send the engines you want as a list.", 400)
    current = push_svc.get_preferences(state.supabase, user_id)
    detail = push_svc.clean_detail(
        data.get("detail_level"),
        fallback=push_svc.clean_detail((current or {}).get("detail_level")))
    push_svc.save_preferences(state.supabase, user_id, engines, detail,
                              pushable=pushable)
    return jsonify(_state_payload(user_id, pushable))


@app.route("/api/push/subscribe", methods=["POST"])
def push_subscribe():
    user_id, email, pushable, error = _member()
    if error:
        return error
    if not pushable:
        return _json_error("Your plan doesn't cover a live engine right now, so there's nothing to send yet.", 403)
    if not webpush.vapid_config():
        return _json_error("Push alerts aren't set up on the server yet.", 503)
    data = request.get_json(silent=True) or {}
    sub = webpush.valid_subscription(data.get("subscription"))
    if not sub:
        return _json_error("That subscription didn't look like a real push endpoint.", 400)

    existing = state.supabase.table("bcs_push_subscriptions").select("*") \
        .eq("endpoint", sub["endpoint"]).limit(1).execute()
    existing = getattr(existing, "data", None) or []
    mine = push_svc.subscriptions_for(state.supabase, user_id)
    healing = any(r.get("endpoint") == str(data.get("healed_from_endpoint") or "")
                  for r in mine)
    if not existing and not healing and len(mine) >= push_svc.MAX_SUBSCRIPTIONS_PER_USER:
        return _json_error(
            "This account already has %d devices on push. Turn one off first."
            % push_svc.MAX_SUBSCRIPTIONS_PER_USER, 409)
    if existing and str(existing[0].get("user_id")) != user_id:
        # A shared or resold phone signing into a new account. The
        # endpoint moves to whoever just proved they hold it, and the
        # old binding dies with the upsert below.
        app.logger.info("[BCS] Push endpoint rebound to a different account")

    now = datetime.now(timezone.utc).isoformat()
    # A healed rotated endpoint is bookkeeping, not a fresh touch: it
    # keeps the old row's updated_at so it cannot steal the one-banner
    # slot from the surface the member actually used last, and the old
    # row goes away instead of lingering as a dead twin.
    healed_from = str(data.get("healed_from_endpoint") or "")
    healed_row = None
    if healed_from and healed_from != sub["endpoint"]:
        healed_row = next((r for r in mine
                           if r.get("endpoint") == healed_from), None)
    state.supabase.table("bcs_push_subscriptions").upsert({
        "user_id": user_id,
        "email": email,
        "endpoint": sub["endpoint"],
        "p256dh": sub["keys"]["p256dh"],
        "auth": sub["keys"]["auth"],
        "updated_at": (healed_row or {}).get("updated_at") or now,
    }, on_conflict="endpoint").execute()
    if healed_row:
        state.supabase.table("bcs_push_subscriptions").delete() \
            .eq("endpoint", healed_from).eq("user_id", user_id).execute()

    # Choices ride along when the dashboard sends them. When it doesn't,
    # existing preferences stay put, and a first subscribe with no
    # preferences row means every entitled engine is on.
    if data.get("engines") is not None or data.get("detail_level") is not None:
        current = push_svc.get_preferences(state.supabase, user_id)
        engines = push_svc.filter_engines(data.get("engines"), pushable)
        if engines is None:
            engines = push_svc.enabled_engines(current, pushable)
        detail = push_svc.clean_detail(
            data.get("detail_level"),
            fallback=push_svc.clean_detail((current or {}).get("detail_level")))
        push_svc.save_preferences(state.supabase, user_id, engines, detail,
                                  pushable=pushable)
    return jsonify(_state_payload(user_id, pushable))


@app.route("/api/push/unsubscribe", methods=["POST"])
def push_unsubscribe():
    user_id, _email, pushable, error = _member()
    if error:
        return error
    endpoint = str((request.get_json(silent=True) or {}).get("endpoint") or "")
    if endpoint:
        # Scoped to the caller: knowing someone else's endpoint isn't
        # enough to switch their phone off.
        state.supabase.table("bcs_push_subscriptions").delete() \
            .eq("endpoint", endpoint).eq("user_id", user_id).execute()
    return jsonify(_state_payload(user_id, pushable))


@app.route("/api/push/test", methods=["POST"])
def push_test():
    user_id, _email, _pushable, error = _member()
    if error:
        return error
    if not webpush.vapid_config():
        return _json_error("Push alerts aren't set up on the server yet.", 503)
    subs = push_svc.subscriptions_for(state.supabase, user_id)
    if not subs:
        return jsonify({"ok": True, "sent": 0, "pruned": 0, "failed": 0})

    # The limit lives in the database, not in process memory, because
    # gunicorn workers don't share memory and a per-worker limit isn't one.
    since = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    recent = state.supabase.table("bcs_push_test_sends").select("*") \
        .eq("user_id", user_id).gte("sent_at", since).execute()
    if len(getattr(recent, "data", None) or []) >= push_svc.TEST_SENDS_PER_HOUR:
        return _json_error("That's enough tests for this hour. Try again a little later.", 429)
    state.supabase.table("bcs_push_test_sends").insert(
        {"user_id": user_id, "sent_at": datetime.now(timezone.utc).isoformat()}).execute()

    # Test the subscription a real alert would buzz: newest first, one
    # banner per member. Sending to every surface proved phones that
    # will never buzz. A pruned newest falls through, same as dispatch.
    counts = {"sent": 0, "pruned": 0, "failed": 0}
    for row in push_svc.newest_first(subs):
        outcome, _status = push_svc.send_to_subscription(
            state.supabase, row, push_svc.TEST_NOTE, ttl=300)
        counts[outcome] += 1
        if outcome != "pruned":
            break
    return jsonify({"ok": counts["sent"] > 0, **counts}), 200 if counts["sent"] else 502

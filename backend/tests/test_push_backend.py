"""Push alerts, tested where they'd actually go wrong.

The encryption pins to the RFC 8291 vector Lumen already proved. The rest
is mostly refusal: no token, a shadow symbol, an engine outside the plan,
a revoked member whose phone is still subscribed, an endpoint pointing at
somewhere the server shouldn't POST. A push channel that sends the happy
path and leaks on the unhappy ones is worse than no channel.
"""

import re
from datetime import datetime, timezone
from pathlib import Path

import pytest

from services import push as P
from services import webpush as W

ROOT = Path(__file__).resolve().parents[2]
SIGNUM = ["SPY", "TSLA", "META", "AAPL", "MSFT", "AMZN"]
APPLE = "https://web.push.apple.com/Qtest123"
AUTH = {"Authorization": "Bearer member-token"}


def _sub(endpoint=APPLE):
    return {"endpoint": endpoint,
            "keys": {"p256dh": W.b64u(b"\x04" + b"1" * 64), "auth": W.b64u(b"2" * 16)}}


@pytest.fixture
def vapid(monkeypatch):
    pair = W.generate_keys()
    monkeypatch.setenv("BCS_PUSH_VAPID_PUBLIC_KEY", pair["public"])
    monkeypatch.setenv("BCS_PUSH_VAPID_PRIVATE_KEY", pair["private"])
    monkeypatch.delenv("BCS_PUSH_DISPATCHER_ENABLED", raising=False)
    return pair


@pytest.fixture
def member(fake_supabase, vapid):
    """A Signum member. The RPC answer is mutable, so a test can revoke
    the plan after subscribing and watch the send refuse."""
    state = {"tickers": list(SIGNUM)}
    fake_supabase.add_user("member-token", "user-1", "member@example.com")
    fake_supabase.on_rpc("bcs_push_tickers_for_user",
                         lambda params: list(state["tickers"]))
    return state


# ---------- transport ----------

def test_rfc8291_vector_byte_for_byte():
    body = W.encrypt(
        b"When I grow up, I want to be a watermelon",
        W.ub64("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),
        W.ub64("BTBZMqHH6r4Tts7J_aSIgg"), salt=W.ub64("DGv6ra1nlYgDCS1FRnbzlw"),
        sender_private=W.ub64("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
    want = ("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml"
            "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT"
            "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN")
    assert W.b64u(body) == want


def test_vapid_header_and_config(vapid):
    h = W.vapid_header(APPLE)
    assert h.startswith("vapid t=ey") and ", k=" + vapid["public"] in h


def test_half_set_vapid_reads_as_unconfigured(monkeypatch):
    monkeypatch.setenv("BCS_PUSH_VAPID_PUBLIC_KEY", W.generate_keys()["public"])
    monkeypatch.delenv("BCS_PUSH_VAPID_PRIVATE_KEY", raising=False)
    assert W.vapid_config() is None


@pytest.mark.parametrize("endpoint", [
    "https://evil.example/x",
    "http://web.push.apple.com/Q1",
    "https://web.push.apple.com:8443/Q1",
    "https://user:pass@web.push.apple.com/Q1",
    "https://169.254.169.254/latest/meta-data",
    "https://127.0.0.1/Q1",
    "https://web.push.apple.com.evil.example/Q1",
    "https://fcm.googleapis.com",  # no path
])
def test_endpoint_allowlist_refuses_ssrf_shapes(endpoint):
    assert W.valid_subscription(_sub(endpoint)) is None


def test_real_push_hosts_pass():
    for ep in (APPLE, "https://fcm.googleapis.com/fcm/send/abc",
               "https://updates.push.services.mozilla.com/wpush/v2/abc"):
        assert W.valid_subscription(_sub(ep))["endpoint"] == ep
    assert W.valid_subscription({"endpoint": APPLE, "keys": {}}) is None


# ---------- payloads ----------

SIGNAL = {"id": "sig-1", "stock": "SPY", "contract_type": "Call", "strike": 685.0,
          "expiration": "2026-12-23", "premium": 2.4, "price": 685.12,
          "play_stop": 680.5, "status": "Open",
          "timestamp": "2026-12-20T15:30:00+00:00"}


def test_full_payload_carries_only_real_fields():
    note = P.alert_note(SIGNAL, "entry", "full")
    assert note["title"] == "🚨 685 Call • SPY 🚨"
    assert note["body"] == "Premium $2.40 · Entry 685.12\nExpires Wed, Dec 23 · Stop 680.50"
    assert note["url"] == "/dashboard.html?alert=sig-1&symbol=SPY"


def test_minimal_payload_leaks_nothing():
    note = P.alert_note(SIGNAL, "entry", "minimal")
    assert note["title"] == "New SPY alert"
    for leaked in ("685", "Call", "2.40", "2026-12-23"):
        assert leaked not in note["title"] + note["body"]


def test_missing_play_levels_drop_out_instead_of_printing_blanks():
    sparse = {"id": "s2", "stock": "AMD", "contract_type": "Put", "strike": 150.5}
    note = P.alert_note(sparse, "entry", "full")
    assert note["title"] == "🚨 150.5 Put • AMD 🚨"
    assert "None" not in note["body"] and "$" not in note["body"]


def test_close_payload_shows_the_premium_move_and_dollars():
    closed = dict(SIGNAL, status="Closed", exit_reason="Initial Stop Hit",
                  exit_premium=1.1, exit_price=680.4, realized_pnl=None)
    note = P.alert_note(closed, "close", "full")
    assert note["title"] == "🛑 SPY • Stop 🛑"
    assert note["body"] == "$2.40 → $1.10 · −$130\nClosed · Initial stop at 680.40"
    assert P.alert_note(closed, "close", "minimal")["title"] == "SPY alert closed"


# The set the owner approved on his real iPhone on December 20th, 2026,
# with the exact numbers he saw. Entry through TP3 are one real META
# trade (625 Call, $15.55 to $22.75); the other closes are separate
# real META trades, because one trade can't end four ways. These
# tests pin the banners word for word so a refactor can't quietly
# redesign them.
META = {"id": "meta-1", "stock": "META", "contract_type": "Call", "strike": 625.0,
        "expiration": "2026-12-04", "premium": 15.55, "price": 627.40,
        "play_stop": 624.20, "status": "Open",
        "timestamp": "2026-11-30T15:20:27+00:00",
        "tp1_at": "2026-11-30T16:00:00+00:00", "tp1_price": 630.955,
        "tp1_premium": 16.875, "tp2_price": 634.60, "tp2_premium": 18.925}


@pytest.mark.parametrize("kind,title,body", [
    ("entry", "🚨 625 Call • META 🚨",
     "Premium $15.55 · Entry 627.40\nExpires Fri, Dec 4 · Stop 624.20"),
    ("tp1", "💸 META • TP1 💸",
     "$15.55 → $16.88 · +$132.50\nFirst target at 630.96 · Still open"),
    ("tp2", "💸 META • TP2 💸",
     "$15.55 → $18.93 · +$337.50\nSecond target at 634.60 · Still open"),
])
def test_approved_meta_lifecycle(kind, title, body):
    note = P.alert_note(META, kind, "full")
    assert (note["title"], note["body"]) == (title, body)
    assert "BCS" not in note["title"] + note["body"]


@pytest.mark.parametrize("reason,extra,title,body", [
    ("TP3 Final Target", {"exit_premium": 22.75, "exit_price": 642.40},
     "💰 META • TP3 💰", "$15.55 → $22.75 · +$720\nClosed · Final target at 642.40"),
    ("Trailing Stop Hit",
     {"premium": 13.075, "exit_premium": 6.70, "exit_price": 638.79},
     "🛑 META • Trailing 🛑", "$13.08 → $6.70 · −$637.50\nClosed · Trailing stop at 638.79"),
    ("Initial Stop Hit",
     {"premium": 13.70, "exit_premium": 11.40, "exit_price": 672.78},
     "🛑 META • Stop 🛑", "$13.70 → $11.40 · −$230\nClosed · Initial stop at 672.78"),
    ("Friday Force Close",
     {"strike": 765.0, "premium": 12.55, "exit_premium": 5.10, "exit_price": 752.05,
      "closed_at": "2026-12-04T20:30:00+00:00"},
     "🛑 META • Friday 🛑", "$12.55 → $5.10 · −$745\nClosed · End of day at 752.05"),
    ("Thursday Force Close",
     {"strike": 615.0, "premium": 7.00, "exit_premium": 6.25, "exit_price": 617.22,
      "closed_at": "2026-12-03T20:30:00+00:00"},
     "🛑 META • Thursday 🛑", "$7.00 → $6.25 · −$75\nClosed at 617.22 after TP1"),
    ("Next-Day Continuation Failed",
     {"strike": 647.5, "premium": 6.76, "exit_premium": 4.90, "exit_price": 646.92},
     "🛑 META • Next day 🛑", "$6.76 → $4.90 · −$186\nClosed · Continuation failed at 646.92"),
])
def test_approved_meta_closes(reason, extra, title, body):
    note = P.alert_note(dict(META, status="Closed", exit_reason=reason, **extra),
                        "close", "full")
    assert (note["title"], note["body"]) == (title, body)


def test_missing_exit_premium_falls_back_without_inventing_dollars():
    # Old force-close records really look like this: a close with no
    # exit premium saved. The banner shows the contract and the entry,
    # and no dollar figure appears from nowhere.
    closed = dict(META, status="Closed", exit_reason="Friday Force Close",
                  strike=765.0, premium=12.55, exit_premium=None, exit_price=752.05,
                  closed_at="2026-12-04T20:30:00+00:00")
    note = P.alert_note(closed, "close", "full")
    assert note["title"] == "🛑 META • Friday 🛑"
    assert note["body"] == "765 Call · $12.55 entry\nClosed · End of day at 752.05"
    assert "→" not in note["body"] and "+$" not in note["body"] and "−$" not in note["body"]


# December 21st, 2026 was a Monday. That afternoon's SPY end-of-day
# close reached the owner's phone titled "SPY • Friday", because the
# copy grouped every end-of-day reason with the Friday force close.
# SPY closes at the end of the day Monday through Friday, so the
# reason gets its own title, and no weekday title survives a close
# date that is not that weekday.
SPY_MONDAY_CLOSE = {"id": "spy-mon", "stock": "SPY", "contract_type": "Call",
                    "strike": 731.0, "premium": 2.15, "status": "Closed",
                    "exit_premium": 2.20, "exit_price": 731.24,
                    "closed_at": "2026-12-21T20:45:00+00:00"}


@pytest.mark.parametrize("reason", [
    "SPY End Of Day Close", "SPY end of day close", "END OF DAY",
    "SPY End-of-Day Close", "EOD",
])
def test_end_of_day_close_never_wears_a_weekday_title(reason):
    note = P.alert_note(dict(SPY_MONDAY_CLOSE, exit_reason=reason),
                        "close", "full")
    assert note["title"] == "🛑 SPY • End of day 🛑"
    assert note["body"] == "$2.15 → $2.20 · +$5\nClosed · End of day at 731.24"
    assert "Friday" not in note["title"] + note["body"]
    minimal = P.alert_note(dict(SPY_MONDAY_CLOSE, exit_reason=reason),
                           "close", "minimal")
    assert minimal["title"] == "SPY alert closed"


@pytest.mark.parametrize("reason,closed_at", [
    ("Friday Force Close", "2026-12-21T20:45:00+00:00"),    # a Monday
    ("Friday Force Close", None),                            # no date to check
    ("Thursday Force Close", "2026-12-21T20:45:00+00:00"),  # a Monday
    ("Thursday Force Close", None),
])
def test_weekday_title_needs_a_matching_close_date(reason, closed_at):
    closed = dict(SPY_MONDAY_CLOSE, exit_reason=reason, closed_at=closed_at,
                  tp1_at="2026-12-21T19:00:00+00:00")
    note = P.alert_note(closed, "close", "full")
    assert note["title"] == "🛑 SPY • End of day 🛑"
    assert "Friday" not in note["title"] + note["body"]
    assert "Thursday" not in note["title"] + note["body"]


def test_weekday_title_reads_the_close_date_in_eastern():
    # 01:30 UTC Saturday is still Friday evening in New York, so a
    # Friday force close stamped then keeps its Friday title. The
    # approved set above pins the ordinary same-day shapes.
    closed = dict(META, status="Closed", exit_reason="Friday Force Close",
                  strike=765.0, premium=12.55, exit_premium=5.10,
                  exit_price=752.05, closed_at="2026-12-05T01:30:00+00:00")
    assert P.alert_note(closed, "close", "full")["title"] == "🛑 META • Friday 🛑"


def test_missing_target_premium_keeps_the_target_line():
    note = P.alert_note(dict(META, tp1_premium=None), "tp1", "full")
    assert note["body"] == "625 Call · $15.55 entry\nFirst target at 630.96 · Still open"


def test_unknown_exit_reason_gets_a_short_title_and_the_real_reason():
    closed = dict(META, status="Closed", exit_reason="Engine Halted",
                  exit_premium=3.0, exit_price=600.0)
    note = P.alert_note(closed, "close", "full")
    assert note["title"] == "🛑 META • Closed 🛑"
    assert note["body"] == "$15.55 → $3.00 · −$1255\nClosed · Engine Halted at 600.00"
    bare = P.alert_note(dict(META, status="Closed", exit_reason=None,
                             exit_premium=None, exit_price=None), "close", "full")
    assert bare["title"] == "🛑 META • Closed 🛑" and bare["body"].endswith("Closed")


def test_expiration_today_uses_the_signal_date_in_eastern():
    # 2026-11-30T15:20Z is November 30th in New York. A same-day
    # expiration says today; the SPY case above pins the future form.
    note = P.alert_note(dict(META, expiration="2026-11-30"), "entry", "full")
    assert "Expires today · Stop 624.20" in note["body"]
    # 01:30Z is still the previous evening in New York, so a UTC-date
    # shortcut would get this one wrong.
    late = dict(META, timestamp="2026-12-01T01:30:00+00:00", expiration="2026-11-30")
    assert "Expires today" in P.alert_note(late, "entry", "full")["body"]


def test_minimal_targets_leak_no_contract():
    for kind in ("tp1", "tp2"):
        note = P.alert_note(META, kind, "minimal")
        assert note["title"] == "META alert update"
        for leaked in ("625", "Call", "15.55", "132", "630"):
            assert leaked not in note["title"] + note["body"]


def test_test_note_stays_short_and_honest():
    assert P.TEST_NOTE["title"] == "Test alert"
    assert P.TEST_NOTE["body"] == "Push works on this phone."
    assert "BCS" not in P.TEST_NOTE["title"] + P.TEST_NOTE["body"]

# ---------- routes ----------

def test_config_never_serves_the_private_key(client, vapid):
    body = client.get("/api/push/config").get_json()
    assert body["configured"] is True
    assert body["vapid_public_key"] == vapid["public"]
    assert body["sending"] is False  # flag off by default
    assert vapid["private"] not in str(body)


def test_member_routes_require_a_real_token(client, member):
    for method, path in (("get", "/api/push/preferences"),
                         ("put", "/api/push/preferences"),
                         ("post", "/api/push/subscribe"),
                         ("post", "/api/push/unsubscribe"),
                         ("post", "/api/push/test")):
        assert getattr(client, method)(path, json={}).status_code == 401, path
        r = getattr(client, method)(path, json={},
                                    headers={"Authorization": "Bearer forged"})
        assert r.status_code == 401, path


def test_preferences_list_entitled_live_only(client, member):
    member["tickers"] = SIGNUM + ["NVDA"]  # even if SQL slipped, Python intersects
    body = client.get("/api/push/preferences", headers=AUTH).get_json()
    assert [e["symbol"] for e in body["engines"]] == \
        [t for t in P.LIVE_TICKERS if t in SIGNUM]
    assert all(e["enabled"] and e["entitled"] for e in body["engines"])
    assert body["detail_level"] == "full"
    assert body["has_subscription"] is False


def test_legacy_shadow_pick_has_nothing_to_toggle(client, member):
    member["tickers"] = ["NVDA"]
    assert client.get("/api/push/preferences", headers=AUTH).get_json()["engines"] == []
    r = client.post("/api/push/subscribe", headers=AUTH,
                    json={"subscription": _sub()})
    assert r.status_code == 403


def test_subscribe_filters_engines_and_ignores_body_identity(client, member, fake_supabase):
    r = client.post("/api/push/subscribe", headers=AUTH, json={
        "subscription": _sub(), "engines": ["SPY", "AMD", "NVDA", "spy"],
        "detail_level": "full", "user_id": "someone-else", "email": "x@y.z"})
    assert r.status_code == 200
    body = r.get_json()
    assert [e["symbol"] for e in body["engines"] if e["enabled"]] == ["SPY"]
    assert body["detail_level"] == "full" and body["subscription_count"] == 1
    row = fake_supabase._store["bcs_push_subscriptions"][0]
    assert row["user_id"] == "user-1" and row["email"] == "member@example.com"
    # Idempotent on the endpoint.
    client.post("/api/push/subscribe", headers=AUTH, json={"subscription": _sub()})
    assert len(fake_supabase._store["bcs_push_subscriptions"]) == 1


def test_subscribe_refuses_bad_endpoints_and_caps_devices(client, member):
    r = client.post("/api/push/subscribe", headers=AUTH,
                    json={"subscription": _sub("https://169.254.169.254/x")})
    assert r.status_code == 400
    for i in range(P.MAX_SUBSCRIPTIONS_PER_USER):
        assert client.post("/api/push/subscribe", headers=AUTH, json={
            "subscription": _sub("https://web.push.apple.com/Q%d" % i)}).status_code == 200
    r = client.post("/api/push/subscribe", headers=AUTH,
                    json={"subscription": _sub("https://web.push.apple.com/Qextra")})
    assert r.status_code == 409


def test_unsubscribe_only_touches_your_own_phone(client, member, fake_supabase):
    client.post("/api/push/subscribe", headers=AUTH, json={"subscription": _sub()})
    fake_supabase._store["bcs_push_subscriptions"].append(
        {"user_id": "victim", "endpoint": "https://web.push.apple.com/Qvictim",
         "p256dh": "x", "auth": "y"})
    client.post("/api/push/unsubscribe", headers=AUTH,
                json={"endpoint": "https://web.push.apple.com/Qvictim"})
    assert any(r["user_id"] == "victim"
               for r in fake_supabase._store["bcs_push_subscriptions"])
    client.post("/api/push/unsubscribe", headers=AUTH, json={"endpoint": APPLE})
    assert not any(r["user_id"] == "user-1"
                   for r in fake_supabase._store["bcs_push_subscriptions"])


def test_turning_everything_off_stays_off(client, member):
    client.put("/api/push/preferences", headers=AUTH,
               json={"engines": [], "detail_level": "full"})
    body = client.get("/api/push/preferences", headers=AUTH).get_json()
    assert not any(e["enabled"] for e in body["engines"])


def test_entitlement_outage_fails_closed(client, member, fake_supabase):
    fake_supabase.on_rpc("bcs_push_tickers_for_user",
                         lambda p: (_ for _ in ()).throw(RuntimeError("down")))
    assert client.get("/api/push/preferences", headers=AUTH).status_code == 503


def test_test_push_sends_to_own_devices_and_rate_limits(client, member, monkeypatch):
    monkeypatch.setattr(W, "send_one", lambda sub, note, ttl=900, **k: (201, ""))
    assert client.post("/api/push/test", headers=AUTH, json={}).get_json()["sent"] == 0
    client.post("/api/push/subscribe", headers=AUTH, json={"subscription": _sub()})
    for _ in range(P.TEST_SENDS_PER_HOUR):
        r = client.post("/api/push/test", headers=AUTH, json={})
        assert r.status_code == 200 and r.get_json()["sent"] == 1
    assert client.post("/api/push/test", headers=AUTH, json={}).status_code == 429


# ---------- dispatcher ----------

def _queue(fake, signal=None, kind="entry", event_id="ev-1"):
    signal = signal or dict(SIGNAL)
    fake._store.setdefault("bcs_signals", []).append(signal)
    event = {"event_id": event_id, "signal_id": signal["id"], "event_kind": kind,
             "stock": signal["stock"], "attempts": 1, "finished_at": None,
             "created_at": datetime.now(timezone.utc).isoformat()}
    fake._store.setdefault("bcs_push_outbox", []).append(event)
    return event


def _subscribed(fake, tickers, engines=None, detail="minimal", endpoint=APPLE,
                updated_at=None):
    fake.on_rpc("bcs_push_tickers_for_user", lambda p: list(tickers["tickers"]))
    row = {"user_id": "user-1", "email": "m@example.com", "endpoint": endpoint,
           "p256dh": W.b64u(b"\x04" + b"1" * 64), "auth": W.b64u(b"2" * 16)}
    if updated_at:
        row["updated_at"] = updated_at
    fake._store.setdefault("bcs_push_subscriptions", []).append(row)
    if engines is not None:
        fake._store["bcs_push_preferences"] = [
            {"user_id": "user-1", "engines": engines, "detail_level": detail}]


def test_dispatch_sends_once_and_dedupes(fake_supabase):
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state)
    event = _queue(fake_supabase)
    calls = []
    sender = lambda sub, note, ttl=900: (calls.append(note), (201, ""))[1]
    assert P.dispatch_event(fake_supabase, event, sender=sender)["sent"] == 1
    assert calls[0]["title"] == "🚨 685 Call • SPY 🚨"  # full by default
    assert event["finished_at"] or \
        fake_supabase._store["bcs_push_outbox"][0]["finished_at"]
    # A retry of the same event finds the delivery row and stays quiet.
    assert P.dispatch_event(fake_supabase, event, sender=sender)["sent"] == 0
    assert len(calls) == 1


APP_ENDPOINT = "https://web.push.apple.com/Qapp456"


def test_both_surfaces_one_banner_newest_wins(fake_supabase):
    # Dashboard subscribed first, app second, same member. One event,
    # one banner, and it lands on the newest subscription.
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state, updated_at="2026-12-20T22:00:00+00:00")
    _subscribed(fake_supabase, state, endpoint=APP_ENDPOINT,
                updated_at="2026-12-21T12:00:00+00:00")
    event = _queue(fake_supabase)
    calls = []
    sender = lambda s, n, ttl=900: (calls.append(s["endpoint"]), (201, ""))[1]
    counts = P.dispatch_event(fake_supabase, event, sender=sender)
    assert counts["sent"] == 1 and counts["skipped"] == 1
    assert calls == [APP_ENDPOINT]
    # A retry pass stays quiet on both surfaces.
    assert P.dispatch_event(fake_supabase, event, sender=sender)["sent"] == 0
    assert calls == [APP_ENDPOINT]


def test_dead_newest_falls_through_to_older_surface(fake_supabase):
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state, updated_at="2026-12-20T22:00:00+00:00")
    _subscribed(fake_supabase, state, endpoint=APP_ENDPOINT,
                updated_at="2026-12-21T12:00:00+00:00")
    event = _queue(fake_supabase)
    calls = []

    def sender(sub, note, ttl=900):
        calls.append(sub["endpoint"])
        return (410, "gone") if sub["endpoint"] == APP_ENDPOINT else (201, "")

    counts = P.dispatch_event(fake_supabase, event, sender=sender)
    assert counts["sent"] == 1 and counts["pruned"] == 1
    assert calls == [APP_ENDPOINT, APPLE]


def test_transient_failure_holds_the_older_surface(fake_supabase):
    # A 503 might still have delivered, so the older surface waits for
    # the retry instead of risking the double banner suppression exists
    # to prevent.
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state, updated_at="2026-12-20T22:00:00+00:00")
    _subscribed(fake_supabase, state, endpoint=APP_ENDPOINT,
                updated_at="2026-12-21T12:00:00+00:00")
    event = _queue(fake_supabase)
    calls = []
    answers = [(503, "push service down"), (201, "")]

    def sender(sub, note, ttl=900):
        calls.append(sub["endpoint"])
        return answers.pop(0)

    assert P.dispatch_event(fake_supabase, event, sender=sender)["failed"] == 1
    assert calls == [APP_ENDPOINT]
    assert P.dispatch_event(fake_supabase, event, sender=sender)["sent"] == 1
    assert calls == [APP_ENDPOINT, APP_ENDPOINT]


def test_revoked_after_subscribe_gets_nothing(fake_supabase):
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state)
    state["tickers"] = []  # refund flipped the entitlement; phone still subscribed
    event = _queue(fake_supabase)
    calls = []
    counts = P.dispatch_event(fake_supabase, event,
                              sender=lambda s, n, ttl=900: (calls.append(n), (201, ""))[1])
    assert counts["sent"] == 0 and counts["skipped"] == 1 and not calls


def test_shadow_and_unentitled_and_toggled_off_all_stay_quiet(fake_supabase):
    state = {"tickers": SIGNUM + ["NVDA"]}
    _subscribed(fake_supabase, state, engines=["TSLA"])
    calls = []
    sender = lambda s, n, ttl=900: (calls.append(n), (201, ""))[1]
    for i, symbol in enumerate(("NVDA", "AMD", "SPY")):
        event = _queue(fake_supabase, dict(SIGNAL, id="sig-%d" % i, stock=symbol),
                       event_id="ev-%d" % i)
        assert P.dispatch_event(fake_supabase, event, sender=sender)["sent"] == 0, symbol
    assert not calls


def test_dead_phone_is_pruned(fake_supabase):
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state)
    event = _queue(fake_supabase)
    counts = P.dispatch_event(fake_supabase, event, sender=lambda s, n, ttl=900: (410, "gone"))
    assert counts["pruned"] == 1
    assert fake_supabase._store["bcs_push_subscriptions"] == []


def test_transient_failure_retries_then_gives_up(fake_supabase):
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state)
    event = _queue(fake_supabase)
    sender = lambda s, n, ttl=900: (503, "push service down")
    for _ in range(P.MAX_DELIVERY_ATTEMPTS):
        assert P.dispatch_event(fake_supabase, event, sender=sender)["failed"] == 1
    assert P.dispatch_event(fake_supabase, event, sender=sender)["failed"] == 0
    assert fake_supabase._store["bcs_push_outbox"][0]["finished_at"]


def test_run_once_survives_a_bad_event(fake_supabase):
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state)
    good = _queue(fake_supabase)
    fake_supabase.on_rpc("bcs_claim_push_events",
                         lambda p: [{"event_id": "missing", "signal_id": "nope",
                                     "event_kind": "entry"}, good])
    totals = P.run_once(fake_supabase, sender=lambda s, n, ttl=900: (201, ""))
    assert totals["events"] == 2 and totals["sent"] == 1


def test_dispatcher_flag_defaults_off(monkeypatch):
    monkeypatch.delenv("BCS_PUSH_DISPATCHER_ENABLED", raising=False)
    assert P.dispatcher_enabled() is False
    monkeypatch.setenv("BCS_PUSH_DISPATCHER_ENABLED", "1")
    assert P.dispatcher_enabled() is True


def test_dispatch_sends_tp1_and_tp2(fake_supabase):
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state)
    calls = []
    sender = lambda s, n, ttl=900: (calls.append(n), (201, ""))[1]
    tp1 = _queue(fake_supabase, dict(META), kind="tp1", event_id="ev-tp1")
    assert P.dispatch_event(fake_supabase, tp1, sender=sender)["sent"] == 1
    # TP2 lands on the same row later, still open.
    fake_supabase._store["bcs_signals"][0]["tp2_at"] = "2026-11-30T17:00:00+00:00"
    tp2 = {"event_id": "ev-tp2", "signal_id": "meta-1", "event_kind": "tp2",
           "stock": "META", "attempts": 1, "finished_at": None,
           "created_at": datetime.now(timezone.utc).isoformat()}
    fake_supabase._store["bcs_push_outbox"].append(tp2)
    assert P.dispatch_event(fake_supabase, tp2, sender=sender)["sent"] == 1
    assert [c["title"] for c in calls] == ["💸 META • TP1 💸", "💸 META • TP2 💸"]


def test_a_target_that_closed_in_the_same_update_stays_quiet(fake_supabase):
    # One engine update can stamp tp2_at and close the row together.
    # "Still open" after that would be a lie, so the target finishes
    # unsent and the close banner carries the story.
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state)
    closed = dict(META, status="Closed", tp2_at="2026-11-30T17:00:00+00:00",
                  exit_reason="TP3 Final Target", exit_premium=22.75, exit_price=642.40)
    tp2 = _queue(fake_supabase, closed, kind="tp2", event_id="ev-tp2")
    calls = []
    sender = lambda s, n, ttl=900: (calls.append(n), (201, ""))[1]
    assert P.dispatch_event(fake_supabase, tp2, sender=sender)["sent"] == 0
    assert not calls and fake_supabase._store["bcs_push_outbox"][0]["finished_at"]
    # A TP1 that only reaches the dispatcher after TP2 is superseded too.
    fake_supabase._store["bcs_signals"][0]["status"] = "Open"
    tp1 = {"event_id": "ev-tp1", "signal_id": "meta-1", "event_kind": "tp1",
           "stock": "META", "attempts": 1, "finished_at": None,
           "created_at": datetime.now(timezone.utc).isoformat()}
    fake_supabase._store["bcs_push_outbox"].append(tp1)
    assert P.dispatch_event(fake_supabase, tp1, sender=sender)["sent"] == 0
    assert not calls


def test_tp_migration_keeps_the_freshness_guard():
    sql = (ROOT / "supabase/migrations/20261220190000_push_tp_events.sql").read_text()
    assert "'entry', 'tp1', 'tp2', 'close'" in sql
    for col in ("tp1_at", "tp2_at"):
        assert "old.%s is null" % col in sql
        assert "new.%s between statement_timestamp() - interval '15 minutes'" % col in sql
    assert sql.count("on conflict (signal_id, event_kind) do nothing") == 2
    assert "set default 'full'" in sql
    # Existing choices aren't overruled by a default change.
    assert "update public.bcs_push_preferences" not in sql
    assert "create policy" not in sql.lower()

# ---------- audit fixes, December 26th ----------

def test_downgrade_save_preserves_toggles_for_upgrade(client, member, fake_supabase):
    fake_supabase._store["bcs_push_preferences"] = [
        {"user_id": "user-1", "engines": ["SPY", "AMD"], "detail_level": "full"}]
    # Signum save speaks only for Signum engines; AMD toggle survives.
    client.put("/api/push/preferences", headers=AUTH,
               json={"engines": ["SPY"], "detail_level": "full"})
    assert "AMD" in fake_supabase._store["bcs_push_preferences"][0]["engines"]
    member["tickers"] = list(P.LIVE_TICKERS)
    body = client.get("/api/push/preferences", headers=AUTH).get_json()
    assert {e["symbol"] for e in body["engines"] if e["enabled"]} == {"SPY", "AMD"}


def test_preferences_set_distinguishes_all_off_from_first_yes(client, member):
    body = client.get("/api/push/preferences", headers=AUTH).get_json()
    assert body["preferences_set"] is False
    client.put("/api/push/preferences", headers=AUTH,
               json={"engines": [], "detail_level": "full"})
    body = client.get("/api/push/preferences", headers=AUTH).get_json()
    assert body["preferences_set"] is True
    assert not any(e["enabled"] for e in body["engines"])


def test_test_push_only_buzzes_the_newest_surface(client, member, fake_supabase,
                                                  monkeypatch):
    sent_to = []
    monkeypatch.setattr(W, "send_one",
                        lambda sub, note, ttl=900, **k:
                        (sent_to.append(sub["endpoint"]), (201, ""))[1])
    for ep, when in (("https://web.push.apple.com/Qold", "2026-12-20T00:00:00+00:00"),
                     ("https://web.push.apple.com/Qnew", "2026-12-21T00:00:00+00:00")):
        client.post("/api/push/subscribe", headers=AUTH, json={"subscription": _sub(ep)})
        fake_supabase._store["bcs_push_subscriptions"][-1]["updated_at"] = when
    r = client.post("/api/push/test", headers=AUTH, json={})
    assert r.get_json()["sent"] == 1
    assert sent_to == ["https://web.push.apple.com/Qnew"]


def test_healed_endpoint_keeps_its_banner_rank(client, member, fake_supabase):
    client.post("/api/push/subscribe", headers=AUTH,
                json={"subscription": _sub("https://web.push.apple.com/Qdash")})
    fake_supabase._store["bcs_push_subscriptions"][0]["updated_at"] = \
        "2026-12-20T00:00:00+00:00"
    client.post("/api/push/subscribe", headers=AUTH, json={
        "subscription": _sub("https://web.push.apple.com/Qdash2"),
        "healed_from_endpoint": "https://web.push.apple.com/Qdash"})
    rows = fake_supabase._store["bcs_push_subscriptions"]
    assert [r["endpoint"] for r in rows] == ["https://web.push.apple.com/Qdash2"]
    assert rows[0]["updated_at"] == "2026-12-20T00:00:00+00:00"


def test_retried_entry_after_close_stays_quiet(fake_supabase):
    state = {"tickers": SIGNUM}
    _subscribed(fake_supabase, state)
    event = _queue(fake_supabase, dict(SIGNAL, status="Closed"))
    calls = []
    sender = lambda s, n, ttl=900: (calls.append(n), (201, ""))[1]
    assert P.dispatch_event(fake_supabase, event, sender=sender)["sent"] == 0
    assert not calls and fake_supabase._store["bcs_push_outbox"][0]["finished_at"]


def test_audit_migration_closes_shadow_pick_and_claim_cap():
    sql = (ROOT / "supabase/migrations/20261226010000_push_alerts_audit_fixes.sql").read_text()
    # Vigil pick resolves against live only, twice (list and scalar).
    assert sql.count("= any (r.live)") == 2
    assert "attempts < 5" not in sql
    assert "order by created_at, event_id" in sql
    assert "for update skip locked" in sql
    assert "interval '15 minutes'" in sql


# ---------- drift ----------

def _ts_roster(name):
    text = (ROOT / "supabase/functions/_shared/tickers.ts").read_text()
    block = re.search(rf"export const {name} = \[(.*?)\]", text, re.S)
    assert block, name
    return re.findall(r'"([A-Z]+)"', block.group(1))


def test_push_rosters_match_tickers_ts():
    live = _ts_roster("LIVE_TICKERS")
    assert P.LIVE_TICKERS == live
    sql = (ROOT / "supabase/migrations/20261220170000_push_alerts.sql").read_text()
    arrays = {m.group(1): re.findall(r"'([A-Z]+)'", m.group(2))
              for m in re.finditer(r"(\w+) text\[\] := array\[([^\]]*)\]", sql)}
    assert arrays["live"] == live
    assert arrays["signum"] == _ts_roster("SIGNUM_TICKERS")
    assert arrays["channel"] == live + _ts_roster("CHANNEL_TICKERS")


def test_migration_keeps_push_tables_service_role_only():
    sql = (ROOT / "supabase/migrations/20261220170000_push_alerts.sql").read_text()
    assert "create policy" not in sql.lower()
    assert "for update skip locked" in sql
    assert "unique (signal_id, event_kind)" in sql
    assert "trial_ends_at" in sql  # defensive: the column may not exist yet
    assert "to_jsonb(mine)" in sql

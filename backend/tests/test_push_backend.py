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
          "play_stop": 680.5, "status": "Open"}


def test_full_payload_carries_only_real_fields():
    note = P.alert_note(SIGNAL, "entry", "full")
    assert note["title"] == "SPY Call $685"
    assert note["body"] == "Expires 2026-12-23 · Premium $2.40 · SPY $685.12 · Stop $680.50"
    assert note["url"] == "/dashboard.html?alert=sig-1&symbol=SPY"


def test_minimal_payload_leaks_nothing():
    note = P.alert_note(SIGNAL, "entry", "minimal")
    assert note["title"] == "New SPY alert"
    for leaked in ("685", "Call", "2.40", "2026-12-23"):
        assert leaked not in note["title"] + note["body"]


def test_missing_play_levels_drop_out_instead_of_printing_blanks():
    sparse = {"id": "s2", "stock": "AMD", "contract_type": "Put", "strike": 150.5}
    note = P.alert_note(sparse, "entry", "full")
    assert note["title"] == "AMD Put $150.5"
    assert "None" not in note["body"] and "$" not in note["body"]


def test_close_payload_never_invents_pnl():
    closed = dict(SIGNAL, status="Closed", exit_reason="Initial Stop Hit",
                  exit_premium=1.1, exit_price=680.4, realized_pnl=None,
                  premium_modeled=True)
    note = P.alert_note(closed, "close", "full")
    assert note["title"] == "SPY Call $685 closed"
    assert "Initial Stop Hit" in note["body"] and "Exit premium $1.10" in note["body"]
    assert "P&L" not in note["body"] and "-$" not in note["body"]
    assert P.alert_note(closed, "close", "minimal")["title"] == "SPY alert closed"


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
    assert body["detail_level"] == "minimal"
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


def _subscribed(fake, tickers, engines=None, detail="minimal", endpoint=APPLE):
    fake.on_rpc("bcs_push_tickers_for_user", lambda p: list(tickers["tickers"]))
    fake._store.setdefault("bcs_push_subscriptions", []).append(
        {"user_id": "user-1", "email": "m@example.com", "endpoint": endpoint,
         "p256dh": W.b64u(b"\x04" + b"1" * 64), "auth": W.b64u(b"2" * 16)})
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
    assert calls[0]["title"] == "New SPY alert"
    assert event["finished_at"] or \
        fake_supabase._store["bcs_push_outbox"][0]["finished_at"]
    # A retry of the same event finds the delivery row and stays quiet.
    assert P.dispatch_event(fake_supabase, event, sender=sender)["sent"] == 0
    assert len(calls) == 1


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

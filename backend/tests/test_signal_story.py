# harness-visible:2026-07-01T06:30:00Z
"""Unit tests for signal story composer and validator."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from signal_story import (  # noqa: E402
    build_context_payload,
    compose_story_draft,
    parse_ticker_biases_from_body,
    validate_polished_story,
)


def test_compose_story_draft_week_with_briefing_and_tape():
    draft = compose_story_draft(
        ticker="NVDA",
        direction="CALL",
        setup_name="call_momentum",
        signal_title="Call Momentum Signal",
        frame={
            "frame_type": "week",
            "weekday_label": "Wednesday",
            "week_return_pct": 1.8,
            "session_phase": "midday session",
            "signals_this_week": 2,
            "last_outcome": "the prior TP1 hit",
        },
        briefing_note="Semis firm; holding the breakout zone.",
        briefing_bias="Bullish",
        tape={"price": 148.25, "vwap": 147.0, "mfi": 62.0},
        technical={"weekly_bull_aligned": True, "reason": "weekly_bull_aligned_30m_timing_ready"},
        contract={"strike": 150.0, "expiry": "2026-07-04", "premium": 3.2},
    )
    assert "NVDA" in draft
    assert "Wednesday" in draft
    assert "1.8" in draft
    assert "Morning desk read" in draft
    assert "ITM call" in draft
    assert "daily and 4-hour" in draft
    assert "alert #2" in draft
    assert "VWAP" not in draft
    assert "MFI" not in draft


def test_compose_story_draft_spy_day_frame():
    draft = compose_story_draft(
        ticker="SPY",
        direction="CALL",
        setup_name="call_momentum",
        signal_title="Call Momentum Signal",
        frame={
            "frame_type": "day",
            "weekday_label": "Tuesday",
            "session_phase": "first hour",
            "gap_pct": 0.35,
        },
        briefing_note=None,
        briefing_bias=None,
        tape={"price": 581.0, "vwap": 580.5, "mfi": 65.0},
        technical={"weekly_bull_aligned": True},
    )
    assert "SPY" in draft
    assert "0.35" in draft
    assert "gap" in draft.lower()
    assert "first hour" in draft


def test_compose_uses_prior_session_not_week_label():
    draft = compose_story_draft(
        ticker="META",
        direction="CALL",
        setup_name="call_momentum",
        signal_title="Call Momentum",
        frame={"frame_type": "week", "weekday_label": "Wednesday", "vs_prior_session_pct": 0.86},
        briefing_note=None,
        briefing_bias=None,
        tape={"price": 618.71, "vwap": 613.42, "mfi": 56.15},
        technical={"weekly_bull_aligned": True},
    )
    assert "yesterday's close" in draft
    assert "week-to-date" not in draft


def test_validator_rejects_invented_number():
    facts = {
        "frame": {"week_return_pct": 1.8},
        "tape": {"price": 148.25},
    }
    draft = "NVDA opened a call on Wednesday."
    polluted = "NVDA ripped 12.5% on AI headline news today."
    ok, reason = validate_polished_story(polluted, draft=draft, facts=facts)
    assert not ok
    assert reason.startswith("unexpected_number")


def test_validator_accepts_richer_rewrite():
    facts = {
        "frame": {"week_return_pct": 1.8, "weekday_label": "Wednesday"},
        "tape": {"price": 148.25, "vwap": 147.0, "mfi": 62.0},
        "technical": {"weekly_bull_aligned": True},
        "briefing": {"note": "Semis firm."},
        "contract": {"strike": 150.0, "expiry": "2026-07-04", "premium": 3.2},
    }
    draft = (
        "NVDA fired a call momentum setup on Wednesday. Weekly structure was bullish. "
        "Shares were +1.8% week-to-date at the trigger. "
        'Morning desk read for NVDA: "Semis firm."'
    )
    polished = (
        "On Wednesday, NVDA triggered a call momentum entry with weekly structure aligned bullish. "
        "Shares were up 1.8% week-to-date, with healthy participation into the move. "
        'The morning desk read was: "Semis firm."'
    )
    ok, reason = validate_polished_story(polished, draft=draft, facts=facts)
    assert ok, reason


def test_build_context_payload_includes_situation():
    payload = build_context_payload(
        vps_facts={
            "ticker": "META",
            "direction": "CALL",
            "setup": {"type": "call_momentum", "label": "Call Momentum"},
            "frame": {"frame_type": "week", "weekday_label": "Wednesday", "vs_prior_session_pct": 0.86},
            "tape": {"price": 618.71, "vwap": 613.42, "mfi": 56.15},
            "technical": {"weekly_bull_aligned": True},
            "contract": {"strike": 617.5, "expiry": "2026-07-02", "premium": 8.35},
        },
        briefing_note="Social names firm into the close.",
        briefing_bias="Bullish",
        signals_this_week=1,
        last_outcome=None,
        polish_enabled=False,
        gemini_api_key="",
        gemini_model="gemini-2.5-flash-lite",
    )
    assert payload["v"] == 2
    assert payload["situation"]["lines"]
    assert "Social names firm" in payload["story_draft"]
    assert "ITM call" in payload["story_draft"]


def test_enrich_tape_adds_price_vs_vwap_pct():
    from signal_story import enrich_tape_with_derived

    tape = enrich_tape_with_derived({"price": 243.32, "vwap": 240.63, "mfi": 73.12})
    assert tape["price_vs_vwap_pct"] == 1.12


def test_validator_allows_price_vs_vwap_pct():
    facts = {
        "tape": {"price": 243.32, "vwap": 240.63, "mfi": 73.12, "price_vs_vwap_pct": 1.12},
        "frame": {"vs_prior_session_pct": 2.41},
    }
    draft = "AMZN fired on Wednesday. Price was +1.12% above the session average."
    polished = (
        "AMZN triggered call momentum on Wednesday with weekly structure aligned bullish. "
        "Price was trading 1.12% above the session average while shares were up 2.41% "
        "versus yesterday's close, with elevated participation into the move."
    )
    ok, reason = validate_polished_story(polished, draft=draft, facts=facts)
    assert ok, reason


def test_validator_allows_expiry_year_in_polished_copy():
    facts = {
        "contract": {"strike": 617.5, "expiry": "2026-07-02", "premium": 8.35},
        "frame": {"vs_prior_session_pct": 9.59},
        "tape": {"price": 618.71, "vwap": 613.42, "mfi": 56.15, "price_vs_vwap_pct": 0.86},
    }
    draft = "META fired a call momentum on Wednesday. ITM call expiring 2026-07-02."
    polished = (
        "META triggered call momentum on Wednesday with the ITM call expiring July 2, 2026 "
        "at the 617.5 strike. Shares were up 9.59% versus yesterday's close with healthy participation."
    )
    ok, reason = validate_polished_story(polished, draft=draft, facts=facts)
    assert ok, reason


def test_build_context_payload_includes_situation():
    payload = build_context_payload(
        vps_facts={
            "ticker": "META",
            "direction": "CALL",
            "setup": {"type": "call_momentum", "label": "Call Momentum"},
            "frame": {"frame_type": "week", "weekday_label": "Wednesday", "vs_prior_session_pct": 0.86},
            "tape": {"price": 618.71, "vwap": 613.42, "mfi": 56.15},
            "technical": {"weekly_bull_aligned": True},
            "contract": {"strike": 617.5, "expiry": "2026-07-02", "premium": 8.35},
        },
        briefing_note="Social names firm into the close.",
        briefing_bias="Bullish",
        signals_this_week=1,
        last_outcome=None,
        polish_enabled=False,
        gemini_api_key="",
        gemini_model="gemini-2.5-flash-lite",
    )
    assert payload["v"] == 2
    assert payload["situation"]["lines"]
    assert "Social names firm" in payload["story_draft"]
    assert "ITM call" in payload["story_draft"]


def test_validator_ignores_iso_date_hyphen_segments():
    facts = {
        "contract": {"strike": 292.5, "expiry": "2026-07-02", "premium": 4.04},
        "frame": {"vs_prior_session_pct": 1.90},
        "tape": {"price": 295.34, "vwap": 293.31, "mfi": 63.07, "price_vs_vwap_pct": 0.69},
    }
    draft = "AAPL fired on Wednesday expiring 2026-07-02."
    polished = (
        "AAPL triggered call momentum on Wednesday with weekly structure aligned bullish. "
        "The ITM call used the 292.5 strike expiring 2026-07-02 while shares were up 1.90% "
        "versus yesterday's close and price held 0.69% above the session average."
    )
    ok, reason = validate_polished_story(polished, draft=draft, facts=facts)
    assert ok, reason


def test_parse_ticker_biases_from_body():
    body = (
        "<p>Today:</p> - NVDA: Bullish — Semis firm; holding breakout. "
        "- SPY: Neutral — Index range-bound into macro."
    )
    parsed = parse_ticker_biases_from_body(body)
    assert parsed["NVDA"]["bias"] == "Bullish"
    assert "Semis firm" in parsed["NVDA"]["note"]
    assert parsed["SPY"]["bias"] == "Neutral"
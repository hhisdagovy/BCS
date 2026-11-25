#!/usr/bin/env python3
"""Unit tests for scripts/build-darkpool-sweep-history.py.

Run: python3 scripts/test-build-darkpool-sweep-history.py
Covers the trailing-mean math (mirrors dp_build.py hist30), the
10-prior-day floor, and the last-30-day window.
"""
import importlib.util
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

SPEC = importlib.util.spec_from_file_location(
    "sweep_history", Path(__file__).with_name("build-darkpool-sweep-history.py")
)
MOD = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MOD)


def _raw(symbol, shares):
    start = date(2026, 10, 1)
    days = [(start + timedelta(days=i)).isoformat() for i in range(len(shares))]
    return {symbol: {d: {"dark_shares": s, "dark_trades": 1, "total_shares": s * 2}
                    for d, s in zip(days, shares)}}


class BuildHistoryTest(unittest.TestCase):
    def test_activity_is_day_vs_trailing_20_day_mean(self):
        shares = [100] * 20 + [150]
        out = MOD.build_history(_raw("AAA", shares))
        self.assertEqual(len(out["AAA"]), 21)
        self.assertEqual(out["AAA"][-1]["dark_pool_activity_pct"], 50.0)
        self.assertEqual(out["AAA"][-1]["dark_shares"], 150)

    def test_activity_null_until_10_prior_days(self):
        shares = [100] * 12
        out = MOD.build_history(_raw("AAA", shares))
        nulls = [e for e in out["AAA"] if e["dark_pool_activity_pct"] is None]
        self.assertEqual(len(nulls), 10)
        self.assertIsNotNone(out["AAA"][10]["dark_pool_activity_pct"])
        self.assertEqual(out["AAA"][10]["dark_pool_activity_pct"], 0.0)

    def test_window_keeps_last_30_days_only(self):
        shares = [100 + i for i in range(35)]
        out = MOD.build_history(_raw("AAA", shares))
        self.assertEqual(len(out["AAA"]), 30)
        self.assertEqual(out["AAA"][0]["date"], "2026-10-06")
        self.assertEqual(out["AAA"][-1]["date"], "2026-11-04")

    def test_dates_sorted_and_symbols_independent(self):
        raw = _raw("AAA", [100] * 15)
        raw.update(_raw("BBB", [200] * 15))
        out = MOD.build_history(raw)
        self.assertEqual(set(out.keys()), {"AAA", "BBB"})
        self.assertEqual(
            [e["date"] for e in out["AAA"]],
            [e["date"] for e in out["BBB"]],
        )
        self.assertEqual(out["BBB"][0]["dark_shares"], 200)


if __name__ == "__main__":
    sys.exit(unittest.main(verbosity=2).wasSuccessful() is False)

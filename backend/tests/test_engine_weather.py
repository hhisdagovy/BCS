"""Deterministic fixtures for recorded engine weather, using stdlib unittest."""

import csv
import importlib.util
import json
import os
import tempfile
import unittest
from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location("engine_weather", Path(__file__).resolve().parents[1] / "engine_weather.py")
weather = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(weather)


class CalendarTests(unittest.TestCase):
    def test_twenty_sessions_cross_labor_day(self):
        days = weather.trading_sessions(date(2026, 10, 5))
        self.assertEqual(len(days), 20)
        self.assertEqual(days[0], date(2026, 9, 8))
        self.assertEqual(days[-1], date(2026, 10, 5))

    def test_sunday_uses_friday(self):
        self.assertEqual(weather.trading_sessions(date(2026, 10, 4))[-1], date(2026, 10, 2))

    def test_holidays_include_good_friday_juneteenth_and_observance(self):
        for day in (date(2026, 4, 3), date(2026, 6, 19), date(2026, 7, 3), date(2026, 12, 25)):
            with self.subTest(day=day):
                self.assertFalse(weather.is_trading_session(day))
        self.assertTrue(weather.is_trading_session(date(2021, 6, 18)))

    def test_half_days_count_and_new_year_saturday_exception(self):
        self.assertTrue(weather.is_trading_session(date(2026, 11, 27)))
        self.assertTrue(weather.is_trading_session(date(2021, 12, 31)))
        self.assertFalse(weather.is_trading_session(date(2023, 1, 2)))

    def test_known_unscheduled_closures(self):
        for day in (date(2001, 9, 11), date(2012, 10, 29), date(2018, 12, 5), date(2025, 1, 9)):
            self.assertFalse(weather.is_trading_session(day))


class WeatherTests(unittest.TestCase):
    fields = ["trade_id", "ticker", "direction", "exit_time_utc", "exit_r_multiple", "is_test", "is_shadow", "mode", "bot_name", "entry_time_utc"]
    now = datetime(2026, 10, 5, 19, tzinfo=timezone.utc)

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def row(self, trade_id="one", ticker="SPY", direction="CALL", r="1", exit="2026-10-05T18:00:00Z", entry="2026-10-05T15:00:00Z", **extra):
        return dict(trade_id=trade_id, ticker=ticker, direction=direction, exit_r_multiple=r, exit_time_utc=exit, entry_time_utc=entry, **extra)

    def write(self, ticker, rows, fields=None):
        folder = self.root / ticker.lower()
        folder.mkdir(exist_ok=True)
        path = folder / (ticker.lower() + "_trade_log.csv")
        with path.open("w", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fields or self.fields)
            writer.writeheader()
            writer.writerows(rows)
        return path

    def report(self, engines=("SPY",), now=None):
        return weather.build_weather_report(now=now or self.now, log_dir=self.root, engines=engines)

    def test_rank_recorded_put_zero_and_mean_without_price_simulation(self):
        self.write("SPY", [self.row("loss", r="-1", exit="2026-10-02T18:00:00Z"), self.row("put", direction="PUT", r="2.5")])
        self.write("TSLA", [self.row(ticker="TSLA", r="0")])
        result = self.report(("TSLA", "SPY"))
        self.assertEqual(result["order"], ["SPY", "TSLA"])
        spy, tsla = result["engines"]
        self.assertEqual((spy["total_r"], spy["mean_r"], spy["rank"], spy["wins"], spy["losses"]), (1.5, .75, 1, 1, 1))
        self.assertEqual(tsla["status"], "flat")
        self.assertEqual(tsla["flats"], 1)
        self.assertEqual(tsla["streak"], {"kind": "flat", "count": 1})

    def test_ties_share_rank_and_alphabetic_order(self):
        for ticker, r in (("SPY", "1"), ("AAPL", "1"), ("META", "-1")):
            self.write(ticker, [self.row(ticker=ticker, r=r)])
        result = self.report(("SPY", "META", "AAPL"))
        self.assertEqual(result["order"], ["AAPL", "SPY", "META"])
        self.assertEqual([item["rank"] for item in result["engines"]], [1, 1, 3])
        self.assertEqual(result["engines"][-1]["status"], "cold")

    def test_missing_r_leaves_partial_engine_unranked(self):
        self.write("SPY", [self.row("valid", r="100"), self.row("missing", r="")])
        self.write("TSLA", [self.row(ticker="TSLA", r="-1")])
        result = self.report(("SPY", "TSLA"))
        self.assertEqual(result["order"], ["TSLA", "SPY"])
        spy = result["engines"][-1]
        self.assertEqual((spy["status"], spy["rank"], spy["total_r"], spy["missing_r"]), ("incomplete", None, None, 1))
        self.assertEqual(spy["coverage"]["recorded_r_count"], 1)
        self.assertEqual(spy["closed_count"], 2)

    def test_nonfinite_results_are_missing(self):
        self.write("SPY", [self.row(str(i), r=r) for i, r in enumerate(("NaN", "inf", "-inf", "n/a"))])
        result = self.report()["engines"][0]
        self.assertEqual(result["missing_r"], 4)
        json.dumps(result, allow_nan=False)

    def test_latest_duplicate_wins_once(self):
        self.write("SPY", [self.row(r="1"), self.row(r="2")])
        result = self.report()["engines"][0]
        self.assertEqual((result["total_r"], result["closed_count"]), (2, 1))

    def test_correction_to_open_prevents_counting_old_exit(self):
        self.write("SPY", [self.row(r="1"), self.row(exit="", r="")])
        self.assertEqual(self.report()["engines"][0]["status"], "no-data")

    def test_open_future_outside_window_and_closed_holiday_are_excluded(self):
        self.write("SPY", [
            self.row("open", exit="", r=""),
            self.row("future", exit="2026-10-05T20:00:00Z"),
            self.row("past", exit="2026-09-04T18:00:00Z"),
            self.row("holiday", exit="2026-09-07T18:00:00Z"),
            self.row("valid", exit="2026-09-08T18:00:00Z", r="0"),
        ])
        result = self.report()["engines"][0]
        self.assertEqual((result["closed_count"], result["missing_r"], result["total_r"]), (1, 0, 0))

    def test_test_shadow_wrong_ticker_and_direction_are_excluded(self):
        self.write("SPY", [
            self.row("testticker", ticker="TEST12"), self.row("test", is_test="true"),
            self.row("shadow", is_shadow="1"), self.row("paper", mode="paper"),
            self.row("namedshadow", bot_name="SPY_SHADOW"), self.row("namedtest", bot_name="SPY_TEST"),
            self.row("wrong", ticker="META"), self.row("direction", direction="INVALID"),
            self.row("valid", r="2"),
        ])
        result = self.report()["engines"][0]
        self.assertEqual((result["closed_count"], result["total_r"]), (1, 2))

    def test_exit_date_is_eastern_and_naive_canonical_timestamp_is_utc(self):
        self.write("SPY", [self.row(exit="2026-10-06T00:00:00")])
        now = datetime(2026, 10, 6, 1, tzinfo=timezone.utc)
        result = self.report(now=now)
        self.assertEqual(result["window_end"], "2026-10-05")
        self.assertEqual(result["engines"][0]["closed_count"], 1)

    def test_streak_and_daily_cumulative_r(self):
        self.write("SPY", [
            self.row("a", r="3", exit="2026-09-08T18:00:00Z"),
            self.row("b", r="0", exit="2026-10-01T18:00:00Z"),
            self.row("c", r="-1", exit="2026-10-02T18:00:00Z"),
            self.row("d", r="-2"),
        ])
        result = self.report()["engines"][0]
        self.assertEqual(result["streak"], {"kind": "loss", "count": 2})
        self.assertEqual(result["status"], "flat")
        self.assertEqual(len(result["sparkline"]), 20)
        self.assertEqual(result["sparkline"][0]["cumulative_r"], 3)
        self.assertEqual(result["sparkline"][-1]["cumulative_r"], 0)

    def test_subprecision_total_has_consistent_flat_status(self):
        self.write("SPY", [self.row(r="0.000000001")])
        result = self.report()["engines"][0]
        self.assertEqual((result["total_r"], result["status"]), (0, "flat"))

    def test_invalid_timestamp_or_id_is_honestly_incomplete(self):
        self.write("SPY", [self.row("bad", exit="not-a-date"), self.row("", r="4"), self.row("good")])
        result = self.report()["engines"][0]
        self.assertEqual(result["coverage"]["invalid_record_count"], 2)
        self.assertEqual(result["status"], "incomplete")
        self.assertIsNone(result["rank"])

    def test_no_data_and_unavailable_are_distinct_without_paths(self):
        self.write("SPY", [])
        result = self.report(("SPY", "TSLA"))
        self.assertEqual([item["status"] for item in result["engines"]], ["no-data", "unavailable"])
        self.assertNotIn(str(self.root), json.dumps(result))

    def test_bad_header_and_unreadable_file_are_unavailable(self):
        path = self.write("SPY", [{"ticker": "SPY"}], fields=["ticker"])
        self.assertEqual(self.report()["engines"][0]["status"], "unavailable")
        path.write_bytes(b"\xff\xfe")
        self.assertEqual(self.report()["engines"][0]["status"], "unavailable")
        with patch.object(Path, "open", side_effect=PermissionError("private path")):
            result = self.report()["engines"][0]
        self.assertEqual(result["status"], "unavailable")
        self.assertNotIn("private path", json.dumps(result))

    def test_every_fetch_reads_new_results_without_cron(self):
        self.write("SPY", [self.row(r="1")])
        self.assertEqual(self.report()["engines"][0]["total_r"], 1)
        self.write("SPY", [self.row(r="-1")])
        self.assertEqual(self.report()["engines"][0]["total_r"], -1)

    def test_configuration_validates_roster_and_has_eleven_live_default(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(weather.configured_engines(), list(weather.LIVE_TICKERS))
        self.assertEqual(list(weather.LIVE_TICKERS),
                         ["SPY", "TSLA", "META", "AAPL", "AMZN", "CRM", "SPCX", "MSFT", "GOOGL", "TSM", "AMD"])
        self.assertEqual(weather.configured_engines("SPY, META,SPY"), ["SPY", "META"])
        for raw in ("TEST", "../SPY", "", "SPY,FAKE", "NVDA", "SPY,NVDA"):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                weather.configured_engines(raw)

    def test_new_live_engines_rank_from_live_closes_only(self):
        # (2026-12-01) The five new engines flipped from shadow in late
        # November, but their logs carry no mode marker, so the pre-flip
        # paper trades counted as live: CRM showed #1 at +12.10R from six
        # shadow closes. Only trades entered on or after the live date
        # count. Real December 1 numbers: MSFT's two live closes (+5.26R
        # entered Nov 30, +3.87R entered Dec 1) total +9.13R; CRM, TSM and
        # GOOGL have no live closes yet, so they are unranked. The SPCX
        # row entered ON its live date counts, pinning the boundary.
        now = datetime(2026, 12, 1, 19, tzinfo=timezone.utc)
        self.write("CRM", [self.row("c1", ticker="CRM", r="9.2", entry="2026-11-18T16:00:00Z", exit="2026-11-19T20:00:00Z")])
        self.write("TSM", [self.row("t1", ticker="TSM", r="13.26", entry="2026-11-24T16:40:00Z", exit="2026-11-25T20:00:00Z")])
        self.write("GOOGL", [self.row("g1", ticker="GOOGL", r="-1.13", entry="2026-11-25T16:00:00Z", exit="2026-11-25T21:00:00Z")])
        self.write("SPCX", [
            self.row("s1", ticker="SPCX", r="-1", entry="2026-11-25T15:20:00Z", exit="2026-11-25T20:00:00Z"),
            self.row("s2", ticker="SPCX", r="2", entry="2026-11-26T15:00:00Z", exit="2026-12-01T18:00:00Z"),
        ])
        self.write("MSFT", [
            self.row("m0", ticker="MSFT", r="-1.58", entry="2026-11-24T15:10:00Z", exit="2026-11-25T20:00:00Z"),
            self.row("m1", ticker="MSFT", r="5.26", entry="2026-11-30T17:00:00Z", exit="2026-12-01T18:00:00Z"),
            self.row("m2", ticker="MSFT", r="3.87", entry="2026-12-01T15:10:00Z", exit="2026-12-01T18:30:00Z"),
        ])
        result = self.report(("MSFT", "CRM", "TSM", "GOOGL", "SPCX"), now=now)
        self.assertEqual(result["order"], ["MSFT", "SPCX", "CRM", "TSM", "GOOGL"])
        msft, spcx, crm, tsm, googl = result["engines"]
        self.assertEqual((msft["total_r"], msft["rank"], msft["status"], msft["closed_count"]), (9.13, 1, "hot", 2))
        self.assertEqual((spcx["total_r"], spcx["rank"], spcx["status"], spcx["closed_count"]), (2, 2, "hot", 1))
        for engine in (crm, tsm, googl):
            self.assertEqual((engine["status"], engine["rank"], engine["total_r"], engine["closed_count"]),
                             ("no-data", None, None, 0))


if __name__ == "__main__":
    unittest.main()

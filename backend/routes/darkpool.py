"""Dark pool dashboard data route.

Serves the daily dark-pool activity JSON built by the off-exchange tape
pipeline. Read-only, no secrets, no writes.
"""

import json
import os

from flask import jsonify

from app_state import state

app = state.app

DARKPOOL_PATH = os.environ.get(
    "DARKPOOL_JSON_PATH", "/opt/mission-control/data/darkpool.json"
)
DARKPOOL_SWEEP_PATH = os.environ.get(
    "DARKPOOL_SWEEP_JSON_PATH", "/opt/mission-control/data/darkpool_sweep.json"
)
DARKPOOL_SWEEP_HISTORY_PATH = os.environ.get(
    "DARKPOOL_SWEEP_HISTORY_JSON_PATH",
    "/opt/mission-control/data/darkpool_sweep_history.json",
)


def _serve_json(path):
    """Read one published JSON file. 503 when missing, 502 when unreadable."""
    try:
        with open(path) as f:
            payload = json.load(f)
    except FileNotFoundError:
        return jsonify({"error": "Dark pool data is not available yet."}), 503
    except (OSError, ValueError):
        return jsonify({"error": "Dark pool data could not be read."}), 502
    return jsonify(payload)


@app.route("/api/darkpool")
def darkpool_data():
    """Return the latest dark-pool activity payload for the member dashboard."""
    return _serve_json(DARKPOOL_PATH)


@app.route("/api/darkpool/sweep")
def darkpool_sweep_data():
    """Return the latest 1,506-symbol sweep payload for the member page."""
    return _serve_json(DARKPOOL_SWEEP_PATH)


@app.route("/api/darkpool/sweep-history")
def darkpool_sweep_history_data():
    """Return per-symbol 30-day history for the member page date picker."""
    return _serve_json(DARKPOOL_SWEEP_HISTORY_PATH)

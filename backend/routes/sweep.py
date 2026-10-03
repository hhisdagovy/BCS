"""Market sweep route.

Serves the market-wide dark-pool sweep JSON (1,506 symbols across the
large/mid/small cap buckets) built by the VPS sweep pipeline. Read-only,
no secrets, no writes.
"""

import json
import os

from flask import jsonify

from app_state import state

app = state.app

SWEEP_PATH = os.environ.get(
    "SWEEP_JSON_PATH", "/opt/mission-control/data/darkpool_sweep.json"
)


@app.route("/api/darkpool/sweep")
def sweep_data():
    """Return the latest market-sweep dark-pool payload for the screener."""
    try:
        with open(SWEEP_PATH) as f:
            payload = json.load(f)
    except FileNotFoundError:
        return jsonify({"error": "Market sweep data is not available yet."}), 503
    except (OSError, ValueError):
        return jsonify({"error": "Market sweep data could not be read."}), 502
    return jsonify(payload)

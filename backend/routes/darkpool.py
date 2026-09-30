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


@app.route("/api/darkpool")
def darkpool_data():
    """Return the latest dark-pool activity payload for the member dashboard."""
    try:
        with open(DARKPOOL_PATH) as f:
            payload = json.load(f)
    except FileNotFoundError:
        return jsonify({"error": "Dark pool data is not available yet."}), 503
    except (OSError, ValueError):
        return jsonify({"error": "Dark pool data could not be read."}), 502
    return jsonify(payload)

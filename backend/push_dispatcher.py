#!/usr/bin/env python3
"""The push dispatcher: drains the outbox, in its own process.

Nothing here runs inside Flask or anywhere near the engine, which is
the structural answer to "never slow or block Telegram." The engine
posts its Telegram alert from another repo, a trigger queues one
indexed row when the signal lands, and this process notices a few
seconds later. If it dies, Telegram members never know and push members
get silence, which is the right direction to fail.

Off by default. BCS_PUSH_DISPATCHER_ENABLED has to be set before a loop
sends anything, so deploying the code and flipping the channel on stay
two separate decisions, and rollback is the flag.

    python push_dispatcher.py --once    one pass (still needs the flag)
    python push_dispatcher.py --loop    the service
    python push_dispatcher.py --dry-run claim nothing, print what's ready

Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, the BCS_PUSH_VAPID_* trio,
BCS_PUSH_POLL_SECONDS (default 5), BCS_PUSH_DASHBOARD_URL (optional,
defaults to the relative /dashboard.html).
"""

import argparse
import logging
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from services import push as push_svc  # noqa: E402
from services import webpush  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("bcs-push")


def _client():
    url = os.environ.get("SUPABASE_URL", "").strip()
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        log.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set")
        return None
    from supabase import create_client

    return create_client(url, key)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--loop", action="store_true")
    ap.add_argument("--once", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if not args.dry_run and not push_svc.dispatcher_enabled():
        log.info("BCS_PUSH_DISPATCHER_ENABLED isn't set, so nothing sends. "
                 "That's the default, not an error.")
        return 0
    supabase = _client()
    if supabase is None:
        return 2
    if args.dry_run:
        rows = getattr(supabase.table("bcs_push_outbox").select("*")
                       .is_("finished_at", "null").limit(20).execute(), "data", []) or []
        print("%d unfinished outbox event(s); nothing claimed, nothing sent" % len(rows))
        for r in rows:
            print(" ", r.get("event_kind"), r.get("stock"), r.get("created_at"),
                  "attempts", r.get("attempts"))
        return 0

    if not webpush.vapid_config():
        log.error("VAPID keys aren't configured; refusing to claim events I can't send")
        return 2

    poll = max(2, int(os.environ.get("BCS_PUSH_POLL_SECONDS", "5") or 5))
    while True:
        try:
            totals = push_svc.run_once(supabase)
            if totals["events"]:
                log.info("push pass: %s", totals)
        except Exception as exc:
            # The outbox keeps the work; a Supabase blip costs one poll.
            log.warning("push pass failed: %s", exc)
        if not args.loop:
            return 0
        time.sleep(poll)


if __name__ == "__main__":
    raise SystemExit(main())

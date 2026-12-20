#!/usr/bin/env bash
# The trial clock's VPS half. NOT INSTALLED by the build that wrote it.
#
# Install (after the migration and the trial-lifecycle deploy, with his
# go): copy to the VPS beside the other BCS cron scripts, point ENV_FILE
# at the file that already holds SUPABASE_URL and
# SUPABASE_SERVICE_ROLE_KEY, then add:
#
#   */15 * * * * /path/to/trial-lifecycle-cron.sh >> /var/log/bcs-trial.log 2>&1
#
# The key must be the exact one Supabase injects into the function,
# since the function compares the bearer against it directly. Fifteen
# minutes is plenty: access closes on the date itself in the database
# and in entitledTickers, so this job only decides how soon the
# Telegram kick and the goodbye email follow. A missed run costs
# nothing, because every pass is idempotent and the next one picks up
# whatever is still due.
set -euo pipefail

ENV_FILE="${ENV_FILE:-/opt/bcs/backend/.env}"
if [ -f "$ENV_FILE" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
fi

: "${SUPABASE_URL:?SUPABASE_URL is not set}"
: "${SUPABASE_SERVICE_ROLE_KEY:?SUPABASE_SERVICE_ROLE_KEY is not set}"

# One argument, an ISO timestamp, moves the clock for a proof run.
# Normal cron passes nothing and the function uses its own now.
if [ $# -ge 1 ]; then
  BODY="{\"now\":\"$1\"}"
else
  BODY='{}'
fi

RESPONSE=$(curl -sS -m 120 -w '\n%{http_code}' -X POST \
  "${SUPABASE_URL%/}/functions/v1/trial-lifecycle" \
  -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}" \
  -H "Content-Type: application/json" \
  -d "$BODY")
CODE=$(printf '%s' "$RESPONSE" | tail -n1)
PAYLOAD=$(printf '%s' "$RESPONSE" | sed '$d')

# Quiet when nothing was due. A log line every fifteen minutes saying
# "nothing happened" is how the real failure hides.
case "$PAYLOAD" in
  *'"warned":[]'*'"expired":[]'*'"vigilClosed":[]'*'"errors":[]'*) ;;
  *) printf '%s trial-lifecycle %s %s\n' "$(date -u +%FT%TZ)" "$CODE" "$PAYLOAD" ;;
esac

[ "$CODE" = "200" ] || [ "$CODE" = "207" ]

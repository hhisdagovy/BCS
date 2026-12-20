#!/usr/bin/env bash
# deploy-checkout-functions.sh
#
# Preflight, and with --deploy the actual deploy, for the two Supabase Edge
# Functions behind the pricing sheet:
#
#   1. stripe-checkout-fulfillment   (the receiver)
#   2. stripe-lifecycle              (refunds and disputes)
#   3. create-checkout-session       (the sender)
#
# The order matters. The receivers go first, so no session the sender
# creates can ever land on a webhook that doesn't know about unpaid bank
# debits or Oculus yet, and no refund can revoke an upgrade the lifecycle
# function hasn't learned to spare. If a deploy fails the script stops; it
# never deploys the sender on its own.
#
# Where this runs: the Oracle VPS (ssh bcs-backend), as root. The Supabase
# CLI lives at /opt/bcs/bin/supabase there and the access token at
# /root/.supabase_access_token. The token is scoped to functions, so it
# can't `supabase link` a project; every CLI call passes --project-ref
# instead, and the Management API may refuse the secrets list (403). The
# script treats that refusal as "unknown", says so plainly, and checks what
# it can through the deployed endpoints afterwards.
#
# Dry-run is the default. A dry run does every check, builds the throwaway
# deploy copy, prints the exact commands a deploy would run, and probes the
# endpoints as they stand right now. It changes nothing on Supabase.
# Deploying takes two explicit flags:
#
#   sudo bash scripts/deploy-checkout-functions.sh --deploy --constraint-checked
#
# --constraint-checked is your word that you've run the checks in
# supabase/migrations/20261218000000_checkout_payment_statuses.sql and
# supabase/migrations/20261219210000_oculus_checkout_constraints.sql and
# applied whatever a constraint needed (the payment statuses, then
# product_key 'oculus' and orders plan_key 'full'). Set the
# STRIPE_PRICE_OCULUS secret before this script too: fulfillment's price
# fallback and the sender both read it, and a missing one leaves Oculus
# checkout failing closed with a 503 that names it. The new
# fulfillment writes payment_pending and payment_failed to bcs_orders and
# bcs_provisioning_events. A CHECK constraint that doesn't allow them makes
# the webhook throw on every unpaid bank debit. Stripe redelivers, so it's
# recoverable, but there's no reason to ship into it.
#
# SECRETS: this script never prints a secret value or the token. The
# Management API calls run inside a small python3 helper that reads the
# token file itself and prints only HTTP status, function metadata, and
# secret NAMES. The token reaches the CLI through SUPABASE_ACCESS_TOKEN,
# never through argv, so it can't show up in a process list. Don't run this
# script with `bash -x`; that would defeat the point.
#
# TEST-MODE WARNING, the important one: Supabase function secrets belong to
# the whole project. There is no per-function or per-environment split here.
# Swapping STRIPE_SECRET_KEY (and the price ids and webhook secret) to Stripe
# test-mode values so you can run a test purchase would point the LIVE
# stripe-checkout-fulfillment and stripe-lifecycle webhooks at test mode at
# the same moment. Real Stripe events would then fail signature checks or
# retrieve sessions that don't exist in test mode, and real money would go
# unfulfilled until somebody noticed and swapped back. Don't swap blindly.
# The safe shapes for an end-to-end test are a separate Supabase project with
# test secrets, or a small real purchase in live mode that you refund, with
# the webhook log open while you do it. See
# docs/runbooks/checkout-functions-deploy.md.
#
# The repo's supabase/config.toml still has a legacy [inbucket] section that
# CLI 3.5.0 rejects. Rather than edit the repo as a side effect of a deploy,
# the script copies supabase/ into a throwaway directory, renames the section
# to [local_smtp] there, and deploys from the copy. The copy is deleted on
# exit unless you pass --keep-temp. Fixing config.toml in the repo is its own
# small reviewed change, not deploy fallout.
#
# Exit codes: 0 clean, 1 checks failed or a deploy step failed, 2 bad usage.
#
# Overrides for testing the script itself (you shouldn't need them on the VPS):
#   SUPABASE_CLI, SUPABASE_TOKEN_FILE, BCS_SUPABASE_PROJECT_REF,
#   SUPABASE_API_BASE, BCS_FUNCTIONS_BASE, BCS_REPO_DIR

set -uo pipefail

PROJECT_REF="${BCS_SUPABASE_PROJECT_REF:-loseeckvcgpwdkoasvbu}"
TOKEN_FILE="${SUPABASE_TOKEN_FILE:-/root/.supabase_access_token}"
SUPABASE_CLI="${SUPABASE_CLI:-/opt/bcs/bin/supabase}"
API_BASE="${SUPABASE_API_BASE:-https://api.supabase.com}"
FUNCTIONS_BASE="${BCS_FUNCTIONS_BASE:-https://${PROJECT_REF}.supabase.co/functions/v1}"
SITE_ORIGIN="https://bcs.ad"

# Receivers first, sender last. See the header.
FUNCTIONS=(stripe-checkout-fulfillment stripe-lifecycle create-checkout-session)

# Names only, always. The first six are the checkout path itself.
# FULFILLMENT_FROM_EMAIL is also a hard requireEnv in the welcome email, so a
# deploy without it would take money and then fail to mail the password link.
REQUIRED_SECRETS=(
  STRIPE_SECRET_KEY
  STRIPE_PUBLISHABLE_KEY
  STRIPE_PRICE_SINGLE_CHANNEL
  STRIPE_PRICE_FULL_BUNDLE
  STRIPE_PRICE_OCULUS
  STRIPE_LIFECYCLE_WEBHOOK_SECRET
  STRIPE_WEBHOOK_SECRET
  APP_LOGIN_URL
  FULFILLMENT_FROM_EMAIL
)
# The welcome email needs at least one of these two.
EMAIL_PROVIDER_SECRETS=(RESEND_API_KEY POSTMARK_SERVER_TOKEN)
OPTIONAL_SECRETS=(APP_SET_PASSWORD_REDIRECT_URL)
# Supabase injects these into every function. Their absence from the secrets
# list is normal and never a failure.
INJECTED_SECRETS=(SUPABASE_URL SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY SUPABASE_DB_URL)

SQL_FILE="supabase/migrations/20261218000000_checkout_payment_statuses.sql"
OCULUS_SQL_FILE="supabase/migrations/20261219210000_oculus_checkout_constraints.sql"
RUNBOOK="docs/runbooks/checkout-functions-deploy.md"

MODE="dry-run"
CONSTRAINT_CHECKED=0
ALLOW_MISSING_SECRETS=0
DO_PROBE=1
KEEP_TEMP=0
REPO_DIR="${BCS_REPO_DIR:-}"

FAILURES=()
WARNINGS=()
TMP_DIR=""

usage() {
  cat <<'EOF'
Usage: deploy-checkout-functions.sh [--dry-run | --deploy --constraint-checked] [options]

Runs on the VPS as root. Dry-run is the default and changes nothing.

  --dry-run                Every check, no deploy. (default)
  --deploy                 Deploy both functions after preflight passes.
  --constraint-checked     Required with --deploy. Your word that the SQL
                           constraint check ran and any needed migration
                           is applied.
  --allow-missing-secrets  Deploy even though the secrets list shows a
                           required name missing. You'd better have a reason.
  --no-probe               Skip the HTTP probes of the function endpoints.
  --keep-temp              Keep the throwaway deploy copy and print its path.
  --repo DIR               Repo root (default: the parent of this script).
  -h, --help               This text.

The header comment in the script carries the warnings that matter, including
why you must not swap project secrets to Stripe test mode.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) MODE="dry-run" ;;
    --deploy) MODE="deploy" ;;
    --constraint-checked) CONSTRAINT_CHECKED=1 ;;
    --allow-missing-secrets) ALLOW_MISSING_SECRETS=1 ;;
    --no-probe) DO_PROBE=0 ;;
    --keep-temp) KEEP_TEMP=1 ;;
    --repo)
      shift
      [[ $# -gt 0 ]] || { echo "--repo needs a directory" >&2; exit 2; }
      REPO_DIR="$1"
      ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

if [[ -z "$REPO_DIR" ]]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  REPO_DIR="$(dirname "$SCRIPT_DIR")"
fi

ok()   { printf '  ok    %s\n' "$*"; }
info() { printf '  info  %s\n' "$*"; }
warn() { WARNINGS+=("$*"); printf '  warn  %s\n' "$*"; }
fail() { FAILURES+=("$*"); printf '  FAIL  %s\n' "$*"; }
head2() { printf '\n%s\n' "$*"; }

# shellcheck disable=SC2329  # invoked by the EXIT trap below
cleanup() {
  if [[ -n "$TMP_DIR" && -d "$TMP_DIR" ]]; then
    if [[ "$KEEP_TEMP" -eq 1 ]]; then
      echo "Throwaway deploy copy kept at: $TMP_DIR"
    else
      rm -rf "$TMP_DIR"
    fi
  fi
}
trap cleanup EXIT

echo "BCS checkout functions: $MODE"
echo "Project $PROJECT_REF, functions ${FUNCTIONS[*]}"
echo "Repo $REPO_DIR"
if [[ "$MODE" == "dry-run" ]]; then
  echo "Nothing will be deployed. A real deploy needs --deploy --constraint-checked."
fi

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  if [[ "$MODE" == "deploy" && "${BCS_DEPLOY_ALLOW_NONROOT:-0}" != "1" ]]; then
    fail "Deploy runs as root on the VPS (the token file is root-only). Re-run with sudo. BCS_DEPLOY_ALLOW_NONROOT=1 exists only so the script's own mock tests can run unprivileged."
  elif [[ "$MODE" == "deploy" ]]; then
    warn "Deploying without root because BCS_DEPLOY_ALLOW_NONROOT=1. That's a test setting, not a VPS setting."
  else
    warn "Not running as root. Fine for a local dry run; the VPS checks will likely fail here."
  fi
fi

if [[ "$MODE" == "deploy" && "$CONSTRAINT_CHECKED" -ne 1 ]]; then
  fail "--deploy needs --constraint-checked. Run section 1 of $SQL_FILE first, apply section 2 if it says to, then pass the flag."
fi

# ---------------------------------------------------------------- repo
head2 "Repo"
for f in supabase/config.toml supabase/functions/_shared/checkout.ts; do
  if [[ -f "$REPO_DIR/$f" ]]; then ok "$f"; else fail "Missing $f under $REPO_DIR"; fi
done
for fn in "${FUNCTIONS[@]}"; do
  if [[ -f "$REPO_DIR/supabase/functions/$fn/index.ts" ]]; then
    ok "supabase/functions/$fn/index.ts"
  else
    fail "Missing supabase/functions/$fn/index.ts"
  fi
done
if [[ -f "$REPO_DIR/$SQL_FILE" ]]; then ok "$SQL_FILE"; else warn "SQL check not found at $SQL_FILE (partial copy of the repo?)"; fi
if [[ -f "$REPO_DIR/$OCULUS_SQL_FILE" ]]; then ok "$OCULUS_SQL_FILE"; else warn "SQL check not found at $OCULUS_SQL_FILE (partial copy of the repo?)"; fi

if command -v git >/dev/null 2>&1 && git -C "$REPO_DIR" rev-parse --git-dir >/dev/null 2>&1; then
  info "git $(git -C "$REPO_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null) at $(git -C "$REPO_DIR" rev-parse --short HEAD 2>/dev/null)"
  dirty="$(git -C "$REPO_DIR" status --porcelain -- supabase 2>/dev/null | head -20)"
  if [[ -n "$dirty" ]]; then
    warn "supabase/ has uncommitted changes. A deploy would ship them as they stand:"
    printf '%s\n' "$dirty" | sed 's/^/          /'
  else
    ok "supabase/ is clean in git"
  fi
else
  info "No git checkout here (a copied tree on the VPS is normal). Make sure the copy matches the reviewed commit."
fi

# ---------------------------------------------------------------- CLI
head2 "Supabase CLI"
if [[ ! -x "$SUPABASE_CLI" ]] && command -v supabase >/dev/null 2>&1; then
  SUPABASE_CLI="$(command -v supabase)"
  info "Default CLI path missing; using $SUPABASE_CLI from PATH"
fi
CLI_OK=0
if [[ -x "$SUPABASE_CLI" ]]; then
  if cli_version="$("$SUPABASE_CLI" --version 2>/dev/null | head -1)"; then
    ok "$SUPABASE_CLI ($cli_version)"
    CLI_OK=1
  else
    fail "$SUPABASE_CLI exists but --version failed"
  fi
else
  fail "Supabase CLI not found at $SUPABASE_CLI. This script belongs on the VPS (ssh bcs-backend)."
fi

# Server-side bundling saves us from needing Docker on the VPS. Only use the
# flag when this CLI actually offers it and Docker isn't around.
USE_API_FLAG=""
if [[ "$CLI_OK" -eq 1 ]]; then
  if ! command -v docker >/dev/null 2>&1; then
    deploy_help="$("$SUPABASE_CLI" functions deploy --help 2>&1 || true)"
    if grep -q -- '--use-api' <<<"$deploy_help"; then
      USE_API_FLAG="--use-api"
      info "No Docker here, so deploys will use --use-api (Supabase bundles server-side)"
    else
      warn "No Docker and this CLI shows no --use-api flag. The deploy may fail at bundling; the error will say so."
    fi
  else
    info "Docker is present; the CLI can bundle locally"
  fi
fi

# ------------------------------------------------- Management API helper
# The helper reads the token file itself and prints only status, function
# metadata, and secret names. Values never enter the shell, let alone stdout.
api_helper() {
  python3 - "$1" "$API_BASE" "$PROJECT_REF" "$TOKEN_FILE" <<'PYEOF'
import json
import sys
import urllib.error
import urllib.request

what, api_base, ref, token_file = sys.argv[1:5]
with open(token_file, "r", encoding="utf-8") as fh:
    token = fh.read().strip()
path = "functions" if what == "functions" else "secrets"
req = urllib.request.Request(
    f"{api_base}/v1/projects/{ref}/{path}",
    headers={
        "Authorization": f"Bearer {token}",
        "Accept": "application/json",
        "User-Agent": "bcs-checkout-deploy/1.0",
    },
)
try:
    with urllib.request.urlopen(req, timeout=20) as resp:
        status, raw = resp.status, resp.read()
except urllib.error.HTTPError as err:
    status, raw = err.code, err.read()
except Exception as err:  # network, DNS, TLS: report the kind, not a stack
    print("STATUS 0")
    print(f"ERROR {type(err).__name__}: {err}")
    sys.exit(0)

print(f"STATUS {status}")
try:
    data = json.loads(raw.decode("utf-8", "replace"))
except Exception:
    data = None

if status != 200:
    message = ""
    if isinstance(data, dict):
        message = str(data.get("message") or data.get("error") or "")[:300]
    if message:
        print(f"ERROR {message}")
    sys.exit(0)

if what == "functions":
    rows = data if isinstance(data, list) else data.get("functions", [])
    for fn in rows:
        if not isinstance(fn, dict):
            continue
        slug = fn.get("slug") or fn.get("name") or "?"
        print("FUNCTION {}|{}|{}|{}|{}".format(
            slug,
            fn.get("status", "?"),
            fn.get("version", "?"),
            str(fn.get("verify_jwt", "?")).lower(),
            fn.get("updated_at", "?"),
        ))
else:
    rows = data if isinstance(data, list) else data.get("secrets", [])
    for row in rows:
        if isinstance(row, dict) and row.get("name"):
            print(f"SECRET {row['name']}")
        elif isinstance(row, str):
            print(f"SECRET {row}")
PYEOF
}

FUNCTION_ROWS=""
list_functions() {  # sets FUNCTION_ROWS, prints a small table, returns API status via API_STATUS
  local out
  out="$(api_helper functions)"
  API_STATUS="$(printf '%s\n' "$out" | awk '$1=="STATUS"{print $2; exit}')"
  API_ERROR="$(printf '%s\n' "$out" | sed -n 's/^ERROR //p' | head -1)"
  FUNCTION_ROWS="$(printf '%s\n' "$out" | sed -n 's/^FUNCTION //p')"
}

show_target_functions() {
  local label="$1" fn row
  for fn in "${FUNCTIONS[@]}"; do
    row="$(printf '%s\n' "$FUNCTION_ROWS" | awk -F'|' -v f="$fn" '$1==f{print; exit}')"
    if [[ -n "$row" ]]; then
      local status version jwt updated
      IFS='|' read -r _ status version jwt updated <<<"$row"
      info "$label $fn: $status, version $version, verify_jwt=$jwt, updated $updated"
      if [[ "$jwt" == "true" ]]; then
        warn "$fn currently has verify_jwt=true. The deploy should flip it to false from config.toml; Stripe and the pricing sheet send no Supabase JWT."
      fi
    else
      info "$label $fn: not deployed yet"
    fi
  done
}

# ---------------------------------------------------------------- token
head2 "Access token"
TOKEN_OK=0
if [[ ! -f "$TOKEN_FILE" ]]; then
  fail "No token file at $TOKEN_FILE. Put a fresh functions-scoped token there (chmod 600) and re-run."
elif [[ ! -s "$TOKEN_FILE" ]]; then
  fail "Token file $TOKEN_FILE is empty."
elif [[ ! -r "$TOKEN_FILE" ]]; then
  fail "Token file $TOKEN_FILE isn't readable by this user. Run as root."
else
  ok "Token file exists at $TOKEN_FILE (contents not shown, ever)"
  perms="$(stat -c '%a' "$TOKEN_FILE" 2>/dev/null || stat -f '%Lp' "$TOKEN_FILE" 2>/dev/null || echo '?')"
  case "$perms" in
    600|400) ok "Token file permissions $perms" ;;
    '?') info "Couldn't read token file permissions" ;;
    *) warn "Token file permissions are $perms. chmod 600 $TOKEN_FILE" ;;
  esac
  mtime="$(stat -c '%Y' "$TOKEN_FILE" 2>/dev/null || stat -f '%m' "$TOKEN_FILE" 2>/dev/null || echo '')"
  if [[ -n "$mtime" ]]; then
    age_days=$(( ( $(date +%s) - mtime ) / 86400 ))
    info "Token file last changed $age_days day(s) ago. The API call below is the real freshness test."
  fi

  if ! command -v python3 >/dev/null 2>&1; then
    fail "python3 not found; the Management API checks need it."
  else
    list_functions
    case "$API_STATUS" in
      200)
        ok "Management API accepts the token (listed project functions)"
        TOKEN_OK=1
        total="$(printf '%s\n' "$FUNCTION_ROWS" | grep -c . || true)"
        info "$total function(s) on the project"
        show_target_functions "now:"
        ;;
      401)
        fail "Management API returned 401: the token is expired or invalid (the December 9th one did exactly this). Replace $TOKEN_FILE with a fresh functions-scoped token."
        ;;
      403)
        fail "Management API returned 403 for the functions list: the token's scope doesn't cover this project or these functions. ${API_ERROR:-}"
        ;;
      0|"")
        fail "Couldn't reach the Management API at $API_BASE. ${API_ERROR:-}"
        ;;
      *)
        fail "Management API returned HTTP $API_STATUS listing functions. ${API_ERROR:-}"
        ;;
    esac
  fi
fi

# ---------------------------------------------------------------- secrets
head2 "Function secrets (names only)"
if [[ "$TOKEN_OK" -ne 1 ]]; then
  warn "Skipped: no working token, so the secrets list is unknown."
else
  secrets_out="$(api_helper secrets)"
  secrets_status="$(printf '%s\n' "$secrets_out" | awk '$1=="STATUS"{print $2; exit}')"
  secrets_error="$(printf '%s\n' "$secrets_out" | sed -n 's/^ERROR //p' | head -1)"
  if [[ "$secrets_status" == "200" ]]; then
    SECRET_NAMES="$(printf '%s\n' "$secrets_out" | sed -n 's/^SECRET //p' | sort -u)"
    if [[ -n "$SECRET_NAMES" ]]; then
      info "Names on the project:"
      printf '%s\n' "$SECRET_NAMES" | sed 's/^/          /'
    else
      warn "The secrets list came back empty."
    fi
    has_secret() { grep -qx "$1" <<<"$SECRET_NAMES"; }
    missing=()
    for name in "${REQUIRED_SECRETS[@]}"; do
      if has_secret "$name"; then ok "$name is set"; else missing+=("$name"); fi
    done
    if [[ ${#missing[@]} -gt 0 ]]; then
      if [[ "$ALLOW_MISSING_SECRETS" -eq 1 ]]; then
        warn "Required secret(s) missing, continuing because --allow-missing-secrets: ${missing[*]}"
      else
        fail "Required secret(s) missing: ${missing[*]}. Set them in the Supabase dashboard (Edge Functions, Secrets), or pass --allow-missing-secrets if you really mean it. This script won't set secrets for you."
      fi
    fi
    email_ok=0
    for name in "${EMAIL_PROVIDER_SECRETS[@]}"; do
      if has_secret "$name"; then ok "$name is set (welcome email can send)"; email_ok=1; fi
    done
    if [[ "$email_ok" -ne 1 ]]; then
      if [[ "$ALLOW_MISSING_SECRETS" -eq 1 ]]; then
        warn "Neither RESEND_API_KEY nor POSTMARK_SERVER_TOKEN is set. Paid members would get no password link."
      else
        fail "Neither RESEND_API_KEY nor POSTMARK_SERVER_TOKEN is set. Paid members would get no password link."
      fi
    fi
    for name in "${OPTIONAL_SECRETS[@]}"; do
      if has_secret "$name"; then ok "$name is set (optional)"; else info "$name isn't set (optional; APP_LOGIN_URL covers the redirect)"; fi
    done
    injected_absent=()
    for name in "${INJECTED_SECRETS[@]}"; do
      has_secret "$name" || injected_absent+=("$name")
    done
    [[ ${#injected_absent[@]} -gt 0 ]] && info "Not in the list and that's fine, Supabase injects them: ${injected_absent[*]}"
    info "A name being present doesn't prove the value is right, or that it's live-mode rather than test-mode. Only a real session and a real webhook prove that."
  elif [[ "$secrets_status" == "403" || "$secrets_status" == "401" ]]; then
    warn "The token can't list secrets (HTTP $secrets_status${secrets_error:+: $secrets_error}). A functions-scoped token often can't. Secret names are UNKNOWN to this run."
    warn "Check the names yourself in the dashboard before deploying: ${REQUIRED_SECRETS[*]}, plus RESEND_API_KEY or POSTMARK_SERVER_TOKEN."
    info "The endpoint probes after a deploy still catch a missing STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET. They can't catch a missing publishable key or price id without creating a real Stripe session, and this script won't create one."
  else
    warn "Secrets list returned HTTP ${secrets_status:-none}. ${secrets_error:-} Treating secret names as unknown."
  fi
fi

# ------------------------------------------------------- throwaway copy
head2 "Throwaway deploy copy"
WORK_DIR=""
if [[ -f "$REPO_DIR/supabase/config.toml" ]]; then
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/bcs-checkout-deploy.XXXXXX")"
  chmod 700 "$TMP_DIR"
  WORK_DIR="$TMP_DIR/work"
  mkdir -p "$WORK_DIR/supabase"
  cp "$REPO_DIR/supabase/config.toml" "$WORK_DIR/supabase/config.toml"
  cp -a "$REPO_DIR/supabase/functions" "$WORK_DIR/supabase/functions"
  # Tests don't deploy and _shared test files only confuse bundlers.
  rm -rf "$WORK_DIR/supabase/functions/tests"
  find "$WORK_DIR/supabase/functions" -name '*_test.ts' -delete

  if grep -q '^\[inbucket\]' "$WORK_DIR/supabase/config.toml"; then
    sed -i.bak 's/^\[inbucket\]/[local_smtp]/' "$WORK_DIR/supabase/config.toml"
    rm -f "$WORK_DIR/supabase/config.toml.bak"
    ok "Renamed legacy [inbucket] to [local_smtp] in the copy only (the repo is untouched)"
  else
    info "No [inbucket] section to rename; the repo may have been fixed since"
  fi
  if grep -q '^\[inbucket\]' "$WORK_DIR/supabase/config.toml"; then
    fail "[inbucket] is still in the throwaway config; CLI 3.5.0 will reject it"
  fi

  # Every function must stay public at the gateway. Stripe signs its webhook
  # and the pricing sheet has no Supabase session; a JWT check here would
  # refuse both before our own code ever ran.
  for fn in "${FUNCTIONS[@]}"; do
    jwt="$(awk -v want="[functions.$fn]" '
      /^\[/ { inside = ($0 == want) }
      inside && /^verify_jwt[[:space:]]*=/ { gsub(/[[:space:]]/, "", $0); sub(/^verify_jwt=/, "", $0); print; exit }
    ' "$WORK_DIR/supabase/config.toml")"
    case "$jwt" in
      false) ok "$fn has verify_jwt = false in the deploy copy" ;;
      "") fail "$fn has no [functions.$fn] verify_jwt in config.toml. The gateway default would refuse Stripe and the pricing sheet." ;;
      *) fail "$fn has verify_jwt = $jwt in config.toml. It must be false." ;;
    esac
    [[ -f "$WORK_DIR/supabase/functions/$fn/index.ts" ]] || fail "$fn/index.ts didn't make it into the throwaway copy"
  done
  info "Deploy copy: $WORK_DIR (deleted on exit unless --keep-temp)"
else
  fail "No supabase/config.toml, so there's nothing to copy."
fi

head2 "Deploy plan"
info "Working directory: the throwaway copy above"
for fn in "${FUNCTIONS[@]}"; do
  info "SUPABASE_ACCESS_TOKEN=<from $TOKEN_FILE> $SUPABASE_CLI functions deploy $fn --project-ref $PROJECT_REF --yes $USE_API_FLAG"
done
info "No supabase link anywhere: a functions-scoped token can't link, and --project-ref says everything the CLI needs."

# ---------------------------------------------------------------- probes
PROBE_STATUS=""; PROBE_BODY=""; PROBE_HEADERS=""
run_probe() {  # method url [data]
  local method="$1" url="$2" data="${3:-}"
  local body_file="$TMP_DIR/probe-body" head_file="$TMP_DIR/probe-headers"
  local args=(-sS -m 15 -X "$method" -H "Origin: $SITE_ORIGIN" -D "$head_file" -o "$body_file" -w '%{http_code}')
  if [[ -n "$data" ]]; then
    args+=(-H 'Content-Type: application/json' --data "$data")
  fi
  PROBE_STATUS="$(curl "${args[@]}" "$url" 2>"$TMP_DIR/probe-err")" || PROBE_STATUS="000"
  PROBE_BODY="$(head -c 300 "$body_file" 2>/dev/null | tr '\n' ' ')"
  PROBE_HEADERS="$(cat "$head_file" 2>/dev/null)"
  if [[ "$PROBE_STATUS" == "000" ]]; then
    PROBE_BODY="$(head -c 200 "$TMP_DIR/probe-err" 2>/dev/null | tr '\n' ' ')"
  fi
}

# Newly deployed functions can take a few seconds to answer everywhere.
probe_until() {  # expected_status method url [data]
  local want="$1"; shift
  local tries=1
  [[ "$1" == "strict" ]] && { tries=5; shift; }
  local i
  for ((i = 1; i <= tries; i++)); do
    run_probe "$@"
    [[ "$PROBE_STATUS" == "$want" ]] && return 0
    [[ "$i" -lt "$tries" ]] && sleep 3
  done
  return 1
}

probe_endpoints() {  # strict | report
  local strictness="$1"
  local report_fail=warn
  [[ "$strictness" == "strict" ]] && report_fail=fail
  local marker=""
  [[ "$strictness" == "strict" ]] && marker="strict"

  if ! command -v curl >/dev/null 2>&1; then
    warn "curl not found; skipping endpoint probes."
    return
  fi
  if [[ -z "$TMP_DIR" ]]; then
    TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/bcs-checkout-deploy.XXXXXX")"
    chmod 700 "$TMP_DIR"
  fi

  # The pricing sheet's preflight. 204 with our origin echoed means the new
  # function is up and the browser will be allowed to talk to it.
  if [[ -n "$marker" ]]; then probe_until 204 strict OPTIONS "$FUNCTIONS_BASE/create-checkout-session"; else probe_until 204 OPTIONS "$FUNCTIONS_BASE/create-checkout-session"; fi
  if [[ "$PROBE_STATUS" == "204" ]]; then
    if grep -qi "^access-control-allow-origin: $SITE_ORIGIN" <<<"$PROBE_HEADERS"; then
      ok "create-checkout-session OPTIONS: 204, CORS allows $SITE_ORIGIN"
    else
      $report_fail "create-checkout-session OPTIONS returned 204 but no Access-Control-Allow-Origin for $SITE_ORIGIN. The pricing sheet would be blocked by the browser."
    fi
  elif [[ "$strictness" != "strict" && ( "$PROBE_STATUS" == "404" || "$PROBE_STATUS" == "401" ) ]]; then
    info "create-checkout-session OPTIONS: HTTP $PROBE_STATUS. Expected before the first deploy; the function isn't live yet."
  else
    $report_fail "create-checkout-session OPTIONS: HTTP $PROBE_STATUS (wanted 204). $PROBE_BODY"
  fi

  # A bogus session id in a valid shape. 404 means STRIPE_SECRET_KEY is
  # present and Stripe was asked; 503 names the missing secret. This never
  # creates a session. It also doesn't prove the key is valid or live-mode:
  # a bad key makes Stripe throw, and the function answers 404 either way.
  run_probe GET "$FUNCTIONS_BASE/create-checkout-session?session_id=cs_deployprobe0000000000"
  case "$PROBE_STATUS" in
    404)
      if grep -q 'Unknown checkout session' <<<"$PROBE_BODY"; then
        ok "create-checkout-session GET bogus session: 404 from our code, so STRIPE_SECRET_KEY is present"
      else
        info "create-checkout-session GET bogus session: 404, but not our message ($PROBE_BODY). Probably not deployed yet."
      fi
      ;;
    503) $report_fail "create-checkout-session isn't configured: $PROBE_BODY" ;;
    *)   $report_fail "create-checkout-session GET bogus session: HTTP $PROBE_STATUS (wanted 404). $PROBE_BODY" ;;
  esac

  if [[ -n "$marker" ]]; then probe_until 200 strict OPTIONS "$FUNCTIONS_BASE/stripe-checkout-fulfillment"; else probe_until 200 OPTIONS "$FUNCTIONS_BASE/stripe-checkout-fulfillment"; fi
  if [[ "$PROBE_STATUS" == "200" ]]; then
    ok "stripe-checkout-fulfillment OPTIONS: 200"
  else
    $report_fail "stripe-checkout-fulfillment OPTIONS: HTTP $PROBE_STATUS (wanted 200). $PROBE_BODY"
  fi

  # An unsigned webhook must be refused with 400. The refusal message also
  # tells us, by name only, if STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET is
  # missing, because requireEnv throws inside the signature check.
  run_probe POST "$FUNCTIONS_BASE/stripe-checkout-fulfillment" '{}'
  if grep -q 'Missing required environment variable:' <<<"$PROBE_BODY"; then
    missing_name="$(printf '%s' "$PROBE_BODY" | sed -n 's/.*Missing required environment variable: \([A-Z_0-9]*\).*/\1/p')"
    $report_fail "stripe-checkout-fulfillment is missing the secret ${missing_name:-named in its error}. Real Stripe events would be refused."
  elif [[ "$PROBE_STATUS" == "400" ]]; then
    ok "stripe-checkout-fulfillment unsigned POST: 400, signature check is live and its Stripe secrets are present"
  else
    $report_fail "stripe-checkout-fulfillment unsigned POST: HTTP $PROBE_STATUS (wanted 400). $PROBE_BODY"
  fi

  info "No probe here creates a Stripe session or sends a signed event. A real purchase is a separate, deliberate step; see $RUNBOOK."
}

# ---------------------------------------------------------------- deploy
DEPLOYED=()
if [[ "$MODE" == "deploy" ]]; then
  head2 "Deploy"
  if [[ ${#FAILURES[@]} -gt 0 ]]; then
    echo "  Preflight failed, so nothing was deployed. Fix the FAIL lines above and re-run."
  else
    # Read the token into the environment only. It never appears in argv.
    SUPABASE_ACCESS_TOKEN="$(tr -d '[:space:]' < "$TOKEN_FILE")"
    export SUPABASE_ACCESS_TOKEN
    deploy_failed=0
    for fn in "${FUNCTIONS[@]}"; do
      echo "  Deploying $fn ..."
      log="$TMP_DIR/deploy-$fn.log"
      # shellcheck disable=SC2086  # USE_API_FLAG is one flag or empty, on purpose
      if (cd "$WORK_DIR" && "$SUPABASE_CLI" functions deploy "$fn" --project-ref "$PROJECT_REF" --yes $USE_API_FLAG) >"$log" 2>&1; then
        sed 's/^/    /' "$log" | tail -30
        ok "$fn deployed"
        DEPLOYED+=("$fn")
      else
        sed 's/^/    /' "$log" | tail -40
        fail "$fn deploy failed. The CLI output is above."
        deploy_failed=1
        break
      fi
    done
    unset SUPABASE_ACCESS_TOKEN
    if [[ "$deploy_failed" -eq 1 ]]; then
      if [[ ${#DEPLOYED[@]} -eq 0 ]]; then
        warn "Nothing changed on Supabase: the first deploy failed and the script stopped before the second."
      else
        warn "The receivers that deployed ARE live with the new code, but create-checkout-session isn't. That's the safe half to be stuck in. Fix the error and re-run; deploying a receiver again is harmless."
      fi
    else
      head2 "After the deploy"
      list_functions
      if [[ "$API_STATUS" == "200" ]]; then
        show_target_functions "live:"
        for fn in "${FUNCTIONS[@]}"; do
          row="$(printf '%s\n' "$FUNCTION_ROWS" | awk -F'|' -v f="$fn" '$1==f{print; exit}')"
          if [[ -z "$row" ]]; then
            fail "$fn isn't in the project's function list after deploying it."
          else
            IFS='|' read -r _ fn_status _ fn_jwt _ <<<"$row"
            [[ "$fn_status" == "ACTIVE" ]] || warn "$fn status is $fn_status, not ACTIVE. Give it a minute and check the dashboard."
            [[ "$fn_jwt" == "false" ]] || fail "$fn ended up with verify_jwt=$fn_jwt. Stripe and the pricing sheet will be refused at the gateway until that's false."
          fi
        done
      else
        warn "Couldn't re-list functions after the deploy (HTTP ${API_STATUS:-none}). The probes below are the check that counts."
      fi
      if [[ "$DO_PROBE" -eq 1 ]]; then
        head2 "Endpoint probes (strict)"
        probe_endpoints strict
      fi
    fi
  fi
elif [[ "$DO_PROBE" -eq 1 ]]; then
  head2 "Endpoint probes (as things stand now, informational)"
  probe_endpoints report
fi

# ---------------------------------------------------------------- report
head2 "Report"
if [[ "$MODE" == "dry-run" ]]; then
  echo "  Dry run only. Nothing was deployed and nothing on Supabase changed."
elif [[ ${#DEPLOYED[@]} -eq ${#FUNCTIONS[@]} ]]; then
  echo "  All functions deployed: ${DEPLOYED[*]}"
elif [[ ${#DEPLOYED[@]} -gt 0 ]]; then
  echo "  Partly deployed: ${DEPLOYED[*]}"
else
  echo "  Nothing was deployed."
fi

if [[ ${#WARNINGS[@]} -gt 0 ]]; then
  echo "  Warnings (${#WARNINGS[@]}):"
  printf '    - %s\n' "${WARNINGS[@]}"
fi
if [[ ${#FAILURES[@]} -gt 0 ]]; then
  echo "  Failures (${#FAILURES[@]}):"
  printf '    - %s\n' "${FAILURES[@]}"
fi

cat <<EOF

  Still on a human, because no script should guess at these:
    - The SQL in $SQL_FILE and $OCULUS_SQL_FILE, reviewed and run in the dashboard before deploying.
    - The Stripe webhook endpoint must send checkout.session.completed AND
      checkout.session.async_payment_succeeded AND
      checkout.session.async_payment_failed. The code handles all three, but
      Stripe only sends what the endpoint subscribes to, and this script
      can't read your Stripe account to check. Without the async pair, a
      bank debit that settles two days later grants nothing.
    - An end-to-end purchase, done deliberately. Project secrets are shared,
      so test-mode keys would break live fulfillment; use a separate project
      or a small live purchase you refund. $RUNBOOK walks through it.
EOF

if [[ ${#FAILURES[@]} -gt 0 ]]; then
  echo
  echo "Result: FAILED (${#FAILURES[@]} failure(s), ${#WARNINGS[@]} warning(s))"
  exit 1
fi
echo
echo "Result: clean (${#WARNINGS[@]} warning(s))"
exit 0

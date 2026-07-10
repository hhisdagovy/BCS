#!/usr/bin/env bash
# scripts/check-secrets.sh
# Called by Claude Code after every file write/edit.
# Scans sensitive files for real API keys in place of %%PLACEHOLDER%% tokens.
# Exits 0 (silent) if clean. Exits 1 with message if a real value is found.

set -euo pipefail

SENSITIVE_FILES=(
  "assets/js/config.js"
  "src/lib/supabase-browser.js"
  "assets/js/trend-strength.js"
  "assets/js/power-hour-momentum.js"
  "assets/js/signal-chart.js"
)

FAILED=0

for FILE in "${SENSITIVE_FILES[@]}"; do
  if [ ! -f "$FILE" ]; then
    continue
  fi

  # Check for real Polygon/Alpaca/Finnhub-style API key patterns (not placeholders)
  # Polygon keys: start with a letter/number run, no %% wrapping
  # Supabase URLs: real https://*.supabase.co URLs
  # Supabase anon keys: long JWT strings (eyJ...)

  if grep -qE 'eyJ[A-Za-z0-9_-]{20,}' "$FILE"; then
    echo "❌ SECRET LEAK: Real JWT/Supabase key found in $FILE"
    echo "   Expected: %%VITE_SUPABASE_PUBLISHABLE_KEY%% — got a real key."
    FAILED=1
  fi

  if grep -qE 'https://[a-z0-9]+\.supabase\.co' "$FILE"; then
    echo "❌ SECRET LEAK: Real Supabase URL found in $FILE"
    echo "   Expected: %%VITE_SUPABASE_URL%% — got a real URL."
    FAILED=1
  fi

  EXPECTED_TOKENS=""
  case "$FILE" in
    assets/js/config.js)
      EXPECTED_TOKENS="POLYGON_API_KEY BLS_API_KEY ALPHA_VANTAGE_KEY TWELVE_DATA_API FINNHUB_API"
      ;;
    assets/js/signal-chart.js)
      EXPECTED_TOKENS="POLYGON_API_KEY_2"
      ;;
    src/lib/supabase-browser.js)
      EXPECTED_TOKENS="VITE_SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY"
      ;;
    assets/js/trend-strength.js|assets/js/power-hour-momentum.js)
      EXPECTED_TOKENS="POLYGON_API_KEY"
      ;;
  esac

  for TOKEN in $EXPECTED_TOKENS; do
    if ! grep -q "%%${TOKEN}%%" "$FILE"; then
      echo "❌ SECRET LEAK: Expected %%${TOKEN}%% in $FILE"
      FAILED=1
    fi
  done
done

if [ "$FAILED" -eq 1 ]; then
  echo ""
  echo "⚠️  Fix the above before committing. Real API keys must never be committed."
  echo "   Replace real values with %%TOKEN_NAME%% placeholders."
  exit 1
fi

exit 0

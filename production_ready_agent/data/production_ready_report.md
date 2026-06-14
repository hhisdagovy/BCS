# Production Readiness Report

## Executive summary
Status: **blocked_from_production**
Score: **0**

## Detected stack
- FastAPI
- Frontend
- GitHub Actions
- Next/routes
- Python
- Supabase

## Files scanned
237

## Critical blockers
- **critical** Possible hardcoded secret — crm/scripts/services/supabase-crm-data-service.js
- **critical** Possible hardcoded secret — production_ready_agent/checks/security.py
- **critical** Possible hardcoded secret — .claude/reports/hygiene-2026-05-25-js.md

## High priority issues
- **high** Unsafe CORS wildcard — supabase/functions/platform-snapshot/index.ts
- **high** Unsafe CORS wildcard — supabase/functions/_shared/cors.ts
- **high** Unsafe CORS wildcard — supabase/functions/_shared/crm-email.ts
- **high** Unsafe CORS wildcard — supabase/functions/hygiene-notify/index.ts
- **high** Unsafe CORS wildcard — supabase/functions/stripe-checkout-fulfillment/index.ts
- **high** Missing .env.example — repo root
- **high** README lacks config/environment guidance — README.md
- **high** Missing webhook tests — test inventory
- **high** Missing alert tests — test inventory

## Warnings
- **medium** Hardcoded localhost URL — signal-history.html
- **low** print debugging in Python — backend/main_flask.py
- **low** print debugging in Python — production_ready_agent/main.py
- **low** print debugging in Python — crm/scripts/data/refresh-us-area-code-time-zones.py
- **low** TODO comments present — production_ready_agent/checks/code_quality.py
- **medium** Hardcoded localhost URL — production_ready_agent/checks/code_quality.py
- **low** Debug statements in frontend — assets/js/earnings-calendar.js
- **low** TODO comments present — .claude/agents/validator.md
- **low** TODO comments present — .claude/agents/reviewer.md
- **low** Debug statements in frontend — supabase/functions/stripe-checkout-fulfillment/index.ts

## Ready items
- Test files or folders detected.
- Supabase migrations detected.

## Recommended fix order
1. critical security blockers
2. production config/env blockers
3. deployment/build blockers
4. database/RLS/data integrity blockers
5. payment/customer access issues
6. missing tests for critical flows
7. observability/logging gaps
8. UX readiness problems
9. business/legal copy/disclaimer issues
10. cleanup/nice-to-have items

## Suggested agent routing
- **security_agent**: 8 issue(s)
- **devops_agent**: 2 issue(s)
- **qa_agent**: 2 issue(s)
- **code_agent**: 10 issue(s)

## Next steps
- Send this report to the Thinking Agent to create a prioritized fix plan.

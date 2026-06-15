# Production Fix Plan

## Executive summary
Status: **blocked_from_production**
Readiness score: **0**
Total tasks: **22**

## Current production status
blocked_from_production

## Production blockers
- **critical** Possible hardcoded secret — crm/scripts/services/supabase-crm-data-service.js
- **critical** Possible hardcoded secret — production_ready_agent/checks/security.py
- **critical** Possible hardcoded secret — .claude/reports/hygiene-2026-05-25-js.md
- **high** Unsafe CORS wildcard — supabase/functions/platform-snapshot/index.ts
- **high** Unsafe CORS wildcard — supabase/functions/_shared/cors.ts
- **high** Unsafe CORS wildcard — supabase/functions/_shared/crm-email.ts
- **high** Unsafe CORS wildcard — supabase/functions/hygiene-notify/index.ts
- **high** Unsafe CORS wildcard — supabase/functions/stripe-checkout-fulfillment/index.ts
- **high** Missing .env.example — repo root
- **high** README lacks config/environment guidance — README.md
- **high** Missing webhook tests — test inventory
- **high** Missing alert tests — test inventory

## Recommended fix order
1. Possible hardcoded secret (security_agent)
2. Possible hardcoded secret (security_agent)
3. Possible hardcoded secret (security_agent)
4. Missing .env.example (devops_agent)
5. README lacks config/environment guidance (devops_agent)
6. Unsafe CORS wildcard (security_agent)
7. Unsafe CORS wildcard (security_agent)
8. Unsafe CORS wildcard (security_agent)
9. Unsafe CORS wildcard (security_agent)
10. Unsafe CORS wildcard (security_agent)
11. Missing alert tests (qa_agent)
12. Missing webhook tests (qa_agent)
13. Hardcoded localhost URL (code_agent)
14. Hardcoded localhost URL (code_agent)
15. Debug statements in frontend (code_agent)
16. Debug statements in frontend (code_agent)
17. TODO comments present (code_agent)
18. TODO comments present (code_agent)
19. TODO comments present (code_agent)
20. print debugging in Python (code_agent)
21. print debugging in Python (code_agent)
22. print debugging in Python (code_agent)

## Agent task routing
- **security_agent**: PRD-001, PRD-002, PRD-003, PRD-006, PRD-007, PRD-008, PRD-009, PRD-010
- **devops_agent**: PRD-004, PRD-005
- **qa_agent**: PRD-011, PRD-012
- **code_agent**: PRD-013, PRD-014, PRD-015, PRD-016, PRD-017, PRD-018, PRD-019, PRD-020, PRD-021, PRD-022

## Human approval required
- PRD-001: Possible hardcoded secret — Required for critical/security/production/customer/legal risk.
- PRD-002: Possible hardcoded secret — Required for critical/security/production/customer/legal risk.
- PRD-003: Possible hardcoded secret — Required for critical/security/production/customer/legal risk.
- PRD-006: Unsafe CORS wildcard — Required for critical/security/production/customer/legal risk.
- PRD-007: Unsafe CORS wildcard — Required for critical/security/production/customer/legal risk.
- PRD-008: Unsafe CORS wildcard — Required for critical/security/production/customer/legal risk.
- PRD-009: Unsafe CORS wildcard — Required for critical/security/production/customer/legal risk.
- PRD-010: Unsafe CORS wildcard — Required for critical/security/production/customer/legal risk.
- PRD-011: Missing alert tests — Required for critical/security/production/customer/legal risk.
- PRD-013: Hardcoded localhost URL — Required for critical/security/production/customer/legal risk.
- PRD-014: Hardcoded localhost URL — Required for critical/security/production/customer/legal risk.

## Next best task
Possible hardcoded secret

## Verification plan
- Run the Production Ready scan again after fixes and compare score/status.

## Re-run instructions
`python main.py --repo-path /workspace/BCS --plan`

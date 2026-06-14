# Production Fix Plan

## Executive summary
Status: **blocked_from_production**
Readiness score: **0**
Total tasks: **25**

## Current production status
blocked_from_production

## Production blockers
- **high** Missing .env.example — repo root
- **high** No test folder or test files detected — repo
- **high** Missing payment tests — test inventory
- **high** Missing webhook tests — test inventory
- **high** Missing alert tests — test inventory
- **high** No rollback instructions detected — docs
- **high** Missing checkout flow hint — business readiness scan
- **critical** Missing trading/financial disclaimers hint — business readiness scan

## Recommended fix order
1. Missing trading/financial disclaimers hint (compliance_agent)
2. Missing checkout flow hint (business_ops_agent)
3. No rollback instructions detected (devops_agent)
4. Missing .env.example (devops_agent)
5. Missing alert tests (qa_agent)
6. Missing payment tests (qa_agent)
7. Missing webhook tests (qa_agent)
8. No test folder or test files detected (qa_agent)
9. Missing cancellation/refund flow hint (business_ops_agent)
10. Missing customer support path hint (business_ops_agent)
11. Missing onboarding flow hint (business_ops_agent)
12. Missing pricing config hint (business_ops_agent)
13. Missing terms/privacy pages hint (compliance_agent)
14. No backup/restore notes detected (database_agent)
15. No deployment descriptor detected (devops_agent)
16. Missing health check hint (devops_agent)
17. Missing monitoring hooks hint (devops_agent)
18. Missing structured logging hint (devops_agent)
19. Missing trace IDs hint (devops_agent)
20. Missing auth tests (qa_agent)
21. Missing empty states hints (ux_agent)
22. Missing error states hints (ux_agent)
23. Missing form validation hints (ux_agent)
24. Missing loading states hints (ux_agent)
25. Missing mobile responsiveness hints (ux_agent)

## Agent task routing
- **compliance_agent**: PRD-001, PRD-013
- **business_ops_agent**: PRD-002, PRD-009, PRD-010, PRD-011, PRD-012
- **devops_agent**: PRD-003, PRD-004, PRD-015, PRD-016, PRD-017, PRD-018, PRD-019
- **qa_agent**: PRD-005, PRD-006, PRD-007, PRD-008, PRD-020
- **database_agent**: PRD-014
- **ux_agent**: PRD-021, PRD-022, PRD-023, PRD-024, PRD-025

## Human approval required
- PRD-001: Missing trading/financial disclaimers hint — Required for critical/security/production/customer/legal risk.
- PRD-003: No rollback instructions detected — Required for critical/security/production/customer/legal risk.
- PRD-005: Missing alert tests — Required for critical/security/production/customer/legal risk.
- PRD-006: Missing payment tests — Required for critical/security/production/customer/legal risk.
- PRD-012: Missing pricing config hint — Required for critical/security/production/customer/legal risk.
- PRD-014: No backup/restore notes detected — Required for critical/security/production/customer/legal risk.
- PRD-015: No deployment descriptor detected — Required for critical/security/production/customer/legal risk.
- PRD-020: Missing auth tests — Required for critical/security/production/customer/legal risk.

## Next best task
Missing trading/financial disclaimers hint

## Verification plan
- Run the Production Ready scan again after fixes and compare score/status.

## Re-run instructions
`python main.py --repo-path /tmp/tmpk8e_273x --plan`

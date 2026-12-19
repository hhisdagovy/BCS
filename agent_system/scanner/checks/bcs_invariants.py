import re

from ._helpers import issue,add


def _files(context):
 return {file['path']:file['text'] for file in context['files']}


def _tool_fails_open(text):
 return bool(re.search(
  r'catch\s*\([^)]*\)\s*\{[^}]*\}\s*document\.documentElement\.classList\.remove\(["\']bcs-auth-pending["\']\)',
  text,
  re.S,
 ))


def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}
 files=_files(context)
 if 'Blue Chip Signals' not in files.get('CLAUDE.md',''): return r

 deploy=files.get('.github/workflows/deploy.yml','')
 if re.search(r'rsync\s+-[^\n]*\s+\./\s+_site/',deploy):
  add(r,issue('security','critical','Pages artifact copies the repository root','.github/workflows/deploy.yml','Internal source and operational files can become public web assets.','Build Pages from an explicit public allowlist and assert protected roots are absent.','devops_agent'))

 index_app=files.get('assets/js/pages/index-app.js','')
 track_app=files.get('assets/js/pages/track-record-app.js','')
 if re.search(r'const\s+FALLBACK\s*=\s*\[',index_app) and re.search(r'return\s+\{\s*rows:\s*FALLBACK',index_app):
  add(r,issue('compliance','critical','Public proof falls back to curated trades','assets/js/pages/index-app.js','A failed data fetch must not turn synthetic rows into claimed signal history.','Show an unavailable state when live proof cannot load.','compliance_agent'))
 if 'KNOWN_FLOOR' in index_app or 'KNOWN_FLOOR' in track_app:
  add(r,issue('compliance','high','Live signal totals have a hardcoded floor','homepage + track-record stats','A displayed live metric must equal its source value.','Render the RPC total directly or label a separately audited baseline.','compliance_agent'))

 for path in ('assets/js/pages/trade-planner-app.js','assets/js/pages/trading-journal-app.js'):
  if _tool_fails_open(files.get(path,'')):
   add(r,issue('security','critical','Paid tool reveals after entitlement errors',path,'Access checks must fail closed when member state cannot be verified.','Keep the auth-pending gate and show retry/error UI.','security_agent'))

 for path in ('assets/js/pages/signal-history-app.js','assets/js/pages/trade-planner-app.js','assets/js/pages/trading-journal-app.js'):
  if re.search(r'user_metadata\?*\.is_demo',files.get(path,'')):
   add(r,issue('security','high','Paid demo access trusts user metadata',path,'User-editable profile metadata cannot authorize gated product access.','Use server-controlled app metadata or an entitlement table.','security_agent'))

 for path in ('assets/js/pages/admin-app.js','supabase/functions/admin-create-member/index.ts'):
  if re.search(r'\.includes\(["\']active["\']\)',files.get(path,''),re.I):
   add(r,issue('security','critical','Inactive member status can match active',path,'Substring status checks can grant paid access to inactive members.','Use a strict canonical status enum and reject unknown values.','security_agent'))

 telegram=files.get('supabase/functions/telegram-bot/index.ts','')
 if re.search(r'entitledTickers\(entitlement\)\.length\s*>\s*0',telegram) and 'approveJoinRequest' in telegram:
  add(r,issue('security','critical','Telegram join approval ignores requested ticker','supabase/functions/telegram-bot/index.ts','Any entitlement can approve a join request for a different channel.','Map chat IDs to tickers and require entitlement to that exact ticker.','security_agent'))

 config=files.get('supabase/config.toml','')
 briefing=files.get('supabase/functions/briefing-desk-send/index.ts','')
 briefing_open=bool(re.search(r'\[functions\.briefing-desk-send\][\s\S]{0,120}?verify_jwt\s*=\s*false',config))
 if briefing_open and 'decodeJwtRole(token) !== "service_role"' in briefing:
  add(r,issue('security','critical','Briefing sender trusts an unverified JWT role','supabase/functions/briefing-desk-send/index.ts','JWT payload decoding without signature verification lets callers forge privileged roles.','Verify a dedicated scheduler secret or a validated service credential.','security_agent'))

 migration=files.get('supabase/migrations/20260324_bcs_public_site_tables.sql','')
 entitlement_rls=files.get('supabase/migrations/20261219000000_bcs_signals_entitlement_rls.sql','')
 closed_paywall=('drop policy if exists "bcs_signals_select_authenticated"' in entitlement_rls
  and 'bcs_my_signal_tickers' in entitlement_rls)
 if not closed_paywall and re.search(r'bcs_signals_select_authenticated[\s\S]{0,180}?to\s+authenticated[\s\S]{0,80}?using\s*\(true\)',migration,re.I):
  add(r,issue('security','critical','Signal RLS authorizes every authenticated ticker','supabase/migrations/20260324_bcs_public_site_tables.sql','Authentication alone does not enforce bundle or single-ticker entitlements.','Add entitlement-aware ticker authorization in a new migration.','database_agent'))

 signals=files.get('backend/routes/signals.py','')
 latest=re.search(r"@app\.route\('/api/signals/latest'\)([\s\S]*?)(?=\n@app\.route|\Z)",signals)
 if latest and not re.search(r'(admin_required|Authorization|bearer|entitlement|status[^\n]*Closed)',latest.group(1),re.I):
  add(r,issue('security','critical','Latest-signal endpoint bypasses member authorization','backend/routes/signals.py','A service-role read can expose open premium signals outside RLS.','Require bearer entitlements or limit the public endpoint to closed rows.','backend-builder'))

 queue=files.get('agent_system/controller/queue_router.py','')
 if 'resolved_known' in queue and '_risk_for(action, canonical)' in queue and not re.search(r'if\s+not\s+resolved_known',queue):
  add(r,issue('security','high','Queue router auto-runs unresolved work','agent_system/controller/queue_router.py','Unknown agents or actions can bypass the intended human approval gate.','Fail closed on unresolved routes and classify action, target, and params.','security_agent'))

 if not r['blockers']: r['ready_items'].append('BCS-specific safety invariants passed.')
 return r

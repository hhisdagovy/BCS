import re
from ._helpers import issue,add
def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}
 secret=re.compile(r'(api[_-]?key|secret|token|bearer|private[_-]?key)\s*[:=]\s*["\']?[A-Za-z0-9_\-]{16,}',re.I)
 for f in context['files']:
  p=f['path']; t=f['text']
  if p.endswith('.env') and not p.endswith('.env.example'): add(r,issue('security','critical','Committed environment file',p,'Secrets in repo can expose production systems.','Remove committed env files and rotate secrets.'))
  if '-----BEGIN PRIVATE KEY-----' in t or secret.search(t): add(r,issue('security','critical','Possible hardcoded secret',p,'Hardcoded credentials can compromise users and infrastructure.','Move secrets to secure environment variables and rotate exposed values.'))
  if re.search(r'Access-Control-Allow-Origin["\']?\s*[:=]\s*["\']\*',t): add(r,issue('security','high','Unsafe CORS wildcard',p,'Wildcard CORS can expose private APIs.','Restrict CORS to trusted origins.'))
  if re.search(r'\beval\s*\(',t): add(r,issue('security','high','Dangerous eval usage',p,'eval can enable code injection.','Replace eval with safe parsing/logic.'))
  if 'webhook' in p.lower() and not re.search(r'(signature|verify|stripe\.webhooks)',t,re.I): add(r,issue('security','high','Webhook lacks signature verification hint',p,'Unsigned webhooks can be spoofed.','Verify provider signatures before processing.'))
  if 'admin' in p.lower() and not re.search(r'(role|is_staff|admin|auth|permission)',t,re.I): add(r,issue('security','critical','Admin surface without obvious role check',p,'Unprotected admin access risks customer data and operations.','Add explicit auth and role enforcement.'))
 if not r['blockers']: r['ready_items'].append('No obvious committed secrets or critical auth patterns detected.')
 return r

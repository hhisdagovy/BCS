import re
from pathlib import PurePosixPath

from ._helpers import issue,add

SECRET_ASSIGNMENT=re.compile(
 r'\b(api[_-]?key|secret|token|bearer|private[_-]?key)\b[ \t]*[:=][ \t]*(["\'])([^"\'\r\n]{16,})\2',
 re.I,
)
PLACEHOLDER_WORDS=('%%','{{','}}','replace','example','dummy','fake','test-','test_','wrong','changeme','your_','your-','<','>')
PRIVATE_KEY_HEADER='-----BEGIN '+'PRIVATE KEY-----'

def _looks_like_secret(value,path):
 value=value.strip()
 lower=value.lower()
 if any(word in lower for word in PLACEHOLDER_WORDS): return False
 if '/test' in path.lower() or PurePosixPath(path).name.startswith(('test_','mock_','fixture_')): return False
 if len(value)<20 or not re.fullmatch(r'[A-Za-z0-9_./+=-]+',value): return False
 classes=sum((bool(re.search(r'[A-Za-z]',value)),bool(re.search(r'\d',value)),bool(re.search(r'[_./+=-]',value))))
 return classes>=2

def _is_admin_entry(path):
 p=path.lower()
 return p.endswith('admin.html') or p.endswith('/routes/admin.py') or '/functions/admin-' in p

def _is_test_path(path):
 p=path.lower()
 return '/tests/' in p or PurePosixPath(p).name.startswith(('test_','mock_','fixture_'))

def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}
 for f in context['files']:
  p=f['path']; t=f['text']
  if PurePosixPath(p).name=='.env': add(r,issue('security','critical','Committed environment file',p,'Secrets in repo can expose production systems.','Remove committed env files and rotate secrets.'))
  assignment=next((m for m in SECRET_ASSIGNMENT.finditer(t) if _looks_like_secret(m.group(3),p)),None)
  if PRIVATE_KEY_HEADER in t or re.search(r'eyJ[A-Za-z0-9_-]{20,}',t) or assignment:
   add(r,issue('security','critical','Possible hardcoded secret',p,'Hardcoded credentials can compromise users and infrastructure.','Move secrets to secure environment variables and rotate exposed values.'))
  cors_wildcard=re.search(r'Access-Control-Allow-Origin["\']?[ \t]*[:=][ \t]*["\']\*',t,re.I)
  cors_credentials=re.search(r'Access-Control-Allow-Credentials["\']?[ \t]*[:=][ \t]*["\']true',t,re.I)
  if cors_wildcard and cors_credentials: add(r,issue('security','high','Credentialed CORS wildcard',p,'Credentialed wildcard CORS is invalid and can expose private browser APIs.','Use an explicit trusted-origin allowlist.'))
  if re.search(r'\beval\s*\(',t): add(r,issue('security','high','Dangerous eval usage',p,'eval can enable code injection.','Replace eval with safe parsing/logic.'))
  if 'webhook' in p.lower() and not _is_test_path(p) and not re.search(r'(signature|verify|secret-token|stripe\.webhooks)',t,re.I): add(r,issue('security','high','Webhook lacks signature verification hint',p,'Unsigned webhooks can be spoofed.','Verify provider signatures before processing.'))
  if _is_admin_entry(p) and not re.search(r'(role|is_staff|admin_required|auth|permission)',t,re.I): add(r,issue('security','critical','Admin entrypoint without obvious role check',p,'Unprotected admin access risks customer data and operations.','Add explicit auth and role enforcement.'))
 if not r['blockers']: r['ready_items'].append('No obvious committed secrets or critical auth patterns detected.')
 return r

import re

from ._helpers import issue,add

NON_RUNTIME_PREFIXES=('.github/','agent_system/scanner/','docs/','reports/','scripts/','supabase/migrations/')

def _runtime(path):
 p=path.lower()
 return not p.startswith(NON_RUNTIME_PREFIXES) and '/tests/' not in p and not re.search(r'(^|/)(test|mock|fixture)[^/]*\.',p)

def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}
 for f in context['files']:
  t=f['text']; p=f['path']
  if not _runtime(p): continue
  for pat in ('TODO','FIXME','HACK'):
   if pat in t:
    add(r,issue('code_quality','low',f'{pat} comments present',p,'Cleanup markers can hide unfinished work.','Review and resolve or track cleanup comments.'))
    break
  if f['suffix'] in {'.js','.jsx','.ts','.tsx','.html'} and re.search(r'\bdebugger\s*;',t): add(r,issue('code_quality','low','Debugger statement in frontend',p,'Debugger statements interrupt production execution.','Remove debugger statements.'))
  if re.search(r'\b(?:url|base|endpoint)\w*\s*[:=]\s*["\']http://(?:localhost|127\.0\.0\.1):',t,re.I): add(r,issue('code_quality','medium','Hardcoded localhost endpoint',p,'Local endpoints break production deployments.','Move runtime URLs into environment config.'))
  if re.search(r'(test|dev|development)_?mode\s*[:=]\s*(true|1)',t,re.I): add(r,issue('code_quality','medium','Hardcoded test/dev mode',p,'Development mode can weaken production behavior.','Separate production and test flags.'))
 if any(f['path']=='package.json' for f in context['files']): r['ready_items'].append('Package manifest found.')
 return r

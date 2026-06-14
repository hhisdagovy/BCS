import re
from ._helpers import issue,add
def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}; files=context['files']
 for f in files:
  t=f['text']; p=f['path']
  for pat in ['TODO','FIXME','HACK']:
   if pat in t: add(r,issue('code_quality','low',f'{pat} comments present',p,'Cleanup markers can hide unfinished work.','Review and resolve or track cleanup comments.')); break
  if f['suffix'] in {'.js','.jsx','.ts','.tsx','.html'} and re.search(r'\b(console\.log|debugger)\b',t): add(r,issue('code_quality','low','Debug statements in frontend',p,'Debug output can leak details and reduce polish.','Remove or gate debug statements.'))
  if f['suffix']=='.py' and re.search(r'\bprint\(',t): add(r,issue('code_quality','low','print debugging in Python',p,'Ad hoc prints make production logs noisy.','Use structured logging.'))
  if 'localhost:' in t: add(r,issue('code_quality','medium','Hardcoded localhost URL',p,'Local endpoints break production deployments.','Move URLs into environment config.'))
  if re.search(r'(test|dev|development)_?mode\s*[:=]\s*(true|1)',t,re.I): add(r,issue('code_quality','medium','Hardcoded test/dev mode',p,'Development mode can weaken production behavior.','Separate production and test flags.'))
 if any(f['path'].endswith('package.json') for f in files): r['ready_items'].append('Package manifest found.')
 return r

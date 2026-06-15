import json
from ._helpers import issue,add
def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}; paths={f['path'] for f in context['files']}; pkg=next((f['text'] for f in context['files'] if f['path']=='package.json'),None)
 if pkg:
  try: scripts=json.loads(pkg).get('scripts',{})
  except Exception: scripts={}
  if 'build' not in scripts: add(r,issue('deployment','high','Missing build script','package.json','Production deploys need repeatable builds.','Add/verify build script.'))
  if 'start' not in scripts: add(r,issue('deployment','high','Missing start script','package.json','Runtimes need a documented start command.','Add/verify start script.'))
 if not any(p in paths for p in ['Dockerfile','nixpacks.toml','railway.toml','railpack.toml']): add(r,issue('deployment','medium','No deployment descriptor detected','repo','Deployments are less repeatable without platform config.','Document or add deployment descriptor.'))
 if not any('rollback' in f['text'].lower() for f in context['files'] if f['path'].lower().endswith(('.md','.txt'))): add(r,issue('deployment','high','No rollback instructions detected','docs','Rollback plans reduce incident duration.','Document rollback steps.'))
 return r

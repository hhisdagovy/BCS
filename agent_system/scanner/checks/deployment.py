import json

from ._helpers import issue,add

DEPLOY_DESCRIPTORS={'Dockerfile','nixpacks.toml','railway.toml','railpack.toml','Procfile','backend/Procfile'}

def run(context):
 r={'blockers':[],'warnings':[],'ready_items':[]}
 paths={f['path'] for f in context['files']}
 pkg=next((f['text'] for f in context['files'] if f['path']=='package.json'),None)
 scripts={}
 if pkg:
  try: scripts=json.loads(pkg).get('scripts',{})
  except Exception: scripts={}
  build_like='build' in scripts or 'predeploy' in scripts or any(name.startswith('build:') for name in scripts)
  static_site=any(path.endswith('.html') and '/' not in path for path in paths)
  if not build_like and not static_site: add(r,issue('deployment','high','Missing build script','package.json','Built applications need a repeatable production build.','Add or verify a build script.'))
  elif build_like: r['ready_items'].append('Repeatable build/predeploy script found.')
  start_like='start' in scripts or 'serve' in scripts or bool(paths & DEPLOY_DESCRIPTORS)
  if not start_like and not static_site: add(r,issue('deployment','high','Missing start script','package.json','Long-running runtimes need a documented start command.','Add or verify a start script.'))
 if not paths & DEPLOY_DESCRIPTORS and not any(path.startswith('.github/workflows/') for path in paths): add(r,issue('deployment','medium','No deployment descriptor detected','repo','Deployments are less repeatable without platform config.','Document or add a deployment descriptor.'))
 else: r['ready_items'].append('Deployment descriptor or workflow detected.')
 if not any('rollback' in f['text'].lower() for f in context['files'] if f['path'].lower().endswith(('.md','.txt'))): add(r,issue('deployment','high','No rollback instructions detected','docs','Rollback plans reduce incident duration.','Document rollback steps.'))
 return r

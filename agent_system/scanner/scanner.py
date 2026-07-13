from __future__ import annotations
import re
import subprocess
from pathlib import Path
from typing import Dict, List
from .config import IGNORE_DIRS,IGNORE_PATH_PREFIXES,BINARY_EXTS,MAX_FILE_BYTES

def _ignored(rel: str) -> bool:
    parts=Path(rel).parts
    if any(part in IGNORE_DIRS for part in parts): return True
    return any(rel==prefix or rel.startswith(prefix+'/') for prefix in IGNORE_PATH_PREFIXES)

def _candidate_files(root: Path):
    try:
        raw=subprocess.check_output(
            ['git','-C',str(root),'ls-files','--cached','--others','--exclude-standard','-z'],
            stderr=subprocess.DEVNULL,
        ).decode('utf-8',errors='ignore')
        return [root/rel for rel in raw.split('\0') if rel and not _ignored(rel)]
    except Exception:
        return [p for p in root.rglob('*') if not _ignored(str(p.relative_to(root)))]

def scan_repo(repo_path: str, debug: bool=False) -> Dict:
    root=Path(repo_path).resolve()
    if not root.exists() or not root.is_dir(): raise FileNotFoundError(f"Repo path not found: {repo_path}")
    files=[]; important=[]; trace=[]
    for p in _candidate_files(root):
        if p.is_dir(): continue
        rel=str(p.relative_to(root))
        if p.suffix.lower() in BINARY_EXTS: continue
        try:
            if p.stat().st_size>MAX_FILE_BYTES:
                if debug: trace.append(f"skipped large file {rel}")
                continue
            text=p.read_text(encoding='utf-8', errors='ignore')
        except Exception as e:
            trace.append(f"unreadable {rel}: {e}"); continue
        files.append({'path':rel,'text':text,'suffix':p.suffix.lower()})
        if rel in {'package.json','requirements.txt','pyproject.toml','Dockerfile','README.md','.env.example'} or rel.startswith(('.github/workflows','supabase/')):
            important.append(rel)
    stack=detect_stack(files)
    return {'root':str(root),'files':files,'files_scanned':len(files),'important_files':important,'detected_stack':stack,'trace_log':trace}

def detect_stack(files: List[Dict]) -> List[str]:
    s=set(); paths=[f['path'] for f in files]; joined='\n'.join(paths)
    if 'package.json' in paths: s.add('Node/JavaScript')
    if any(p.endswith(('.html','.js','.mjs','.ts','.tsx','.jsx')) for p in paths): s.add('Frontend')
    if any(x in paths for x in ['requirements.txt','pyproject.toml']) or any(p.endswith('.py') for p in paths): s.add('Python')
    if any('vite.config' in p for p in paths): s.add('Vite')
    if any('next.config' in p for p in paths) or re.search(r'(^|/)src/app/(page|layout)\.[^/]+$',joined,re.M) or re.search(r'(^|/)pages/(_app|_document)\.[^/]+$',joined,re.M): s.add('Next.js')
    if any(p.startswith('supabase/') for p in paths): s.add('Supabase')
    if 'Dockerfile' in paths: s.add('Docker')
    if any(p.startswith('.github/workflows/') for p in paths): s.add('GitHub Actions')
    if any('cron' in p.lower() for p in paths): s.add('Cron')
    python='\n'.join(f['text'] for f in files if f['suffix']=='.py' and not f['path'].startswith(('tests/','agent_system/scanner/')))
    if re.search(r'(^|\n)\s*(?:from|import)\s+fastapi\b|\bFastAPI\s*\(',python): s.add('FastAPI')
    if re.search(r'(^|\n)\s*from\s+flask\b|\bFlask\s*\(',python): s.add('Flask')
    return sorted(s)

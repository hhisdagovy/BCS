from __future__ import annotations
from pathlib import Path
from typing import Dict, List
from .config import IGNORE_DIRS,BINARY_EXTS,MAX_FILE_BYTES

def scan_repo(repo_path: str, debug: bool=False) -> Dict:
    root=Path(repo_path).resolve()
    if not root.exists() or not root.is_dir(): raise FileNotFoundError(f"Repo path not found: {repo_path}")
    files=[]; important=[]; trace=[]
    for p in root.rglob('*'):
        if any(part in IGNORE_DIRS for part in p.relative_to(root).parts[:-1]): continue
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
    stack=detect_stack(root, [f['path'] for f in files])
    return {'root':str(root),'files':files,'files_scanned':len(files),'important_files':important,'detected_stack':stack,'trace_log':trace}

def detect_stack(root: Path, paths: List[str]) -> List[str]:
    s=set(); joined='\n'.join(paths)
    if 'package.json' in paths: s.add('Node/JavaScript')
    if any(p.endswith(('.html','.js','.mjs','.ts','.tsx','.jsx')) for p in paths): s.add('Frontend')
    if any(x in paths for x in ['requirements.txt','pyproject.toml']) or any(p.endswith('.py') for p in paths): s.add('Python')
    if any('vite.config' in p for p in paths): s.add('Vite')
    if any('next.config' in p for p in paths) or 'src/app/' in joined or 'pages/' in joined: s.add('Next/routes')
    if any(p.startswith('supabase/') for p in paths): s.add('Supabase')
    if 'Dockerfile' in paths: s.add('Docker')
    if any(p.startswith('.github/workflows/') for p in paths): s.add('GitHub Actions')
    if any('cron' in p.lower() for p in paths): s.add('Cron')
    if any('fastapi' in (root/p).read_text(errors='ignore').lower() for p in paths if p.endswith('.py') and (root/p).exists()): s.add('FastAPI')
    return sorted(s)

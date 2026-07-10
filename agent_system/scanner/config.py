from pathlib import Path
IGNORE_DIRS={'.git','node_modules','.venv','venv','__pycache__','dist','build','.next','coverage','.cache','_site'}
IGNORE_PATH_PREFIXES={'.claude','agent_system/scanner/data','agents/thought-web','src/modules/thought-web/dist'}
BINARY_EXTS={'.png','.jpg','.jpeg','.gif','.pdf','.ico','.zip','.gz','.woff','.woff2','.ttf','.mp4','.mov'}
MAX_FILE_BYTES=200_000
DEFAULT_OUTPUT_DIR=Path(__file__).parent/'data'
FIX_ORDER=[
 'critical security blockers','production config/env blockers','deployment/build blockers','database/RLS/data integrity blockers','payment/customer access issues','missing tests for critical flows','observability/logging gaps','UX readiness problems','business/legal copy/disclaimer issues','cleanup/nice-to-have items']
OWNER_MAP={'security':'security_agent','environment':'devops_agent','deployment':'devops_agent','database':'database_agent','testing':'qa_agent','code_quality':'code_agent','observability':'devops_agent','ux':'ux_agent','business_readiness':'business_ops_agent','compliance':'compliance_agent'}

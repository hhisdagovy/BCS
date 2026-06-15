from typing import Dict
from ..config import OWNER_MAP

def issue(category,severity,issue,evidence,why,fix,owner=None):
    return {'category':category,'severity':severity,'issue':issue,'evidence':evidence,'why_it_matters':why,'recommended_fix':fix,'suggested_owner_agent':owner or OWNER_MAP.get(category,'code_agent')}

def add(results, item):
    if item['severity'] in ('critical','high'): results['blockers'].append(item)
    else: results['warnings'].append(item)

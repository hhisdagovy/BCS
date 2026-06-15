from pathlib import Path
def _items(items):
 return '\n'.join(f"- **{i.get('severity','')}** {i.get('issue','')} — {i.get('evidence','')}" for i in items) or '- None detected.'
def write_markdown(data:dict,path:str):
 lines=["# Production Readiness Report", "", "## Executive summary", f"Status: **{data['overall_status']}**", f"Score: **{data['score']}**", "", "## Detected stack", *(f"- {x}" for x in data.get('detected_stack',[])), "", f"## Files scanned\n{data.get('files_scanned',0)}", "", "## Critical blockers", _items([i for i in data.get('blockers',[]) if i.get('severity')=='critical']), "", "## High priority issues", _items([i for i in data.get('blockers',[]) if i.get('severity')=='high']), "", "## Warnings", _items(data.get('warnings',[])), "", "## Ready items", *(f"- {x}" for x in data.get('ready_items',[]) or ['None recorded.']), "", "## Recommended fix order", *(f"{n+1}. {x}" for n,x in enumerate(data.get('recommended_fix_order',[]))), "", "## Suggested agent routing"]
 routing={}
 for i in data.get('blockers',[])+data.get('warnings',[]): routing.setdefault(i.get('suggested_owner_agent','code_agent'),[]).append(i.get('issue',''))
 lines += [f"- **{a}**: {len(v)} issue(s)" for a,v in routing.items()] or ['- None.']
 lines += ["", "## Next steps", "- Send this report to the Thinking Agent to create a prioritized fix plan."]
 Path(path).parent.mkdir(parents=True,exist_ok=True); Path(path).write_text('\n'.join(lines)+'\n',encoding='utf-8'); return path

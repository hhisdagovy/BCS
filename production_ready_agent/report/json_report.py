import json
from pathlib import Path
def write_json(data:dict,path:str):
 Path(path).parent.mkdir(parents=True,exist_ok=True); Path(path).write_text(json.dumps(data,indent=2),encoding='utf-8'); return path

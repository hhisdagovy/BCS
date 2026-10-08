"""Verify rendered candles aggregate only recorded minute OHLC inside each trade."""
from pathlib import Path
from datetime import datetime
import json,re,xml.etree.ElementTree as ET
root=Path(__file__).resolve().parent.parent/'assets/animations/signal-journey'
checks=0
for case in json.loads((root/'exit-stories.json').read_text())['cases']:
 r=case['record'];snapshot=json.loads((root/('candles-'+case['key']+'.json')).read_text())
 assert snapshot['record_id']==r['id']
 assert all(s['source']=='yahoo-1m' and s['symbol']==r['stock'] for s in snapshot['sessions'])
 allbars={b[0]:b for session in snapshot['sessions'] for b in session['bars']}
 source=(root/(case['key']+'.html')).read_text();svg=ET.fromstring(re.search(r'<svg\b.*?</svg>',source,re.S)[0]);count=0;previous=None
 for e in svg.iter():
  if not e.get('id','').startswith('exit-candle-'):continue
  start,end=float(e.get('data-first')),float(e.get('data-last'))
  assert previous is None or start>previous
  bars=[b for t,b in sorted(allbars.items()) if start<=t<=end]
  assert bars and end-start<300000
  expected=[bars[0][1],max(b[2] for b in bars),min(b[3] for b in bars),bars[-1][4]]
  assert expected==[float(e.get('data-'+f)) for f in ['open','high','low','close']]
  assert start>=datetime.fromisoformat(r['timestamp']).timestamp()*1000//60000*60000
  assert end+60000<=datetime.fromisoformat(r['closed_at']).timestamp()*1000
  previous=end;count+=1;checks+=5
 assert count>15
 assert 'exit-price-path' not in source and 'stop-step-' not in source
 print(case['key'],count,'recorded candle groups verified')
print(checks,'OHLC, time-window and ordering checks passed')

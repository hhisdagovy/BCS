"""Verify rendered candles aggregate only recorded minute OHLC inside each trade."""
from pathlib import Path
from datetime import datetime
import json,re,xml.etree.ElementTree as ET
def parse_time(value):
    # Python 3.9 expects exactly three or six fractional digits.
    value = re.sub(r'\.(\d{1,5})(?=[+-])', lambda m: '.' + m[1].ljust(6, '0'), value)
    return datetime.fromisoformat(value)

root=Path(__file__).resolve().parent.parent/'assets/animations/signal-journey'
target=json.loads((root/'crm-tp3.json').read_text())
r=target['row']
assert (r['stock'],r['strike'],r['contract_type'],r['expiration'],r['exit_reason'])==('CRM',180,'Put','2026-12-11','TP3 Final Target')
assert all(s['source']=='yahoo-1m' and s['symbol']==r['stock'] for s in target['sessions'])
source=[bar for s in target['sessions'] for bar in s['bars']]
svg=ET.fromstring(re.search(r'<svg\b.*?</svg>',(root/'index.html').read_text(),re.S)[0])
start=parse_time(r['timestamp']).timestamp()*1000
end=parse_time(r['closed_at']).timestamp()*1000
checks=0
for key,expected in [('entry',60),('tp1',20),('tp2',46),('exit',70)]:
 if key.startswith('tp'):end=parse_time(r[key+'_at']).timestamp()*1000
 elif key=='exit':end=parse_time(r['closed_at']).timestamp()*1000
 candles=svg.findall(f".//{{*}}g[@id='plot-{key}']/{{*}}path[@data-ohlc]")
 assert len(candles)==expected
 seen=[]
 for e in candles:
  first,last=[float(e.get('data-'+k)) for k in ('first','last')]
  bars=[b for b in source if first<=b[0]<=last]
  assert last-first<300000 and bars
  assert list(map(float,e.get('data-ohlc').split(',')))==[bars[0][1],max(b[2] for b in bars),min(b[3] for b in bars),bars[-1][4]]
  seen.extend(b[0] for b in bars)
  checks+=5
 assert seen==[b[0] for b in source if (b[0]+60000<=start if key=='entry' else start<=b[0] and b[0]+60000<=end)]
 print(key,len(candles),'verified CRM candle groups')
for case in json.loads((root/'exit-stories.json').read_text())['cases']:
 r=case['record'];snapshot=json.loads((root/('candles-'+case['key']+'.json')).read_text())
 assert snapshot['record_id']==r['id']
 assert all(s['source']=='yahoo-1m' and s['symbol']==r['stock'] for s in snapshot['sessions'])
 allbars={b[0]:b for session in snapshot['sessions'] for b in session['bars']}
 source=(root/(case['key']+'.html')).read_text();svg=ET.fromstring(re.search(r'<svg\b.*?</svg>',source,re.S)[0]);count=0;previous=None
 for e in svg.findall(".//{*}g[@id='plot-exit']/{*}path[@data-ohlc]"):
  start,end=float(e.get('data-first')),float(e.get('data-last'))
  assert previous is None or start>previous
  bars=[b for t,b in sorted(allbars.items()) if start<=t<=end]
  assert bars and end-start<300000
  expected=[bars[0][1],max(b[2] for b in bars),min(b[3] for b in bars),bars[-1][4]]
  assert expected==list(map(float,e.get('data-ohlc').split(',')))
  assert start>=parse_time(r['timestamp']).timestamp()*1000//60000*60000
  assert end+60000<=parse_time(r['closed_at']).timestamp()*1000
  previous=end;count+=1;checks+=5
 assert count>15
 assert 'exit-price-path' not in source and 'stop-step-' not in source
 print(case['key'],count,'recorded candle groups verified')
print(checks,'OHLC, time-window and ordering checks passed')

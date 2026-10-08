"""Recorded OHLC projection for exit stories. Never synthesize or interpolate bars."""
import json,bisect
from datetime import datetime
from zoneinfo import ZoneInfo

def millis(value):return datetime.fromisoformat(value).timestamp()*1000

def add_candles(dest,case,chart,element,text):
 r=case['record'];snapshot=json.loads((dest/('candles-'+case['key']+'.json')).read_text())
 assert snapshot['record_id']==r['id']
 entry,closed=millis(r['timestamp']),millis(r['closed_at'])
 bars=sorted([b for session in snapshot['sessions'] for b in session['bars'] if b[0]>=entry//60000*60000 and b[0]+60000<=closed],key=lambda b:b[0])
 assert bars and len({b[0] for b in bars})==len(bars)
 for t,o,h,l,c,*rest in bars:assert l<=min(o,c)<=max(o,c)<=h
 times=[b[0]+60000 for b in bars]
 # Trading-time progress removes the overnight empty interval without inventing candles.
 def progress(ms):return bisect.bisect_right(times,ms)/len(bars)
 has_targets=bool(r['tp1_at']);event=37.0 if has_targets else 24.0
 knots=[(0,20.0)]
 for field,t in [('tp1',21.8),('tp2',29.4)]:
  if r[field+'_at']:knots.append((progress(millis(r[field+'_at'])),t))
 knots.append((1,event))
 def scene_time(fraction):
  for i,((a,ta),(b,tb)) in enumerate(zip(knots,knots[1:])):
   if fraction<=b:
    start=ta+(6.8 if i else 0)
    return start+(tb-start)*(fraction-a)/(b-a) if b>a else tb
  return event
 # Split a 5-minute bucket at a logged target so its completed candles can reveal before the alert.
 cutoffs={bisect.bisect_right(times,millis(r[f+'_at'])) for f in ['tp1','tp2'] if r[f+'_at']}
 groups=[];chunk=[];bucket=None
 for i,bar in enumerate(bars):
  key=int(bar[0]//300000)
  if chunk and (key!=bucket or i in cutoffs):groups.append(chunk);chunk=[]
  chunk.append((i,bar));bucket=key
 if chunk:groups.append(chunk)
 prices=[r['price'],r['exit_price']]+[r[f+'_price'] for f in ['tp1','tp2'] if r[f+'_price']]
 low=min([b[3] for b in bars]+prices);high=max([b[2] for b in bars]+prices);pad=max((high-low)*.08,.15);low-=pad;high+=pad
 def Y(price):return 142-(price-low)/(high-low)*142
 width=452/len(groups);reveals=[];coordinates=[]
 for i,group in enumerate(groups):
  o=group[0][1][1];h=max(v[2] for _,v in group);l=min(v[3] for _,v in group);c=group[-1][1][4];x=(i+.5)*width;color='#81cfa9' if c>=o else '#c7837c';end_index=group[-1][0]+1
  candle=element('g',id='exit-candle-'+str(i),opacity=0,data_first=group[0][1][0],data_last=group[-1][1][0],data_open=o,data_high=h,data_low=l,data_close=c);chart.append(candle)
  candle.append(element('line',x1=x,x2=x,y1=Y(h),y2=Y(l),stroke=color,stroke_width='1.3'))
  candle.append(element('rect',x=x-width*.3,y=min(Y(o),Y(c)),width=width*.6,height=max(1.4,abs(Y(c)-Y(o))),rx='.5',fill=color))
  reveal=max(20,scene_time(end_index/len(bars))-.09);reveals.append(f"tl.fromTo('#exit-candle-{i}',{{opacity:0,scaleY:.25}},{{opacity:1,scaleY:1,transformOrigin:'50% 100%',duration:.09,ease:'power1.out',immediateRender:false}},{reveal:.5f});")
  coordinates.append((end_index,x))
 for session in snapshot['sessions'][1:]:
  indices=[i for i,b in enumerate(bars) if datetime.fromtimestamp(b[0]/1000).strftime('%Y-%m-%d')==session['date']]
  if indices:
   x=next(x-width/2 for index,x in coordinates if index>indices[0]);chart.append(element('path',d=f'M{x} 0V142',stroke='#b3a17d',stroke_dasharray='4 5',opacity='.6'));text(chart,'Next session',x-5 if x>300 else x+5,14,text_anchor='end' if x>300 else 'start',font_size=14,**{'class':'gold'})
 for field,label,t in [('price','Entry',0),('tp1_price','TP1',21.8),('tp2_price','TP2',29.4),('exit_price','Exit',event)]:
  price=r[field]
  if price is None:continue
  y=Y(price);line=element('line',id='recorded-level-'+label.lower(),x1=0,x2=452,y1=y,y2=y,stroke='#b3a17d',stroke_dasharray='4 5',opacity='.45');chart.append(line)
  if label in ['TP1','TP2','Exit']:
   when=closed if label=='Exit' else millis(r[label.lower()+'_at']);count=bisect.bisect_right(times,when);x=next((x for end,x in coordinates if end>=count),coordinates[-1][1]);marker=element('g',id='exit-'+label.lower(),opacity=0);chart.append(marker)
   color='#c7837c' if label=='Exit' and case['key'] in ['initial-stop','continuation'] else '#81cfa9' if label.startswith('TP') else '#E2CFB5'
   label_y=max(0,min(114,y-32 if label=='TP1' else y+8))
   marker.append(element('circle',cx=x,cy=y,r=4,fill=color));marker.append(element('rect',x=max(0,min(404,x-24)),y=label_y,width=48,height=24,rx=6,fill='#163b2e' if label.startswith('TP') else '#20252d',stroke=color))
   text(marker,label,max(24,min(428,x)),label_y+18,text_anchor='middle',font_size=16,fill=color,**{'class':'strong'})
   reveals.append(f"tl.to('#exit-{label.lower()}',{{opacity:1,duration:.2}},{t});tl.to('#recorded-level-{label.lower()}',{{attr:{{stroke:'{color}'}},opacity:.85,duration:.3}},{t});")
 for x,ts in [(0,r['timestamp']),(452,r['closed_at'])]:
  label=datetime.fromisoformat(ts).astimezone(ZoneInfo('America/New_York')).strftime('%-d %b · %-I:%M %p')
  text(chart,label,x,159,text_anchor='start' if x==0 else 'end',font_size=15,**{'class':'muted'})
 return '\n'.join(reveals)+'\n',len(groups)

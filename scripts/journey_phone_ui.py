"""Native Telegram screens using the real BCS crest and saved trade facts."""
from datetime import datetime
from zoneinfo import ZoneInfo
import textwrap
import xml.etree.ElementTree as ET
N='http://www.w3.org/2000/svg'
def node(tag,**a):return ET.Element('{'+N+'}'+tag,{k.replace('_','-'):str(v) for k,v in a.items()})
def t(g,value,x,y,size=17,color='#edf2f5',**a):
 e=node('text',x=x,y=y,font_size=size,fill=color,style='fill:'+color,**a);e.text=value;g.append(e);return e
def fmt(ts):return datetime.fromisoformat(ts).astimezone(ZoneInfo('America/New_York'))
def phone_ui(svg,r,reason,chart='plot'):
 find=lambda i:next(e for e in svg.iter() if e.get('id')==i)
 ticker=r['stock'];contract=f"{ticker} ${float(r['strike']):.2f} {r['contract_type'][0]}"
 def channel(id,ts):
  g=find(id);g.clear();g.set('id',id);g.set('class','screen')
  g.append(node('rect',x=12,y=12,width=286,height=566,fill='#0e1721'))
  g.append(node('rect',x=12,y=60,width=286,height=66,fill='#172632'))
  t(g,'‹',24,103,29,'#8396a5')
  g.append(node('circle',cx=64,cy=91,r=21,fill='#101923'))
  g.append(node('image',href='crest.webp',x=46,y=73,width=36,height=36))
  t(g,ticker+' | BCS',94,88,19,font_weight=600)
  t(g,'Signal channel',94,109,14,'#8c9caa')
  t(g,'⋮',272,97,24,'#8396a5')
  g.append(node('rect',x=99,y=139,width=112,height=25,rx=12,fill='#1c2c39'))
  t(g,fmt(ts).strftime('%-d %B'),155,157,13,text_anchor='middle')
  g.append(node('rect',x=22,y=178,width=266,height=326,rx=17,fill='#192a38'))
  t(g,ticker+' | BCS',33,201,16,'#ff4e93',font_weight=600)
  g.append(node('rect',x=12,y=528,width=286,height=34,fill='#172632'))
  t(g,'⌕',23,551,21,'#8c9caa');t(g,'Broadcast a message…',48,550,14,'#8c9caa');t(g,'♧',273,550,19,'#8c9caa')
  return g
 g=channel('channel-entry',r['timestamp'])
 t(g,contract,33,236,21,font_weight=600)
 t(g,'New signal · '+r['contract_type'].upper(),33,264,17)
 t(g,'Expiry: '+datetime.fromisoformat(r['expiration']).strftime('%-d %b %Y'),33,302,17)
 t(g,'Alerted premium: $'+f"{float(r['premium']):.2f}",33,337,17)
 t(g,'Current Price: $'+f"{float(r['price']):.2f}",33,372,17)
 t(g,'Blue Chip Signals',33,459,17)
 t(g,fmt(r['timestamp']).strftime('%-I:%M %p'),274,488,13,'#8c9caa',text_anchor='end')
 g=channel('channel-exit',r['closed_at'])
 # Reuse the actual recorded candle layer and the same running story clock.
 # <use> references the plot only, so a hidden outer watch-card does not hide it.
 g.append(node('rect',x=29,y=212,width=251,height=105,fill='#060a0e',stroke='#8b7951',stroke_width='.6'))
 t(g,'Blue Chip Signals · '+ticker,35,225,9,'#E2CFB5')
 g.append(node('image',href='crest.webp',x=263,y=216,width=12,height=12))
 g.append(node('use',href='#'+chart,transform='translate(35 232) scale(.53)'))
 defs=next(e for e in svg if e.tag.endswith('defs'))
 clip=node('clipPath',id='phone-attachment-clip');clip.append(node('rect',x=29,y=212,width=251,height=105));defs.append(clip)
 # Plot has a positional transform in its source; cancel that offset in the use.
 use=g[-1];g.remove(use);attachment=node('g',clip_path='url(#phone-attachment-clip)');attachment.append(use);g.append(attachment);use.set('transform','translate(21.22 '+str(232-(75 if chart=='plot' else 70)*.53)+') scale(.53)')
 t(g,contract+' closed',33,344,17)
 lines=textwrap.wrap('- Reason: "'+reason+'"',width=29)
 for j,line in enumerate(lines):t(g,line,33,375+j*22,16)
 y=375+len(lines)*22+19
 t(g,'Current Price: $'+f"{float(r['exit_price']):.2f}",33,y,17)
 t(g,'Blue Chip Signals',33,474,16)
 t(g,fmt(r['closed_at']).strftime('%-I:%M %p'),274,492,13,'#8c9caa',text_anchor='end')
 # The real attachment and exact reference copy are presented in-channel.
 # Keep lock-screen TP previews short enough to read at the animation's scale.
 for level in [1,2]:
  price=r.get('tp'+str(level)+'_price')
  if price is None:continue
  g=find('notification-tp'+str(level));g.clear();g.set('id','notification-tp'+str(level));g.set('class','milestone-notification')
  g.append(node('rect',width=256,height=159,rx=21,fill='#192a38',stroke='#536575'))
  g.append(node('use',href='#telegram-icon',transform='translate(25 26) scale(.3)'))
  t(g,'TELEGRAM',45,30,14,font_weight=600)
  t(g,'now',234,30,13,'#8c9caa',text_anchor='end')
  t(g,ticker+' | BCS',16,63,19,font_weight=600)
  t(g,'🎯 '+contract+' has',16,91,17)
  t(g,'reached TP'+str(level)+' LEVEL',16,114,18,'#81cfa9')
  t(g,'Current Price: $'+f'{float(price):.2f}',16,143,17)

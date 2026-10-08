"""Reuse the approved scene for recorded exits and a compact mobile view."""
import copy,json,re,math
from datetime import datetime
from zoneinfo import ZoneInfo
import xml.etree.ElementTree as ET

N='http://www.w3.org/2000/svg'
def element(tag,**attrs):return ET.Element('{'+N+'}'+tag,{k.replace('_','-'):str(v) for k,v in attrs.items()})
def text(parent,value,x,y,**attrs):
 e=element('text',x=x,y=y,**attrs);e.text=value;parent.append(e);return e
def local(ts):return datetime.fromisoformat(ts).astimezone(ZoneInfo('America/New_York'))
def money(n):return f'${float(n):,.2f}'
def clock(ts):return local(ts).strftime('%I:%M').lstrip('0')
def stamp(ts):return local(ts).strftime('%-I:%M %p ET')

def right_hands(svg):
 find=lambda i:next(e for e in svg.iter() if e.get('id')==i)
 # Right hand: thumb on the left of the palm, index extended, three fingers curled.
 tap=find('tap-hand');tap.clear();tap.set('id','tap-hand');tap.set('class','hand');tap.set('data-hand','right')
 tap.append(element('path',d='M154 660 140 540C123 523 111 533 99 512L84 486C78 472 93 464 105 473L124 492V389C124 369 152 369 152 389L156 465 165 450C177 435 196 442 198 458L207 453C224 448 237 459 236 473L246 471C260 473 269 485 267 500L263 566C261 609 250 638 238 660L244 742H154Z'))
 tap.append(element('path',d='M155 466 161 518M198 459 197 511M235 474 230 521M116 501 137 530',fill='none',stroke='#926b56',opacity='.55'))
 tap.append(element('path',d='M130 388Q138 383 146 388V402H130Z',fill='#ddbaa5',stroke='#af826b',stroke_width='.7'))
 tap.append(element('path',d='M151 660Q195 675 241 657L254 768H143Z',fill='#263446',stroke='#566273'))
 tap.append(element('circle',id='right-index-contact',cx=138,cy=389,r=1,fill='none',data_finger='index'))
 grip=find('grip');grip.clear();grip.set('id','grip');grip.set('class','hand');grip.set('data-hand','left')
 grip.append(element('path',d='M258 575 247 488C239 466 246 440 269 426L291 405 297 333C298 315 317 312 322 329L329 374 335 358C342 343 360 350 362 365L364 408 372 402C388 399 395 411 391 428L382 469 385 478C391 491 381 504 373 522L352 572Z'))
 grip.append(element('path',d='M323 350 329 389M362 377 364 411M385 438 377 466',fill='none',stroke='#926b56',opacity='.55'))
 grip.append(element('path',d='M257 552Q304 568 352 550L369 735H241Z',fill='#263446',stroke='#566273'))
 # Visible right thumb curls over the right bezel, rather than a left-hand silhouette.
 thumb=element('g',id='grip-thumb',data_hand='left',**{'class':'hand'});thumb.append(element('path',d='M304 419C291 410 277 420 274 435L266 481C263 494 280 501 288 487L306 458Z',fill='url(#skin)',stroke='#926b56',stroke_width='1.2'))
 thumb.append(element('path',d='M277 445 274 465',fill='none',stroke='#af826b'))
 # Mirror support artwork inside its own group so timeline translation cannot erase anatomy.
 for hand in [grip,thumb]:
  art=element('g',transform='translate(310 0) scale(-1 1)')
  for child in list(hand):hand.remove(child);art.append(child)
  hand.append(art)
 # Reduce palm coverage while keeping the index contact coordinate fixed.
 art=element('g',transform='translate(138 389) scale(.78) translate(-138 -389)')
 for child in list(tap):tap.remove(child);art.append(child)
 tap.append(art)
 carried=find('carried-phone');carried.insert(list(carried).index(find('phone'))+1,thumb)

MOBILE_STYLE='''
@media(max-width:767px){
 .desktop-scene{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
 .mobile-scenes{height:var(--mobile-height,390px);display:flex;flex-direction:column;gap:8px;width:100%;max-width:430px;margin:0 auto}
 .mobile-route-wrap{flex-shrink:0}.mobile-route{display:block;width:100%;height:clamp(64px,20vw,78px)}
 .mobile-route-labels{display:grid;grid-template-columns:1fr 1fr;text-align:center;color:#E2CFB5;font-size:10px;letter-spacing:1.5px;line-height:1.4;margin-top:4px}
 .mobile-main{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:8px;flex:1;min-height:0}
 .mobile-phone{width:100%;height:100%;min-height:0}
 .mobile-copy{min-width:0;align-self:center;padding:12px 10px;background:#0d1520;border:1px solid #35414c;border-radius:14px}
 .mobile-copy h3{font-size:14px;line-height:1.25;margin:0 0 8px;font-weight:600;color:#fff}
 .mobile-copy p{font-size:12px;line-height:1.35;color:#b8bcc6;margin:0 0 10px}
 .mobile-steps{padding:0;margin:0;list-style:none;display:grid;gap:7px;color:#b8bcc6;font-size:11px;line-height:1.3}
 .mobile-step{display:flex;align-items:center;gap:6px}.mobile-step:before{content:'';width:5px;height:5px;flex-shrink:0;border:1px solid #5b6572;border-radius:50%}
 .mobile-step.done{color:#E2CFB5}.mobile-step.done:before{background:#81cfa9;border-color:#81cfa9}
 .mobile-trade{display:block;font-size:11px;line-height:1.4;color:#E2CFB5;margin-bottom:10px}
 .mobile-chart{display:none;width:100%;height:48px;margin:6px 0}.mobile-chart-label{display:none;font-size:9px!important;line-height:1.3!important;margin:0!important}
 [data-stage=watch] .mobile-chart,[data-stage=alert] .mobile-chart{display:block}
 [data-stage=watch] .mobile-chart-label,[data-stage=alert] .mobile-chart-label{display:block}
 [data-stage=watch] .mobile-steps,[data-stage=alert] .mobile-steps,[data-stage=exit] .mobile-steps,[data-stage=closed] .mobile-steps{display:none}

}
@media(max-width:360px){
 .mobile-steps{display:none}.mobile-copy{padding:8px}.mobile-copy h3{font-size:13px;margin-bottom:6px}.mobile-copy p{font-size:11px;line-height:1.3;margin-bottom:6px}
 .mobile-trade{font-size:10.5px;line-height:1.3;margin-bottom:6px}.mobile-chart{height:40px;margin:4px 0}
}
'''
def mobile_markup(trade='META · $710 Call',chart_label='Recorded underlying',chart='plot'):
 import html
 return '''<div class="mobile-scenes"><div class="mobile-route-wrap"><svg aria-hidden="true" class="mobile-route" viewBox="43.5 225 826 180"><use href="#pipeline"/><use href="#signal-packet" transform="translate(343 317)"/><use href="#tp1-packet" transform="translate(343 317)"/><use href="#tp2-packet" transform="translate(343 317)"/><use href="#exit-packet" transform="translate(343 317)"/></svg><div class="mobile-route-labels"><span>BCS</span><span>TELEGRAM</span></div></div><div class="mobile-main"><svg aria-hidden="true" class="mobile-phone" viewBox="900 182 545 632"><use href="#world"/></svg><div class="mobile-copy"><span class="mobile-trade">'''+html.escape(trade)+'''</span><h3 id="mobile-stage-title">BCS → Telegram</h3><p id="mobile-stage-text">The alert travels to your phone.</p><ol class="mobile-steps"><li class="mobile-step">Read the signal</li><li class="mobile-step">Open your account</li><li class="mobile-step">Place the order</li></ol><svg aria-hidden="true" class="mobile-chart" viewBox="26 '''+('75' if chart=='plot' else '70')+''' 452 142"><use href="#'''+chart+'''"/></svg><p class="mobile-chart-label">'''+html.escape(chart_label)+'''</p></div></div></div>'''

def template(svg,styles,code,meta,summary,mobile):
 return '<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BCS · '+meta['label']+'</title><script src="gsap.min.js"></script><style>'+styles+'</style></head><body><div class="journey-content" id="journey-content"><div class="journey-stage">'+ET.tostring(svg,encoding='unicode')+mobile+'</div>'+summary+'</div><script>window.__storyMeta='+json.dumps(meta)+';'+code+'</script><script src="journey-player.js"></script></body></html>'

def build_variants(dest,svg,styles,code):
 data=json.loads((dest/'exit-stories.json').read_text())
 for case in data['cases']:
  scene=copy.deepcopy(svg);find=lambda i:next(e for e in scene.iter() if e.get('id')==i)
  r=case['record'];strike=f"{r['strike']:g}";direction=r['contract_type'];contract=f"{r['stock']} · ${strike} {direction}"
  expiry=datetime.fromisoformat(r['expiration']).strftime('%-d %b %Y');short_expiry=datetime.fromisoformat(r['expiration']).strftime('%-d %b')
  replacements=[('META · $710 Call',contract),('$710 Call · 25 Sep 2026',f'${strike} {direction} · {expiry}'),('$710 C · 25 Sep',f'${strike} {direction[0]} · {short_expiry}'),('$710 C',f'${strike} {direction[0]}'),('25 Sep 2026',expiry),('Later that day',local(r['closed_at']).strftime('%-d %B')),('Monday, 21 September',local(r['timestamp']).strftime('%A, %-d %B')),('21 September',local(r['timestamp']).strftime('%-d %B')),('11:20 AM ET',stamp(r['timestamp'])),('11:20 AM ✓✓',stamp(r['timestamp']).replace(' ET','')+' ✓✓'),('12:20 PM ET',stamp(r['closed_at'])),('12:20 PM ✓✓',stamp(r['closed_at']).replace(' ET','')+' ✓✓'),('$713.00',money(r['price'])),('$725.54',money(r['exit_price'])),('$14.02',money(r['premium'])),('TP3 reached.',case['title']),('META · TP3 hit',r['stock']+' · '+case['short']),('TP3 hit',case['short']),('Close the remaining','Close the open'),('META',r['stock']),('CALL',direction.upper())]
  for e in scene.iter():
   if e.tag.endswith('text') and e.text:
    for a,b in replacements:e.text=e.text.replace(a,b)
    if e.text=='11:20':e.text=clock(r['timestamp'])
    if e.text=='12:20':e.text=clock(r['closed_at'])
    if e.text=='Read the TP3 update':e.text='Read the exit alert'
    if e.text=='Signal update':e.text='Exit reason'
  next(e for e in find('lock').iter() if e.tag.endswith('text')).set('id','lock-day')
  for i in ['channel-exit','notification-exit']:
   for e in find(i).iter():
    if e.tag.endswith('text') and ('strong' in e.get('class','')) and case['short'] in (e.text or ''):e.set('font-size','19' if i=='notification-exit' else '25')
  # Exit messages describe risk and scheduled closes, rather than target success.
  risk=case['key'] in ['initial-stop','continuation']
  notice=find('notification-exit');next(iter(notice)).set('fill','#352425' if risk else '#292821')
  next(iter(find('exit-card'))).set('fill','#25191e' if risk else '#202019')
  next(iter(find('exit-card'))).set('stroke','#765151' if risk else '#766b54')
  for panel in ['notification-exit','channel-exit','exit-card','broker-close']:
   for e in find(panel).iter():
    if e.tag.endswith('text') and 'green' in e.get('class',''):e.set('style','fill:'+('#c7837c' if risk else '#E2CFB5'))
  for e in find('broker-close').iter():
   if e.tag.endswith('text') and e.get('y')=='374':e.set('font-size','18')
  # A diagram of the mechanism, with recorded endpoints. No invented OHLC candles or fills.
  oldparents={child:parent for parent in scene.iter() for child in parent}
  milestone_cards=[copy.deepcopy(oldparents[find(i)]) for i in ['tp1-card','tp2-card']]
  card=find('watch-card');card.clear();card.set('id','watch-card');card.set('class','watch-card')
  card.append(element('rect',width=734,height=292,rx=23,fill='#0d1520',stroke='#37434b'))
  text(card,'THE PLAY · ILLUSTRATED PATH',26,39,**{'class':'card-label gold'})
  text(card,r['stock'],707,39,text_anchor='end',**{'class':'small muted'})
  chart=element('g',id='exit-plot',transform='translate(26 70)');card.append(chart)
  chart.append(element('path',d='M0 0H452M0 47H452M0 94H452M0 141H452',stroke='#26313b',fill='none'))
  points={'initial-stop':'M8 35 65 42 126 38 184 70 235 63 298 98 365 112 444 132','trailing-stop':'M8 128 75 115 133 85 205 62 267 29 321 36 381 70 444 91','continuation':'M8 55 86 48 173 55 240 39 270 79 325 85 388 112 444 124','thursday':'M8 92 84 75 165 83 236 56 304 70 382 59 444 72','spy-eod':'M8 128 80 118 141 88 212 79 276 56 331 62 394 41 444 28'}
  chart.append(element('path',id='exit-price-path',d=points[case['key']],fill='none',stroke='#c7837c' if risk else '#b3a17d' if case['key']=='thursday' else '#81cfa9',stroke_width='3',pathLength=1,stroke_dasharray=1,stroke_dashoffset=1))
  milestones={}
  if case['key'] in ['trailing-stop','spy-eod']:
   coordinates=[(float(x),float(y)) for x,y in re.findall(r'([\d.]+) ([\d.]+)',points[case['key']])]
   lengths=[0]
   for a,b in zip(coordinates,coordinates[1:]):lengths.append(lengths[-1]+math.hypot(b[0]-a[0],b[1]-a[1]))
   indices=[2,4] if case['key']=='trailing-stop' else [3,6]
   for level,index in zip(['tp1','tp2'],indices):
    x,y=coordinates[index];milestones[level]=1-lengths[index]/lengths[-1]
    marker=element('g',id='exit-'+level,opacity=0);chart.append(marker)
    marker.append(element('circle',cx=x,cy=y,r=5,fill='#81cfa9'))
    marker.append(element('rect',x=x-24,y=y+9,width=48,height=24,rx=6,fill='#163b2e',stroke='#41634f'))
    text(marker,level.upper(),x,y+27,text_anchor='middle',font_size=16,**{'class':'green strong'})
  if 'stop' in case['key']:
   risk=element('g',id='protective-stop');chart.append(risk)
   paths=['M0 117H452'] if case['key']=='initial-stop' else ['M0 139H110','M110 139V109H215','M215 109V82H322','M322 82V64H452']
   for j,path in enumerate(paths):risk.append(element('path',id='stop-step-'+str(j),d=path,fill='none',stroke='#c7837c',stroke_width='2',stroke_dasharray='5 5',opacity=1 if j==0 else 0))
  if case['key']=='continuation':
   chart.append(element('path',d='M250 0V141',stroke='#b3a17d',stroke_dasharray='4 5'))
   text(chart,'Next session',260,18,font_size=17,**{'class':'gold'})
  text(card,'Entry '+money(r['price']),26,237,font_size=22,**{'class':'muted'})
  text(card,'Recorded exit '+money(r['exit_price']),707,237,text_anchor='end',font_size=22,**{'class':'gold'})
  text(card,case['label'],26,270,font_size=21,**{'class':'strong'})
  text(card,stamp(r['closed_at']),707,270,text_anchor='end',font_size=19,**{'class':'muted'})
  import textwrap
  text(card,'WHY IT CLOSES',500,78,font_size=17,**{'class':'gold'})
  for j,line in enumerate(textwrap.wrap(case['why'],width=21)):text(card,line,500,109+j*25,font_size=20,**{'class':'muted'})
  for milestone in milestone_cards:card.append(milestone)
  base=code.split('// The recorded chart clock',1)[0]
  base=re.sub(r"tl\.set\('#clock-(?:minute|hour)'.*?;",'',base)
  tail="\npanel('#watch-card',19.9);\n"
  event=24.0
  for level,event_time in [('one',21.8),('two',29.4)]:
   field='tp1' if level=='one' else 'tp2'
   if not r[field+'_at']:continue
   cardid='#tp1-card' if level=='one' else '#tp2-card';packet='#tp1-packet' if level=='one' else '#tp2-packet';notice='#notification-tp1' if level=='one' else '#notification-tp2'
   for e in find(cardid[1:]).iter():
    if e.tag.endswith('text') and e.text:
     e.text=e.text.replace('$718.86',money(r[field+'_price'])).replace('$721.29',money(r[field+'_price']))
   for e in find(notice[1:]).iter():
    if e.tag.endswith('text') and e.text:
     e.text=e.text.replace('$718.86',money(r[field+'_price'])).replace('$721.29',money(r[field+'_price'])).replace('11:50 AM ET',stamp(r[field+'_at'])).replace('12:00 PM ET',stamp(r[field+'_at']))
   tail+=f"pulse('.origin-ring',{event_time});cardOpen('{cardid}',{event_time+.15});packageSend('{cardid}','{packet}',{event_time+1.3},true);notification('{notice}',{event_time+4.55});tl.to('{notice}',{{opacity:0,duration:.3}},{event_time+6.8});\n"
   prev='entry' if level=='one' else 'tp1';curr='tp1' if level=='one' else 'tp2'
   next(e for e in find('lock-time-'+curr).iter() if e.tag.endswith('text')).text=clock(r[field+'_at'])
   tail+=f"tl.to('#lock-time-{prev}',{{opacity:0,duration:.25}},{event_time});tl.to('#lock-time-{curr}',{{opacity:1,duration:.25}},{event_time});\n"
   event=event_time+7.6
  if case['key']=='trailing-stop':
   for j,t in enumerate([21.8,29.4,34.5],1):tail+=f"tl.to('#stop-step-{j}',{{opacity:1,duration:.4}},{t});\n"
  if milestones:
   previous=1;start=20
   for level,hit in [('tp1',21.8),('tp2',29.4)]:
    offset=milestones[level]
    tail+=f"tl.fromTo('#exit-price-path',{{attr:{{'stroke-dashoffset':{previous}}}}},{{attr:{{'stroke-dashoffset':{offset}}},duration:{hit-start},ease:'none',immediateRender:false}},{start});tl.to('#exit-{level}',{{opacity:1,duration:.3}},{hit});\n"
    previous=offset;start=hit+6.8
   tail+=f"tl.fromTo('#exit-price-path',{{attr:{{'stroke-dashoffset':{previous}}}}},{{attr:{{'stroke-dashoffset':0}},duration:{event-start},ease:'none',immediateRender:false}},{start});\n"
  else:tail+=f"tl.to('#exit-price-path',{{attr:{{'stroke-dashoffset':0}},duration:{event-20},ease:'none'}},20);\n"
  tail+=f"tl.to('#watch-card',{{opacity:0,duration:.35}},{event+.3});pulse('.origin-ring',{event+.3});cardOpen('#exit-card',{event+.65});packageSend('#exit-card','#exit-packet',{event+1.9});notification('#notification-exit',{event+5.15});\n"
  tail+=f"tl.to('#lock-time-entry,#lock-time-tp1,#lock-time-tp2',{{opacity:0,duration:.25}},{event});tl.to('#lock-time-exit',{{opacity:1,duration:.25}},{event});pickup({event+5.95});panel('#actions-exit',{event+7.35});tap({event+7.75},149,335);screen('#lock','#channel-exit',{event+8.33});step('exit',0,{event+9.1});\n"
  tail+=f"screen('#channel-exit','#apps',{event+9.9});tap({event+10.45},228,251);screen('#apps','#broker-close',{event+11.03});step('exit',1,{event+11.75});tap({event+12.6},157,480);screen('#broker-close','#close-confirm',{event+13.18});step('exit',2,{event+13.9});putdown({event+14.6});tl.to('#rest-shadow',{{opacity:.42,duration:.63}},{event+15.97});window.__journeyDuration={event+16.6};\n"
  meta={'key':case['key'],'label':case['label'],'watchTitle':case['label'],'watchText':case['why'],'exitTitle':case['title'],'exitStart':event+.3,'readExit':event+9.9,'closeOrder':event+13.18,'mobileWatchTitle':{'initial-stop':'Stop loss','trailing-stop':'Trailing stop','continuation':'Next-day exit','thursday':'Thursday close','spy-eod':'SPY EOD close'}[case['key']],'mobileWatchText':{'initial-stop':'Protective stop hit. An exit alert follows.','trailing-stop':'TP1 and TP2 hit. The trailing stop follows.','continuation':'Next session fails. BCS sends the exit.','thursday':'Thursday window. BCS sends the close.','spy-eod':'Same-day window. Close before expiry.'}[case['key']],'endDay':local(r['closed_at']).strftime('%A, %-d %B')}
  import html
  summary='<div class="static-summary"><h3>'+html.escape(case['label'])+'</h3><p>'+html.escape(contract)+'</p><p>'+html.escape(case['why'])+'</p><p>Recorded close: '+html.escape(stamp(r['closed_at'])+' · '+money(r['exit_price']))+'</p><p>BCS sends the Telegram alert. You submit the close in your trading account. The path and account actions are illustrations.</p></div>'
  (dest/(case['key']+'.html')).write_text(template(scene,styles,base+tail,meta,summary,mobile_markup(contract,'Illustrated path','exit-plot')))

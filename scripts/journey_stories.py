"""Reuse the approved scene for recorded exits and a compact mobile view."""
import copy,json,re
from journey_candles import add_candles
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
 # Hand-drawn ink contours with one flat fill. No separately shaded finger segments.
 ink='#57473d';skin='#c8a58c';nail='#dbc1ac'
 def line(parent,d,opacity=1,width=1.3):
  parent.append(element('path',d=d,fill='none',stroke=ink,stroke_width=width,stroke_linecap='round',stroke_linejoin='round',opacity=opacity))
 def setup(hand,id,side):
  hand.clear();hand.set('id',id);hand.set('class','hand');hand.set('data-hand',side)
  hand.set('data-style','hand-drawn');hand.set('style',f'fill:{skin};stroke:{ink};stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round')
 grip=find('grip');setup(grip,'grip','left')
 grip.append(element('path',d='M-48 725L-76 553C-91 491-68 419-29 377L-9 322C-2 304 15 309 17 329L12 441C36 494 77 537 127 557L277 541C315 532 339 548 335 577C330 612 291 643 235 653L181 725Z'))
 line(grip,'M-45 591Q39 633 143 626M-38 598Q47 640 146 631',.4,1)
 line(grip,'M-57 545L-48 556M-55 556L-46 567M-52 568L-43 579',.3,1)
 grip.append(element('path',d='M-61 622Q52 674 205 647L195 792H-74Z',fill='#263446',stroke='#65717d'))
 line(grip,'M-57 629Q48 678 198 654',.5,1)
 foreground=element('g');setup(foreground,'grip-thumb','left')
 thumb=element('g',id='left-support-thumb');foreground.append(thumb)
 thumb.append(element('path',d='M-28 437C-37 416-35 389-26 358L-15 313C-12 292 5 286 12 301C19 320 12 352 8 378L7 413C7 432-11 446-28 437Z'))
 thumb.append(element('path',d='M-6 305Q2 300 9 307L8 325Q0 331-8 326Z',fill=nail,stroke_width='.8'))
 line(thumb,'M-23 390Q-8 396 6 390',.55,1)
 line(thumb,'M-23 400L-19 406M-24 407L-19 413',.3,1)
 # Every visible support finger uses one continuous outline and a consistent width.
 for i,y in enumerate([298,379,458,531]):
  finger=element('g',id='support-finger-'+str(i),data_width=40);foreground.append(finger)
  finger.append(element('path',d=f'M296 {y+5}C307 {y-3} 324 {y-1} 332 {y+10}L336 {y+24}C337 {y+39} 325 {y+49} 311 {y+45}L296 {y+37}Z'))
  finger.append(element('path',d=f'M305 {y+14}Q315 {y+8} 325 {y+17}L326 {y+28}Q316 {y+35} 306 {y+28}Z',fill=nail,stroke_width='.8'))
  line(finger,f'M309 {y+36}Q317 {y+40} 325 {y+36}',.5,1)
 carried=find('carried-phone');carried.insert(list(carried).index(find('phone'))+1,foreground)
 tap=find('tap-hand');setup(tap,'tap-hand','right')
 tap.append(element('path',id='drawn-tap-outline',d='M142 720L138 628C134 607 118 579 118 546C116 520 120 495 126 478L126 401C126 385 130 377 138 377C146 377 150 385 150 401L150 478C150 465 158 459 166 459C175 459 182 467 182 480L182 492C182 480 190 476 199 478C208 480 213 487 213 500L213 509C214 498 222 493 230 496C240 499 244 507 244 520L244 528C246 517 255 515 262 521C267 525 268 535 265 549L254 591C248 619 232 646 228 665L233 720Z'))
 line(tap,'M150 486L151 518M182 492L182 525M213 509L210 535M244 528L236 545',.8,1.2)
 tap.append(element('path',d='M131 392Q138 388 145 393L145 403Q138 408 131 403Z',fill=nail,stroke_width='.8'))
 line(tap,'M128 448Q138 453 148 448M129 454Q138 458 148 453',.55,.9)
 # Folded thumb is a contour in the palm, not a separate bulb-shaped shaded piece.
 thumb=element('g',id='tucked-thumb');tap.append(thumb)
 line(thumb,'M130 534Q139 513 152 515L180 532Q187 539 182 546Q169 551 148 540',.85,1.3)
 line(tap,'M153 581Q186 594 219 578M153 587Q185 600 219 584',.45,1)
 line(tap,'M126 558L133 565M125 566L133 573M127 575L135 582',.3,.9)
 tap.append(element('path',d='M141 634Q177 653 232 632L242 780H133Z',fill='#263446',stroke='#65717d'))
 line(tap,'M146 642Q181 658 228 641',.5,1)
 tap.append(element('circle',id='right-index-contact',cx=138,cy=389,r=1,fill='none',stroke='none',data_finger='index'))
 art=element('g',transform='translate(138 389) scale(.78) translate(-138 -389)')
 for child in list(tap):tap.remove(child);art.append(child)
 tap.append(art)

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
  # Replay verified minute OHLC in the same candle style as the approved target story.
  oldparents={child:parent for parent in scene.iter() for child in parent}
  milestone_cards=[copy.deepcopy(oldparents[find(i)]) for i in ['tp1-card','tp2-card']]
  card=find('watch-card');card.clear();card.set('id','watch-card');card.set('class','watch-card')
  card.append(element('rect',width=734,height=292,rx=23,fill='#0d1520',stroke='#37434b'))
  text(card,'THE PLAY · RECORDED UNDERLYING',26,39,**{'class':'card-label gold'})
  text(card,r['stock'],707,39,text_anchor='end',**{'class':'small muted'})
  chart=element('g',id='exit-plot',transform='translate(26 70)');card.append(chart)
  chart.append(element('path',d='M0 0H452M0 47H452M0 94H452M0 141H452',stroke='#26313b',fill='none'))
  candle_code,candle_count=add_candles(dest,case,chart,element,text)
  text(card,'Entry '+money(r['price']),26,250,font_size=18,**{'class':'muted'})
  text(card,'Recorded exit '+money(r['exit_price']),707,250,text_anchor='end',font_size=18,**{'class':'gold'})
  text(card,'Recorded · 5-min candles',26,278,font_size=16,**{'class':'strong'})
  text(card,stamp(r['closed_at']),707,278,text_anchor='end',font_size=16,**{'class':'muted'})
  import textwrap
  text(card,'WHY IT CLOSES',500,78,font_size=17,**{'class':'gold'})
  for j,line in enumerate(textwrap.wrap(case['why'],width=21)):text(card,line,500,109+j*25,font_size=20,**{'class':'muted'})
  for milestone in milestone_cards:card.append(milestone)
  base=code.split('// The recorded chart clock',1)[0]
  base=re.sub(r"tl\.set\('#clock-(?:minute|hour)'.*?;",'',base)
  tail="\npanel('#watch-card',19.9);\n"+candle_code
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
  tail+=f"tl.to('#watch-card',{{opacity:0,duration:.35}},{event+.3});pulse('.origin-ring',{event+.3});cardOpen('#exit-card',{event+.65});packageSend('#exit-card','#exit-packet',{event+1.9});notification('#notification-exit',{event+5.15});\n"
  tail+=f"tl.to('#lock-time-entry,#lock-time-tp1,#lock-time-tp2',{{opacity:0,duration:.25}},{event});tl.to('#lock-time-exit',{{opacity:1,duration:.25}},{event});pickup({event+5.95});panel('#actions-exit',{event+7.35});tap({event+7.75},149,335);screen('#lock','#channel-exit',{event+8.33});step('exit',0,{event+9.1});\n"
  tail+=f"screen('#channel-exit','#apps',{event+9.9});tap({event+10.45},228,251);screen('#apps','#broker-close',{event+11.03});step('exit',1,{event+11.75});tap({event+12.6},157,480);screen('#broker-close','#close-confirm',{event+13.18});step('exit',2,{event+13.9});putdown({event+14.6});tl.to('#rest-shadow',{{opacity:.42,duration:.63}},{event+15.97});window.__journeyDuration={event+16.6};\n"
  meta={'key':case['key'],'label':case['label'],'watchTitle':case['label'],'watchText':case['why'],'exitTitle':case['title'],'exitStart':event+.3,'readExit':event+9.9,'closeOrder':event+13.18,'mobileWatchTitle':{'initial-stop':'Stop loss','trailing-stop':'Trailing stop','continuation':'Next-day exit','thursday':'Thursday close','spy-eod':'SPY EOD close'}[case['key']],'mobileWatchText':{'initial-stop':'Protective stop hit. An exit alert follows.','trailing-stop':'TP1 and TP2 hit. The trailing stop follows.','continuation':'Next session fails. BCS sends the exit.','thursday':'Thursday window. BCS sends the close.','spy-eod':'Same-day window. Close before expiry.'}[case['key']],'endDay':local(r['closed_at']).strftime('%A, %-d %B')}
  import html
  summary='<div class="static-summary"><h3>'+html.escape(case['label'])+'</h3><p>'+html.escape(contract)+'</p><p>'+html.escape(case['why'])+'</p><p>Recorded close: '+html.escape(stamp(r['closed_at'])+' · '+money(r['exit_price']))+'</p><p>BCS sends the Telegram alert. You submit the close in your trading account. Candles are recorded underlying prices. Account actions are illustrations.</p></div>'
  (dest/(case['key']+'.html')).write_text(template(scene,styles,base+tail,meta,summary,mobile_markup(contract,'Recorded · 5 min','exit-plot')))

"""Port the owner-approved SVG story into a contained homepage component."""
from pathlib import Path
import re,json,copy,xml.etree.ElementTree as ET
from journey_phone_ui import phone_ui
from journey_stories import right_hands, MOBILE_STYLE, mobile_markup, template, build_variants

root=Path(__file__).resolve().parent.parent
dest=root/'assets/animations/signal-journey';dest.mkdir(parents=True,exist_ok=True)
source=(dest/'approved-draft-3.html.source').read_text()
svgtext=re.search(r'<svg\b.*?</svg>',source,re.S).group(0)
svgtext=re.sub(r' data-hf-id="[^"]*"','',svgtext)
for a,b in [('lineargradient','linearGradient'),('radialgradient','radialGradient'),('clippath','clipPath'),('fedropshadow','feDropShadow')]:svgtext=svgtext.replace(a,b)
N='http://www.w3.org/2000/svg';ET.register_namespace('',N)
svg=ET.fromstring(svgtext)
def find(i):return next(e for e in svg.iter() if e.get('id')==i)
for i in ['brand-header','captions','footer']:
 e=find(i);svg.remove(e)
svg.set('viewBox','36 144 1528 670');svg.set('class','desktop-scene');svg.set('aria-hidden','true');svg.attrib.pop('aria-label',None);svg.attrib.pop('role',None)
for e in svg.iter():
 for a in list(e.attrib):
  if a.startswith('data-'):del e.attrib[a]
# Keep axis labels above the target chips, including at the larger mobile type size.
for e in find('plot'):
 if e.tag.endswith('text') and e.get('y')=='166':e.set('y','157')
# Center the exit checklist on the settled BCS/Telegram logo midpoint.
parents={child:parent for parent in svg.iter() for child in parent}
def translate_x(element):
 return float(re.search(r'translate\(([-\d.]+)',element.get('transform','')).group(1))
logo_midpoint=(translate_x(parents[find('origin')])+translate_x(parents[find('telegram')]))/2
exit_panel=find('actions-exit');exit_width=float(next(iter(exit_panel)).get('width'))
exit_position=parents[exit_panel];exit_position.set('class','exit-panel-position')
exit_position.set('transform',f'translate({logo_midpoint-exit_width/2:g} 493)')
right_hands(svg)
styles=re.search(r'<style>(.*?)</style>',source,re.S).group(1)
styles=re.sub(r'\*\{.*?\}html,body\{.*?\}body\{.*?\}#journey\{.*?\}', '',styles,count=1)
# A filter around the phone flattens the vector screen into a bitmap while it
# scales. Keep the screen in the vector pipeline; the separate desk shadow remains.
styles=styles.replace('.device-base{filter:url(#shadow)}','.device-base{filter:none}#photo-screen{text-rendering:geometricPrecision}')
styles+='''
*{box-sizing:border-box}html,body{margin:0;background:#050810;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;overflow-x:clip}
body{width:100%;height:auto}.journey-content{width:100%}.journey-stage{position:relative}.desktop-scene{display:block;width:100%;height:auto;aspect-ratio:1528/670}.mobile-scenes{display:none}
.static-summary{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border-radius:18px}.static-summary h3{margin:0 0 14px;font-size:22px;font-weight:500}.static-summary p,.static-summary li{font-size:15px;line-height:1.7;color:#b8bcc6}.static-summary ol{padding-left:22px;margin-bottom:0}
@media(prefers-reduced-motion:reduce){.journey-content{opacity:1!important}.journey-stage{display:none}.static-summary{display:block;position:static;width:auto;height:auto;overflow:visible;clip-path:none;white-space:normal;padding:20px;border:1px solid #35414c}}
'''
styles+=MOBILE_STYLE
code=source.split('<script>\nwindow.__timelines',1)[1].split('</script>',1)[0]
code='window.__timelines'+code
code=re.sub(r"tl\.from\('#brand-header'.*?;\n",'',code)
code=code.replace("tl.from('#footer',{opacity:0,duration:.6},.6);",'')
code=re.sub(r"tl\.set\('#stage-\d'.*?;",'',code)
# Remove narration transitions; the SVG phone-screen transitions keep their timeline.
code=re.sub(r"crossfade\('#cap-[^;]+;",'',code)
code=re.sub(r"tl\.from\('#cap-0'.*?;",'',code)
code=code.replace("'#grip'","'#grip,#grip-thumb'")
# The left support stays attached. The right index follows a continuous reach/press/retreat.
code=re.sub(r"function pickup\(t\)\{.*?\n\}","""function pickup(t){
 // Reach to the resting phone, establish the grip, then lift together.
 tl.fromTo('#left-approach',{opacity:0,x:-45,y:175,rotation:-5,svgOrigin:'155 295',smoothOrigin:false},{opacity:1,x:0,y:0,rotation:0,duration:.45,ease:'sine.out',immediateRender:false},t);
 tl.set('#grip',{opacity:1},t+.45);tl.set('#left-approach',{opacity:0},t+.45);
 tl.to('#rest-shadow',{opacity:.13,scaleX:.84,transformOrigin:'center',duration:.85,ease:'sine.inOut'},t+.5);
 tl.to('#carried-phone',{x:-81,y:-24,scale:1,rotation:-1.2,duration:1.1,ease:'power3.inOut'},t+.5);
 tl.to('#carried-phone',{rotation:0,duration:.24,ease:'sine.out'},t+1.6);
 tl.fromTo('#tap-hand',{opacity:0,x:170,y:400,rotation:3,svgOrigin:'138 389',smoothOrigin:false},{opacity:1,x:140,y:100,rotation:3,duration:.65,ease:'power2.out',immediateRender:false},t+1.1);
}""",code,flags=re.S)
code=re.sub(r"function putdown\(t\)\{.*?\n\}","""function putdown(t){
 tl.to('#tap-hand',{x:170,y:400,opacity:0,duration:.65,ease:'power2.in'},t-.55);
 tl.to('#carried-phone',{x:30,y:32,scale:.72,rotation:16,duration:1.02,ease:'power3.inOut'},t);
 tl.to('#carried-phone',{y:30,duration:.16,ease:'sine.out'},t+1.02);
 tl.to('#rest-shadow',{opacity:.35,scaleX:1,duration:.8,ease:'sine.inOut'},t+.3);
 // Release only after the phone settles. The hardware and coded screen stay.
 tl.set('#left-approach',{opacity:1,x:0,y:0,rotation:0},t+1.18);
 tl.set('#grip',{opacity:0},t+1.18);
 tl.to('#left-approach',{opacity:0,x:-45,y:200,rotation:-8,duration:.6,ease:'sine.in'},t+1.18);

}""",code,flags=re.S)
code=re.sub(r"function tap\(t,x,y\)\{.*?\n\}","""function tap(t,x,y){
 const p={x:.986*x+.06814*y+10.57,y:-.03374*x+.9817*y+11.84};x=p.x;y=p.y;
 tl.to('#tap-hand',{x:x-138,y:y-389,rotation:0,svgOrigin:'138 389',smoothOrigin:false,duration:.46,ease:'sine.inOut'},t);
 tl.fromTo('#touch',{opacity:.45,scale:.35,x:x-138,y:y-389},{opacity:0,scale:.85,duration:.42,immediateRender:false},t+.48);
 tl.to('#tap-hand',{y:y-389+4,duration:.11,yoyo:true,repeat:1,ease:'sine.inOut'},t+.48);
 tl.to('#tap-hand',{x:140,y:100,rotation:3,duration:.6,ease:'sine.inOut'},t+.75);
}""",code,flags=re.S)
code=code.replace("rotation:-.6,transformOrigin:'50% 50%',duration:.075,repeat:5","rotation:-.35,transformOrigin:'50% 50%',duration:.09,repeat:3")
code=code.replace("opacity:0,duration:.24,ease:'sine.in'","opacity:0,duration:.32,ease:'sine.inOut'").replace("opacity:0,y:7","opacity:0,y:4").replace("},t+.24);}","},t+.1);}")
code=code.replace("tl.set('#carried-phone',{rotation:6,scale:.85,svgOrigin:'155 295'},0);","tl.set('#carried-phone',{x:30,y:30,rotation:16,scale:.72,svgOrigin:'155 295'},0);")
code=code.replace("tl.set('#grip,#grip-thumb',{y:500},0);","tl.set('#grip,#left-approach',{opacity:0},0);")
mobile=mobile_markup()
summary='''<div class="static-summary"><h3>One recorded signal. Every target update.</h3><p>META · $710 Call · 21 Sep 2026</p><ol><li>11:20 AM ET: BCS sends the entry alert to Telegram. You review it and place the trade in your account.</li><li>11:50 AM ET: TP1 reaches $718.86. You receive a Telegram update.</li><li>12:00 PM ET: TP2 reaches $721.29. You receive another update.</li><li>12:20 PM ET: TP3 reaches $725.54. BCS sends the close alert. You submit the close in your account.</li></ol></div>'''
meta={'key':'targets','label':'Target progression','watchTitle':'Target updates','watchText':'TP1 → TP2 → TP3. An alert at each target.','exitTitle':'TP3 reached','exitStart':39.7,'readExit':49.3,'closeOrder':52.58}
target_scene=copy.deepcopy(svg)
r=json.loads((dest/'recorded-trade.json').read_text())['row']
phone_ui(target_scene,r,r.get('exit_reason') or 'TP3 Final Target')
(dest/'index.html').write_text(template(target_scene,styles,code,meta,summary,mobile))
build_variants(dest,svg,styles,code)
print('Built target journey and five recorded exit examples with one mobile player.')

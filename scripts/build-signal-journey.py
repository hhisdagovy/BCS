"""Port the owner-approved SVG story into a contained homepage component."""
from pathlib import Path
import re,xml.etree.ElementTree as ET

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
# Mobile route and detail viewports have different scales. Align the same screen midpoint.
mobile_exit_x=58+765*(logo_midpoint-110)/710-exit_width/2
styles=re.search(r'<style>(.*?)</style>',source,re.S).group(1)
styles=re.sub(r'\*\{.*?\}html,body\{.*?\}body\{.*?\}#journey\{.*?\}', '',styles,count=1)
styles+='''
*{box-sizing:border-box}html,body{margin:0;background:#050810;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;overflow-x:clip}
body{width:100%;height:auto}.journey-content{width:100%}.journey-stage{position:relative}.desktop-scene{display:block;width:100%;height:auto;aspect-ratio:1528/670}.mobile-scenes{display:none}
.static-summary{display:none;padding:20px;border:1px solid #35414c;border-radius:18px}.static-summary h3{margin:0 0 14px;font-size:22px;font-weight:500}.static-summary p,.static-summary li{font-size:15px;line-height:1.7;color:#b8bcc6}.static-summary ol{padding-left:22px;margin-bottom:0}
@media(max-width:767px){.desktop-scene{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}.mobile-scenes{display:flex;flex-direction:column;gap:12px;max-width:430px;margin:0 auto}.mobile-scenes svg{height:auto}.mobile-route{aspect-ratio:710/280;width:100%}.mobile-phone{aspect-ratio:505/645;width:86%;align-self:center}.mobile-details{aspect-ratio:765/315;width:100%}.exit-panel-position{transform:translate(MOBILE_EXIT_Xpx,493px)}
#watch-card .tiny{font-size:22px}#watch-card .card-label{font-size:20px}#chart-hit-one text,#chart-hit-two text,#chart-hit-three text{font-size:22px}}
@media(prefers-reduced-motion:reduce){.journey-content{opacity:1!important}.journey-stage{display:none}.static-summary{display:block}}
'''
styles=styles.replace('MOBILE_EXIT_X',f'{mobile_exit_x:.8f}')
code=source.split('<script>\nwindow.__timelines',1)[1].split('</script>',1)[0]
code='window.__timelines'+code
code=re.sub(r"tl\.from\('#brand-header'.*?;\n",'',code)
code=code.replace("tl.from('#footer',{opacity:0,duration:.6},.6);",'')
code=re.sub(r"tl\.set\('#stage-\d'.*?;",'',code)
# Remove narration transitions; the SVG phone-screen transitions keep their timeline.
code=re.sub(r"crossfade\('#cap-[^;]+;",'',code)
code=re.sub(r"tl\.from\('#cap-0'.*?;",'',code)
mobile='''<div class="mobile-scenes" aria-hidden="true">
<svg class="mobile-route" viewBox="110 190 710 280"><use href="#pipeline"/><use href="#signal-packet" transform="translate(343 317)"/><use href="#tp1-packet" transform="translate(343 317)"/><use href="#tp2-packet" transform="translate(343 317)"/><use href="#exit-packet" transform="translate(343 317)"/></svg>
<svg class="mobile-phone" viewBox="940 170 505 645"><use href="#world"/></svg>
<svg class="mobile-details" viewBox="58 480 765 315"><use href="#world"/></svg>
</div>'''
controls='''
// The parent owns viewport visibility; the frame owns tab pause and its timeline.
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let inView=false;
function reconcile(){
 const play=inView&&!document.hidden&&!reduced.matches;
 if(play)tl.play(tl.time()>=56?0:tl.time());else tl.pause();
}
addEventListener('message',event=>{
 if(event.source!==parent||event.origin!==location.origin||event.data?.type!=='bcs-journey-visibility')return;
 inView=event.data.visible===true;reconcile();
});
document.addEventListener('visibilitychange',reconcile);
reduced.addEventListener('change',()=>{reconcile();reportHeight()});
// A brief fade makes the automatic reset a continuous loop, without a Replay control.
tl.from('#journey-content',{opacity:0,duration:.4,ease:'sine.out'},.1);
tl.to('#journey-content',{opacity:0,duration:.4,ease:'sine.in'},55.6);
tl.eventCallback('onComplete',()=>{if(inView&&!document.hidden&&!reduced.matches)tl.play(0)});
function reportHeight(){parent.postMessage({type:'bcs-journey-height',height:Math.ceil(document.body.getBoundingClientRect().height)},location.origin)}
new ResizeObserver(reportHeight).observe(document.body);
parent.postMessage({type:'bcs-journey-ready'},location.origin);
reconcile();
'''
summary='''<div class="static-summary"><h3>One recorded signal. Every target update.</h3><p>META · $710 Call · 21 Sep 2026</p><ol><li>11:20 AM ET: BCS sends the entry alert to Telegram. You review it and place the trade in your account.</li><li>11:50 AM ET: TP1 reaches $718.86. You receive a Telegram update.</li><li>12:00 PM ET: TP2 reaches $721.29. You receive another update.</li><li>12:20 PM ET: TP3 reaches $725.54. BCS sends the close alert. You submit the close in your account.</li></ol></div>'''
html='<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BCS · From signal to trade</title><script src="gsap.min.js"></script><style>'+styles+'</style></head><body><div class="journey-content" id="journey-content"><div class="journey-stage">'+ET.tostring(svg,encoding='unicode')+mobile+'</div>'+summary+'</div><script>'+code+controls+'</script></body></html>'
(dest/'index.html').write_text(html)
print('Built contained responsive SVG journey from the approved Draft 3.')

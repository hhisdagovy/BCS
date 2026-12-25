// Homepage credibility regression guard (2026-12-12).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const index = read('index.html');
const app = read('assets/js/pages/index-app.js');
const track = read('track-record.html');
const trackApp = read('assets/js/pages/track-record-app.js');
const css = read('assets/css/global.css');
const dd = read('about/due-diligence.html');
let passed = 0, failed = 0;
const ok = (label, cond) => { if (cond) passed++; else { failed++; console.log('  FAIL ' + label); } };

ok('audit section replaced by founder', !index.includes('Closed Signal Audit') && index.includes('Meet the Founder'));
ok('founder photo and facts present', index.includes('Hamza%20H.png') && index.includes('Founder and Architect') && index.includes('<h2>Hamza Hanifi</h2>'));
const contacts = index.match(/<address class="founder-contacts"[\s\S]*?<\/address>/)?.[0] || '';
for (const href of ['https://www.linkedin.com/in/hhisdagovy/', 'https://t.me/hhisdagovy', 'mailto:hamza@bcs.ad']) {
  ok('founder contact matches due diligence ' + href, [contacts, dd].every(html => html.includes(`href="${href}"`)));
}
ok('founder CTAs present', index.includes('href="about/due-diligence"') && index.includes('href="https://calendly.com/bluechipsignals/30min"'));
ok('no pricing or join path added in founder section', !/founder[\s\S]{0,2500}\$1,995|founder[\s\S]{0,2500}Join now/i.test(index));
ok('stats do not start at zero', !/id="num(Hero|PF|WlRatio|Edge)">0</.test(index));
ok('homepage stats paint final values only', !app.includes('animateStatText') && app.includes("setStatText('numEdge'"));
const notes = index.slice(index.indexOf('<ol class="performance-notes"'), index.indexOf('id="footer-placeholder"'));
const page = read('assets/js/pages/index.js');
ok('notes precede the shared footer navigation', page.includes(".ff-inner')?.prepend(performanceNotes)"));
for (let i = 1; i <= 5; i++) {
  ok('footnote link and target ' + i, index.includes(`href="#performance-note-${i}"`) && notes.includes(`id="performance-note-${i}"`));
}
for (const id of ['numHeroScope', 'numPFScope', 'numEdgeScope', 'simExplain']) {
  ok(id + ' appears only in footer notes', notes.includes(`id="${id}"`) && index.split(`id="${id}"`).length === 2);
}
ok('replay stays labeled and links to risk disclosure', index.includes('>Modeled replay<a') && notes.includes('href="disclaimer"'));
ok('edge scope element exists', index.includes('id="numEdgeScope"'));
ok('edge defined as average modeled contract return', index.includes('Average modeled contract return per priced closed signal.'));
ok('numbers reconciliation present', index.includes('Why the counts differ.') && index.includes('latest 50 closed signals'));
ok('simulator explanation present', index.includes('id="simExplain"') && app.includes('largest peak-to-trough fall'));
ok('simulator count reconciles sized vs priced', app.includes("' signals fit.'") && app.includes("blockedExposureCaps"));
ok('recent tape is retired', !index.includes('closed-tape-section') && !app.includes('renderTapeStrip') && !page.includes('.home-tape'));
ok('chart-first ledger heading', index.includes('<h2 class="idx-sim-title">Equity curve <em>simulator.</em></h2>') && !index.includes('sim-metrics'));
for (const ticker of ['GOOGL','CRM','MSFT','TSM','AMD','SPCX']) {
  ok('track filter includes ' + ticker, track.includes(`<option value="${ticker}">`));
}
ok('track filter rebuilt from latest-50 rows', trackApp.includes('populateTickerFilter()') && trackApp.includes('_allRows.slice(0, PAGE_SIZE)'));
ok('track cards show entry date and time', trackApp.includes('formatEntered(r.timestamp)') && trackApp.includes("timeZone: 'America/New_York'") && trackApp.includes("' ET'"));
ok('track cards show closed date and time', trackApp.includes('formatEntered(closedAt, false)') && trackApp.includes('tr-closed-exact'));
ok('per-contract cost shows premium, not dollars', trackApp.includes('fmtEach(modelContractCost / CONTRACT_MULTIPLIER)') && trackApp.includes('? 3 : 2') && !trackApp.includes('modelContractCost.toFixed(0)'));
ok('footer wordmark has clipping headroom', css.includes('/ 9.9)') && css.includes('min-width: 0;'));
ok('due diligence hero muted text brightened', dd.includes('--dd-muted: rgba(255,255,255,0.72)') && dd.includes('--dd-soft: rgba(255,255,255,0.62)'));
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {deskViewAccess,initialDeskView} from '../assets/js/pages/trade-desk-access.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('Single members retain research tabs but no journal or history routes',()=>{
  const access=deskViewAccess(false);
  assert.deepEqual(access.views,['activity','sectors']);
  assert.equal(initialDeskView('',access),'activity');
  for(const tab of ['history','overview','plan','trades','analytics','connections']) assert.equal(initialDeskView(tab,access),null);
  assert.equal(initialDeskView('sectors',access),'sectors');
});
test('Bundle order follows the workspace and no legacy tool route renders a duplicate page',()=>{
  const actual=[...read('trade-desk.html').matchAll(/data-journal-tab="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(actual,deskViewAccess(true).views);
  for(const [file,tab] of [['dark-pool','activity'],['sector-flow','sectors'],['signal-history','history']]){
    const html=read(file+'.html');
    assert.ok(html.includes('data-tab="'+tab+'"'));
    assert.doesNotMatch(html,/nav-placeholder/);
  }
});
test('legacy History redirects keep the ticker scoped to History',()=>{
   let href='';
   const location=new URL('https://bcs.ad/signal-history.html?ticker=NVDA');
   location.replace=value=>{href=value};
   runInNewContext(read('assets/js/trade-desk-redirect.js'),{location,URL,document:{currentScript:{dataset:{tab:'history'}}}});
   assert.equal(href,'https://bcs.ad/trade-desk.html?historyTicker=NVDA#history');
});

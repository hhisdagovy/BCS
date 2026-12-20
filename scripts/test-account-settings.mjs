import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('account.html'), app=read('assets/js/pages/account-app.js'), ui=read('assets/js/pages/account.js');

test('Settings uses the existing account route and retains its authentication boundary',()=>{
  assert.match(html,/bcs-auth-pending/);
  assert.match(app,/redirectToLogin\('login\.html'\)/);
  assert.match(app,/checkPageMaintenance\('account'/);
  assert.match(app,/invokeMember\('fetch_state'\)/);
});
test('All Settings tabs are deep-linkable with one heading each',()=>{
  for(const panel of ['profile','subscription','security','connections']){
    assert.ok(html.includes('href="#'+panel+'"'));
    assert.ok(html.includes('id="panel-'+panel+'"'));
    assert.ok(html.includes('id="account-'+panel+'-title"'));
  }
  assert.match(html,/<svg class="bs-settings-icon"[^>]*aria-hidden="true"[^>]*>/);
  assert.match(ui,/location.hash.slice\(1\)/);
  assert.match(ui,/aria-current/);
});
test('Account forms keep authenticated handlers, a read-only email, and real billing support',()=>{
  for(const id of ['profileForm','profileSaveBtn','avatarFile','avatarRemoveBtn','passwordForm','passwordSaveBtn']) {
    assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
  }
  assert.match(html,/id="email"[^>]*readonly/);
  assert.match(html,/mailto:support@bcs.ad\?subject=Billing%20Inquiry/);
  assert.match(app,/auth\.signInWithPassword\(\{/);
  assert.match(app,/updateUser\(\{ password: newPwd \}\)/);
  assert.match(app,/first_name: firstName/);
  assert.match(app,/storage\.from\(AVATAR_BUCKET\)\.upload/);
  assert.match(ui,/bcs:account-profile-loaded/);
});

test('Photo position is dragged on the preview, with no slider row',()=>{
  assert.ok(!html.includes('avatarPositionWrap'));
  assert.ok(!html.includes('id="avatarPosY"'));
  assert.match(html,/id="avatarPreview" role="slider"[^>]*aria-label="Photo position\. Drag to reposition\."/);
  assert.match(app,/addEventListener\('pointerdown'/);
  assert.match(app,/setPointerCapture/);
  assert.match(app,/schedulePosSave\(y\)/);
});

test('The workspace mounts the canonical Settings controller after its member gate',()=>{
  const dashboard=read('dashboard.html');
  const workspace=read('assets/js/pages/dashboard-history-workspace.mjs');
  const mount=read('assets/js/pages/dashboard-settings-workspace.mjs');
  assert.match(dashboard,/id="dd-settings-workspace"[^>]*hidden/);
  assert.match(workspace,/function showSettings\(\)\s*\{\s*if \(!authReady\) return/);
  assert.match(mount,/fetch\('\/account\.html'/);
  assert.match(mount,/startAccountPage\(content,\{embedded:true\}\)/);
  assert.match(mount,/bindAccountSettings\(content,\{navigate\}\)/);
  assert.match(app,/if \(!embedded\) document\.documentElement\.classList\.remove\('bcs-auth-pending'\)/);
  assert.match(ui,/deactivate\(\)\s*\{[\s\S]*resetSecurity\(\)[\s\S]*hideDeskConnections\(\)/);
});

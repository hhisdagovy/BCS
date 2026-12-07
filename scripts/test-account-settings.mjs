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
test('Profile, Subscription, and Security are deep-linkable with one heading each',()=>{
  for(const panel of ['profile','subscription','security']){
    assert.ok(html.includes('href="#'+panel+'"'));
    assert.ok(html.includes('id="panel-'+panel+'"'));
    assert.ok(html.includes('id="account-'+panel+'-title"'));
  }
  assert.match(html,/<svg class="bs-settings-icon"[^>]*aria-hidden="true"[^>]*>/);
  assert.match(ui,/location.hash.slice\(1\)/);
  assert.match(ui,/aria-current/);
});
test('Account forms keep authenticated handlers, a read-only email, and real billing support',()=>{
  for(const id of ['profileForm','profileSaveBtn','avatarFile','avatarPosY','avatarRemoveBtn','passwordForm','passwordSaveBtn']) {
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

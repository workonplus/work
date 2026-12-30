import test from 'node:test';
import assert from 'node:assert/strict';
import {otherClients, otherConsentRefusal} from '../app/ai-clients-model.mjs';
import {safeConsentRedirect, botClients} from '../app/mcp-read-model.mjs';
const uri = 'http://127.0.0.1:55437/callback/Xr0K-B7IDGHA';
const row = {kind:'general', client_id:'fixture', client_key:'codex', enabled:true, redirect_uri:uri};
const clients = otherClients([row]);
const details = {kind:'ask', clientId:'fixture', redirectUri:uri};
const check = (d, owner=true) => otherConsentRefusal({details:d, owner, client:clients[0]});
test('registered owner and exact Codex callback only', () => {
  assert.equal(check(details), '');
  assert.ok(check(details,false));
  assert.ok(check({...details,clientId:'other'}));
  assert.ok(check({...details,redirectUri:uri+'/'}));
  assert.deepEqual(botClients([{...row,kind:'bot'}]),[]);
  assert.deepEqual(otherClients([{...row,client_key:'other'}]),[]);
  for (const u of [uri+'/',uri.replace('55437','55438'),uri.replace('127.0.0.1','localhost'),uri.replace('127.0.0.1','127.0.0.1.example.org'),uri.replace('127.0.0.1','user@127.0.0.1')]) {
    assert.deepEqual(otherClients([{...row,redirect_uri:u}]),[]);
    assert.equal(safeConsentRedirect(u+'?code=x&state=y',clients),'');
  }
});
test('one state and one result on an enabled connection', () => {
  const ok = uri+'?code=x&state=y';
  assert.equal(safeConsentRedirect(ok,clients),ok);
  assert.equal(safeConsentRedirect(ok,[]),'');
  assert.equal(safeConsentRedirect(ok,otherClients([{...row,enabled:false}])),'');
  for (const tail of ['#fragment','&state=z','&code=y','&error=x']) assert.equal(safeConsentRedirect(ok+tail,clients),'');
  assert.equal(safeConsentRedirect(uri+'?code=x',clients),'');
  const refused = uri+'?error=access_denied&state=y';
  assert.equal(safeConsentRedirect(refused,clients),refused);
});

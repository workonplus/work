import {closeMeetingResult,openMeetingResult} from './helpers/meeting-open.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
import {documentTrashReply} from './helpers/document-trash-server.mjs';
import {noticeText} from './helpers/small-notice.mjs';
import {expandLibraryTree,revealLibraryRow} from './helpers/library-tree.mjs';
import { test, expect } from '@playwright/test';
import {showAllLibraryCategories} from './helpers/library-categories.mjs';
import { readFileSync } from 'node:fs';
import {runInNewContext} from 'node:vm';
import { openRowMenuOn } from './helpers/finger.mjs'; // S73-137: 손가락 기기는 줄 ⋯, 마우스 기기는 그 줄 우클릭(C11)

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const liveSession=()=>({
  access_token:'old-access',refresh_token:'refresh-1',token_type:'bearer',expires_at:Math.floor(Date.now()/1000)+3600
});
const expiredSession=()=>({
  access_token:'expired-access',refresh_token:'refresh-1',token_type:'bearer',expires_at:Math.floor(Date.now()/1000)-10
});

async function loadRuntime(page,session){
  await page.goto(`${appOrigin}/tests/app-e2e/runtime-client-fixture.html`);
  await page.evaluate(s=>window.KPTURuntime.session.write(s),session);
}

test('authenticated API retries once after 401 by refreshing the session',async({page})=>{
  let apiCalls=0,refreshCalls=0,secondAuth='';
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.pathname==='/auth/v1/token'&&url.searchParams.get('grant_type')==='refresh_token'){
      refreshCalls++;
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({access_token:'new-access',refresh_token:'refresh-2',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600})});
    }
    if(url.pathname==='/rest/v1/retry-me'){
      apiCalls++;
      if(apiCalls===1)return route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({message:'JWT expired'})});
      secondAuth=req.headers().authorization||'';
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true})});
    }
    return route.fulfill({status:404,body:'not found'});
  });
  await loadRuntime(page,liveSession());
  const result=await page.evaluate(()=>window.KPTURuntime.api('/rest/v1/retry-me'));
  expect(result).toEqual({ok:true});
  expect(apiCalls).toBe(2);
  expect(refreshCalls).toBe(1);
  expect(secondAuth).toBe('Bearer new-access');
});

test('timeout is isolated as a retryable runtime error',async({page})=>{
  await page.route(`${SB}/rest/v1/slow`,async route=>{
    await new Promise(r=>setTimeout(r,250));
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true})}).catch(()=>{});
  });
  await loadRuntime(page,liveSession());
  const result=await page.evaluate(async()=>{
    const started=performance.now();
    try{await window.KPTURuntime.api('/rest/v1/slow',{timeoutMs:50});return {ok:true,elapsed:performance.now()-started}}
    catch(e){return {ok:false,elapsed:performance.now()-started,name:e.name,code:e.code,status:e.status,retryable:e.retryable,message:e.message}}
  });
  expect(result.ok).toBe(false);
  expect(result.code).toBe('timeout');
  expect(result.retryable).toBe(true);
  expect(result.elapsed).toBeLessThan(200);
});

test('5xx response keeps status and retryability without clearing session',async({page})=>{
  await page.route(`${SB}/rest/v1/fail`,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'temporary outage'})}));
  await loadRuntime(page,liveSession());
  const result=await page.evaluate(async()=>{
    try{await window.KPTURuntime.api('/rest/v1/fail');return {ok:true}}
    catch(e){return {ok:false,code:e.code,status:e.status,retryable:e.retryable,message:e.message,hasSession:!!window.KPTURuntime.session.read()}}
  });
  expect(result).toMatchObject({ok:false,status:503,retryable:true,hasSession:true});
  expect(result.message).toContain('temporary outage');
});

test('transient refresh failure preserves session and reports retryable session error',async({page})=>{
  await page.route(`${SB}/auth/v1/token?grant_type=refresh_token`,route=>route.abort('failed'));
  await loadRuntime(page,expiredSession());
  const result=await page.evaluate(async()=>{
    try{await window.KPTURuntime.api('/rest/v1/anything');return {ok:true}}
    catch(e){return {ok:false,code:e.code,status:e.status,retryable:e.retryable,hasSession:!!window.KPTURuntime.session.read(),message:e.message}}
  });
  expect(result).toMatchObject({ok:false,code:'session_refresh_failed',retryable:true,hasSession:true});
});

test('delayed refresh cannot restore a session cleared by another tab',async({page})=>{
  let releaseRefresh,refreshCalls=0;
  const released=new Promise(resolve=>{releaseRefresh=resolve});
  await page.route(`${SB}/auth/v1/token?grant_type=refresh_token`,async route=>{
    refreshCalls++;
    await released;
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({access_token:'stale-access',refresh_token:'stale-refresh',expires_in:3600})});
  });
  await loadRuntime(page,{...expiredSession(),user:{id:'user-1'}});
  await page.evaluate(()=>{window.__pendingRefresh=window.KPTURuntime.session.refresh()});
  await expect.poll(()=>refreshCalls).toBe(1);
  await page.evaluate(()=>window.KPTURuntime.session.write(null));
  releaseRefresh();
  const result=await page.evaluate(async()=>({refresh:await window.__pendingRefresh,session:window.KPTURuntime.session.read()}));
  expect(result).toEqual({refresh:false,session:null});
});

test('delayed refresh cannot overwrite a different account selected in another tab',async({page})=>{
  let releaseRefresh,refreshCalls=0;
  const released=new Promise(resolve=>{releaseRefresh=resolve});
  await page.route(`${SB}/auth/v1/token?grant_type=refresh_token`,async route=>{
    refreshCalls++;
    await released;
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({access_token:'stale-access',refresh_token:'stale-refresh',expires_in:3600,user:{id:'user-1'}})});
  });
  await loadRuntime(page,{...expiredSession(),user:{id:'user-1'}});
  await page.evaluate(()=>{window.__pendingRefresh=window.KPTURuntime.session.refresh()});
  await expect.poll(()=>refreshCalls).toBe(1);
  const replacement={access_token:'account-b-access',refresh_token:'account-b-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'user-2'}};
  await page.evaluate(value=>window.KPTURuntime.session.write(value),replacement);
  releaseRefresh();
  const result=await page.evaluate(async()=>({refresh:await window.__pendingRefresh,session:window.KPTURuntime.session.read()}));
  expect(result.refresh).toBe(false);
  expect(result.session).toEqual(replacement);
});

test('concurrent identical mutations are single-flight by default',async({page})=>{
  let mutationCalls=0;
  await page.route(`${SB}/rest/v1/app_spaces`,async route=>{
    mutationCalls++;
    await new Promise(r=>setTimeout(r,150));
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{id:'project-1'}])});
  });
  await loadRuntime(page,liveSession());
  const result=await page.evaluate(async()=>{
    const body={workspace_id:'workspace-1',name:'중복 저장 방지'};
    return Promise.all([
      window.KPTURuntime.api('/rest/v1/app_spaces',{method:'POST',body,prefer:'return=representation'}),
      window.KPTURuntime.api('/rest/v1/app_spaces',{method:'POST',body,prefer:'return=representation'})
    ]);
  });
  expect(mutationCalls).toBe(1);
  expect(result).toEqual([[{id:'project-1'}],[{id:'project-1'}]]);
});

test('concurrent authenticated GET requests share one in-flight request but do not become a response cache',async({page})=>{
  let calls=0;
  await page.route(`${SB}/rest/v1/dedupe`,async route=>{
    calls++;
    await new Promise(resolve=>setTimeout(resolve,80));
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({call:calls})});
  });
  await loadRuntime(page,liveSession());
  const first=await page.evaluate(async()=>{
    const [a,b]=await Promise.all([
      window.KPTURuntime.api('/rest/v1/dedupe'),
      window.KPTURuntime.api('/rest/v1/dedupe')
    ]);
    return {a,b};
  });
  expect(calls).toBe(1);
  expect(first.a).toEqual(first.b);
  await page.evaluate(()=>window.KPTURuntime.api('/rest/v1/dedupe'));
  expect(calls).toBe(2);
});

for(const [how,write,after] of [['저장이 끝난 뒤의 읽기는 저장 전에 떠난 읽기에 붙지 않는다',{method:'PATCH',body:{v:1}},2],['저장이 실패로 끝나도 붙지 않는다(서버에 들어갔을 수 있다)',{method:'PATCH',body:{v:1,fail:true}},2],['읽기만 하는 POST(readOnly)는 쓰기로 세지 않아 그대로 붙는다',{method:'POST',body:{},readOnly:true},1]])test(`GET single-flight: ${how}`,async({page})=>{
  let calls=0,value='old',release;const gate=new Promise(resolve=>{release=resolve});
  await page.route(`${SB}/rest/v1/late`,async route=>{const now=value;if(++calls===1)await gate;await route.fulfill({json:{value:now}})});
  await page.route(`${SB}/rest/v1/late?id=eq.1`,route=>{const body=route.request().postDataJSON();if(body.v)value='new';return route.fulfill({status:body.fail?500:200,json:{ok:true}})});
  await loadRuntime(page,liveSession());
  await page.evaluate(()=>{window.__first=window.KPTURuntime.api('/rest/v1/late')});await expect.poll(()=>calls).toBe(1);
  await page.evaluate(options=>window.KPTURuntime.api('/rest/v1/late?id=eq.1',options).catch(()=>{}),write);
  await page.evaluate(()=>{window.__next=window.KPTURuntime.api('/rest/v1/late');window.__same=window.KPTURuntime.api('/rest/v1/late')});
  if(after>1)expect(await page.evaluate(()=>window.__next)).toEqual({value:'new'}); // 앞 읽기는 아직 붙잡혀 있다
  release();expect(await page.evaluate(()=>Promise.all([window.__first,window.__next,window.__same]))).toEqual([{value:'old'},{value:after>1?'new':'old'},{value:after>1?'new':'old'}]);
  expect(calls).toBe(after); // 함께 부른 뒤 읽기 둘은 여전히 하나로 합친다
});

test('GET single-flight and boot context are isolated when the signed-in user changes',async({page})=>{
  let calls=0;
  await page.route(`${SB}/rest/v1/session-scope`,async route=>{
    calls++;
    await new Promise(resolve=>setTimeout(resolve,60));
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({call:calls})});
  });
  await loadRuntime(page,liveSession());
  const result=await page.evaluate(async()=>{
    const rt=window.KPTURuntime;
    rt.context.set({user:rt.session.read().user,membership:{role:'owner'},workspace:{id:'workspace-a'}});
    const first=rt.api('/rest/v1/session-scope');
    rt.session.write({access_token:'access-2',refresh_token:'refresh-2',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'user-2',email:'two@example.org'}});
    const contextAfterSwitch=rt.context.read();
    const second=rt.api('/rest/v1/session-scope');
    await Promise.all([first,second]);
    return {contextAfterSwitch,epoch:rt.session.epoch()};
  });
  expect(result.contextAfterSwitch).toBeNull();
  expect(result.epoch).toBeGreaterThan(0);
  expect(calls).toBe(2);
});

test('library mutations use the shared runtime recovery transport',async()=>{
  const source=readFileSync('app/library-upload.js','utf8');
  const start=source.indexOf('async function luApi('),end=source.indexOf('\nfunction luEsc(',start);
  expect(start).toBeGreaterThanOrEqual(0);expect(end).toBeGreaterThan(start);
  const calls=[],api=runInNewContext(source.slice(start,end)+';luApi',{
    window:{KPTURuntime:{api:(path,options)=>{calls.push({path,options});return 'shared-runtime'}}},
    fetch:()=>{throw new Error('direct fetch bypassed runtime')}
  });
  const body={title:'scope transport'},options={method:'PATCH',body,prefer:'return=representation',expectedSessionEpoch:0,singleFlight:false,refreshSession:false};
  expect(await api('/rest/v1/app_documents?id=eq.fixture',options)).toBe('shared-runtime');
  expect(calls[0].path).toBe('/rest/v1/app_documents?id=eq.fixture');
  expect(calls[0].options).toEqual(options);expect(calls[0].options.body).toBe(body);
  expect(await api('/rest/v1/app_documents')).toBe('shared-runtime');
  expect(calls[1].options).toEqual({method:'GET',body:null,prefer:'',expectedSessionEpoch:null,singleFlight:true,refreshSession:true});
  expect(source).not.toContain("fetch(LU_SB+'/functions/v1/library-files'");
  expect(source).not.toContain("fetch(LU_SB+'/functions/v1/document-actions'");
  expect(source).not.toContain("fetch(LU_SB+'/auth/v1/user'");
});

const ownerSession=(id,{expired=false}={})=>({access_token:'synthetic-'+id,refresh_token:'synthetic-refresh-'+id,expires_at:Math.floor(Date.now()/1000)+(expired?-10:3600),user:{id}});
for(const phase of ['before-ensure','before-401-refresh','during-refresh','before-retry','after-success'])test(`save call context rejects session change ${phase}`,async({page})=>{
 let calls=0,refreshes=0,release;const gate=new Promise(r=>release=r),state={replacement:false,otherRequests:0};
 await page.route(`${SB}/**`,async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/auth/v1/token'){refreshes++;if(phase==='during-refresh')await gate;const id=phase==='before-401-refresh'?'owner-b':'owner-a';return route.fulfill({json:{...ownerSession(id),access_token:'synthetic-refreshed-'+id}});}
  calls++;if(route.request().headers().authorization==='Bearer synthetic-refreshed-owner-b'||route.request().headers().authorization==='Bearer synthetic-owner-b')state.otherRequests++;
  if(calls===1&&['before-401-refresh','after-success'].includes(phase))await gate;
  return route.fulfill({status:calls===1&&!['before-ensure','after-success'].includes(phase)?401:200,json:{ok:true}});
 });
 await loadRuntime(page,ownerSession('owner-a'));
 if(phase==='before-ensure'){
  const result=await page.evaluate(async()=>{const rt=window.KPTURuntime,epoch=rt.session.epoch();rt.session.write({access_token:'synthetic-owner-b',refresh_token:'synthetic-refresh-owner-b',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'owner-b'}});try{await rt.api('/rest/v1/guarded-save',{method:'POST',body:{title:'draft-a'},expectedSessionEpoch:epoch});return {ok:true}}catch(e){return {code:e.code}}});expect(result.code).toBe('session_changed');expect(calls).toBe(0);return;
 }
 if(phase==='before-retry')await page.evaluate(()=>{window.addEventListener('kptu:session-changed',e=>{if(e.detail?.session?.access_token==='synthetic-refreshed-owner-a')window.KPTURuntime.session.write({access_token:'synthetic-owner-b',refresh_token:'synthetic-refresh-owner-b',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'owner-b'}})})});
 await page.evaluate(()=>{const rt=window.KPTURuntime;window.__guardedSave=rt.api('/rest/v1/guarded-save',{method:'POST',body:{title:'draft-a'},expectedSessionEpoch:rt.session.epoch()}).then(()=>({ok:true}),e=>({code:e.code}))});
 if(phase!=='before-retry'){
  await expect.poll(()=>phase==='during-refresh'?refreshes:calls).toBe(1);
  await page.evaluate(s=>window.KPTURuntime.session.write(s),ownerSession('owner-b'));release();
 }
 const result=await page.evaluate(async()=>await window.__guardedSave);console.info('save-context observation',JSON.stringify({phase,calls,refreshes,otherRequests:state.otherRequests,resultCode:result.code||'success'}));expect(result.code).toBe('session_changed');expect(calls).toBe(1);expect(state.otherRequests).toBe(0);
});
test('guarded same-owner 401 refresh retains the normal authenticated retry',async({page})=>{
 let calls=0,refreshes=0;
 await page.route(`${SB}/**`,r=>{if(new URL(r.request().url()).pathname==='/auth/v1/token'){refreshes++;return r.fulfill({json:{...ownerSession('owner-a'),access_token:'synthetic-refreshed-owner-a'}})}calls++;return r.fulfill({status:calls===1?401:200,json:{ok:true}})});
 await loadRuntime(page,ownerSession('owner-a'));const result=await page.evaluate(()=>{const rt=window.KPTURuntime;return rt.api('/rest/v1/guarded-save',{method:'POST',body:{title:'draft-a'},expectedSessionEpoch:rt.session.epoch()})});expect(result).toEqual({ok:true});expect(calls).toBe(2);expect(refreshes).toBe(1);
});
test('guarded save rejects logout and same-owner login as a new session',async({page})=>{
 let calls=0,release;const gate=new Promise(r=>release=r);await page.route(`${SB}/**`,async r=>{if(new URL(r.request().url()).pathname==='/auth/v1/token')return r.fulfill({json:ownerSession('owner-a')});calls++;if(calls===1)await gate;return r.fulfill({status:calls===1?401:200,json:{ok:true}})});await loadRuntime(page,ownerSession('owner-a'));await page.evaluate(()=>{const rt=window.KPTURuntime;window.__guardedSave=rt.api('/rest/v1/guarded-save',{method:'POST',body:{title:'draft-a'},expectedSessionEpoch:rt.session.epoch()}).then(()=>({ok:true}),e=>({code:e.code}))});await expect.poll(()=>calls).toBe(1);await page.evaluate(s=>{window.KPTURuntime.session.write(null);window.KPTURuntime.session.write(s)},ownerSession('owner-a'));release();const result=await page.evaluate(async()=>await window.__guardedSave);expect(result.code).toBe('session_changed');expect(calls).toBe(1);
});
for(const method of ['POST','GET'])test(`guarded ${method} does not join an unguarded flight`,async({page})=>{
 let calls=0,release;const gate=new Promise(r=>release=r);await page.route(`${SB}/rest/v1/context-flight`,async r=>{calls++;await gate;return r.fulfill({json:{ok:true}})});await loadRuntime(page,ownerSession('owner-a'));
 await page.evaluate(method=>{const rt=window.KPTURuntime,o={method,...(method==='POST'?{body:{title:'draft-a'}}:{})};window.__defaultFlight=rt.api('/rest/v1/context-flight',o);window.__guardedFlight=rt.api('/rest/v1/context-flight',{...o,expectedSessionEpoch:rt.session.epoch()})},method);
 try{await expect.poll(()=>calls).toBe(2)}finally{release()}
 await page.evaluate(async()=>await Promise.all([window.__defaultFlight,window.__guardedFlight]));
});

test('guarded identical calls still share one guarded request',async({page})=>{
 let calls=0;await page.route(`${SB}/rest/v1/context-flight`,r=>{calls++;return r.fulfill({json:{ok:true}})});await loadRuntime(page,ownerSession('owner-a'));const result=await page.evaluate(()=>{const rt=window.KPTURuntime,o={method:'POST',body:{title:'draft-a'},expectedSessionEpoch:rt.session.epoch()};return Promise.all([rt.api('/rest/v1/context-flight',o),rt.api('/rest/v1/context-flight',o)])});expect(result).toEqual([{ok:true},{ok:true}]);expect(calls).toBe(1);
});
test('session changes during initial ensure reject before the save dispatch',async({page})=>{
 let writes=0,refreshes=0,release;const gate=new Promise(r=>release=r);await page.route(`${SB}/**`,async r=>{if(new URL(r.request().url()).pathname==='/auth/v1/token'){refreshes++;await gate;return r.fulfill({json:ownerSession('owner-a')})}writes++;return r.fulfill({json:{ok:true}})});await loadRuntime(page,ownerSession('owner-a',{expired:true}));await page.evaluate(()=>{const rt=window.KPTURuntime;window.__guardedSave=rt.api('/rest/v1/context-flight',{method:'POST',body:{title:'draft-a'},expectedSessionEpoch:rt.session.epoch()}).then(()=>({ok:true}),e=>({code:e.code}))});await expect.poll(()=>refreshes).toBe(1);await page.evaluate(s=>window.KPTURuntime.session.write(s),ownerSession('owner-b'));release();const result=await page.evaluate(async()=>await window.__guardedSave);expect(result.code).toBe('session_changed');expect(writes).toBe(0);
});

// Consumer lifecycle probes compose actual runtime/router/a11y/modules and app
// DOM in the existing runtime fixture. Shell Auth bootstrap is excluded because
// its independent identity listener navigates away on B/null snapshots.
const LIB_SESSION_NOTICE='로그인 세션을 확인하지 못했어요. 다시 로그인한 뒤 자료 목록을 먼저 확인해 주세요.';
const appMarkup=readFileSync(new URL('../../app/index.html',import.meta.url),'utf8');
const consumerStates=new WeakMap();
test.afterEach(async({page})=>{const state=consumerStates.get(page);if(state)for(const key of ['checkGate','deleteHoldGate','driveGate'])state[key]?.release()});
const fixtureSession=()=>({...liveSession(),user:{id:'owner'}});
function gate(){let release;const promise=new Promise(resolve=>release=resolve);return {promise,release}}
async function deleteConsumerFixture(page,view,width=390){
  await page.setViewportSize({width,height:900});
  const state={docs:[0,1].map(i=>({id:'doc-'+i,workspace_id:'ws',meeting_id:'meeting-1',title:'자료 '+i,file_name:'file-'+i+'.pdf',tags:[],category:'회의자료'})),deletes:[],docTrash:[],trashRpc:[],driveCalls:0,uploadCalls:0,refreshes:0,checkGate:null,checks:0,driveGate:null,pageErrors:[],oauthRequests:0,oauthNavigations:0};
  consumerStates.set(page,state);
  state.cdp=await page.context().newCDPSession(page);await state.cdp.send('Page.enable');
  state.cdp.on('Page.frameRequestedNavigation',e=>{if(e.url.includes('delete-oauth=1'))state.oauthNavigations++});
  page.on('pageerror',e=>state.pageErrors.push(e.message));
  page.on('request',req=>{if(req.url().includes('library-open-fixture.html?delete-oauth=1'))state.oauthRequests++});
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(path==='/auth/v1/token'){state.refreshes++;return route.fulfill({json:fixtureSession()})}
    if(path==='/rest/v1/app_documents'){
      const id=url.searchParams.get('id')?.replace(/^eq\./,''),mid=url.searchParams.get('meeting_id')?.replace(/^eq\./,'');
      return route.fulfill({json:state.docs.filter(d=>(!id||d.id===id)&&(!mid||(mid==='not.is.null'?d.meeting_id!=null:d.meeting_id===mid)))});
    }
    if(path.endsWith('/rpc/app_trash_list')&&req.postDataJSON()?.p_kind==='document'&&state.checkGate){state.checks++;await state.checkGate.promise}
    if(req.method()==='POST'&&(path.includes('/rpc/app_trash_')||path==='/functions/v1/document-actions')){const reply=await documentTrashReply(state,path,req.postDataJSON());if(reply!==undefined)return route.fulfill({json:reply})}
    if(path==='/rest/v1/app_meetings')return route.fulfill({json:[{id:'meeting-1',workspace_id:'ws',title:'회의',series_name:'회의',transcript_text:'기존 회의 원문',created_by:'owner'}]});
    if(path==='/functions/v1/public-policy-drive'){
      state.driveCalls++;if(state.driveGate)await state.driveGate.promise;
      return route.fulfill({json:{url:`${appOrigin}/tests/app-e2e/library-open-fixture.html?delete-oauth=1`}});
    }
    if(path==='/functions/v1/library-files'&&/^\{"action":"drive-auto"\}$/.test(route.request().postData()||''))return route.fulfill({status:200,json:{ok:true,added:0}}); // S70-73: 자료실을 열 때 자동 등록 부탁 — 올리기가 아님
    if(path==='/functions/v1/library-files'){state.uploadCalls++;return route.fulfill({status:400,json:{error:'invalid_grant'}})}
    if(path==='/functions/v1/google-tasks')return route.fulfill({json:{tasks:[]}});
    return route.fulfill({json:[]});
  });
  await page.route('**/library-open-fixture.html?delete-oauth=1',async route=>{return route.fulfill({contentType:'text/html',body:'<p>Controlled OAuth target</p>'})});
  await loadRuntime(page,fixtureSession());
  await page.evaluate(({markup,view})=>{
    const parsed=new DOMParser().parseFromString(markup,'text/html');document.body.replaceChildren(...parsed.body.childNodes);
    const base=document.createElement('base');base.href='/app/';document.head.prepend(base);
    document.body.className='';document.documentElement.dataset.theme='olive';
    const app=document.querySelector('#appView');app.classList.remove('hidden');app.classList.add('kptu-ui-ready');app.inert=false;
    // S70-54: 자료실 [+]·⋯는 앱 머리 줄(폰)·맨 위 줄(PC) 공용 자리에 산다 — 이 시험 화면에는 껍데기(topbar-actions.js)가 없으므로 그 일(머리 줄 보이기)만 한다.
    const head=document.querySelector('.mobile-shell-header');if(head){head.hidden=false;head.querySelector('[data-mobile-view-name]').textContent=view==='library'?'자료실':'사업 관리'}
    window.KPTURuntime.context.set({user:{id:'owner'},workspace:{id:'ws'},membership:{role:'owner'}});
    history.replaceState({},'',location.pathname+'?view='+view);
    window.__deleteEvents=0;window.addEventListener('kptu:documents-changed',()=>window.__deleteEvents++);
    const api=window.KPTURuntime.api;window.__deleteOptions=[];
    window.__driveOptions=[];
    window.KPTURuntime.api=(path,opts)=>{if(path.endsWith('document-actions'))window.__deleteOptions.push(opts);if(path.endsWith('public-policy-drive'))window.__driveOptions.push(opts);return api(path,opts)};
  },{markup:appMarkup,view});
  for(const name of ['styles','library-upload','filter-chips','meeting-ui'])await page.addStyleTag({url:'/app/'+name+'.css'});
  await page.addScriptTag({url:'/app/accessibility-dialog.js'});await page.addScriptTag({url:'/app/app-router.js'});
  await page.evaluate(async view=>{
    window.KPTURouter.go(view,{updateUrl:false});
    await import('/app/library-upload.js');await window.__KPTU_LIBRARY_UPLOAD_READY__;
    await import('/app/meeting-round-detail.js');await window.__KPTU_MEETING_ROUND_DETAIL_READY__;
    document.querySelector('#meetingList').innerHTML='<article data-mrd-meeting="meeting-1" role="button" tabindex="0">회의</article>';
  },view);
  // UI-바구니거르기: meeting documents list with the rest in the library (no [회의자료만] row).
  if(view!=='library'){await page.locator('[data-mrd-meeting="meeting-1"]').click();await expect(page.locator('#mrdMaterials .mrd-file-row')).toHaveCount(2)}
  else{await showAllLibraryCategories(page);await expandLibraryTree(page)}// UI-PC자료실: 자료실은 기본으로 [회의]가 꺼져 있어 회의자료 분류 자료를 보려면 켠다. LIB-토글트리: 토글을 모두 편다.
  expect(await page.evaluate(()=>({owner:window.KPTURuntime.session.read()?.user?.id,token:!!window.KPTURuntime.session.read()?.access_token,ctx:window.KPTURuntime.context.read()?.workspace?.id,view:window.KPTURouter.current}))).toEqual({owner:'owner',token:true,ctx:'ws',view});
  return state;
}
// 지우기·다시 연결 확인은 공용 작은 확인창(.kptu-ask)이다: 뜨면 글(text + 줄바꿈 + note)을 'confirm'으로 적고 [확인 쪽]을 누른다.
// 결과 안내는 공용 작은 알림(#kptuNotice): 한 줄 글과 설명을 이어 붙여 consumerNotices에 적는다(브라우저 기본 창은 'seen'에 그대로 적힌다).
const consumerNotices=new WeakMap();
async function consumerDialogs(page,{reconnect=false}={}){
  const seen=[],notices=[];consumerNotices.set(page,notices);
  page.on('dialog',async d=>{seen.push({type:d.type(),message:d.message()});await d.accept()});
  await page.exposeFunction('__consumerAsk',(text,note)=>{
    const message=note?`${text}\n${note}`:text;seen.push({type:'confirm',message});
    expect(message).toMatch(reconnect?/자료 등록을 삭제할까요\?|Google Drive 연결이 만료됐습니다/:/자료 등록을 삭제할까요\?/);
  });
  await page.exposeFunction('__consumerNotice',(text,note)=>{notices.push(note?`${text} ${note}`:text)});
  await page.evaluate(()=>{
    new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes){
        if(!(node instanceof Element))continue;
        if(node.matches('.kptu-ask')&&!node.dataset.consumerSeen){
          node.dataset.consumerSeen='1';
          const text=node.querySelector('.kptu-ask-text')?.textContent||'',note=node.querySelector('.kptu-ask-note')?.textContent||'';
          void window.__consumerAsk(text,note).then(()=>node.querySelectorAll('.kptu-ask-actions button')[1]?.click());
        }
        if(node.matches('.kptu-notice-text')){const note=node.parentElement?.querySelector('.kptu-notice-note')?.textContent||'';void window.__consumerNotice(node.textContent||'',note)}
      }
    }).observe(document.body,{childList:true,subtree:true});
  });
  return seen;
}
async function startConsumerDelete(page,view,id='doc-0'){
  if(view==='library'){await openRowMenuOn(page.locator(`[data-lu-document="${id}"]`).first(),'[data-lu-menu]');await page.locator(`[data-lu-delete="${id}"]`).click();return}
  await page.locator(`#mrdMaterials [data-mrd-doc-row="${id}"] .file-line-more > summary`).click(); // FILE-첨부삭제 결정 3: [삭제]는 줄 ⋯ 안
  await page.locator(`[data-mrd-delete-document="${id}"]`).click();
}
const consumerRows=(page,view)=>page.locator(view==='library'?'#documentList [data-lu-document]':'#mrdMaterials .mrd-file-row');
// 다른 탭에서 로그인이 바뀐 모양(저장된 로그인만 바뀌고 이 화면의 자료·작업공간은 그대로).
const changeSession=(page,change)=>page.evaluate(change=>{
  const rt=window.KPTURuntime,key=rt.config.sessionKey,s=rt.session.read();
  const bad=change==='null'?null:change==='empty token'?{...s,access_token:''}:{...s,user:{id:'other-owner'}};
  const write=value=>value?localStorage.setItem(key,JSON.stringify(value)):localStorage.removeItem(key);
  write(bad);
  window.dispatchEvent(new CustomEvent('kptu:session-changed',{detail:{session:bad,epoch:rt.session.epoch()}}));
},change);

// TRASH-자료실자료 ③: 자료 [삭제]는 업무 자료·사업 보고 모두 휴지통 길(library-trash.js) 하나다. 로그인 보호는 그대로 본다:
// 누를 때 로그인이 다르면 요청이 없고, 누른 뒤 서버 확인을 기다리는 사이 로그인이 바뀌면 지우기 요청을 보내지 않는다(누를 때의 로그인 번호로만 보냄).
for(const width of [390,1280])for(const view of ['library','meetings']){
  for(const changed of ['owner','null','empty token'])test(`delete entry refuses a changed session (${changed}) ${view} ${width}`,async({page})=>{
    const state=await deleteConsumerFixture(page,view,width);
    await changeSession(page,changed);
    if(view==='library'){
      await page.evaluate(()=>window.KPTULibrary.render());
      await startConsumerDelete(page,view);
      await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText(LIB_SESSION_NOTICE);
    }else{
      await startConsumerDelete(page,view);
      await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText('로그인 세션을 확인하지 못했어요.');
    }
    expect(state.deletes).toEqual([]);expect(state.docTrash).toEqual([]);expect(state.docs).toHaveLength(2);expect(state.pageErrors).toEqual([]);
  });
  test(`delete is not sent when the session changes while the trash is being checked ${view} ${width}`,async({page})=>{
    const state=await deleteConsumerFixture(page,view,width);state.checkGate=gate();const before=state.checks;
    await startConsumerDelete(page,view);await expect.poll(()=>state.checks).toBeGreaterThan(before);
    await changeSession(page,'owner');state.checkGate.release();state.checkGate=null;
    await page.waitForTimeout(800);
    expect(state.deletes).toEqual([]);expect(state.docTrash).toEqual([]);expect(state.docs).toHaveLength(2);expect(state.pageErrors).toEqual([]);
  });
  test(`delete pressed twice sends one request; undo brings the document back ${view} ${width}`,async({page})=>{
    const state=await deleteConsumerFixture(page,view,width);state.checkGate=gate();
    await startConsumerDelete(page,view);
    if(view==='library')await page.evaluate(()=>window.KPTULibrary.render());
    else await page.evaluate(()=>document.querySelector('[data-mrd-delete-document="doc-0"]').click());
    state.checkGate.release();state.checkGate=null;
    await expect(consumerRows(page,view)).toHaveCount(1);
    await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText('자료를 휴지통으로 옮겼어요.');
    await expect.poll(()=>state.docTrash.map(d=>d.id)).toEqual(['doc-0']);
    expect(state.deletes).toEqual([{action:'delete-many',document_ids:['doc-0']}]);
    await page.locator('[data-undo-notice] [data-undo-action]').click();
    await expect(consumerRows(page,view)).toHaveCount(2);
    expect(state.docTrash).toEqual([]);expect(state.refreshes).toBe(0);expect(state.pageErrors).toEqual([]);
  });
}
for(const width of [390,1280]){
  test(`library upload one argument reconnect keeps its existing navigation contract ${width}`,async({page})=>{
    const state=await deleteConsumerFixture(page,'library',width),seen=await consumerDialogs(page,{reconnect:true});
    await page.locator('#newDocumentBtn').click();
    // The runtime fixture excludes shell modal bindings; compose its actual
    // DOM/a11y dialog activation before exercising the consumer upload flow.
    await page.evaluate(()=>{const modal=document.querySelector('#documentModal');modal.classList.remove('hidden');window.KPTUA11y.dialog.activate(modal,{initialFocus:'#docTitle'})});
    await page.locator('#libraryFileInput').setInputFiles({name:'upload.pdf',mimeType:'application/pdf',buffer:Buffer.from('upload')});
    state.driveGate=gate();await page.locator('#saveDocumentBtn').click();await expect.poll(()=>state.driveCalls).toBe(1);
    expect(await page.evaluate(()=>window.__driveOptions[0])).toMatchObject({expectedSessionEpoch:null,refreshSession:true});
    state.driveGate.release();await page.waitForURL('**/library-open-fixture.html?delete-oauth=1');
    expect(state.uploadCalls).toBe(1);expect(state.deletes).toEqual([]);expect(state.oauthNavigations).toBe(1);expect(state.oauthRequests).toBe(1);
    expect(seen).toEqual([{type:'confirm',message:'Google Drive 연결이 만료됐습니다. 지금 관리자 계정을 다시 연결할까요?\n재연결 후 같은 작업을 다시 실행하면 됩니다.'}]);
  });
}

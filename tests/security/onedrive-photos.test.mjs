import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// JOURNAL-일기원드라이브 1~2단계: 실제 onedrive-photos handler를 지어낸 Supabase와 지어낸 Microsoft Graph로 돌린다. 네트워크 없음.
// 비밀값·토큰·계정은 모두 고정 가짜 글자다.
const {createOneDriveHandler,placeOf}=await import('../../supabase/functions/onedrive-photos/handler.ts');
const {memTables}=await import('./onedrive-fake-db.mjs');
const {insideFolder,folderPathOf,safeDownloadUrl,seoulDay,graphNextLink,scopeAllowed,normalizeScopes,SCOPE}=await import('../../supabase/functions/onedrive-photos/graph.ts');

const WS='a0000000-0000-4000-8000-000000000001',USER='u0000000-0000-4000-8000-000000000001',OTHER='u0000000-0000-4000-8000-000000000002';
const JWT='synthetic-user-jwt',NOW=Date.parse('2026-10-26T03:00:00Z');
const ENV={ONEDRIVE_CLIENT_ID:'synthetic-client-id',ONEDRIVE_CLIENT_SECRET:'synthetic-client-secret-0123456789',ONEDRIVE_REDIRECT_URI:'https://synthetic.example.test/app/onedrive-return.html'};
const REFRESH='synthetic-refresh-token-AAAA',REFRESH2='synthetic-refresh-token-BBBB',ACCESS='synthetic-access-token';

// 연결 표는 운영 권한을 흉내 낸다(workspace_id 고치기·upsert 거절). 색인 표 두 개는 메모리 표(onedrive-fake-db.mjs).
// 이용자 기능 줄이기(이슈 #5071): 이 파일의 시험은 전체 기능(full_app) 작업공간 — 운영자 — 의 동작을 본다. 줄인 작업공간의 거절은 slim-gate-actions.test.mjs.
const FULL_APP=async()=>true;
function fakeAdmin({role='owner',row=null,saveError=false,index={}}={}){
  const mem=memTables(index);
  const state={row,writes:[],mem};
  const conn=()=>{
    const q={filters:[]};
    const api={
      select(c){(state.connReads||=[]).push(c);return api;},eq(k,v){q.filters.push([k,v]);return api;},
      maybeSingle(){return Promise.resolve({data:state.row,error:null});},
      // 운영 DB처럼: service_role에는 workspace_id 고치기 권한이 없어 upsert(ON CONFLICT DO UPDATE SET workspace_id=…)는 항상 42501.
      upsert(v){state.writes.push({op:'upsert',v});return Promise.resolve({error:{code:'42501'}});},
      insert(v){state.writes.push({op:'insert',v});if(saveError==='insert')return Promise.resolve({error:{code:'42501'}});
        if(state.row)return Promise.resolve({error:{code:'23505'}});state.row={...v};return Promise.resolve({error:null});},
      update(v){
        const u={filters:[],or:null,ret:false};
        const run=()=>{
          if('workspace_id' in v)return {error:{code:'42501'}};
          // 색인 진행 칸만 바꾸는 고치기(잠금·진행 저장·색인 비우기)는 연결 저장 기록(writes)과 따로 센다.
          const progressOnly=Object.keys(v).every(k=>['delta_link','next_link','index_done_at','synced_at','index_lock_until'].includes(k));
          if(progressOnly)state.progress=(state.progress||0)+1;else state.writes.push({op:'update',v});
          const connFields='refresh_token' in v||'folder_id' in v;
          if(connFields&&(saveError===true||saveError==='update'))return {error:{code:'42501'}};
          const ok=state.row&&u.filters.every(([k,val])=>k==='workspace_id'?val===WS:state.row[k]===val)
            &&(!u.or||state.row.index_lock_until==null||String(state.row.index_lock_until)<u.or);
          if(ok)Object.assign(state.row,v);
          return {error:null,data:ok?[{...state.row,workspace_id:WS}]:[]};
        };
        const c={eq(k,val){u.filters.push([k,val]);return c;},or(expr){u.or=expr.split('.lt.')[1];return c;},select(){u.ret=true;return c;},
          then(res,rej){return Promise.resolve().then(run).then(r=>u.ret?r:{error:r.error}).then(res,rej);}};
        return c;
      },
      delete(){return {eq(){state.writes.push({op:'delete'});state.row=null;return Promise.resolve({error:null});}};},
    };
    return api;
  };
  const members=()=>{const f={};const api={select(){return api;},eq(k,v){f[k]=v;return api;},
    maybeSingle(){return Promise.resolve({data:f.user_id===USER?{workspace_id:WS,role}:null,error:null});}};return api;};
  return {state,auth:{getUser:async t=>t===JWT?{data:{user:{id:USER}},error:null}:t==='other'?{data:{user:{id:OTHER}},error:null}:{data:{user:null},error:{status:401}}},
    from:t=>t==='app_workspace_members'?members():t==='app_onedrive_connections'?conn():mem.from(t)};
}

// 지어낸 Microsoft: 토큰 주소, Graph, 임시 사진 주소.
// 사진 메뉴 ①: 옮기기(PATCH, $batch 하위 요청)·Web2 휴지통 폴더 만들기(POST children)·찾기(경로 주소)·재생 주소도 흉내 낸다.
// moveReply(id)·deleteReply(id)가 상태 번호(또는 Response)를 주면 그것으로 답한다. trashExists면 만들기가 409(이미 있음)다.
// S69-42: 지금 휴지통 이름은 누구나 '.복둥닷컴 휴지통'. 옛 이름 '.노조+ 휴지통'·'.Web2 휴지통'은 쓸 때 바꾼다.
const TRASH='TRASH!1',TRASH_NAME='.복둥닷컴 휴지통',NOJO_TRASH_NAME='.노조+ 휴지통',OLD_TRASH_NAME='.Web2 휴지통';
function fakeMicrosoft({tokenReply,items={},itemById={},thumb,deleteReply,moveReply,trashExists=false,deltaPages=[[]],deltaChanges=[],deltaReply,batchReply,subReply,patchReply}={}){
  const calls=[];
  const pathOf=id=>itemById[id]?.parentReference?.path&&itemById[id].name?itemById[id].parentReference.path+'/'+itemById[id].name:'/drive/root:/Pictures/Camera';
  const makeTrash=parent=>(itemById[TRASH]={id:TRASH,name:TRASH_NAME,folder:{},parentReference:{id:parent,path:'/drive/root:/Pictures/Camera'}});
  if(trashExists)makeTrash('F1!100');
  const moveOne=(id,body)=>{
    const own=moveReply?.(id);if(own)return {status:own,body:{}};
    const it=itemById[id];if(!it)return {status:404,body:{}};
    const target=body.parentReference.id;
    it.parentReference={id:target,path:target===TRASH?'/drive/root:/Pictures/Camera/'+TRASH_NAME:'/drive/root:/Pictures/Camera'};
    return {status:200,body:{id,name:it.name||id,parentReference:it.parentReference}};
  };
  const fetch=async(url,init={})=>{
    url=String(url);calls.push({url,init});
    if(url.startsWith('https://login.microsoftonline.com/')){
      const form=new URLSearchParams(String(init.body));
      calls[calls.length-1].form=form;
      const r=tokenReply?tokenReply(form):{status:200,body:{access_token:ACCESS,refresh_token:REFRESH2,scope:'Files.ReadWrite User.Read',expires_in:3600}};
      return new Response(JSON.stringify(r.body),{status:r.status});
    }
    if(url.startsWith('https://graph.microsoft.com/v1.0/')){
      assert.equal(init.headers.Authorization,`Bearer ${ACCESS}`);
      if(init.method==='DELETE'){
        const id=decodeURIComponent(url.slice('https://graph.microsoft.com/v1.0/me/drive/items/'.length));
        return deleteReply?deleteReply(id):new Response(null,{status:204});
      }
      // $batch: 하위 요청마다 사진 정보(itemById) 또는 썸네일 목록을 지어 답한다. subReply(req)가 답을 주면 그것을 쓴다.
      if(url==='https://graph.microsoft.com/v1.0/$batch'&&init.method==='POST'){
        if(batchReply){const r=batchReply(JSON.parse(init.body));if(r)return r;}
        const {requests}=JSON.parse(init.body);
        const responses=requests.map(q=>{
          const own=subReply?.(q);if(own)return {id:q.id,...own};
          const t=q.url.match(/^\/me\/drive\/items\/([^/?]+)\/thumbnails\?select=([a-z0-9]+)$/);
          if(t){const id=decodeURIComponent(t[1]);return itemById[id]?{id:q.id,status:200,body:{value:[{id:'0',[t[2]]:{url:'https://thumbs.synthetic.example.test/u/'+id+'/'+t[2]}}]}}:{id:q.id,status:404,body:{}};}
          const one=q.url.match(/^\/me\/drive\/items\/([^/?]+)\?\$select=id,(?:name,)?(?:size,)?file,folder,parentReference(?:,image,video,photo,fileSystemInfo)?$/);
          if(one&&q.method==='GET'){const id=decodeURIComponent(one[1]);return itemById[id]?{id:q.id,status:200,body:itemById[id]}:{id:q.id,status:404,body:{}};}
          const mv=q.url.match(/^\/me\/drive\/items\/([^/?]+)\?@microsoft\.graph\.conflictBehavior=rename$/);
          if(mv&&q.method==='PATCH'){assert.equal(q.headers['Content-Type'],'application/json');return {id:q.id,...moveOne(decodeURIComponent(mv[1]),q.body)};}
          const del=q.url.match(/^\/me\/drive\/items\/([^/?]+)$/);
          if(del&&q.method==='DELETE'){const id=decodeURIComponent(del[1]);const st=deleteReply?deleteReply(id):204;const status=typeof st==='number'?st:st.status;
            if(status===204)delete itemById[id];return {id:q.id,status,body:{}};}
          return {id:q.id,status:400,body:{}};
        }).reverse();
        return new Response(JSON.stringify({responses}),{headers:{'content-type':'application/json'}});
      }
      const path=decodeURIComponent(url.slice('https://graph.microsoft.com/v1.0'.length).split('?')[0]);
      const thumbMatch=path.match(/^\/me\/drive\/items\/([^/]+)\/thumbnails\/0\/([^/]+)\/content$/);
      if(thumbMatch){return thumb?thumb(thumbMatch):new Response(null,{status:302,headers:{location:'https://thumbs.synthetic.example.test/t/abc'}});}
      const delta=path.match(/^\/me\/drive\/items\/([^/]+)\/delta$/);
      if(delta){
        const u=new URL(url),tok=u.searchParams.get('token');
        if(deltaReply){const r=deltaReply(tok,delta[1]);if(r)return r;}
        const base='https://graph.microsoft.com/v1.0/me/drive/items/'+encodeURIComponent(delta[1])+'/delta?token=';
        if(tok==='latest')return new Response(JSON.stringify({value:deltaChanges,'@odata.deltaLink':base+'latest'}));
        const i=tok===null?0:Number(tok);
        return new Response(JSON.stringify({value:deltaPages[i]||[],...(i<deltaPages.length-1?{'@odata.nextLink':base+(i+1)}:{'@odata.deltaLink':base+'latest'})}));
      }
      const kids=path.match(/^\/me\/drive\/(?:root|items\/([^/]+))\/children$/);
      if(kids&&init.method!=='POST'){const key=kids[1]||'root';const page=items[key];if(!page)return new Response('{}',{status:404});
        const u=new URL(url);if(u.searchParams.get('page')==='2')return new Response(JSON.stringify({value:page.second||[]}));
        return new Response(JSON.stringify({value:page.first||page,...(page.second?{'@odata.nextLink':'https://graph.microsoft.com/v1.0'+path+'?page=2'}:{})}));}
      const kidsPost=path.match(/^\/me\/drive\/items\/([^/]+)\/children$/);
      if(kidsPost&&init.method==='POST'){
        const b=JSON.parse(init.body);assert.equal(b['@microsoft.graph.conflictBehavior'],'fail');
        // 사진 메뉴 ②: 휴지통 말고 새 폴더도 만든다(같은 부모 안 같은 이름이면 409).
        if(b.name!==TRASH_NAME){
          const parent=decodeURIComponent(kidsPost[1]);
          if(Object.values(itemById).some(x=>x.folder&&x.parentReference?.id===parent&&x.name===b.name))return new Response('{}',{status:409});
          const id='NEW!'+(Object.keys(itemById).length+1);
          itemById[id]={id,name:b.name,folder:{},parentReference:{id:parent,path:pathOf(parent)}};
          return new Response(JSON.stringify(itemById[id]),{status:201});
        }
        if(itemById[TRASH])return new Response('{}',{status:409});
        return new Response(JSON.stringify(makeTrash(kidsPost[1])),{status:201});
      }
      const byPath=path.match(/^\/me\/drive\/items\/([^/:]+):\/(.+):$/);
      if(byPath){return itemById[TRASH]&&byPath[2]===itemById[TRASH].name?new Response(JSON.stringify(itemById[TRASH])):new Response('{}',{status:404});}
      // PHOTO-폴더스위치: 원드라이브 루트(전체 보기).
      if(path==='/me/drive/root')return new Response(JSON.stringify({id:'ROOT!1',name:'root',folder:{}}));
      const one=path.match(/^\/me\/drive\/items\/([^/]+)$/);
      if(one&&init.method==='PATCH'){
        // 사진 메뉴 ②: 폴더 이름 바꾸기·옮기기(덮어쓰지 않음 = conflictBehavior fail). patchReply(id,body)가 상태를 주면 그것으로.
        assert.equal(new URL(url).searchParams.get('@microsoft.graph.conflictBehavior'),'fail');
        const id=one[1],b=JSON.parse(init.body),it=itemById[id];
        const own=patchReply?.(id,b);if(own)return new Response('{}',{status:own});
        if(!it)return new Response('{}',{status:404});
        if(b.name)it.name=b.name;
        if(b.parentReference)it.parentReference={id:b.parentReference.id,path:pathOf(b.parentReference.id)};
        return new Response(JSON.stringify(it));
      }
      if(one&&itemById[one[1]]){
        const it={...itemById[one[1]]};
        if(new URL(url).searchParams.get('$select')?.includes('@microsoft.graph.downloadUrl'))it['@microsoft.graph.downloadUrl']='https://media.synthetic.example.test/d/'+one[1];
        return new Response(JSON.stringify(it));
      }
      return new Response('{}',{status:404});
    }
    if(url.startsWith('https://thumbs.synthetic.example.test/')){
      assert.equal(init.headers?.Authorization,undefined,'token must not go to the temporary address');
      return new Response(new Uint8Array([0xff,0xd8,0xff,1,2,3]),{headers:{'content-type':'image/jpeg'}});
    }
    throw new Error('unexpected fetch '+url);
  };
  return {fetch,calls};
}

const connected={refresh_token:REFRESH,scope:'files.readwrite user.read',folder_id:'F1!100',folder_name:'카메라',folder_path:'/drive/root:/Pictures/Camera',connected_at:'2026-10-20T00:00:00Z'};
const FIX0='2000-01-01T00:00:00Z';
// takenFixAt: 찍은 시각 고침 기준(운영 값은 graph.ts TAKEN_FIX_AT). 다른 시험은 옛 색인 다시 받기와 상관없게 아주 이른 값으로 둔다.
const make=({admin=fakeAdmin({row:{...connected}}),ms=fakeMicrosoft(),env=ENV,now=()=>NOW,takenFixAt=FIX0}={})=>({
  admin,ms,handler:createOneDriveHandler(admin,{fullApp:FULL_APP,env:n=>env[n],fetch:ms.fetch,now,log:()=>{},takenFixAt}),
});
const post=(handler,body,{jwt=JWT,type='application/json',method='POST'}={})=>handler(new Request('https://synthetic.test/functions/v1/onedrive-photos',{
  method,headers:{...(jwt?{Authorization:`Bearer ${jwt}`}:{}),...(type?{'Content-Type':type}:{})},...(method==='POST'?{body:typeof body==='string'?body:JSON.stringify(body)}:{})}));
const read=async r=>JSON.parse(await r.text());

test('login, owner and request shape are checked before anything else',async()=>{
  const {handler,ms}=make();
  assert.equal((await handler(new Request('https://x.test',{method:'OPTIONS'}))).status,200);
  assert.equal((await post(handler,{action:'status'},{jwt:null})).status,401);
  assert.equal((await post(handler,{action:'status'},{jwt:'bad'})).status,401);
  assert.equal((await post(handler,{action:'status'},{jwt:'other'})).status,403);
  assert.equal((await post(handler,null,{method:'GET'})).status,405);
  assert.equal((await post(handler,{action:'status'},{type:'text/plain'})).status,415);
  assert.equal((await post(handler,'{not json')).status,400);
  assert.equal((await post(handler,{action:'nope'})).status,400);
  assert.equal((await post(handler,{action:'__proto__'})).status,400);
  assert.equal((await post(handler,{action:'status',pad:'x'.repeat(17000)})).status,413);
  assert.equal(ms.calls.length,0);
  const viewer=make({admin:fakeAdmin({role:'viewer'})});
  assert.equal((await post(viewer.handler,{action:'status'})).status,403);
});

test('without secrets the function stops safely: status says not configured, every other action is 424, no network',async()=>{
  const {handler,ms,admin}=make({env:{}, admin:fakeAdmin()});
  assert.deepEqual(await read(await post(handler,{action:'status'})),{configured:false,connected:false,folder:null});
  for(const body of [{action:'auth-start'},{action:'auth-finish',code:'12345678',state:'a.b'}]){
    const r=await post(handler,body);assert.equal(r.status,424);assert.deepEqual(await read(r),{error:'onedrive_not_configured'});
  }
  // 짧은 비밀값·http 주소도 '준비 안 됨'
  const weak=make({env:{...ENV,ONEDRIVE_CLIENT_SECRET:'short'}});
  assert.equal((await read(await post(weak.handler,{action:'status'}))).configured,false);
  const insecure=make({env:{...ENV,ONEDRIVE_REDIRECT_URI:'http://x.test/cb'}});
  assert.equal((await read(await post(insecure.handler,{action:'status'}))).configured,false);
  assert.equal(ms.calls.length,0);assert.equal(admin.state.writes.length,0);
});

test('status when configured: connected flag and folder name only, never the token',async()=>{
  const none=make({admin:fakeAdmin()});
  assert.deepEqual(await read(await post(none.handler,{action:'status'})),{configured:true,connected:false,folder:null,whole:false,connected_at:null,can_delete:false});
  const ok=make();const text=await (await post(ok.handler,{action:'status'})).text();
  assert.deepEqual(JSON.parse(text),{configured:true,connected:true,folder:{name:'카메라'},whole:false,connected_at:'2026-10-20T00:00:00Z',can_delete:true});
  assert.ok(!text.includes(REFRESH));
});

test('auth-start builds a sign-in address for exactly the files read/write scope with a signed, expiring state',async()=>{
  const {handler}=make({admin:fakeAdmin()});
  const {url}=await read(await post(handler,{action:'auth-start'}));
  const u=new URL(url);
  assert.equal(u.origin+u.pathname,'https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
  assert.equal(u.searchParams.get('scope'),'Files.ReadWrite offline_access User.Read');assert.equal(SCOPE,'Files.ReadWrite offline_access User.Read');
  assert.equal(u.searchParams.get('redirect_uri'),ENV.ONEDRIVE_REDIRECT_URI);
  assert.equal(u.searchParams.get('client_id'),ENV.ONEDRIVE_CLIENT_ID);
  assert.ok(!url.includes(ENV.ONEDRIVE_CLIENT_SECRET));assert.ok(!/\.All|AppFolder|Selected/i.test(url));
  const state=u.searchParams.get('state');assert.match(state,/^[\w-]+\.[\w-]+$/);
});

async function startState(handler){const {url}=await read(await post(handler,{action:'auth-start'}));return new URL(url).searchParams.get('state');}

test('auth-finish: exchanges the code on the server, stores the refresh token, answers without it',async()=>{
  const ctx=make({admin:fakeAdmin({row:{...connected}})});const state=await startState(ctx.handler);
  const r=await post(ctx.handler,{action:'auth-finish',code:'synthetic-code-123',state});
  const text=await r.text();assert.equal(r.status,200);assert.deepEqual(JSON.parse(text),{connected:true});
  assert.ok(!text.includes(REFRESH2)&&!text.includes(ACCESS));
  const call=ctx.ms.calls.find(c=>c.form);assert.equal(call.form.get('grant_type'),'authorization_code');
  assert.equal(call.form.get('client_secret'),ENV.ONEDRIVE_CLIENT_SECRET);assert.equal(call.form.get('code'),'synthetic-code-123');
  // 이미 연결 행이 있으면: 넣기(23505) → 허용된 칸만 고치기. upsert는 쓰지 않는다.
  assert.deepEqual(ctx.admin.state.writes.map(w=>w.op),['insert','update']);
  const saved=ctx.admin.state.writes.at(-1);assert.ok(!('workspace_id' in saved.v),'workspace_id is never in the update');
  assert.equal(saved.v.refresh_token,REFRESH2);assert.equal(ctx.admin.state.row.refresh_token,REFRESH2);
  assert.equal(saved.v.folder_id,null,'reconnect clears the folder');assert.equal(ctx.admin.state.row.folder_path,null);assert.equal(saved.v.scope,'files.readwrite user.read');
});

test('auth-finish first connection: plain insert with workspace_id, no upsert; save failures log the stage and DB code only',async()=>{
  const logs=[];const admin=fakeAdmin();const ms=fakeMicrosoft();
  const handler=createOneDriveHandler(admin,{fullApp:FULL_APP,env:n=>ENV[n],takenFixAt:FIX0,fetch:ms.fetch,now:()=>NOW,log:c=>logs.push(c)});
  const r=await post(handler,{action:'auth-finish',code:'synthetic-code-123',state:await startState(handler)});
  assert.equal(r.status,200);assert.deepEqual(admin.state.writes.map(w=>w.op),['insert']);
  assert.equal(admin.state.writes[0].v.workspace_id,WS);assert.equal(admin.state.row.refresh_token,REFRESH2);
  assert.deepEqual(logs,[]);
  // 다음 status는 연결됨
  assert.equal((await read(await post(handler,{action:'status'}))).connected,true);
  for(const [saveError,row,code] of [['insert',null,'onedrive_save_failed:insert:42501'],['update',{...connected},'onedrive_save_failed:update:42501']]){
    const logs2=[];const a=fakeAdmin({row,saveError});const m=fakeMicrosoft();
    const h=createOneDriveHandler(a,{fullApp:FULL_APP,env:n=>ENV[n],takenFixAt:FIX0,fetch:m.fetch,now:()=>NOW,log:c=>logs2.push(c)});
    const res=await post(h,{action:'auth-finish',code:'synthetic-code-123',state:await startState(h)});
    assert.equal(res.status,503);assert.deepEqual(await read(res),{error:'onedrive_unavailable'});
    assert.deepEqual(logs2,[code]);
    for(const l of logs2)for(const secret of [REFRESH2,ACCESS,ENV.ONEDRIVE_CLIENT_SECRET,'synthetic-code-123'])assert.ok(!l.includes(secret));
  }
  // Microsoft가 갱신 토큰을 안 주거나 거절하면 그 단계 이름을 남긴다(설명문은 남기지 않음).
  for(const [reply,status,code] of [
    [{status:200,body:{access_token:ACCESS,scope:'Files.ReadWrite User.Read'}},502,'onedrive_refresh_token_missing'],
    [{status:401,body:{error:'invalid_client',error_description:'synthetic secret-ish text'}},424,'onedrive_token_rejected:401:invalid_client'],
    [{status:500,body:{error:'server_error'}},503,'onedrive_token_rejected:500:server_error'],
  ]){
    const logs3=[];const a=fakeAdmin();const m=fakeMicrosoft({tokenReply:()=>reply});
    const h=createOneDriveHandler(a,{fullApp:FULL_APP,env:n=>ENV[n],takenFixAt:FIX0,fetch:m.fetch,now:()=>NOW,log:c=>logs3.push(c)});
    const res=await post(h,{action:'auth-finish',code:'synthetic-code-123',state:await startState(h)});
    assert.equal(res.status,status,code);assert.deepEqual(logs3,[code]);assert.equal(a.state.writes.length,0);
  }
});

test('auth-finish rejects forged, other-user, expired and replayed-shape states without calling Microsoft',async()=>{
  const ctx=make({admin:fakeAdmin()});const state=await startState(ctx.handler);
  const [body,mac]=state.split('.');
  const forged=Buffer.from(JSON.stringify({u:USER,w:WS,e:NOW+999999,n:'x'})).toString('base64url')+'.'+mac;
  for(const bad of [forged,state+'x','a.b','nodot',body,42,null,state+'.extra']){
    const r=await post(ctx.handler,{action:'auth-finish',code:'synthetic-code-123',state:bad});assert.equal(r.status,400,String(bad));
  }
  const late=createOneDriveHandler(ctx.admin,{fullApp:FULL_APP,env:n=>ENV[n],takenFixAt:FIX0,fetch:ctx.ms.fetch,now:()=>NOW+11*60*1000,log:()=>{}});
  assert.equal((await post(late,{action:'auth-finish',code:'synthetic-code-123',state})).status,400);
  // 같은 서명이어도 다른 사용자 이름으로는 못 쓴다: 다른 사용자가 만든 상태를 이 사용자가 내면 거절
  const otherAdmin=fakeAdmin();const otherUser=createOneDriveHandler({...otherAdmin,from:t=>t==='app_workspace_members'?{select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{workspace_id:WS,role:'owner'},error:null})}:otherAdmin.from(t)},{env:n=>ENV[n],takenFixAt:FIX0,fetch:ctx.ms.fetch,now:()=>NOW,log:()=>{}});
  assert.equal((await post(otherUser,{action:'auth-finish',code:'synthetic-code-123',state},{jwt:'other'})).status,400);
  assert.equal((await post(ctx.handler,{action:'auth-finish',code:'x',state})).status,400);
  assert.equal(ctx.ms.calls.length,0);assert.equal(ctx.admin.state.writes.length,0);
});

test('auth-finish refuses wide permissions (.All, AppFolder, Selected) and a missing ReadWrite, and stores nothing',async()=>{
  for(const scope of ['Files.ReadWrite.All offline_access','Files.ReadWrite Files.Read.All','Files.ReadWrite.AppFolder','Files.ReadWrite.Selected User.Read','Files.Read offline_access','User.Read','Files.Read.All','Files.ReadWrite Sites.ReadWrite.All']){
    const ctx=make({admin:fakeAdmin(),ms:fakeMicrosoft({tokenReply:()=>({status:200,body:{access_token:ACCESS,refresh_token:REFRESH2,scope,expires_in:3600}})})});
    const state=await startState(ctx.handler);
    const r=await post(ctx.handler,{action:'auth-finish',code:'synthetic-code-123',state});
    assert.equal(r.status,400,scope);assert.deepEqual(await read(r),{error:'onedrive_scope_invalid'});assert.equal(ctx.admin.state.writes.length,0);
  }
  // 마이크로소프트가 주소 접두사를 붙여 돌려줘도 같은 판정
  const prefixed=make({admin:fakeAdmin(),ms:fakeMicrosoft({tokenReply:()=>({status:200,body:{access_token:ACCESS,refresh_token:REFRESH2,scope:'https://graph.microsoft.com/Files.ReadWrite https://graph.microsoft.com/User.Read',expires_in:3600}})})});
  const ok=await post(prefixed.handler,{action:'auth-finish',code:'synthetic-code-123',state:await startState(prefixed.handler)});
  assert.equal(ok.status,200);assert.equal(prefixed.admin.state.writes.at(-1).v.scope,'files.readwrite user.read');
  const rejected=make({admin:fakeAdmin(),ms:fakeMicrosoft({tokenReply:()=>({status:400,body:{error:'invalid_grant'}})})});
  const state=await startState(rejected.handler);
  assert.equal((await post(rejected.handler,{action:'auth-finish',code:'synthetic-code-123',state})).status,424);
});

test('folder list: sub-folders only, sorted; folder-set refuses non-folders, the drive root and other ids',async()=>{
  const ms=fakeMicrosoft({items:{root:{first:[{id:'F2',name:'문서',folder:{}},{id:'P1',name:'a.jpg',file:{mimeType:'image/jpeg'}},{id:'F1!100',name:'가사진',folder:{}}]}},
    itemById:{'F1!100':{id:'F1!100',name:'카메라',folder:{},parentReference:{path:'/drive/root:/Pictures'}},ROOT:{id:'ROOT',name:'root',folder:{},parentReference:{}},P1:{id:'P1',name:'a.jpg',file:{},parentReference:{path:'/drive/root:'}}}});
  const ctx=make({admin:fakeAdmin({row:{...connected,folder_id:null,folder_name:null,folder_path:null}}),ms});
  assert.deepEqual((await read(await post(ctx.handler,{action:'folders'}))).folders,[{id:'F1!100',name:'가사진'},{id:'F2',name:'문서'}]);
  assert.equal((await post(ctx.handler,{action:'folders',parent_id:'../x'})).status,400);
  for(const id of ['P1','ROOT','../../etc','']){assert.ok([400,404].includes((await post(ctx.handler,{action:'folder-set',folder_id:id})).status),id);}
  assert.equal((await post(ctx.handler,{action:'folder-set',folder_id:'F1!100'})).status,200);
  const patch=ctx.admin.state.writes.at(-1).v;assert.equal(patch.folder_path,'/drive/root:/Pictures/카메라');assert.equal(patch.folder_id,'F1!100');
  const none=make({admin:fakeAdmin()});assert.equal((await post(none.handler,{action:'folders'})).status,424);
});

test('photos: read from the server index, grouped by Seoul day, photos only (videos indexed but not in the diary), sub-folders included, month checked',async()=>{
  const top={id:'F1!100',name:'카메라',folder:{},parentReference:{id:'ROOT!1'}};
  const ms=fakeMicrosoft({deltaPages:[[top,
      {id:'A1',name:'a.jpg',file:{mimeType:'image/jpeg'},photo:{takenDateTime:'2026-10-13T00:30:00Z'},parentReference:{id:'F1!100'}}, // 카메라 벽시계 서울 10-13 00:30(UTC로는 10-12)
      {id:'A2',name:'b.heic',file:{mimeType:'image/heic'},photo:{takenDateTime:'2026-10-13T01:00:00Z'},location:{latitude:37.529712345,longitude:126.964987654},parentReference:{id:'F1!100'}},
      {id:'A3',name:'c.mp4',file:{mimeType:'video/mp4'},photo:{takenDateTime:'2026-10-13T01:00:00Z'},parentReference:{id:'F1!100'}},
      {id:'A4',name:'d.jpg',file:{mimeType:'image/jpeg'},photo:{takenDateTime:'2026-10-01T05:00:00Z'},parentReference:{id:'F1!100'}}, // 카메라 벽시계 서울 10-01 05:00(UTC로는 09-30)
      {id:'A5',name:'e.jpg',file:{mimeType:'image/jpeg'},fileSystemInfo:{createdDateTime:'2026-10-20T00:00:00Z'},parentReference:{id:'F1!100'}},
      {id:'A6',name:'f.jpg',file:{mimeType:'image/jpeg'},photo:{takenDateTime:'2026-11-01T00:00:00Z'},parentReference:{id:'F1!100'}},
      {id:'SUB',name:'하위',folder:{},parentReference:{id:'F1!100'}}],
    [{id:'A7',name:'g.png',file:{mimeType:'image/png'},photo:{takenDateTime:'2026-10-13T02:00:00Z'},parentReference:{id:'F1!100'}},{id:'bad id!!/',name:'x',file:{mimeType:'image/png'},parentReference:{id:'F1!100'}},
     {id:'B1',name:'h.jpg',file:{mimeType:'image/jpeg'},photo:{takenDateTime:'2026-10-13T03:00:00Z'},parentReference:{id:'SUB'}}]]});
  const ctx=make({ms});
  const out=await read(await post(ctx.handler,{action:'photos',month:'2026-10'}));
  assert.equal(out.indexing,false);
  assert.deepEqual(Object.keys(out.days).sort(),['2026-10-01','2026-10-13','2026-10-20']);
  assert.deepEqual(out.days['2026-10-13'].map(p=>p.id),['A1','A2','A7','B1']);
  assert.equal(out.days['2026-10-20'][0].approx,true);assert.equal(out.days['2026-10-13'][0].approx,false);assert.equal(out.truncated,false);
  // S48-58: 찍은 곳이 있는 사진만 lat·lon(소수 다섯째 자리)을 함께 준다. 없는 사진에는 칸 자체가 없다.
  assert.deepEqual([out.days['2026-10-13'][1].lat,out.days['2026-10-13'][1].lon],[37.52971,126.96499]);
  assert.equal('lat' in out.days['2026-10-13'][0],false);assert.equal('lon' in out.days['2026-10-13'][0],false);
  // 저장한 것은 목록 정보뿐: 사진 표 칸은 정해진 것만
  for(const r of ctx.admin.state.mem.tables.app_onedrive_photos)assert.deepEqual(Object.keys(r).sort(),['approx','duration_ms','enabled','height','item_id','kind','lat','lon','mime','name','orig_parent_id','parent_id',
    'screenshot','sha1','size_bytes','taken_at','taken_day','trashed_at','updated_at','uploaded_at','width','workspace_id'].filter(k=>k!=='enabled'||'enabled' in r).sort());
  // 동영상(A3)도 색인하지만 일기 날짜 화면(photos)에는 사진만 나온다.
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.find(r=>r.item_id==='A3').kind,'video');
  for(const month of ['2026-13','2026-1','x',null,'2026-10-01'])assert.equal((await post(ctx.handler,{action:'photos',month})).status,400,String(month));
  assert.equal((await post(make({admin:fakeAdmin({row:{...connected,folder_id:null,folder_path:null}})}).handler,{action:'photos',month:'2026-10'})).status,424);
});

test('photo: only inside the chosen folder, thumbnail fetched server side without the token, size limited',async()=>{
  const inFolder={id:'A1',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera/2026'}};
  const ms=fakeMicrosoft({itemById:{A1:inFolder,OUT:{id:'OUT',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera2'}},
    VID:{id:'VID',file:{mimeType:'video/mp4'},parentReference:{path:'/drive/root:/Pictures/Camera'}},DIR:{id:'DIR',folder:{},parentReference:{path:'/drive/root:/Pictures/Camera'}}}});
  const ctx=make({ms});
  const r=await post(ctx.handler,{action:'photo',id:'A1',size:'large'});
  assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/jpeg');assert.equal(r.headers.get('cache-control'),'private, max-age=3600');
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[0xff,0xd8,0xff,1,2,3]);
  assert.ok(ms.calls.some(c=>c.url.includes('/thumbnails/0/c1600x1600/content')));
  assert.equal((await post(ctx.handler,{action:'photo',id:'OUT'})).status,403);
  for(const id of ['DIR','MISSING'])assert.equal((await post(ctx.handler,{action:'photo',id})).status,404,id);
  assert.equal((await post(ctx.handler,{action:'photo',id:'VID'})).status,200,'a video inside the folder has a thumbnail too');
  for(const body of [{id:'../x'},{id:'A1',size:'huge'},{id:'A1',size:'__proto__'},{}])assert.equal((await post(ctx.handler,{action:'photo',...body})).status,400);
  assert.equal((await post(make({admin:fakeAdmin()}).handler,{action:'photo',id:'A1'})).status,424);
  // 임시 주소가 내부 주소·http면 받지 않는다
  for(const location of ['http://thumbs.synthetic.example.test/t','https://127.0.0.1/t','https://localhost/t','/relative']){
    const bad=make({ms:fakeMicrosoft({itemById:{A1:inFolder},thumb:()=>new Response(null,{status:302,headers:{location}})})});
    assert.equal((await post(bad.handler,{action:'photo',id:'A1'})).status,502,location);
  }
  const notImage=make({ms:fakeMicrosoft({itemById:{A1:inFolder},thumb:()=>new Response('<html>',{headers:{'content-type':'text/html'}})})});
  assert.equal((await post(notImage.handler,{action:'photo',id:'A1'})).status,502);
});

test('photo-urls: many photos in one $batch, only photos and videos inside the chosen folder get an address, no token in the reply',async()=>{
  const inside=id=>({id,file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera/2026'}});
  const itemById={A1:inside('A1'),A2:inside('A2'),OUT:{id:'OUT',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera2'}},
    VID:{id:'VID',file:{mimeType:'video/mp4'},parentReference:{path:'/drive/root:/Pictures/Camera'}},DIR:{id:'DIR',folder:{},parentReference:{path:'/drive/root:/Pictures/Camera'}}};
  for(let i=0;i<14;i++)itemById['P'+i]=inside('P'+i);
  const ms=fakeMicrosoft({itemById});const ctx=make({ms});
  const r=await post(ctx.handler,{action:'photo-urls',ids:['A1','A2','OUT','VID','DIR','MISSING','A1'],size:'large'});
  assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
  const text=await r.text(),out=JSON.parse(text);
  assert.deepEqual(out.urls,{A1:'https://thumbs.synthetic.example.test/u/A1/c1600x1600',A2:'https://thumbs.synthetic.example.test/u/A2/c1600x1600',VID:'https://thumbs.synthetic.example.test/u/VID/c1600x1600'});
  assert.deepEqual(out.failed,{OUT:'outside',DIR:'missing',MISSING:'missing'});
  assert.equal(out.retry_after,undefined);
  for(const secret of [ACCESS,REFRESH,REFRESH2])assert.ok(!text.includes(secret),'no token in the reply');
  const batches=ms.calls.filter(c=>c.url.endsWith('/$batch'));
  assert.equal(batches.length,1,'six distinct photos fit one $batch');
  assert.equal(JSON.parse(batches[0].init.body).requests.length,12);
  assert.ok(!ms.calls.some(c=>c.url.startsWith('https://thumbs.')),'the server does not download the pictures on this path');
  // 기본 크기는 small, 20장이면 Graph $batch 두 번(한 번에 10장 = 하위 요청 20개)
  const ids=[...Array(14).keys()].map(i=>'P'+i).concat(['A1','A2','OUT','VID','DIR','MISSING']);
  const before=ms.calls.filter(c=>c.url.endsWith('/$batch')).length;
  const small=await read(await post(ctx.handler,{action:'photo-urls',ids}));
  assert.equal(Object.keys(small.urls).length,17);assert.match(small.urls.P0,/\/c480x480$/);
  const after=ms.calls.filter(c=>c.url.endsWith('/$batch')).slice(before);
  assert.equal(after.length,2);assert.ok(after.every(c=>JSON.parse(c.init.body).requests.length<=20));
});

test('face pictures (people screen): photo-urls and photo accept the size the screen asks for',async()=>{
  const asks=(await readFile(new URL('../../app/photo-people.js',import.meta.url),'utf8')).match(/const OD_SIZE = '([a-z]+)'/)?.[1];
  assert.equal(asks,'face');
  const ms=fakeMicrosoft({itemById:{A1:{id:'A1',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera'}}}});const ctx=make({ms});
  const out=await read(await post(ctx.handler,{action:'photo-urls',ids:['A1'],size:asks}));
  assert.deepEqual(out.urls,{A1:'https://thumbs.synthetic.example.test/u/A1/c640x640'});
  assert.equal((await post(ctx.handler,{action:'photo',id:'A1',size:asks})).status,200);
  assert.ok(ms.calls.some(c=>c.url.includes('/thumbnails/0/c640x640/content')));
});

test('photo-urls: requests that arrive together share one token refresh',async()=>{
  const inside=id=>({id,file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera'}});
  const ms=fakeMicrosoft({itemById:{A1:inside('A1'),A2:inside('A2'),A3:inside('A3')}});const ctx=make({ms});
  const outs=await Promise.all(['A1','A2','A3'].map(id=>post(ctx.handler,{action:'photo-urls',ids:[id]}).then(read)));
  assert.deepEqual(outs.map(o=>Object.keys(o.urls)),[['A1'],['A2'],['A3']]);
  assert.equal(ms.calls.filter(c=>c.form).length,1,'one token request for three requests at once');
});

test('photo-urls: request shape and limits are checked before Microsoft is asked',async()=>{
  const ms=fakeMicrosoft();const ctx=make({ms});
  const many=[...Array(21).keys()].map(i=>'P'+i);
  for(const body of [{},{ids:[]},{ids:'A1'},{ids:many},{ids:['../x']},{ids:['A1',5]},{ids:['A1'],size:'huge'},{ids:['A1'],size:'__proto__'}])
    assert.equal((await post(ctx.handler,{action:'photo-urls',...body})).status,400,JSON.stringify(body).slice(0,40));
  assert.equal(ms.calls.length,0);
  assert.equal((await post(make({admin:fakeAdmin()}).handler,{action:'photo-urls',ids:['A1']})).status,424,'not connected');
  assert.equal((await post(make({admin:fakeAdmin({row:{...connected,folder_id:null,folder_path:null}})}).handler,{action:'photo-urls',ids:['A1']})).status,424,'no folder');
  assert.equal((await post(ctx.handler,{action:'photo-urls',ids:['A1']},{jwt:'other'})).status,403,'owner only');
  assert.equal((await post(ctx.handler,{action:'photo-urls',ids:['A1']},{jwt:null})).status,401);
});

test('photo-urls: Microsoft 429 on the batch or on one photo becomes failed:throttled with retry_after; unsafe addresses are dropped',async()=>{
  const inside=id=>({id,file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera'}});
  const whole=make({ms:fakeMicrosoft({itemById:{A1:inside('A1')},batchReply:()=>new Response('{}',{status:429,headers:{'retry-after':'17'}})})});
  assert.deepEqual(await read(await post(whole.handler,{action:'photo-urls',ids:['A1','A2']})),{urls:{},failed:{A1:'throttled',A2:'throttled'},retry_after:17});
  const one=make({ms:fakeMicrosoft({itemById:{A1:inside('A1'),A2:inside('A2'),A3:inside('A3')},subReply:q=>{
    if(q.url.includes('/A2/thumbnails'))return {status:429,headers:{'Retry-After':'4'},body:{}};
    if(q.url.includes('/A3/thumbnails'))return {status:200,body:{value:[{c480x480:{url:'http://thumbs.synthetic.example.test/plain'}}]}};
    return null;}})});
  const out=await read(await post(one.handler,{action:'photo-urls',ids:['A1','A2','A3']}));
  assert.deepEqual(Object.keys(out.urls),['A1']);
  assert.deepEqual(out.failed,{A2:'throttled',A3:'unavailable'});assert.equal(out.retry_after,4);
  const expired=make({ms:fakeMicrosoft({batchReply:()=>new Response('{}',{status:401})})});
  assert.equal((await post(expired.handler,{action:'photo-urls',ids:['A1']})).status,424);
  const broken=make({ms:fakeMicrosoft({batchReply:()=>new Response('{}',{status:500})})});
  assert.deepEqual(await read(await post(broken.handler,{action:'photo-urls',ids:['A1']})),{urls:{},failed:{A1:'unavailable'}});
});

// SPEEDNAV(요청 #4488): 함수가 여러 벌 떠 있어도(배포 환경) 한 벌의 갱신이 다른 벌의 유효한 접근 토큰을 버리게 하지 않는다.
test('photo-urls: two running copies of the function do not refresh the token again and again',async()=>{
  const inside=id=>({id,file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera'}});
  let n=0;const admin=fakeAdmin({row:{...connected}});
  const ms=fakeMicrosoft({itemById:{A1:inside('A1')},tokenReply:()=>({status:200,body:{access_token:ACCESS,refresh_token:'synthetic-rotated-'+(++n),scope:'Files.ReadWrite User.Read',expires_in:3600}})});
  const one=make({admin,ms}),two=make({admin,ms});
  for(const copy of [one,two,one,two,one])assert.deepEqual(Object.keys((await read(await post(copy.handler,{action:'photo-urls',ids:['A1']}))).urls),['A1']);
  assert.equal(n,2,'one refresh per copy, not one per request');
  // 다시 연결하면(connected_at이 바뀜) 옛 접근 토큰을 쓰지 않는다.
  admin.state.row.connected_at='2026-11-20T00:00:00.000Z';
  await post(one.handler,{action:'photo-urls',ids:['A1']});assert.equal(n,3);
  // 연결을 끊었으면 기억이 있어도 거절한다.
  admin.state.row=null;
  const off=await post(one.handler,{action:'photo-urls',ids:['A1']});assert.equal(off.status,424);
});
test('photo-urls: Server-Timing carries only durations',async()=>{
  const ms=fakeMicrosoft({itemById:{A1:{id:'A1',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera'}}}});
  const r=await post(make({ms}).handler,{action:'photo-urls',ids:['A1']});
  assert.match(r.headers.get('server-timing'),/^db;dur=\d+, token;dur=\d+, graph;dur=\d+$/);
});

test('refresh token rotation is saved, access token is reused, expired grant becomes 424',async()=>{
  const ms=fakeMicrosoft({deltaPages:[[],[],[]]});const ctx=make({ms});
  await post(ctx.handler,{action:'sync'});await post(ctx.handler,{action:'sync'});
  assert.equal(ms.calls.filter(c=>c.form).length,1,'one token request, then cached');
  assert.equal(ctx.admin.state.row.refresh_token,REFRESH2);
  const dead=make({ms:fakeMicrosoft({tokenReply:()=>({status:400,body:{error:'invalid_grant'}})})});
  const r=await post(dead.handler,{action:'photos',month:'2026-10'});assert.equal(r.status,424);assert.deepEqual(await read(r),{error:'onedrive_auth_expired'});
  const save=make({admin:fakeAdmin({row:{...connected},saveError:true})});assert.equal((await post(save.handler,{action:'sync'})).status,503);
  assert.equal(save.admin.state.row.index_lock_until,null,'lock is released after a failure');
});

test('disconnect deletes the stored connection; no response ever carries a token or secret',async()=>{
  const ctx=make();const r=await post(ctx.handler,{action:'disconnect'});
  assert.deepEqual(await read(r),{connected:false});assert.equal(ctx.admin.state.row,null);
  const all=make();
  for(const body of [{action:'status'},{action:'auth-start'},{action:'folders'},{action:'photos',month:'2026-10'}]){
    const text=await (await post(all.handler,body)).text();
    for(const secret of [REFRESH,REFRESH2,ACCESS,ENV.ONEDRIVE_CLIENT_SECRET])assert.ok(!text.includes(secret),body.action);
  }
});

test('scope rule: ReadWrite required, .All/AppFolder/Selected refused',()=>{
  assert.ok(scopeAllowed(normalizeScopes('Files.ReadWrite offline_access User.Read')));
  for(const bad of ['files.readwrite.all','files.read','files.readwrite.appfolder files.readwrite','files.readwrite.selected','files.readwrite sites.read.all',''])assert.ok(!scopeAllowed(normalizeScopes(bad)),bad);
});

test('helpers: path boundary, folder path, temporary address, Seoul day, Graph next link',()=>{
  assert.ok(insideFolder('/drive/root:/Pictures/Camera','/drive/root:/Pictures/Camera'));
  assert.ok(insideFolder('/drive/root:/Pictures/Camera/2026/10','/drive/root:/Pictures/Camera'));
  assert.ok(!insideFolder('/drive/root:/Pictures/Camera2','/drive/root:/Pictures/Camera'));
  assert.ok(!insideFolder('/drive/root:/Pictures','/drive/root:/Pictures/Camera'));
  assert.ok(insideFolder('/drive/root:/Pictures/%EC%B9%B4%EB%A9%94%EB%9D%BC','/drive/root:/Pictures/카메라'));
  assert.ok(!insideFolder(undefined,'/x')&&!insideFolder('/x',''));
  assert.equal(folderPathOf({id:'1',name:'카메라',parentReference:{path:'/drive/root:/Pictures/'}}),'/drive/root:/Pictures/카메라');
  assert.equal(folderPathOf({id:'1',name:'root',parentReference:{}}),null);
  assert.ok(safeDownloadUrl('https://a.b.test/x'));
  for(const bad of [null,'http://a.b.test/x','https://10.0.0.1/x','https://[::1]/x','https://localhost/x','https://a.local/x','https://u:p@a.b.test/x','nope'])assert.equal(safeDownloadUrl(bad),null,String(bad));
  assert.equal(seoulDay('2026-10-12T15:00:00Z'),'2026-10-13');assert.equal(seoulDay('x'),null);
  assert.ok(graphNextLink('https://graph.microsoft.com/v1.0/me/drive/root/children?$skiptoken=1'));
  for(const bad of ['https://evil.test/v1.0/x','http://graph.microsoft.com/x','https://graph.microsoft.com.evil.test/x','https://u@graph.microsoft.com/x',5])assert.equal(graphNextLink(bad),null,String(bad));
});

const inFolderItem={id:'A1',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera/2026'}};
const deletes=ms=>ms.calls.filter(c=>c.init.method==='DELETE');

const moves=ms=>ms.calls.filter(c=>c.url.endsWith('/$batch')).flatMap(c=>JSON.parse(c.init.body).requests.filter(q=>q.method==='PATCH'));
const trashCreates=ms=>ms.calls.filter(c=>c.init.method==='POST'&&/\/children$/.test(c.url));

test('photo-delete: owner only, chosen folder only, needs confirm, moves into the Web2 trash folder (no DELETE) and keeps the stars',async()=>{
  const ms=fakeMicrosoft({itemById:{A1:{...inFolderItem},OUT:{id:'OUT',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera2'}},
    VID:{id:'VID',file:{mimeType:'video/mp4'},parentReference:{path:'/drive/root:/Pictures/Camera'}},DIR:{id:'DIR',folder:{},parentReference:{path:'/drive/root:/Pictures/Camera'}},
    TOP:{id:'TOP',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures'}}}});
  const ctx=make({ms});
  const r=await post(ctx.handler,{action:'photo-delete',id:'A1',confirm:true});
  assert.equal(r.status,200);assert.deepEqual(await read(r),{deleted:true,trashed:true});
  assert.equal(deletes(ms).length,0,'nothing goes to the OneDrive recycle bin directly');
  assert.equal(trashCreates(ms).length,1,'the Web2 trash folder is made once under the chosen folder');
  assert.ok(trashCreates(ms)[0].url.endsWith('/me/drive/items/F1!100/children'));
  assert.deepEqual(moves(ms).map(q=>[q.url,q.body.parentReference.id]),[['/me/drive/items/A1?@microsoft.graph.conflictBehavior=rename',TRASH]]);
  const trashRow=ctx.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH);
  assert.deepEqual([trashRow.role,trashRow.enabled,trashRow.parent_id,trashRow.name],['trash',false,'F1!100',TRASH_NAME]);
  // 동영상도 지운다(휴지통 폴더는 다시 만들지 않는다)
  assert.equal((await post(ctx.handler,{action:'photo-delete',id:'VID',confirm:true})).status,200);
  assert.equal(trashCreates(ms).length,1);
  // 폴더 밖·폴더 자체 위·사진 아님·없음: 옮기기 호출이 한 번도 나가지 않는다
  const before=moves(ms).length;
  assert.equal((await post(ctx.handler,{action:'photo-delete',id:'OUT',confirm:true})).status,403);
  assert.equal((await post(ctx.handler,{action:'photo-delete',id:'TOP',confirm:true})).status,403);
  for(const id of ['DIR','MISSING'])assert.equal((await post(ctx.handler,{action:'photo-delete',id,confirm:true})).status,404,id);
  for(const body of [{id:'A1'},{id:'A1',confirm:'true'},{id:'A1',confirm:1},{id:'../x',confirm:true},{confirm:true},{ids:[],confirm:true},{ids:['A1']},
    {ids:Array.from({length:51},(_,i)=>'Z'+i),confirm:true},{ids:['../x'],confirm:true},{ids:'A1',confirm:true}])
    assert.equal((await post(ctx.handler,{action:'photo-delete',...body})).status,400,JSON.stringify(body));
  assert.equal(moves(ms).length,before);
  // 다른 사용자·비로그인은 옮기기까지 못 간다
  assert.equal((await post(ctx.handler,{action:'photo-delete',id:'A1',confirm:true},{jwt:'other'})).status,403);
  assert.equal((await post(ctx.handler,{action:'photo-delete',id:'A1',confirm:true},{jwt:null})).status,401);
  assert.equal(moves(ms).length,before);assert.equal(deletes(ms).length,0);
  // 별표 표는 건드리지 않는다(이 함수는 연결·색인 표 밖을 쓰지 않는다)
  assert.equal(ctx.admin.state.writes.filter(w=>w.op==='delete').length,0);
});

test('photo-delete: folder not chosen, not connected, read-only grant and Graph answers map to safe errors',async()=>{
  assert.equal((await post(make({admin:fakeAdmin()}).handler,{action:'photo-delete',id:'A1',confirm:true})).status,424);
  assert.equal((await post(make({admin:fakeAdmin({row:{...connected,folder_id:null,folder_name:null,folder_path:null}})}).handler,{action:'photo-delete',id:'A1',confirm:true})).status,424);
  const readOnly=make({admin:fakeAdmin({row:{...connected,scope:'files.read user.read'}}),ms:fakeMicrosoft({itemById:{A1:{...inFolderItem}}})});
  const r=await post(readOnly.handler,{action:'photo-delete',id:'A1',confirm:true});
  assert.equal(r.status,424);assert.deepEqual(await read(r),{error:'onedrive_reconnect_needed'});assert.equal(moves(readOnly.ms).length,0);assert.equal(trashCreates(readOnly.ms).length,0);
  assert.equal((await read(await post(readOnly.handler,{action:'status'}))).can_delete,false);
  for(const [status,want,error] of [[404,404,'onedrive_item_missing'],[403,424,'onedrive_reconnect_needed'],[409,502,'onedrive_delete_failed'],[500,502,'onedrive_delete_failed']]){
    const ctx=make({ms:fakeMicrosoft({itemById:{A1:{...inFolderItem}},moveReply:()=>status})});
    const out=await post(ctx.handler,{action:'photo-delete',id:'A1',confirm:true});assert.equal(out.status,want,String(status));assert.deepEqual(await read(out),{error});
  }
  const expired=make({ms:fakeMicrosoft({itemById:{A1:{...inFolderItem}},batchReply:()=>new Response('{}',{status:401})})});
  assert.deepEqual(await read(await post(expired.handler,{action:'photo-delete',id:'A1',confirm:true})),{error:'onedrive_auth_expired'});
  const busy=make({ms:fakeMicrosoft({itemById:{A1:{...inFolderItem}},batchReply:()=>new Response('{}',{status:429,headers:{'retry-after':'7'}})})});
  const t=await post(busy.handler,{action:'photo-delete',id:'A1',confirm:true});assert.equal(t.status,429);assert.deepEqual(await read(t),{retry_after:7,error:'onedrive_throttled'});
  const down=make({ms:{calls:[],fetch:async(url,init)=>{if(String(url).endsWith('/$batch'))throw new Error('net');return fakeMicrosoft({itemById:{A1:{...inFolderItem}}}).fetch(url,init);}}});
  assert.equal((await post(down.handler,{action:'photo-delete',id:'A1',confirm:true})).status,503);
});

test('the new function is pre-registered once in the section 5 table with verify_jwt true',async()=>{
  const {readFileSync}=await import('node:fs');
  const doc=readFileSync('docs/web2-env6b-edge-source.md','utf8');
  const rows=doc.split('\n').filter(l=>/^\|\s*\d+\s*\|\s*`onedrive-photos`/.test(l));
  assert.equal(rows.length,1);assert.equal(rows[0].split('|')[6].replace(/[*\s]/g,''),'true');
  const index=readFileSync('supabase/functions/onedrive-photos/index.ts','utf8');
  assert.match(index,/verify_jwt=true/);
});

// ── 사진 색인(2026-10-28): 달마다 폴더를 훑지 않고 delta를 나눠 받아 서버 표에 적는다 ──
const topItem={id:'F1!100',name:'카메라',folder:{},parentReference:{id:'ROOT!1'}};
const pic=(id,parent,at='2026-10-13T01:00:00Z')=>({id,name:'img-'+id+'.jpg',file:{mimeType:'image/jpeg'},photo:{takenDateTime:at},parentReference:{id:parent}});
const dir=(id,parent,name=id)=>({id,name,folder:{},parentReference:{id:parent}});
const tree=()=>[[topItem,dir('S1','F1!100','2025'),dir('S2','F1!100','2026'),dir('S21','S2','여행'),
  pic('P0','F1!100'),pic('P1','S1'),pic('P2','S2'),pic('P3','S21'),pic('P4','S21',  '2026-09-01T01:00:00Z')]];

test('sync: pages are cut per request (more:true), the next-page link is saved and the next request continues; only Graph links',async()=>{
  const pages=Array.from({length:20},(_,i)=>[pic('Q'+i,'F1!100')]);pages[0].unshift(topItem);
  const ms=fakeMicrosoft({deltaPages:pages});const ctx=make({ms});
  const first=await read(await post(ctx.handler,{action:'sync'}));
  assert.deepEqual(first,{more:true,indexing:true,changed:15},'changed = 이번 요청에서 새로 들어온 사진 수');
  assert.match(ctx.admin.state.row.next_link,/^https:\/\/graph\.microsoft\.com\/.*token=15$/);assert.equal(ctx.admin.state.row.index_lock_until,null);
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.length,15);
  const second=await read(await post(ctx.handler,{action:'sync'}));
  assert.deepEqual(second,{more:false,indexing:false,changed:5});
  assert.equal(ctx.admin.state.row.next_link,null);assert.match(ctx.admin.state.row.delta_link,/token=latest$/);
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.length,20);
  // 저장된 주소가 Graph 주소가 아니면 따라가지 않고 처음부터 받는다
  const evil=make({admin:fakeAdmin({row:{...connected,next_link:'https://evil.example.test/steal'}}),ms:fakeMicrosoft({deltaPages:tree()})});
  await post(evil.handler,{action:'sync'});
  assert.ok(evil.ms.calls.every(c=>!c.url.includes('evil.example.test')));
});

test('sync: a second request while one runs is refused with onedrive_index_busy; an expired lock is taken over',async()=>{
  const busy=make({admin:fakeAdmin({row:{...connected,index_lock_until:new Date(NOW+30000).toISOString()}}),ms:fakeMicrosoft({deltaPages:tree()})});
  const r=await post(busy.handler,{action:'sync'});assert.equal(r.status,409);assert.deepEqual(await read(r),{error:'onedrive_index_busy'});
  assert.equal(busy.ms.calls.length,0,'no Microsoft call while busy');
  const stale=make({admin:fakeAdmin({row:{...connected,index_lock_until:new Date(NOW-1000).toISOString()}}),ms:fakeMicrosoft({deltaPages:tree()})});
  assert.equal((await post(stale.handler,{action:'sync'})).status,200);
  // 달 조회는 바쁘면 색인을 건너뛰고 지금까지의 표로 답한다
  assert.equal((await post(busy.handler,{action:'photos',month:'2026-10'})).status,200);
});

test('sync: Graph 429/503 becomes onedrive_throttled with Retry-After, progress so far is kept and the lock released',async()=>{
  const pages=[[topItem,pic('A','F1!100')],[pic('B','F1!100')]];
  for(const [status,header,want] of [[429,'120',120],[503,null,30],[429,'0',1]]){
    const ms=fakeMicrosoft({deltaPages:pages,deltaReply:tok=>tok==='1'?new Response('{}',{status,headers:header===null?{}:{'retry-after':header}}):null});
    const ctx=make({ms});const r=await post(ctx.handler,{action:'sync'});
    assert.equal(r.status,429);assert.deepEqual(await read(r),{retry_after:want,error:'onedrive_throttled'});
    assert.match(ctx.admin.state.row.next_link,/token=1$/);assert.equal(ctx.admin.state.row.index_lock_until,null);
    assert.deepEqual(ctx.admin.state.mem.tables.app_onedrive_photos.map(p=>p.item_id),['A']);
  }
  // 달 조회는 요청 많음이면 건너뛰고 답한다(화면이 일반 실패 문구를 띄우지 않게)
  const ms=fakeMicrosoft({deltaPages:pages,deltaReply:()=>new Response('{}',{status:429,headers:{'retry-after':'5'}})});
  const out=await post(make({ms}).handler,{action:'photos',month:'2026-10'});assert.equal(out.status,200);assert.equal((await read(out)).indexing,true);
});

test('sync: 410 from Graph clears the index and starts over; deleted items and non-photos leave the index',async()=>{
  const ctx=make({ms:fakeMicrosoft({deltaPages:tree()})});await post(ctx.handler,{action:'sync'});
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.length,5);
  ctx.ms.calls.length=0;
  const changes=[{id:'P1',deleted:{}},{id:'S21',deleted:{}},{id:'P2',name:'now.mp4',file:{mimeType:'video/mp4'},parentReference:{id:'S2'}}];
  const later=createOneDriveHandler(ctx.admin,{fullApp:FULL_APP,env:n=>ENV[n],takenFixAt:FIX0,fetch:fakeMicrosoft({deltaPages:tree(),deltaChanges:changes}).fetch,now:()=>NOW,log:()=>{}});
  assert.deepEqual(await read(await post(later,{action:'sync'})),{more:false,indexing:false,changed:2},'지운 사진·지운 폴더만 셈(사진 아닌 파일은 세지 않음)');
  assert.deepEqual(ctx.admin.state.mem.tables.app_onedrive_photos.map(p=>p.item_id).sort(),['P0']);
  assert.ok(!ctx.admin.state.mem.tables.app_onedrive_folders.some(f=>f.item_id==='S21'));
  let gone=0;
  const resync=createOneDriveHandler(ctx.admin,{fullApp:FULL_APP,env:n=>ENV[n],takenFixAt:FIX0,fetch:fakeMicrosoft({deltaPages:tree(),deltaReply:tok=>tok==='latest'&&!gone++?new Response('{}',{status:410}):null}).fetch,now:()=>NOW,log:()=>{}});
  assert.deepEqual(await read(await post(resync,{action:'sync'})),{more:false,indexing:false,changed:5});
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.length,5,'rebuilt from the first page');
});

test('folders-tree and folder-toggle: counts per folder, switching a folder off hides it and everything below it',async()=>{
  const ctx=make({ms:fakeMicrosoft({deltaPages:tree()})});await post(ctx.handler,{action:'sync'});
  const t=await read(await post(ctx.handler,{action:'folders-tree'}));
  assert.deepEqual(t.top,{id:'F1!100',name:'카메라',count:1,total:5,enabled:true});assert.equal(t.indexing,false);assert.equal(t.whole,false);
  assert.deepEqual(t.folders.map(f=>[f.id,f.parent_id,f.enabled,f.count,f.total]),[['S1','F1!100',true,1,1],['S2','F1!100',true,1,3],['S21','S2',true,2,2]]);
  const days=async()=>(await read(await post(ctx.handler,{action:'photos',month:'2026-10'}))).days['2026-10-13'].map(p=>p.id);
  assert.deepEqual(await days(),['P0','P1','P2','P3']);
  assert.deepEqual(await read(await post(ctx.handler,{action:'folder-toggle',folder_id:'S2',enabled:false})),{folder:{id:'S2',enabled:false}});
  assert.deepEqual(await days(),['P0','P1'],'S2 and its sub-folder S21 are hidden');
  await post(ctx.handler,{action:'folder-toggle',folder_id:'S2',enabled:true});await post(ctx.handler,{action:'folder-toggle',folder_id:'S21',enabled:false});
  assert.deepEqual(await days(),['P0','P1','P2']);
  // 다음 변경 받기가 켜짐 설정을 덮지 않는다
  await post(ctx.handler,{action:'sync'});assert.equal(ctx.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id==='S21').enabled,false);
  for(const body of [{folder_id:'F1!100',enabled:false},{folder_id:'S1',enabled:'false'},{folder_id:'../x',enabled:true},{enabled:true}])
    assert.equal((await post(ctx.handler,{action:'folder-toggle',...body})).status,400,JSON.stringify(body));
  assert.equal((await post(ctx.handler,{action:'folder-toggle',folder_id:'NOPE',enabled:true})).status,404);
  assert.equal((await post(ctx.handler,{action:'folder-toggle',folder_id:'S1',enabled:true},{jwt:'other'})).status,403);
});

test('index belongs to the chosen top folder: changing it, reconnecting and disconnecting clear it; delete removes the row',async()=>{
  const ms=fakeMicrosoft({deltaPages:tree(),itemById:{
    'F9!1':{id:'F9!1',name:'다른',folder:{},parentReference:{path:'/drive/root:'}},
    'F1!100':{id:'F1!100',name:'카메라',folder:{},parentReference:{path:'/drive/root:/Pictures'}},
    P3:{id:'P3',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera/2026/여행'}}}});
  const ctx=make({ms});await post(ctx.handler,{action:'sync'});
  await post(ctx.handler,{action:'folder-toggle',folder_id:'S1',enabled:false});
  // 같은 폴더를 다시 고르면 그대로(경로만 갱신), 다른 폴더면 비움
  ctx.admin.state.row.folder_path='/drive/root:/Pictures/카메라';
  await post(ctx.handler,{action:'folder-set',folder_id:'F1!100'});
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.length,5);assert.ok(ctx.admin.state.row.delta_link);
  ctx.admin.state.row.folder_path='/drive/root:/Pictures/Camera';
  assert.equal((await post(ctx.handler,{action:'photo-delete',id:'P3',confirm:true})).status,200);
  const p3=ctx.admin.state.mem.tables.app_onedrive_photos.find(p=>p.item_id==='P3');
  assert.deepEqual([p3.parent_id,p3.orig_parent_id,typeof p3.trashed_at],[TRASH,'S21','string'],'the row moves into the Web2 trash with its original folder');
  await post(ctx.handler,{action:'folder-set',folder_id:'F9!1'});
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.length,0);assert.equal(ctx.admin.state.mem.tables.app_onedrive_folders.length,0);
  assert.equal(ctx.admin.state.row.delta_link,null);assert.equal(ctx.admin.state.row.index_done_at,null);
  const again=make({ms:fakeMicrosoft({deltaPages:tree()})});await post(again.handler,{action:'sync'});
  await post(again.handler,{action:'auth-finish',code:'synthetic-code-123',state:await startState(again.handler)});
  assert.equal(again.admin.state.mem.tables.app_onedrive_photos.length,0);assert.equal(again.admin.state.row.delta_link,null);
  const bye=make({ms:fakeMicrosoft({deltaPages:tree()})});await post(bye.handler,{action:'sync'});
  await post(bye.handler,{action:'disconnect'});assert.equal(bye.admin.state.mem.tables.app_onedrive_photos.length,0);
});

test('index responses carry list facts only: no token, secret or Graph link',async()=>{
  const ctx=make({ms:fakeMicrosoft({deltaPages:tree()})});
  for(const body of [{action:'sync'},{action:'folders-tree'},{action:'photos',month:'2026-10'}]){
    const text=await (await post(ctx.handler,body)).text();
    for(const secret of [REFRESH,REFRESH2,ACCESS,ENV.ONEDRIVE_CLIENT_SECRET,'graph.microsoft.com','token='])assert.ok(!text.includes(secret),body.action+' '+secret);
  }
});

// ── OD-미리받기(2026-10-28): 일기 탭을 열 때 서버가 Microsoft를 몇 번 부르는지 잰다(새로 뜬 서버 = 토큰 기억 없음) ──
// 일기 탭 첫 열기의 차례: status → photos(이번 달) → (날짜를 열면) photo-urls. photos는 마지막 받기가 10분 넘었으면 그 자리에서 delta를 받는다.
test('measure: Microsoft round trips per diary entry step on a cold server; photos waits for delta only when the last sync is over 10 minutes old',async()=>{
  const kinds=calls=>calls.map(c=>c.url.startsWith('https://login.microsoftonline.com/')?'token':c.url.includes('/$batch')?'batch':c.url.includes('/delta')?'delta':'other');
  const iso=ms=>new Date(NOW-ms).toISOString();
  const row=ago=>({...connected,index_done_at:iso(86400000),synced_at:iso(ago),delta_link:'https://graph.microsoft.com/v1.0/me/drive/items/F1!100/delta?token=latest'});
  const steps=async ago=>{
    const ms=fakeMicrosoft({deltaPages:tree(),itemById:{P0:{id:'P0',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera'}}}});
    const ctx=make({admin:fakeAdmin({row:row(ago)}),ms});
    const out={};
    for(const [name,body] of [['status',{action:'status'}],['photos',{action:'photos',month:'2026-10'}],['photo-urls',{action:'photo-urls',ids:['P0'],size:'small'}]]){
      const before=ms.calls.length;assert.equal((await post(ctx.handler,body)).status,200,name);out[name]=kinds(ms.calls.slice(before));
    }
    return out;
  };
  // 11분 전에 받았음(앱을 오래 안 열었음): photos가 토큰 새로 받기 + delta 한 쪽을 기다린 뒤 답한다. photo-urls는 같은 서버면 토큰을 다시 쓴다.
  assert.deepEqual(await steps(11*60000),{status:[],photos:['token','delta'],'photo-urls':['batch']});
  // 2분 전에 받았음(미리 받기가 먼저 돈 뒤): photos는 Microsoft를 부르지 않고 서버 표만 읽는다. 토큰은 photo-urls에서 처음 받는다.
  assert.deepEqual(await steps(2*60000),{status:[],photos:[],'photo-urls':['token','batch']});
});

// PHOTO-속도(2026-10-30): 사진 메뉴 첫 열기의 차례는 status → library(첫 쪽) → photo-urls. 사진 메뉴는 'sync'를 따로 부르므로
// library·months에 sync:false를 보내면 마지막 받기가 오래됐어도 Microsoft를 부르지 않고 서버 표로 바로 답한다(첫 쪽이 delta를 기다리지 않음).
test('measure: photo menu first page with sync:false never waits for Microsoft, even when the last sync is over 10 minutes old',async()=>{
  const kinds=calls=>calls.map(c=>c.url.startsWith('https://login.microsoftonline.com/')?'token':c.url.includes('/$batch')?'batch':c.url.includes('/delta')?'delta':'other');
  const iso=ms=>new Date(NOW-ms).toISOString();
  const stale={...connected,index_done_at:iso(86400000),synced_at:iso(11*60000),delta_link:'https://graph.microsoft.com/v1.0/me/drive/items/F1!100/delta?token=latest'};
  const steps=async extra=>{
    const ms=fakeMicrosoft({deltaPages:tree()});
    const ctx=make({admin:fakeAdmin({row:{...stale}}),ms});
    const out={};
    for(const [name,body] of [['library',{action:'library',limit:120,...extra}],['library-sorted',{action:'library',sort:'name_asc',...extra}],['months',{action:'months',...extra}]]){
      const before=ms.calls.length;const r=await post(ctx.handler,body);assert.equal(r.status,200,name);out[name]=kinds(ms.calls.slice(before));
    }
    return out;
  };
  // 예전(보내지 않음): 첫 쪽이 토큰 새로 받기 + delta 한 쪽을 기다린 뒤 답한다(일기 등 다른 화면은 그대로).
  assert.deepEqual(await steps({}),{library:['token','delta'],'library-sorted':[],months:[]});
  // sync:false: 세 요청 모두 Microsoft 0번.
  assert.deepEqual(await steps({sync:false}),{library:[],'library-sorted':[],months:[]});
  // 모양 검사: true/false만 받는다.
  const ctx=make({admin:fakeAdmin({row:{...stale}}),ms:fakeMicrosoft({deltaPages:tree()})});
  for(const sync of ['no',0,null,{}]) assert.equal((await post(ctx.handler,{action:'library',sync})).status,400,JSON.stringify(sync));
});

// ── 사진 메뉴 ①(PHOTO-사진메뉴): library·months·days·media-url·여러 장 지우기·Web2 휴지통 ─────────────────────────
const fresh={...connected,index_done_at:'2026-10-26T02:59:00Z',synced_at:'2026-10-26T02:59:00Z',delta_link:'https://graph.microsoft.com/v1.0/me/drive/items/F1!100/delta?token=latest'};
const WSX=WS;
const frow=(item_id,parent_id,name=item_id,extra={})=>({workspace_id:WSX,item_id,parent_id,name,enabled:true,role:null,updated_at:'2026-10-26T00:00:00Z',...extra});
const prow=(item_id,parent_id,taken_at,extra={})=>({workspace_id:WSX,item_id,parent_id,name:'img-'+item_id+'.jpg',taken_at,approx:false,taken_day:taken_at.slice(0,10),
  kind:'photo',mime:'image/jpeg',size_bytes:1000,width:4000,height:3000,duration_ms:null,sha1:null,lat:null,lon:null,screenshot:false,trashed_at:null,orig_parent_id:null,
  updated_at:'2026-10-26T00:00:00Z',...extra});
// 맨 위 F1!100 아래 S1(켜짐)·OFF(꺼짐)·휴지통. 같은 시각 사진 묶음(T1~T5)이 쪽 경계를 넘는다.
function library(){
  const folders=[frow('F1!100',null,'카메라'),frow('S1','F1!100','2026'),frow('OFF','F1!100','숨김',{enabled:false}),frow(TRASH,'F1!100',TRASH_NAME,{enabled:false,role:'trash'})];
  const photos=[prow('A1','F1!100','2026-10-20T01:00:00Z'),prow('A2','S1','2026-10-19T01:00:00Z',{kind:'video',mime:'video/mp4',duration_ms:42000}),
    prow('A3','S1','2026-10-18T01:00:00Z',{screenshot:true,mime:'image/png'}),prow('H1','OFF','2026-10-17T01:00:00Z'),
    ...['T1','T2','T3','T4','T5'].map(id=>prow(id,'F1!100','2026-10-16T01:00:00Z')),prow('B1','S1','2026-09-03T01:00:00Z'),
    prow('X1',TRASH,'2026-10-21T01:00:00Z',{trashed_at:'2026-10-25T00:00:00Z',orig_parent_id:'S1'})];
  return {app_onedrive_folders:folders,app_onedrive_photos:photos};
}
const lib=(opts={})=>make({admin:fakeAdmin({row:{...fresh},index:library()}),...opts});
const ids=out=>out.items.map(i=>i.id);

test('library: newest first, visible folders only (off and Web2 trash hidden), list facts only, no Graph call when the index is fresh',async()=>{
  const ctx=lib();
  const r=await post(ctx.handler,{action:'library'});assert.equal(r.status,200);
  const text=await r.text(),out=JSON.parse(text);
  assert.deepEqual(ids(out),['A1','A2','A3','T5','T4','T3','T2','T1','B1']);
  assert.equal(out.next_cursor,null);assert.equal(out.indexing,false);
  assert.deepEqual(out.items[1],{id:'A2',name:'img-A2.jpg',taken_at:'2026-10-19T01:00:00.000Z',approx:false,day:'2026-10-19',kind:'video',mime:'video/mp4',width:4000,height:3000,duration_ms:42000,screenshot:false,size_bytes:1000,uploaded_at:null,folder:'S1'});
  assert.ok(!/lat|lon|sha1|graph\.microsoft|synthetic-refresh|synthetic-access/.test(text),'no location, hash, Graph link or token');
  assert.equal(ctx.ms.calls.length,0);
});

// S59-12 OPS-빠진일2차 6: 사진마다 든 폴더 id(folder = 색인 parent_id, delta가 이미 주는 parentReference.id)를 준다. 경로·폴더 이름은 주지 않고
// (화면이 folders-tree 나무로 잇는다), 새 Graph 요청·권한 범위는 그대로다. gdrive-photos list의 folder와 같은 칸·같은 모양(문자열 id).
test('library, sorted library, trash-list and kept-list give each photo its folder id only (index parent_id), no Graph call, no wider scope',async()=>{
  const ctx=lib();
  const out=await read(await post(ctx.handler,{action:'library'}));
  assert.deepEqual(out.items.map(i=>[i.id,i.folder]),[['A1','F1!100'],['A2','S1'],['A3','S1'],['T5','F1!100'],['T4','F1!100'],['T3','F1!100'],['T2','F1!100'],['T1','F1!100'],['B1','S1']]);
  const sorted=await read(await post(ctx.handler,{action:'library',sort:'name_asc'}));
  assert.deepEqual(Object.fromEntries(sorted.items.map(i=>[i.id,i.folder])),{A1:'F1!100',A2:'S1',A3:'S1',B1:'S1',T1:'F1!100',T2:'F1!100',T3:'F1!100',T4:'F1!100',T5:'F1!100'});
  const inFolder=await read(await post(ctx.handler,{action:'library',folder_id:'OFF'}));
  assert.deepEqual(inFolder.items.map(i=>[i.id,i.folder]),[['H1','OFF']],'끈 폴더를 열어 봐도 그 폴더 id');
  for(const i of [...out.items,...sorted.items])assert.equal(typeof i.folder,'string');
  assert.ok(!/카메라|숨김|"2026"|\/drive\/root/.test(JSON.stringify(out)),'폴더 이름·경로는 보내지 않는다');
  assert.equal(ctx.ms.calls.length,0,'no Graph call');
  const trash=await read(await post(lib().handler,{action:'trash-list'}));
  assert.deepEqual(trash.items.map(i=>[i.id,i.folder,i.from?.id]),[['X1',TRASH,'S1']]);
  // 색인 parent_id가 항목 id 모양이 아니면 null(주소·글자를 그대로 내보내지 않음).
  const index=library();index.app_onedrive_photos.find(p=>p.item_id==='A1').parent_id='F1!100';index.app_onedrive_photos.push(prow('BAD','../x','2026-10-22T01:00:00Z'));
  index.app_onedrive_folders.push(frow('../x','F1!100','이상한'));
  const odd=make({admin:fakeAdmin({row:{...fresh},index})});
  const got=await read(await post(odd.handler,{action:'library'}));
  assert.equal(got.items.find(i=>i.id==='BAD').folder,null);
  assert.equal((await post(ctx.handler,{action:'library'},{jwt:'other'})).status,403,'다른 작업공간은 그대로 막힘');
  assert.equal((await post(ctx.handler,{action:'library'},{jwt:'nope'})).status,401);
  assert.equal(SCOPE,'Files.ReadWrite offline_access User.Read','권한 범위 그대로');
});

// PHOTO-정렬: 찍은 날 최근 먼저가 아닌 기준. 보이는 줄만, cursor {v,id}로 빠짐·겹침 없이, 거르기·폴더는 같다. 값이 없는 칸은 맨 뒤(올린 시각은 찍은 시각으로 대신).
test('library sort: taken_asc, uploaded_desc, name_asc, size_desc, duration_desc page with {v,id} cursors over visible rows only',async()=>{
  const index=library();
  const set=(id,extra)=>Object.assign(index.app_onedrive_photos.find(p=>p.item_id===id),extra);
  set('A1',{name:'b10.jpg',size_bytes:500,uploaded_at:'2026-10-01T00:00:00Z'});set('A3',{name:'b2.jpg',size_bytes:9000,uploaded_at:'2026-10-25T00:00:00Z'});
  set('B1',{name:'가.jpg',size_bytes:null,uploaded_at:'2026-10-26T00:00:00Z'});set('T1',{name:'a.jpg',size_bytes:3000});
  const ctx=make({admin:fakeAdmin({row:{...fresh},index})});
  const all=async(sort,extra={})=>{const seen=[];let cursor=null;for(let i=0;i<20;i++){const out=await read(await post(ctx.handler,{action:'library',sort,limit:2,...extra,...(cursor?{cursor}:{})}));
    seen.push(...ids(out));cursor=out.next_cursor;if(!cursor)break;}return seen;};
  assert.deepEqual(await all('taken_asc'),['B1','T1','T2','T3','T4','T5','A3','A2','A1']);
  // 올린 시각: B1(10-26) A3(10-25) → 나머지는 찍은 시각으로 대신(A2 10-19 … ), A1은 올린 시각 10-01이라 맨 뒤
  assert.deepEqual(await all('uploaded_desc'),['B1','A3','A2','T5','T4','T3','T2','T1','A1']);
  assert.deepEqual(await all('name_asc'),['B1','T1','A3','A1','A2','T2','T3','T4','T5'],'가나다(한국어 순서: 한글 먼저), 숫자는 숫자 크기로(b2 < b10)');
  assert.deepEqual(await all('size_desc'),['A3','T1','T5','T4','T3','T2','A2','A1','B1'],'크기 없는 B1은 맨 뒤, 같은 크기는 id 내림차순');
  assert.deepEqual((await all('duration_desc')).slice(0,1),['A2']);
  assert.deepEqual(await all('size_desc',{filter:'shot'}),['A3']);
  assert.deepEqual(await all('name_asc',{folder_id:'S1'}),['B1','A3','A2']);
  assert.deepEqual(ids(await read(await post(ctx.handler,{action:'library',sort:'size_desc',filter:'star',star_ids:['B1','T1','X1','H1']}))),['T1','B1'],'별표도 보이는 것만');
  const one=await read(await post(ctx.handler,{action:'library',sort:'uploaded_desc',limit:1}));
  assert.deepEqual(one.next_cursor,{v:'2026-10-26T00:00:00.000Z',id:'B1'});assert.equal(one.items[0].uploaded_at,'2026-10-26T00:00:00.000Z');
  for(const body of [{sort:'newest'},{sort:5},{sort:'size_desc',cursor:{v:'x',id:'A1'}},{sort:'name_asc',cursor:{v:3,id:'A1'}},{sort:'name_asc',cursor:{v:'a',id:'bad id!!/'}},
    {sort:'size_desc',cursor:{v:-5,id:'A1'}},{sort:'name_asc',cursor:{v:'x'.repeat(401),id:'A1'}},{sort:'taken_asc',folder_id:'bad id!!/'}])
    assert.equal((await post(ctx.handler,{action:'library',...body})).status,400,JSON.stringify(body));
  assert.equal((await post(ctx.handler,{action:'library',sort:'name_asc',folder_id:TRASH})).status,404);
  assert.equal((await post(ctx.handler,{action:'library',sort:'name_asc'},{jwt:'other'})).status,403);
  assert.equal(ctx.ms.calls.length,0);
});
test('library: cursor pages walk ties at the same second without gaps or repeats; filters video/shot/star and folder_id',async()=>{
  const ctx=lib();const seen=[];let cursor=null;
  for(let i=0;i<10;i++){const out=await read(await post(ctx.handler,{action:'library',limit:2,...(cursor?{cursor}:{})}));seen.push(...ids(out));cursor=out.next_cursor;if(!cursor)break;}
  assert.deepEqual(seen,['A1','A2','A3','T5','T4','T3','T2','T1','B1']);
  assert.deepEqual(ids(await read(await post(ctx.handler,{action:'library',filter:'video'}))),['A2']);
  assert.deepEqual(ids(await read(await post(ctx.handler,{action:'library',filter:'shot'}))),['A3']);
  assert.deepEqual(ids(await read(await post(ctx.handler,{action:'library',filter:'star',star_ids:['B1','T2','H1','X1','NOPE']}))),['T2','B1'],'stars only among visible, not trashed');
  assert.deepEqual(ids(await read(await post(ctx.handler,{action:'library',folder_id:'S1'}))),['A2','A3','B1']);
  assert.deepEqual(ids(await read(await post(ctx.handler,{action:'library',folder_id:'OFF'}))),['H1'],'a switched-off folder can still be opened by id');
  assert.equal((await post(ctx.handler,{action:'library',folder_id:TRASH})).status,404,'the trash folder is not a library folder');
  assert.equal((await post(ctx.handler,{action:'library',folder_id:'ELSEWHERE'})).status,404);
  for(const body of [{filter:'x'},{filter:'star'},{star_ids:'A1'},{star_ids:['../x']},{star_ids:Array.from({length:501},(_,i)=>'S'+i)},{limit:0},{limit:201},{limit:2.5},{limit:'5'},
    {cursor:'A1'},{cursor:{t:'nope',id:'A1'}},{cursor:{t:'2026-10-16T01:00:00Z',id:'../x'}},{cursor:[]},{folder_id:'../x'}])
    assert.equal((await post(ctx.handler,{action:'library',...body})).status,400,JSON.stringify(body));
  assert.equal((await post(make({admin:fakeAdmin({row:{...fresh,folder_id:null,folder_path:null}})}).handler,{action:'library'})).status,424);
  assert.equal((await post(ctx.handler,{action:'library'},{jwt:'other'})).status,403);
});

// SPEEDNAV(요청 #4488): 사진이 많아도 색인을 한 쪽(1000장)씩 앞뒤로 기다려 읽지 않는다 — 첫 쪽이 꽉 차면 다음 쪽들을 함께. 장수는 빠짐없이.
test('months: a large index is read with several pages at once and every photo is counted once',async()=>{
  const ctx=lib(),total=5200,from=ctx.admin.from;let open=0,most=0,steps=0;
  const base=ctx.admin.state.mem.tables.app_onedrive_photos.find(r=>r.item_id==='A1');
  ctx.admin.state.mem.tables.app_onedrive_photos=Array.from({length:total},(_,i)=>({...base,item_id:'N'+String(i).padStart(5,'0')}));
  ctx.admin.from=t=>{const q=from(t);if(t!=='app_onedrive_photos')return q;const then=q.then;q.then=(res,rej)=>{if(!open++)steps++;most=Math.max(most,open);
    return new Promise(r=>setTimeout(r,3)).then(()=>{open--;return then.call(q,res,rej);});};return q;};
  assert.equal((await read(await post(ctx.handler,{action:'months'}))).total,total);
  assert.ok(steps<=3&&most<=8,`steps ${steps}, at once ${most}`);
});
// 요청 #4954: 색인을 통째로 받지 않고 DB 함수가 고른 줄만 받는다. 사진 3만 장·폴더 400개(절반 꺼짐)에서 DB에서 받은 줄 수를 센다.
const PAGE_FNS=['app_onedrive_recent','app_onedrive_months','app_onedrive_month_rows','app_onedrive_folder_counts','app_onedrive_visible_folders'];
const withFns=admin=>{admin.rpc=admin.state.mem.rpc;return admin;};
function bigIndex(){
  const folders=[frow('F1!100',null,'카메라'),...Array.from({length:400},(_,i)=>frow('G'+i,'F1!100','g'+i,{enabled:i%2===0}))];
  const photos=Array.from({length:30000},(_,i)=>{const day=new Date(Date.parse('2026-10-20T01:00:00Z')-Math.floor(i/3)*6*3600e3).toISOString();return prow('N'+String(i).padStart(5,'0'),'G'+(i%400),day);});
  return {app_onedrive_folders:folders,app_onedrive_photos:photos};
}
test('index reads: a page, month counts and one month receive only the rows they need; same answers without the DB functions',async()=>{
  const index=bigIndex(),plain=lib({admin:fakeAdmin({row:{...fresh},index})}),fast=lib({admin:withFns(fakeAdmin({row:{...fresh},index}))});
  const months=new Set(index.app_onedrive_photos.map(p=>p.taken_day.slice(0,7))).size;
  const inMonth=index.app_onedrive_photos.filter(p=>p.taken_day.startsWith('2026-09')&&Number(p.parent_id.slice(1))%2===0).length;
  const got=async(ctx,body)=>{const log=ctx.admin.state.mem.log;log.length=0;const out=await read(await post(ctx.handler,{sync:false,...body}));return {out,rows:log.reduce((n,l)=>n+(l.rows||0),0),folders:log.filter(l=>l.table==='app_onedrive_folders').length};};
  for(const [body,most] of [[{action:'library',limit:120},121],[{action:'months'},months],[{action:'photo-months'},months],[{action:'photos',month:'2026-09',sync:undefined},inMonth],[{action:'days',month:'2026-09'},inMonth],[{action:'folders-tree'},401+400]]){
    const b=await got(fast,body);assert.ok(b.rows>0&&b.rows<=most,`${body.action}: ${b.rows} rows, at most ${most}`);
    if(body.action!=='folders-tree')assert.equal(b.folders,0,body.action+' reads no folder rows');
  }
  // DB 함수가 없어도 같은 답이고, 첫 쪽은 1,000줄이 아니라 달라는 장수의 두 배부터 받는다(폴더 401줄 + 사진 240 + 480 + 같은 시각 묶음).
  const slow=await got(plain,{action:'library',limit:120});assert.ok(slow.rows<=401+240+480+3,String(slow.rows));
  assert.deepEqual(slow.out,(await got(fast,{action:'library',limit:120})).out);
  // 다른 정렬: 꺼진 폴더 사진 줄은 받지 않는다(사진 15,000 + 폴더 401).
  const sorted=await got(fast,{action:'library',sort:'name_asc'});assert.ok(sorted.rows<=401+15000,String(sorted.rows));
  assert.deepEqual(sorted.out.items.slice(0,2).map(i=>i.id),['N00000','N00002']);
  // 작은 색인에서 모든 동작의 답이 DB 함수가 있을 때와 없을 때 같다(큰 색인·여러 판은 진짜 PostgreSQL 시험).
  const a=lib(),b=lib({admin:withFns(fakeAdmin({row:{...fresh},index:library()}))}),star_ids=['B1','T2','H1','X1'];
  for(const body of [{action:'library',limit:3},{action:'library',filter:'video'},{action:'library',filter:'star',star_ids},{action:'library',folder_id:'OFF'},{action:'library',folder_id:TRASH},{action:'library',sort:'name_asc'},
    {action:'months'},{action:'months',filter:'star',star_ids},{action:'photo-months'},{action:'photos',month:'2026-10'},{action:'days',month:'2026-10',star_ids},{action:'days',month:'2026-10',filter:'shot'},{action:'folders-tree'}]){
    const [x,y]=[await post(a.handler,body),await post(b.handler,body)];assert.equal(y.status,x.status);assert.deepEqual(await y.json(),await x.json(),JSON.stringify(body));}
});

test('index reads: a missing DB function is remembered for 5 minutes (one failed request), other DB errors are not hidden',async()=>{
  for(const code of ['PGRST202','42883']){
    const admin=fakeAdmin({row:{...fresh},index:library()});let asked=0,clock=NOW;
    const fail=()=>{asked++;const b={select:()=>b,order:()=>b,range:()=>b,then:(res,rej)=>Promise.resolve({data:null,error:{code}}).then(res,rej)};return b;};
    admin.rpc=fail;
    const h=createOneDriveHandler(admin,{fullApp:FULL_APP,env:n=>ENV[n],fetch:async()=>{throw new Error('no network');},now:()=>clock,log:()=>{}});
    for(const body of [{action:'library'},{action:'months'},{action:'photos',month:'2026-10'},{action:'folders-tree'},{action:'library',sort:'name_asc'}])assert.equal((await post(h,{sync:false,...(body.action==='photos'?{sync:undefined}:{}),...body})).status,200,code+body.action);
    assert.equal(asked,1,'한 번만 묻는다');
    clock=NOW+5*60*1000+1;admin.rpc=(fn,args)=>{asked++;return admin.state.mem.rpc(fn,args);};
    assert.equal(ids(await read(await post(h,{action:'library',sync:false}))).length,9);assert.equal(asked,2,'5분 뒤 다시 묻는다');
    assert.ok(PAGE_FNS.includes(admin.state.mem.log.at(-1).fn));
  }
  const denied=fakeAdmin({row:{...fresh},index:library()});denied.rpc=()=>{const b={select:()=>b,order:()=>b,range:()=>b,then:(res,rej)=>Promise.resolve({data:null,error:{code:'42501'}}).then(res,rej)};return b;};
  assert.equal((await post(lib({admin:denied}).handler,{action:'library',sync:false})).status,503);
});

test('photo-months: photos only, visible folders, not trashed; same as photos per month; owner only, no Graph call; links are read only when the index is received',async()=>{
  const ctx=lib({admin:withFns(fakeAdmin({row:{...fresh},index:library()}))});
  const out=await read(await post(ctx.handler,{action:'photo-months'}));
  assert.deepEqual(out,{months:{'2026-09':1,'2026-10':7},total:8,indexing:false});
  assert.equal(Object.values((await read(await post(ctx.handler,{action:'photos',month:'2026-10'}))).days).flat().length,7);
  assert.equal(ctx.ms.calls.length,0);
  assert.ok(ctx.admin.state.connReads.every(c=>!/delta_link|next_link/.test(c)));
  assert.equal((await post(ctx.handler,{action:'photo-months'},{jwt:'other'})).status,403);
  assert.equal((await post(ctx.handler,{action:'photo-months'},{jwt:'nope'})).status,401);
  // 색인이 오래됐어도 부르지 않는다.
  const old=lib({admin:withFns(fakeAdmin({row:{...fresh,synced_at:'2026-10-20T00:00:00Z'},index:library()}))});
  assert.equal((await post(old.handler,{action:'photo-months'})).status,200);assert.equal(old.ms.calls.length,0);
  // 받을 때는 잠금을 잡은 줄에서 이어 받기 주소를 읽어 그 자리부터 잇는다.
  assert.equal((await post(ctx.handler,{action:'sync'})).status,200);assert.ok(ctx.ms.calls.some(c=>/delta\?token=latest$/.test(c.url)));
});

test('months and days: counts per month and day over visible photos, star cover first, filters shared with library',async()=>{
  const ctx=lib();
  const m=await read(await post(ctx.handler,{action:'months'}));
  assert.deepEqual(m,{months:{'2026-10':8,'2026-09':1},total:9,indexing:false});
  assert.deepEqual((await read(await post(ctx.handler,{action:'months',filter:'video'}))).months,{'2026-10':1});
  const d=await read(await post(ctx.handler,{action:'days',month:'2026-10'}));
  assert.deepEqual(Object.keys(d.days).sort(),['2026-10-16','2026-10-18','2026-10-19','2026-10-20']);
  assert.deepEqual(d.days['2026-10-16'],{count:5,cover:{id:'T1',kind:'photo'}});
  assert.deepEqual((await read(await post(ctx.handler,{action:'days',month:'2026-10',star_ids:['T4']}))).days['2026-10-16'].cover,{id:'T4',kind:'photo'});
  assert.deepEqual((await read(await post(ctx.handler,{action:'days',month:'2026-10'}))).days['2026-10-19'].cover.kind,'video');
  for(const month of ['2026-13','x',null])assert.equal((await post(ctx.handler,{action:'days',month})).status,400);
  assert.equal((await post(ctx.handler,{action:'months',filter:'star'})).status,400,'star needs star_ids');
});

test('media-url: a short-lived address for one photo or video inside the chosen folder; play is videos only; no token in the reply',async()=>{
  const itemById={V1:{id:'V1',name:'clip.mp4',size:5,file:{mimeType:'video/mp4'},parentReference:{path:'/drive/root:/Pictures/Camera/2026'}},
    P1:{id:'P1',name:'a.jpg',size:3,file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera'}},
    OUT:{id:'OUT',file:{mimeType:'video/mp4'},parentReference:{path:'/drive/root:/Pictures/Camera2'}},DOC:{id:'DOC',file:{mimeType:'application/pdf'},parentReference:{path:'/drive/root:/Pictures/Camera'}}};
  const ctx=make({ms:fakeMicrosoft({itemById})});
  const r=await post(ctx.handler,{action:'media-url',id:'V1',purpose:'play'});const text=await r.text();
  assert.equal(r.status,200);assert.deepEqual(JSON.parse(text),{url:'https://media.synthetic.example.test/d/V1',expires_in:3000,kind:'video',mime:'video/mp4',size:5,name:'clip.mp4'});
  for(const secret of [ACCESS,REFRESH,REFRESH2])assert.ok(!text.includes(secret));
  assert.ok(ctx.ms.calls.some(c=>/\$select=.*@microsoft\.graph\.downloadUrl/.test(decodeURIComponent(c.url))));
  assert.equal((await read(await post(ctx.handler,{action:'media-url',id:'P1'}))).kind,'photo');
  assert.equal((await post(ctx.handler,{action:'media-url',id:'P1',purpose:'play'})).status,400);
  assert.equal((await post(ctx.handler,{action:'media-url',id:'OUT',purpose:'download'})).status,403);
  for(const id of ['DOC','MISSING'])assert.equal((await post(ctx.handler,{action:'media-url',id})).status,404,id);
  for(const body of [{id:'../x'},{id:'V1',purpose:'stream'},{}])assert.equal((await post(ctx.handler,{action:'media-url',...body})).status,400);
  const unsafe=make({ms:{calls:[],fetch:async(url,init)=>{const res=await fakeMicrosoft({itemById}).fetch(url,init);
    if(String(url).includes('downloadUrl')){const b=await res.json();b['@microsoft.graph.downloadUrl']='http://127.0.0.1/x';return new Response(JSON.stringify(b));}return res;}}});
  assert.equal((await post(unsafe.handler,{action:'media-url',id:'V1'})).status,502);
});

// 사진 원본 받기 고장: 정보 답에 받기 주소가 빠져 오면 정식 길 /content의 302 Location을 쓴다(주소만 받고 본문은 받지 않음).
const PRE='https://media.synthetic.example.test/pre/abc?tempauth=synthetic-secret';
const bare=({address,content,item={}}={})=>{
  const base=fakeMicrosoft({itemById:{V1:{id:'V1',name:'clip.mp4',size:5,file:{mimeType:'video/mp4'},parentReference:{path:'/drive/root:/Pictures/Camera'}},
    P1:{id:'P1',name:'a.jpg',size:3,file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera'}},
    OUT:{id:'OUT',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Pictures/Camera2'}},...item}});
  const seen=[],logs=[];
  const fetch=async(url,init={})=>{
    url=String(url);
    if(/^https:\/\/graph\.microsoft\.com\/v1\.0\/me\/drive\/items\/[^/]+\/content$/.test(url)){
      seen.push({url,init});assert.equal(init.redirect,'manual');assert.equal(init.headers.Authorization,'Bearer '+ACCESS);
      return content?content():new Response('body-not-read',{status:302,headers:{location:PRE}});
    }
    assert.ok(!url.startsWith('https://media.synthetic.example.test/'),'the address itself is never opened by the server');
    const res=await base.fetch(url,init);
    if(!decodeURIComponent(url).includes('downloadUrl')||!res.ok)return res;
    const b=await res.json();delete b['@microsoft.graph.downloadUrl'];if(address!==undefined)b['@microsoft.graph.downloadUrl']=address;
    return new Response(JSON.stringify(b));
  };
  const handler=createOneDriveHandler(fakeAdmin({row:{...connected}}),{fullApp:FULL_APP,env:n=>ENV[n],fetch,now:()=>NOW,log:c=>logs.push(c),takenFixAt:FIX0});
  return {handler,seen,logs,ask:b=>post(handler,{action:'media-url',...b})};
};

test('media-url: when the item answer has no address, the 302 Location of /content is used; the token never goes there',async()=>{
  for(const address of [undefined,'',null]){
    const w=bare({address}),r=await w.ask({id:'P1'}),text=await r.text();
    assert.equal(r.status,200);assert.deepEqual(JSON.parse(text),{url:PRE,expires_in:3000,kind:'photo',mime:'image/jpeg',size:3,name:'a.jpg'});
    assert.ok(!text.includes(ACCESS));assert.equal(w.seen.length,1);
    assert.deepEqual(w.logs,['onedrive_media_url_absent']);
  }
  const play=bare();assert.equal((await read(await play.ask({id:'V1',purpose:'play'}))).url,PRE);
});

test('media-url: refusals stay the same before /content is asked — outside the folder, not a video, missing',async()=>{
  const w=bare();
  assert.equal((await w.ask({id:'OUT'})).status,403);
  assert.equal((await w.ask({id:'P1',purpose:'play'})).status,400);
  assert.equal((await w.ask({id:'NOPE'})).status,404);
  assert.equal(w.seen.length,0);
});

test('media-url: /content that is not a redirect, has no or a strange Location, is throttled or denied; logs tell which, without address, name or id',async()=>{
  const to=location=>()=>new Response(null,{status:302,headers:location?{location}:{}}),st=(status,headers={})=>()=>new Response('{}',{status,headers});
  const cases=[
    [st(200),502,'onedrive_media_unavailable','onedrive_media_url_content_no_redirect:200'],
    [to(''),502,'onedrive_media_unavailable','onedrive_media_url_content_absent'],
    [to('http://files.host.example.test/x?tempauth=leak'),502,'onedrive_media_unavailable','onedrive_media_url_content_refused:example.test'],
    [to('https://10.0.0.1/x'),502,'onedrive_media_unavailable','onedrive_media_url_content_refused:ip'],
    [to('https://u:p@a.b.example.test/x'),502,'onedrive_media_unavailable','onedrive_media_url_content_refused:example.test'],
    [to('/relative/P1'),502,'onedrive_media_unavailable','onedrive_media_url_content_refused:invalid'],
    [st(429,{'retry-after':'7'}),429,'onedrive_throttled','onedrive_media_url_content_throttled:429'],
    [st(401),424,'onedrive_auth_expired',null],[st(403),424,'onedrive_auth_expired',null],[st(404),404,'onedrive_item_missing',null],
  ];
  for(const [content,status,error,line] of cases){
    const w=bare({content}),r=await w.ask({id:'P1'}),d=await read(r);
    assert.equal(r.status,status,line||String(status));assert.equal(d.error,error);if(status===429)assert.equal(d.retry_after,7);
    assert.deepEqual(w.logs,['onedrive_media_url_absent',...(line?[line]:[])]);
    assert.ok(!/tempauth|files\.host|a\.b\.|10\.0|a\.jpg|P1/.test(w.logs.join('\n')));
  }
  // 주소가 왔지만 거절된 것은 다른 이름으로 남고, 다른 길로 돌아가지 않는다.
  const bad=bare({address:'http://files.host.example.test/x?tempauth=leak'});
  assert.equal((await bad.ask({id:'P1'})).status,502);assert.equal(bad.seen.length,0);assert.deepEqual(bad.logs,['onedrive_media_url_refused:example.test']);
});

test('photo-delete with ids: up to 50 in $batch, per-photo results, index rows move into the trash with their folder',async()=>{
  const itemById={};
  for(const id of ['A1','A2','A3','B1'])itemById[id]={id,name:'img-'+id+'.jpg',file:{mimeType:id==='A2'?'video/mp4':'image/jpeg'},parentReference:{id:id==='A1'?'F1!100':'S1',path:'/drive/root:/Pictures/Camera/2026'}};
  itemById.OUT={id:'OUT',file:{mimeType:'image/jpeg'},parentReference:{path:'/drive/root:/Elsewhere'}};
  const ctx=lib({ms:fakeMicrosoft({itemById,trashExists:true,moveReply:id=>id==='B1'?409:0})});
  const out=await read(await post(ctx.handler,{action:'photo-delete',ids:['A1','A2','A3','B1','OUT','MISSING','A1'],confirm:true}));
  assert.deepEqual(out,{deleted:false,moved:['A1','A2','A3'],failed:{B1:'move_failed',OUT:'outside',MISSING:'missing'}});
  assert.equal(trashCreates(ctx.ms).length,0,'the trash folder already exists (index row checked against OneDrive)');
  const rows=Object.fromEntries(ctx.admin.state.mem.tables.app_onedrive_photos.map(r=>[r.item_id,r]));
  assert.deepEqual(['A1','A2','A3'].map(id=>[rows[id].parent_id,rows[id].orig_parent_id,!!rows[id].trashed_at]),[[TRASH,'F1!100',true],[TRASH,'S1',true],[TRASH,'S1',true]]);
  assert.equal(rows.B1.parent_id,'S1');assert.equal(rows.B1.trashed_at,null);
  assert.deepEqual(ids(await read(await post(ctx.handler,{action:'library'}))),['T5','T4','T3','T2','T1','B1'],'trashed photos leave the library at once');
  assert.ok(ctx.ms.calls.filter(c=>c.url.endsWith('/$batch')).every(c=>JSON.parse(c.init.body).requests.length<=20));
});

test('Web2 trash: found again by name when the index lost it; a vanished trash folder is replaced; folder-toggle and folders-tree never show it',async()=>{
  // 색인에 휴지통 표시가 없고 원드라이브에는 이미 있음(다른 기기에서 만듦) → 만들기 409 → 이름으로 찾아 쓴다.
  const index=library();index.app_onedrive_folders=index.app_onedrive_folders.filter(f=>f.item_id!==TRASH);index.app_onedrive_photos=index.app_onedrive_photos.filter(p=>p.item_id!=='X1');
  const itemById={A1:{id:'A1',name:'a.jpg',file:{mimeType:'image/jpeg'},parentReference:{id:'F1!100',path:'/drive/root:/Pictures/Camera'}}};
  const ctx=make({admin:fakeAdmin({row:{...fresh},index}),ms:fakeMicrosoft({itemById,trashExists:true})});
  assert.equal((await post(ctx.handler,{action:'photo-delete',id:'A1',confirm:true})).status,200);
  // S68-02: 이미 있는 휴지통은 만들기 전에 이름(.노조+ 휴지통)으로 먼저 찾아 쓴다(만들기 요청 없음).
  assert.equal(trashCreates(ctx.ms).length,0);assert.ok(ctx.ms.calls.some(c=>c.url.includes(':/'+encodeURIComponent(TRASH_NAME)+':')));
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH).role,'trash');
  // 색인의 휴지통 폴더가 원드라이브에서 사라졌으면 표시를 떼고 새로 만든다.
  const gone=lib({ms:fakeMicrosoft({itemById:{A1:{...itemById.A1,parentReference:{...itemById.A1.parentReference}}}})});
  const r=await post(gone.handler,{action:'photo-delete',id:'A1',confirm:true});assert.equal(r.status,200);
  assert.equal(trashCreates(gone.ms).length,1);
  // 휴지통 폴더는 켤 수 없고 폴더 트리에 없다.
  const t=lib();
  assert.equal((await post(t.handler,{action:'folder-toggle',folder_id:TRASH,enabled:true})).status,404);
  const tree=await read(await post(t.handler,{action:'folders-tree'}));
  assert.deepEqual(tree.folders.map(f=>f.id).sort(),['OFF','S1']);assert.equal(tree.top.total,10,'switched-off folders still count, the trash does not');
});

test('BRAND-웹2흔적지우기·S69-42: 옛 이름(.Web2 휴지통) 휴지통은 새로 만들지 않고 이름만 .복둥닷컴 휴지통으로 바꾼다',async()=>{
  const A1=()=>({A1:{id:'A1',name:'a.jpg',file:{mimeType:'image/jpeg'},parentReference:{id:'F1!100',path:'/drive/root:/Pictures/Camera'}}});
  const oldTrash=()=>({id:TRASH,name:OLD_TRASH_NAME,folder:{},parentReference:{id:'F1!100',path:'/drive/root:/Pictures/Camera'}});
  const renames=ms=>ms.calls.filter(c=>c.init.method==='PATCH'&&c.url.includes('/items/'+encodeURIComponent(TRASH)+'?'));
  // ① 색인이 휴지통을 알고 있음(옛 이름) → 쓰면서 이름만 바꾼다.
  const known=lib({ms:fakeMicrosoft({itemById:{...A1(),[TRASH]:oldTrash()}})});
  assert.equal((await post(known.handler,{action:'photo-delete',id:'A1',confirm:true})).status,200);
  assert.equal(trashCreates(known.ms).length,0);assert.equal(renames(known.ms).length,1);
  assert.deepEqual(JSON.parse(renames(known.ms)[0].init.body),{name:TRASH_NAME});
  assert.equal(known.ms.calls.length>0&&known.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH).name,TRASH_NAME);
  // ② 색인이 휴지통을 잃음 + 원드라이브에 옛 이름 휴지통 → 옛 이름으로 찾아 쓰고 이름만 바꾼다(새 휴지통 안 만듦).
  const index=library();index.app_onedrive_folders=index.app_onedrive_folders.filter(f=>f.item_id!==TRASH);index.app_onedrive_photos=index.app_onedrive_photos.filter(p=>p.item_id!=='X1');
  const lost=make({admin:fakeAdmin({row:{...fresh},index}),ms:fakeMicrosoft({itemById:{...A1(),[TRASH]:oldTrash()}})});
  assert.equal((await post(lost.handler,{action:'photo-delete',id:'A1',confirm:true})).status,200);
  assert.equal(trashCreates(lost.ms).length,0);assert.ok(lost.ms.calls.some(c=>c.url.includes(':/'+encodeURIComponent(OLD_TRASH_NAME)+':')));
  assert.equal(renames(lost.ms).length,1);
  const row=lost.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH);assert.deepEqual([row.role,row.name],['trash',TRASH_NAME]);
  // ③ 새 이름도 옛 이름도 만들 수 없다(휴지통과 헷갈림).
  for(const name of [TRASH_NAME,OLD_TRASH_NAME])assert.equal((await import('../../supabase/functions/onedrive-photos/graph.ts')).cleanFolderName(name),null,name);
});

// S69-42(사용자 11/24 15:46): 휴지통 이름은 누구나(nojo_words여도) '.복둥닷컴 휴지통'. 옛 '.노조+ 휴지통'·'.Web2 휴지통'은 쓸 때 이름만 바꾸고
// (폴더 id·안 사진 그대로), 같은 자리에 '.복둥닷컴 휴지통'이 이미 있으면(409) 합치지 않고 옛 이름 그대로 쓴다. 허용 표는 더 묻지 않는다.
test('S69-42: 휴지통은 누구나 .복둥닷컴 휴지통 — 새로 만들 때·옛 이름 둘 다 쓸 때 바꿈·같은 이름이 있으면 그대로',async()=>{
  const {WORKON_TRASH_NAME,TRASH_OLD_NAMES,isTrashName,cleanFolderName}=await import('../../supabase/functions/onedrive-photos/graph.ts');
  const {FOLDER_NAMES}=await import('../../supabase/functions/_shared/brand-folders.mjs');
  assert.equal(WORKON_TRASH_NAME,TRASH_NAME);assert.equal(FOLDER_NAMES.photo_trash.now,TRASH_NAME,'서버 두 곳이 같은 이름');
  assert.deepEqual([...TRASH_OLD_NAMES],[...FOLDER_NAMES.photo_trash.olds]);
  const A1=()=>({A1:{id:'A1',name:'a.jpg',file:{mimeType:'image/jpeg'},parentReference:{id:'F1!100',path:'/drive/root:/Pictures/Camera'}}});
  const lostIndex=()=>{const index=library();index.app_onedrive_folders=index.app_onedrive_folders.filter(f=>f.item_id!==TRASH);index.app_onedrive_photos=index.app_onedrive_photos.filter(p=>p.item_id!=='X1');return index;};
  const withRpc=(admin,answer,rpcs=[])=>({...admin,rpc:async(fn,args)=>{rpcs.push([fn,args]);return answer;}});
  const created=ms=>trashCreates(ms).map(c=>JSON.parse(c.init.body).name);
  const renames=ms=>ms.calls.filter(c=>c.init.method==='PATCH'&&c.url.includes('/items/'+encodeURIComponent(TRASH)+'?'));
  // 새로 만들 때: 새 사용자·nojo_words(사용자)·확인 실패 모두 .복둥닷컴 휴지통.
  for(const answer of [{data:null,error:null},{data:WS,error:null},{data:null,error:{message:'x'}}]){
    const rpcs=[];
    const c=make({admin:withRpc(fakeAdmin({row:{...fresh},index:lostIndex()}),answer,rpcs),ms:fakeMicrosoft({itemById:A1()})});
    assert.equal((await post(c.handler,{action:'photo-delete',id:'A1',confirm:true})).status,200);
    assert.deepEqual(created(c.ms),[TRASH_NAME],JSON.stringify(answer));
    assert.deepEqual(rpcs,[],'허용 표를 묻지 않는다');
    assert.equal(c.admin.state.mem.tables.app_onedrive_folders.find(f=>f.role==='trash').name,TRASH_NAME);
  }
  // 옛 이름 둘(색인이 아는 휴지통) → 사진 지우기 때 이름만 바꾼다. 휴지통은 그대로(새로 안 만듦), 사진은 그 휴지통(같은 id)으로.
  for(const oldName of [NOJO_TRASH_NAME,OLD_TRASH_NAME,NOJO_TRASH_NAME.normalize('NFD')]){
    const old={id:TRASH,name:oldName,folder:{},parentReference:{id:'F1!100',path:'/drive/root:/Pictures/Camera'}};
    const t=lib({admin:withRpc(fakeAdmin({row:{...fresh},index:library()}),{data:WS,error:null}),ms:fakeMicrosoft({itemById:{...A1(),[TRASH]:old}})});
    assert.equal((await post(t.handler,{action:'photo-delete',id:'A1',confirm:true})).status,200);
    assert.equal(trashCreates(t.ms).length,0,oldName);
    assert.deepEqual(renames(t.ms).map(c=>JSON.parse(c.init.body)),[{name:TRASH_NAME}],oldName);
    assert.equal(t.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH).name,TRASH_NAME);
    assert.equal(t.ms.calls.some(c=>c.init.method==='DELETE'),false,'지우지 않는다');
  }
  // 색인이 휴지통을 잃음 + 원드라이브에 옛 .노조+ 휴지통 → 이름으로 찾아 같은 폴더를 쓰고 이름만 바꾼다.
  const nojo={id:TRASH,name:NOJO_TRASH_NAME,folder:{},parentReference:{id:'F1!100',path:'/drive/root:/Pictures/Camera'}};
  const lost=make({admin:fakeAdmin({row:{...fresh},index:lostIndex()}),ms:fakeMicrosoft({itemById:{...A1(),[TRASH]:nojo}})});
  assert.equal((await post(lost.handler,{action:'photo-delete',id:'A1',confirm:true})).status,200);
  assert.equal(trashCreates(lost.ms).length,0);assert.ok(lost.ms.calls.some(c=>c.url.includes(':/'+encodeURIComponent(NOJO_TRASH_NAME)+':')));
  assert.equal(renames(lost.ms).length,1);
  const row=lost.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH);assert.deepEqual([row.role,row.name],['trash',TRASH_NAME]);
  // 같은 자리에 .복둥닷컴 휴지통이 이미 있음(이름 바꾸기 409) → 합치지 않고 옛 이름 그대로 쓴다. 사진 지우기는 그대로 된다.
  const taken=lib({ms:fakeMicrosoft({itemById:{...A1(),[TRASH]:{...nojo,name:NOJO_TRASH_NAME}},patchReply:id=>id===TRASH?409:0})});
  assert.equal((await post(taken.handler,{action:'photo-delete',id:'A1',confirm:true})).status,200);
assert.equal(renames(taken.ms).length,1);assert.equal(trashCreates(taken.ms).length,0);
  assert.equal(taken.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH).name,TRASH_NAME,'색인 이름은 원래 값 그대로(바꾸지 못함)');
  // 이미 지금 이름이면 바꾸지 않는다.
  const now=lib({ms:fakeMicrosoft({itemById:A1(),trashExists:true})});
  assert.equal((await post(now.handler,{action:'photo-delete',id:'A1',confirm:true})).status,200);
  assert.equal(renames(now.ms).length,0);
  // 세 이름 모두 휴지통으로 알아보고, 사진 폴더 이름으로 만들 수 없다.
  for(const name of [TRASH_NAME,NOJO_TRASH_NAME,OLD_TRASH_NAME]){assert.equal(isTrashName(name),true,name);assert.equal(cleanFolderName(name),null,name);}
});

test('trash-list stamps photos moved in from the OneDrive app, sends ones over 30 days to the OneDrive recycle bin (20 per visit), lists the rest',async()=>{
  const index=library();
  index.app_onedrive_photos.push(prow('OLD1',TRASH,'2026-08-01T01:00:00Z',{trashed_at:'2026-09-01T00:00:00Z',orig_parent_id:'S1'}),prow('APP1',TRASH,'2026-10-01T01:00:00Z'));
  const itemById={OLD1:{id:'OLD1',file:{mimeType:'image/jpeg'},parentReference:{id:TRASH,path:'/drive/root:/Pictures/Camera/'+TRASH_NAME}}};
  const ctx=make({admin:fakeAdmin({row:{...fresh},index}),ms:fakeMicrosoft({itemById})});
  const out=await read(await post(ctx.handler,{action:'trash-list'}));
  assert.equal(out.purged,1);assert.deepEqual(out.items.map(i=>i.id),['APP1','X1']);
  assert.equal(out.items[0].trashed_at,new Date(NOW).toISOString());
  assert.deepEqual(out.items[1].from,{id:'S1',name:'2026'});assert.equal(out.items[1].purge_at,'2026-11-24T00:00:00.000Z');
  const dels=ctx.ms.calls.filter(c=>c.url.endsWith('/$batch')).flatMap(c=>JSON.parse(c.init.body).requests.filter(q=>q.method==='DELETE'));
  assert.deepEqual(dels.map(q=>q.url),['/me/drive/items/OLD1']);
  assert.ok(!ctx.admin.state.mem.tables.app_onedrive_photos.some(p=>p.item_id==='OLD1'));
  // 읽기 전용 권한이면 비우지 않고 목록만
  const ro=make({admin:fakeAdmin({row:{...fresh,scope:'files.read user.read'},index:library()}),ms:fakeMicrosoft()});
  assert.deepEqual((await read(await post(ro.handler,{action:'trash-list'}))).purged,0);assert.equal(ro.ms.calls.length,0);
  // 휴지통이 아직 없으면 빈 목록
  const none=make({admin:fakeAdmin({row:{...fresh}})});assert.deepEqual(await read(await post(none.handler,{action:'trash-list'})),{items:[],purged:0,truncated:false});
});

test('trash-restore moves back to the original folder (or the top folder when it is gone); trash-purge only touches the trash and needs confirm',async()=>{
  const index=library();
  index.app_onedrive_photos.push(prow('X2',TRASH,'2026-10-22T01:00:00Z',{trashed_at:'2026-10-25T00:00:00Z',orig_parent_id:'GONE'}));
  const inTrash=id=>({id,name:'img-'+id+'.jpg',file:{mimeType:'image/jpeg'},parentReference:{id:TRASH,path:'/drive/root:/Pictures/Camera/'+TRASH_NAME}});
  const itemById={X1:inTrash('X1'),X2:inTrash('X2'),A1:{id:'A1',file:{mimeType:'image/jpeg'},parentReference:{id:'F1!100',path:'/drive/root:/Pictures/Camera'}}};
  const ctx=make({admin:fakeAdmin({row:{...fresh},index}),ms:fakeMicrosoft({itemById,trashExists:true})});
  const out=await read(await post(ctx.handler,{action:'trash-restore',ids:['X1','X2','A1']}));
  assert.deepEqual(out,{restored:['X1','X2'].filter(Boolean).sort((a,b)=>a==='X1'?-1:1),failed:{A1:'not_in_trash'}});
  assert.deepEqual(moves(ctx.ms).map(q=>[q.url.split('?')[0],q.body.parentReference.id]).sort(),[['/me/drive/items/X1','S1'],['/me/drive/items/X2','F1!100']]);
  const rows=Object.fromEntries(ctx.admin.state.mem.tables.app_onedrive_photos.map(r=>[r.item_id,r]));
  assert.deepEqual([rows.X1.parent_id,rows.X1.trashed_at,rows.X1.orig_parent_id],['S1',null,null]);assert.equal(rows.X2.parent_id,'F1!100');
  assert.ok(ids(await read(await post(ctx.handler,{action:'library'}))).includes('X1'));
  // 바로 지우기: 휴지통 밖(A1)은 거절, confirm 없으면 400
  itemById.X3=inTrash('X3');ctx.admin.state.mem.tables.app_onedrive_photos.push(prow('X3',TRASH,'2026-10-23T01:00:00Z',{trashed_at:'2026-10-25T00:00:00Z'}));
  assert.equal((await post(ctx.handler,{action:'trash-purge',ids:['X3']})).status,400);
  const p=await read(await post(ctx.handler,{action:'trash-purge',ids:['X3','A1'],confirm:true}));
  assert.deepEqual(p,{purged:['X3'],failed:{A1:'not_in_trash'}});
  assert.ok(!ctx.admin.state.mem.tables.app_onedrive_photos.some(r=>r.item_id==='X3'));assert.ok(itemById.A1);
  const ro=make({admin:fakeAdmin({row:{...fresh,scope:'files.read user.read'},index:library()})});
  for(const action of ['trash-restore','trash-purge'])assert.deepEqual(await read(await post(ro.handler,{action,ids:['X1'],confirm:true})),{error:'onedrive_reconnect_needed'});
  const none=make({admin:fakeAdmin({row:{...fresh}})});assert.equal((await post(none.handler,{action:'trash-restore',ids:['X1']})).status,404);
});

test('delta indexing: videos, size, location, sha1 and screenshots fill the new columns; the trash folder is found by name and its photos keep their trash columns',async()=>{
  const vid={id:'V1',name:'clip.mov',size:2048,file:{mimeType:'video/quicktime',hashes:{sha1Hash:'0123456789ABCDEF0123456789ABCDEF01234567'}},video:{duration:42000,width:1920,height:1080},
    location:{latitude:37.5,longitude:127.0},fileSystemInfo:{createdDateTime:'2026-10-13T01:00:00Z'},parentReference:{id:'F1!100'}};
  const shot={...pic('S1X','F1!100'),name:'Screenshot_20261013-100000.png',file:{mimeType:'image/png'},image:{width:1080,height:2400},location:{latitude:95,longitude:1}};
  const ms=fakeMicrosoft({deltaPages:[[topItem,vid,shot,dir(TRASH,'F1!100',TRASH_NAME),pic('IN1',TRASH),{...pic('DOC','F1!100'),file:{mimeType:'application/pdf'}}]]});
  const ctx=make({ms,admin:fakeAdmin({row:{...connected},index:{app_onedrive_photos:[prow('IN1',TRASH,'2026-10-13T01:00:00Z',{trashed_at:'2026-10-20T00:00:00Z',orig_parent_id:'S1'})]}})});
  await post(ctx.handler,{action:'sync'});
  const rows=Object.fromEntries(ctx.admin.state.mem.tables.app_onedrive_photos.map(r=>[r.item_id,r]));
  assert.deepEqual([rows.V1.kind,rows.V1.mime,rows.V1.size_bytes,rows.V1.width,rows.V1.height,rows.V1.duration_ms,rows.V1.sha1,rows.V1.lat,rows.V1.lon,rows.V1.approx],
    ['video','video/quicktime',2048,1920,1080,42000,'0123456789abcdef0123456789abcdef01234567',37.5,127,true]);
  assert.deepEqual([rows.S1X.kind,rows.S1X.screenshot,rows.S1X.lat,rows.S1X.lon,rows.S1X.width],['photo',true,null,null,1080],'an out-of-range location is dropped');
  assert.ok(!rows.DOC);
  assert.deepEqual([rows.IN1.parent_id,rows.IN1.trashed_at,rows.IN1.orig_parent_id],[TRASH,'2026-10-20T00:00:00Z','S1'],'trash columns kept while the photo stays in the trash');
  const trash=ctx.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH);assert.deepEqual([trash.role,trash.enabled],['trash',false]);
  // 원드라이브 앱에서 휴지통 밖으로 꺼내면 휴지통 칸이 비워진다
  ctx.admin.state.row.index_lock_until=null;
  const out=make({ms:fakeMicrosoft({deltaChanges:[pic('IN1','F1!100')]}),admin:ctx.admin});
  await post(out.handler,{action:'sync'});
  const in1=ctx.admin.state.mem.tables.app_onedrive_photos.find(r=>r.item_id==='IN1');
  assert.deepEqual([in1.parent_id,in1.trashed_at,in1.orig_parent_id],['F1!100',null,null]);
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH).role,'trash','the folder keeps its trash mark');
  // 일기 날짜 화면에는 사진만(동영상·휴지통 제외)
  const diary=await read(await post(out.handler,{action:'photos',month:'2026-10'}));
  assert.deepEqual(Object.values(diary.days).flat().map(p=>p.id).sort(),['IN1','S1X']);
});

// ── 사진 메뉴 ②(폴더 보기): 새 폴더·이름 바꾸기·폴더 옮기기·빈 폴더 지우기·여러 장 폴더로 옮기기 ──
// 원드라이브 쪽 폴더: 맨 위 Camera(F1!100) 아래 2026(S1)·숨김(OFF)·휴지통. 사진은 library()와 같은 자리.
function folderGraph(){
  const top='/drive/root:/Pictures/Camera';
  const itemById={
    'F1!100':{id:'F1!100',name:'Camera',folder:{},parentReference:{id:'PIC',path:'/drive/root:/Pictures'}},
    S1:{id:'S1',name:'2026',folder:{},parentReference:{id:'F1!100',path:top}},
    OFF:{id:'OFF',name:'숨김',folder:{},parentReference:{id:'F1!100',path:top}},
    [TRASH]:{id:TRASH,name:TRASH_NAME,folder:{},parentReference:{id:'F1!100',path:top}},
  };
  for(const [id,parent] of [['A1','F1!100'],['A2','S1'],['A3','S1'],['B1','S1'],['H1','OFF']])
    itemById[id]={id,name:'img-'+id+'.jpg',file:{mimeType:'image/jpeg'},parentReference:{id:parent,path:parent==='F1!100'?top:top+'/'+itemById[parent].name}};
  itemById.X1={id:'X1',name:'img-X1.jpg',file:{mimeType:'image/jpeg'},parentReference:{id:TRASH,path:top+'/'+TRASH_NAME}};
  itemById.OUT={id:'OUT',name:'o.jpg',file:{mimeType:'image/jpeg'},parentReference:{id:'ELSE',path:'/drive/root:/Elsewhere'}};
  return itemById;
}
const folderCtx=(opts={})=>{const itemById=folderGraph();return {...lib({ms:fakeMicrosoft({itemById,trashExists:false,...opts})}),itemById};};
const graphWrites=ms=>ms.calls.filter(c=>['POST','PATCH','DELETE'].includes(c.init.method)&&!c.url.endsWith('/$batch')&&c.url.startsWith('https://graph.microsoft.com/'));

test('folder-create: a new folder inside the chosen folder (OneDrive and the index), same name refused, bad names and folders outside or in the trash refused',async()=>{
  const ctx=folderCtx();
  const out=await read(await post(ctx.handler,{action:'folder-create',parent_id:'S1',name:' 여행 '}));
  assert.equal(out.folder.name,'여행');assert.equal(out.folder.parent_id,'S1');assert.match(out.folder.id,/^NEW!/);
  const row=ctx.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===out.folder.id);
  assert.deepEqual([row.parent_id,row.name,row.enabled],['S1','여행',true]);
  const tree=await read(await post(ctx.handler,{action:'folders-tree'}));
  assert.ok(tree.folders.some(f=>f.id===out.folder.id&&f.parent_id==='S1'));
  // 같은 이름이 이미 있으면 덮어쓰지 않고 409
  const again=await post(ctx.handler,{action:'folder-create',parent_id:'S1',name:'여행'});
  assert.equal(again.status,409);assert.deepEqual(await read(again),{error:'onedrive_name_taken'});
  // 이름 규칙·요청 모양: Microsoft에 묻지 않고 400
  const before=ctx.ms.calls.length;
  for(const name of ['','   ','a/b','a:b','끝점.',TRASH_NAME,'x'.repeat(201),'a\u0001b',7])
    assert.equal((await post(ctx.handler,{action:'folder-create',parent_id:'S1',name})).status,400,String(name));
  assert.equal((await post(ctx.handler,{action:'folder-create',parent_id:'../x',name:'a'})).status,400);
  assert.equal(ctx.ms.calls.length,before);
  // 휴지통 안·색인에 없는 폴더 안에는 만들지 않음(404), 원드라이브 경로가 고른 폴더 밖이면 403
  assert.equal((await post(ctx.handler,{action:'folder-create',parent_id:TRASH,name:'a'})).status,404);
  assert.equal((await post(ctx.handler,{action:'folder-create',parent_id:'NOPE',name:'a'})).status,404);
  ctx.admin.state.mem.tables.app_onedrive_folders.push(frow('ELSE','F1!100','딴곳'));
  ctx.itemById.ELSE={id:'ELSE',name:'딴곳',folder:{},parentReference:{id:'ROOT',path:'/drive/root:/Elsewhere'}};
  assert.equal((await post(ctx.handler,{action:'folder-create',parent_id:'ELSE',name:'a'})).status,403);
  // 읽기 전용 권한이면 424 다시 연결
  const ro=make({admin:fakeAdmin({row:{...fresh,scope:'files.read user.read'},index:library()})});
  assert.deepEqual(await read(await post(ro.handler,{action:'folder-create',parent_id:'S1',name:'a'})),{error:'onedrive_reconnect_needed'});
  assert.equal(ro.ms.calls.length,0);
});

test('folder-rename and folder-move: never the chosen top folder, never into itself or below, never overwrite, index follows',async()=>{
  const ctx=folderCtx();
  assert.deepEqual(await read(await post(ctx.handler,{action:'folder-rename',folder_id:'S1',name:'2026 가을'})),{folder:{id:'S1',name:'2026 가을'}});
  assert.equal(ctx.itemById.S1.name,'2026 가을');
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id==='S1').name,'2026 가을');
  assert.equal((await post(ctx.handler,{action:'folder-rename',folder_id:'F1!100',name:'x'})).status,400,'the chosen top folder keeps its name');
  assert.equal((await post(ctx.handler,{action:'folder-rename',folder_id:TRASH,name:'x'})).status,404);
  const taken=folderCtx({patchReply:()=>409});
  assert.deepEqual(await read(await post(taken.handler,{action:'folder-rename',folder_id:'S1',name:'숨김'})),{error:'onedrive_name_taken'});
  // 옮기기: OFF → S1 아래
  const m=await read(await post(ctx.handler,{action:'folder-move',folder_id:'OFF',parent_id:'S1'}));
  assert.deepEqual(m,{folder:{id:'OFF',parent_id:'S1'},moved:true});
  assert.equal(ctx.itemById.OFF.parentReference.id,'S1');
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id==='OFF').parent_id,'S1');
  // 자기 자신·자기 아래(OFF는 이제 S1 아래)·맨 위 폴더는 거절, 이미 그 자리면 원드라이브에 묻지 않음
  const n=graphWrites(ctx.ms).length;
  assert.equal((await post(ctx.handler,{action:'folder-move',folder_id:'S1',parent_id:'S1'})).status,400);
  assert.equal((await post(ctx.handler,{action:'folder-move',folder_id:'S1',parent_id:'OFF'})).status,400);
  assert.equal((await post(ctx.handler,{action:'folder-move',folder_id:'F1!100',parent_id:'S1'})).status,400);
  assert.equal((await post(ctx.handler,{action:'folder-move',folder_id:'S1',parent_id:TRASH})).status,404);
  assert.deepEqual(await read(await post(ctx.handler,{action:'folder-move',folder_id:'OFF',parent_id:'S1'})),{folder:{id:'OFF',parent_id:'S1'},moved:false});
  assert.equal(graphWrites(ctx.ms).length,n);
});

test('folder-delete: only an empty folder (no sub-folder, no indexed photo, no other file on OneDrive), needs confirm, goes to the OneDrive recycle bin',async()=>{
  const ctx=folderCtx({items:{}});
  assert.equal((await post(ctx.handler,{action:'folder-delete',folder_id:'S1'})).status,400,'confirm is required');
  assert.deepEqual(await read(await post(ctx.handler,{action:'folder-delete',folder_id:'S1',confirm:true})),{error:'onedrive_folder_not_empty'});
  assert.equal((await post(ctx.handler,{action:'folder-delete',folder_id:'F1!100',confirm:true})).status,400);
  const made=await read(await post(ctx.handler,{action:'folder-create',parent_id:'S1',name:'빈 폴더'}));
  // 원드라이브에 사진 아닌 파일이 있으면 지우지 않는다
  const withDoc=folderCtx({items:{[made.folder.id]:[{id:'DOC1'}]}});
  withDoc.admin.state.mem.tables.app_onedrive_folders.push(frow(made.folder.id,'S1','빈 폴더'));
  withDoc.itemById[made.folder.id]={id:made.folder.id,name:'빈 폴더',folder:{},parentReference:{id:'S1',path:'/drive/root:/Pictures/Camera/2026'}};
  assert.deepEqual(await read(await post(withDoc.handler,{action:'folder-delete',folder_id:made.folder.id,confirm:true})),{error:'onedrive_folder_not_empty'});
  assert.ok(!withDoc.ms.calls.some(c=>c.init.method==='DELETE'));
  // 정말 빈 폴더: DELETE 한 번, 색인 줄도 빠짐
  const empty=folderCtx({items:{[made.folder.id]:[]}});
  empty.admin.state.mem.tables.app_onedrive_folders.push(frow(made.folder.id,'S1','빈 폴더'));
  empty.itemById[made.folder.id]=withDoc.itemById[made.folder.id];
  assert.deepEqual(await read(await post(empty.handler,{action:'folder-delete',folder_id:made.folder.id,confirm:true})),{deleted:true});
  assert.deepEqual(empty.ms.calls.filter(c=>c.init.method==='DELETE').map(c=>c.url),['https://graph.microsoft.com/v1.0/me/drive/items/'+encodeURIComponent(made.folder.id)]);
  assert.ok(!empty.admin.state.mem.tables.app_onedrive_folders.some(f=>f.item_id===made.folder.id));
});

// PHOTO-폴더스위치 ②: contents:true면 사진·하위 폴더가 든 폴더도 폴더째 원드라이브 휴지통으로. 색인은 그 폴더 나무의 줄만 지운다. Web2 휴지통이 든 폴더·맨 위는 거절.
test('folder-delete contents: a folder with photos and sub-folders goes to the recycle bin whole; index rows of that subtree only; trash or top refused',async()=>{
  const ctx=folderCtx();
  ctx.admin.state.mem.tables.app_onedrive_folders.push(frow('SUB','S1','안쪽'));
  ctx.admin.state.mem.tables.app_onedrive_photos.push(prow('C1','SUB','2026-10-10T01:00:00Z'));
  assert.equal((await post(ctx.handler,{action:'folder-delete',folder_id:'S1',contents:true})).status,400,'confirm is still required');
  assert.equal((await post(ctx.handler,{action:'folder-delete',folder_id:'F1!100',confirm:true,contents:true})).status,400,'the top folder is never deleted');
  assert.deepEqual(await read(await post(ctx.handler,{action:'folder-delete',folder_id:'S1',confirm:true,contents:true})),{deleted:true,folders:2});
  assert.deepEqual(ctx.ms.calls.filter(c=>c.init.method==='DELETE').map(c=>c.url),['https://graph.microsoft.com/v1.0/me/drive/items/S1']);
  const t=ctx.admin.state.mem.tables;
  assert.deepEqual(t.app_onedrive_folders.map(f=>f.item_id).sort(),['F1!100','OFF',TRASH].sort());
  assert.deepEqual(t.app_onedrive_photos.map(p=>p.item_id).sort(),['A1','H1','T1','T2','T3','T4','T5','X1'].sort(),'photos of S1 and SUB are gone, the Web2 trash photo stays');
  // Web2 휴지통이 그 폴더 안(바로 아래)이면 지우지 않는다.
  const withBin=folderCtx();
  withBin.admin.state.mem.tables.app_onedrive_folders.find(f=>f.item_id===TRASH).parent_id='S1';
  assert.deepEqual(await read(await post(withBin.handler,{action:'folder-delete',folder_id:'S1',confirm:true,contents:true})),{error:'onedrive_folder_has_trash'});
  assert.ok(!withBin.ms.calls.some(c=>c.init.method==='DELETE'));
});

test('photos-move: many photos into one folder in $batch, original folder in the answer (for undo), all refused when one is outside, trash photos and the trash folder refused',async()=>{
  const ctx=folderCtx();
  const out=await read(await post(ctx.handler,{action:'photos-move',ids:['A1','A2','H1','X1','MISSING'],parent_id:'OFF'}));
  assert.deepEqual(out.moved.map(m=>[m.id,m.from]).sort(),[['A1','F1!100'],['A2','S1'],['H1','OFF']]);
  assert.deepEqual(out.failed,{X1:'in_trash',MISSING:'missing'});
  assert.deepEqual(moves(ctx.ms).map(q=>[q.url.split('?')[0],q.body.parentReference.id]).sort(),[['/me/drive/items/A1','OFF'],['/me/drive/items/A2','OFF']],'already there = no move');
  const rows=Object.fromEntries(ctx.admin.state.mem.tables.app_onedrive_photos.map(r=>[r.item_id,r]));
  assert.deepEqual([rows.A1.parent_id,rows.A2.parent_id,rows.X1.parent_id],['OFF','OFF',TRASH]);
  // 되돌리기 = 같은 동작으로 원래 폴더에
  const back=await read(await post(ctx.handler,{action:'photos-move',ids:['A2'],parent_id:'S1'}));
  assert.deepEqual(back.moved.map(m=>[m.id,m.from]),[['A2','OFF']]);
  // 하나라도 고른 폴더 밖이면 하나도 옮기지 않음
  const n=moves(ctx.ms).length;
  const bad=await post(ctx.handler,{action:'photos-move',ids:['A1','OUT'],parent_id:'S1'});
  assert.equal(bad.status,403);assert.equal(moves(ctx.ms).length,n);
  // 휴지통·없는 폴더로는 옮기지 않음, 모양 검사
  assert.equal((await post(ctx.handler,{action:'photos-move',ids:['A1'],parent_id:TRASH})).status,404);
  assert.equal((await post(ctx.handler,{action:'photos-move',ids:[],parent_id:'S1'})).status,400);
  assert.equal((await post(ctx.handler,{action:'photos-move',ids:Array.from({length:51},(_,i)=>'P'+i),parent_id:'S1'})).status,400);
  assert.equal((await post(ctx.handler,{action:'photos-move',ids:['A1']})).status,400);
  assert.ok(ctx.ms.calls.filter(c=>c.url.endsWith('/$batch')).every(c=>JSON.parse(c.init.body).requests.length<=20));
  const ro=make({admin:fakeAdmin({row:{...fresh,scope:'files.read user.read'},index:library()})});
  assert.deepEqual(await read(await post(ro.handler,{action:'photos-move',ids:['A1'],parent_id:'S1'})),{error:'onedrive_reconnect_needed'});
});

// ── 찍은 시각(2026-10-29): Graph photo.takenDateTime은 카메라 벽시계(한국 시각)에 'Z'만 붙여 준다 ──
test('taken time: camera clock is read as Seoul wall time, created time (approx) stays UTC, the screen label shows the same wall time and day',async()=>{
  const {cameraClockToUtc,takenOf}=await import('../../supabase/functions/onedrive-photos/graph.ts');
  const {takenLabel}=await import('../../app/diary-onedrive.js');
  const shot=at=>({id:'X',file:{mimeType:'image/jpeg'},photo:{takenDateTime:at}});
  // 한국에서 10:00에 찍은 사진 → 진짜 UTC 01:00, 화면 10:00, 같은 날
  const a=takenOf(shot('2026-10-29T10:00:00Z'));
  assert.deepEqual(a,{at:'2026-10-29T01:00:00.000Z',approx:false});
  assert.equal(seoulDay(a.at),'2026-10-29');assert.equal(takenLabel({taken_at:a.at,approx:false}),'10:00');
  // 23:30 사진도 같은 날(옛 규칙은 다음 날 08:30으로 넘겼다)
  const b=takenOf(shot('2026-10-29T23:30:00Z'));
  assert.equal(seoulDay(b.at),'2026-10-29');assert.equal(takenLabel({taken_at:b.at,approx:false}),'23:30');
  // 자정 직후·밀리초·시간대 없는 값
  assert.equal(seoulDay(takenOf(shot('2026-10-30T00:05:00Z')).at),'2026-10-30');
  assert.equal(cameraClockToUtc('2026-10-29T10:00:00.250Z'),'2026-10-29T01:00:00.250Z');
  assert.equal(cameraClockToUtc('2026-10-29T10:00:00'),'2026-10-29T01:00:00.000Z');
  // 시간대를 밝힌 값은 그대로 믿는다
  assert.equal(cameraClockToUtc('2026-10-29T10:00:00+02:00'),'2026-10-29T08:00:00.000Z');
  // 모양이 이상하면 찍은 시각을 버리고 파일 생성 시각(approx)으로
  for(const bad of ['x','2026-13-01T00:00:00Z','2026-10-29',null,42])assert.equal(cameraClockToUtc(bad),null,String(bad));
  // 파일 생성 시각(approx 줄)은 진짜 UTC라 바꾸지 않는다
  const c=takenOf({id:'Y',file:{mimeType:'image/jpeg'},fileSystemInfo:{createdDateTime:'2026-10-29T01:00:00Z'}});
  assert.deepEqual(c,{at:'2026-10-29T01:00:00Z',approx:true});assert.equal(takenLabel({taken_at:c.at,approx:true}),'대략 10:00');
  const d=takenOf({id:'Z',file:{mimeType:'image/jpeg'},photo:{takenDateTime:'nope'},fileSystemInfo:{createdDateTime:'2026-10-29T14:30:00Z'}});
  assert.deepEqual(d,{at:'2026-10-29T14:30:00Z',approx:true});assert.equal(seoulDay(d.at),'2026-10-29');
});

test('taken time: the index stores the real time; library and day lists give it back unchanged (no double +9)',async()=>{
  const ms=fakeMicrosoft({deltaPages:[[topItem,pic('E1','F1!100','2026-10-13T16:00:00Z'),pic('E2','F1!100','2026-10-13T09:15:00Z')]]});
  const ctx=make({ms});
  await post(ctx.handler,{action:'sync'});
  const rows=Object.fromEntries(ctx.admin.state.mem.tables.app_onedrive_photos.map(r=>[r.item_id,r]));
  assert.equal(rows.E1.taken_at,'2026-10-13T07:00:00.000Z');assert.equal(rows.E1.taken_day,'2026-10-13','16:00 photo stays on its day');
  assert.equal(rows.E2.taken_at,'2026-10-13T00:15:00.000Z');assert.equal(rows.E2.taken_day,'2026-10-13');
  const {takenLabel}=await import('../../app/diary-onedrive.js');
  const month=await read(await post(ctx.handler,{action:'photos',month:'2026-10'}));
  assert.deepEqual(month.days['2026-10-13'].map(p=>[p.id,takenLabel(p)]),[['E2','09:15'],['E1','16:00']]);
  const lib=await read(await post(ctx.handler,{action:'library'}));
  assert.deepEqual(lib.items.map(p=>[p.id,p.day,takenLabel(p)]),[['E1','2026-10-13','16:00'],['E2','2026-10-13','09:15']]);
});

test('taken time: an index finished before the fix is walked again from the start once; rows get the real time, rows OneDrive no longer has are swept',async()=>{
  const FIX='2026-10-25T00:00:00Z',OLD='2026-10-20T00:00:00Z';
  const old=(item_id,parent_id,taken_at,day)=>({workspace_id:WS,item_id,parent_id,name:'img-'+item_id+'.jpg',taken_at,approx:false,taken_day:day,updated_at:OLD,kind:'photo',trashed_at:null});
  const index={
    app_onedrive_folders:[{workspace_id:WS,item_id:'F1!100',parent_id:null,name:'카메라',enabled:true,updated_at:OLD},
      {workspace_id:WS,item_id:'S1',parent_id:'F1!100',name:'2025',enabled:false,updated_at:OLD},
      {workspace_id:WS,item_id:'GONEDIR',parent_id:'F1!100',name:'지운 폴더',enabled:true,updated_at:OLD}],
    // 옛 규칙으로 적힌 줄: 16:00(카메라) 사진이 '16:00Z'로, 다음 날로 묶여 있다
    app_onedrive_photos:[old('P0','F1!100','2026-10-13T16:00:00Z','2026-10-14'),old('GONE','F1!100','2026-10-13T01:00:00Z','2026-10-13')],
  };
  const row={...connected,index_done_at:OLD,synced_at:'2026-10-26T02:59:00Z',delta_link:'https://graph.microsoft.com/v1.0/me/drive/items/F1!100/delta?token=latest'};
  const ms=fakeMicrosoft({deltaPages:[[topItem,dir('S1','F1!100','2025'),pic('P0','F1!100','2026-10-13T16:00:00Z'),pic('P1','S1')]]});
  const ctx=make({admin:fakeAdmin({row,index}),ms,takenFixAt:FIX});
  // 방금 받은 색인이라도(10분 안) 옛 규칙이면 달 조회가 다시 받기를 시작한다
  const out=await read(await post(ctx.handler,{action:'photos',month:'2026-10'}));
  assert.equal(out.indexing,false);
  const deltaCalls=ms.calls.filter(c=>c.url.includes('/delta'));
  assert.ok(deltaCalls.length>=1&&!new URL(deltaCalls[0].url).searchParams.has('token'),'starts from the first page, not the saved delta link');
  const photos=Object.fromEntries(ctx.admin.state.mem.tables.app_onedrive_photos.map(r=>[r.item_id,r]));
  assert.deepEqual(Object.keys(photos).sort(),['P0','P1'],'GONE swept');
  assert.equal(photos.P0.taken_at,'2026-10-13T07:00:00.000Z');assert.equal(photos.P0.taken_day,'2026-10-13');
  assert.deepEqual(out.days['2026-10-13'].map(p=>p.id),['P0'],'P1 is in a folder switched off');assert.equal(out.days['2026-10-14'],undefined);
  const folders=Object.fromEntries(ctx.admin.state.mem.tables.app_onedrive_folders.map(r=>[r.item_id,r]));
  assert.deepEqual(Object.keys(folders).sort(),['F1!100','S1'],'deleted folder swept, top kept');
  assert.equal(folders.S1.enabled,false,'folder on/off choice kept');
  assert.equal(ctx.admin.state.row.index_done_at,new Date(NOW).toISOString());assert.match(ctx.admin.state.row.delta_link,/token=latest$/);
  // 한 번만: 다음 받기는 저장한 변경 주소로 이어 간다
  ms.calls.length=0;
  assert.deepEqual(await read(await post(ctx.handler,{action:'sync'})),{more:false,indexing:false,changed:0},'바뀐 것 없음');
  assert.ok(ms.calls.filter(c=>c.url.includes('/delta')).every(c=>new URL(c.url).searchParams.get('token')==='latest'));
  assert.deepEqual(ctx.admin.state.mem.tables.app_onedrive_photos.map(r=>r.item_id).sort(),['P0','P1']);
});

test('taken time: the re-walk spreads over requests like a first index (indexing:true until done) and keeps rows visible meanwhile',async()=>{
  const FIX='2026-10-25T00:00:00Z',OLD='2026-10-20T00:00:00Z';
  const index={app_onedrive_folders:[{workspace_id:WS,item_id:'F1!100',parent_id:null,name:'카메라',enabled:true,updated_at:OLD}],
    app_onedrive_photos:Array.from({length:20},(_,i)=>({workspace_id:WS,item_id:'Q'+i,parent_id:'F1!100',name:'q.jpg',taken_at:'2026-10-13T01:00:00Z',approx:false,taken_day:'2026-10-13',updated_at:OLD,kind:'photo',trashed_at:null}))};
  const pages=Array.from({length:20},(_,i)=>[pic('Q'+i,'F1!100')]);pages[0].unshift(topItem);
  const row={...connected,index_done_at:OLD,synced_at:OLD,delta_link:'https://graph.microsoft.com/v1.0/me/drive/items/F1!100/delta?token=latest'};
  const ctx=make({admin:fakeAdmin({row,index}),ms:fakeMicrosoft({deltaPages:pages}),takenFixAt:FIX});
  assert.deepEqual(await read(await post(ctx.handler,{action:'sync'})),{more:true,indexing:true,changed:15});
  assert.equal(ctx.admin.state.row.index_done_at,null);assert.equal(ctx.admin.state.row.delta_link,null);
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.length,20,'nothing removed mid-walk');
  assert.deepEqual(await read(await post(ctx.handler,{action:'sync'})),{more:false,indexing:false,changed:5});
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.length,20);
  assert.ok(ctx.admin.state.mem.tables.app_onedrive_photos.every(r=>r.taken_at==='2026-10-12T16:00:00.000Z'&&r.taken_day==='2026-10-13'));
});

// PHOTO-폴더스위치(요청함 10/31 11:04): 원드라이브 전체 보기. 고른 폴더와 지금 보이던 하위 폴더는 켜진 채 옮기고, 그 밖·새 폴더는 꺼진 채.
test('whole-drive: the chosen folder and its visible sub-folders stay on, hidden ones and new folders start off, every switch stands alone',async()=>{
  const ms=fakeMicrosoft({deltaPages:tree(),itemById:{'F1!100':{id:'F1!100',name:'카메라',folder:{},parentReference:{id:'PIC!1',path:'/drive/root:/Pictures'}},
    'PIC!1':{id:'PIC!1',name:'Pictures',folder:{},parentReference:{id:'ROOT!1',path:'/drive/root:'}}}});
  const ctx=make({ms});await post(ctx.handler,{action:'sync'});
  await post(ctx.handler,{action:'folder-toggle',folder_id:'S2',enabled:false});
  const days=async()=>(await read(await post(ctx.handler,{action:'photos',month:'2026-10'}))).days['2026-10-13']?.map(p=>p.id)||[];
  assert.deepEqual(await days(),['P0','P1'],'before: S2 off hides S2 and S21');
  assert.deepEqual(await read(await post(ctx.handler,{action:'whole-drive'})),{whole:true,changed:true});
  const row=ctx.admin.state.row;
  assert.deepEqual([row.folder_id,row.folder_name,row.folder_path,row.delta_link,row.index_done_at],['ROOT!1','OneDrive','/drive/root:',null,null]);
  const f=id=>ctx.admin.state.mem.tables.app_onedrive_folders.find(x=>x.item_id===id);
  assert.deepEqual([f('F1!100').enabled,f('F1!100').parent_id,f('S1').enabled,f('S2').enabled,f('S21').enabled,f('PIC!1').enabled,f('PIC!1').parent_id],
    [true,'PIC!1',true,false,false,false,'ROOT!1'],'what was visible stays on, the rest is off; the parent chain is ready before re-indexing');
  assert.deepEqual(await read(await post(ctx.handler,{action:'whole-drive'})),{whole:true,changed:false},'only once');
  // 다시 받는 동안(색인 비움 없음)과 다 받은 뒤 모두 같은 사진이 보인다. 루트부터 받은 새 폴더는 꺼진 채 들어온다.
  ms.calls.length=0;
  const rootPages=[[{id:'ROOT!1',name:'root',folder:{},root:{}},dir('PIC!1','ROOT!1','Pictures'),dir('DOC!1','ROOT!1','문서'),...tree()[0],pic('R0','ROOT!1'),pic('D0','DOC!1')]];
  const ms2=fakeMicrosoft({deltaPages:rootPages});
  const ctx2={admin:ctx.admin,ms:ms2,handler:createOneDriveHandler(ctx.admin,{fullApp:FULL_APP,env:n=>ENV[n],fetch:ms2.fetch,now:()=>NOW,log:()=>{},takenFixAt:FIX0})};
  await post(ctx2.handler,{action:'sync'});
  assert.ok(ms2.calls.some(c=>c.url.includes('/me/drive/items/ROOT!1/delta')),'the index now walks from the drive root');
  assert.deepEqual([f('DOC!1').enabled,f('ROOT!1').enabled,f('F1!100').enabled,f('S1').enabled],[false,false,true,true],'new folders and the root start off; kept switches are not overwritten');
  assert.deepEqual((await read(await post(ctx2.handler,{action:'photos',month:'2026-10'}))).days['2026-10-13'].map(p=>p.id),['P0','P1']);
  const t=await read(await post(ctx2.handler,{action:'folders-tree'}));
  assert.deepEqual([t.whole,t.top.id,t.top.enabled],[true,'ROOT!1',false]);
  // 스위치는 폴더마다 따로: 위 폴더(S2)가 꺼져도 S21을 켜면 S21 사진이 보인다. 루트도 켜고 끌 수 있다.
  await post(ctx2.handler,{action:'folder-toggle',folder_id:'S21',enabled:true});
  await post(ctx2.handler,{action:'folder-toggle',folder_id:'ROOT!1',enabled:true});
  assert.deepEqual((await read(await post(ctx2.handler,{action:'photos',month:'2026-10'}))).days['2026-10-13'].map(p=>p.id),['P0','P1','P3','R0']);
  await post(ctx2.handler,{action:'folder-toggle',folder_id:'F1!100',enabled:false});
  assert.deepEqual((await read(await post(ctx2.handler,{action:'photos',month:'2026-10'}))).days['2026-10-13'].map(p=>p.id),['P1','P3','R0'],'turning a folder off hides only its own photos');
  // 폴더 하나로 좁히기는 더 받지 않는다.
  assert.equal((await post(ctx2.handler,{action:'folder-set',folder_id:'F1!100'})).status,409);
  // 다시 연결해도 폴더 스위치는 남는다(사진 줄만 비움).
  const fin=await post(ctx2.handler,{action:'auth-finish',code:'synthetic-code-123',state:await startState(ctx2.handler)});assert.equal(fin.status,200,await fin.clone().text());
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_photos.length,0);assert.equal(f('S21').enabled,true);
});

test('whole-drive: a fresh connection (no folder yet) just points at the root; not connected is 424',async()=>{
  const ctx=make({admin:fakeAdmin({row:{...connected,folder_id:null,folder_name:null,folder_path:null}})});
  assert.deepEqual(await read(await post(ctx.handler,{action:'whole-drive'})),{whole:true,changed:true});
  assert.deepEqual([ctx.admin.state.row.folder_id,ctx.admin.state.row.folder_path],['ROOT!1','/drive/root:']);
  assert.equal(ctx.admin.state.mem.tables.app_onedrive_folders.length,0);
  assert.equal((await read(await post(ctx.handler,{action:'status'}))).whole,true);
  const none=make({admin:fakeAdmin()});
  assert.equal((await post(none.handler,{action:'whole-drive'})).status,424);
});

// ---- S47-16 PHOTO-폰지우기안전장치: copy-check · trash-log · trash-watch · trash-seen ----
function copyGraph(){
  const inCam={id:'F1!100',path:'/drive/root:/Pictures/Camera'};
  const itemById={
    C1:{id:'C1',name:'a.jpg',size:1000,file:{mimeType:'image/jpeg'},image:{width:4000,height:3000},photo:{takenDateTime:'2026-11-08T10:00:00'},parentReference:inCam},
    C2:{id:'C2',name:'b.jpg',size:2000,file:{mimeType:'image/jpeg'},image:{width:4000,height:3000},photo:{takenDateTime:'2026-11-08T10:00:00'},parentReference:inCam},
    // S56-46: 크기는 C1과 같지만 다른 사진(가로세로 다름·시각 다름·동영상)·같은지 알 수 없는 것(가로세로 없음·찍은 시각 없음)
    DIM:{id:'DIM',name:'x.jpg',size:1000,file:{mimeType:'image/jpeg'},image:{width:3024,height:4032},photo:{takenDateTime:'2026-11-08T10:00:00'},parentReference:inCam},
    ROT:{id:'ROT',name:'r.jpg',size:1000,file:{mimeType:'image/jpeg'},image:{width:3000,height:4000},photo:{takenDateTime:'2026-11-08T10:00:01'},parentReference:inCam},
    LATE:{id:'LATE',name:'l.jpg',size:1000,file:{mimeType:'image/jpeg'},image:{width:4000,height:3000},photo:{takenDateTime:'2026-11-08T10:00:03'},parentReference:inCam},
    VID:{id:'VID',name:'v.mp4',size:1000,file:{mimeType:'video/mp4'},video:{width:4000,height:3000},photo:{takenDateTime:'2026-11-08T10:00:00'},parentReference:inCam},
    NODIM:{id:'NODIM',name:'n.jpg',size:1000,file:{mimeType:'image/jpeg'},photo:{takenDateTime:'2026-11-08T10:00:00'},parentReference:inCam},
    NOTIME:{id:'NOTIME',name:'t.jpg',size:1000,file:{mimeType:'image/jpeg'},image:{width:4000,height:3000},fileSystemInfo:{createdDateTime:'2026-11-08T01:00:00Z'},parentReference:inCam},
    OUT:{id:'OUT',name:'o.jpg',size:3000,file:{mimeType:'image/jpeg'},parentReference:{id:'Z',path:'/drive/root:/Other'}},
    TR:{id:'TR',name:'t.jpg',size:4000,file:{mimeType:'image/jpeg'},parentReference:{id:TRASH,path:'/drive/root:/Pictures/Camera/'+TRASH_NAME}},
    DOC:{id:'DOC',name:'d.pdf',size:10,file:{mimeType:'application/pdf'},parentReference:inCam},
  };
  return itemById;
}
const trashFolderRow={workspace_id:WS,item_id:TRASH,parent_id:'F1!100',name:TRASH_NAME,role:'trash',enabled:true};
// 폰 사진(카메라 시각 2026-11-08 10:00:00 서울 = 01:00:00Z) 4000×3000 사진.
const PH={video:false,w:4000,h:3000,taken_at:'2026-11-08T01:00:00.000Z'};
test('copy-check: only copies that still exist in the chosen folder, outside the Web2 trash, with the same size are ok; throttled is unsure',async()=>{
  const itemById=copyGraph();
  const ctx=make({admin:fakeAdmin({row:{...connected},index:{app_onedrive_folders:[trashFolderRow]}}),
    ms:fakeMicrosoft({itemById,subReply:q=>q.url.startsWith('/me/drive/items/SLOW?')?{status:429,headers:{'Retry-After':'7'},body:{}}:null})});
  const out=await read(await post(ctx.handler,{action:'copy-check',pairs:[{id:'C1',size:1000,...PH},{id:'C2',size:1999,...PH},{id:'GONE',size:5,...PH},{id:'OUT',size:3000,...PH},{id:'TR',size:4000,...PH},{id:'DOC',size:10,...PH},{id:'SLOW',size:9,...PH}]}));
  assert.deepEqual(out.ok,['C1']);
  assert.deepEqual(out.missing.sort(),['C2','DOC','GONE','OUT','TR']);
  assert.deepEqual(out.unsure,['SLOW']);
  assert.equal(out.retry_after,7);
  // Graph에는 크기·가로세로·찍은 시각 칸을 함께 묻는다(색인 값을 믿지 않음).
  const batch=ctx.ms.calls.find(c=>c.url.endsWith('/$batch'));
  assert.match(JSON.parse(batch.init.body).requests[0].url,/\$select=id,name,size,file,folder,parentReference,image,video,photo,fileSystemInfo$/);
  // 요청 모양: 빈 목록·101개·잘못된 id·크기 없음·0·소수·같은 id 다른 값·이상한 가로세로·시각·종류는 400. 폰 사진 내용은 받지 않는다.
  for(const pairs of [[],Array.from({length:101},(_,i)=>({id:'P'+i,size:1})),[{id:'a b',size:1}],[{id:'C1'}],[{id:'C1',size:0}],[{id:'C1',size:1.5}],[{id:'C1',size:1},{id:'C1',size:2}],
    [{id:'C1',size:1000,...PH},{id:'C1',size:1000,...PH,w:3999}],[{id:'C1',size:1000,w:0}],[{id:'C1',size:1000,h:1.5}],[{id:'C1',size:1000,taken_at:'어제'}],[{id:'C1',size:1000,video:'no'}],'x'])
    assert.equal((await post(ctx.handler,{action:'copy-check',pairs})).status,400,JSON.stringify(pairs).slice(0,40));
  // 남의 계정·연결 없음
  assert.equal((await post(ctx.handler,{action:'copy-check',pairs:[{id:'C1',size:1000}]},{jwt:'other'})).status,403);
  const none=make({admin:fakeAdmin()});
  assert.equal((await post(none.handler,{action:'copy-check',pairs:[{id:'C1',size:1000}]})).status,424);
});
test('copy-check S56-46: same size but different photo is never ok; unknown kind, size, dims or time is unsure (not deleted)',async()=>{
  const ctx=make({admin:fakeAdmin({row:{...connected},index:{app_onedrive_folders:[trashFolderRow]}}),ms:fakeMicrosoft({itemById:copyGraph()})});
  const ask=async pairs=>read(await post(ctx.handler,{action:'copy-check',pairs}));
  // 크기는 같고 내용이 다른 사진: 가로세로 다름·찍은 시각 3초 차이·동영상 → missing. 돌린 사진(가로세로 바뀜, 1초 차이)은 같은 사진.
  let out=await ask(['DIM','ROT','LATE','VID','C1'].map(id=>({id,size:1000,...PH})))
  assert.deepEqual(out.ok.sort(),['C1','ROT']);
  assert.deepEqual(out.missing.sort(),['DIM','LATE','VID']);
  assert.deepEqual(out.unsure,[]);
  // 원드라이브 쪽 가로세로·찍은 시각(어림 = 올린 시각)을 모르면 확인 못 함.
  out=await ask([{id:'NODIM',size:1000,...PH},{id:'NOTIME',size:1000,...PH}]);
  assert.deepEqual(out.ok,[]); assert.deepEqual(out.unsure.sort(),['NODIM','NOTIME']);
  // 옛 화면(크기만 보냄)·폰 쪽 값이 빠진 짝도 확인 못 함 — 크기만으로 '있음'이 되지 않는다.
  out=await ask([{id:'C1',size:1000},{id:'C2',size:2000,video:false,w:4000,h:3000}]);
  assert.deepEqual(out.ok,[]); assert.deepEqual(out.unsure.sort(),['C1','C2']);
  // 크기가 다르면 다른 값과 상관없이 missing.
  out=await ask([{id:'C2',size:1000,...PH}]);
  assert.deepEqual(out.missing,['C2']);
});
test('trash-log saves only phone number, copy id and time for this workspace; bad shapes refused',async()=>{
  const ctx=make({ms:fakeMicrosoft({itemById:copyGraph()})});
  assert.deepEqual(await read(await post(ctx.handler,{action:'trash-log',pairs:[{phone_id:'101',copy_id:'C1'},{phone_id:'102',copy_id:'C2'}]})),{saved:2});
  const rows=ctx.admin.state.mem.tables.app_phone_trash_log;
  assert.equal(rows.length,2);
  assert.deepEqual(Object.keys(rows[0]).sort(),['copy_id','gone_at','id','phone_id','seen_at','source','trashed_at','workspace_id']);
  assert.equal(rows[0].workspace_id,WS);assert.equal(rows[0].source,'onedrive');assert.equal(rows[0].trashed_at,new Date(NOW).toISOString());
  for(const pairs of [[],[{phone_id:'1a',copy_id:'C1'}],[{phone_id:101,copy_id:'C1'}],[{phone_id:'1',copy_id:'../x'}],Array.from({length:101},(_,i)=>({phone_id:String(i),copy_id:'C1'}))])
    assert.equal((await post(ctx.handler,{action:'trash-log',pairs})).status,400);
  assert.equal(rows.length,2);
  assert.equal(ctx.ms.calls.length,0);
});
test('trash-watch marks copies gone (deleted or in the Web2 trash), keeps unsure ones for later, counts unseen; trash-seen clears the warning',async()=>{
  const itemById=copyGraph();
  const d=n=>new Date(NOW-n*86400000).toISOString();
  const log=[
    {id:'l1',workspace_id:WS,phone_id:'1',source:'onedrive',copy_id:'C1',trashed_at:d(1),gone_at:null,seen_at:null},
    {id:'l2',workspace_id:WS,phone_id:'2',source:'onedrive',copy_id:'GONE',trashed_at:d(1),gone_at:null,seen_at:null},
    {id:'l3',workspace_id:WS,phone_id:'3',source:'onedrive',copy_id:'TR',trashed_at:d(2),gone_at:null,seen_at:null},
    {id:'l4',workspace_id:WS,phone_id:'4',source:'onedrive',copy_id:'SLOW',trashed_at:d(2),gone_at:null,seen_at:null},
    {id:'l5',workspace_id:WS,phone_id:'5',source:'onedrive',copy_id:'GONE2',trashed_at:d(40),gone_at:null,seen_at:null},
    {id:'l6',workspace_id:WS,phone_id:'6',source:'onedrive',copy_id:'C2',trashed_at:d(70),gone_at:null,seen_at:null},
    {id:'l7',workspace_id:'other-ws',phone_id:'7',source:'onedrive',copy_id:'GONE3',trashed_at:d(1),gone_at:null,seen_at:null},
  ];
  const ctx=make({admin:fakeAdmin({row:{...connected},index:{app_onedrive_folders:[trashFolderRow],app_phone_trash_log:log}}),
    ms:fakeMicrosoft({itemById,subReply:q=>q.url.startsWith('/me/drive/items/SLOW?')?{status:503,body:{}}:null})});
  const out=await read(await post(ctx.handler,{action:'trash-watch'}));
  assert.deepEqual(out,{gone:2,checked:4,unsure:1});
  const rows=Object.fromEntries(ctx.admin.state.mem.tables.app_phone_trash_log.map(r=>[r.id,r]));
  assert.equal(rows.l1.gone_at,null);assert.ok(rows.l2.gone_at);assert.ok(rows.l3.gone_at);assert.equal(rows.l4.gone_at,null);
  assert.equal(rows.l5.gone_at,null,'older than 30 days is not checked');
  assert.equal(rows.l6,undefined,'older than 60 days is removed');
  assert.equal(rows.l7.gone_at,null,'another workspace is untouched');
  // 다시 확인해도 이미 본 것은 다시 묻지 않고 수는 그대로.
  assert.equal((await read(await post(ctx.handler,{action:'trash-watch'}))).gone,2);
  assert.deepEqual(await read(await post(ctx.handler,{action:'trash-seen'})),{seen:true});
  assert.equal(rows.l2.seen_at!=null&&rows.l3.seen_at!=null&&rows.l1.seen_at==null&&rows.l7.seen_at==null,true);
  assert.equal((await read(await post(ctx.handler,{action:'trash-watch'}))).gone,0);
  // 기록이 없으면 Graph를 부르지 않는다. 연결이 끊겨 있어도 수만 답한다.
  const empty=make();
  assert.deepEqual(await read(await post(empty.handler,{action:'trash-watch'})),{gone:0,checked:0});
  assert.equal(empty.ms.calls.length,0);
  const off=make({admin:fakeAdmin({index:{app_phone_trash_log:[{...log[1]}]}})});
  assert.deepEqual(await read(await post(off.handler,{action:'trash-watch'})),{gone:0,checked:0});
});

// ---- S48-17 PHOTO-지우기두갈래: trash-log keep · kept-list · kept-drop · keep 기록은 60일이 지나도 남김 ----
const LID=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('trash-log keep: original folder and taken time saved with keep; bad folder or time refused; old shape still works',async()=>{
  const ctx=make({ms:fakeMicrosoft({itemById:copyGraph()})});
  assert.deepEqual(await read(await post(ctx.handler,{action:'trash-log',pairs:[{phone_id:'101',copy_id:'C1',keep:true,rel_path:'DCIM/Camera/',taken_at:'2026-10-01T01:02:03+09:00'},{phone_id:'102',copy_id:'C2'}]})),{saved:2});
  const rows=ctx.admin.state.mem.tables.app_phone_trash_log;
  assert.equal(rows[0].keep,true);assert.equal(rows[0].rel_path,'DCIM/Camera/');assert.equal(rows[0].taken_at,'2026-09-30T16:02:03.000Z');
  assert.equal(rows[1].keep,undefined,'old shape inserts no new columns');
  assert.deepEqual(Object.keys(rows[0]).sort(),['copy_id','gone_at','id','keep','phone_id','rel_path','seen_at','source','taken_at','trashed_at','workspace_id']);
  for(const extra of [{keep:'yes'},{keep:true,rel_path:'/DCIM/'},{keep:true,rel_path:'DCIM/../x/'},{keep:true,rel_path:'a\nb'},{keep:true,rel_path:'x'.repeat(256)},{keep:true,rel_path:''},{keep:true,taken_at:'soon'},{keep:true,taken_at:5}])
    assert.equal((await post(ctx.handler,{action:'trash-log',pairs:[{phone_id:'9',copy_id:'C1',...extra}]})).status,400,JSON.stringify(extra).slice(0,40));
  assert.equal(rows.length,2);
});
test('kept-list: only keep rows not seen gone, whose copy is in the index outside the Web2 trash, this workspace only; newest taken first',async()=>{
  const log=[
    {id:LID(1),workspace_id:WS,phone_id:'1',source:'onedrive',copy_id:'K1',trashed_at:'2026-10-20T00:00:00Z',gone_at:null,seen_at:null,keep:true,rel_path:'DCIM/Camera/',taken_at:'2026-09-01T00:00:00Z'},
    {id:LID(2),workspace_id:WS,phone_id:'2',source:'onedrive',copy_id:'K2',trashed_at:'2026-10-20T00:00:00Z',gone_at:null,seen_at:null,keep:true,rel_path:'DCIM/Screenshots/',taken_at:'2026-09-05T00:00:00Z'},
    {id:LID(3),workspace_id:WS,phone_id:'3',source:'onedrive',copy_id:'K3',trashed_at:'2026-10-20T00:00:00Z',gone_at:'2026-10-21T00:00:00Z',seen_at:null,keep:true,rel_path:'DCIM/Camera/',taken_at:null},
    {id:LID(4),workspace_id:WS,phone_id:'4',source:'onedrive',copy_id:'K4',trashed_at:'2026-10-20T00:00:00Z',gone_at:null,seen_at:null,keep:false,rel_path:null,taken_at:null},
    {id:LID(5),workspace_id:WS,phone_id:'5',source:'onedrive',copy_id:'KTR',trashed_at:'2026-10-20T00:00:00Z',gone_at:null,seen_at:null,keep:true,rel_path:'DCIM/Camera/',taken_at:null},
    {id:LID(6),workspace_id:WS,phone_id:'6',source:'onedrive',copy_id:'NOIDX',trashed_at:'2026-10-20T00:00:00Z',gone_at:null,seen_at:null,keep:true,rel_path:'DCIM/Camera/',taken_at:null},
    {id:LID(7),workspace_id:'other-ws',phone_id:'7',source:'onedrive',copy_id:'K1',trashed_at:'2026-10-20T00:00:00Z',gone_at:null,seen_at:null,keep:true,rel_path:'DCIM/x/',taken_at:null},
  ];
  const photos=[prow('K1','F1!100','2026-09-01T00:00:00Z'),prow('K2','F1!100','2026-09-05T00:00:00Z',{kind:'video',mime:'video/mp4',duration_ms:4000}),prow('K3','F1!100','2026-09-02T00:00:00Z'),
    prow('K4','F1!100','2026-09-03T00:00:00Z'),prow('KTR',TRASH,'2026-09-04T00:00:00Z',{trashed_at:'2026-10-22T00:00:00Z'})];
  const ctx=make({admin:fakeAdmin({row:{...connected},index:{app_onedrive_photos:photos,app_phone_trash_log:log}}),ms:fakeMicrosoft({itemById:{}})});
  const out=await read(await post(ctx.handler,{action:'kept-list'}));
  assert.deepEqual(out.items.map(x=>[x.log_id,x.phone_id,x.rel_path,x.photo.id]),[[LID(2),'2','DCIM/Screenshots/','K2'],[LID(1),'1','DCIM/Camera/','K1']]);
  assert.equal(out.items[0].photo.kind,'video');assert.equal(out.items[0].taken_at,'2026-09-05T00:00:00.000Z');
  assert.equal(out.items[0].photo.folder,'F1!100','S59-12: 사본 칸도 든 폴더 id');
  assert.equal(ctx.ms.calls.length,0,'no Graph call');
  assert.equal((await post(ctx.handler,{action:'kept-list'},{jwt:'other'})).status,403);
  assert.deepEqual(await read(await post(make().handler,{action:'kept-list'})),{items:[]});
});
test('kept-drop: removes only this workspace keep rows by id; bad ids refused',async()=>{
  const row=(n,ws,keep)=>({id:LID(n),workspace_id:ws,phone_id:String(n),source:'onedrive',copy_id:'K'+n,trashed_at:'2026-10-20T00:00:00Z',gone_at:null,seen_at:null,keep,rel_path:null,taken_at:null});
  const ctx=make({admin:fakeAdmin({row:{...connected},index:{app_phone_trash_log:[row(1,WS,true),row(2,WS,false),row(3,'other-ws',true),row(4,WS,true)]}})});
  assert.deepEqual(await read(await post(ctx.handler,{action:'kept-drop',ids:[LID(1),LID(2),LID(3)]})),{dropped:true});
  assert.deepEqual(ctx.admin.state.mem.tables.app_phone_trash_log.map(r=>r.id),[LID(2),LID(3),LID(4)]);
  for(const ids of [[],['x'],[1],Array.from({length:101},(_,i)=>LID(i)),'x'])
    assert.equal((await post(ctx.handler,{action:'kept-drop',ids})).status,400,JSON.stringify(ids).slice(0,30));
  assert.equal((await post(ctx.handler,{action:'kept-drop',ids:[LID(4)]},{jwt:'other'})).status,403);
});
test('trash-watch keeps old keep rows (still listed) and checks them; removes old others',async()=>{
  const itemById=copyGraph();
  const d=n=>new Date(NOW-n*86400000).toISOString();
  const log=[
    {id:'k1',workspace_id:WS,phone_id:'1',source:'onedrive',copy_id:'C1',trashed_at:d(90),gone_at:null,seen_at:null,keep:true},
    {id:'k2',workspace_id:WS,phone_id:'2',source:'onedrive',copy_id:'GONE',trashed_at:d(90),gone_at:null,seen_at:null,keep:true},
    {id:'k3',workspace_id:WS,phone_id:'3',source:'onedrive',copy_id:'C2',trashed_at:d(90),gone_at:d(80),seen_at:d(80),keep:true},
    {id:'k4',workspace_id:WS,phone_id:'4',source:'onedrive',copy_id:'C2',trashed_at:d(90),gone_at:null,seen_at:null,keep:false},
  ];
  const ctx=make({admin:fakeAdmin({row:{...connected},index:{app_onedrive_folders:[trashFolderRow],app_phone_trash_log:log}}),ms:fakeMicrosoft({itemById})});
  const out=await read(await post(ctx.handler,{action:'trash-watch'}));
  const rows=Object.fromEntries(ctx.admin.state.mem.tables.app_phone_trash_log.map(r=>[r.id,r]));
  assert.deepEqual(Object.keys(rows).sort(),['k1','k2']);
  assert.equal(rows.k1.gone_at,null);assert.ok(rows.k2.gone_at,'old keep row still checked');
  assert.equal(out.checked,2);
});

test('S48-58 placeOf: 둘 다 숫자이고 범위 안일 때만 찍은 곳을 준다',()=>{
  assert.deepEqual(placeOf({lat:37.123456,lon:127.000004}),{lat:37.12346,lon:127});
  for(const r of [{},{lat:null,lon:null},{lat:37},{lat:91,lon:0},{lat:0,lon:181},{lat:'37',lon:'127'},{lat:Number.NaN,lon:1}])assert.deepEqual(placeOf(r),{},JSON.stringify(r));
});

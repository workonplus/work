import test from 'node:test';
import assert from 'node:assert/strict';

// S46-24 ③: 실제 gdrive-photos handler를 지어낸 Supabase(PostgREST)와 지어낸 Google Drive로 돌린다. 네트워크 없음.
// 비밀값·토큰·계정·파일 이름은 모두 고정 가짜 글자다.
const {createGdriveHandler,takenOf,photoRow,cleanName,scopeHas,TRASH_NOTE,lastById}=await import('../../supabase/functions/gdrive-photos/handler.ts');

const SB='https://sb.example.test',WS='a0000000-0000-4000-8000-000000000001',WS2='a0000000-0000-4000-8000-000000000002';
const USER='u0000000-0000-4000-8000-000000000001',OTHER='u0000000-0000-4000-8000-000000000002';
const JWT='synthetic-user-jwt',JWT2='synthetic-other-jwt',ACCESS='synthetic-access-token',FULL='https://www.googleapis.com/auth/drive';
const ENV={SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-key',SUPABASE_ANON_KEY:'synthetic-anon-key'};

function world({refresh={v:'synthetic-refresh'},refresh2={v:'synthetic-refresh-other'},tokenStatus=null,pagedDup=false,scope=`${FULL}.file ${FULL}`,members={[USER]:WS,[OTHER]:WS2}}={}){
 const db={folders:[],photos:[],sync:[]};
 const drive={
  F1:{id:'F1',name:'가상 사진',mimeType:'application/vnd.google-apps.folder',parents:['root'],trashed:false},
  F2:{id:'F2',name:'가상 보관',mimeType:'application/vnd.google-apps.folder',parents:['root'],trashed:false},
  P1:{id:'P1',name:'a.jpg',mimeType:'image/jpeg',size:'10',parents:['F1'],trashed:false,createdTime:'2026-10-01T00:00:00Z',imageMediaMetadata:{time:'2026:10:02 09:30:00'},thumbnailLink:'https://lh3.googleusercontent.com/x=s220'},
  P2:{id:'P2',name:'b.mp4',mimeType:'video/mp4',size:'20',parents:['F1'],trashed:false,createdTime:'2026-10-03T00:00:00Z'},
  D1:{id:'D1',name:'doc.pdf',mimeType:'application/pdf',parents:['F1'],trashed:false,createdTime:'2026-10-03T00:00:00Z'},
 };
 const calls=[];
 const ok=(v,status=200,headers={})=>new Response(v===null?null:JSON.stringify(v),{status,headers:{'content-type':'application/json',...headers}});
 const tableOf=p=>({app_gdrive_folders:'folders',app_gdrive_photos:'photos',app_gdrive_sync:'sync'})[p];
 function match(row,params){
  for(const [k,v] of params){
   if(['select','order','limit','on_conflict','or'].includes(k))continue;
   const [op,...rest]=v.split('.');const val=rest.join('.');
   if(op==='eq'&&String(row[k])!==val)return false;
   if(op==='in'&&!val.slice(1,-1).split(',').map(s=>s.replace(/"/g,'')).includes(String(row[k])))return false;
   if(op==='lt'&&!(String(row[k])<val))return false;
  }
  const or=params.get('or');
  if(or&&or.startsWith('(index_lock_until.is.null')){const at=or.split('.lt.')[1].slice(0,-1);if(row.index_lock_until&&!(row.index_lock_until<at))return false;}
  return true;
 }
 async function fetch(url,init={}){
  const u=new URL(url),method=init.method||'GET',h=init.headers||{};
  calls.push({method,host:u.host,path:u.pathname,search:u.search,body:init.body});
  if(u.host==='sb.example.test'){
   if(u.pathname==='/auth/v1/user'){const t=h.Authorization?.slice(7);return t===JWT?ok({id:USER}):t===JWT2?ok({id:OTHER}):ok({msg:'bad'},401);}
   assert.equal(h.Authorization,'Bearer '+ENV.SUPABASE_SERVICE_ROLE_KEY);
   // 이용자 기능 줄이기(이슈 #5071): 이 시험의 작업공간은 전체 기능(full_app)이다. 판정 읽기는 서버가 정한 작업공간으로만(줄인 작업공간의 거절은 slim-gate-actions.test.mjs).
   if(u.pathname==='/rest/v1/rpc/app_workspace_is_full'){assert.equal(typeof JSON.parse(init.body).p_workspace,'string');return ok(true);}
   assert.ok(!u.pathname.startsWith('/rest/v1/rpc/'),'no feature or operator RPC: '+u.pathname);
   const name=u.pathname.replace('/rest/v1/',''),p=u.searchParams;
   if(name==='app_workspace_members'){const id=p.get('user_id').slice(3);return ok(members[id]?[{workspace_id:members[id]}]:[]);}
   // 앱 값만 id=1에서. 그 행의 갱신 토큰은 읽지 않는다(select에 없음). 갱신 토큰은 작업공간별 연결 행에서.
   if(name==='public_policy_drive_config'){assert.ok(!/refresh/.test(p.get('select')),'id=1 refresh token is never read');return ok([{google_client_id:'c',google_client_secret:'s'}]);}
   if(name==='app_drive_connections'){const ws=p.get('workspace_id').slice(3),v=ws===WS?refresh.v:ws===WS2?refresh2.v:null;return ok(v?[{google_refresh_token:v}]:[]);}
   const t=tableOf(name);assert.ok(t,name);const list=db[t];
   if(method==='GET'){let r=list.filter(x=>match(x,p));if(t==='photos')r=r.sort((a,b)=>a.taken_at<b.taken_at?1:-1);
    if(/count=exact/.test(h.Prefer||'')){const n=r.length,lim=Number(p.get('limit')||n);return ok(r.slice(0,lim),200,{'content-range':n?`0-${Math.min(n,lim)-1}/${n}`:'*/0'});}
    return ok(r);}
   if(method==='POST'){const rows=[].concat(JSON.parse(init.body));const ignore=/ignore-duplicates/.test(h.Prefer||'');
    for(const r of rows){const i=list.findIndex(x=>x.workspace_id===r.workspace_id&&(t==='sync'||x.item_id===r.item_id));if(i<0)list.push({...r});else if(!ignore)Object.assign(list[i],r);}return ok(null,201);}
   if(method==='PATCH'){const v=JSON.parse(init.body);const hit=list.filter(x=>match(x,p));hit.forEach(x=>Object.assign(x,v));return ok(/representation/.test(h.Prefer||'')?hit:null,/representation/.test(h.Prefer||'')?200:204);}
   if(method==='DELETE'){db[t]=list.filter(x=>!match(x,p));return ok(null,204);}
  }
  if(u.host==='oauth2.googleapis.com'&&u.pathname==='/token')return ok({access_token:ACCESS,scope,expires_in:3600});
  if(tokenStatus&&u.host==='www.googleapis.com'&&tokenStatus.n-->0)return ok({error:'expired'},401);
  if(u.host==='lh3.googleusercontent.com')return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/jpeg'}});
  if(u.host==='www.googleapis.com'){
   assert.equal(h.Authorization,'Bearer '+ACCESS);
   assert.notEqual(method,'DELETE','never permanently delete');
   const m=u.pathname.match(/^\/drive\/v3\/files(?:\/([^/]+))?$/);assert.ok(m,u.pathname);const id=m[1]&&decodeURIComponent(m[1]);
   if(!id&&method==='GET'){
    const qq=u.searchParams.get('q'),parent=qq.match(/^'([^']+)' in parents/)[1];
    const folders=/mimeType='application\/vnd.google-apps.folder'/.test(qq);
    const files=Object.values(drive).filter(f=>!f.trashed&&f.parents.includes(parent)&&(folders?f.mimeType.endsWith('folder'):/^(image|video)\//.test(f.mimeType)));
    // pagedDup: 사진 목록이 두 쪽으로 오고 둘째 쪽에 첫 사진이 이름만 바뀌어 다시 온다(쪽 사이에 바뀐 경우).
    if(pagedDup&&!folders&&files.length){if(!u.searchParams.get('pageToken'))return ok({files,nextPageToken:'synthetic-page-2'});return ok({files:[{...files[0],name:'a-renamed.jpg'}]});}
    return ok({files});
   }
   if(!id&&method==='POST'){const b=JSON.parse(init.body);const nid='N'+Object.keys(drive).length;drive[nid]={id:nid,...b,trashed:false};return ok({id:nid,name:b.name});}
   const f=drive[id];if(!f&&id!=='root')return ok({error:'nf'},404);
   if(method==='GET'&&u.searchParams.get('alt')==='media')return new Response('bytes',{status:h.Range?206:200,headers:{'content-type':f.mimeType,'content-range':h.Range?'bytes 0-4/5':''}});
   if(method==='GET')return ok(f);
   if(method==='PATCH'){const b=JSON.parse(init.body);Object.assign(f,b);const add=u.searchParams.get('addParents');if(add){f.parents=[add];}return ok(f);}
  }
  throw new Error('unexpected '+url);
 }
 const handler=createGdriveHandler({fetch,env:k=>ENV[k],now:(()=>{let t=Date.parse('2026-10-31T03:00:00Z');return ()=>(t+=1000);})()});
 const call=async(b,{jwt=JWT,headers={}}={})=>{const r=await handler(new Request('https://fn.example.test/gdrive-photos',{method:'POST',headers:{'content-type':'application/json',...(jwt?{Authorization:'Bearer '+jwt}:{}),...headers},body:JSON.stringify(b)}));
  const type=r.headers.get('content-type')||'';return {status:r.status,body:type.startsWith('application/json')?await r.json():await r.text(),headers:r.headers};};
 return {db,drive,calls,call};
}

test('pure helpers: EXIF time read as Seoul, created time approx, only image/video rows, names and scope',()=>{
 assert.deepEqual(takenOf({imageMediaMetadata:{time:'2026:10:02 09:30:00'}}),{taken_at:'2026-10-02T00:30:00.000Z',approx:false});
 assert.deepEqual(takenOf({createdTime:'2026-10-01T20:00:00Z'}),{taken_at:'2026-10-01T20:00:00.000Z',approx:true});
 const r=photoRow(WS,'F1',{id:'P9',name:'n.jpg',mimeType:'image/jpeg',createdTime:'2026-10-01T20:00:00Z'},'s');
 assert.equal(r.taken_day,'2026-10-02');assert.equal(r.video,false);
 assert.equal(photoRow(WS,'F1',{id:'P9',name:'n.pdf',mimeType:'application/pdf',createdTime:'2026-10-01T20:00:00Z'},'s'),null);
 assert.equal(photoRow(WS,'F1',{id:'bad id',name:'n.jpg',mimeType:'image/jpeg',createdTime:'2026-10-01T20:00:00Z'},'s'),null);
 assert.equal(cleanName(' a'),null);assert.equal(cleanName('a\nb'),null);assert.equal(cleanName('..'),null);assert.equal(cleanName('가상 폴더'),'가상 폴더');
 assert.equal(scopeHas(`${FULL}.file`),false);assert.equal(scopeHas(`${FULL}.readonly`),false);assert.equal(scopeHas(`x ${FULL}`),true);
});

test('gate: login, own owner workspace, that workspace Drive connection only — no operator feature key, all server side',async()=>{
 const w=world();
 assert.equal((await w.call({action:'status'},{jwt:''})).status,401);
 assert.equal((await w.call({action:'status'},{jwt:'nope'})).status,401);
 assert.equal((await world({members:{}}).call({action:'status'})).body.error,'forbidden');
 // 운영자 기능 키 없는 다른 작업공간 owner도 자기 연결로 200. 토큰 요청에는 자기 연결의 갱신 토큰만 실린다.
 const other=await w.call({action:'status'},{jwt:JWT2});assert.equal(other.status,200);assert.equal(other.body.scope,true);
 const mine=await w.call({action:'status'});assert.equal(mine.status,200);
 const refreshes=w.calls.filter(c=>c.host==='oauth2.googleapis.com').map(c=>new URLSearchParams(c.body).get('refresh_token'));
 assert.deepEqual(refreshes,['synthetic-refresh-other','synthetic-refresh'],'each workspace uses only its own connection');
 assert.ok(w.calls.filter(c=>c.path==='/rest/v1/app_drive_connections').every(c=>[`?workspace_id=eq.${WS}`,`?workspace_id=eq.${WS2}`].some(x=>c.search.startsWith(x))));
 // 화면이 보낸 작업공간·사용자 값은 무시한다(다른 작업공간 연결로 넘어가지 않음).
 const w2=world();
 const s=await w2.call({action:'status',workspace_id:WS2,user_id:OTHER});assert.equal(s.status,200);assert.equal(s.body.scope,true);
 assert.deepEqual(w2.calls.filter(c=>c.path==='/rest/v1/app_drive_connections').map(c=>c.search.split('&')[0]),[`?workspace_id=eq.${WS}`]);
 // 연결이 없으면 424 drive_not_connected — 다른 연결·id=1로 넘어가지 않는다.
 const none=world({refresh2:{v:null}});const n=await none.call({action:'status'},{jwt:JWT2});
 assert.equal(n.status,424);assert.equal(n.body.error,'drive_not_connected');
 assert.ok(!none.calls.some(c=>c.host==='oauth2.googleapis.com'),'no token exchange without own connection');
 assert.ok(!w.calls.some(c=>c.host==='www.googleapis.com'),'status needs no Drive file call');
 assert.equal((await w.call({action:'nope'})).body.error,'action_invalid');
});

test('other workspace: drive.file only connection answers scope_missing; folders and writes stay in own index rows',async()=>{
 const w=world({scope:`${FULL}.file`});
 const s=await w.call({action:'status'},{jwt:JWT2});assert.equal(s.status,200);assert.equal(s.body.scope,false);
 const r=await w.call({action:'folders'},{jwt:JWT2});assert.equal(r.status,403);assert.equal(r.body.error,'scope_missing');
 const full=world();
 await full.call({action:'folder-toggle',id:'F1',enabled:true},{jwt:JWT2});
 assert.ok(full.db.folders.length&&full.db.folders.every(f=>f.workspace_id===WS2));
 assert.ok(full.db.photos.length&&full.db.photos.every(f=>f.workspace_id===WS2));
 assert.equal((await full.call({action:'list'})).body.items.length,0,'operator sees none of the other workspace photos');
});

test('scope missing: status says scope:false, everything else answers scope_missing without touching Drive files',async()=>{
 const w=world({scope:`${FULL}.file`});
 const s=await w.call({action:'status'});assert.equal(s.status,200);assert.equal(s.body.scope,false);
 for(const b of [{action:'folders'},{action:'folder-toggle',id:'F1',enabled:true},{action:'sync'}]){
  const r=await w.call(b);assert.equal(r.status,403);assert.equal(r.body.error,'scope_missing');
 }
 assert.ok(!w.calls.some(c=>c.host==='www.googleapis.com'));
});

test('folders start off; turning one on indexes only its own photos and videos; list newest first; off removes them',async()=>{
 const w=world();
 const f=await w.call({action:'folders'});
 assert.deepEqual(f.body.folders.map(x=>[x.id,x.enabled]).sort(),[['F1',false],['F2',false]]);
 assert.equal((await w.call({action:'list'})).body.items.length,0);
 const on=await w.call({action:'folder-toggle',id:'F1',enabled:true});assert.equal(on.body.indexed,2);
 assert.equal(w.db.folders[0].enabled,true);
 const l=await w.call({action:'list'});
 assert.deepEqual(l.body.items.map(i=>[i.id,i.video,i.day,i.approx]),[['P2',true,'2026-10-03',true],['P1',false,'2026-10-02',false]]);
 assert.equal((await w.call({action:'folders'})).body.folders.find(x=>x.id==='F1').enabled,true);
 await w.call({action:'folder-toggle',id:'F1',enabled:false});
 assert.equal(w.db.photos.length,0);assert.equal(w.db.folders[0].enabled,false);
 assert.equal((await w.call({action:'folder-toggle',id:'P1',enabled:true})).body.error,'folder_not_found');
});

test('thumbnail and media only for indexed photos; Range passes through',async()=>{
 const w=world();
 assert.equal((await w.call({action:'thumb',id:'P1'})).body.error,'photo_not_in_index');
 await w.call({action:'folder-toggle',id:'F1',enabled:true});
 const t=await w.call({action:'thumb',id:'P1',size:'large'});assert.equal(t.status,200);assert.equal(t.headers.get('content-type'),'image/jpeg');
 assert.ok(w.calls.some(c=>c.host==='lh3.googleusercontent.com'&&c.path.endsWith('=s1600')));
 const m=await w.call({action:'media',id:'P2'},{headers:{range:'bytes=0-4'}});assert.equal(m.status,206);assert.equal(m.headers.get('content-type'),'video/mp4');
});

test('writes need confirm:true; trash only moves to Drive trash (no delete); rename, move, folder create/rename/trash',async()=>{
 const w=world();
 await w.call({action:'folder-toggle',id:'F1',enabled:true});
 for(const b of [{action:'trash',ids:['P1']},{action:'rename',id:'P1',name:'c.jpg'},{action:'move',ids:['P1'],to:'F2'},{action:'folder-create',name:'새'},{action:'folder-rename',id:'F2',name:'x'},{action:'folder-trash',id:'F2'}]){
  const r=await w.call(b);assert.equal(r.status,400,b.action);assert.equal(r.body.error,'confirm_required');
 }
 assert.ok(!w.calls.some(c=>c.host==='www.googleapis.com'&&c.method!=='GET'),'nothing written without confirm');
 assert.equal((await w.call({action:'trash',ids:['F2'],confirm:true})).body.error,'photo_not_in_index','only indexed photos');
 assert.equal((await w.call({action:'trash',ids:Array.from({length:51},(_,i)=>'X'+i),confirm:true})).body.error,'ids_invalid');
 const r=await w.call({action:'rename',id:'P1',name:'c.jpg',confirm:true});assert.equal(r.body.ok,true);
 assert.equal(w.drive.P1.name,'c.jpg');assert.equal(w.db.photos.find(p=>p.item_id==='P1').name,'c.jpg');
 const mv=await w.call({action:'move',ids:['P1'],to:'F2',confirm:true});assert.deepEqual(mv.body.moved,['P1']);
 assert.deepEqual(w.drive.P1.parents,['F2']);assert.equal(w.db.photos.some(p=>p.item_id==='P1'),false,'moved out of switched-on folders');
 assert.ok(w.calls.some(c=>c.method==='PATCH'&&/addParents=F2/.test(c.search)&&/removeParents=F1/.test(c.search)));
 const tr=await w.call({action:'trash',ids:['P2'],confirm:true});assert.deepEqual(tr.body.trashed,['P2']);assert.equal(tr.body.note,TRASH_NOTE);
 assert.equal(w.drive.P2.trashed,true);assert.equal(w.db.photos.length,0);
 const nf=await w.call({action:'folder-create',parent:'F1',name:'가상 새 폴더',confirm:true});assert.equal(nf.body.enabled,false);
 assert.equal(w.drive[nf.body.id].mimeType,'application/vnd.google-apps.folder');assert.deepEqual(w.drive[nf.body.id].parents,['F1']);
 await w.call({action:'folder-rename',id:nf.body.id,name:'가상 이름',confirm:true});assert.equal(w.drive[nf.body.id].name,'가상 이름');
 assert.equal((await w.call({action:'folder-trash',id:'root',confirm:true})).body.error,'folder_invalid');
 const ft=await w.call({action:'folder-trash',id:'F1',confirm:true});assert.equal(ft.body.ok,true);assert.equal(w.drive.F1.trashed,true);
 assert.equal(w.db.folders.length,0);
 assert.equal((await w.call({action:'folder-create',name:'a\u0000',confirm:true})).body.error,'name_invalid');
 const trashCalls=w.calls.filter(c=>c.method==='PATCH'&&c.body&&JSON.parse(c.body).trashed===true);assert.equal(trashCalls.length,2);
});

test('sync: re-lists switched-on folders, drops photos gone from Drive, turns off a vanished folder, and locks',async()=>{
 const w=world();
 await w.call({action:'folder-toggle',id:'F1',enabled:true});
 await w.call({action:'folder-toggle',id:'F2',enabled:true});
 w.drive.P2.trashed=true;
 const s=await w.call({action:'sync'});assert.equal(s.body.ok,true);
 assert.deepEqual(w.db.photos.map(p=>p.item_id),['P1']);
 assert.equal(w.db.sync[0].index_lock_until,null);assert.ok(w.db.sync[0].synced_at);
 delete w.drive.F2;
 await w.call({action:'sync'});assert.equal(w.db.folders.find(f=>f.item_id==='F2').enabled,false);
 w.db.sync[0].index_lock_until='2026-11-01T00:00:00.000Z';
 assert.equal((await w.call({action:'sync'})).body.busy,true);
});

// PHOTO-드라이브폴더통일: 폴더 목록은 켠 폴더마다 색인 장수(count), 끈 폴더는 null, total = 켠 폴더 전체. Drive를 더 부르지 않는다.
test('folders: switched-on folders carry their indexed photo count, off folders null, plus total; counting adds no Drive calls',async()=>{
 const w=world();
 const before=await w.call({action:'folders'});
 assert.deepEqual(before.body.folders.map(x=>[x.id,x.count]).sort(),[['F1',null],['F2',null]]);assert.equal(before.body.total,0);
 await w.call({action:'folder-toggle',id:'F1',enabled:true});
 const driveBefore=w.calls.filter(c=>c.host==='www.googleapis.com').length;
 const f=await w.call({action:'folders'});
 assert.deepEqual(f.body.folders.map(x=>[x.id,x.enabled,x.count]).sort(),[['F1',true,2],['F2',false,null]]);
 assert.equal(f.body.total,2);
 const driveCalls=w.calls.filter(c=>c.host==='www.googleapis.com').length-driveBefore;
 assert.equal(driveCalls,1,'only the folder listing reaches Drive (root needs no folder read)');
 const counts=w.calls.filter(c=>c.path==='/rest/v1/app_gdrive_photos'&&/limit=1/.test(c.search));
 assert.ok(counts.length>=2&&counts.every(c=>c.method==='GET'&&/workspace_id=eq\./.test(c.search)),'counts are scoped to the workspace');
});

test('index: pages merged with a repeated id upsert each item_id once, the last one wins (no duplicate key in one upsert)',async()=>{
 assert.deepEqual(lastById([{item_id:'A',n:1},{item_id:'B',n:2},{item_id:'A',n:3}]),[{item_id:'B',n:2},{item_id:'A',n:3}]);
 const w=world({pagedDup:true});
 const on=await w.call({action:'folder-toggle',id:'F1',enabled:true});
 assert.equal(on.status,200);
 const posts=w.calls.filter(c=>c.method==='POST'&&c.path==='/rest/v1/app_gdrive_photos');
 assert.ok(posts.length>=1);
 for(const c of posts){const ids=JSON.parse(c.body).map(r=>r.item_id);assert.equal(new Set(ids).size,ids.length,'one upsert carries each item_id once');}
 assert.equal(on.body.indexed,2);
 assert.equal(w.db.photos.find(r=>r.item_id==='P1').name,'a-renamed.jpg');
});

test('S54-16: access token kept per workspace+refresh fingerprint; gate and index checks still run every request',async()=>{
 const refresh={v:'synthetic-refresh'},tokenStatus={n:0};
 const w=world({refresh,tokenStatus});
 await w.call({action:'folder-toggle',id:'F1',enabled:true});
 const tokens=()=>w.calls.filter(c=>c.host==='oauth2.googleapis.com').length;
 const gates=()=>w.calls.filter(c=>c.path==='/auth/v1/user').length;
 const t0=tokens(),g0=gates();
 const many=await Promise.all([1,2,3].map(()=>w.call({action:'thumb',id:'P1'})));
 assert.ok(many.every(r=>r.status===200));
 assert.equal(tokens(),t0,'cached token reused for thumbnails');
 assert.equal(gates(),g0+3,'login check every request');
 assert.equal(w.calls.filter(c=>c.path==='/rest/v1/app_gdrive_photos'&&/select=item_id%2Cparent_id%2Cname%2Cvideo|select=item_id,parent_id,name,video/.test(c.search)).length>=3,true,'index check every request');
 // 다른 작업공간 사람은 내 색인의 사진을 못 보고(자기 작업공간 색인 확인에서 거절), 내 토큰을 쓰지 않는다.
 const other=await w.call({action:'thumb',id:'P1'},{jwt:JWT2});
 assert.equal(other.status,404);assert.equal(other.body.error,'photo_not_in_index');
 assert.equal(tokens(),t0);
 // 갱신 토큰이 바뀌면(다시 연결) 다른 키 → 새로 받는다.
 refresh.v='synthetic-refresh-2';
 assert.equal((await w.call({action:'thumb',id:'P1'})).status,200);
 assert.equal(tokens(),t0+1);
 // 구글이 401이면 기억한 토큰을 버리고 다음 요청에서 새로 받는다.
 tokenStatus.n=1;
 assert.equal((await w.call({action:'thumb',id:'P1'})).status,502);
 assert.equal((await w.call({action:'thumb',id:'P1'})).status,200);
 assert.equal(tokens(),t0+2);
 // 폴더를 끄면 같은 토큰이 있어도 목록 밖 사진은 거절한다.
 await w.call({action:'folder-toggle',id:'F1',enabled:false});
 assert.equal((await w.call({action:'thumb',id:'P1'})).body.error,'photo_not_in_index');
});

// PHOTO-정보위치: 사진 [정보] '위치' 줄은 모르는 위 폴더 이름을 folders(parent=그 폴더)로 한 층씩 읽는다(name·up).
// 화면이 다른 작업공간·사용자 값을 실어 보내도 그 사람 자신의 작업공간 연결(갱신 토큰)로만 읽고, 다른 사람 Drive로 넘어가지 않는다.
test('PHOTO-정보위치: folders(parent) answers that folder name and up, only with the caller own Drive connection',async()=>{
 const w=world();
 const r=await w.call({action:'folders',parent:'F1',workspace_id:WS2,user_id:OTHER});
 assert.equal(r.status,200);assert.equal(r.body.name,'가상 사진');assert.equal(r.body.up,'root');
 assert.deepEqual([...new Set(w.calls.filter(c=>c.path==='/rest/v1/app_drive_connections').map(c=>c.search.split('&')[0]))],[`?workspace_id=eq.${WS}`]);
 assert.deepEqual(w.calls.filter(c=>c.host==='oauth2.googleapis.com').map(c=>new URLSearchParams(c.body).get('refresh_token')),['synthetic-refresh']);
 // 다른 사람(JWT2)이 같은 폴더 id를 물어도 그 사람 연결로만 — 내 갱신 토큰은 실리지 않는다.
 const o=world();await o.call({action:'folders',parent:'F1'},{jwt:JWT2});
 assert.deepEqual(o.calls.filter(c=>c.host==='oauth2.googleapis.com').map(c=>new URLSearchParams(c.body).get('refresh_token')),['synthetic-refresh-other']);
 // 연결이 없는 사람은 424 — 다른 연결로 읽지 않는다.
 const none=world({refresh2:{v:null}});const n=await none.call({action:'folders',parent:'F1'},{jwt:JWT2});
 assert.equal(n.status,424);assert.ok(!none.calls.some(c=>c.host==='www.googleapis.com'));
 // 이상한 폴더 id는 Drive에 닿기 전에 거절
 const bad=await w.call({action:'folders',parent:"x' or 1=1"});assert.equal(bad.status,400);assert.equal(bad.body.error,'parent_invalid');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// S48-12b ③: 실제 cloud-files handler를 지어낸 Supabase(PostgREST)·원드라이브(Graph)·구글 드라이브로 돌린다. 네트워크 없음.
// 비밀값·토큰·계정·파일 이름은 모두 고정 가짜 글자다.
const {createCloudFilesHandler,odRow,gdRow,lastById,lastDeltaItems,safeOpenUrl,servedType,FRESH_MS,cleanName,idList,uniqueName,safeUploadUrl,safeMonitorUrl,safeDirectUrl,DIRECT_HOSTS,OD_FILE_HOSTS,ACROSS_MAX_BYTES,COPY_TREE_MAX,SYNC_BUDGET_MS}=await import('../../supabase/functions/cloud-files/handler.ts');
const {createHash}=await import('node:crypto');
const {tickSign,TICK_HEADER,BIG_BYTES,JOB_STEP_MS,CRON_HEADER,LEASE_MS,cronSecretMatches}=await import('../../supabase/functions/cloud-files/jobs.mjs');
const {isPiece}=await import('../../supabase/functions/cloud-files/pieces.mjs');
const root=new URL('../../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');

const SB='https://sb.example.test',WS='a0000000-0000-4000-8000-000000000001',WS2='a0000000-0000-4000-8000-000000000002';
const USER='u0000000-0000-4000-8000-000000000001',OTHER='u0000000-0000-4000-8000-000000000002';
const JWT='synthetic-user-jwt',JWT2='synthetic-other-jwt',GD_ACCESS='synthetic-gd-access',OD_ACCESS='synthetic-od-access',FULL='https://www.googleapis.com/auth/drive';
const ENV={SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-key',SUPABASE_ANON_KEY:'synthetic-anon-key',
 ONEDRIVE_CLIENT_ID:'synthetic-client',ONEDRIVE_CLIENT_SECRET:'synthetic-secret-0123456789',ONEDRIVE_TENANT:'common',
 CLOUD_FILES_CRON_SECRET:'synthetic-cron-secret-0123456789abcdef'};
const DL='https://dl.example-1drv.test/x',DIRECT='https://my.microsoftpersonalcontent.com/personal/x/download.aspx?tempauth=synthetic-pre-auth';

// 원드라이브 이어 올리기 자리 호스트: 옛 주소와 개인용 원드라이브의 새 주소.
const NEW_SLOT='my.microsoftpersonalcontent.com',isOdSlot=h=>h==='sn1.up.1drv.com'||h===NEW_SLOT;

function world({gdConn={[WS]:'synthetic-gd-refresh'},gdScope=FULL,odScope='Files.ReadWrite offline_access User.Read',odConn=true,env=ENV}={}){
 let clock=Date.parse('2026-11-02T08:00:00Z');
 const db={items:[],sync:[],stars:[],jobs:[],jobup:[],conn:odConn?[{workspace_id:WS,refresh_token:'synthetic-refresh',scope:odScope}]:[]};
 const gd={root:'ROOTG',start:'100',pages:[
   [{id:'GF1',name:'가상폴더',mimeType:'application/vnd.google-apps.folder',parents:['ROOTG'],ownedByMe:true},
    {id:'GA',name:'가상 초안.pdf',mimeType:'application/pdf',parents:['GF1'],size:'12',md5Checksum:'ABCDEF0123456789abcdef0123456789',modifiedTime:'2026-11-01T00:00:00Z',ownedByMe:true}],
   [{id:'GS',name:'남이 준 파일',mimeType:'application/pdf',parents:['X'],ownedByMe:false},
    {id:'GDOC',name:'가상 문서',mimeType:'application/vnd.google-apps.document',parents:['ROOTG'],ownedByMe:true}]],
  changes:[]};
 const od={root:'ODROOT!1',pages:[[
   {id:'ODROOT!1',name:'root',root:{},folder:{}},
   {id:'OF!2',name:'문서',folder:{childCount:1},parentReference:{id:'ODROOT!1'}},
   {id:'OX!3',name:'회의.docx',size:900,file:{mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',hashes:{quickXorHash:'AAAA+/=='}},parentReference:{id:'OF!2'}},
   {id:'OH!4',name:'page.html',size:5,file:{mimeType:'text/html',hashes:{sha1Hash:'A'.repeat(40)}},parentReference:{id:'OF!2'}}]],
  next:[],gone410:false};
 const calls=[],writes=[],uploads={},ticks=[],pending=[];let jobN=0;
 const odItem=id=>od.pages[0].find(x=>x.id===id);
 const gdFile=id=>[...gd.pages.flat(),...(gd.trash||[])].find(x=>x.id===id);
 const hashOf=(alg,bytes)=>createHash(alg).update(bytes).digest('hex');
 const ok=(v,status=200,headers={})=>new Response(v===null?null:JSON.stringify(v),{status,headers:{'content-type':'application/json',...headers}});
 const T={app_cloud_items:'items',app_cloud_sync:'sync',app_cloud_stars:'stars',app_onedrive_connections:'conn',app_cloud_jobs:'jobs',app_cloud_job_uploads:'jobup'};
 const key={items:r=>r.workspace_id+r.source+r.item_id,sync:r=>r.workspace_id+r.source,stars:r=>r.workspace_id+r.source+r.item_id,conn:r=>r.workspace_id,jobs:r=>r.id,jobup:r=>r.job_id};
 const unq=v=>v.replace(/^"|"$/g,'');
 function match(row,params){
  for(const [k,v] of params){
   if(['select','order','limit','on_conflict','or'].includes(k))continue;
   const i=v.indexOf('.'),op=v.slice(0,i),val=unq(v.slice(i+1));
   if(op==='eq'&&String(row[k])!==val)return false;
   if(op==='gt'&&!(row[k]!=null&&String(row[k])>val))return false;
   if(op==='gte'&&!(row[k]!=null&&String(row[k])>=val))return false;
   if(op==='in'&&!val.slice(1,-1).split(',').map(s=>s.replace(/"/g,'')).includes(String(row[k])))return false;
   if(op==='lt'&&!(row[k]!=null&&String(row[k])<val))return false;
   if(op==='neq'&&String(row[k])===val)return false;
   if(op==='is'&&val==='null'&&row[k]!=null)return false;
  }
  const or=params.get('or');
  if(or&&or.startsWith('(lock_until.is.null')){const at=or.split('.lt.')[1].slice(0,-1);if(row.lock_until&&!(row.lock_until<at))return false;}
  if(or&&or.startsWith('(lease_until.is.null')){const at=unq(or.split('.lt.')[1].slice(0,-1));if(row.lease_until&&!(row.lease_until<at))return false;}
  if(or&&or.startsWith('(error_code.is.null,error_code.neq.')){const c=or.split('.neq.')[1].slice(0,-1);if(row.error_code!=null&&row.error_code===c)return false;}
  if(or&&or.startsWith('(status.in.')){const m=/^\(status\.in\.\(([^)]*)\),created_at\.gt\.(.+)\)$/.exec(or);if(!m[1].split(',').includes(row.status)&&!(row.created_at>unq(m[2])))return false;}
  return true;
 }
 async function fetch(url,init={}){
  const u=new URL(url),method=init.method||'GET',h=init.headers||{};
  calls.push({method,host:u.host,path:u.pathname,search:u.search,auth:h.Authorization,range:h.Range});
  if(u.host==='sb.example.test'){
   if(u.pathname==='/functions/v1/cloud-files'){assert.equal(h.Authorization,'Bearer '+ENV.SUPABASE_ANON_KEY,'tick passes the gate with the anon key only');
    ticks.push({sig:h[TICK_HEADER],body:JSON.parse(init.body)});return ok({ok:true},202);}
   if(u.pathname==='/auth/v1/user'){const t=h.Authorization?.slice(7);return t===JWT?ok({id:USER}):t===JWT2?ok({id:OTHER}):ok({msg:'bad'},401);}
   assert.equal(h.Authorization,'Bearer '+ENV.SUPABASE_SERVICE_ROLE_KEY);
   // 이용자 기능 줄이기(이슈 #5071): 이 시험의 작업공간은 전체 기능(full_app)이다. 판정 읽기는 서버가 정한 작업공간으로만(줄인 작업공간의 거절은 slim-gate-actions.test.mjs).
   if(u.pathname==='/rest/v1/rpc/app_workspace_is_full'){assert.equal(typeof JSON.parse(init.body).p_workspace,'string');return ok(true);}
   assert.ok(!u.pathname.startsWith('/rest/v1/rpc/'),'no feature or operator RPC: '+u.pathname);
   const name=u.pathname.replace('/rest/v1/',''),p=u.searchParams;
   if(name==='app_workspace_members'){const id=p.get('user_id').slice(3);return ok(id===USER?[{workspace_id:WS}]:id===OTHER?[{workspace_id:WS2}]:[]);}
   // 앱 값만 id=1에서(갱신 토큰 칸은 읽지 않음). 구글 갱신 토큰은 작업공간별 연결 행에서.
   if(name==='public_policy_drive_config'){assert.ok(!/refresh/.test(p.get('select')),'id=1 refresh token is never read');return ok([{google_client_id:'c',google_client_secret:'s'}]);}
   if(name==='app_drive_connections'){const ws=p.get('workspace_id').slice(3);return ok(gdConn[ws]?[{google_refresh_token:gdConn[ws]}]:[]);}
   const t=T[name];assert.ok(t,name);
   const rep=/representation/.test(h.Prefer||'');
   if(method==='GET'){let r=db[t].filter(x=>match(x,p));
    // 운영 PostgREST처럼: order(한 칸 오름차순)·limit를 입히고, 답 하나는 1,000줄(db.maxRows)에서 말없이 자른다.
    const ord=/^([a-z_]+)\.asc$/.exec(p.get('order')||'');if(ord)r=[...r].sort((a,b)=>String(a[ord[1]])<String(b[ord[1]])?-1:String(a[ord[1]])>String(b[ord[1]])?1:0);
    if(!/count=exact/.test(h.Prefer||''))r=r.slice(0,Math.min(Number(p.get('limit'))||Infinity,db.maxRows||1000));
    if(/count=exact/.test(h.Prefer||'')){const n=r.length,lim=Number(p.get('limit')||n);return ok(r.slice(0,lim),200,{'content-range':n?`0-${Math.min(n,lim)-1}/${n}`:'*/0'});}return ok(r);}
   if(method==='POST'){const ignore=/ignore-duplicates/.test(h.Prefer||'');const made=[];
    // 운영 Postgres와 같게: merge-duplicates(ON CONFLICT DO UPDATE) 한 묶음 안에 같은 키가 두 번이면 묶음 전체를 거절(21000, HTTP 500).
    if(/merge-duplicates/.test(h.Prefer||'')){const ks=[].concat(JSON.parse(init.body)).map(r=>key[t]?.(r));if(new Set(ks).size!==ks.length){db.rejected=(db.rejected||0)+1;return ok({code:'21000',message:'ON CONFLICT DO UPDATE command cannot affect row a second time'},500);}}
    for(let r of [].concat(JSON.parse(init.body))){
     if(t==='jobs'){if(db.jobsDown)return ok({code:'PGRST205'},404);
      assert.ok(!('id' in r)&&!('sent_bytes' in r)&&!('lease_until' in r),'only granted insert columns');
      r={id:'b0000000-0000-4000-8000-'+String(++jobN).padStart(12,'0'),sent_bytes:0,attempts:0,lease_until:null,started_at:null,result_item_id:null,kept_original:false,created_at:new Date(clock).toISOString(),updated_at:new Date(clock).toISOString(),...r};}
     const i=db[t].findIndex(x=>key[t](x)===key[t](r));if(i<0){db[t].push({...r});made.push(db[t].at(-1));}else if(!ignore){Object.assign(db[t][i],r);made.push(db[t][i]);}}
    return rep?ok(made,201):ok(null,201);}
   if(method==='PATCH'){const v=JSON.parse(init.body);if(t==='jobs')for(const k of Object.keys(v))assert.ok(['status','sent_bytes','result_name','result_item_id','kept_original','error_code','lease_until','attempts','started_at','finished_at','updated_at'].includes(k),'only granted update columns: '+k);const hit=db[t].filter(x=>match(x,p));hit.forEach(x=>Object.assign(x,v));return rep?ok(hit):ok(null,204);}
   if(method==='DELETE'){const hit=db[t].filter(x=>match(x,p));db[t]=db[t].filter(x=>!match(x,p));return rep?ok(hit):ok(null,204);}
  }
  if(u.host==='oauth2.googleapis.com'&&u.pathname==='/token')return ok({access_token:GD_ACCESS,scope:gdScope,expires_in:3600});
  if(u.host==='login.microsoftonline.com'){const b=new URLSearchParams(init.body);assert.equal(b.get('scope'),'Files.ReadWrite offline_access User.Read');
   return ok({access_token:OD_ACCESS,refresh_token:'synthetic-refresh-2',expires_in:3600});}
  // 구글 DELETE는 영구 삭제다: 휴지통에 있는 내 파일(내 드라이브, 지울 수 있음)에만 간다(FILES-휴지통영구삭제 purge). 원드라이브 DELETE는 items/{id}(휴지통)만.
  if(u.host==='www.googleapis.com'&&method==='DELETE'){const gm=/^\/drive\/v3\/files\/([A-Za-z0-9_-]+)$/.exec(u.pathname);assert.ok(gm,'Google DELETE only on one file');
   assert.equal(u.search,'','no query on Google DELETE (no supportsAllDrives)');const f=gdFile(gm[1]);
   assert.ok(f&&f.trashed===true&&f.ownedByMe===true&&!f.driveId&&f.canDelete!==false,'Google DELETE only for my trashed deletable file');}
  // FILES-전송취소: 원드라이브 이어 올리기 자리 취소(DELETE 자리 주소, 토큰 없이). 자리만 없어지고 파일은 생기지 않는다.
  else if(method==='DELETE'&&isOdSlot(u.host)){assert.equal(h.Authorization,undefined,'upload cancel gets no token');const up=uploads[url];if(up)up.gone=true;(od.cancelled||=[]).push(url);return new Response(null,{status:204});}
  else if(method==='DELETE')assert.match(u.pathname,/^\/v1\.0\/me\/drive\/items\/[^/]+$/,'only OneDrive recycle-bin delete');
  if(method!=='GET')writes.push({method,host:u.host,path:u.pathname,search:u.search,body:typeof init.body==='string'?JSON.parse(init.body):null});
  if(method==='GET'&&isOdSlot(u.host)){assert.equal(h.Authorization,undefined,'upload status gets no token');const up=uploads[url];
   if(!up||up.gone)return ok({error:{}},404);return ok({nextExpectedRanges:[up.bytes.length+'-']});}
  // 이어 올리기 조각(토큰 없이).
  if(method==='PUT'&&(isOdSlot(u.host)||(u.host==='www.googleapis.com'&&u.searchParams.get('upload_id')))){
   assert.equal(h.Authorization,undefined,'upload URL gets no token');
   const up=uploads[url];if(!up||up.gone)return new Response(null,{status:404});const m=/^bytes (\d+)-(\d+)\/(\d+)$|^bytes \*\/(\d+)$/.exec(h['Content-Range']);assert.ok(m,h['Content-Range']);
   if(m[1]!==undefined){assert.equal(Number(m[1]),up.bytes.length);up.bytes=Buffer.concat([up.bytes,Buffer.from(init.body)]);}
   const total=Number(m[3]??m[4]);
   if(up.failNext){up.failNext--;return new Response(null,{status:503});}
   if(up.bytes.length<total)return new Response(null,{status:up.dest==='gd'?308:202,headers:up.dest==='gd'&&up.bytes.length?{range:'bytes=0-'+(up.bytes.length-1)}:{}});
   const bytes=up.corrupt?Buffer.concat([up.bytes.subarray(1),Buffer.from([0])]):up.bytes;
   const born=new Date(clock).toISOString();
   if(up.dest==='gd'){const f={id:'GUP',name:up.name,mimeType:'application/pdf',parents:up.parents,size:String(bytes.length),md5Checksum:hashOf('md5',bytes),ownedByMe:true,createdTime:born};(gd.uploaded||={})[f.id]=f;return ok(f,200);}
   const it={id:'OUP!7',name:up.name,size:bytes.length,file:{mimeType:'application/octet-stream',hashes:{sha1Hash:hashOf('sha1',bytes).toUpperCase()}},parentReference:{id:up.parent},createdDateTime:born};(od.copies||={})[it.id]=it;
   return ok(it,201);
  }
  if(u.host==='www.googleapis.com'){
   assert.equal(h.Authorization,'Bearer '+GD_ACCESS);
   const P=u.pathname.replace('/drive/v3','');
   if(P==='/files/root')return ok({id:gd.root});
   if(P==='/changes/startPageToken')return ok({startPageToken:gd.start});
   if(u.pathname==='/upload/drive/v3/files'&&method==='POST'){assert.equal(u.searchParams.get('uploadType'),'resumable');const b=JSON.parse(init.body);
    const loc='https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=U'+(Object.keys(uploads).length+1);
    uploads[loc]={dest:'gd',name:b.name,parents:b.parents,bytes:Buffer.alloc(0),corrupt:gd.corrupt,origin:h.Origin};return new Response(null,{status:200,headers:{location:loc}});}
   if(P==='/files'&&method==='POST'){const b=JSON.parse(init.body);assert.equal(b.mimeType,'application/vnd.google-apps.folder');
    gd.mk=(gd.mk||0)+1;const f={id:gd.mk===1?'GNEW':'GNEW'+gd.mk,name:b.name,mimeType:b.mimeType,parents:b.parents,ownedByMe:true};(gd.made||=[]).push(f);return ok(f);}
   const cp=/^\/files\/([A-Za-z0-9_-]+)\/copy$/.exec(P);
   if(cp&&method==='POST'){const src=gdFile(cp[1])||(gd.children||[]).find(x=>x.id===cp[1]);assert.ok(src,'copy known file');const b=JSON.parse(init.body);
    gd.cp=(gd.cp||0)+1;const f={...src,id:'GCP'+gd.cp,name:b.name,parents:b.parents,trashed:false};(gd.made||=[]).push(f);return ok(f);}
   const wm=/^\/files\/([A-Za-z0-9_-]+)$/.exec(P);
   if(wm&&method==='PATCH'){const f=gdFile(wm[1]);assert.ok(f,'patch known file');const b=JSON.parse(init.body);
    if(b.name)f.name=b.name;if(b.trashed===true)f.trashed=true;if(b.trashed===false)f.trashed=false;
    if(u.searchParams.get('addParents')){assert.deepEqual(u.searchParams.get('removeParents').split(','),f.parents);f.parents=[u.searchParams.get('addParents')];}
    return ok({...f});}
   if(wm&&method==='DELETE'){const f=gdFile(wm[1]);if(gd.purgeFail===wm[1])return ok({error:{}},500);gd.trash=(gd.trash||[]).filter(x=>x.id!==f.id);(gd.purged||=[]).push(f.id);return new Response(null,{status:204});}
   if(wm&&method==='GET'&&u.searchParams.get('fields')==='id,trashed,ownedByMe,driveId,capabilities(canDelete)'){const f=gdFile(wm[1]);if(!f)return ok({error:{}},404);
    return ok({id:f.id,trashed:f.trashed===true,ownedByMe:f.ownedByMe,...(f.driveId?{driveId:f.driveId}:{}),capabilities:{canDelete:f.canDelete!==false}});}
   if(wm&&method==='GET'&&u.searchParams.get('fields')==='id,trashed,ownedByMe'){const f=gdFile(wm[1]);if(!f)return ok({error:{}},404);return ok({id:f.id,trashed:f.trashed===true,ownedByMe:f.ownedByMe});}
   if(wm&&method==='GET'&&u.searchParams.get('fields')==='id,name,mimeType,parents,size,modifiedTime,createdTime,md5Checksum,trashed,ownedByMe'){const f=gdFile(wm[1])||(gd.elsewhere||[]).find(x=>x.id===wm[1]);return f?ok(f):ok({error:{}},404);}
   if(P==='/files'&&u.searchParams.get('q')==="'me' in owners and trashed=true"){gd.trashLists=(gd.trashLists||0)+1;assert.equal(u.searchParams.get('pageSize'),'100');const tok=u.searchParams.get('pageToken');const all=(gd.trash||[]).filter(f=>f.trashed===true);const i=tok?Number(tok):0;
    return ok({files:all.slice(i,i+2),...(i+2<all.length?{nextPageToken:String(i+2)}:{})});}
   if(wm&&u.searchParams.get('fields')==='parents,ownedByMe'){const f=gdFile(wm[1]);return ok({parents:f.parents,ownedByMe:f.ownedByMe});}
   if(P==='/files'&&/ in parents/.test(u.searchParams.get('q')||'')){const m=/^'([^']+)' in parents and 'me' in owners and trashed=false$/.exec(u.searchParams.get('q'));assert.ok(m,'children q');
    return ok({files:(gd.children||[]).filter(f=>f.parents[0]===m[1])});}
   if(P==='/files'){assert.equal(u.searchParams.get('q'),"'me' in owners and trashed=false");const tok=u.searchParams.get('pageToken');const i=tok?Number(tok):0;gd.callMs&&(clock+=gd.callMs);
    return ok({files:gd.pages[i],...(i+1<gd.pages.length?{nextPageToken:String(i+1)}:{})});}
   if(P==='/changes'){assert.equal(u.searchParams.get('restrictToMyDrive'),'true');if(u.searchParams.get('pageToken')==='bad')return ok({error:{}},400);
    return ok({changes:gd.changes,newStartPageToken:'101'});}
   const m=/^\/files\/([A-Za-z0-9_-]+)(\/export)?$/.exec(P);
   if(m&&m[2]){assert.equal(u.searchParams.get('mimeType'),'application/pdf');return new Response(new Uint8Array([37,80,68,70]),{headers:{'content-type':'application/pdf','content-length':'4'}});}
   if(m&&u.searchParams.get('alt')==='media'){const b=gd.media?.[m[1]]||new Uint8Array([9,9]);
    if(h.Range){const [a,z]=h.Range.slice(6).split('-').map(Number);gd.rangeMs&&(clock+=gd.rangeMs);gd.ranges=(gd.ranges||0)+1;const part=b.subarray(a,z+1);
     return new Response(part,{status:206,headers:{'content-type':'application/octet-stream','content-length':String(part.length),'content-range':`bytes ${a}-${a+part.length-1}/${b.length}`}});}
    return new Response(b,{headers:{'content-type':'application/pdf','content-length':String(b.length)}});}
   if(m&&gd.uploaded?.[m[1]]&&method==='GET')return ok(gd.uploaded[m[1]]);
   if(m)return ok({id:m[1],webViewLink:'https://drive.google.com/file/d/'+m[1]+'/view',thumbnailLink:'https://lh3.googleusercontent.com/t=s220',trashed:false});
  }
  if(u.host==='api.onedrive.com'&&u.pathname.startsWith('/v1.0/monitor/')){assert.equal(h.Authorization,undefined,'monitor URL gets no token');
   const n=u.pathname.split('/m').pop();return ok(od.copyFails?{status:'failed'}:{status:'completed',resourceId:'OCP!'+n},202);}
  if(u.host==='lh3.googleusercontent.com')return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/jpeg'}});
  if(u.host==='graph.microsoft.com'){
   assert.equal(h.Authorization,'Bearer '+OD_ACCESS);
   const P=u.pathname.replace('/v1.0','');
   if(P==='/me/drive/root')return ok({id:od.root});
   if(/\/children$/.test(P)&&method==='GET'){const par=/items\/([^/]+)\/children/.exec(P)?.[1];const pid=par?decodeURIComponent(par):od.root;
    return ok({value:(od.children||[]).filter(x=>x.parentReference.id===pid)});}
   if(P==='/me/drive/root/delta'){
    if(u.searchParams.get('token')==='expired'){if(od.gone410){od.gone410=false;return ok({error:{code:'resyncRequired'}},410);}}
    if(od.multi){od.callMs&&(clock+=od.callMs);const tk=u.searchParams.get('token')||'p0',n=Number(tk.slice(1));
     if(tk.startsWith('p'))return ok({value:od.multi[n],...(n+1<od.multi.length?{'@odata.nextLink':'https://graph.microsoft.com/v1.0/me/drive/root/delta?token=p'+(n+1)}:{'@odata.deltaLink':'https://graph.microsoft.com/v1.0/me/drive/root/delta?token=later'})});}
    if(u.searchParams.get('token')==='later')return ok({value:od.next,'@odata.deltaLink':'https://graph.microsoft.com/v1.0/me/drive/root/delta?token=later'});
    return ok({value:od.pages[0],'@odata.deltaLink':'https://graph.microsoft.com/v1.0/me/drive/root/delta?token='+(od.gone410?'expired':'later')});
   }
   if(method==='PUT'&&/:\/content$/.test(P)){const nm=decodeURIComponent(P.split(':/')[1]);const par=/items\/([^/:]+)/.exec(P)?.[1];
    const bytes=Buffer.from(init.body);return ok({id:'OUP!7',name:nm,size:bytes.length,file:{mimeType:'application/octet-stream',hashes:{sha1Hash:hashOf('sha1',bytes)}},parentReference:{id:par?decodeURIComponent(par):od.root},createdDateTime:new Date(clock).toISOString()},201);}
   // 받을 폴더의 이름으로 찾기(올리기 끝, 새 id를 화면이 못 받았을 때).
   if(method==='GET'&&/:\/[^/]+$/.test(P)&&!/:\/content$/.test(P)){const nm=decodeURIComponent(P.split(':/')[1]);const hit=Object.values(od.copies||{}).find(x=>x.name===nm);return hit?ok(hit):ok({error:{}},404);}
   if(method==='POST'&&/:\/createUploadSession$/.test(P)){const par=/items\/([^/:]+)/.exec(P)?.[1];const loc=od.slotUrl??`https://${od.slotHost||'sn1.up.1drv.com'}/up/`+(Object.keys(uploads).length+1);
    uploads[loc]={dest:'od',name:JSON.parse(init.body).item.name,parent:par?decodeURIComponent(par):od.root,bytes:Buffer.alloc(0),corrupt:od.corrupt};return ok({uploadUrl:loc});}
   if(method==='POST'&&/\/children$/.test(P)){const b=JSON.parse(init.body);assert.equal(b['@microsoft.graph.conflictBehavior'],'fail');
    const par=/items\/([^/]+)\/children/.exec(P)?.[1];return ok({id:'ONEW!9',name:b.name,folder:{childCount:0},parentReference:{id:par?decodeURIComponent(par):od.root}},201);}
   if(P==='/me/drive'&&method==='GET')return ok({id:'DRIVE1'});
   const oc=/^\/me\/drive\/items\/([^/]+)\/copy$/.exec(P);
   if(oc&&method==='POST'){const src=odItem(decodeURIComponent(oc[1]));assert.ok(src);const b=JSON.parse(init.body);assert.equal(b.parentReference.driveId,'DRIVE1');
    assert.equal(u.searchParams.get('@microsoft.graph.conflictBehavior'),'rename','never replace');
    od.cp=(od.cp||0)+1;const nid='OCP!'+od.cp;(od.copies||={})[nid]={...src,id:nid,name:b.name,parentReference:{id:b.parentReference.id}};
    return new Response(null,{status:202,headers:{location:od.monitorHost===undefined?'https://api.onedrive.com/v1.0/monitor/m'+od.cp:od.monitorHost+od.cp}});}
   const im=/^\/me\/drive\/items\/([^/]+)$/.exec(P);
   if(im&&method==='GET'&&od.copies?.[decodeURIComponent(im[1])])return ok(od.copies[decodeURIComponent(im[1])]);
   if(im&&method==='DELETE'){assert.ok(odItem(decodeURIComponent(im[1])));return new Response(null,{status:204});}
   if(im&&method==='PATCH'){const it=odItem(decodeURIComponent(im[1]));assert.ok(it);const b=JSON.parse(init.body);
    if(b.name){if(od.taken===b.name)return ok({error:{code:'nameAlreadyExists'}},409);it.name=b.name;}
    if(b.parentReference)it.parentReference={id:b.parentReference.id};
    return ok({...it});}
   if(/\/content$/.test(P)){assert.equal(init.redirect,'manual');if(od.contentReply)return od.contentReply();const iid=/items\/([^/]+)\//.exec(P)?.[1]||'';
    return new Response(null,{status:302,headers:{location:DL+'?i='+iid+(u.searchParams.get('format')?'&pdf':'')}});}
   const m=/^\/me\/drive\/items\/([^/]+)$/.exec(P);
   if(m&&(u.searchParams.get('$select')||'').includes('downloadUrl')){const iid=decodeURIComponent(m[1]);
    return ok({id:iid,size:5,...(od.noFile?{}:{file:{mimeType:'image/jpeg'}}),'@microsoft.graph.downloadUrl':od.directUrl??DIRECT});}
   if(m)return ok({id:decodeURIComponent(m[1]),webUrl:'https://onedrive.live.com/?id=x'});
  }
  if(url.startsWith(DL)){assert.equal(h.Authorization,undefined,'pre-authenticated URL gets no token');
   if(url.endsWith('&pdf'))return new Response(new Uint8Array([37,80]),{headers:{'content-type':'application/pdf'}});
   if(calls.at(-2)?.path.includes('/thumbnails/'))return new Response(new Uint8Array([1]),{headers:{'content-type':'image/jpeg'}});
   const mid=decodeURIComponent(new URL(url).searchParams.get('i')||'');
   if(od.media?.[mid]&&h.Range){const b=od.media[mid];const [a,z]=h.Range.slice(6).split('-').map(Number);od.rangeMs&&(clock+=od.rangeMs);const part=b.subarray(a,z+1);
    return new Response(part,{status:206,headers:{'content-type':'application/octet-stream','content-length':String(part.length),'content-range':`bytes ${a}-${a+part.length-1}/${b.length}`}});}
   if(od.media?.[mid]){const b=od.media[mid];return new Response(b,{headers:{'content-type':'application/octet-stream','content-length':String(b.length)}});}
   return new Response('<script>x</script>',{status:h.Range?206:200,headers:{'content-type':'text/html','content-range':h.Range?'bytes 0-1/5':''}});}
  throw new Error('unexpected host '+u.host+u.pathname);
 }
 const handler=createCloudFilesHandler({fetch,env:k=>env[k],now:()=>clock,background:p=>pending.push(p)});
 // 서버 안 입구(다음 실행)를 열쇠로 부르고, 뒤에서 도는 실행이 끝날 때까지 기다린다.
 async function runTick(ws=WS,{sig,body}={}){
  const exp=clock+60000,b=body||{workspace_id:ws,exp};
  const r=await handler(new Request('https://fn.example.test/cloud-files',{method:'POST',headers:{Authorization:'Bearer '+ENV.SUPABASE_ANON_KEY,'content-type':'application/json',[TICK_HEADER]:sig??await tickSign(ENV.SUPABASE_SERVICE_ROLE_KEY,b.workspace_id,b.exp)},body:JSON.stringify(b)}));
  while(pending.length)await pending.shift();
  return r.status;
 }
 // 서버 예약 입구(S49-32): GitHub 예약처럼 게이트용 anon 열쇠 + 비밀 머리로 부르고, 뒤에서 도는 실행이 끝날 때까지 기다린다.
 async function runCron({secret=ENV.CLOUD_FILES_CRON_SECRET,headers={},body='{}',method='POST'}={}){
  const r=await handler(new Request('https://fn.example.test/cloud-files',{method,headers:{Authorization:'Bearer '+ENV.SUPABASE_ANON_KEY,'content-type':'application/json',...(secret===null?{}:{[CRON_HEADER]:secret}),...headers},...(method==='POST'?{body}:{})}));
  while(pending.length)await pending.shift();
  return {status:r.status,body:await r.json()};
 }
 const post=(body,jwt=JWT,headers={})=>handler(new Request('https://fn.example.test/cloud-files',{method:'POST',headers:{Authorization:'Bearer '+jwt,'content-type':'application/json',...headers},body:JSON.stringify(body)}));
 return {db,gd,od,calls,writes,uploads,ticks,handler,post,runTick,runCron,now:()=>clock,tick:ms=>{clock+=ms;}};
}
const j=async r=>({status:r.status,body:await r.json()});

test('gate: OPTIONS, login, owner — no operator feature key; each workspace uses only its own connections (S62-11)',async()=>{
 const w=world();
 assert.equal((await w.handler(new Request('https://fn.example.test',{method:'OPTIONS'}))).status,200);
 assert.equal((await w.handler(new Request('https://fn.example.test',{method:'POST',body:'{}'}))).status,401);
 assert.equal((await j(await w.post({action:'status'},'nope'))).status,401);
 assert.equal((await w.post({action:'nope'})).status,400);
 assert.equal((await w.post({action:'status'},JWT,{'content-type':'text/plain'})).status,415);
 // 다른 작업공간 owner(운영자 기능 키 없음): 문은 지나고 자기 작업공간 상태만. 구글 연결이 없으면 구글은 '연결 안 됨'.
 const o=await j(await w.post({action:'status'},JWT2));
 assert.equal(o.status,200);assert.equal(o.body.gd.connected,false);assert.equal(o.body.od.connected,false);
 const gs=await j(await w.post({action:'sync',source:'gd'},JWT2));
 assert.ok(!w.calls.some(c=>c.host==='oauth2.googleapis.com'),'no token exchange without own Google connection: '+JSON.stringify(gs));
 // 자기 구글 연결이 있으면 그 연결 토큰으로만(화면이 보낸 작업공간 값은 무시).
 const both=world({gdConn:{[WS]:'synthetic-gd-refresh',[WS2]:'synthetic-gd-refresh-other'}});
 const r2=await j(await both.post({action:'sync',source:'gd',workspace_id:WS},JWT2));assert.equal(r2.status,200);
 const sent=both.calls.filter(c=>c.host==='oauth2.googleapis.com').length;assert.equal(sent,1);
 assert.ok(both.calls.filter(c=>c.path==='/rest/v1/app_drive_connections').every(c=>c.search.startsWith(`?workspace_id=eq.${WS2}`)),'only the caller workspace connection row');
 assert.ok(both.db.items.length&&both.db.items.every(x=>x.workspace_id===WS2||x.source==='od'),'index rows written for the caller workspace');
 assert.ok(both.db.items.filter(x=>x.source==='gd').every(x=>x.workspace_id===WS2));
 const mis=world({gdConn:{}});
 const s=await j(await mis.post({action:'sync',source:'gd'}));
 assert.equal(s.body.gd?.error??s.body.error,'gd_not_connected','no own Google connection: never the project-wide one');
 const st=await j(await mis.post({action:'status'}));
 assert.equal(st.body.gd.connected,false);assert.equal(st.body.od.connected,true);
});

test('google: first scan via startPageToken + files.list, my drive only, root normalized, then changes follow',async()=>{
 const w=world();
 const r=await j(await w.post({action:'sync',source:'gd'}));
 assert.equal(r.status,200);assert.equal(r.body.gd.done,true);
 const ids=w.db.items.map(x=>x.item_id).sort();
 assert.deepEqual(ids,['GA','GDOC','GF1'],'남이 준 파일(ownedByMe false)은 넣지 않음');
 const ga=w.db.items.find(x=>x.item_id==='GA');
 assert.equal(ga.parent_id,'GF1');assert.equal(ga.hash,'md5:abcdef0123456789abcdef0123456789');assert.equal(ga.size_bytes,12);
 assert.equal(w.db.items.find(x=>x.item_id==='GF1').parent_id,null);
 const sync=w.db.sync.find(x=>x.source==='gd');
 assert.equal(sync.cursor,'101');assert.ok(sync.index_done_at);assert.equal(sync.next_page,null);assert.equal(sync.lock_until,null);
 assert.deepEqual(r.body.changed.map(x=>x.item_id).sort(),['GA','GDOC','GF1']);
 assert.ok(!JSON.stringify(r.body).includes('synthetic'),'no token in response');
 // 2분 안에는 클라우드를 부르지 않는다(F2).
 const n=w.calls.length;
 assert.equal((await j(await w.post({action:'sync',source:'gd'}))).body.gd.fresh,true);
 assert.ok(w.calls.slice(n).every(c=>c.host==='sb.example.test'));
 // 2분 뒤: 바뀐 것만. 지운 폴더는 그 아래까지 빠지고, 휴지통 파일은 trashed 표시.
 w.tick(FRESH_MS+1);
 w.gd.changes=[{fileId:'GF1',removed:true},{fileId:'GDOC',file:{id:'GDOC',name:'가상 문서',mimeType:'application/vnd.google-apps.document',parents:['ROOTG'],trashed:true,ownedByMe:true}},
  {fileId:'GN',file:{id:'GN',name:'새 파일.txt',mimeType:'text/plain',parents:['ROOTG'],ownedByMe:true}}];
 const c=await j(await w.post({action:'sync'}));
 assert.deepEqual(w.db.items.filter(x=>x.source==='gd').map(x=>x.item_id).sort(),['GDOC','GN']);
 assert.equal(w.db.items.find(x=>x.item_id==='GDOC').trashed,true);
 assert.deepEqual(c.body.removed.filter(x=>x.source==='gd').map(x=>x.id).sort(),['GA','GF1']);
 // 커서가 거절되면(400) 그 출처만 처음부터 다시 훑는다.
 w.tick(FRESH_MS+1);
 w.db.sync.find(x=>x.source==='gd').cursor='bad';w.gd.changes=[];
 await w.post({action:'sync',source:'gd'});
 assert.equal(w.db.sync.find(x=>x.source==='gd').cursor,null);
 w.tick(1000);
 const again=await j(await w.post({action:'sync',source:'gd'}));
 assert.equal(again.body.gd.done,true);
 assert.deepEqual(w.db.items.filter(x=>x.source==='gd').map(x=>x.item_id).sort(),['GA','GDOC','GF1'],'다시 훑으면 옛 줄(GN)은 빠짐');
});

test('onedrive: delta scan skips root, normalizes parent, saves rotated refresh token; deleted folder takes children; 410 rescans',async()=>{
 const w=world();
 const r=await j(await w.post({action:'sync',source:'od'}));
 assert.equal(r.body.od.done,true);
 assert.deepEqual(w.db.items.map(x=>x.item_id).sort(),['OF!2','OH!4','OX!3']);
 assert.equal(w.db.items.find(x=>x.item_id==='OF!2').parent_id,null);
 assert.equal(w.db.items.find(x=>x.item_id==='OX!3').hash,'qx:AAAA+/==');
 assert.equal(w.db.items.find(x=>x.item_id==='OH!4').hash,'sha1:'+'a'.repeat(40));
 assert.equal(w.db.conn[0].refresh_token,'synthetic-refresh-2');
 assert.match(w.db.sync.find(x=>x.source==='od').cursor,/^https:\/\/graph\.microsoft\.com\//);
 w.tick(FRESH_MS+1);
 w.od.next=[{id:'OF!2',deleted:{}}];
 const c=await j(await w.post({action:'sync',source:'od'}));
 assert.deepEqual(w.db.items.filter(x=>x.source==='od'),[]);
 assert.deepEqual(c.body.removed.map(x=>x.id).sort(),['OF!2','OH!4','OX!3']);
 // 410 resyncRequired → 처음부터
 const w2=world();w2.od.gone410=true;
 await w2.post({action:'sync',source:'od'});
 w2.tick(FRESH_MS+1);w2.od.gone410=true;
 const x=await j(await w2.post({action:'sync',source:'od'}));
 assert.equal(x.body.od.done,true);
 assert.deepEqual(w2.db.items.map(i=>i.item_id).sort(),['OF!2','OH!4','OX!3']);
});

test('onedrive: missing connection or widened scope is reported, not crashed',async()=>{
 assert.equal((await j(await world({odConn:false}).post({action:'sync',source:'od'}))).body.od.error,'od_not_connected');
 assert.equal((await j(await world({odScope:'Files.ReadWrite.All offline_access'}).post({action:'sync',source:'od'}))).body.od.error,'od_reconnect_needed');
 assert.equal((await j(await world({gdScope:FULL+'.file'}).post({action:'sync',source:'gd'}))).body.gd.error,'gd_scope_missing');
});

test('thumb, media, preview, open-url: only indexed items; risky types become downloads; no token reaches the pre-auth URL',async()=>{
 const w=world();
 await w.post({action:'sync'});
 assert.deepEqual(await j(await w.post({action:'media',source:'od',id:'NOPE!1'})),{status:404,body:{ok:false,error:'not_in_index'}});
 assert.equal((await w.post({action:'media',source:'gd',id:'bad id'})).status,400);
 assert.equal((await w.post({action:'media',source:'xx',id:'GA'})).status,400);
 const m=await w.post({action:'media',source:'od',id:'OH!4'},JWT,{range:'bytes=0-1'});
 assert.equal(m.status,206);assert.equal(m.headers.get('content-type'),'application/octet-stream');
 assert.match(m.headers.get('content-disposition'),/^attachment/);assert.equal(m.headers.get('x-content-type-options'),'nosniff');
 assert.ok(w.calls.some(c=>c.range==='bytes=0-1'&&c.host==='dl.example-1drv.test'));
 const g=await w.post({action:'media',source:'gd',id:'GA'});
 assert.equal(g.headers.get('content-type'),'application/pdf');assert.equal(g.headers.get('content-disposition'),null);
 assert.equal((await w.post({action:'media',source:'gd',id:'GDOC'})).status,415);
 assert.equal((await w.post({action:'media',source:'gd',id:'GF1'})).status,404,'folders are not media');
 const p1=await w.post({action:'preview',source:'od',id:'OX!3'});
 assert.equal(p1.status,200);assert.equal(p1.headers.get('content-type'),'application/pdf');
 assert.ok(w.calls.some(c=>c.path.endsWith('/content')&&c.search==='?format=pdf'));
 assert.equal((await w.post({action:'preview',source:'gd',id:'GDOC'})).headers.get('content-type'),'application/pdf');
 assert.equal((await w.post({action:'preview',source:'od',id:'OH!4'})).status,415);
 assert.equal((await w.post({action:'preview',source:'gd',id:'GA'})).status,415);
 assert.equal((await w.post({action:'thumb',source:'gd',id:'GA'})).headers.get('content-type'),'image/jpeg');
 assert.deepEqual((await j(await w.post({action:'open-url',source:'gd',id:'GF1'}))).body,{ok:true,url:'https://drive.google.com/file/d/GF1/view'});
 assert.deepEqual((await j(await w.post({action:'open-url',source:'od',id:'OX!3'}))).body,{ok:true,url:'https://onedrive.live.com/?id=x'});
 // 다른 작업공간 사람은 같은 id여도 못 받는다(문에서 막힘).
 assert.deepEqual(await j(await w.post({action:'media',source:'gd',id:'GA'},JWT2)),{status:404,body:{ok:false,error:'not_in_index'}},'other workspace: only its own index — this workspace item is not there');
});

test('helpers: rows, open url hosts, served types',()=>{
 assert.equal(odRow(WS,'R',{id:'R',root:{}},'t'),null);
 assert.equal(odRow(WS,'R',{id:'a b',name:'x',parentReference:{id:'R'}},'t'),null);
 // 폴더도 파일도 아닌 항목(개인 중요 보관소 등)은 색인에 넣지 않는다.
 assert.equal(odRow(WS,'R',{id:'V1',name:'개인 중요 보관소',specialFolder:{name:'vault'},parentReference:{id:'R'}},'t'),null);
 assert.equal(odRow(WS,'R',{id:'F1',name:'a',folder:{childCount:1},parentReference:{id:'R'}},'t').is_folder,true);
 assert.equal(odRow(WS,'R',{id:'F2',name:'a.txt',file:{mimeType:'text/plain'},parentReference:{id:'R'}},'t').is_folder,false);
 assert.equal(gdRow(WS,'R',{id:'X',name:'n',ownedByMe:false},'t'),null);
 assert.equal(gdRow(WS,'R',{id:'X',name:'',ownedByMe:true},'t'),null);
 assert.equal(safeOpenUrl('gd','https://evil.example/x'),null);
 assert.equal(safeOpenUrl('od','http://onedrive.live.com/x'),null);
 assert.equal(safeOpenUrl('od','https://x.sharepoint.com/a'),'https://x.sharepoint.com/a');
 for(const t of ['text/html','image/svg+xml','application/javascript','application/xhtml+xml',null])assert.equal(servedType(t).inline,false,String(t));
 for(const t of ['image/jpeg','video/mp4','application/pdf','text/plain; charset=utf-8'])assert.equal(servedType(t).inline,true,t);
});

test('static: no trash emptying, sharing links, permission or owner changes; Google DELETE only in purge after the trash check',()=>{
 const src=read('supabase/functions/cloud-files/handler.ts')+read('supabase/functions/cloud-files/index.ts');
 const code=src.split('\n').filter(l=>!l.trim().startsWith('//')).join('\n');
 for(const bad of [/permanentDelete/i,/emptyTrash/i,/\/trash\b/,/createLink/i,/\/invite\b/i,/\/permissions/i,/transferOwnership/i,/Files\.ReadWrite\.All/,
  /\/restore\b/i,/supportsAllDrives/i])assert.doesNotMatch(code,bad,String(bad));
 // DELETE는 원드라이브 휴지통 한 곳(toTrash)과 구글 휴지통 영구 삭제 한 곳(purge)뿐. 휴지통으로 보낼 때 구글은 PATCH trashed:true만.
 assert.equal((code.match(/"DELETE"\)/g)||[]).length,2,'OneDrive recycle-bin DELETE + Google purge DELETE');
 const purge=code.slice(code.indexOf('async purge('),code.indexOf('async across('));
 assert.match(purge,/gd_purge", token, `\$\{DRIVE\}\/files\/\$\{encodeURIComponent\(id\)\}`, "DELETE"\)/,'Google DELETE is only the purge call');
 assert.equal((code.match(/gd_purge", token/g)||[]).length,1);
 const pickAt=purge.indexOf('gd_purge_pick'),delAt=purge.indexOf('"gd_purge", token');
 assert.ok(pickAt>0&&pickAt<delAt,'purge asks Google about the file before DELETE');
 assert.match(purge,/f\.trashed !== true \|\| f\.ownedByMe !== true \|\| f\.driveId !== undefined/);
 assert.match(purge,/caps\?\.canDelete !== true/);
 assert.match(purge,/ids\.length > PURGE_MAX/);
 assert.doesNotMatch(purge,/log\([^)]*\bid\b/,'no file id in logs');
 assert.match(code,/od_trash", token, `\$\{GRAPH\}\/me\/drive\/items\/\$\{encodeURIComponent\(id\)\}`, "DELETE"\)/);
 assert.match(code,/gd_trash", token, `\$\{DRIVE\}\/files\/[^`]+`, "PATCH", \{ trashed: true \}\)/);
 // 모든 쓰기 action은 confirm:true를 먼저 본다.
 for(const a of ['rename','mkdir','move','trash','untrash','purge','across','copy','job_add','job_pause','job_resume','job_cancel'])assert.match(code,new RegExp(`async ${a}\\(\\{[^}]*\\}\\) \\{\\n\\s*mustConfirm\\(b\\);`),a);
 // S62-11: 운영자 기능 키·단 하나 작업공간 판정 없음. 구글 갱신 토큰은 작업공간별 연결 행에서만.
 assert.doesNotMatch(code,/app_my_features|app_operator_feature_workspace|DRIVE_WORKSPACE_SLUG|kptu-work|feature_required"\)/);
 assert.doesNotMatch(code,/public_policy_drive_config[^"`]*google_refresh_token/);
 assert.match(code,/app_drive_connections\?workspace_id=eq\.\$\{workspaceId\}/);
 assert.match(read('supabase/functions/cloud-files/index.ts'),/verify_jwt=true/);
 assert.doesNotMatch(code,/console\.log/);
});

test('write gate: confirm:true required, other workspace blocked, only indexed items, bad names rejected',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const n=w.writes.length;
 assert.deepEqual(await j(await w.post({action:'rename',source:'od',id:'OX!3',name:'새 이름.docx'})),{status:400,body:{ok:false,error:'confirm_required'}});
 assert.equal((await w.post({action:'trash',source:'od',ids:['OX!3'],confirm:'yes'})).status,400);
 assert.deepEqual(await j(await w.post({action:'rename',source:'od',id:'OX!3',name:'x.docx',confirm:true},JWT2)),{status:404,body:{ok:false,error:'not_in_index'}},'other workspace: only its own index — this workspace item is not there');
 assert.equal((await w.post({action:'rename',source:'od',id:'OX!3',name:'x.docx',confirm:true},'nope')).status,401);
 assert.equal((await w.post({action:'rename',source:'od',id:'NOPE!1',name:'x',confirm:true})).status,404);
 assert.equal((await w.post({action:'trash',source:'gd',ids:['GA','NOPE'],confirm:true})).status,404,'one unknown id stops the whole batch');
 for(const bad of ['', 'a/b', 'a\\b', 'x.', 'a:b', 'x'.repeat(121), 'a\u0000b'])
  assert.deepEqual((await j(await w.post({action:'rename',source:'gd',id:'GA',name:bad,confirm:true}))).body.error,'name_invalid',JSON.stringify(bad));
 assert.equal((await w.post({action:'trash',source:'gd',ids:[],confirm:true})).status,400);
 assert.equal((await w.post({action:'trash',source:'gd',ids:Array.from({length:201},(_,i)=>'G'+i),confirm:true})).status,400,'over 200');
 assert.equal((await w.post({action:'trash',source:'gd',ids:['GA','GA'],confirm:true})).status,400,'duplicates');
 assert.equal(w.writes.length,n,'nothing was written to any cloud');
 // 다른 작업공간의 색인 줄은 대상이 아니다(작업공간은 서버가 로그인에서 정함).
 w.db.items.push({workspace_id:WS2,source:'gd',item_id:'GZ',parent_id:null,name:'남의 것',is_folder:false,trashed:false});
 assert.equal((await w.post({action:'trash',source:'gd',ids:['GZ'],confirm:true})).status,404);
});

test('rename and mkdir: cloud first, then index updated in the same request; same-name blocked',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'rename',source:'od',id:'OX!3',name:'회의 정리.docx',confirm:true}));
 assert.equal(r.status,200);assert.equal(r.body.changed[0].name,'회의 정리.docx');
 assert.equal(w.db.items.find(x=>x.item_id==='OX!3').name,'회의 정리.docx');
 assert.ok(w.writes.some(x=>x.method==='PATCH'&&x.search.includes('conflictBehavior=fail')));
 assert.equal((await j(await w.post({action:'rename',source:'od',id:'OX!3',name:'PAGE.HTML',confirm:true}))).body.error,'name_taken','case-insensitive sibling');
 w.od.taken='겹침.docx';
 assert.deepEqual(await j(await w.post({action:'rename',source:'od',id:'OX!3',name:'겹침.docx',confirm:true})),{status:409,body:{ok:false,error:'name_taken'}});
 const g=await j(await w.post({action:'rename',source:'gd',id:'GA',name:'고친 초안.pdf',confirm:true}));
 assert.equal(g.body.changed[0].parent_id,'GF1');assert.equal(w.db.items.find(x=>x.item_id==='GA').name,'고친 초안.pdf');
 const m=await j(await w.post({action:'mkdir',source:'gd',parent:'GF1',name:'새 폴더',confirm:true}));
 assert.equal(m.body.changed[0].item_id,'GNEW');assert.equal(m.body.changed[0].is_folder,true);assert.equal(m.body.changed[0].parent_id,'GF1');
 const mr=await j(await w.post({action:'mkdir',source:'od',parent:null,name:'맨 위 새 폴더',confirm:true}));
 assert.equal(mr.body.changed[0].parent_id,null,'root parent normalized');
 assert.equal((await w.post({action:'mkdir',source:'gd',parent:'GA',name:'x',confirm:true})).status,400,'parent must be a folder');
 assert.equal((await j(await w.post({action:'mkdir',source:'od',parent:null,name:'문서',confirm:true}))).body.error,'name_taken');
 assert.ok(!JSON.stringify(r.body).includes('synthetic'));
});

test('move within a cloud: parents swapped, folder cannot go under itself, results reflected',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'move',source:'gd',ids:['GA'],to:null,confirm:true}));
 assert.equal(r.status,200);assert.equal(r.body.changed[0].parent_id,null);assert.deepEqual(r.body.failed,[]);assert.deepEqual(r.body.left,[]);
 const pw=w.writes.find(x=>x.method==='PATCH'&&x.path.endsWith('/files/GA'));
 assert.equal(new URLSearchParams(pw.search).get('addParents'),'ROOTG');assert.equal(new URLSearchParams(pw.search).get('removeParents'),'GF1');
 assert.equal(w.db.items.find(x=>x.item_id==='GA').parent_id,null);
 assert.equal((await j(await w.post({action:'move',source:'gd',ids:['GF1'],to:'GF1',confirm:true}))).body.error,'move_into_self');
 const o=await j(await w.post({action:'move',source:'od',ids:['OX!3','OH!4'],to:null,confirm:true}));
 assert.deepEqual(o.body.changed.map(x=>x.item_id).sort(),['OH!4','OX!3']);
 assert.ok(o.body.changed.every(x=>x.parent_id===null));
 const back=await j(await w.post({action:'move',source:'od',ids:['OX!3'],to:'OF!2',confirm:true}));
 assert.equal(back.body.changed[0].parent_id,'OF!2');
 assert.equal((await w.post({action:'move',source:'od',ids:['OX!3'],to:'OH!4',confirm:true})).status,400,'destination must be a folder');
});

test('trash: OneDrive goes to its own recycle bin (DELETE items/{id}), Google only trashed:true; folder takes children out of the index',async()=>{
 const w=world();
 await w.post({action:'sync'});
 w.db.stars.push({workspace_id:WS,source:'od',item_id:'OX!3'});
 const r=await j(await w.post({action:'trash',source:'od',ids:['OF!2'],confirm:true}));
 assert.equal(r.status,200);
 assert.deepEqual(r.body.removed.map(x=>x.id).sort(),['OF!2','OH!4','OX!3']);
 assert.deepEqual(w.db.items.filter(x=>x.source==='od'),[]);assert.deepEqual(w.db.stars,[]);
 assert.deepEqual(w.writes.filter(x=>x.method==='DELETE').map(x=>x.path),['/v1.0/me/drive/items/OF!2']);
 const g=await j(await w.post({action:'trash',source:'gd',ids:['GA','GDOC'],confirm:true}));
 assert.deepEqual(g.body.removed.map(x=>x.id).sort(),['GA','GDOC']);
 assert.ok(w.writes.filter(x=>x.host==='www.googleapis.com').every(x=>x.method==='PATCH'&&x.body.trashed===true));
});

test('across: one file, size and hash checked, original trashed only after the copy matches',async()=>{
 const bytes=Buffer.from(Array.from({length:3000},(_,i)=>(i*7)&255));
 const w=world();
 w.gd.pages[0].push({id:'GB',name:'옮길 파일.pdf',mimeType:'application/pdf',parents:['GF1'],size:String(bytes.length),md5Checksum:createHash('md5').update(bytes).digest('hex'),ownedByMe:true});
 w.gd.media={GB:bytes};
 await w.post({action:'sync'});
 // 구글 → 원드라이브(작은 파일은 한 번에 PUT)
 const r=await j(await w.post({action:'across',source:'gd',id:'GB',to_source:'od',to:'OF!2',confirm:true}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(r.body.changed[0].source,'od');assert.equal(r.body.changed[0].parent_id,'OF!2');assert.equal(r.body.changed[0].size_bytes,3000);
 assert.deepEqual(r.body.removed,[{source:'gd',id:'GB'}]);assert.equal(r.body.kept_original,false);
 assert.equal(w.gd.pages[0].find(x=>x.id==='GB').trashed,true,'original went to Google trash');
 assert.ok(w.db.items.some(x=>x.item_id==='OUP!7'));assert.ok(!w.db.items.some(x=>x.item_id==='GB'));
 // 원드라이브 → 구글(이어 올리기, 조각에는 토큰 없음). 이름이 겹치면 (2).
 const big=Buffer.alloc(11*1024*1024,5);
 w.od.pages[0].push({id:'OB!8',name:'가상 초안.pdf',size:big.length,file:{mimeType:'application/pdf',hashes:{sha1Hash:createHash('sha1').update(big).digest('hex')}},parentReference:{id:'OF!2'}});
 w.od.media={'OB!8':big};
 w.tick(FRESH_MS+1);w.od.next=[w.od.pages[0].at(-1)];
 await w.post({action:'sync',source:'od'});
 const x=await j(await w.post({action:'across',source:'od',id:'OB!8',to_source:'gd',to:'GF1',confirm:true}));
 assert.equal(x.status,200,JSON.stringify(x.body));
 assert.equal(Object.values(w.uploads).find(u=>u.dest==='gd').name,'가상 초안 (2).pdf');
 assert.equal(Object.values(w.uploads).find(u=>u.dest==='gd').bytes.length,big.length,'sent in chunks');
 assert.ok(w.writes.some(y=>y.method==='DELETE'&&y.path==='/v1.0/me/drive/items/OB!8'),'original to OneDrive recycle bin');
});

test('across: refuses folders, Google docs, unknown size, over 200MB, same cloud; corrupted copy is trashed and original kept',async()=>{
 const w=world();
 w.gd.pages[0].push({id:'GH',name:'큰 파일.zip',mimeType:'application/zip',parents:['ROOTG'],size:String(ACROSS_MAX_BYTES+1),ownedByMe:true},
  {id:'GQ',name:'작은.bin',mimeType:'application/octet-stream',parents:['ROOTG'],size:'4',md5Checksum:createHash('md5').update(Buffer.from([1,2,3,4])).digest('hex'),ownedByMe:true});
 w.gd.media={GQ:new Uint8Array([1,2,3,4])};
 await w.post({action:'sync'});
 const e=async b=>(await j(await w.post({confirm:true,action:'across',to_source:'od',to:null,...b}))).body.error;
 assert.equal(await e({source:'gd',id:'GF1'}),'across_folder');
 assert.equal(await e({source:'gd',id:'GDOC'}),'across_unsupported');
 assert.equal(await e({source:'gd',id:'GH'}),'too_large');
 assert.equal(await e({source:'gd',id:'GA',to_source:'gd'}),'dest_invalid');
 assert.equal(await e({source:'gd',id:'GA'}),'changed_since_index','index size 12 but cloud gives 2 bytes');
 // 원드라이브 쪽 결과 해시가 다르면: 새 것은 휴지통, 원본은 그대로.
 w.od.corrupt=true;
 const big=Buffer.alloc(5*1024*1024,1);
 w.gd.pages[0].push({id:'GR',name:'큰.bin',mimeType:'application/octet-stream',parents:['ROOTG'],size:String(big.length),md5Checksum:createHash('md5').update(big).digest('hex'),ownedByMe:true});
 w.gd.media.GR=big;w.tick(FRESH_MS+1);w.gd.changes=[{fileId:'GR',file:w.gd.pages[0].at(-1)}];
 await w.post({action:'sync',source:'gd'});
 const before=w.writes.length;
 assert.equal(await e({source:'gd',id:'GR'}),'verify_failed');
 const after=w.writes.slice(before);
 assert.ok(after.some(x=>x.method==='DELETE'&&x.path==='/v1.0/me/drive/items/OUP!7'),'bad copy to recycle bin');
 assert.ok(!after.some(x=>x.host==='www.googleapis.com'&&x.body?.trashed),'original untouched');
 assert.ok(w.db.items.some(x=>x.item_id==='GR'));
});

test('write helpers: names, id lists, unique names, upload hosts',()=>{
 assert.equal(cleanName('  보고서  초안.hwp '),'보고서 초안.hwp');
 assert.equal(cleanName('a/b'),null);assert.equal(cleanName(3),null);
 assert.deepEqual(idList(['A','B'],'gd'),['A','B']);assert.equal(idList(['A!1'],'gd'),null);assert.deepEqual(idList(['A!1'],'od'),['A!1']);
 assert.equal(uniqueName('a.pdf',['A.PDF','a (2).pdf']),'a (3).pdf');assert.equal(uniqueName('폴더',['x']),'폴더');assert.equal(uniqueName('.env',['.env']),'.env (2)');
 assert.equal(uniqueName('a (2).pdf',['a (2).pdf']),'a (3).pdf','already numbered keeps counting');assert.equal(uniqueName('보고서.hwp',['보고서.hwp','보고서 (2).hwp']),'보고서 (3).hwp');
 assert.equal(safeMonitorUrl('https://api.onedrive.com/v1.0/monitor/x'),'https://api.onedrive.com/v1.0/monitor/x');assert.equal(safeMonitorUrl('https://evil.example/monitor'),null);
 assert.equal(safeMonitorUrl('http://api.onedrive.com/m'),null);
 assert.equal(safeUploadUrl('gd','https://www.googleapis.com/upload/drive/v3/files?upload_id=1'),'https://www.googleapis.com/upload/drive/v3/files?upload_id=1');
 assert.equal(safeUploadUrl('gd','https://evil.example/upload/drive/v3/files'),null);
 assert.equal(safeUploadUrl('od','https://sn1.up.1drv.com/up/1'),'https://sn1.up.1drv.com/up/1');
 assert.equal(safeUploadUrl('od','https://1drv.com.evil.example/up'),null);
 assert.equal(safeUploadUrl('od','http://sn1.up.1drv.com/up/1'),null);
});

test('OneDrive hosts: upload, download and copy-monitor share one list; the personal host passes, look-alikes do not',()=>{
 const good='https://my.microsoftpersonalcontent.com/personal/x/up?tempauth=synthetic';
 for(const f of [v=>safeUploadUrl('od',v),safeDirectUrl,safeMonitorUrl])assert.equal(f(good),good);
 for(const t of OD_FILE_HOSTS){const u=`https://a${t}/x`;assert.equal(safeUploadUrl('od',u),u);assert.equal(safeDirectUrl(u),u);assert.equal(safeMonitorUrl(u),u);}
 for(const bad of ['https://evil-microsoftpersonalcontent.com/up','https://microsoftpersonalcontent.com.evil.test/up','https://my.microsoftpersonalcontent.com.evil.test/up',
  'http://my.microsoftpersonalcontent.com/up','https://my.microsoftpersonalcontent.com:8443/up','https://u:p@my.microsoftpersonalcontent.com/up','https://evil.test/my.microsoftpersonalcontent.com','',null]){
  for(const f of [v=>safeUploadUrl('od',v),safeDirectUrl,safeMonitorUrl])assert.equal(f(bad),null,String(bad));
 }
 assert.equal(safeUploadUrl('gd',good),null);
 // 더 넓히지 않았다: 받기에만 쓰는 호스트는 올리기 자리가 아니고, Graph는 받기·복사 확인 주소가 아니다.
 for(const h of ['a.livefilestore.com','a.svc.ms'])assert.equal(safeUploadUrl('od',`https://${h}/x`),null,h);
 assert.equal(safeDirectUrl('https://graph.microsoft.com/x'),null);assert.equal(safeMonitorUrl('https://graph.microsoft.com/x'),null);
 assert.equal(safeUploadUrl('od','https://api.onedrive.com/rup/x'),'https://api.onedrive.com/rup/x');
 // 폰 앱도 같은 끝자리를 모두 안다.
 for(const f of ['BackPut.kt','BackDown.kt']){const kt=read('android-app/app/src/main/java/kr/or/kptu/work/'+f);for(const t of OD_FILE_HOSTS)assert.ok(kt.includes(`"${t}"`),f+t);}
});

// 화면이 자리로 조각을 직접 보낸다(PUT): 서버가 내주는 원드라이브 파일 호스트는 화면 정책 connect-src에도 있어야 한다.
test('OneDrive upload hosts are all open in the page CSP connect-src',async()=>{
 const {WEB2_CSP}=await import('../../cloudflare/web2-csp.mjs');
 const connect=WEB2_CSP.split('; ').find(x=>x.startsWith('connect-src ')).split(' ');
 assert.ok(OD_FILE_HOSTS.includes('.microsoftpersonalcontent.com'));
 for(const t of OD_FILE_HOSTS){assert.ok(safeUploadUrl('od',`https://my${t}/up`),t);assert.ok(connect.includes('https://*'+t),t);}
});

test('deploy table: cloud-files registered once with verify_jwt true, live in production',()=>{
 const rows=read('docs/web2-env6b-edge-source.md').split('\n').filter(l=>/^\| \d+ \| `cloud-files` \|/.test(l));
 assert.equal(rows.length,1);
 assert.match(rows[0],/\| 운영 중\(버전은 functions list\) \| [^|]+ \| \*\*true\*\* \|/);
});

// S48-65: 쪽이 3개 넘게 이어지는 큰 드라이브(시간 상한으로 끊겨 여러 번 이어 받기)도 끝까지 훑는지.
const sampleOd=(pages,per)=>Array.from({length:pages},(_,p)=>Array.from({length:per},(_,i)=>{const n=p*per+i;
 return n%5===0?{id:'F'+n+'!1',name:'폴더'+n,folder:{childCount:1},parentReference:{id:'ODROOT!1'}}
  :{id:'X'+n+'!1',name:'파일'+n+'.txt',size:10,file:{mimeType:'text/plain',hashes:{sha1Hash:'B'.repeat(40)}},parentReference:{id:'F'+(n-n%5)+'!1'}};}));
test('onedrive: 5-page drive is scanned to the end across resumed calls (budget cut), no page skipped, nothing swept',async()=>{
 const w=world();w.od.multi=sampleOd(5,10);w.od.callMs=3000;
 let calls=0,last;
 do{last=(await j(await w.post({action:'sync',source:'od'}))).body.od;calls++;w.tick(1000);}while(last.more&&calls<10);
 assert.ok(calls>1,'시간 상한으로 여러 번에 나눠 받음');assert.equal(last.done,true);
 assert.equal(w.db.items.filter(x=>x.source==='od').length,50);
 assert.ok(w.db.sync.find(x=>x.source==='od').index_done_at);assert.equal(w.db.sync.find(x=>x.source==='od').next_page,null);
});
test('google: 5-page drive is scanned to the end across resumed calls (budget cut)',async()=>{
 const w=world();w.gd.callMs=3000;
 w.gd.pages=Array.from({length:5},(_,p)=>Array.from({length:10},(_,i)=>{const n=p*10+i;
  return n%5===0?{id:'GF'+n,name:'폴더'+n,mimeType:'application/vnd.google-apps.folder',parents:['ROOTG'],ownedByMe:true}
   :{id:'GX'+n,name:'파일'+n,mimeType:'text/plain',parents:['GF'+(n-n%5)],size:'3',ownedByMe:true};}));
 let calls=0,last;
 do{last=(await j(await w.post({action:'sync',source:'gd'}))).body.gd;calls++;w.tick(1000);}while(last.more&&calls<10);
 assert.ok(calls>1);assert.equal(last.done,true);
 assert.equal(w.db.items.filter(x=>x.source==='gd').length,50);
});

// S50-14 FILES-다안나옴 원인: 원드라이브 delta는 한 쪽 안에 같은 항목을 두 번 줄 수 있다(이름 바꿈·옮김·지움 뒤 되살림).
// 같은 키 두 줄을 한 번에 upsert하면 Postgres가 묶음을 거절해, 그 쪽에서 처음 훑기가 매번 실패하고 다음 쪽으로 못 넘어갔다
// (고치기 전: 둘째 쪽에서 last_error OD_STORE_UNAVAILABLE, next_page 그대로, index_done_at 빈 채 — 매번 같은 쪽에서 실패).
test('onedrive: duplicate ids inside one delta page (rename, delete→restore) — scan still finishes, last state wins, 3+ pages',async()=>{
 const w=world();w.od.multi=sampleOd(4,10);w.od.callMs=3000;
 const pg=w.od.multi[1],renamed=pg[2],back=pg[4],gone=w.od.multi[2][1];
 pg.splice(2,0,{...renamed,name:'옛이름.txt'});// 같은 파일이 옛 이름으로 먼저, 새 이름으로 나중에
 pg.push({id:back.id,deleted:{}},{...back});// 지움 뒤 되살림: 마지막은 살아 있음
 w.od.multi[2].push({id:gone.id,deleted:{}});// 마지막이 지움: 빠져야 함
 let calls=0,last;
 do{last=(await j(await w.post({action:'sync',source:'od'}))).body.od;calls++;w.tick(1000);}while(last.more&&calls<12);
 assert.equal(w.db.rejected||0,0,'한 묶음에 같은 키가 두 번 가지 않음');
 assert.equal(last.done,true,'끝까지 훑음');assert.ok(calls>1);
 const s=w.db.sync.find(x=>x.source==='od');assert.ok(s.index_done_at);assert.equal(s.next_page,null);assert.equal(s.last_error,null);
 const od=w.db.items.filter(x=>x.source==='od');
 assert.equal(od.length,39,'40개 중 마지막이 지움인 1개만 빠짐');
 assert.equal(od.find(x=>x.item_id===renamed.id).name,renamed.name,'마지막 이름');
 assert.ok(od.find(x=>x.item_id===back.id),'지움 뒤 되살린 것은 남음');
 assert.ok(!od.find(x=>x.item_id===gone.id));
});
test('google: same file twice in one changes page and folder read with a repeated child — no rejected batch',async()=>{
 const w=world();
 await w.post({action:'sync'});
 w.tick(FRESH_MS+1000);
 w.gd.changes=[{fileId:'GA',file:{id:'GA',name:'첫 이름.pdf',mimeType:'application/pdf',parents:['GF1'],ownedByMe:true}},
  {fileId:'GA',file:{id:'GA',name:'둘째 이름.pdf',mimeType:'application/pdf',parents:['GF1'],ownedByMe:true}}];
 const r=await j(await w.post({action:'sync',source:'gd'}));
 assert.equal(r.body.gd.done,true);assert.equal(w.db.rejected||0,0);
 assert.equal(w.db.items.find(x=>x.item_id==='GA').name,'둘째 이름.pdf');
 assert.equal(w.db.sync.find(x=>x.source==='gd').last_error,null);
 w.gd.children=[{id:'GK',name:'겹친 파일.txt',mimeType:'text/plain',parents:['GF1'],ownedByMe:true},{id:'GK',name:'겹친 파일.txt',mimeType:'text/plain',parents:['GF1'],ownedByMe:true}];
 const f=await j(await w.post({action:'folder',source:'gd',id:'GF1'}));
 assert.equal(f.status,200);assert.equal(f.body.found,1);assert.equal(w.db.rejected||0,0);
});
test('helpers: lastById and lastDeltaItems keep the last of each id',()=>{
 assert.deepEqual(lastById([{item_id:'a',n:1},{item_id:'b',n:2},{item_id:'a',n:3}]).map(r=>r.n),[2,3]);
 assert.deepEqual(lastDeltaItems([{id:'x',v:1},{id:'x',deleted:{}},{id:'y'}]).map(r=>r.id+(r.deleted?'-':'')),['x-','y']);
});

test('folder: 폴더만 클라우드에서 바로 읽어 색인에 합침 — 새로 찾은 줄만 돌려주고, 색인 밖 폴더·남의 파일은 거절/제외',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const before=w.db.items.length;
 w.od.children=[{id:'OX!3',name:'회의.docx',size:900,file:{mimeType:'text/plain',hashes:{}},parentReference:{id:'OF!2'}},
  {id:'ONEW!5',name:'새 파일.txt',size:7,file:{mimeType:'text/plain',hashes:{sha1Hash:'C'.repeat(40)}},parentReference:{id:'OF!2'}}];
 const r=await j(await w.post({action:'folder',source:'od',id:'OF!2'}));
 assert.equal(r.status,200);assert.equal(r.body.found,2);assert.equal(r.body.added,2,'OX!3은 이름은 같아도 수정 시각 칸이 달라져 바뀐 줄로 봄');
 assert.ok(w.db.items.find(x=>x.item_id==='ONEW!5'));assert.equal(w.db.items.length,before+1);
 const writes=()=>w.calls.filter(c=>c.method==='POST'&&String(c.path||c.url||'').includes('app_cloud_items')).length;
 const wrote=writes();assert.ok(wrote>0,'앞에서는 바뀐 줄을 썼다');
 const again=await j(await w.post({action:'folder',source:'od',id:'OF!2'}));
 assert.equal(again.body.added,0,'두 번째는 새로 찾은 것 없음');
 assert.equal(writes(),wrote,'안 바뀐 폴더를 다시 열면 색인에 아무것도 쓰지 않는다');
 w.gd.children=[{id:'GNEW2',name:'직접 읽은.txt',mimeType:'text/plain',parents:['GF1'],ownedByMe:true,size:'4'},{id:'GOTHER',name:'남의것',mimeType:'text/plain',parents:['GF1'],ownedByMe:false}];
 const g=await j(await w.post({action:'folder',source:'gd',id:'GF1'}));
 assert.equal(g.body.found,1);assert.ok(w.db.items.find(x=>x.item_id==='GNEW2'));assert.ok(!w.db.items.find(x=>x.item_id==='GOTHER'));
 const bad=await j(await w.post({action:'folder',source:'gd',id:'NOT_INDEXED'}));
 assert.equal(bad.status,404);
 assert.equal((await j(await w.post({action:'folder',source:'od',id:'bad id!'}))).status,400);
 assert.equal((await j(await w.post({action:'folder',source:'od',id:'OF!2'},JWT2))).status>=400,true,'다른 사용자 거절');
 assert.ok(!w.calls.some(c=>['POST','PATCH','DELETE','PUT'].includes(c.method)&&['graph.microsoft.com','www.googleapis.com'].includes(c.host)),'클라우드에는 쓰지 않음');
});

// FILES-통합 2-① 복사: 쓰기 문(confirm·주인·운영자 기능·색인 안)은 다른 쓰기와 같다. 원본은 그대로, 같은 이름은 번호를 붙여 둘 다 둔다(H-3).
test('copy gate: confirm:true required, other workspace only sees its own index, only indexed items; nothing written',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const n=w.writes.length;
 assert.deepEqual(await j(await w.post({action:'copy',source:'od',id:'OX!3',to:null})),{status:400,body:{ok:false,error:'confirm_required'}});
 assert.equal((await w.post({action:'copy',source:'od',id:'OX!3',to:null,confirm:'yes'})).status,400);
 assert.deepEqual(await j(await w.post({action:'copy',source:'od',id:'OX!3',to:null,confirm:true},JWT2)),{status:404,body:{ok:false,error:'not_in_index'}},'other workspace: only its own index');
 assert.equal((await w.post({action:'copy',source:'od',id:'OX!3',to:null,confirm:true},'nope')).status,401);
 assert.equal((await w.post({action:'copy',source:'od',id:'NOPE!1',to:null,confirm:true})).status,404);
 assert.equal((await w.post({action:'copy',source:'od',id:'OX!3',to:'OH!4',confirm:true})).status,400,'destination must be a folder');
 assert.equal((await j(await w.post({action:'copy',source:'od',id:'OX!3',to_source:'zz',to:null,confirm:true}))).body.error,'dest_invalid');
 w.db.items.push({workspace_id:WS2,source:'gd',item_id:'GZ',parent_id:null,name:'남의 것',is_folder:false,trashed:false,size_bytes:4});
 assert.equal((await w.post({action:'copy',source:'gd',id:'GZ',to:null,confirm:true})).status,404,'another workspace index row is not a target');
 assert.equal((await w.post({action:'copy',source:'gd',id:'GA',to_source:'od',to:'NOPE!9',confirm:true})).status,404,'destination outside the index');
 assert.equal(w.writes.length,n,'nothing was written to any cloud');
});

test('copy within OneDrive: copy + monitor (no token), same name gets (2), original untouched, new row indexed',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'copy',source:'od',id:'OX!3',to:'OF!2',confirm:true}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(r.body.changed[0].name,'회의 (2).docx');assert.equal(r.body.changed[0].parent_id,'OF!2');assert.deepEqual(r.body.removed,[]);
 const post=w.writes.find(x=>x.method==='POST'&&x.path.endsWith('/copy'));
 assert.deepEqual(post.body,{parentReference:{driveId:'DRIVE1',id:'OF!2'},name:'회의 (2).docx'});
 assert.ok(!w.writes.some(x=>x.method==='DELETE'||x.method==='PATCH'),'original never moved or trashed');
 assert.ok(w.db.items.some(x=>x.item_id==='OCP!1'&&x.name==='회의 (2).docx'));assert.ok(w.db.items.some(x=>x.item_id==='OX!3'&&!x.trashed));
 // 폴더째(같은 클라우드 안)는 된다. 안쪽 줄은 다음 맞추기가 들여온다(reload).
 const f=await j(await w.post({action:'copy',source:'od',id:'OF!2',to:null,confirm:true}));
 assert.equal(f.status,200);assert.equal(f.body.changed[0].name,'문서 (2)');assert.equal(f.body.reload,true);
 assert.equal((await j(await w.post({action:'copy',source:'od',id:'OF!2',to:'OF!2',confirm:true}))).body.error,'copy_into_self');
 // 진행 확인 주소가 원드라이브 주소가 아니면 따라가지 않는다(pending — 다음 맞추기가 들여온다).
 w.od.monitorHost='https://evil.example/m';
 const p=await j(await w.post({action:'copy',source:'od',id:'OH!4',to:null,confirm:true}));
 assert.equal(p.body.pending,true);assert.ok(!w.calls.some(c=>c.host==='evil.example'));
 w.od.monitorHost=undefined;w.od.copyFails=true;
 assert.equal((await j(await w.post({action:'copy',source:'od',id:'OH!4',to:null,confirm:true}))).body.error,'copy_failed');
});

test('copy within Google: files.copy for a file, folder copied by making folders and copying inside; big folders refused before writing',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'copy',source:'gd',id:'GA',to:'GF1',confirm:true}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(r.body.changed[0].name,'가상 초안 (2).pdf');assert.equal(r.body.changed[0].parent_id,'GF1');
 assert.ok(!w.writes.some(x=>x.host==='www.googleapis.com'&&(x.method==='PATCH'||x.method==='DELETE')),'original untouched');
 // 폴더째: GF1(안에 GA) → 맨 위. 맨 위에 같은 이름 폴더가 있으니 '가상폴더 (2)'.
 w.gd.children=[{id:'GA',name:'가상 초안.pdf',mimeType:'application/pdf',parents:['GF1'],size:'12',ownedByMe:true},
  {id:'GSUB',name:'안쪽',mimeType:'application/vnd.google-apps.folder',parents:['GF1'],ownedByMe:true},
  {id:'GIN',name:'안쪽 파일.txt',mimeType:'text/plain',parents:['GSUB'],size:'3',ownedByMe:true}];
 const f=await j(await w.post({action:'copy',source:'gd',id:'GF1',to:null,confirm:true}));
 assert.equal(f.status,200,JSON.stringify(f.body));
 assert.equal(f.body.changed[0].name,'가상폴더 (2)');assert.equal(f.body.changed[0].parent_id,null);assert.equal(f.body.copied,4);assert.equal(f.body.partial,false);
 const made=w.gd.made.slice(-4);
 assert.deepEqual(made.map(x=>x.name).sort(),['가상 초안.pdf','가상폴더 (2)','안쪽','안쪽 파일.txt'].sort());
 assert.equal(made.find(x=>x.name==='안쪽 파일.txt').parents[0],made.find(x=>x.name==='안쪽').id,'inside the new sub folder');
 assert.ok(w.db.items.some(x=>x.name==='안쪽 파일.txt'),'all made rows indexed');
 assert.equal((await j(await w.post({action:'copy',source:'gd',id:'GF1',to:'GF1',confirm:true}))).body.error,'copy_into_self');
 w.gd.children=Array.from({length:COPY_TREE_MAX+1},(_,i)=>({id:'GK'+i,name:'k'+i,mimeType:'text/plain',parents:['GF1'],size:'1',ownedByMe:true}));
 const before=w.writes.length;
 assert.equal((await j(await w.post({action:'copy',source:'gd',id:'GF1',to:null,confirm:true}))).body.error,'folder_too_big');
 assert.equal(w.writes.length,before,'counted before writing anything');
});

test('copy across clouds: same check as across but the original stays; folders and over 200MB refused',async()=>{
 const bytes=Buffer.from(Array.from({length:3000},(_,i)=>(i*3)&255));
 const w=world();
 w.gd.pages[0].push({id:'GB',name:'회의.docx',mimeType:'application/pdf',parents:['GF1'],size:String(bytes.length),md5Checksum:createHash('md5').update(bytes).digest('hex'),ownedByMe:true},
  {id:'GH',name:'큰 파일.zip',mimeType:'application/zip',parents:['ROOTG'],size:String(ACROSS_MAX_BYTES+1),ownedByMe:true});
 w.gd.media={GB:bytes};
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'copy',source:'gd',id:'GB',to_source:'od',to:'OF!2',confirm:true}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(r.body.changed[0].source,'od');assert.equal(r.body.changed[0].name,'회의 (2).docx','same name in OF!2 gets a number');assert.deepEqual(r.body.removed,[]);
 assert.notEqual(w.gd.pages[0].find(x=>x.id==='GB').trashed,true,'original not trashed');
 assert.ok(w.db.items.some(x=>x.item_id==='GB'&&!x.trashed));
 const e=async b=>(await j(await w.post({confirm:true,action:'copy',to_source:'od',to:null,...b}))).body.error;
 assert.equal(await e({source:'gd',id:'GF1'}),'across_folder','folder only within the same cloud (H-5)');
 assert.equal(await e({source:'gd',id:'GH'}),'too_large','over 200MB waits for 2-②');
 assert.equal(await e({source:'gd',id:'GDOC'}),'across_unsupported');
});

test('move numbered:true: same name in the destination gets a number instead of failing (H-3)',async()=>{
 const w=world();
 w.gd.pages[0].push({id:'GA2',name:'가상 초안.pdf',mimeType:'application/pdf',parents:['ROOTG'],size:'1',ownedByMe:true});
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'move',source:'gd',ids:['GA'],to:null,numbered:true,confirm:true}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 const pw=w.writes.find(x=>x.method==='PATCH'&&x.path.endsWith('/files/GA'));
 assert.deepEqual(pw.body,{name:'가상 초안 (2).pdf'});assert.equal(r.body.changed[0].name,'가상 초안 (2).pdf');
 // 없으면 이름을 바꾸지 않는다(지금 그대로).
 const o=await j(await w.post({action:'move',source:'od',ids:['OX!3'],to:null,confirm:true}));
 assert.equal(o.status,200);
 assert.deepEqual(w.writes.find(x=>x.method==='PATCH'&&x.path.endsWith('/items/OX!3')).body,{parentReference:{id:'ODROOT!1'}});
});

// ---- FILES-통합 2-② 전송 작업표(app_cloud_jobs) ----
const bigFile=(n,seed=1)=>{const b=Buffer.allocUnsafe(n);for(let i=0;i<n;i+=4096)b.fill((i/4096+seed)&255,i,Math.min(n,i+4096));return b;};

test('jobs gate: confirm:true, login, owner; malformed lists refused; same-cloud move is not a job; nothing written',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const add=(b,jwt)=>w.post({action:'job_add',kind:'copy',to_source:'od',to:null,items:[{source:'gd',id:'GA'}],...b},jwt);
 assert.deepEqual(await j(await add({})),{status:400,body:{ok:false,error:'confirm_required'}});
 assert.equal((await add({confirm:true},'nope')).status,401);
 assert.deepEqual(await j(await add({confirm:true},JWT2)),{status:404,body:{ok:false,error:'not_in_index'}},'other workspace: only its own index — this workspace item is not there');
 for(const bad of [{items:[]},{items:'x'},{kind:'delete'},{to_source:'ph'},{items:[{source:'gd',id:'GA'},{source:'gd',id:'GA'}]},
  {items:[{source:'gd',id:'GA',numbered:true,skip:true}]},{items:[{source:'gd',id:'GA',extra:1}]},{items:[{source:'gd',id:'GA',big:'yes'}]},
  {kind:'move',to_source:'gd',items:[{source:'gd',id:'GA'}]},{items:Array.from({length:201},(_,i)=>({source:'gd',id:'G'+i}))}])
  assert.deepEqual(await j(await add({confirm:true,...bad})),{status:400,body:{ok:false,error:'jobs_invalid'}},JSON.stringify(bad).slice(0,60));
 assert.equal((await add({confirm:true,items:[{source:'gd',id:'NOPE'}]})).status,404,'only indexed items');
 assert.equal((await add({confirm:true,to:'NOPE!1'})).status,404,'destination folder must be indexed');
 for(const a of ['job_pause','job_resume','job_cancel']){
  assert.deepEqual(await j(await w.post({action:a,all:true})),{status:400,body:{ok:false,error:'confirm_required'}});
  assert.equal((await w.post({action:a,confirm:true,ids:['not-a-uuid']})).status,400);
 }
 assert.deepEqual(await j(await w.post({action:'job_list'},JWT2)),{status:200,body:{ok:true,jobs:[]}},'other workspace: only its own (empty) job list');
 assert.equal(w.db.jobs.length,0);assert.equal(w.writes.length,0);assert.equal(w.ticks.length,0);
});

test('job tick: only with the server HMAC key; bad, expired or other-key ticks do nothing; paused rows never continue',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'gd',to:null,items:[{source:'gd',id:'GA'}]}));
 assert.equal(r.status,200);assert.equal(r.body.jobs[0].status,'queued');
 assert.equal(w.ticks.length,1,'adding wakes the server');
 assert.equal(w.ticks[0].body.workspace_id,WS);assert.match(w.ticks[0].sig,/^[0-9a-f]{64}$/);
 // 잘못된 열쇠·다른 열쇠·기한 지남·다른 몸통 = 401, 아무 일 없음.
 assert.equal(await w.runTick(WS,{sig:'0'.repeat(64)}),401);
 assert.equal(await w.runTick(WS,{sig:await tickSign('other-key',WS,w.now()+60000),body:{workspace_id:WS,exp:w.now()+60000}}),401);
 assert.equal(await w.runTick(WS,{body:{workspace_id:WS,exp:w.now()-1}}),401);
 assert.equal(await w.runTick(WS,{body:{workspace_id:WS,exp:w.now()+60000,extra:1}}),401);
 assert.equal(w.db.jobs[0].status,'queued');assert.equal(w.writes.length,0);
 // 사람이 멈춘 줄은 서버가 잇지 않는다.
 const p=await j(await w.post({action:'job_pause',confirm:true,all:true}));
 assert.equal(p.body.jobs[0].status,'paused');
 assert.equal(await w.runTick(),202);
 assert.equal(w.db.jobs[0].status,'paused');assert.equal(w.writes.length,0,'paused job untouched');
 // 만든 사람이 지금 그 작업공간 owner가 아니면 이어 가지 않는다(사람 없는 실행도 줄마다 다시 본다).
 await w.post({action:'job_resume',confirm:true,all:true});
 const off=world();off.db.jobs.push({...w.db.jobs[0],created_by:OTHER});
 assert.equal(await off.runTick(),202);assert.equal(off.db.jobs[0].status,'failed');assert.equal(off.writes.length,0);
 // 사람이 만들지 않은(자리에 없는) 상태 값은 받지 않는다: 'done'·'failed'·'skipped' 줄도 잇지 않는다.
 for(const st of ['done','failed','skipped']){const z=world();z.db.jobs.push({...w.db.jobs[0],status:st});assert.equal(await z.runTick(),202);assert.equal(z.db.jobs[0].status,st);assert.equal(z.writes.length,0);}
});

test('jobs: small copies and moves run in order on the server; same name numbered or skipped; screen view has no upload address',async()=>{
 const bytes=Buffer.from(Array.from({length:3000},(_,i)=>(i*5)&255));
 const w=world();
 w.gd.pages[0].push({id:'GB',name:'회의.docx',mimeType:'application/pdf',parents:['GF1'],size:String(bytes.length),md5Checksum:createHash('md5').update(bytes).digest('hex'),ownedByMe:true},
  {id:'GH',name:'큰 파일.zip',mimeType:'application/zip',parents:['ROOTG'],size:String(BIG_BYTES+1),ownedByMe:true});
 w.gd.media={GB:bytes};
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',to:'OF!2',items:[
  {source:'gd',id:'GB',numbered:true},{source:'gd',id:'GA',skip:true},{source:'gd',id:'GF1'},{source:'gd',id:'GDOC'},{source:'gd',id:'GH'}]}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.deepEqual(r.body.jobs.map(x=>[x.name,x.status,x.error_code,x.same_name]),[
  ['회의.docx','queued',null,'numbered'],['가상 초안.pdf','skipped',null,'skipped'],['가상폴더','failed','across_folder',null],
  ['가상 문서','failed','across_unsupported',null],['큰 파일.zip','failed','big_not_confirmed',null]]);
 assert.equal(w.writes.length,0,'nothing sent before the server runs');
 assert.equal(await w.runTick(),202);
 const done=w.db.jobs.find(x=>x.src_id==='GB');
 assert.equal(done.status,'done');assert.equal(done.result_name,'회의 (2).docx');assert.equal(done.sent_bytes,3000);assert.equal(done.lease_until,null);
 assert.notEqual(w.gd.pages[0].find(x=>x.id==='GB').trashed,true,'copy keeps the original');
 // 다른 저장소로 옮기기: 맞춘 뒤 원본은 휴지통.
 const m=await j(await w.post({action:'job_add',confirm:true,kind:'move',to_source:'od',to:null,items:[{source:'gd',id:'GB'}]}));
 assert.equal(m.body.jobs[0].status,'queued');
 await w.runTick();
 assert.equal(w.db.jobs.at(-1).status,'done');assert.equal(w.gd.pages[0].find(x=>x.id==='GB').trashed,true);
 // 같은 클라우드 안 복사도 작업표로.
 const c=await j(await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',to:null,items:[{source:'od',id:'OX!3'}]}));
 assert.equal(c.status,200);await w.runTick();
 assert.equal(w.db.jobs.at(-1).status,'done');assert.match(w.db.jobs.at(-1).result_item_id,/^OCP!/);
 // 목록: 화면 줄에는 이어 올리기 자리·잡기 기한·만든 사람·작업공간이 없다.
 const l=await j(await w.post({action:'job_list'}));
 assert.equal(l.status,200);assert.equal(l.body.jobs.length,w.db.jobs.length);
 const text=JSON.stringify(l.body);
 for(const bad of ['upload','lease_until','created_by','workspace_id','hash_state','1drv.com','upload_id'])assert.ok(!text.includes(bad),bad);
 // 다른 작업공간 사람은 0줄(문에서 막힘).
 assert.deepEqual(await j(await w.post({action:'job_list'},JWT2)),{status:200,body:{ok:true,jobs:[]}},'other workspace sees only its own (empty) job list');
});

test('jobs: big file (over 200MB) goes in 10MB pieces over several server runs, resumes after a cut from the broken piece, hash checked',async()=>{
 const size=BIG_BYTES+3*1024*1024+17,big=bigFile(size);
 const w=world();
 w.gd.pages[0].push({id:'GZ',name:'영상.mp4',mimeType:'video/mp4',parents:['GF1'],size:String(size),md5Checksum:createHash('md5').update(big).digest('hex'),ownedByMe:true});
 w.gd.media={GZ:big};w.gd.rangeMs=20000;
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',to:'OF!2',items:[{source:'gd',id:'GZ',big:true}]}));
 assert.equal(r.body.jobs[0].big,true);assert.equal(r.body.jobs[0].status,'queued');
 assert.equal(await w.runTick(),202);
 const job=w.db.jobs[0];
 assert.equal(job.status,'running');assert.ok(job.sent_bytes>0&&job.sent_bytes<size,'stopped after its time, progress saved');
 assert.equal(job.sent_bytes%(10*1024*1024),0);assert.equal(job.lease_until,null,'lease released for the next run');
 assert.ok(w.ticks.length>=2,'asked the next run');
 const up=Object.values(w.uploads).find(u=>u.dest==='od');assert.equal(up.bytes.length,job.sent_bytes);
 assert.equal(w.db.jobup.length,1);assert.match(w.db.jobup[0].upload_url,/^https:\/\/sn1\.up\.1drv\.com\//);
 // 화면 목록에는 자리 주소가 없다.
 assert.ok(!JSON.stringify((await j(await w.post({action:'job_list'}))).body).includes('1drv'));
 // 끊김: 다음 조각에서 받을 쪽이 503 → 실패(까닭: 연결) → [다시] → 끊긴 조각부터.
 up.failNext=1;await w.runTick();
 assert.equal(job.status,'failed');assert.equal(job.error_code,'cloud_throttled');
 const at=job.sent_bytes,reads=w.gd.ranges;
 await w.post({action:'job_resume',confirm:true,ids:[job.id]});
 assert.equal(job.status,'queued');
 for(let i=0;i<20&&job.status!=='done';i++)await w.runTick();
 assert.equal(job.status,'done',job.error_code);
 assert.equal(up.bytes.length,size);assert.ok(up.bytes.equals(big),'same bytes');
 assert.equal(w.gd.ranges-reads,Math.ceil((size-at)/(10*1024*1024)),'continued from the broken piece, not from the start');
 assert.equal(job.sent_bytes,size);assert.equal(job.result_item_id,'OUP!7');assert.equal(job.result_name,'영상.mp4');
 assert.equal(w.db.jobup.length,0,'upload address dropped after finishing');
 assert.ok(w.db.items.some(x=>x.item_id==='OUP!7'));
 assert.notEqual(w.gd.pages[0].find(x=>x.id==='GZ').trashed,true);
});

test('jobs: big move to Google; pause between pieces keeps progress, resume continues; a corrupted result is trashed and the original kept',async()=>{
 const size=BIG_BYTES+5,big=bigFile(size,7);
 const w=world();
 w.od.pages[0].push({id:'OZ!9',name:'묶음.zip',size,file:{mimeType:'application/zip',hashes:{sha1Hash:createHash('sha1').update(big).digest('hex')}},parentReference:{id:'OF!2'}});
 w.od.media={'OZ!9':big};w.od.rangeMs=25000;
 await w.post({action:'sync'});
 await w.post({action:'job_add',confirm:true,kind:'move',to_source:'gd',to:'GF1',items:[{source:'od',id:'OZ!9',big:true}]});
 await w.runTick();
 const job=w.db.jobs[0],first=job.sent_bytes;
 assert.ok(first>0&&first<size);
 const p=await j(await w.post({action:'job_pause',confirm:true,ids:[job.id]}));
 assert.equal(p.body.jobs[0].status,'paused');
 await w.runTick();assert.equal(job.sent_bytes,first,'paused job does not move');
 // 받을 쪽이 우리가 적은 것보다 한 조각 더 받았으면(적기 전에 끊김) 그 조각은 다시 보내지 않고 해시만 다시 센다(보내면 가짜 자리가 거절).
 const up=Object.values(w.uploads).find(u=>u.dest==='gd');
 up.bytes=Buffer.concat([up.bytes,big.subarray(first,first+10*1024*1024)]);
 await w.post({action:'job_resume',confirm:true,all:true});
 for(let i=0;i<20&&job.status!=='done'&&job.status!=='failed';i++)await w.runTick();
 assert.equal(job.status,'done',job.error_code);assert.ok(up.bytes.equals(big));
 assert.equal(w.od.pages[0].find(x=>x.id==='OZ!9')&&w.writes.some(x=>x.method==='DELETE'&&x.path==='/v1.0/me/drive/items/OZ!9'),true,'original to recycle bin after the match');
 // 받은 것이 다르면 새 것은 휴지통, 원본은 그대로, 실패 까닭 verify_failed.
 const v=world();v.gd.corrupt=true;
 v.od.pages[0].push({id:'OZ!9',name:'묶음.zip',size,file:{mimeType:'application/zip',hashes:{sha1Hash:createHash('sha1').update(big).digest('hex')}},parentReference:{id:'OF!2'}});
 v.od.media={'OZ!9':big};
 await v.post({action:'sync'});
 await v.post({action:'job_add',confirm:true,kind:'move',to_source:'gd',to:null,items:[{source:'od',id:'OZ!9',big:true}]});
 for(let i=0;i<20&&!['done','failed'].includes(v.db.jobs[0].status);i++)await v.runTick();
 assert.equal(v.db.jobs[0].status,'failed');assert.equal(v.db.jobs[0].error_code,'verify_failed');
 assert.ok(v.writes.some(x=>x.path==='/drive/v3/files/GUP'&&x.body?.trashed===true),'bad copy trashed');
 assert.ok(!v.writes.some(x=>x.method==='DELETE'&&x.path==='/v1.0/me/drive/items/OZ!9'),'original kept');
});

test('jobs: list wakes a stalled run only when nothing holds the lease; over 2GB refused at add',async()=>{
 const w=world();
 w.gd.pages[0].push({id:'GX',name:'너무 큰.iso',mimeType:'application/octet-stream',parents:['ROOTG'],size:String(2*1024*1024*1024+1),ownedByMe:true});
 await w.post({action:'sync'});
 const r=await j(await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',items:[{source:'gd',id:'GX',big:true},{source:'gd',id:'GA'}]}));
 assert.deepEqual(r.body.jobs.map(x=>x.status+':'+x.error_code),['failed:too_large','queued:null']);
 const n=w.ticks.length;
 await w.post({action:'job_list'});assert.equal(w.ticks.length,n,'fresh job: no extra wake');
 w.tick(60000);await w.post({action:'job_list'});assert.equal(w.ticks.length,n+1,'stalled: wake once');
 w.db.jobs[1].lease_until=new Date(w.now()+60000).toISOString();w.tick(1);
 await w.post({action:'job_list'});assert.equal(w.ticks.length,n+1,'someone holds it: no wake');
});

// ---- S49-32 화면을 닫아도 계속: 서버 예약 입구(x-cloud-files-cron-secret) ----
const smallBytes=Buffer.from(Array.from({length:3000},(_,i)=>(i*7)&255));
const addSmall=w=>{w.gd.pages[0].push({id:'GB',name:'회의.docx',mimeType:'application/pdf',parents:['GF1'],size:String(smallBytes.length),md5Checksum:createHash('md5').update(smallBytes).digest('hex'),ownedByMe:true});
 w.gd.media={...(w.gd.media||{}),GB:smallBytes};};
test('cron gate: only the cron secret header; wrong, short, missing, mixed or foreign keys and bodies do nothing',async()=>{
 const w=world();
 await w.post({action:'sync'});
 await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',to:null,items:[{source:'gd',id:'GA'}]});
 w.tick(10*60000);
 const before=w.calls.length,ticks=w.ticks.length;
 for(const opt of [{secret:'synthetic-cron-secret-0123456789abcdeX'},{secret:''},{secret:'x'.repeat(5000)},
   {headers:{[TICK_HEADER]:'0'.repeat(64)}},{headers:{'x-phone-push-cron-secret':ENV.CLOUD_FILES_CRON_SECRET}},{headers:{'x-drive-summary-cron-secret':'a'}},
   {method:'GET'}])
  assert.equal((await w.runCron(opt)).status,401,JSON.stringify(opt).slice(0,80));
 assert.equal((await w.runCron({body:'{"workspace_id":"'+WS2+'"}'})).status,400,'workspace is decided by the server, not the caller');
 // 서버 쪽 비밀값이 없거나 32자보다 짧으면 늘 거절.
 for(const env of [{...ENV,CLOUD_FILES_CRON_SECRET:undefined},{...ENV,CLOUD_FILES_CRON_SECRET:'short-secret'}]){
  const z=world({env});assert.equal((await z.runCron({secret:env.CLOUD_FILES_CRON_SECRET||'synthetic-cron-secret-0123456789abcdef'})).status,401);}
 assert.equal(w.calls.length,before,'rejected before any DB or cloud call');assert.equal(w.ticks.length,ticks);
 assert.equal(w.db.jobs[0].status,'queued');assert.equal(w.writes.length,0);
 assert.equal(await cronSecretMatches(null,ENV.CLOUD_FILES_CRON_SECRET),false);
 assert.equal(await cronSecretMatches(ENV.CLOUD_FILES_CRON_SECRET,ENV.CLOUD_FILES_CRON_SECRET),true);
 // 사용자 입구는 그대로: 예약 열쇠 없이 로그인 토큰으로 부르면 예전처럼 문을 지난다.
 assert.equal((await w.post({action:'job_list'})).status,200);
});

test('cron: a run that died with the screen closed is picked up by the schedule alone and finishes (small and big files)',async()=>{
 const w=world();
 const size=BIG_BYTES+2*1024*1024+9,big=bigFile(size,3);
 w.gd.pages[0].push({id:'GZ',name:'영상.mp4',mimeType:'video/mp4',parents:['GF1'],size:String(size),md5Checksum:createHash('md5').update(big).digest('hex'),ownedByMe:true});
 w.gd.media={GZ:big};w.gd.rangeMs=20000;addSmall(w);
 await w.post({action:'sync'});
 await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',to:'OF!2',items:[{source:'gd',id:'GZ',big:true},{source:'gd',id:'GB'}]});
 const [bigJob,small]=w.db.jobs;
 // 첫 실행은 조각 몇 개를 보낸 뒤 '조각 도중 강제 종료': 줄은 보내는 중·잡기 기한이 남은 채로, 다음 부름(job_tick)은 닿지 않았다. 화면도 닫혀 있다.
 assert.equal(await w.runTick(),202);
 assert.equal(bigJob.status,'running');const first=bigJob.sent_bytes;assert.ok(first>0&&first<size);
 bigJob.lease_until=new Date(w.now()+LEASE_MS).toISOString();
 // 잡기 기한 안에는 예약이 깨우지 않는다(누가 잡고 있을 수 있음).
 w.tick(60000);
 let c=await w.runCron();
 assert.deepEqual(c,{status:200,body:{ok:true,active:2,kicked:false}});assert.equal(bigJob.sent_bytes,first);
 // 기한이 지나면 예약만으로 이어 받는다. 이후 사슬(job_tick)도 끊겼다고 치고 예약만 계속 부른다.
 w.tick(LEASE_MS);
 for(let i=0;i<30&&small.status!=='done';i++){c=await w.runCron();assert.equal(c.status,200);w.tick(60000);}
 assert.equal(bigJob.status,'done',bigJob.error_code);assert.equal(small.status,'done',small.error_code);
 const up=Object.values(w.uploads).find(u=>u.dest==='od');assert.ok(up.bytes.equals(big),'same bytes, continued without restarting');
 assert.ok(c.body.kicked===true||c.body.active===0);
 // 다 끝나면 예약은 아무것도 하지 않는다.
 const n=w.writes.length;
 assert.deepEqual(await w.runCron(),{status:200,body:{ok:true,active:0,kicked:false}});assert.equal(w.writes.length,n);
});

test('cron: leaves paused, finished, device and fresh jobs alone; other workspaces only with their own owner and connection',async()=>{
 const w=world();
 await w.post({action:'sync'});
 await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',to:null,items:[{source:'gd',id:'GA'}]});
 const base={...w.db.jobs[0]};
 // 막 시작한 줄(멈춘 지 얼마 안 됨)은 깨우지 않는다 — 시작할 때 이미 다음 실행을 불렀다.
 assert.deepEqual((await w.runCron()).body,{ok:true,active:1,kicked:false});assert.equal(w.writes.length,0);
 // 사람이 멈춘 줄·끝난 줄·기기 줄(origin device)은 보지도 않는다.
 const old=new Date(w.now()-3600000).toISOString();
 for(const row of [{status:'paused'},{status:'done'},{status:'failed'},{status:'skipped'},
   {origin:'device',src_source:'dev',src_id:null,status:'queued'},{origin:'device',src_source:'dev',src_id:null,status:'running'}]){
  const z=world();z.db.jobs.push({...base,...row,updated_at:old,created_at:old});
  const before=JSON.stringify(z.db.jobs);
  assert.deepEqual((await z.runCron()).body,{ok:true,active:0,kicked:false},JSON.stringify(row));
  assert.equal(JSON.stringify(z.db.jobs),before);assert.equal(z.writes.length,0);}
 // S62-11: 다른 작업공간의 멈춘 줄도 예약이 깨운다(작업공간은 서버가 표에서 찾음). 그 작업공간 연결로만 — 구글 연결이 없으면 실패로 끝나고
 // 다른 작업공간 토큰은 쓰지 않는다. 그 작업공간 owner가 아닌 사람이 만든 줄은 이어 가지 않는다.
 const other=world();other.db.jobs.push({...base,workspace_id:WS2,created_by:OTHER,updated_at:old,created_at:old});
 assert.deepEqual((await other.runCron()).body,{ok:true,active:1,kicked:true});
 assert.equal(other.db.jobs[0].status,'failed');assert.equal(other.writes.length,0);
 assert.ok(!other.calls.some(c=>c.host==='oauth2.googleapis.com'),'no token exchange with another workspace connection');
 const stray=world();stray.db.jobs.push({...base,workspace_id:WS2,updated_at:old,created_at:old});
 assert.deepEqual((await stray.runCron()).body,{ok:true,active:1,kicked:true});
 assert.equal(stray.db.jobs[0].status,'failed');assert.equal(stray.writes.length,0);
 // 같은 줄을 둘이 동시에 잡지 않는다: 예약 둘이 겹쳐도 lease를 먼저 잡은 쪽만 일한다.
 const two=world();addSmall(two);await two.post({action:'sync'});
 two.db.jobs.push({...base,src_id:'GB',name:'회의.docx',size_bytes:smallBytes.length,src_hash:'md5:'+createHash('md5').update(smallBytes).digest('hex'),updated_at:old,created_at:old});
 const a=two.runCron(),b=two.runCron();await Promise.all([a,b]);
 assert.equal(two.db.jobs[0].status,'done');assert.equal(two.db.jobs[0].attempts,1,'only one run held the job');
});

// ---- S49-33 FILES-통합 2-④ 올리기(기기 → 클라우드)·별표 ----
const WEB='https://desk.bokdoong.com';
const upOpen=(w,b={},jwt=JWT,headers={Origin:WEB})=>w.post({action:'upload_open',confirm:true,to_source:'gd',to:'GF1',name:'가상 올림.pdf',size:12,mime:'application/pdf',...b},jwt,headers);
// 브라우저가 자리에 조각을 다 보낸 것처럼(이 시험은 Edge만 본다 — 파일은 Edge를 거치지 않는다).
const browserSends=(w,url,bytes)=>{w.uploads[url].bytes=Buffer.from(bytes);};

test('upload gate: confirm, login, owner, Web2 origin only, size rules, indexed folder; nothing opened or written',async()=>{
 const w=world();
 await w.post({action:'sync'});
 assert.deepEqual(await j(await w.post({action:'upload_open',to_source:'gd',to:'GF1',name:'a.pdf',size:1})),{status:400,body:{ok:false,error:'confirm_required'}});
 assert.equal((await upOpen(w,{},'nope')).status,401);
 assert.deepEqual(await j(await upOpen(w,{},JWT2)),{status:404,body:{ok:false,error:'not_in_index'}},'other workspace: only its own index — this workspace item is not there');
 assert.deepEqual(await j(await upOpen(w,{},JWT,{Origin:'https://evil.example'})),{status:403,body:{ok:false,error:'origin_invalid'}});
 assert.deepEqual(await j(await upOpen(w,{size:2*1024*1024*1024+1,big:true})),{status:413,body:{ok:false,error:'too_large'}});
 assert.deepEqual(await j(await upOpen(w,{size:BIG_BYTES+1})),{status:400,body:{ok:false,error:'big_not_confirmed'}},'over 200MB needs the H-4 answer');
 for(const bad of [{size:-1},{size:1.5},{size:'12'},{name:''},{to_source:'dev'},{to:'../x'},{big:'yes'},{extra:1}])
  assert.equal((await upOpen(w,bad)).status,400,JSON.stringify(bad));
 assert.deepEqual(await j(await upOpen(w,{name:'a/b.pdf'})),{status:400,body:{ok:false,error:'name_invalid'}});
 assert.equal((await upOpen(w,{to:'NOPE'})).status,404,'destination folder must be indexed');
 assert.equal((await upOpen(w,{to:'GA'})).status,400,'destination must be a folder');
 for(const a of ['upload_resume','upload_progress','upload_done']){
  assert.deepEqual(await j(await w.post({action:a,id:'b0000000-0000-4000-8000-000000000001'})),{status:400,body:{ok:false,error:'confirm_required'}});
  assert.equal((await w.post({action:a,confirm:true,id:'not-a-uuid',name:'x',size:1,sent:0})).status,400);
  assert.equal((await w.post({action:a,confirm:true,id:'b0000000-0000-4000-8000-000000000001',name:'x',size:1,sent:0})).status,404,'no such device job');
 }
 assert.equal(w.db.jobs.length,0);assert.equal(w.db.jobup.length,0);assert.equal(Object.keys(w.uploads).length,0);assert.equal(w.writes.length,0);
});

test('over 1,000 siblings: the same-name check reads the whole folder (the store cuts one answer at 1,000 rows), so the upload gets a numbered name',async()=>{
 const w=world();
 await w.post({action:'sync'});
 // 받을 폴더에 2,300줄. 같은 이름은 id 차례로도, 넣은 차례로도 1,000번째 뒤에 있다.
 for(let i=0;i<2300;i++)w.db.items.push({workspace_id:WS,source:'od',item_id:'OP!'+String(10000+i),parent_id:'OF!2',name:i===2100?'가상 사진.jpg':`가상 사진 ${i}.jpg`,is_folder:false,trashed:false,size_bytes:5});
 const r=await j(await upOpen(w,{to_source:'od',to:'OF!2',name:'가상 사진.jpg',size:12,mime:'image/jpeg'}));
 assert.equal(r.status,200);
 assert.equal(r.body.job.result_name,'가상 사진 (2).jpg');assert.equal(r.body.job.same_name,'numbered');
 assert.equal(Object.values(w.uploads)[0].name,'가상 사진 (2).jpg','the cloud slot is opened with the free name');
 const reads=w.calls.filter(c=>c.path==='/rest/v1/app_cloud_items'&&/trashed=eq\.false&select=item_id,name/.test(c.search));
 assert.equal(reads.length,5,'2,304 rows in pages of 500');
 assert.ok(reads.every(c=>/order=item_id\.asc&limit=500/.test(c.search))&&reads.slice(1).every(c=>/item_id=gt\./.test(c.search)),'keyset pages, no offset');
});

test('upload to Google: one slot per job, opened with the Web2 origin; slot address only in that reply (never in job_list); browser bytes verified by the cloud',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const bytes=Buffer.from('가상 PDF 12');
 const r=await j(await upOpen(w,{size:bytes.length}));
 assert.equal(r.status,200);
 const {job,upload}=r.body;
 assert.equal(job.origin,'device');assert.equal(job.src_source,'dev');assert.equal(job.status,'queued');assert.equal(job.dest_parent,'GF1');
 assert.equal(Object.keys(w.uploads).length,1);
 const url=Object.keys(w.uploads)[0];
 assert.equal(upload.url,url);assert.equal(upload.offset,0);assert.equal(upload.chunk%(256*1024),0);assert.equal(upload.chunk%(320*1024),0);
 assert.equal(w.uploads[url].origin,WEB,'Google session is opened for the Web2 origin (CORS)');
 assert.equal(w.db.jobup.length,1);assert.equal(w.db.jobup[0].upload_url,url);
 assert.ok(!w.writes.some(x=>x.path.includes('/upload/')&&x.method==='PUT'),'server sends no file bytes');
 // 작업표 목록(화면)에는 자리 주소·만든 사람·작업공간이 없다.
 const l=await j(await w.post({action:'job_list'}));
 const text=JSON.stringify(l.body);
 assert.ok(!text.includes('upload_id')&&!text.includes(url)&&!text.includes('upload_url')&&!text.includes(USER)&&!text.includes(WS),'list carries no slot address');
 // 차례가 오면 화면이 '보내는 중'으로(같은 자리·0부터).
 const go=await j(await w.post({action:'upload_resume',confirm:true,id:job.id,name:'가상 올림.pdf',size:bytes.length},JWT,{Origin:WEB}));
 assert.equal(go.body.job.status,'running');assert.equal(go.body.upload.url,url);assert.equal(go.body.upload.offset,0);
 // 진행: 보낸 바이트(크기보다 크면 거절).
 assert.equal((await w.post({action:'upload_progress',confirm:true,id:job.id,sent:bytes.length+1})).status,400);
 assert.equal((await j(await w.post({action:'upload_progress',confirm:true,id:job.id,sent:5}))).body.job.sent_bytes,5);
 // 다른 작업공간 사람은 이 줄을 못 건드린다.
 assert.deepEqual(await j(await w.post({action:'upload_done',confirm:true,id:job.id},JWT2)),{status:404,body:{ok:false,error:'job_not_found'}},'other workspace: only its own index — this workspace item is not there');
 browserSends(w,url,bytes);
 const d=await j(await w.post({action:'upload_done',confirm:true,id:job.id}));
 assert.equal(d.status,200);assert.equal(d.body.job.status,'done');assert.equal(d.body.job.result_item_id,'GUP');
 assert.equal(d.body.changed[0].item_id,'GUP');assert.equal(d.body.changed[0].parent_id,'GF1');
 assert.ok(w.db.items.some(x=>x.item_id==='GUP'&&x.source==='gd'),'indexed in the same request');
 assert.equal(w.db.jobup.length,0,'slot address dropped when done');
 // 서버 이어 실행·예약은 기기 줄을 잇지 않는다.
 assert.equal(await w.runTick(),202);assert.equal((await w.runCron()).status,200);
});

test('upload to OneDrive: same name gets a number; done checks folder, size and creation time with the cloud (screen ids are not trusted)',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const bytes=Buffer.alloc(900,7);
 const r=await j(await upOpen(w,{to_source:'od',to:'OF!2',name:'회의.docx',size:bytes.length}));
 assert.equal(r.status,200);
 const url=r.body.upload.url;assert.match(url,/^https:\/\/sn1\.up\.1drv\.com\//);
 assert.equal(w.uploads[url].name,'회의 (2).docx','H-3: number, never overwrite');
 assert.equal(r.body.job.result_name,'회의 (2).docx');assert.equal(r.body.job.same_name,'numbered');
 // 화면이 엉뚱한 id(이미 있던 파일)를 대면 거절.
 assert.notEqual((await w.post({action:'upload_done',confirm:true,id:r.body.job.id,item_id:'OX!3'})).status,200,'an id the cloud does not confirm is refused');
 assert.equal(w.db.jobs[0].status,'queued');
 browserSends(w,url,bytes.subarray(0,500));
 // 다 보내지 않은 채 끝이라고 하면(자리가 아직 파일이 아님) 이름으로 찾아도 없다 → 끝이 아니다.
 assert.notEqual((await w.post({action:'upload_done',confirm:true,id:r.body.job.id})).status,200);
 // 마지막 조각: 클라우드가 새 파일을 만든다(흉내: 남은 바이트를 붙이는 PUT).
 await fetchPut(w,url,bytes.subarray(500),500,bytes.length);
 const d=await j(await w.post({action:'upload_done',confirm:true,id:r.body.job.id,item_id:'OUP!7'}));
 assert.equal(d.status,200);assert.equal(d.body.job.status,'done');assert.equal(d.body.job.result_name,'회의 (2).docx');
 assert.equal(d.body.changed[0].parent_id,'OF!2');
 // 크기가 다른 것은 끝으로 보지 않는다.
 const w2=world();await w2.post({action:'sync'});
 const r2=await j(await upOpen(w2,{to_source:'od',to:null,name:'b.bin',size:10}));
 w2.od.copies={'OZ!1':{id:'OZ!1',name:'b.bin',size:9,file:{},parentReference:{id:w2.od.root},createdDateTime:new Date(w2.now()).toISOString()}};
 assert.deepEqual(await j(await w2.post({action:'upload_done',confirm:true,id:r2.body.job.id,item_id:'OZ!1'})),{status:409,body:{ok:false,error:'upload_mismatch'}});
 // 줄을 열기 전부터 있던 파일도 끝으로 보지 않는다.
 w2.od.copies['OZ!1']={...w2.od.copies['OZ!1'],size:10,createdDateTime:'2026-01-01T00:00:00Z'};
 assert.equal((await w2.post({action:'upload_done',confirm:true,id:r2.body.job.id,item_id:'OZ!1'})).status,409);
});

test('upload to OneDrive: a slot on the personal host opens, resumes, finishes and is cancelled',async()=>{
 const w=world();
 await w.post({action:'sync'});
 w.od.slotHost=NEW_SLOT;
 const bytes=Buffer.alloc(900,7);
 const r=await j(await upOpen(w,{to_source:'od',to:'OF!2',name:'가상 새 파일.bin',size:bytes.length}));
 assert.equal(r.status,200);assert.equal(new URL(r.body.upload.url).host,NEW_SLOT);
 browserSends(w,r.body.upload.url,bytes.subarray(0,500));
 const again=await j(await w.post({action:'upload_resume',confirm:true,id:r.body.job.id,name:'가상 새 파일.bin',size:bytes.length}));
 assert.equal(again.status,200);assert.equal(again.body.upload.url,r.body.upload.url,'same slot');assert.equal(again.body.upload.offset,500);
 await fetchPut(w,r.body.upload.url,bytes.subarray(500),500,bytes.length);
 const d=await j(await w.post({action:'upload_done',confirm:true,id:r.body.job.id,item_id:'OUP!7'}));
 assert.equal(d.status,200);assert.equal(d.body.job.status,'done');
 const c=await j(await upOpen(w,{to_source:'od',to:'OF!2',name:'가상 취소.bin',size:900}));
 await w.post({action:'job_pause',confirm:true,ids:[c.body.job.id]});
 assert.deepEqual((await j(await w.post({action:'job_cancel',confirm:true,ids:[c.body.job.id]}))).body.cancelled,[c.body.job.id]);
 assert.deepEqual(w.od.cancelled,[c.body.upload.url],'the slot is closed at Microsoft too');
});

test('upload to OneDrive: a refused slot address leaves only a code in the log',async()=>{
 const lines=[],keep={};
 for(const k of ['log','info','warn','error']){keep[k]=console[k];console[k]=(...a)=>lines.push(a.join(' '));}
 try{
  for(const [bad,code] of [['https://evil-microsoftpersonalcontent.com/up?tempauth=leak','od_session_host'],['http://my.microsoftpersonalcontent.com/up?tempauth=leak','od_session_host'],['','od_session_no_url']]){
   const w=world();
   await w.post({action:'sync'});
   w.od.slotUrl=bad;lines.length=0;
   assert.deepEqual(await j(await upOpen(w,{to_source:'od',to:null,name:'가상 비밀 이름.bin',size:10})),{status:502,body:{ok:false,error:'upload_failed'}});
   assert.deepEqual(lines.filter(l=>l.includes('session')),['cloud_files:'+code]);
   assert.ok(!lines.join('\n').match(/https?:|tempauth|microsoftpersonalcontent|가상/),'no address or name in logs');
   assert.equal(w.db.jobs[0].status,'failed');assert.equal(w.db.jobup.length,0);
  }
 }finally{Object.assign(console,keep);}
});

// ---- FILES-전송취소: 멈춘·실패한 줄 취소(job_cancel) ----
test('job cancel: confirm required; only this workspace and this person; only paused or failed rows; slot closed; uploaded files and originals kept',async()=>{
 const w=world();
 await w.post({action:'sync'});
 // 기기 줄 둘(원드라이브·구글) — 자리를 연 뒤 멈춤. 클라우드 사이 줄 하나 — 멈춤. 하나는 보내는 중 그대로.
 const od=await j(await upOpen(w,{to_source:'od',to:'OF!2',name:'가상 그림.png',size:900}));
 const gd=await j(await upOpen(w,{name:'가상 문서.pdf',size:12}));
 const odUrl=od.body.upload.url,gdUrl=gd.body.upload.url;
 browserSends(w,odUrl,Buffer.alloc(300,1));
 await w.post({action:'job_pause',confirm:true,ids:[od.body.job.id,gd.body.job.id]});
 const add=await j(await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',to:null,items:[{source:'gd',id:'GA'}]}));
 const cloudId=add.body.jobs[0].id;
 await w.post({action:'job_pause',confirm:true,ids:[cloudId]});
 const live=await j(await upOpen(w,{name:'가상 진행.pdf',size:12}));
 assert.equal(w.db.jobup.length,3);
 const itemsBefore=JSON.stringify(w.db.items),writesBefore=w.writes.filter(x=>x.method!=='PUT').length;
 // confirm 없음·모양 틀림 = 거절, 아무것도 바뀌지 않음.
 assert.deepEqual(await j(await w.post({action:'job_cancel',ids:[od.body.job.id]})),{status:400,body:{ok:false,error:'confirm_required'}});
 assert.equal((await w.post({action:'job_cancel',confirm:true,ids:['not-a-uuid']})).status,400);
 assert.equal((await w.post({action:'job_cancel',confirm:true})).status,400,'ids or all');
 // 다른 작업공간 사람이 이 작업공간 줄 id로 취소해도 아무 줄도 바뀌지 않는다(작업공간은 로그인에서 정함).
 assert.deepEqual(await j(await w.post({action:'job_cancel',confirm:true,ids:[od.body.job.id,cloudId]},JWT2)),{status:200,body:{ok:true,cancelled:[]}});
 assert.deepEqual(await j(await w.post({action:'job_cancel',confirm:true,all:true},JWT2)),{status:200,body:{ok:true,cancelled:[]}});
 assert.equal(w.db.jobs.find(x=>x.id===od.body.job.id).status,'paused');assert.equal(w.db.jobup.length,3);
 // 같은 작업공간이라도 다른 사람이 만든 줄은 바꾸지 않는다.
 w.db.jobs.push({...w.db.jobs.find(x=>x.id===cloudId),id:'b0000000-0000-4000-8000-000000000999',created_by:OTHER});
 assert.deepEqual((await j(await w.post({action:'job_cancel',confirm:true,ids:['b0000000-0000-4000-8000-000000000999']}))).body.cancelled,[]);
 w.db.jobs.pop();
 // 클라우드 사이 줄의 기다림·보내는 중은 취소하지 않는다(먼저 멈춤 — 서버 실행이 잡고 있을 수 있음).
 await w.post({action:'job_resume',confirm:true,ids:[cloudId]});
 assert.deepEqual((await j(await w.post({action:'job_cancel',confirm:true,ids:[cloudId]}))).body.cancelled,[]);
 assert.equal(w.db.jobs.find(x=>x.id===cloudId).status,'queued');
 await w.post({action:'job_pause',confirm:true,ids:[cloudId]});
 // 멈춘 원드라이브 기기 줄 하나 취소: 끝(건너뜀 + cancelled), 자리 지움, 원드라이브 자리에 취소 요청(토큰 없이).
 const one=await j(await w.post({action:'job_cancel',confirm:true,ids:[od.body.job.id]}));
 assert.deepEqual(one,{status:200,body:{ok:true,cancelled:[od.body.job.id]}});
 const row=w.db.jobs.find(x=>x.id===od.body.job.id);
 assert.equal(row.status,'skipped');assert.equal(row.error_code,'cancelled');assert.ok(row.finished_at);assert.equal(row.lease_until,null);
 assert.ok(!w.db.jobup.some(x=>x.job_id===od.body.job.id),'slot row closed');
 assert.deepEqual(w.od.cancelled,[odUrl],'OneDrive upload session cancelled');assert.equal(w.uploads[odUrl].gone,true);
 // 모두 취소: 멈춘 줄(구글 기기·클라우드 사이)만 — 보내는 중 클라우드 줄은 그대로. 구글 자리는 취소 요청 없이 자리 줄만 지움.
 const run=await j(await w.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',to:null,items:[{source:'gd',id:'GA'}]}));
 const runId=run.body.jobs[0].id;
 const all=await j(await w.post({action:'job_cancel',confirm:true,all:true}));
 assert.deepEqual(all.body.cancelled.slice().sort(),[gd.body.job.id,cloudId].sort());
 assert.equal(w.db.jobs.find(x=>x.id===runId).status,'queued','the running cloud job keeps going');
 assert.equal(w.db.jobs.find(x=>x.id===live.body.job.id).status,'queued','all:true leaves an uploading device row alone');
 assert.deepEqual(w.db.jobup.map(x=>x.job_id),[live.body.job.id],'only the live slot stays');
 assert.deepEqual(w.od.cancelled,[odUrl],'no Google cancel request');assert.notEqual(w.uploads[gdUrl].gone,true);
 // 이미 보낸 파일·원본은 지우지 않는다(클라우드에 지우기·휴지통 요청 없음, 색인 그대로).
 assert.equal(JSON.stringify(w.db.items),itemsBefore,'index untouched');
 assert.deepEqual(w.writes.filter(x=>x.method!=='PUT').slice(writesBefore),[],'no delete, trash or move sent to any cloud (slot cancel counted above)');
 // 취소한 줄은 목록에 없고, 서버 실행·이어 올리기·끝내기가 다시 잡지 않는다.
 const l=await j(await w.post({action:'job_list'}));
 assert.deepEqual(l.body.jobs.map(x=>x.id).sort(),[runId,live.body.job.id].sort());
 assert.equal(await w.runTick(),202);assert.equal(w.db.jobs.find(x=>x.id===cloudId).status,'skipped');
 assert.equal((await w.post({action:'job_resume',confirm:true,ids:[cloudId]})).status,200);assert.equal(w.db.jobs.find(x=>x.id===cloudId).status,'skipped');
 assert.deepEqual(await j(await w.post({action:'upload_resume',confirm:true,id:gd.body.job.id,name:'가상 문서.pdf',size:12},JWT,{Origin:WEB})),{status:409,body:{ok:false,error:'job_not_resumable'}});
 assert.deepEqual(await j(await w.post({action:'upload_done',confirm:true,id:gd.body.job.id})),{status:409,body:{ok:false,error:'job_not_resumable'}});
 // 기기 줄은 다른 탭·닫힌 화면에서 보내는 중으로 남아 있어도 취소된다(화면에는 멈춤으로 보임, H-6).
 const other=await j(await upOpen(w,{name:'가상 다른 탭.pdf',size:12}));
 await w.post({action:'upload_resume',confirm:true,id:other.body.job.id,name:'가상 다른 탭.pdf',size:12},JWT,{Origin:WEB});
 assert.deepEqual((await j(await w.post({action:'job_cancel',confirm:true,ids:[other.body.job.id]}))).body.cancelled,[other.body.job.id]);
 assert.ok(!w.db.jobup.some(x=>x.job_id===other.body.job.id));
 // 두 번 취소해도 그대로(끝난 줄은 대상 아님).
 assert.deepEqual((await j(await w.post({action:'job_cancel',confirm:true,ids:[od.body.job.id]}))).body.cancelled,[]);
 // 실패한 줄도 취소된다.
 const f=world();await f.post({action:'sync'});
 await f.post({action:'job_add',confirm:true,kind:'copy',to_source:'od',to:null,items:[{source:'gd',id:'GF1'}]});
 assert.equal(f.db.jobs[0].status,'failed');
 assert.deepEqual((await j(await f.post({action:'job_cancel',confirm:true,ids:[f.db.jobs[0].id]}))).body.cancelled,[f.db.jobs[0].id]);
 assert.equal(f.db.jobs[0].status,'skipped');
});
// 브라우저 조각 하나(흉내 클라우드의 자리에 그대로).
async function fetchPut(w,url,part,start,size){
 const up=w.uploads[url];assert.equal(up.bytes.length,start);
 up.bytes=Buffer.concat([up.bytes,Buffer.from(part)]);
 if(up.bytes.length===size){const it={id:'OUP!7',name:up.name,size,file:{mimeType:'application/octet-stream'},parentReference:{id:up.parent},createdDateTime:new Date(w.now()).toISOString()};(w.od.copies||={})[it.id]=it;}
}

test('upload H-6: closed screen → stale row paused by job_list; resume needs the same file, continues from the cloud offset; expired slot reopens from 0',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const bytes=Buffer.alloc(12,3);
 const r=await j(await upOpen(w,{size:bytes.length}));
 const id=r.body.job.id,url=r.body.upload.url;
 // 둘째 파일은 기다림: 첫 줄이 소식을 보내는 동안은 그대로 둔다.
 const r2=await j(await upOpen(w,{name:'둘째.pdf',size:5}));
 await w.post({action:'upload_resume',confirm:true,id,name:'가상 올림.pdf',size:12},JWT,{Origin:WEB});
 browserSends(w,url,bytes.subarray(0,4));
 await w.post({action:'upload_progress',confirm:true,id,sent:4});
 // 소식이 3분 넘게 없으면(화면 닫힘) 목록이 '일시 정지'로 바꾼다.
 w.tick(2*60*1000);
 await w.post({action:'upload_progress',confirm:true,id,sent:4});
 w.tick(2*60*1000);
 const st=id2=>w.db.jobs.find(x=>x.id===id2).status;
 await w.post({action:'job_list'});
 assert.equal(st(id),'running','fresh row stays');assert.equal(st(r2.body.job.id),'queued','waiting row behind a live upload stays');
 w.tick(4*60*1000);
 await w.post({action:'job_list'});
 assert.equal(st(id),'paused');assert.equal(st(r2.body.job.id),'paused','screen closed: waiting rows pause too');
 // 멈춘 줄에 진행을 보내도 바뀌지 않고 지금 줄(멈춤)을 돌려준다 → 화면은 보내기를 멈춘다.
 assert.equal((await j(await w.post({action:'upload_progress',confirm:true,id,sent:8}))).body.job.status,'paused');
 assert.equal(w.db.jobs[0].sent_bytes,4);
 // 서버 이어 실행도 기기 줄은 '모두 이어 하기'로 깨우지 않는다(파일이 이 기기에만 있음).
 await w.post({action:'job_resume',confirm:true,all:true});assert.equal(st(id),'paused');
 // 다른 파일(이름·크기가 다름)이면 거절.
 assert.deepEqual(await j(await w.post({action:'upload_resume',confirm:true,id,name:'가상 올림.pdf',size:13},JWT,{Origin:WEB})),{status:409,body:{ok:false,error:'file_mismatch'}});
 assert.equal((await w.post({action:'upload_resume',confirm:true,id,name:'다른.pdf',size:12},JWT,{Origin:WEB})).status,409);
 const s=await j(await w.post({action:'upload_resume',confirm:true,id,name:'가상 올림.pdf',size:12},JWT,{Origin:WEB}));
 assert.equal(s.status,200);assert.equal(s.body.upload.url,url,'same slot');assert.equal(s.body.upload.offset,4,'from the piece the cloud already has');
 assert.equal(s.body.job.status,'running');
 // 자리가 끝났으면(기한 지남) 새 자리, 처음부터.
 w.uploads[url].gone=true;
 await w.post({action:'job_pause',confirm:true,ids:[id]});
 const t=await j(await w.post({action:'upload_resume',confirm:true,id,name:'가상 올림.pdf',size:12},JWT,{Origin:WEB}));
 assert.equal(t.status,200);assert.notEqual(t.body.upload.url,url);assert.equal(t.body.upload.offset,0);
 assert.equal(w.db.jobup.filter(x=>x.job_id===id).length,1);assert.equal(w.db.jobup.find(x=>x.job_id===id).upload_url,t.body.upload.url);
 // 실패 까닭은 정해 둔 말만.
 assert.equal((await w.post({action:'upload_progress',confirm:true,id,error:'rm -rf'})).status,400);
 assert.equal((await j(await w.post({action:'upload_progress',confirm:true,id,error:'upload_failed'}))).body.job.status,'failed');
});

test('upload: zero-byte file is made by the server right away (no slot to the browser)',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const r=await j(await upOpen(w,{size:0}));
 assert.equal(r.status,200);assert.equal(r.body.upload,null);assert.equal(r.body.job.status,'done');
 assert.equal(w.db.jobup.length,0);
});

test('star: confirm, owner, indexed items only; on/off are idempotent and only touch this workspace',async()=>{
 const w=world();
 await w.post({action:'sync'});
 assert.deepEqual(await j(await w.post({action:'star',source:'gd',ids:['GA'],on:true})),{status:400,body:{ok:false,error:'confirm_required'}});
 assert.deepEqual(await j(await w.post({action:'star',confirm:true,source:'gd',ids:['GA'],on:true},JWT2)),{status:404,body:{ok:false,error:'not_in_index'}},'other workspace: only its own index — this workspace item is not there');
 for(const bad of [{ids:[]},{ids:['GA','GA']},{on:'yes'},{source:'dev'},{ids:['a/b']},{ids:Array.from({length:201},(_,i)=>'G'+i)}])
  assert.equal((await w.post({action:'star',confirm:true,source:'gd',ids:['GA'],on:true,...bad})).status,400,JSON.stringify(bad).slice(0,40));
 assert.equal((await w.post({action:'star',confirm:true,source:'gd',ids:['NOPE'],on:true})).status,404,'only indexed items');
 assert.equal(w.db.stars.length,0);
 w.db.stars.push({workspace_id:WS2,source:'gd',item_id:'GA'});
 for(let i=0;i<2;i++)assert.deepEqual((await j(await w.post({action:'star',confirm:true,source:'gd',ids:['GA','GF1'],on:true}))).body,{ok:true,source:'gd',ids:['GA','GF1'],starred:true});
 assert.equal(w.db.stars.filter(x=>x.workspace_id===WS).length,2);
 await w.post({action:'star',confirm:true,source:'gd',ids:['GA'],on:false});
 assert.deepEqual(w.db.stars.map(x=>x.workspace_id+x.item_id).sort(),[WS+'GF1',WS2+'GA'].sort(),'other workspace star untouched');
 assert.equal(w.writes.length,0,'no cloud writes');
});

// S50-20: 처음 받는 중이면 status가 이번 훑기에서 받은 줄 수(received)를 준다. 다 받은 뒤에는 null. 공유받은 파일은 세지 않음(색인에 안 들어감).
test('status: while the first scan runs, received counts rows seen in this scan (mine only); null once done',async()=>{
 const w=world();w.gd.callMs=3000;
 w.gd.pages=Array.from({length:4},(_,p)=>Array.from({length:10},(_,i)=>{const n=p*10+i;
  return n%5===0?{id:'GF'+n,name:'폴더'+n,mimeType:'application/vnd.google-apps.folder',parents:['ROOTG'],ownedByMe:true}
   :{id:'GX'+n,name:'파일'+n,mimeType:'text/plain',parents:['GF'+(n-n%5)],size:'3',ownedByMe:n%7!==0};}));
 const first=(await j(await w.post({action:'sync',source:'gd'}))).body.gd;w.tick(1000);
 assert.equal(first.more,true,'한 번에 다 못 받음');
 assert.equal(first.received,w.db.items.filter(x=>x.source==='gd').length,'sync 응답도 받은 개수');
 const mid=(await j(await w.post({action:'status'}))).body.gd;
 assert.equal(mid.scanning,true);
 assert.equal(mid.received,w.db.items.filter(x=>x.source==='gd').length);assert.ok(mid.received>0);
 let last=first,calls=1;
 while(last.more&&calls<10){last=(await j(await w.post({action:'sync',source:'gd'}))).body.gd;calls++;w.tick(1000);}
 const end=(await j(await w.post({action:'status'}))).body.gd;
 assert.equal(end.scanning,false);assert.equal(end.received,null);
 assert.equal(w.db.items.filter(x=>x.source==='gd').length,40-[0,7,14,21,28,35].filter(n=>n%5!==0).length,'남이 준 파일은 색인에 없음');
});

test('S54-16: access tokens kept per source+workspace+refresh fingerprint; gate and connection reads still run every request',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const gdT=()=>w.calls.filter(c=>c.host==='oauth2.googleapis.com').length;
 const odT=()=>w.calls.filter(c=>c.host==='login.microsoftonline.com').length;
 const owner=()=>w.calls.filter(c=>/app_drive_connections/.test(c.path||'')).length;
 const conn=()=>w.calls.filter(c=>/app_onedrive_connections/.test(c.path||'')&&(c.method||'GET')==='GET').length;
 const g0=gdT(),o0=odT(),ow0=owner(),c0=conn();
 for(let i=0;i<3;i++){
  assert.equal((await w.post({action:'media',source:'gd',id:'GA'})).status,200);
  assert.equal((await w.post({action:'media',source:'od',id:'OH!4'},JWT,{range:'bytes=0-1'})).status,206);
 }
 assert.equal(gdT(),g0,'google token reused');assert.equal(odT(),o0,'onedrive token reused');
 assert.equal(owner(),ow0+3,'own Google connection row read every google request');
 assert.ok(conn()>=c0+3,'onedrive connection row read every request');
 // 다른 작업공간은 자기 색인에 없는 항목이라 거절되고 내 토큰을 받지 않는다.
 assert.equal((await w.post({action:'media',source:'gd',id:'GA'},JWT2)).status,404);
 assert.equal(gdT(),g0);
 // 50분이 지나면 새로 받는다.
 w.tick(51*60*1000);
 assert.equal((await w.post({action:'media',source:'gd',id:'GA'})).status,200);
 assert.equal(gdT(),g0+1);
 // 연결을 끊으면(갱신 토큰 행 없음) 기억한 토큰이 있어도 거절한다.
 w.db.conn.length=0;
 assert.equal((await w.post({action:'media',source:'od',id:'OH!4'})).status,424);
});

// 요청 #4954: 원드라이브 원본은 주소만 준다(바이트는 Edge를 거치지 않음).
test('media-url: OneDrive only, same gate as media, one short-lived address, no bytes through Edge',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const before=w.calls.length;
 const r=await w.post({action:'media-url',source:'od',id:'OH!4'});
 assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
 const text=await r.text();
 assert.deepEqual(JSON.parse(text),{ok:true,url:DIRECT,expires_in:3000,size:5});
 for(const secret of [OD_ACCESS,'synthetic-refresh',ENV.SUPABASE_SERVICE_ROLE_KEY])assert.ok(!text.includes(secret),'no token in reply');
 // 파일 바이트 요청(/content·받기 주소)이 이 함수에서 나가지 않는다.
 const mine=w.calls.slice(before);
 assert.ok(mine.some(c=>c.host==='graph.microsoft.com'));
 assert.ok(!mine.some(c=>/\/content$/.test(c.path||'')||c.host==='my.microsoftpersonalcontent.com'||c.host==='dl.example-1drv.test'));
 // 주소는 DB에 쓰지 않는다.
 assert.ok(!JSON.stringify(w.db).includes('tempauth'));
});

test('media-url: refusals — no login, expired login, other workspace, not indexed, folder, Google, odd ids, no connection',async()=>{
 const w=world();
 await w.post({action:'sync'});
 const graph=()=>w.calls.filter(c=>c.host==='graph.microsoft.com').length,g0=graph();
 const ask=(b,...a)=>w.post({action:'media-url',...b},...a);
 const none=await w.handler(new Request('https://fn.example.test/cloud-files',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'media-url',source:'od',id:'OH!4'})}));
 assert.deepEqual(await j(none),{status:401,body:{ok:false,error:'session_required'}});
 assert.deepEqual(await j(await ask({source:'od',id:'OH!4'},'synthetic-expired-jwt')),{status:401,body:{ok:false,error:'session_required'}});
 assert.deepEqual(await j(await ask({source:'od',id:'OH!4'},JWT2)),{status:404,body:{ok:false,error:'not_in_index'}});
 // 화면이 보낸 작업공간 값은 쓰지 않는다.
 assert.equal((await ask({source:'od',id:'OH!4',workspace_id:WS},JWT2)).status,404);
 assert.deepEqual(await j(await ask({source:'od',id:'NOPE!1'})),{status:404,body:{ok:false,error:'not_in_index'}});
 assert.deepEqual(await j(await ask({source:'gd',id:'GA'})),{status:415,body:{ok:false,error:'direct_unsupported'}});
 assert.equal((await ask({source:'od',id:'../x'})).status,400);
 assert.equal((await ask({source:'xx',id:'OH!4'})).status,400);
 assert.equal(graph(),g0,'refused before asking Microsoft');
 w.db.conn.length=0;
 assert.equal((await ask({source:'od',id:'OH!4'})).status,424);
});

test('media-url: no address in the item answer → the /content 302 address, same host check; throttled and denied keep their codes',async()=>{
 const lines=[],keep=console.error;console.error=(...a)=>lines.push(a.join(' '));
 try{
  const w=world();await w.post({action:'sync'});w.od.directUrl='';
  const ask=()=>w.post({action:'media-url',source:'od',id:'OH!4'});
  w.od.contentReply=()=>new Response(null,{status:302,headers:{location:DIRECT}});
  const before=w.calls.length;
  assert.deepEqual(await j(await ask()),{status:200,body:{ok:true,url:DIRECT,expires_in:3000,size:5}});
  assert.ok(w.calls.slice(before).every(c=>c.host!==new URL(DIRECT).host),'address is not opened by the server');
  for(const [reply,status,error,line] of [
   [()=>new Response(null,{status:302,headers:{location:'https://files.evil.example.test/x?tempauth=leak'}}),502,'direct_unavailable','od_media_url_content_refused:example.test'],
   [()=>new Response(null,{status:302}),502,'direct_unavailable','od_media_url_content_absent'],
   [()=>new Response('x'),502,'direct_unavailable','od_media_url_content_no_redirect:200'],
   [()=>new Response('{}',{status:429}),503,'cloud_throttled',null],[()=>new Response('{}',{status:404}),404,'not_found',null],[()=>new Response('{}',{status:401}),424,'cloud_denied','od_media_url_content_401']]){
   w.od.contentReply=reply;lines.length=0;
   assert.deepEqual(await j(await ask()),{status,body:{ok:false,error}});
   assert.deepEqual(lines,['cloud_files:od_media_url_absent',...(line?['cloud_files:'+line]:[])]);
  }
 }finally{console.error=keep;}
});

test('media-url: an address outside the Microsoft delivery hosts is refused and never logged',async()=>{
 const lines=[],keep={};
 for(const k of ['log','info','warn','error']){keep[k]=console[k];console[k]=(...a)=>lines.push(a.join(' '));}
 try{
  const w=world();
  await w.post({action:'sync'});
  await w.post({action:'media-url',source:'od',id:'OH!4'});
  for(const bad of ['https://evil.example.test/x?tempauth=leak','http://my.microsoftpersonalcontent.com/x','https://my.microsoftpersonalcontent.com.evil.test/x','https://u:p@a.1drv.com/x','https://a.1drv.com:8443/x','']){
   w.od.directUrl=bad;
   assert.deepEqual(await j(await w.post({action:'media-url',source:'od',id:'OH!4'})),{status:502,body:{ok:false,error:'direct_unavailable'}},bad);
   assert.equal(safeDirectUrl(bad),null);
  }
  w.od.noFile=true;
  assert.equal((await w.post({action:'media-url',source:'od',id:'OH!4'})).status,415);
 }finally{Object.assign(console,keep);}
 // 거절 줄에는 호스트 끝 두 마디까지만 남는다(하위 호스트·길·id·주소 값은 남지 않음).
 assert.ok(!lines.join('\n').match(/tempauth|https?:|a\.1drv|my\.microsoft|8443|\/x|OH!4/),'no address or id in logs');
 assert.ok(lines.includes('cloud_files:od_media_url_refused:example.test')&&lines.includes('cloud_files:od_media_url_refused:1drv.com'));
 assert.ok(lines.includes('cloud_files:od_media_url_absent'),'an empty address is logged as absent, not refused');
 // 화면 CSP가 여는 호스트 묶음과 같다(더 넓지 않게).
 const {ONEDRIVE_MEDIA}=await import('../../cloudflare/web2-csp.mjs');
 assert.deepEqual([...DIRECT_HOSTS].sort(),ONEDRIVE_MEDIA.map(x=>x.replace('https://*','')).sort());
});

// S69-62 휴지통 보기: 구글 휴지통 목록(읽기만, 내 파일·직접 지운 것만, 쪽 이어 받기) · 되살리기(confirm:true, 휴지통에 있는 내 파일만, 색인에 넣음) ·
// 원드라이브는 목록 길이 없어 unsupported + 웹 휴지통 주소. 남의 작업공간 연결로 넘어가지 않는다. 영구 삭제·휴지통 비우기 길은 여전히 없다.
test('trash: Google trash list (mine, explicitly trashed, paged), untrash only my trashed files with confirm, OneDrive = web link only',async()=>{
 const w=world();
 w.gd.trash=[
  {id:'GT1',name:'지운 초안.pdf',mimeType:'application/pdf',parents:['GF1'],size:'34',trashed:true,explicitlyTrashed:true,trashedTime:'2026-11-20T01:00:00Z',ownedByMe:true},
  {id:'GT2',name:'지운 폴더',mimeType:'application/vnd.google-apps.folder',parents:['ROOTG'],trashed:true,explicitlyTrashed:true,trashedTime:'2026-11-21T01:00:00Z',ownedByMe:true},
  {id:'GT3',name:'폴더째 지운 안쪽',mimeType:'application/pdf',parents:['GT2'],size:'5',trashed:true,explicitlyTrashed:false,ownedByMe:true},
  {id:'GT4',name:'남의 것',mimeType:'application/pdf',parents:['X'],trashed:true,explicitlyTrashed:true,ownedByMe:false},
 ];
 await w.post({action:'sync'});
 const p1=await j(await w.post({action:'trash_list',source:'gd'}));
 assert.equal(p1.status,200);
 assert.deepEqual(p1.body.items,[{id:'GT1',name:'지운 초안.pdf',is_folder:false,size_bytes:34,trashed_at:'2026-11-20T01:00:00.000Z'},{id:'GT2',name:'지운 폴더',is_folder:true,size_bytes:null,trashed_at:'2026-11-21T01:00:00.000Z'}]);
 assert.equal(p1.body.next,'2');
 const p2=await j(await w.post({action:'trash_list',source:'gd',page:p1.body.next}));
 assert.deepEqual(p2.body.items,[],'안쪽 파일·남의 파일은 목록에 없다');
 assert.equal(p2.body.next,null);
 assert.equal((await w.post({action:'trash_list',source:'gd',page:'bad page!'})).status,400);
 assert.equal((await w.post({action:'trash_list',source:'xx'})).status,400);
 assert.equal((await w.post({action:'trash_list',source:'gd'},'nope')).status,401);
 // 다른 작업공간(구글 연결 없음)은 자기 연결이 없다는 오류 — 이 작업공간 휴지통을 보지 않는다.
 const other=await j(await w.post({action:'trash_list',source:'gd'},JWT2));
 assert.notEqual(other.status,200);
 const od=await j(await w.post({action:'trash_list',source:'od'}));
 assert.deepEqual(od.body,{ok:true,source:'od',unsupported:true,items:[],web:'https://onedrive.live.com/?v=recyclebin'});
 // 되살리기: confirm 없으면 거절, 원드라이브 거절, 남의 파일·휴지통에 없는 파일은 실패로.
 assert.deepEqual(await j(await w.post({action:'untrash',source:'gd',ids:['GT1']})),{status:400,body:{ok:false,error:'confirm_required'}});
 assert.equal((await w.post({action:'untrash',source:'od',ids:['OX!3'],confirm:true})).status,400);
 const n=w.writes.length;
 const r=await j(await w.post({action:'untrash',source:'gd',ids:['GT1','GT4','GA'],confirm:true}));
 assert.equal(r.status,200);
 assert.deepEqual(r.body.changed.map(x=>x.item_id),['GT1']);
 assert.deepEqual(r.body.failed.map(x=>[x.id,x.error]).sort(),[['GA','not_in_trash'],['GT4','not_in_trash']]);
 const sent=w.writes.slice(n).filter(x=>x.host==='www.googleapis.com');
 assert.deepEqual(sent.map(x=>[x.method,x.path,x.body]),[['PATCH','/drive/v3/files/GT1',{trashed:false}]]);
 assert.equal(w.gd.trash[0].trashed,false);
 assert.ok(w.db.items.some(x=>x.workspace_id===WS&&x.source==='gd'&&x.item_id==='GT1'&&x.parent_id==='GF1'&&x.trashed===false),'되살린 줄은 색인에 들어간다');
});

// FILES-휴지통영구삭제(사용자 결정 2026-11-28 "1 서버에 길을 둬요"): 구글 휴지통 영구 삭제는 confirm:true, 1~100개, 줄마다 구글에 다시 물어
// 휴지통에 있고·내 것이고·내 드라이브이고·지울 수 있는 것만 DELETE. 휴지통 밖·남의 것·공유 드라이브·지울 수 없는 것은 그 줄만 실패. 원드라이브는 길 없음.
test('purge: Google trash only — my trashed deletable My Drive files, confirm, cap 100; others refused per row',async()=>{
 const w=world();
 w.gd.trash=[
  {id:'GP1',name:'지울 것.pdf',mimeType:'application/pdf',parents:['GF1'],size:'3',trashed:true,explicitlyTrashed:true,ownedByMe:true},
  {id:'GP2',name:'지울 폴더',mimeType:'application/vnd.google-apps.folder',parents:['ROOTG'],trashed:true,explicitlyTrashed:true,ownedByMe:true},
  {id:'GP3',name:'남의 것',mimeType:'application/pdf',parents:['X'],trashed:true,explicitlyTrashed:true,ownedByMe:false},
  {id:'GP4',name:'공유 드라이브',mimeType:'application/pdf',parents:['X'],trashed:true,explicitlyTrashed:true,ownedByMe:true,driveId:'SD1'},
  {id:'GP5',name:'못 지움',mimeType:'application/pdf',parents:['X'],trashed:true,explicitlyTrashed:true,ownedByMe:true,canDelete:false},
 ];
 await w.post({action:'sync'});
 // 휴지통 밖 파일(GA는 내 드라이브 색인에 있는 보통 파일)은 지우지 않는다.
 assert.ok(w.gd.pages.flat().some(x=>x.id==='GA'&&x.trashed!==true),'GA is a normal file');
 // 남아 있던 옛 색인 줄(휴지통 줄)은 함께 빠진다.
 w.db.items.push({workspace_id:WS,source:'gd',item_id:'GP1',parent_id:'GF1',name:'지울 것.pdf',is_folder:false,trashed:true});
 assert.deepEqual(await j(await w.post({action:'purge',source:'gd',ids:['GP1']})),{status:400,body:{ok:false,error:'confirm_required'}});
 assert.equal((await w.post({action:'purge',source:'od',ids:['OX!3'],confirm:true})).status,400,'OneDrive has no purge');
 assert.equal((await w.post({action:'purge',source:'gd',ids:[],confirm:true})).status,400);
 assert.equal((await w.post({action:'purge',source:'gd',ids:['bad id!'],confirm:true})).status,400);
 assert.equal((await w.post({action:'purge',source:'gd',ids:['GP1','GP1'],confirm:true})).status,400,'no duplicates');
 const many=Array.from({length:101},(_,i)=>'GZ'+i);
 assert.deepEqual(await j(await w.post({action:'purge',source:'gd',ids:many,confirm:true})),{status:400,body:{ok:false,error:'ids_invalid'}},'cap 100');
 assert.equal((await w.post({action:'purge',source:'gd',ids:['GP1'],confirm:true},'nope')).status,401);
 // 다른 작업공간(구글 연결 없음)은 자기 연결이 없어 거절 — 이 작업공간 파일을 지우지 않는다.
 const other=await j(await w.post({action:'purge',source:'gd',ids:['GP1'],confirm:true},JWT2));
 assert.notEqual(other.status,200);
 assert.equal(w.gd.purged,undefined,'nothing purged so far');
 const n=w.writes.length;
 const r=await j(await w.post({action:'purge',source:'gd',ids:['GP1','GP2','GP3','GP4','GP5','GA','GNONE'],confirm:true}));
 assert.equal(r.status,200);
 assert.deepEqual(r.body.removed.map(x=>x.id).sort(),['GP1','GP2']);
 assert.ok(r.body.removed.every(x=>x.source==='gd'));
 assert.deepEqual(r.body.failed.map(x=>[x.id,x.error]).sort(),[['GA','not_in_trash'],['GNONE','not_found'],['GP3','not_in_trash'],['GP4','not_in_trash'],['GP5','cannot_delete']]);
 assert.deepEqual(r.body.left,[]);
 assert.deepEqual(w.gd.purged.sort(),['GP1','GP2']);
 const sent=w.writes.slice(n).filter(x=>x.host==='www.googleapis.com');
 assert.deepEqual(sent.map(x=>[x.method,x.path]).sort(),[['DELETE','/drive/v3/files/GP1'],['DELETE','/drive/v3/files/GP2']],'only DELETE on the two checked files');
 assert.ok(!w.db.items.some(x=>x.workspace_id===WS&&x.source==='gd'&&x.item_id==='GP1'),'stale index row removed');
 assert.ok(w.db.items.some(x=>x.workspace_id===WS&&x.source==='gd'&&x.item_id==='GA'),'GA stays');
 // 구글이 실패하면 그 줄만 실패(지운 것으로 치지 않음).
 w.gd.trash.push({id:'GP6',name:'x',mimeType:'application/pdf',parents:['X'],trashed:true,explicitlyTrashed:true,ownedByMe:true});
 w.gd.purgeFail='GP6';
 const f=await j(await w.post({action:'purge',source:'gd',ids:['GP6'],confirm:true}));
 assert.deepEqual(f.body.removed,[]);
 assert.deepEqual(f.body.failed,[{id:'GP6',error:'cloud_unavailable'}]);
});

test('purge: logs carry stage codes only (no file id or name)',async()=>{
 const w=world();
 w.gd.trash=[{id:'GLOGSECRET1',name:'비밀 이름.pdf',mimeType:'application/pdf',parents:['X'],trashed:true,explicitlyTrashed:true,ownedByMe:true}];
 w.gd.purgeFail='GLOGSECRET1';
 const seen=[];const orig=console.error;console.error=(...a)=>{seen.push(a.join(' '));};
 try{await w.post({action:'purge',source:'gd',ids:['GLOGSECRET1'],confirm:true});}finally{console.error=orig;}
 assert.ok(seen.some(x=>x.includes('gd_purge_500')),'stage code logged');
 assert.ok(!seen.some(x=>x.includes('GLOGSECRET1')||x.includes('비밀 이름')),'no id or name in logs');
});

// FILES-옮기기한도없앰 ②: 폴더째 보내기에 개수 한도가 없어 줄이 목록 한도(100)를 넘으면, 이번 묶음 전체·끝난 개수를 세어(batch) 준다 — 그 작업공간 줄만, 개수만.
test('job_list: over the list limit, the server counts this batch (total/ended) for its own workspace only; open rows come oldest first',async()=>{
 const w=world();
 const row=(i,o)=>({id:`c0000000-0000-4000-8000-${String(i).padStart(12,'0')}`,workspace_id:WS,created_by:USER,kind:'copy',origin:'cloud',src_source:'gd',src_id:'G'+i,dest_source:'od',dest_parent:null,
  name:'가짜'+i,result_name:null,same_name:null,is_folder:false,size_bytes:10,mime:null,src_hash:null,big:false,status:'queued',sent_bytes:0,result_item_id:null,kept_original:false,error_code:null,
  lease_until:null,attempts:0,started_at:null,finished_at:null,created_at:new Date(Date.now()-3600e3+i*1000).toISOString(),updated_at:new Date().toISOString(),...o});
 for(let i=0;i<30;i++)w.db.jobs.push(row(i,{status:'done',finished_at:new Date().toISOString()}));
 w.db.jobs.push(row(30,{status:'running',lease_until:new Date(Date.now()+60e3).toISOString()}));
 for(let i=31;i<180;i++)w.db.jobs.push(row(i));
 for(let i=0;i<5;i++)w.db.jobs.push(row(900+i,{workspace_id:WS2,created_by:OTHER}));
 const l=await j(await w.post({action:'job_list'}));
 assert.equal(l.status,200);
 assert.deepEqual(l.body.batch,{total:150,ended:0},'batch = from the oldest open row (the running one) on, this workspace only');
 assert.ok(l.body.jobs.some(x=>x.status==='running'),'the running row is always in the list');
 assert.ok(!JSON.stringify(l.body).includes('가짜900'),'no other workspace rows');
 const o=await j(await w.post({action:'job_list'},JWT2));
 assert.equal(o.body.batch,undefined,'small list: no count');assert.equal(o.body.jobs.length,5);
});

// ---- DBSIZE130: 텔레그램 자동 수집 조각은 목록 사본에 넣지 않는다(pieces.mjs). 이름은 모두 가짜. ----
const FD='application/vnd.google-apps.folder';
const dir=(id,up,name)=>({id,name,mimeType:FD,parents:[up],ownedByMe:true});
const jf=(id,up,name,size='900')=>({id,name,mimeType:'application/json',parents:[up],size,ownedByMe:true});
const gdIds=w=>w.db.items.filter(x=>x.source==='gd').map(x=>x.item_id).sort();
const noDriveWrite=w=>assert.deepEqual(w.writes.filter(x=>x.host==='www.googleapis.com'),[],'드라이브에는 아무것도 쓰지 않음');

test('pieces: the rule needs Google + digits.json + small + messages/YYYY-MM',()=>{
 const r={source:'gd',is_folder:false,parent_id:'M',name:'12.json',size_bytes:900},m={name:'2026-12'},h={name:'messages'};
 assert.equal(isPiece(r,m,h),true);assert.equal(isPiece({...r,size_bytes:65536},m,h),true);
 for(const x of [{source:'od'},{is_folder:true},{parent_id:null},{name:'room.json'},{name:'12 (2).json'},{name:'-12.json'},{name:'12.JSON'},{name:'12.json.txt'},{name:'1'.repeat(21)+'.json'},{size_bytes:65537},{size_bytes:null}])assert.equal(isPiece({...r,...x},m,h),false,JSON.stringify(x));
 for(const [a,b] of [[{name:'2026-13'},h],[{name:'자료'},h],[m,{name:'자료'}],[m,null],[null,null]])assert.equal(isPiece(r,a,b),false);
});

test('pieces: first scan leaves them out across pages, folder seen later or only in Drive; ordinary json stays; paging continues',async()=>{
 const w=world();
 // 첫 쪽: 폴더보다 조각이 먼저 온다(달 폴더는 둘째 쪽, messages는 목록에 안 옴 = 드라이브에 직접 물어야 앎). 셋째 쪽까지 이어진다.
 w.gd.pages=[[jf('T1','GM','101.json'),jf('U1','GY','2026.json'),jf('U2','ROOTG','7.json'),jf('U3','LOST','8.json')],
  [dir('GM','GH','2026-11'),dir('GY','ROOTG','2026-12'),jf('T2','GM','102.json'),jf('T3','GM','103.json','70000')],
  [jf('T4','GM','104.json'),jf('U4','GM','room.json')]];
 w.gd.elsewhere=[dir('GH','GR','messages')];
 const r=await j(await w.post({action:'sync',source:'gd'}));
 assert.equal(r.body.gd.done,true);assert.equal(r.body.gd.error,undefined);
 assert.deepEqual(gdIds(w),['GH','GM','GY','T3','U1','U2','U3','U4'],'조각 T1·T2·T4만 빠짐');
 assert.ok(!r.body.changed.some(x=>/^T[124]$/.test(x.item_id)));
 assert.ok(w.db.sync.find(x=>x.source==='gd').index_done_at);
 const asked=w.calls.filter(c=>/\/files\/(GM|GH|GY|LOST)$/.test(c.path)).map(c=>c.path.split('/').pop()).sort();
 assert.deepEqual(asked,['GH','GM','GY','LOST'],'모르는 폴더는 드라이브에 한 번씩만 묻는다');
 noDriveWrite(w);
});

test('pieces: a scan cut by the time budget resumes at the saved page and still leaves them out',async()=>{
 const w=world();
 w.gd.pages=[[dir('GH','ROOTG','messages'),dir('GM','GH','2026-11'),jf('T1','GM','1.json')],[jf('T2','GM','2.json'),jf('U1','GH','3.json')]];
 w.gd.callMs=SYNC_BUDGET_MS+1;
 const a=await j(await w.post({action:'sync',source:'gd'}));
 assert.equal(a.body.gd.more,true);assert.equal(w.db.sync.find(x=>x.source==='gd').next_page,'list:1');
 w.gd.callMs=0;
 const b=await j(await w.post({action:'sync',source:'gd'}));
 assert.equal(b.body.gd.done,true);assert.deepEqual(gdIds(w),['GH','GM','U1']);
 assert.equal(w.calls.filter(c=>/\/files\/G[HM]$/.test(c.path)).length,0,'색인이 아는 폴더는 드라이브에 묻지 않음');
});

test('pieces: changes leave new ones out, drop an old row from the list only, keep ordinary files, cursor moves on',async()=>{
 const w=world();
 w.gd.pages=[[dir('GH','ROOTG','messages'),dir('GM','GH','2026-11'),jf('U1','ROOTG','내 설정.json')]];
 await w.post({action:'sync',source:'gd'});
 // 옛 판이 넣어 둔 줄
 w.db.items.push({workspace_id:WS,source:'gd',item_id:'T9',parent_id:'GM',name:'9.json',is_folder:false,size_bytes:900,trashed:false,seen_at:'2026-11-02T08:00:00.000Z'},
  {workspace_id:WS2,source:'gd',item_id:'T9',parent_id:'GM',name:'9.json',is_folder:false,size_bytes:900,trashed:false,seen_at:'2026-11-02T08:00:00.000Z'});
 w.tick(FRESH_MS+1);
 const c=f=>({fileId:f.id,file:f});
 w.gd.changes=[c(jf('T9','GM','9.json','901')),c(dir('GN','GH','2026-12')),c(jf('T10','GN','10.json')),c({...jf('T11','GM','11.json'),trashed:true}),c(jf('U2','ROOTG','12.json'))];
 const r=await j(await w.post({action:'sync',source:'gd'}));
 assert.equal(r.body.gd.done,true);
 assert.deepEqual(w.db.items.filter(x=>x.workspace_id===WS).map(x=>x.item_id).sort(),['GH','GM','GN','U1','U2']);
 assert.ok(w.db.items.some(x=>x.workspace_id===WS2&&x.item_id==='T9'),'다른 작업공간 줄은 그대로');
 assert.deepEqual(r.body.changed.map(x=>x.item_id).sort(),['GN','U2']);assert.deepEqual(r.body.removed,[{source:'gd',id:'T9'}]);
 assert.equal(w.db.sync.find(x=>x.source==='gd').cursor,'101');
 noDriveWrite(w);
});

test('pieces: opening the month folder reports how many, adds no rows; trashing the folder never lists them as missing',async()=>{
 const w=world();
 w.gd.pages=[[dir('GH','ROOTG','messages'),dir('GM','GH','2026-11')]];
 await w.post({action:'sync',source:'gd'});
 w.gd.children=[jf('T1','GM','1.json'),jf('T2','GM','2.json'),jf('U1','GM','room.json')];
 const r=await j(await w.post({action:'folder',source:'gd',id:'GM'}));
 assert.deepEqual([r.body.found,r.body.added,r.body.pieces],[1,1,2]);
 assert.deepEqual(gdIds(w),['GH','GM','U1']);
 noDriveWrite(w);
});

test('pieces: rename, move and untrash into the month folder answer as removed from the list, not as an error',async()=>{
 const w=world();
 w.gd.pages=[[dir('GH','ROOTG','messages'),dir('GM','GH','2026-11'),jf('A','GM','a.json'),jf('B','ROOTG','5.json')]];
 await w.post({action:'sync',source:'gd'});
 const n=await j(await w.post({action:'rename',source:'gd',id:'A',name:'4.json',confirm:true}));
 assert.equal(n.status,200);assert.deepEqual([n.body.changed,n.body.removed],[[],[{source:'gd',id:'A'}]]);
 const m=await j(await w.post({action:'move',source:'gd',ids:['B'],to:'GM',confirm:true}));
 assert.deepEqual([m.body.changed,m.body.removed,m.body.failed],[[],[{source:'gd',id:'B'}],[]]);
 w.gd.trash=[{...jf('C','GM','6.json'),trashed:true}];
 const u=await j(await w.post({action:'untrash',source:'gd',ids:['C'],confirm:true}));
 assert.deepEqual([u.body.changed,u.body.failed],[[],[]]);
 assert.deepEqual(gdIds(w),['GH','GM']);
 assert.ok(!w.writes.some(x=>x.method==='DELETE'||x.body?.trashed===true),'드라이브에서 지우거나 휴지통에 넣지 않음');
});

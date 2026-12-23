// Fresh local PostgreSQL only. No Supabase, Microsoft or production credentials. All data synthetic (made-up ids, no real photo names).
// 요청 #4954 원드라이브 사진 색인을 DB에서 고르고 세기(20261223150000_onedrive_index_reads).
// 방법: 진짜 onedrive-photos handler를 진짜 PostgreSQL에 붙인다(PostgREST 흉내: service_role, to_jsonb 줄 모양, 한 번에 1,000줄까지).
//  - '옛 길' = DB 함수가 없는 것처럼 답하는 연결, '새 길' = DB 함수를 부르는 연결. 여러 지어낸 색인에서 모든 답이 글자까지 같아야 한다.
//  - 남의 작업공간 줄 0, anon·authenticated 실행 거절, 표 권한 그대로, 적용 → 두 번째 적용 거절 → 되돌리기 → 다시 적용.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const {createOneDriveHandler}=await import('../../supabase/functions/onedrive-photos/handler.ts');
// 고치기 전 handler 원본과 직접 견주고 싶을 때만 그 파일 경로를 OD_OLD_HANDLER로 준다(기본은 지금 handler의 옛 길).
const OLD_HANDLER=process.env.OD_OLD_HANDLER?(await import(process.env.OD_OLD_HANDLER)).createOneDriveHandler:createOneDriveHandler;
const version='20261223150000',name='onedrive_index_reads',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
const FNS=['app_onedrive_visible_folders','app_onedrive_months','app_onedrive_month_rows','app_onedrive_recent','app_onedrive_folder_counts'];
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const NOW=Date.parse('2026-12-23T03:00:00Z');

// ── PostgREST 흉내: handler가 쓰는 모양만. 줄은 to_jsonb(운영과 같은 시각·날짜 글자), 한 번에 1,000줄까지. ──
function pgAdmin(pool,{fns,user=OWNER}){
 const stat={rows:0,bytes:0,calls:0,rpcMissing:0,tables:{}};
 const run=async(sql,args)=>{const c=await pool.connect();try{await c.query('begin');await c.query('set local role service_role');const r=await c.query(sql,args);await c.query('commit');return {data:r.rows.map(x=>x.j),error:null};}
  catch(e){await c.query('rollback');return {data:null,error:{code:e.code}};}finally{c.release();}};
 const ident=k=>{assert.match(k,/^[a-z_0-9]+$/);return '"'+k+'"';};
 const builder=(source,args,label)=>{
  const q={cols:'*',where:[],order:[],args:[...args],range:[0,999],single:false,set:null};
  const p=v=>'$'+q.args.push(v);
  const b={
   select(c){q.cols=c.split(',').map(ident).join(',');return b;},
   eq(k,v){q.where.push(`${ident(k)}=${p(v)}`);return b;},is(k,v){assert.equal(v,null);q.where.push(`${ident(k)} is null`);return b;},
   in(k,v){q.where.push(`${ident(k)}=any(${p(v)})`);return b;},gte(k,v){q.where.push(`${ident(k)}>=${p(v)}`);return b;},lt(k,v){q.where.push(`${ident(k)}<${p(v)}`);return b;},
   order(k,o={}){q.order.push(ident(k)+(o.ascending===false?' desc':''));return b;},range(a,z){q.range=[a,Math.min(z,a+999)];return b;},maybeSingle(){q.single=true;return b;},
   then(res,rej){return (async()=>{
    const sql=`select to_jsonb(t) j from (select ${q.cols} from ${source}${q.where.length?' where '+q.where.join(' and '):''}${q.order.length?' order by '+q.order.join(','):''} limit ${q.range[1]-q.range[0]+1} offset ${q.range[0]}) t`;
    const r=await run(sql,q.args);stat.calls++;
    if(r.data){stat.rows+=r.data.length;stat.bytes+=Buffer.byteLength(JSON.stringify(r.data));stat.tables[label]=(stat.tables[label]||0)+r.data.length;}
    return q.single&&r.data?{data:r.data[0]??null,error:null}:r;
   })().then(res,rej);},
  };
  return b;
 };
 return {stat,auth:{getUser:async()=>({data:{user:{id:user}},error:null})},
  from:t=>t==='app_workspace_members'?{select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{workspace_id:user===OWNER?WS_A:WS_B,role:'owner'},error:null})}:builder('public.'+ident(t),[],t),
  rpc(fn,args){
   if(!fns){stat.rpcMissing++;const b={select:()=>b,order:()=>b,range:()=>b,then:(res,rej)=>Promise.resolve({data:null,error:{code:'PGRST202'}}).then(res,rej)};return b;}
   const keys=Object.keys(args);return builder(`public.${ident(fn)}(${keys.map((k,i)=>`${ident(k)}=>$${i+1}`).join(',')})`,keys.map(k=>args[k]),fn);
  }};
}
const ENV={ONEDRIVE_CLIENT_ID:'synthetic-client-id',ONEDRIVE_CLIENT_SECRET:'synthetic-client-secret-0123456789',ONEDRIVE_REDIRECT_URI:'https://synthetic.example.test/return'};
const make=(pool,opts={})=>{const admin=pgAdmin(pool,opts),h=(opts.old?OLD_HANDLER:createOneDriveHandler)(admin,{env:n=>ENV[n],now:()=>NOW,log:()=>{},fetch:async()=>{throw new Error('no network in this test');}});
 const ask=async body=>{const r=await h(new Request('https://synthetic.example.test/onedrive-photos',{method:'POST',headers:{Authorization:'Bearer synthetic','Content-Type':'application/json'},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};};
 return {admin,ask};};

// ── 지어낸 색인 ──
const rng=seed=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const TOP='TOP!1',seoulDay=t=>new Date(Date.parse(t)+9*3600e3).toISOString().slice(0,10);
// 같은 시각이 많이 겹치고, 서울 시각으로 달·해가 바뀌는 앞뒤(23:59:59.999·00:00)를 꼭 넣는다.
const TIMES=['2026-09-30T14:59:59.999Z','2026-09-30T15:00:00Z','2026-10-31T14:59:00Z','2026-10-31T15:00:00Z','2025-12-31T14:59:59Z','2025-12-31T15:00:00Z','2026-10-10T01:00:00Z','2026-10-10T01:00:00.001Z','2024-02-29T14:59:59Z','2024-02-29T15:00:00Z','2026-02-28T15:00:00Z'];
// 글자 차례가 언어 규칙과 글자 번호 순서에서 달라지는 id(큰·작은 글자, ! - _ .).
const mixId=(r,i)=>{const a=['a','B','A','b','_','-','.','!','Z','z'];return a[Math.floor(r()*10)]+a[Math.floor(r()*10)]+a[Math.floor(r()*10)]+i.toString(36)+(r()<0.5?'X':'x');};
function world(seed,{folders=24,photos=260,deep=0,topRow=true,topOn=true}={}){
 const r=rng(seed),F=[],P=[],pick=a=>a[Math.floor(r()*a.length)];
 if(topRow)F.push({item_id:TOP,parent_id:null,enabled:topOn,role:null});
 F.push({item_id:'TRASH!1',parent_id:TOP,enabled:false,role:'trash'},{item_id:'TRASHKID',parent_id:'TRASH!1',enabled:true,role:null});
 F.push({item_id:'LOOP1',parent_id:'LOOP2',enabled:true,role:null},{item_id:'LOOP2',parent_id:'LOOP1',enabled:true,role:null},{item_id:'SELF',parent_id:'SELF',enabled:true,role:null});
 F.push({item_id:'LOST',parent_id:'NOWHERE',enabled:true,role:null},{item_id:'NOPARENT',parent_id:null,enabled:true,role:null});
 F.push({item_id:'OFF',parent_id:TOP,enabled:false,role:null},{item_id:'UNDEROFF',parent_id:'OFF',enabled:true,role:null});
 const ok=[TOP,'OFF','UNDEROFF'];
 for(let i=0;i<folders;i++){const id='f'+mixId(r,i);F.push({item_id:id,parent_id:pick(ok),enabled:r()<0.7,role:null});ok.push(id);}
 let up=TOP;for(let i=1;i<=deep;i++){const id='DEEP'+i;F.push({item_id:id,parent_id:up,enabled:true,role:null});up=id;}
 const homes=[...F.map(f=>f.item_id),TOP,TOP,'NOWHERE2'];
 for(let i=0;i<photos;i++){const t=r()<0.7?pick(TIMES):new Date(Date.parse('2026-01-01T00:00:00Z')+Math.floor(r()*350*86400)*1000).toISOString(),video=r()<0.2,parent=pick(homes);
  P.push({item_id:mixId(r,i),parent_id:parent,name:'n'+i+'.jpg',taken_at:t,taken_day:seoulDay(t),approx:r()<0.1,kind:video?'video':'photo',mime:video?'video/mp4':'image/jpeg',screenshot:!video&&r()<0.2,
   size_bytes:r()<0.1?null:Math.floor(r()*5)*1000,duration_ms:video?1000:null,width:r()<0.1?null:4000,height:3000,lat:r()<0.3?37.123456789:null,trashed_at:r()<0.08?'2026-12-01T00:00:00Z':null,uploaded_at:r()<0.5?t:null});}
 // 맨 위 폴더 바로 안 같은 시각 9장(쪽 크기 7의 경계를 꼭 넘는다).
 for(let i=0;i<9;i++)P.push({item_id:'Tie'+(i%2?'a':'A')+i,parent_id:TOP,name:'tie',taken_at:'2026-12-20T00:00:00Z',taken_day:'2026-12-20',approx:false,kind:'photo',mime:null,screenshot:false,size_bytes:1,duration_ms:null,width:1,height:1,lat:null,trashed_at:null,uploaded_at:null});
 return {F,P};
}
async function load(pool,ws,{F,P},whole){
 await pool.query('delete from public.app_onedrive_connections where workspace_id=$1',[ws]);
 await pool.query(`insert into public.app_onedrive_connections(workspace_id,refresh_token,scope,folder_id,folder_name,folder_path,index_done_at,synced_at,delta_link)
  values ($1,'synthetic-refresh-0001','files.readwrite user.read',$2,'가짜 맨 위',$3,$4,$4,'https://graph.microsoft.com/v1.0/synthetic')`,[ws,TOP,whole?'/drive/root:':'/drive/root:/가짜',new Date(NOW-1000).toISOString()]);
 await pool.query(`insert into public.app_onedrive_folders(workspace_id,item_id,parent_id,name,enabled,role) select $1,item_id,parent_id,item_id,enabled,role from json_populate_recordset(null::public.app_onedrive_folders,$2::json)`,[ws,JSON.stringify(F)]);
 await pool.query(`insert into public.app_onedrive_photos(workspace_id,item_id,parent_id,name,taken_at,approx,taken_day,kind,mime,size_bytes,width,height,duration_ms,lat,lon,screenshot,trashed_at,uploaded_at)
  select $1,item_id,parent_id,name,taken_at,approx,taken_day,kind,mime,size_bytes,width,height,duration_ms,lat,lat,screenshot,trashed_at,uploaded_at from json_populate_recordset(null::public.app_onedrive_photos,$2::json)`,[ws,JSON.stringify(P)]);
}
// library를 첫 쪽부터 끝까지 이어 받는다. 답 쪽 자체도 견준다.
async function walk(ask,extra){const pages=[];let cursor=null;for(let i=0;i<2000;i++){const r=await ask({action:'library',sync:false,...extra,...(cursor?{cursor}:{})});assert.equal(r.status,200);pages.push(r.body);cursor=r.body.next_cursor;if(!cursor)return pages;}assert.fail('pages do not end');}

test('onedrive index reads: same answers as the old path on real PostgreSQL, own workspace only, service_role only, apply/rollback',{timeout:400000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'onedrive-index-reads-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 // 기본 글자 차례를 언어 규칙(ICU)으로 둔다: 함수가 id를 글자 번호 차례로 줄 세우지 않으면 쪽 차례가 틀어져 잡힌다.
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,
  initdbFlags:['--encoding=UTF8','--locale=C','--locale-provider=icu','--icu-locale=en-US'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query(await read('supabase/migrations/20261026140000_diary_onedrive_db.sql'));
  await pool.query(await read('supabase/migrations/20261028010000_onedrive_photo_index.sql'));
  // 뒤 두 단계는 다른 표(app_profiles)도 고치므로, 색인 표를 바꾸는 문장만 파일 원문에서 그대로 떼어 쓴다.
  for(const [v,n] of [['20261028220000','photo_menu_index'],['20261030150000','photo_sort']]){
   const parts=(await read(`supabase/migrations/${v}_${n}.sql`)).match(/^(?:alter table public\.app_onedrive_|create (?:unique )?index app_onedrive_)[\s\S]*?;$/gm);
   assert.ok(parts?.length);await pool.query(parts.join('\n'));
   await pool.query('insert into supabase_migrations.schema_migrations(version,name) values($1,$2)',[v,n]);
  }
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const before=(await pool.query(snapshot)).rows;

  await t.test('approval plan, precheck, dry-run without change, apply, second apply refused',async()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,[]);assert.match(toDryRun(migration),/rollback;\s*$/);
   for(const r of (await pool.query(precheck)).rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9972');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9973')).ok,false);
  });

  // 판: 폴더 하나 보기·전체 보기 × 맨 위 줄 켜짐·꺼짐·없음 × 깊은 나무(64단 앞뒤).
  const worlds=[[1,{}],[2,{topOn:false}],[3,{topRow:false}],[4,{deep:70,folders:6}],[5,{folders:60,photos:500}],[6,{folders:3,photos:0}]];
  for(const [seed,opts] of worlds)for(const whole of [false,true])
   await t.test(`same answers: index ${seed}, ${whole?'whole drive':'one top folder'}`,async()=>{
    const w=world(seed,opts);await load(pool,WS_A,w,whole);
    // 남의 작업공간: 같은 폴더·같은 사진 id인데 모두 켜짐·다른 이름. 섞이면 장수·이름이 바로 달라진다.
    const other=world(seed,opts);for(const f of other.F)if(f.role!=='trash')f.enabled=true;for(const p of other.P){p.name='other-workspace';p.trashed_at=null;}
    other.P.push({...other.P[0],item_id:'ONLYOTHER',parent_id:TOP,name:'other-workspace'});await load(pool,WS_B,other,whole);
    const old=make(pool,{fns:false,old:true}),neu=make(pool,{fns:true});
    const same=async body=>{const [a,b]=await Promise.all([old.ask(body),neu.ask(body)]);assert.deepEqual(b,a,JSON.stringify(body));assert.ok(!/other-workspace|ONLYOTHER/.test(JSON.stringify(b)));return b.body;};
    const stars=w.P.filter((_,i)=>i%7===0).map(p=>p.item_id).slice(0,60);
    let photos=0;const byMonth={};
    for(const month of ['2024-02','2024-03','2025-12','2026-01','2026-02','2026-03','2026-09','2026-10','2026-11','2026-12','2023-01']){
     const r=await same({action:'photos',month});const n=Object.values(r.days).flat().length;photos+=n;if(n)byMonth[month]=n;
     for(const filter of ['all','video','shot'])await same({action:'days',month,filter,star_ids:stars});
     await same({action:'days',month,filter:'star',star_ids:stars});
    }
    for(const filter of ['all','video','shot'])await same({action:'months',filter,sync:false});
    await same({action:'months',filter:'star',star_ids:stars});
    const tree=await same({action:'folders-tree'});
    // 새 동작 photo-months = 그 달 photos가 주는 장수(옛 길·새 길 같음).
    const pm=(await neu.ask({action:'photo-months'})).body;assert.deepEqual((await make(pool,{fns:false}).ask({action:'photo-months'})).body,pm);
    for(const m of Object.keys(byMonth))assert.equal(pm.months[m],byMonth[m],m);
    assert.equal(pm.total,Object.values(pm.months).reduce((a,b)=>a+b,0));assert.ok(pm.total>=photos);
    // 최신순: 쪽 크기마다 처음부터 끝까지. 쪽마다 같고, 빠지거나 겹친 줄이 없다.
    const full=(await walk(neu.ask,{limit:200})).flatMap(p=>p.items.map(i=>i.id));
    for(const limit of [1,2,7,120]){
     const [a,b]=await Promise.all([walk(old.ask,{limit}),walk(neu.ask,{limit})]);assert.deepEqual(b,a,'limit '+limit);
     const seen=b.flatMap(p=>p.items.map(i=>i.id));assert.deepEqual(seen,full);assert.equal(new Set(seen).size,seen.length);
    }
    const months=(await neu.ask({action:'months',sync:false})).body;assert.equal(months.total,full.length);
    for(const filter of ['video','shot'])for(const limit of [2,120])assert.deepEqual(await walk(neu.ask,{limit,filter}),await walk(old.ask,{limit,filter}),filter);
    assert.deepEqual(await walk(neu.ask,{limit:7,filter:'star',star_ids:stars}),await walk(old.ask,{limit:7,filter:'star',star_ids:stars}));
    // 폴더 하나 보기: 꺼진 폴더도 열리고, 휴지통·이어지지 않는 폴더는 404(옛 길과 같음).
    const inTree=new Set([TOP,...tree.folders.map(f=>f.id)]);
    for(const folder_id of [TOP,...w.F.map(f=>f.item_id),'NOWHERE2','ABSENT']){
     const r=await neu.ask({action:'library',limit:7,folder_id,sync:false});assert.deepEqual(r,await old.ask({action:'library',limit:7,folder_id,sync:false}),folder_id);
     assert.equal(r.status,inTree.has(folder_id)?200:404,folder_id);
    }
    for(const sort of ['taken_asc','uploaded_desc','name_asc','size_desc','duration_desc'])for(const extra of [{},{folder_id:'OFF'},{filter:'video'}])
     assert.deepEqual(await walk(neu.ask,{limit:50,sort,...extra}),await walk(old.ask,{limit:50,sort,...extra}),sort);
    if(opts.deep){const ids=new Set(tree.folders.map(f=>f.id));assert.ok(ids.has('DEEP64')&&!ids.has('DEEP65'));
     const v=(await pool.query('select folder_id from public.app_onedrive_visible_folders($1,$2,$3)',[WS_A,TOP,whole])).rows.map(r=>r.folder_id);assert.deepEqual(new Set(v),inTree);}
   });

  await t.test('own workspace only: an unknown workspace gets nothing even with ids that exist elsewhere; the stranger sees only their rows',async()=>{
   await load(pool,WS_A,world(1),false);await load(pool,WS_B,{F:[{item_id:TOP,parent_id:null,enabled:true,role:null}],P:[]},false);
   const none='00000000-0000-4000-8000-00000000dead';
   for(const ws of [none,WS_B]){
    const rows=async sql=>(await pool.query(sql,[ws])).rowCount;
    assert.equal(await rows(`select * from public.app_onedrive_months($1,'${TOP}',true,'all',false)`),0);
    assert.equal(await rows(`select * from public.app_onedrive_month_rows($1,'${TOP}',false,'2026-10-01','all',false)`),0);
    assert.equal(await rows(`select * from public.app_onedrive_recent($1,'${TOP}',false,'all',null,null,null,100)`),0);
    assert.equal(await rows(`select * from public.app_onedrive_recent($1,'${TOP}',false,'all','${TOP}',null,null,100)`),0);
    assert.equal(await rows('select * from public.app_onedrive_folder_counts($1)'),0);
    assert.equal(await rows(`select * from public.app_onedrive_visible_folders($1,'${TOP}',false)`),1);
   }
   const s=make(pool,{fns:true,user:STRANGER});assert.deepEqual((await s.ask({action:'library',sync:false})).body.items,[]);
  });

  await t.test('service_role only: anon and authenticated refused; tables still closed; bad input refused',async()=>{
   const as=async(role,sql)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await c.query('set local role '+role);return await c.query(sql);}finally{await c.query('rollback');c.release();}};
   const calls=[`select * from public.app_onedrive_visible_folders('${WS_A}','${TOP}',true)`,`select * from public.app_onedrive_months('${WS_A}','${TOP}',true,'all',false)`,
    `select * from public.app_onedrive_month_rows('${WS_A}','${TOP}',true,'2026-10-01','all',false)`,`select * from public.app_onedrive_recent('${WS_A}','${TOP}',true,'all',null,null,null,5)`,`select * from public.app_onedrive_folder_counts('${WS_A}')`];
   for(const sql of calls){for(const role of ['anon','authenticated'])await assert.rejects(as(role,sql),{code:'42501'});await as('service_role',sql);}
   await assert.rejects(as('authenticated','select 1 from public.app_onedrive_photos'),{code:'42501'});
   for(const args of [`'none',null,null,null,5`,`'all',null,now(),null,5`,`'all',null,null,'x',5`,`'all',null,null,null,0`,`'all',null,null,null,1001`,`'all',null,null,null,null`])
    await assert.rejects(as('service_role',`select * from public.app_onedrive_recent('${WS_A}','${TOP}',true,${args})`),{code:'22023'});
   await assert.rejects(as('service_role',`select * from public.app_onedrive_month_rows('${WS_A}','${TOP}',true,'2026-10-02','all',false)`),{code:'22023'});
  });

  await t.test('large index (30,000 photos, 400 folders): only the needed rows leave the database, no whole-table read for a page',async()=>{
   const folders=Array.from({length:400},(_,i)=>({item_id:'g'+i,parent_id:i<20?TOP:'g'+(i%20),enabled:i<20||i%2===0,role:null}));
   await load(pool,WS_A,{F:[{item_id:TOP,parent_id:null,enabled:true,role:null},...folders],P:[]},false);
   await pool.query(`insert into public.app_onedrive_photos(workspace_id,item_id,parent_id,name,taken_at,taken_day,mime,size_bytes,width,height,uploaded_at)
    select $1,'p'||md5(g::text),'g'||(g%400),'IMG_'||g||'.jpg',s.t,(s.t at time zone 'Asia/Seoul')::date,'image/jpeg',3000000,4000,3000,s.t
      from generate_series(1,30000) g, lateral (select timestamptz '2026-12-20'-(g/3)*interval '6 hours' as t) s`,[WS_A]);
   await pool.query('analyze public.app_onedrive_photos');await pool.query('analyze public.app_onedrive_folders');
   const table=[];
   for(const [label,body,most] of [['library 120',{action:'library',limit:120,sync:false},121],['months',{action:'months',sync:false},90],['photo-months',{action:'photo-months'},90],
     ['photos',{action:'photos',month:'2026-10'},400],['days',{action:'days',month:'2026-10'},400],['folders-tree',{action:'folders-tree'},401+400],['library name_asc',{action:'library',sort:'name_asc',sync:false},401+17000]]){
    const o=make(pool,{fns:false,old:true}),n=make(pool,{fns:true});
    const t0=performance.now(),a=await o.ask(body),t1=performance.now(),b=await n.ask(body),t2=performance.now();
    if(a.status===200)assert.deepEqual(b,a,label);
    assert.equal(b.status,200);const got=n.admin.stat.rows-1;assert.ok(got<=most,`${label}: ${got} rows`);
    assert.ok(label.startsWith('folders-tree')||label.includes('name')||!n.admin.stat.tables.app_onedrive_folders,'no folder rows');
    table.push(`${label}: rows ${o.admin.stat.rows-1} -> ${got}, bytes ${o.admin.stat.bytes} -> ${n.admin.stat.bytes}, ms ${Math.round(t1-t0)} -> ${Math.round(t2-t1)}`);
   }
   t.diagnostic(table.join('\n'));
   // 같은 연결에서 열 번(묶어 둔 계획이 쓰일 수 있는 6번째 뒤 포함) 부르며 최신순 색인으로만 읽는다.
   const c=await pool.connect();
   try{
    const scans=async()=>{await c.query('select pg_stat_force_next_flush()');await c.query("set stats_fetch_consistency='none'");return (await c.query("select seq_scan::int s from pg_stat_user_tables where relid='public.app_onedrive_photos'::regclass")).rows[0].s;};
    const s0=await scans();let slow=0;
    for(let i=0;i<10;i++){const t0=performance.now();await c.query(`select * from public.app_onedrive_recent($1,$2,false,'all',null,$3,'pzz',121)`,[WS_A,TOP,new Date(Date.parse('2026-12-20T00:00:00Z')-i*300*86400e3).toISOString()]);slow=Math.max(slow,performance.now()-t0);}
    assert.equal(await scans()-s0,0);t.diagnostic('recent slowest of 10: '+Math.round(slow)+' ms');
   }finally{c.release();}
  });

  await t.test('rollback removes only the functions and one record; the handler keeps working; apply works again',async()=>{
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.equal((await pool.query('select count(*)::int n from pg_proc where proname=any($1)',[FNS])).rows[0].n,0);
   // 함수가 지워진 DB(PostgreSQL 42883): 새 서버 함수가 옛 길로 같은 답을 준다.
   await load(pool,WS_A,world(1),false);const n=make(pool,{fns:true}),o=make(pool,{fns:false});
   for(const body of [{action:'library',limit:7,sync:false},{action:'months',sync:false},{action:'photos',month:'2026-10'},{action:'folders-tree'}]){const r=await n.ask(body);assert.equal(r.status,200);assert.deepEqual(r,await o.ask(body));}
   const again=await run('apply','9974');assert.equal(again.ok,true,again.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

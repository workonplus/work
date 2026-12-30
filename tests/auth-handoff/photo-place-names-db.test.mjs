// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (가짜 좌표·가상구 이름).
// 사진 장소별 보기(20270125000000_photo_place_names, 이슈 #5455, 설계 docs/design/photo-more-features.md 4절):
// - 주인이고 운영자 기능 full_app이 켜진 작업공간만. 남·구성원·anon·service_role은 거절되고, 표에 직접 쓰는 길은 없다.
// - 하루 200칸·한 번 20칸은 서버가 센다(두 창이 함께 물어도 넘지 않음). 아는 칸은 다시 세지 않는다. 받은 지 30일이 지난 이름은 지우고 바꾼 이름은 남긴다.
// - 사진 위치 읽기: 켠 폴더·사진만·휴지통 빼고, 남의 작업공간 0, 쪽 이어 받기, 위치 없는 장수.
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
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270125000000',stem=version+'_photo_place_names',MEMBER='20000000-0000-4000-8000-000000000003';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const prerequisites=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  create table public.app_operator_features(workspace_id uuid not null,feature text not null,primary key(workspace_id,feature));
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from public,anon,authenticated,service_role;
  create or replace function private.app_workspace_has_feature(p_workspace uuid,p_feature text) returns boolean language sql stable security definer set search_path='' as
   $$ select exists(select 1 from public.app_operator_features f where f.workspace_id=p_workspace and f.feature=p_feature) $$;
  create or replace function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as
   $$ select m.workspace_id from public.app_workspace_members m where m.user_id=(select auth.uid()) and m.role='owner' $$;
  grant execute on function private.app_workspace_has_feature(uuid,text),private.app_my_owner_workspaces() to authenticated;
  insert into public.app_workspace_members values ('${WS_A}','${MEMBER}','viewer');
  insert into public.app_operator_features values ('${WS_A}','full_app'),('${WS_B}','calls');`;
const ALPHA='0123456789bcdefghjkmnpqrstuvwxyz';
const cell=n=>'wy'+[4,3,2,1,0].map(k=>ALPHA[Math.floor(n/32**k)%32]).join('');
const cells=(from,n)=>Array.from({length:n},(_,i)=>cell(from+i));

test('photo places: names cache, daily count, rename, photo points; owner with full_app only',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-place-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C','--locale-provider=icu','--icu-locale=en-US'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog(){},onError(){}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261026140000_diary_onedrive_db','20261028010000_onedrive_photo_index'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  for(const [v,n] of [['20261028220000','photo_menu_index'],['20261030150000','photo_sort']]){
   await pool.query((await read(`supabase/migrations/${v}_${n}.sql`)).match(/^(?:alter table public\.app_onedrive_|create (?:unique )?index app_onedrive_)[\s\S]*?;$/gm).join('\n'));
   await pool.query('insert into supabase_migrations.schema_migrations(version,name) values($1,$2)',[v,n]);
  }
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,sql,args=[])=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await c.query(sql,args);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const one=async(sql,args,sub=OWNER,role='authenticated')=>(await as(role,sub,sql,args)).rows[0].v;
  const names=(...a)=>one('select public.app_photo_place_names_read() v',[],...a);
  const take=(list,...a)=>one('select public.app_photo_place_names_take($1) v',[list],...a);
  const put=(list,...a)=>one('select public.app_photo_place_names_put($1::jsonb) v',[JSON.stringify(list)],...a);
  const rename=(c,n,...a)=>one('select public.app_photo_place_rename($1,$2) v',[c,n],...a);
  const points=(all=false,after=null,limit=5000,...a)=>one('select public.app_photo_place_points($1,$2,$3) v',[all,after,limit],...a);

  await t.test('guard, plan, dry-run without change, apply, second apply refused, summary has three lines',async()=>{
   const c=await pool.connect();try{await assert.rejects(c.query(migration),/PHOTO_PLACE_NAMES_PREREQUISITE_CHANGED/);await c.query('rollback');}finally{c.release();}
   await pool.query(await read('supabase/migrations/20261223170000_onedrive_index_reads.sql'));
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});assert.equal(plan.flow,'full');
   const before=(await pool.query(snapshot)).rows;
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','2');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','3');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','4')).ok,false);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before,'rollback leaves nothing behind');
   assert.equal((await run('apply','5')).ok,true);
   assert.equal(summary.trim().split('\n').length,3);
  });
  await t.test('only the owner of a full_app workspace: stranger, member, anon and service_role are refused; no direct writes',async()=>{
   const calls=['public.app_photo_place_names_read()',`public.app_photo_place_names_take(array['${cell(1)}'])`,`public.app_photo_place_names_put('[["${cell(1)}","가상동"]]')`,`public.app_photo_place_rename('${cell(1)}','내 이름')`,'public.app_photo_place_points(false,null,10)'];
   for(const f of calls){
    for(const who of [STRANGER,MEMBER,'']) await assert.rejects(as('authenticated',who,'select '+f),{code:'42501',message:'PHOTO_PLACES_OFF'},f);
    await assert.rejects(as('anon','','select '+f),{code:'42501'},f);await assert.rejects(as('service_role',OWNER,'select '+f),{code:'42501'},f);
   }
   await assert.rejects(as('authenticated',OWNER,'select private.app_photo_place_workspace()'),{code:'42501'});
   for(const sql of [`insert into public.app_photo_place_names(workspace_id,cell,custom_name) values ('${WS_A}','${cell(1)}','x')`,'update public.app_photo_place_usage set cells=0','delete from public.app_photo_place_usage','delete from public.app_photo_place_names'])
    await assert.rejects(as('authenticated',OWNER,sql),{code:'42501'},sql);
   assert.equal(Number((await pool.query('select count(*) n from public.app_photo_place_names')).rows[0].n),0);
  });
  await t.test('names: ask once, empty answers are remembered, known cells are not asked or counted again',async()=>{
   assert.deepEqual(await names(),{names:[],left:200});
   const list=cells(10,3),got=await take([list[2],list[0],list[1],list[0]]);
   assert.deepEqual(got,{cells:[list[2],list[0],list[1]],left:197},'order kept, repeats dropped');
   assert.equal(await put([[list[0],' 가상시 가짜구 '],[list[1],'']]),2);
   assert.deepEqual(await take(list),{cells:[list[2]],left:196});
   assert.deepEqual((await names()).names,[[list[0],'가상시 가짜구',null],[list[1],'',null]]);
   for(const bad of [[],cells(0,21),['short'],['wyaaaaa'],[null]])await assert.rejects(take(bad),{code:'22023'},JSON.stringify(bad));
   for(const bad of [{},[['wy','x']],[[cell(1),1]],[[cell(1)]],[[cell(1),'가'.repeat(81)]],cells(0,21).map(c=>[c,'x'])])await assert.rejects(put(bad),{code:'22023'},JSON.stringify(bad).slice(0,60));
  });
  await t.test('200 a day, counted by the server even for two windows at once; a new day starts over',async()=>{
   await pool.query('update public.app_photo_place_usage set cells=170');
   const both=await Promise.all([take(cells(1000,20)),take(cells(2000,20))]);
   assert.equal(both[0].cells.length+both[1].cells.length,30);assert.equal(Math.min(both[0].left,both[1].left),0);
   assert.deepEqual(await take([cell(3000)]),{cells:[],left:0});assert.equal((await names()).left,0);
   await pool.query('update public.app_photo_place_usage set day=day-1');
   assert.equal((await take([cell(3000)])).left,199);
   await pool.query('update public.app_photo_place_usage set day=day-9 where cells=200');await take([cell(3001)]);
   assert.equal(Number((await pool.query('select count(*) n from public.app_photo_place_usage')).rows[0].n),1,'old counts are cleared');
  });
  await t.test('a renamed place wins, survives the 30 day limit and goes back to the automatic name when cleared',async()=>{
   const [a,b]=cells(10,2);
   const seen=async who=>Number((await as('authenticated',who,'select count(*) n from public.app_photo_place_names')).rows[0].n);
   assert.ok(await seen(OWNER)>0);assert.equal(await seen(STRANGER),0);assert.equal(await seen(MEMBER),0);
   assert.equal(await rename(a,'  우리 텃밭 '),'우리 텃밭');assert.equal(await rename(cell(77),'이름만'),'이름만');
   await assert.rejects(rename(a,'가'.repeat(61)),{code:'22023'});await assert.rejects(rename(a,'줄\n바꿈'),{code:'22023'});await assert.rejects(rename('nope','x'),{code:'22023'});
   await pool.query("update public.app_photo_place_names set fetched_at=now()-interval '29 days' where fetched_at is not null");
   assert.equal((await names()).names.length,3);
   await pool.query("update public.app_photo_place_names set fetched_at=now()-interval '31 days' where fetched_at is not null");
   assert.deepEqual((await take([b])).cells,[b],'an old name may be asked again');
   assert.deepEqual((await names()).names,[[a,null,'우리 텃밭'],[cell(77),null,'이름만']]);
   assert.equal(Number((await pool.query('select count(*) n from public.app_photo_place_names where auto_name is not null')).rows[0].n),0,'old fetched names are gone');
   await put([[a,'가상시']]);assert.equal(await rename(a,''),null);assert.equal(await rename(cell(77),null),null);
   assert.deepEqual((await names()).names,[[a,'가상시',null]]);
  });
  await t.test('photo points: shown folders, photos only, no trash, own workspace; pages join; photos without a place are counted',async()=>{
   assert.deepEqual(await points(),{on:false,none:0,next:null,rows:[]});
   const load=async(ws,top,path,extra)=>{
    await pool.query("insert into public.app_onedrive_connections(workspace_id,refresh_token,scope,folder_id,folder_name,folder_path) values ($1,'synthetic-refresh-0001','files.readwrite user.read',$2,'가짜 맨 위',$3)",[ws,top,path]);
    await pool.query("insert into public.app_onedrive_folders(workspace_id,item_id,parent_id,name,enabled,role) values ($1,'ON',$2,'ON',true,null),($1,'OFF',$2,'OFF',false,null)",[ws,top]);
    for(const [id,parent,lat,lon,kind='photo',trashed=null] of extra)await pool.query("insert into public.app_onedrive_photos(workspace_id,item_id,parent_id,name,taken_at,approx,taken_day,kind,size_bytes,width,height,lat,lon,trashed_at) values ($1,$2,$3,$2||'.jpg','2026-12-01T15:00:00.123Z',false,'2026-12-02',$6,1000,40,30,$4,$5,$7)",[ws,id,parent,lat,lon,kind,trashed]);
   };
   await load(WS_A,'TOP','/drive/root:/가짜',[['a1','ON',10.1234567,20.5],['B2','TOP',-10,-20],['c3','ON',null,null],['d4','ON',0,0],['off','OFF',10,20],['vid','ON',10,20,'video'],['gone','ON',10,20,'photo','2026-12-05T00:00:00Z'],['e5','ON',1,2]]);
   await load(WS_B,'TOP','/drive/root:/가짜',[['other','ON',10,20]]);
   const all=await points();
   assert.deepEqual([all.on,all.none,all.next],[true,2,null]);
   assert.deepEqual(all.rows.map(r=>r[0]).sort(),['B2','a1','e5']);
   assert.deepEqual(all.rows.find(r=>r[0]==='a1'),['a1','a1.jpg',Date.parse('2026-12-01T15:00:00.123Z'),'2026-12-02',10.12346,20.5,1000,40,30,false]);
   const seen=[];let after=null,first=true;for(let i=0;i<9;i++){const p=await points(true,after,2);seen.push(...p.rows);assert.equal(p.none,first?2:null);first=false;after=p.next;if(!after)break;}
   assert.deepEqual(seen.map(r=>r[0]).sort(),['B2','a1','c3','d4','e5']);
   assert.deepEqual(seen.filter(r=>r[4]===null).map(r=>[r[0],r[5]]).sort(),[['c3',null],['d4',null]]);
   await assert.rejects(points(false,null,5001),{code:'22023'});await assert.rejects(points(null),{code:'22023'});
   await assert.rejects(points(false,null,10,STRANGER),{code:'42501'},'a workspace without full_app gets nothing');
   assert.equal((await pool.query("select has_table_privilege('authenticated','public.app_onedrive_photos','select') v")).rows[0].v,false,'the index table stays closed');
  });
  await t.test('rollback stops while a renamed place is saved',async()=>{
   await rename(cell(5),'내 이름');
   const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/renamed places saved/);await c.query('rollback');}finally{c.release();}
   assert.ok((await names()).names.some(n=>n[2]==='내 이름'));
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

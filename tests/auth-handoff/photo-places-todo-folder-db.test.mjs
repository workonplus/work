// Fresh local PostgreSQL only. No Supabase, OneDrive or production credentials. All data synthetic (가짜 좌표·가짜 번호).
// PC 도우미의 시험 차례가 폴더 하나의 할 일만 받기(20270220000000_photo_places_todo_folder, 이슈 5619, 설계 docs/design/photo-location.md 5절):
// - 그 이름의 보이는 폴더 바로 아래 사진만, 지울 줄도 함께. 다른 줄은 빌리지도 표시하지도 않는다(줄 전체가 그대로).
// - 앞 모양(기기, 개수)은 그대로 동작한다. 문지기·실행 권한도 같다.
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
const version='20270220000000',stem=version+'_photo_places_todo_folder',MEMBER='20000000-0000-4000-8000-000000000003';
const PC1='30000000-0000-4000-8000-000000000001',PC2='30000000-0000-4000-8000-000000000002';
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


test('photo places to-do for one folder; the older form unchanged; owner with full_app only',{timeout:280000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-user-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  await pool.query(await read('supabase/migrations/20261223170000_onedrive_index_reads.sql'));
  for(const f of ['20270125000000_photo_place_names','20270218000000_photo_user_places'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,sql,args=[])=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await c.query(sql,args);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const one=async(sql,args,sub=OWNER)=>(await as('authenticated',sub,sql,args)).rows[0].v;
  const put=rows=>one('select public.app_photo_user_places_put($1::jsonb) v',[JSON.stringify(rows)]);
  const old=(pc=PC1,n=20)=>one('select public.app_photo_user_places_todo($1,$2) v',[pc,n]);
  const todo=(folder,pc=PC1,n=20)=>one('select public.app_photo_user_places_todo_folder($1,$2,$3) v',[pc,n,folder]);
  const report=(rows,pc=PC1)=>one('select public.app_photo_user_places_report($1,$2::jsonb) v',[pc,JSON.stringify(rows)]);
  const ids=list=>list.rows.map(r=>r[0]);
  const saved=async where=>(await pool.query(`select * from public.app_photo_user_places where ${where} order by item_id`)).rows;
  const bad={code:'22023',message:'PHOTO_PLACES_BAD_INPUT'};
  const real=Array.from({length:60},(_,i)=>'real'+String(i).padStart(2,'0'));
  await pool.query("insert into public.app_onedrive_connections(workspace_id,refresh_token,scope,folder_id,folder_name,folder_path) values ($1,'synthetic-refresh-0001','files.readwrite user.read','TOP','가짜 맨 위','/drive/root:/가짜 맨 위')",[WS_A]);
  await pool.query("insert into public.app_onedrive_folders(workspace_id,item_id,parent_id,name,enabled) values ($1,'F1','TOP','진짜',true),($1,'T1','TOP','시험 칸',true),($1,'T2','T1','속 폴더',true),($1,'OFF','TOP','끈 폴더',false),($1,'T3','OFF','시험 칸',true)",[WS_A]);
  const photo=(id,parent)=>pool.query("insert into public.app_onedrive_photos(workspace_id,item_id,parent_id,name,taken_at,approx,taken_day,kind,size_bytes,width,height,sha1) values ($1,$2,$3,$2||'.jpg','2026-12-01T15:00:00Z',false,'2026-12-02','photo',1000,40,30,repeat('a',40))",[WS_A,id,parent]);
  for(const id of real)await photo(id,'F1');
  for(const [id,parent] of [['t1','T1'],['t2','T1'],['t3','T1'],['deep','T2'],['off','T3']])await photo(id,parent);

  await t.test('plan, dry-run without change, apply, second apply refused, rollback leaves nothing',async()=>{
   await put(real.map(id=>[id,1,2]));
   assert.equal(prepareMigration({mode:'apply',version,runId:'1',root}).flow,'full');
   const before=(await pool.query(snapshot)).rows,data=await saved('true');
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','2');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','3');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','4')).ok,false);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before,'rollback leaves nothing behind');
   const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/ROLLBACK_BLOCKED/);await c.query('rollback');}finally{c.release();}
   assert.equal((await run('apply','5')).ok,true);assert.deepEqual(await saved('true'),data);
   assert.equal(summary.trim().split('\n').length,3);
  });
  await t.test('behind sixty real photos the folder comes at once and no other row is borrowed or marked',async()=>{
   await put([['t1',3,4],['t2',3,4],['t3',3,4],['deep',3,4],['off',3,4]]);
   const before=await saved("item_id not in ('t1','t2','t3')");
   const got=await todo('시험 칸');
   assert.deepEqual(ids(got),['t1','t2','t3'],'directly in the folder, not deeper, not in a folder that is off');
   assert.deepEqual([got.on,got.root,got.rows[0][4]],[true,'/가짜 맨 위',['시험 칸']]);
   assert.deepEqual(await saved("item_id not in ('t1','t2','t3')"),before);
   assert.ok((await saved("item_id in ('t1','t2','t3')")).every(r=>r.taken_by===PC1&&r.file_lat===3));
   assert.deepEqual(ids(await todo('시험 칸',PC2)),[],'lent to one PC at a time');
   assert.deepEqual(ids(await todo('시험 칸',PC1,2)),['t1','t2']);
   assert.deepEqual(ids(await todo('없는 폴더')),[]);assert.deepEqual(ids(await todo('시험_칸')),[]);assert.deepEqual(ids(await todo('시험%')),[],'a name, not a pattern');
  });
  await t.test('a removal in the folder comes at once too, still without touching the others',async()=>{
   assert.equal(await report(got3(await todo('시험 칸'))),3);
   const before=await saved("item_id not in ('t1','t2','t3')");
   await put([['t1',null,null],['t2',null,null]]);
   const back=await todo('시험 칸');
   assert.deepEqual(back.rows.map(r=>[r[0],r[2],r[3]]),[['t1',null,null],['t2',null,null]]);
   assert.equal(await report(got3(back)),2);
   assert.deepEqual(await saved("item_id not in ('t1','t2','t3')"),before);
  });
  await t.test('the older form and null give everything, same rows in the same order',async()=>{
   const first=await old(PC1,5);assert.deepEqual(ids(first),real.slice(0,5));
   assert.deepEqual(await todo(null,PC1,5),first);
   assert.deepEqual(ids(await old(PC2,20)),real.slice(5,25));
   for(const v of [[null,5],[PC1,0],[PC1,21],[PC1,null]])await assert.rejects(old(...v),bad);
  });
  await t.test('folder value is checked; only the owner of a full_app workspace may ask',async()=>{
   for(const v of ['','가/나','가\\나','..\\x','가\n나','x'.repeat(256)])await assert.rejects(todo(v),bad,JSON.stringify(v).slice(0,20));
   assert.deepEqual(ids(await todo('x'.repeat(255))),[]);
   for(const v of [[null,5],[PC1,21]])await assert.rejects(todo('시험 칸',...v),bad);
   for(const f of [`public.app_photo_user_places_todo('${PC1}',5)`,`public.app_photo_user_places_todo_folder('${PC1}',5,'시험 칸')`,`public.app_photo_user_places_todo_folder('${PC1}',5,null)`]){
    for(const who of [STRANGER,MEMBER,''])await assert.rejects(as('authenticated',who,'select '+f),{code:'42501',message:'PHOTO_PLACES_OFF'},f);
    await assert.rejects(as('anon','','select '+f),{code:'42501'},f);await assert.rejects(as('service_role',OWNER,'select '+f),{code:'42501'},f);
   }
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});
const got3=list=>list.rows.map(r=>[r[0],r[1],'done',null]);

// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜사람1·합성 숫자값).
// PHOTO-사람 ③-0(20261224230000_photo_people_list, 설계 docs/design/photo-people-screen.md 3절): 목록 읽기 함수와 대표 얼굴 칸.
// - 장수는 사진으로 센다(한 사진에 같은 얼굴 둘 = 1장). 물어볼 장수는 '그 사람 아님'이 있는 얼굴을 뺀다. 묶음은 사진 3장부터, 숨긴 것 뺌, 많은 순 100개.
// - 대표 얼굴: 고른 것 → 사용자가 맞다고 한 것 → 점수 높은 것. 고른 얼굴이 다른 사람에게 갔거나 지워지면 저절로 다음 것.
// - 숫자값은 답에 없다. 주인만(남은 빈 목록), anon·service_role 실행 거절, 얼굴 1만 개에도 빠르다.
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
const version='20261224230000',stem=version+'_photo_people_list';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const VEC='\\x'+'01'.repeat(128);
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  create table if not exists public.app_operator_features(workspace_id uuid not null,feature text not null,primary key(workspace_id,feature));
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from public,anon,authenticated,service_role;
  create or replace function private.app_workspace_has_feature(p_workspace uuid,p_feature text) returns boolean language sql stable security definer set search_path='' as
   $$ select exists(select 1 from public.app_operator_features f where f.workspace_id=p_workspace and f.feature=p_feature) $$;
  create or replace function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as
   $$ select m.workspace_id from public.app_workspace_members m where m.user_id=(select auth.uid()) and m.role='owner' $$;
  grant execute on function private.app_workspace_has_feature(uuid,text),private.app_my_owner_workspaces() to authenticated;`;


test('photo people list: counts by photo, cover choice, groups, owner only, quick',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-list-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  const first=await read('supabase/migrations/20261212040000_photo_people.sql');await pool.query(first.slice(first.indexOf('create table public.app_photo_people ('),first.indexOf('-- 사후 확인: 새 표 3개')));
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261212040000','photo_people')");
  await pool.query(`insert into public.app_operator_features(workspace_id,feature) values ('${WS_A}','photo_people'),('${WS_B}','photo_people')`);
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,sql,args)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await c.query(sql,args);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const owner=(sql,args)=>as('authenticated',OWNER,sql,args),list=async(sub=OWNER)=>(await as('authenticated',sub,'select public.app_photo_people_list() v'))[0].v;
  const person=async nm=>(await owner('insert into public.app_photo_people(workspace_id,name) values ($1,$2) returning id',[WS_A,nm]))[0].id,group=async()=>(await owner('insert into public.app_photo_clusters(workspace_id) values ($1) returning id',[WS_A]))[0].id;
  const face=async(key,no,state,f={})=>(await owner(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,quality,state,person_id,cluster_id,cand_person_id) values ($1,'phone',$2,$3,$4::smallint[],$5::bytea,'mfn:1',$6,$7,$8,$9,$10) returning id`,
   [WS_A,'ms:'+key,no,f.b??'{100,200,300,400}',state==='ignored'?null:VEC,f.q??0.5,state,f.p??null,f.g??null,f.k??null]))[0].id;

  await t.test('stops before keep-faces; dry-run changes nothing; apply passes; rollback returns',async()=>{
   assert.equal((await run('dry-run','9961')).ok,false);
   await pool.query(await read('supabase/migrations/20261224210000_photo_people_keep_faces.sql'));const before=(await pool.query(snapshot)).rows;
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9962');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9963');assert.equal(apply.ok,true,apply.summary);for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);assert.equal((await run('apply','9964')).ok,true);
  });
  await t.test('empty workspace gives an empty list',async()=>assert.deepEqual(await list(),{people:[],groups:[],more:0}));
  let a,b,c,best,chosen;
  await t.test('photos not faces, asks without nots, order, cover',async()=>{
   a=await person('가짜사람1');b=await person('가짜사람2');c=await person('가짜사람3');
   best=await face(1,0,'auto',{p:a,q:0.9});await face(1,1,'auto',{p:a,q:0.2});chosen=await face(2,0,'me',{p:a,q:0.3,b:'{1,2,3,4}'});
   for(const k of [3,4,5])await face(k,0,'auto',{p:b,q:k/10});
   const ask=await face(6,0,'pending',{k:a}),no=await face(7,0,'pending',{k:a});await owner('insert into public.app_photo_face_nots(workspace_id,face_id,person_id) values ($1,$2,$3)',[WS_A,no,a]);await face(8,0,'pending');await face(9,0,'ignored');
   const v=await list();
   assert.deepEqual(v.people.map(p=>[p.name,p.photos,p.asks]),[['가짜사람2',3,0],['가짜사람1',2,1],['가짜사람3',0,0]]);
   assert.deepEqual(v.people[1].cover,{id:chosen,s:'phone',k:'ms:2',b:[1,2,3,4]},'맞다고 한 얼굴이 점수보다 먼저');assert.equal(v.people[0].cover.k,'ms:5');assert.equal(v.people[2].cover,null);
   await owner('update public.app_photo_people set cover_face_id=$1 where id=$2',[best,a]);assert.equal((await list()).people[1].cover.id,best);
   await owner("update public.app_photo_faces set person_id=$1 where id=$2",[b,best]);assert.equal((await list()).people.find(p=>p.id===a).cover.id,chosen,'다른 사람에게 간 얼굴은 대표가 아니다');
   await owner('delete from public.app_photo_faces where id=$1',[best]);assert.equal((await pool.query('select cover_face_id from public.app_photo_people where id=$1',[a])).rows[0].cover_face_id,null);
   await owner('update public.app_photo_people set cover_face_id=$1 where id=$2',[chosen,a]);await owner('delete from public.app_photo_people where id=$1',[a]);assert.equal((await list()).people.length,2,'대표 얼굴이 있는 사람도 지워진다');assert.ok(ask);
  });
  await t.test('groups: 3+ photos, hidden left out, four best faces, big ones first, 100 at most',async()=>{
   const small=await group(),same=await group(),big=await group(),mid=await group();
   for(const k of [20,21])await face(k,0,'cluster',{g:small});
   await face(22,0,'cluster',{g:same});await face(22,1,'cluster',{g:same});await face(22,2,'cluster',{g:same}); // 한 사진에 셋 = 1장
   for(let k=30;k<36;k++)await face(k,0,'cluster',{g:big,q:(k-30)/10});for(let k=40;k<43;k++)await face(k,0,'cluster',{g:mid});
   let v=await list();assert.deepEqual(v.groups.map(g=>[g.id,g.photos,g.faces.length]),[[big,6,4],[mid,3,3]]);assert.deepEqual(v.groups[0].faces.map(f=>f.k),['ms:35','ms:34','ms:33','ms:32']);
   await owner('update public.app_photo_clusters set hidden_at=now() where id=$1',[big]);assert.deepEqual((await list()).groups.map(g=>g.id),[mid]);
   assert.doesNotMatch(JSON.stringify(v),/embedding|model|mfn/);
  });
  await t.test('owner only: a stranger gets an empty list, anon and service_role are refused, no pointing at another workspace face',async()=>{
   assert.deepEqual(await list(STRANGER),{people:[],groups:[],more:0});
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'','select public.app_photo_people_list()'),{code:'42501'});
   const theirs=(await as('authenticated',STRANGER,'insert into public.app_photo_people(workspace_id,name) values ($1,$2) returning id',[WS_B,'가짜사람9']))[0].id;
   await assert.rejects(as('authenticated',STRANGER,'update public.app_photo_people set cover_face_id=$1 where id=$2',[chosen??best,theirs]),{code:'23503'});
   assert.deepEqual((await list(STRANGER)).people.map(p=>p.name),['가짜사람9']);assert.ok(!(await list()).people.some(p=>p.id===theirs));
  });
  await t.test('10,000 faces, 40 people, 130 groups: small answer, quick',async()=>{
   await pool.query('delete from public.app_photo_faces;delete from public.app_photo_people;delete from public.app_photo_clusters');
   await pool.query(`insert into public.app_photo_people(id,workspace_id,name) select ('a0000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,$1,'가짜'||i from generate_series(1,40) i`,[WS_A]);
   await pool.query(`insert into public.app_photo_clusters(id,workspace_id) select ('b0000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,$1 from generate_series(1,130) i`,[WS_A]);
   await pool.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,quality,state,person_id,cluster_id) select $1,'phone','ms:'||i,0,'{1,1,9,9}',$2::bytea,'mfn:1',random(),case when i<=8000 then 'auto' else 'cluster' end,
     case when i<=8000 then ('a0000000-0000-4000-8000-'||lpad((i%40+1)::text,12,'0'))::uuid end,case when i>8000 then ('b0000000-0000-4000-8000-'||lpad((i%130+1)::text,12,'0'))::uuid end from generate_series(1,10000) i`,[WS_A,VEC]);
   const t0=Date.now(),v=await list(),ms=Date.now()-t0,kb=Math.round(JSON.stringify(v).length/1024);t.diagnostic(`목록 ${ms}ms · ${kb}KB`);
   assert.equal(v.people.length,40);assert.ok(v.people.every(p=>p.photos===200));assert.equal(v.groups.length,100);assert.equal(v.more,30);assert.ok(ms<2000&&kb<80);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

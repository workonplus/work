// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜사람1·합성 숫자값).
// PHOTO-사람 ②-3(20261224220000_photo_people_merge_clash, 설계 docs/design/photo-people-db-fix.md 2-3절):
// - 합친 뒤 "그 사람 맞나요?"이면서 '그 사람 아님'인 얼굴이 하나도 없다. '아님'은 남고 얼굴은 자리 없는 얼굴이 된다.
// - 얼굴 하나가 가질 수 있는 모든 모양 72가지(놓인 자리 × '아님' 조합)에서 합치기 → 되돌리기 = 처음 그대로.
// - 그사이 폰이 묶었거나 사용자가 정한 얼굴은 되돌리기가 건드리지 않는다. 권한·함수 모양은 앞 판 그대로, 되돌리면 앞 판 그대로.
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
import {fixture,OWNER,STRANGER,WS_A} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261224220000',stem=version+'_photo_people_merge_clash',base='20261224210000_photo_people_keep_faces';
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

test('photo people merge clash: no asked face keeps a not for the same person, every shape round-trips',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-clash-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  const first=await read('supabase/migrations/20261212040000_photo_people.sql');await pool.query(first.slice(first.indexOf('create table public.app_photo_people ('),first.indexOf('-- 사후 확인: 새 표 3개')));
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261212040000','photo_people')");
  await pool.query(`insert into public.app_operator_features(workspace_id,feature) values ('${WS_A}','photo_people')`);
  const [precheck,postcheck,snapshot,rollbackSQL,baseRollback]=await Promise.all([...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql'].map(k=>read('docs/'+stem+'.'+k)),read('docs/'+base+'.rollback.sql')]);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const owner=async(sql,args)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await c.query('set local role authenticated');const r=await c.query(sql,args);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const person=async nm=>(await owner('insert into public.app_photo_people(workspace_id,name) values ($1,$2) returning id',[WS_A,nm]))[0].id;
  let n=0;const face=async(state,f={})=>(await owner(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,state,person_id,cluster_id,cand_person_id) values ($1,'phone',$2,0,'{1,1,9,9}',$3::bytea,'mfn:1',$4,$5,$6,$7) returning id`,
   [WS_A,'ms:'+(++n),state==='ignored'?null:VEC,state,f.p??null,f.g??null,f.k??null]))[0].id;
  const not=(f,p)=>owner('insert into public.app_photo_face_nots(workspace_id,face_id,person_id) values ($1,$2,$3)',[WS_A,f,p]);
  const all=async()=>[(await pool.query('select id,name from public.app_photo_people order by id')).rows,(await pool.query("select id,state,person_id,cluster_id,cand_person_id,encode(embedding,'hex') e from public.app_photo_faces order by id")).rows,(await pool.query('select face_id,person_id from public.app_photo_face_nots order by 1,2')).rows];
  const merge=async(a,b)=>(await owner('select public.app_photo_people_merge($1,$2) u',[a,b]))[0].u,unmerge=u=>owner('select public.app_photo_people_unmerge($1)',[JSON.stringify(u)]);
  // 얼굴 하나가 가질 수 있는 모든 모양: 놓인 자리 12가지 × 세 사람에게 '아님' 8가지. 이미 그 사람에 든 얼굴의 '그 사람 아님'은 뺀다
  // (화면이 그 사람으로 정할 때 지우는 짝 — 있으면 합치기가 지우고 되돌리기도 되살리지 않는다).
  const scene=async()=>{
   await pool.query('delete from public.app_photo_faces;delete from public.app_photo_people;delete from public.app_photo_clusters');
   const s={a:await person('가짜사람1'),b:await person('가짜사람2'),c:await person('가짜사람3'),faces:[]};s.g=(await owner('insert into public.app_photo_clusters(workspace_id) values ($1) returning id',[WS_A]))[0].id;
   const places=[...[s.a,s.b,s.c].flatMap(p=>[['auto',{p}],['me',{p}],['pending',{k:p}]]),['pending',{}],['cluster',{}],['cluster',{g:s.g}]];assert.equal(places.length,12);
   for(const [state,f] of places)for(let m=0;m<8;m++){if([s.a,s.b,s.c].some((p,i)=>m>>i&1&&p===f.p))continue;const id=await face(state,f);[s.a,s.b,s.c].filter((_,i)=>m>>i&1).forEach(p=>s.faces.push([id,p]));}
   for(const [id,p] of s.faces)await not(id,p);
   return s;};

  await t.test('precheck stops before the first step is applied; then dry-run changes nothing and apply passes',async()=>{
   assert.equal((await run('dry-run','9971')).ok,false);
   await pool.query(await read('supabase/migrations/'+base+'.sql'));const before=(await pool.query(snapshot)).rows;
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   const s=await scene();await merge(s.a,s.b);assert.ok((await pool.query('select 1 from public.app_photo_faces f join public.app_photo_face_nots x on x.face_id=f.id and x.person_id=f.cand_person_id and x.person_id=$1',[s.b])).rowCount>0,'앞 판에서는 엇갈린 얼굴이 생긴다(고치는 까닭)');
   const dry=await run('dry-run','9972');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9973');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.equal((await run('apply','9974')).ok,true);
  });
  await t.test('all 72 face shapes: merge leaves no clash with the kept person, loses no face, undo is exact (both directions)',async()=>{
   const s=await scene(),was=await all();assert.equal(was[1].length,72);
   for(const [from,to] of [[s.a,s.b],[s.b,s.a]]){
    const u=await merge(from,to),now=await all();
    const bad=(await pool.query('select f.state from public.app_photo_faces f join public.app_photo_face_nots x on x.face_id=f.id and x.person_id=$1 where $1 in (f.cand_person_id,f.person_id)',[to])).rows;
    assert.deepEqual(bad,[]);assert.equal(now[1].length,72);
    // 묻던 얼굴 중 두 사람 누구에게도 '아님'이 없던 것만 계속 묻는다. '아님'이 있던 얼굴은 짝이 남는다.
    const no=new Set(was[2].filter(r=>[from,to].includes(r.person_id)).map(r=>r.face_id));
    for(const f of was[1].filter(f=>[from,to].includes(f.cand_person_id))){const g=now[1].find(x=>x.id===f.id);assert.equal(g.state,'pending');assert.equal(g.cand_person_id,no.has(f.id)?null:to);
     assert.equal(now[2].some(r=>r.face_id===f.id&&r.person_id===to),no.has(f.id));}
    await unmerge(u);assert.deepEqual(await all(),was);
   }
  });
  await t.test('undo does not touch a freed face that already has a place, and accepts the older undo value',async()=>{
   const s=await scene();await pool.query('delete from public.app_photo_faces');
   const ask=await face('pending',{k:s.b}),grouped=await face('pending',{k:s.a}),chosen=await face('pending',{k:s.b});await not(ask,s.a);await not(grouped,s.b);await not(chosen,s.a);
   const u=await merge(s.a,s.b);assert.deepEqual(u.free_from,[grouped]);assert.deepEqual([...u.free_to].sort(),[ask,chosen].sort());
   await owner("update public.app_photo_faces set state='cluster',cluster_id=$1 where id=$2",[s.g,grouped]);await owner("update public.app_photo_faces set state='me',person_id=$1 where id=$2",[s.c,chosen]);
   await unmerge(u);const now=Object.fromEntries((await all())[1].map(f=>[f.id,f]));
   assert.equal(now[ask].cand_person_id,s.b);assert.equal(now[grouped].cluster_id,s.g);assert.equal(now[grouped].cand_person_id,null);assert.equal(now[chosen].person_id,s.c);
   const older=await merge(s.a,s.c);delete older.free_from;delete older.free_to;await unmerge(older);assert.equal((await all())[0].length,3);
  });
  await t.test('rollbacks refuse the wrong order and return to the first version',async()=>{
   const c=await pool.connect();try{await assert.rejects(c.query(baseRollback),/roll back 20261224220000 first/);await c.query('rollback');}finally{c.release();}
   await pool.query(rollbackSQL);await pool.query(baseRollback);assert.equal((await pool.query("select to_regclass('public.app_photo_face_nots') t")).rows[0].t,null);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

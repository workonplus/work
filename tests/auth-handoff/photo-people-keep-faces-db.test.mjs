// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜사람1·합성 숫자값).
// PHOTO-사람 ②-2(20261224210000_photo_people_keep_faces, 설계 docs/design/photo-people-db-fix.md):
// - 사람을 삭제하면 그 사람 얼굴만 지워지고 묻는 중·'이 사람 아님'·묶음 얼굴은 남는다. 묶음을 지워도 얼굴은 남는다.
// - '아님'은 사람마다 남는다. 합치기 → 되돌리기 = 처음 그대로. 합치는 사이 폰이 넣은 얼굴은 지워지지 않고 거절된다.
// - 옛 rejected 줄 옮기기: 0줄·여러 줄 모두 통과, 수가 어긋나면 전체 취소. 되돌리기는 얼굴 줄을 지우지 않는다.
// - 새 표는 주인만, 넣기는 photo_people 허용까지, anon·service_role 없음, 남의 작업공간 0. 얼굴 표들은 AI 연결·백업·공유·화면 밖 길에 이름이 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir} from 'node:fs/promises';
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
const version='20261224210000',name='photo_people_keep_faces',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const VEC='\\x'+'01'.repeat(128);
const TABLES=['app_photo_people','app_photo_clusters','app_photo_faces','app_photo_face_nots'];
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

test('photo people keep faces: plan, move rejected rows, delete keeps other faces, merge round trip, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-keep-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  // 앞 단계(20261212040000)의 표 부분을 파일 원문 그대로 만든다. 운영자 키 목록 쪽은 앞 시험(photo-people-db)이 본다.
  const first=await read('supabase/migrations/20261212040000_photo_people.sql'),from=first.indexOf('create table public.app_photo_people ('),to=first.indexOf('-- 사후 확인: 새 표 3개');
  assert.ok(from>0&&to>from);await pool.query(first.slice(from,to));
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261212040000','photo_people')");
  await pool.query(`insert into public.app_operator_features(workspace_id,feature) values ('${WS_A}','photo_people')`);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,fn)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const person=(nm,ws=WS_A,who=owner)=>who(c=>c.query('insert into public.app_photo_people(workspace_id,name) values ($1,$2) returning id',[ws,nm])).then(r=>r.rows[0].id);
  const group=()=>owner(c=>c.query('insert into public.app_photo_clusters(workspace_id) values ($1) returning id',[WS_A])).then(r=>r.rows[0].id);
  let n=0;
  const face=(state,f={},who=owner)=>who(c=>c.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,state,person_id,cluster_id,cand_person_id)
    values ($1,'phone',$2,0,'{1,1,9,9}',$3::bytea,'mfn:1',$4,$5,$6,$7) returning id`,[f.ws??WS_A,'ms:'+(++n),state==='ignored'?null:VEC,state,f.p??null,f.g??null,f.k??null])).then(r=>r.rows[0].id);
  const not=(f,p,ws=WS_A,who=owner)=>who(c=>c.query('insert into public.app_photo_face_nots(workspace_id,face_id,person_id) values ($1,$2,$3)',[ws,f,p]));
  const wipe=()=>pool.query('delete from public.app_photo_faces;delete from public.app_photo_people;delete from public.app_photo_clusters');
  const has=async f=>(await pool.query('select state,person_id,cluster_id,cand_person_id,embedding is not null vec from public.app_photo_faces where id=$1',[f])).rows[0]??null;
  const nots=async f=>(await pool.query('select person_id from public.app_photo_face_nots where face_id=$1 order by 1',[f])).rows.map(r=>r.person_id);
  const all=async()=>[(await pool.query('select id,workspace_id,name from public.app_photo_people order by id')).rows,(await pool.query('select id,state,person_id,cluster_id,cand_person_id,encode(embedding,\'hex\') e from public.app_photo_faces order by id')).rows,(await pool.query('select face_id,person_id from public.app_photo_face_nots order by 1,2')).rows];
  const FREE={person_id:null,cluster_id:null,cand_person_id:null,vec:true};

  const before=(await pool.query(snapshot)).rows;
  await t.test('plan: expanded rules, full flow, no definer function, summary lines',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,[]);
   assert.match(summary,/^무엇이 바뀌나:/m);assert.match(summary,/^잘못되면:/m);assert.match(summary,/^되돌리는 법:/m);
  });
  await t.test('before: the old shape really deletes other faces (the reason for this change)',async()=>{
   const a=await person('가짜사람1'),g=await group(),asked=await face('pending',{k:a}),no=await face('rejected',{k:a}),grouped=await face('cluster',{g});
   await owner(c=>c.query('delete from public.app_photo_people where id=$1',[a]));await owner(c=>c.query('delete from public.app_photo_clusters where id=$1',[g]));
   for(const f of [asked,no,grouped])assert.equal(await has(f),null);
  });
  await t.test('empty tables: precheck yes, dry-run leaves nothing, apply and rollback return to the snapshot',async()=>{
   await wipe();
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9982');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  let a,b,g,asked,no1,no2,grouped,mine,ignored;
  await t.test('rows present: every rejected row moves to the new table, no face row is lost',async()=>{
   a=await person('가짜사람1');b=await person('가짜사람2');g=await group();
   mine=await face('me',{p:a});asked=await face('pending',{k:a});no1=await face('rejected',{k:a});no2=await face('rejected',{k:b});grouped=await face('cluster',{g});ignored=await face('ignored');
   const faces=(await pool.query('select id,encode(embedding,\'hex\') e from public.app_photo_faces order by id')).rows;
   const apply=await run('apply','9983');assert.equal(apply.ok,true,apply.summary);
   assert.deepEqual((await pool.query('select id,encode(embedding,\'hex\') e from public.app_photo_faces order by id')).rows,faces);
   assert.deepEqual(await nots(no1),[a]);assert.deepEqual(await nots(no2),[b]);
   for(const f of [no1,no2])assert.deepEqual(await has(f),{state:'pending',...FREE});
   assert.equal((await has(asked)).cand_person_id,a);assert.equal((await has(grouped)).cluster_id,g);assert.equal((await has(mine)).person_id,a);assert.equal((await has(ignored)).state,'ignored');
   assert.equal((await run('apply','9984')).ok,false,'두 번째 적용은 거절');
  });
  await t.test('moving stops everything when the counts differ',async()=>{
   // 옮기는 문장이 한 줄을 빠뜨린 파일을 흉내 낸다 → 확인이 멈추고 표는 그대로.
   await pool.query(rollbackSQL);const was=(await pool.query(snapshot)).rows,rows=(await pool.query('select id,state,cand_person_id from public.app_photo_faces order by id')).rows;
   assert.equal(rows.filter(r=>r.state==='rejected').length,2);
   const broken=migration.replace("from public.app_photo_faces where state = 'rejected';","from public.app_photo_faces where state = 'rejected' limit 1;");assert.notEqual(broken,migration);
   const c=await pool.connect();try{await assert.rejects(c.query(broken),/PHOTO_PEOPLE_KEEP_FACES_MOVE_COUNT_DIFFERS/);await c.query('rollback');}finally{c.release();}
   assert.deepEqual((await pool.query(snapshot)).rows,was);assert.deepEqual((await pool.query('select id,state,cand_person_id from public.app_photo_faces order by id')).rows,rows);
   assert.equal((await run('apply','9985')).ok,true);
  });
  await t.test('deleting a person deletes only its own faces',async()=>{
   await not(no1,b); // 두 사람에게 '아님'
   assert.deepEqual(await nots(no1),[a,b].sort());
   await owner(c=>c.query('delete from public.app_photo_people where id=$1',[a]));
   assert.equal(await has(mine),null,'그 사람의 얼굴 숫자값은 지운다');
   assert.deepEqual(await has(asked),{state:'pending',...FREE});
   assert.deepEqual(await nots(no1),[b],'다른 사람에게 한 아님은 남는다');
   for(const f of [no1,no2,grouped,ignored])assert.ok(await has(f));
  });
  await t.test('deleting an unnamed group keeps its faces; hiding a group can be undone',async()=>{
   await owner(c=>c.query('update public.app_photo_clusters set hidden_at=now() where id=$1',[g]));assert.equal((await has(grouped)).vec,true);
   await owner(c=>c.query('update public.app_photo_clusters set hidden_at=null where id=$1',[g]));
   await owner(c=>c.query('delete from public.app_photo_clusters where id=$1',[g]));
   assert.deepEqual(await has(grouped),{state:'cluster',...FREE});
  });
  await t.test('state shapes',async()=>{
   const p=await person('가짜사람3'),q=await group();
   for(const [s,f] of [['rejected',{k:p}],['rejected',{}],['cluster',{g:q,p}],['cluster',{k:p}],['pending',{g:q}],['pending',{p}],['auto',{}],['me',{p,k:p}],['auto',{p,g:q}],['odd',{}]])await assert.rejects(face(s,f),{code:'23514'},s+JSON.stringify(f));
   await assert.rejects(owner(c=>c.query("update public.app_photo_faces set state='ignored' where id=$1",[grouped])),{code:'23514'},'숨긴 얼굴은 숫자값이 없어야 한다');
  });
  const scene=async()=>{
   await wipe();const s={a:await person('가짜사람1'),b:await person('가짜사람2'),c:await person('가짜사람3')};
   s.a1=await face('auto',{p:s.a});s.a2=await face('me',{p:s.a});s.b1=await face('auto',{p:s.b});s.ask=await face('pending',{k:s.a});s.askB=await face('pending',{k:s.b});s.free=await face('pending');s.c1=await face('me',{p:s.c});
   await not(s.free,s.a);await not(s.free,s.b);await not(s.free,s.c);await not(s.b1,s.a);await not(s.a1,s.b);await not(s.c1,s.a);await not(s.askB,s.a);return s;};
  const merge=(x,y,who=owner)=>who(c=>c.query('select public.app_photo_people_merge($1,$2) u',[x,y])).then(r=>r.rows[0].u);
  const unmerge=(u,who=owner)=>who(c=>c.query('select public.app_photo_people_unmerge($1)',[JSON.stringify(u)]));
  await t.test('merge moves faces, asks and nots; undo returns exactly the same rows',async()=>{
   const s=await scene(),was=await all(),u=await merge(s.a,s.b);
   for(const f of [s.a1,s.a2,s.b1])assert.equal((await has(f)).person_id,s.b);
   assert.equal((await has(s.ask)).cand_person_id,s.b);assert.equal((await all())[1].length,was[1].length,'얼굴 줄 손실 0');
   assert.deepEqual(await nots(s.a1),[]);assert.deepEqual(await nots(s.b1),[]);assert.deepEqual(await nots(s.free),[s.b,s.c].sort());assert.deepEqual(await nots(s.c1),[s.b]);
   await unmerge(u);assert.deepEqual(await all(),was);
   await assert.rejects(unmerge(u),{code:'23505'},'두 번 되돌리기는 거절');assert.deepEqual(await all(),was);
  });
  await t.test('undo leaves alone what the user changed after the merge',async()=>{
   const s=await scene(),u=await merge(s.a,s.b);
   await owner(c=>c.query("update public.app_photo_faces set person_id=$1,state='me' where id=$2",[s.c,s.a1]));await owner(c=>c.query('delete from public.app_photo_faces where id=$1',[s.free]));
   await unmerge(u);
   assert.equal((await has(s.a1)).person_id,s.c);assert.equal((await has(s.a2)).person_id,s.a);assert.equal(await has(s.free),null);assert.equal((await has(s.b1)).person_id,s.b);
  });
  await t.test('a face the phone adds during a merge is refused, never deleted with the person',async()=>{
   const s=await scene(),c=await pool.connect();let late;
   try{
    await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await c.query('set local role authenticated');
    await c.query('select public.app_photo_people_merge($1,$2)',[s.a,s.b]);
    late=face('auto',{p:s.a}).then(()=>'들어감',e=>e.code);
    // 넣기가 사람 줄 잠금을 기다리는 것을 본 뒤 합치기를 끝낸다.
    for(let i=0;i<200&&!(await pool.query("select 1 from pg_stat_activity where wait_event_type='Lock' and query like 'insert into public.app_photo_faces%'")).rowCount;i++)await new Promise(r=>setTimeout(r,20));
    await c.query('commit');
   }finally{c.release();}
   assert.equal(await late,'23503');assert.equal((await pool.query('select count(*)::int n from public.app_photo_faces')).rows[0].n,7);
  });
  await t.test('bad merge requests change nothing',async()=>{
   const s=await scene(),was=await all();
   await assert.rejects(merge(s.a,s.a),{code:'22023'});await assert.rejects(merge(null,s.a),{code:'22023'});await assert.rejects(merge(WS_A,s.a),{code:'P0002'});await assert.rejects(merge(s.a,WS_A),{code:'P0002'});
   for(const u of [{},{ws:WS_A,from:s.a,to:s.a},{ws:WS_A,from:WS_B,to:s.a,faces:'x'},null])await assert.rejects(unmerge(u),{code:'22023'},JSON.stringify(u));
   assert.deepEqual(await all(),was);
  });
  await t.test('strangers, anon and service_role get nothing; feature off blocks adding',async()=>{
   await pool.query(`insert into public.app_operator_features(workspace_id,feature) values ('${WS_B}','photo_people')`);
   const s=await scene(),was=await all(),theirs=await person('가짜사람9',WS_B,stranger),withTheirs=await all();
   for(const table of TABLES){
    assert.equal((await stranger(c=>c.query(`select 1 from public.${table} where workspace_id='${WS_A}'`))).rowCount,0,table);
    for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query(`select 1 from public.${table}`)),{code:'42501'},role+table);
   }
   assert.equal((await stranger(c=>c.query('delete from public.app_photo_face_nots'))).rowCount,0);
   await assert.rejects(not(s.a2,s.b,WS_A,stranger),{code:'42501'});
   await assert.rejects(not(s.a2,theirs),{code:'23503'},'남의 사람을 가리킬 수 없다');
   await assert.rejects(merge(s.a,s.b,stranger),{code:'P0002'});await assert.rejects(merge(s.a,theirs),{code:'P0002'});await assert.rejects(merge(theirs,s.a),{code:'P0002'});
   for(const role of ['anon','service_role']){await assert.rejects(as(role,'',c=>c.query('select public.app_photo_people_merge($1,$2)',[s.a,s.b])),{code:'42501'});await assert.rejects(as(role,'',c=>c.query("select public.app_photo_people_unmerge('{}')")),{code:'42501'});}
   await assert.rejects(owner(c=>c.query('update public.app_photo_face_nots set person_id=$1',[s.c])),{code:'42501'});
   assert.deepEqual(await all(),withTheirs);
   const u=await merge(s.a,s.b);await assert.rejects(unmerge(u,stranger),{code:'P0002'});await unmerge(u);
   await pool.query('delete from public.app_operator_features');
   await assert.rejects(not(s.a2,s.b),{code:'42501'});await assert.rejects(merge(s.a,s.b),{code:'42501'});
   assert.ok((await owner(c=>c.query('delete from public.app_photo_face_nots where face_id=$1',[s.c1]))).rowCount===1,'꺼져 있어도 자기 기록은 지운다');
   await pool.query(`insert into public.app_operator_features(workspace_id,feature) values ('${WS_A}','photo_people')`);
   await pool.query('delete from public.app_photo_people where id=$1',[theirs]);assert.equal(was[1].length,7);
  });
  await t.test('all four tables go with the workspace',async()=>{
   const rows=(await pool.query("select conrelid::regclass::text t,confdeltype d from pg_constraint where contype='f' and confrelid='public.app_workspaces'::regclass and conrelid=any(array['public.app_photo_people','public.app_photo_clusters','public.app_photo_faces','public.app_photo_face_nots']::regclass[])")).rows;
   assert.equal(rows.length,4);for(const r of rows)assert.equal(r.d,'c',r.t);
  });
  await t.test('a merge of 5,000 faces and its undo stay quick',async()=>{
   await wipe();const x=await person('가짜사람1'),y=await person('가짜사람2');
   await pool.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,state,person_id) select $1,'phone','ms:9'||i,0,'{1,1,9,9}',$2::bytea,'mfn:1','auto',case when i<=5000 then $3::uuid else $4::uuid end from generate_series(1,10000) i`,[WS_A,VEC,x,y]);
   await pool.query('insert into public.app_photo_face_nots(workspace_id,face_id,person_id) select workspace_id,id,case person_id when $1::uuid then $2::uuid else $1::uuid end from public.app_photo_faces',[x,y]);
   const t0=Date.now(),u=await merge(x,y),t1=Date.now();await unmerge(u);const t2=Date.now();
   t.diagnostic(`합치기 ${t1-t0}ms · 되돌리기 ${t2-t1}ms · 되돌릴 번호 ${Math.round(JSON.stringify(u).length/1024)}KB`);
   assert.equal((await pool.query('select count(*)::int n from public.app_photo_faces where person_id=$1',[x])).rows[0].n,5000);assert.equal((await pool.query('select count(*)::int n from public.app_photo_face_nots')).rows[0].n,10000);assert.ok(t2-t0<6000,`${t1-t0}·${t2-t1}ms`);
  });
  await t.test('rollback keeps every face row and returns to the old shape',async()=>{
   const s=await scene(),lone=await face('cluster'),count=(await pool.query('select count(*)::int n from public.app_photo_faces')).rows[0].n;
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.equal((await pool.query('select count(*)::int n from public.app_photo_faces')).rows[0].n,count);
   assert.equal((await has(s.free)).state,'rejected');assert.ok((await has(s.free)).cand_person_id);assert.equal((await has(lone)).cluster_id,lone);
   assert.equal((await run('apply','9986')).ok,true,'되돌린 뒤 다시 적용');
   // 앞선 되돌리기가 만든 묶음이 빈 채 남아 있고 그 얼굴이 다시 자리 없는 얼굴이어도 두 번째 되돌리기가 멈추지 않는다.
   await owner(c=>c.query('update public.app_photo_faces set cluster_id=null where id=$1',[lone]));
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);assert.equal((await has(lone)).cluster_id,lone);
   assert.equal((await pool.query('select count(*)::int n from public.app_photo_faces')).rows[0].n,count);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

// 얼굴 자료는 주인의 화면·폰 앱 말고는 나갈 길이 없어야 한다: 서버 함수(AI 연결·기록 백업·공유 페이지 포함)와 공유 함수 migration이 이 표들을 부르지 않는다.
test('face tables are not named by any server function or sharing migration',async()=>{
 const word=/app_photo_(people|clusters|faces|face_nots)\b/;
 const files=(await readdir(new URL('../../supabase/functions',import.meta.url),{recursive:true})).filter(f=>/\.(ts|mjs|js)$/.test(f));
 assert.ok(files.some(f=>f.startsWith('mcp-read'))&&files.some(f=>f.startsWith('record-backup'))&&files.some(f=>f.startsWith('share-page-read')));
 // record-backup/model.mjs의 NOT_BACKED는 '담지 않는 까닭'을 적는 칸이라 이름이 나온다 → 그 한 줄만 빼고 보고, 담는 목록에 없는 것은 따로 본다.
 const reason=/^\s*app_photo_face_nots: ".*",$/m,backup=await import('../../supabase/functions/record-backup/model.mjs');
 for(const f of files){const text=await read('supabase/functions/'+f);assert.doesNotMatch(f==='record-backup/model.mjs'?text.replace(reason,''):text,word,f);}
 assert.ok(backup.NOT_BACKED.app_photo_face_nots);for(const c of backup.CATEGORIES)for(const row of c.tables)assert.doesNotMatch(row.name,word);
 for(const f of (await readdir(new URL('../../supabase/migrations',import.meta.url))).filter(f=>/collab|mcp|share/.test(f)))assert.doesNotMatch(await read('supabase/migrations/'+f),word,f);
});

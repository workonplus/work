// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜사람1·합성 숫자값).
// PHOTO-사람 작은 저장(20270113000000·20270113001000, 설계 docs/design/photo-people-small.md, 요청 #5404):
// - 견줄 기준 얼굴은 화면이 바꾼 것이 있을 때만 준다(같으면 한 줄). 사람마다 30·묶음마다 6. 내가 정한 얼굴이 있으면 그것만. 해마다 고르게.
// - 정리: 넘는 숫자값만 비우고, 줄 상한을 넘으면 임시 줄부터 지운다. 정해진 얼굴·안 모음·'아님' 짝·숨긴 묶음·옛 모양 숫자값은 그대로.
// - 숫자값이 빈 얼굴이 섞여도 사람 목록·장수·이름으로 찾기·합치기와 되돌리기가 같다.
// - 옛 숫자값 줄이기: 거리 차 0.005 안, 줄·연결은 그대로. 남의 작업공간 0, anon·service_role 없음.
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
const A='20270113000000_photo_people_small',B='20270113001000_photo_people_small_old',VER='sface:1';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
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
  grant execute on function private.app_workspace_has_feature(uuid,text),private.app_my_owner_workspaces() to authenticated;
  alter table public.app_workspace_members enable row level security;
  grant select on public.app_workspace_members to authenticated;
  create policy task12a_member_self_select on public.app_workspace_members for select to authenticated using (user_id = (select auth.uid()));`;
const sameAsProduction=`
  drop policy photo_faces_owner_all on public.app_photo_faces;
  create policy photo_faces_owner_all on public.app_photo_faces for all to authenticated
    using (workspace_id = any (array(select private.app_my_owner_workspaces())))
    with check (private.app_is_workspace_owner(workspace_id) and private.app_workspace_has_feature(workspace_id, 'photo_people'));`;

test('photo people small: compare set, trim, cap, old vectors, screens keep working',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-small-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  const first=await read('supabase/migrations/20261212040000_photo_people.sql'),from=first.indexOf('create table public.app_photo_people ('),to=first.indexOf('-- 사후 확인: 새 표 3개');
  assert.ok(from>0&&to>from);await pool.query(first.slice(from,to));
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261212040000','photo_people')");
  await pool.query(`insert into public.app_operator_features(workspace_id,feature) values ('${WS_A}','photo_people')`);
  for(const f of ['20261224210000_photo_people_keep_faces','20261224220000_photo_people_merge_clash','20261224230000_photo_people_list'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(sameAsProduction);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(stem,mode,id)=>runMigrationPlan(prepareMigration({mode,version:stem.slice(0,14),runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,fn)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const owner=fn=>as('authenticated',OWNER,fn);
  const known=(sig=null,full=false,who=owner)=>who(c=>c.query('select public.app_photo_people_known($1,$2,$3) v',[VER,sig,full])).then(r=>r.rows[0].v);
  const trim=(scan=null,who=owner)=>who(c=>c.query('select public.app_photo_people_trim($1) v',[scan])).then(r=>r.rows[0].v);
  const person=nm=>owner(c=>c.query('insert into public.app_photo_people(workspace_id,name) values ($1,$2) returning id',[WS_A,nm])).then(r=>r.rows[0].id);
  const group=()=>owner(c=>c.query('insert into public.app_photo_clusters(workspace_id) values ($1) returning id',[WS_A])).then(r=>r.rows[0].id);
  // n개를 한 번에: 숫자값은 줄 번호가 든 128바이트(big이면 512).
  let k=0;
  const faces=async(n,state,{p=null,g=null,c=null,day='2026-01-01',vec=true,big=false,q='0.5',key=null}={})=>{const at=k;k+=n;
   return owner(x=>x.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,quality,state,person_id,cluster_id,cand_person_id,taken_day)
     select $1::uuid,'phone',coalesce($11,'ms:'||($2::int+i)),0,'{1,1,9,9}',case when $3 then decode(repeat(lpad(to_hex(($2::int+i)%100+1),2,'0'),$4::int),'hex') end,$5,$6::real,$7,$8::uuid,$9::uuid,$10::uuid,$12::date
       from generate_series(1,$13::int) i returning id`,[WS_A,at,vec,big?512:128,VER,q,state,p,g,c,key,day,n])).then(r=>r.rows.map(y=>y.id));};
  const vecs=async where=>Number((await pool.query('select count(*) n from public.app_photo_faces where embedding is not null and '+where)).rows[0].n);
  const count=async(where='true')=>Number((await pool.query('select count(*) n from public.app_photo_faces where '+where)).rows[0].n);
  const wipe=()=>pool.query('delete from public.app_photo_faces;delete from public.app_photo_people;delete from public.app_photo_clusters;delete from public.app_photo_people_scan');

  await t.test('plan and flow: both files pass the workflow rules, dry-run leaves nothing',async()=>{
   for(const stem of [A,B]){
    const plan=prepareMigration({mode:'apply',version:stem.slice(0,14),runId:'1',root});assert.equal(plan.flow,'full');
    const summary=await read('docs/'+stem+'.summary.md');for(const w of ['무엇이 바뀌나','잘못되면','되돌리는 법'])assert.match(summary,new RegExp('^'+w+':','m'));
   }
   const snap=await read('docs/'+A+'.snapshot.sql'),before=(await pool.query(snap)).rows;
   for(const r of await readOnly(await read('docs/'+A+'.precheck.sql')))assert.equal(r.value,'예',r.item);
   const dry=await run(A,'dry-run','1');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snap)).rows,before);
   const one=await run(A,'apply','2');assert.equal(one.ok,true,one.summary);
   for(const r of await readOnly(await read('docs/'+A+'.postcheck.sql')))assert.equal(r.value,'예',r.item);
   await pool.query(await read('docs/'+A+'.rollback.sql'));assert.deepEqual((await pool.query(snap)).rows,before);
   assert.equal((await run(A,'apply','3')).ok,true);
  });

  await t.test('compare set: same mark means one line; a phone-made face does not change it, a screen change does',async()=>{
   const a=await person('가짜사람1'),g=await group();await faces(3,'auto',{p:a});await faces(2,'cluster',{g});
   const full=await known(null,true);
   assert.equal(full.people.length,1);assert.equal(full.people[0].me,false);assert.equal(full.people[0].v.length,3);assert.equal(full.clusters[0].v.length,2);assert.deepEqual(full.live,[g.slice(0,8)]);
   assert.equal(Buffer.from(full.people[0].v[0],'base64').length,128);
   assert.deepEqual(await known(full.sig),{sig:full.sig,same:true});
   assert.ok(JSON.stringify(await known(full.sig)).length<80);
   await faces(5,'auto',{p:a});assert.equal((await known(full.sig)).same,true,'폰이 더한 얼굴로는 다시 받지 않는다');
   // 맞아요·아니에요·안 모으기·새 사람은 표시가 바뀐다.
   const [asked,no]=await faces(2,'pending',{c:a});let sig=full.sig;
   const changed=async why=>{const v=await known(sig);assert.notEqual(v.sig,sig,why);assert.equal(v.clusters,undefined,'묶음 숫자값은 통째 받을 때만');sig=v.sig;return v;};
   await owner(c=>c.query("update public.app_photo_faces set state='me',person_id=$2,cand_person_id=null where id=$1",[asked,a]));
   const only=await changed('맞아요');assert.equal(only.people[0].me,true);assert.equal(only.people[0].v.length,1,'내가 정한 얼굴이 있으면 그것만 기준');
   await owner(c=>c.query('insert into public.app_photo_face_nots(workspace_id,face_id,person_id) values ($1,$2,$3)',[WS_A,no,a]));await changed('아니에요');
   await owner(c=>c.query('update public.app_photo_clusters set hidden_at=now() where id=$1',[g]));assert.deepEqual((await changed('안 모으기')).live,[]);
   await person('가짜사람2');await changed('새 사람');
   const text=JSON.stringify(await known(null,true));assert.ok(!text.includes('가짜사람')&&!text.includes('item_key'));
   await wipe();
  });

  await t.test('vectors: 30 per person across the years, mine first, 6 per group; rows, links and the list stay',async()=>{
   const a=await person('가짜사람1'),g=await group(),mine=await faces(3,'me',{p:a,q:'0.1'});
   await faces(200,'auto',{p:a,day:'2026-03-01',q:'0.9'});await faces(4,'auto',{p:a,day:'2015-03-01',q:'0.2'});await faces(40,'cluster',{g});
   const list=async()=>(await owner(c=>c.query('select public.app_photo_people_list() v'))).rows[0].v,before=await list(),rows=await count();
   const r=await trim({source:'phone',scan:2,seen:10,total:20,with_face:5,kept:7,small:1,turned:2,no_eyes:3,low_res:4,over_max:0,failed:1});
   assert.deepEqual(r,{rows,emptied:207-30+34,gone:0});
   assert.equal(await vecs(`person_id='${a}'`),30);assert.equal(await vecs(`cluster_id='${g}'`),6);
   assert.equal(await vecs(`id in ('${mine.join("','")}')`),3,'내가 정한 얼굴이 먼저');
   assert.equal(await vecs("taken_day='2015-03-01'"),4,'드문 해의 얼굴도 남는다');
   assert.deepEqual(await list(),before,'사람 목록·장수·대표 얼굴은 그대로');
   assert.equal((await trim()).emptied,0,'두 번째는 할 일이 없다');
   assert.deepEqual((await pool.query('select scan,seen,total,with_face,kept,small,turned,no_eyes,low_res,over_max,failed from public.app_photo_people_scan')).rows,[{scan:2,seen:10,total:20,with_face:5,kept:7,small:1,turned:2,no_eyes:3,low_res:4,over_max:0,failed:1}]);
   await assert.rejects(trim({source:'phone',scan:2,seen:-1,total:20,with_face:5,kept:7,small:1,turned:2,no_eyes:3,low_res:4,over_max:0,failed:1}));
   // 숫자값이 빈 얼굴로 합치기 → 되돌리기 = 처음 그대로.
   const b=await person('가짜사람2');await faces(2,'auto',{p:b});
   const all=async()=>(await pool.query("select id,state,person_id,cluster_id,cand_person_id,encode(embedding,'hex') e from public.app_photo_faces order by id")).rows,was=await all();
   const undo=(await owner(c=>c.query('select public.app_photo_people_merge($1,$2) v',[a,b]))).rows[0].v;
   assert.equal((await list()).people[0].photos,209);
   await owner(c=>c.query('select public.app_photo_people_unmerge($1)',[undo]));assert.deepEqual(await all(),was);
   await wipe();
  });

  await t.test('need: emptied faces that lost their seat and people short of compare faces are asked for again',async()=>{
   const a=await person('가짜사람1'),b=await person('가짜사람2');
   const [x]=await faces(1,'auto',{p:a,vec:false});await faces(6,'auto',{p:a});
   assert.deepEqual((await known()).need,[],'기준이 넉넉하면 부탁하지 않는다');
   await owner(c=>c.query("update public.app_photo_faces set state='pending',person_id=null where id=$1",[x])); // 이 사람 아님
   assert.deepEqual((await known()).need.map(n=>[n.id,n.p,n.b]),[[x,null,[1,1,9,9]]]);
   await owner(c=>c.query("update public.app_photo_faces set state='me',person_id=$2 where id=$1",[x,b])); // 다른 사람으로
   assert.deepEqual((await known()).need.map(n=>[n.id,n.p]),[[x,b]]);
   // 폰이 채운다(빈 칸만).
   await owner(c=>c.query("update public.app_photo_faces set embedding=decode(repeat('05',128),'hex') where id=$1 and embedding is null and state in ('auto','me')",[x]));
   assert.deepEqual((await known()).need,[]);
   await wipe();
  });

  await t.test('row cap: only temporary rows go, smallest groups first; decided faces, nots, hidden groups and old vectors stay',async()=>{
   const a=await person('가짜사람1'),big=await group(),hidden=await group(),old=await group();
   await faces(15000,'auto',{p:a,vec:false});await faces(50,'cluster',{g:big,vec:false});await faces(1,'cluster',{g:hidden,vec:false});await faces(1,'cluster',{g:old,big:true});
   await owner(c=>c.query('update public.app_photo_clusters set hidden_at=now() where id=$1',[hidden]));
   await faces(100,'ignored',{vec:false});const [no]=await faces(1,'pending',{vec:false});
   await owner(c=>c.query('insert into public.app_photo_face_nots(workspace_id,face_id,person_id) values ($1,$2,$3)',[WS_A,no,a]));
   // 혼자인 얼굴 6,000개(묶음도 저마다).
   await pool.query(`with g as (insert into public.app_photo_clusters(workspace_id) select '${WS_A}' from generate_series(1,6000) returning id)
     insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,model_ver,state,cluster_id,taken_day) select '${WS_A}','phone','ms:'||(900000+row_number() over ()),0,'{1,1,9,9}','${VER}','cluster',id,date '2010-01-01'+(row_number() over ())::int from g`);
   const total=await count(),t0=performance.now(),r=await trim(),ms=performance.now()-t0;
   assert.equal(total,21153);assert.deepEqual(r,{rows:19000,emptied:0,gone:2153});assert.equal(await count(),19000);assert.ok(ms<4000,`정리 ${Math.round(ms)}ms`);t.diagnostic(`2만 줄 정리 ${Math.round(ms)}ms`);
   assert.equal(await count("state='auto'"),15000);assert.equal(await count("state='ignored'"),100);assert.equal(await count(`cluster_id in ('${big}','${hidden}','${old}')`),52);assert.equal(await count(`id='${no}'`),1);
   assert.equal((await pool.query("select min(taken_day)::text d from public.app_photo_faces where taken_day<'2026-01-01'")).rows[0].d,new Date(Date.UTC(2010,0,1+2154)).toISOString().slice(0,10),'오래된 것부터');
   assert.equal((await trim()).gone,0);
   // 정해진 얼굴이 상한을 다 채워도 임시 줄 1,000개는 남겨 새 얼굴이 자리를 얻는다. 정해진 얼굴은 하나도 지우지 않는다.
   await faces(6000,'auto',{p:a,vec:false});await trim();assert.equal(await count("state='auto'"),21000);assert.ok(await count("state='cluster'")>=1000);
   await wipe();
  });

  await t.test('size: bytes per face and the whole table at the cap',async()=>{
   await pool.query('vacuum full public.app_photo_faces');
   const a=await person('가짜사람1'),size=async()=>Number((await pool.query("select pg_total_relation_size('public.app_photo_faces') n")).rows[0].n);
   const zero=await size();for(let i=0;i<20;i++)await faces(1000,'auto',{p:a,vec:false});
   const bare=(await size()-zero)/20000;await pool.query('delete from public.app_photo_faces');await pool.query('vacuum full public.app_photo_faces');
   const z2=await size();for(let i=0;i<5;i++)await faces(1000,'auto',{p:a});const small=(await size()-z2)/5000;await pool.query('delete from public.app_photo_faces');await pool.query('vacuum full public.app_photo_faces');
   const z3=await size();for(let i=0;i<5;i++)await faces(1000,'auto',{p:a,big:true});const large=(await size()-z3)/5000;
   t.diagnostic(`얼굴 하나: 숫자값 없음 ${Math.round(bare)}B · 작은 숫자값 ${Math.round(small)}B · 옛 숫자값 ${Math.round(large)}B · 2만 줄 ${(bare*20000/1048576).toFixed(1)}MB`);
   assert.ok(bare*20000<12*1048576,'상한에서 12MB 안');
   await wipe();await pool.query('vacuum full public.app_photo_faces');
  });

  await t.test('old vectors: untouched until the second file, then four times smaller with the same distances',async()=>{
   const a=await person('가짜사람1');let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647*2-1;
   const unit=v=>{const m=Math.hypot(...v);return v.map(x=>x/m);},src=[];
   for(let i=0;i<60;i++){const v=unit(Array.from({length:128},rnd));src.push(v);
    await pool.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,quality,state,person_id) values ($1,'phone',$2,0,'{1,1,9,9}',$3,$4,0.5,'auto',$5)`,[WS_A,'ms:'+(5000+i),Buffer.from(new Float32Array(v).buffer),VER,a]);}
   assert.equal((await trim()).emptied,0,'옛 모양은 비우지 않는다');assert.equal(await vecs('octet_length(embedding)=512'),60);
   for(const r of await readOnly(await read('docs/'+B+'.precheck.sql')))assert.equal(r.value,'예',r.item);
   const sql=(await read('docs/design/photo-people-small.md')).match(/## 4\.[\s\S]*?```sql\n([\s\S]*?)```/)[1];
   const [n]=await readOnly(sql);assert.deepEqual(Object.values(n).slice(0,5).map(Number),[60,60,30,0,0],'설계 4절의 개수 SELECT');
   assert.equal((await run(B,'dry-run','8')).ok,true);assert.equal(await vecs('octet_length(embedding)=512'),60);
   // 운영 크기(약 2,750줄)에서도 빨리 끝난다.
   await pool.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,quality,state,person_id)
     select workspace_id,source,'ms:'||(700000+row_number() over ()),0,box,embedding,'old:1',quality,state,person_id from public.app_photo_faces cross join generate_series(1,45)`);
   const t0=performance.now(),done=await run(B,'apply','9');assert.equal(done.ok,true,done.summary);t.diagnostic(`옛 숫자값 2,760개 줄이기(백업 포함) ${Math.round(performance.now()-t0)}ms`);
   await pool.query("delete from public.app_photo_faces where model_ver='old:1'");
   for(const r of await readOnly(await read('docs/'+B+'.postcheck.sql')))assert.equal(r.value,'예',r.item);
   const got=(await pool.query('select embedding e from public.app_photo_faces order by item_key')).rows.map(r=>unit([...new Int8Array(r.e)]));
   const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0);let worst=0;
   for(let i=0;i<60;i++)for(let j=0;j<60;j++)worst=Math.max(worst,Math.abs(dot(src[i],src[j])-dot(got[i],got[j])));
   assert.ok(worst<0.005,'거리 차 '+worst);t.diagnostic('작은 모양의 가장 큰 거리 차 '+worst.toFixed(5));
   assert.deepEqual(await trim(),{rows:60,emptied:30,gone:0},'그 뒤로는 있던 자료도 같은 규칙');
   await pool.query(await read('docs/'+B+'.rollback.sql'));assert.equal(await count(),60);
   await wipe();
  });

  await t.test('owner only: no feature no write, strangers see nothing, anon and service_role refused',async()=>{
   const a=await person('가짜사람1');await faces(3,'auto',{p:a});
   const stranger=fn=>as('authenticated',STRANGER,fn),v=await known(null,true,stranger);
   assert.deepEqual([v.people,v.live,v.need,v.clusters],[[],[],[],[]]);
   const scan={source:'phone',scan:2,seen:1,total:1,with_face:0,kept:0,small:0,turned:0,no_eyes:0,low_res:0,over_max:0,failed:0};
   await assert.rejects(trim(scan,stranger),/row-level security/,'서버 허용이 없으면 쓰지 못한다');
   assert.equal((await trim(null,stranger)).rows,0);assert.equal(await count(),3);
   for(const role of ['anon','service_role'])for(const sql of [`select public.app_photo_people_known('${VER}',null,true)`,'select public.app_photo_people_trim(null)','select * from public.app_photo_people_scan'])
    await assert.rejects(as(role,OWNER,c=>c.query(sql)),/permission denied/,role+' '+sql);
   await assert.rejects(owner(c=>c.query(`insert into public.app_photo_people_scan(workspace_id,source,scan,seen,total,with_face,kept,small,turned,no_eyes,low_res,over_max,failed) values ('${WS_B}','phone',1,1,1,1,1,1,1,1,1,1,1)`)),/row-level security/);
  });
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});

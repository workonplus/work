// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜사람1·합성 숫자값).
// PHOTO-사람 ③-5(20261225000000_photo_people_find, 설계 docs/design/photo-people.md 3-1·3-5절): 이름으로 찾기(사람 번호만)·함께 찍은 사람.
// - 바깥 묶음은 모두(같은 사진에), 안쪽은 하나라도(이름이 같은 사람들). 낱말은 app_photo_find와 같은 규칙(앞부분·앨범 이름, 숨긴 말 뺌). 최근 먼저·상한·날짜.
// - 묻는 중·이름 없는 얼굴은 세지 않는다. 함께 찍은 사람의 장수는 사진으로 센다.
// - 주인만(남은 빈 답), anon·service_role 실행 거절, 이상한 입력 거절, 얼굴 1만 개·찾는 말 4만 줄에도 빠르다.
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
const version='20261225000000',stem=version+'_photo_people_find';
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
  grant execute on function private.app_workspace_has_feature(uuid,text),private.app_my_owner_workspaces() to authenticated;
  alter table public.app_workspace_members enable row level security;
  grant select on public.app_workspace_members to authenticated;
  create policy task12a_member_self_select on public.app_workspace_members for select to authenticated using (user_id = (select auth.uid()));
  create table public.app_photo_tags (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    name text not null, cover_key text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (id, workspace_id));
  create table public.app_photo_tag_items (id uuid primary key default gen_random_uuid(), tag_id uuid not null, workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    source text not null check (source in ('onedrive','upload','phone')), item_key text not null, taken_day date, created_at timestamptz not null default now(),
    foreign key (tag_id, workspace_id) references public.app_photo_tags(id, workspace_id) on delete cascade, unique (tag_id, source, item_key));
  alter table public.app_photo_tags enable row level security;
  alter table public.app_photo_tag_items enable row level security;
  revoke all on table public.app_photo_tags from public, anon, authenticated, service_role;
  revoke all on table public.app_photo_tag_items from public, anon, authenticated, service_role;
  grant select, delete on table public.app_photo_tags to authenticated;
  grant insert (workspace_id, name, cover_key) on table public.app_photo_tags to authenticated;
  grant select, delete on table public.app_photo_tag_items to authenticated;
  grant insert (tag_id, workspace_id, source, item_key, taken_day) on table public.app_photo_tag_items to authenticated;
  create policy photo_tags_owner_all on public.app_photo_tags for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy photo_tag_items_owner_all on public.app_photo_tag_items for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`;


test('photo people find: together, same names, words, dates, companions, owner only, quick',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-pfind-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  const owner=(sql,args)=>as('authenticated',OWNER,sql,args),find=async(people,{words=[],from=null,to=null,limit=null,sub=OWNER,role='authenticated'}={})=>(await as(role,sub,'select public.app_photo_people_find($1::jsonb,$2::text[],$3::date,$4::date,$5::integer) v',[JSON.stringify(people),words,from,to,limit]))[0].v,
   keys=v=>v.items.map(x=>x.k),withs=async(p,sub=OWNER)=>(await as('authenticated',sub,'select public.app_photo_people_with($1) v',[p]))[0].v;
  const person=async nm=>(await owner('insert into public.app_photo_people(workspace_id,name) values ($1,$2) returning id',[WS_A,nm]))[0].id,group=async()=>(await owner('insert into public.app_photo_clusters(workspace_id) values ($1) returning id',[WS_A]))[0].id;
  const face=async(key,no,state,f={})=>(await owner(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,quality,state,person_id,cluster_id,cand_person_id,taken_day) values ($1,'phone',$2,$3,$4::smallint[],$5::bytea,'mfn:1',$6,$7,$8,$9,$10,$11) returning id`,
   [WS_A,'ms:'+key,no,f.b??'{100,200,300,400}',state==='ignored'?null:VEC,f.q??0.5,state,f.p??null,f.g??null,f.k??null,f.d??null]))[0].id;

  await t.test('stops before its parents; dry-run changes nothing; apply passes; rollback returns',async()=>{
   await pool.query(await read('supabase/migrations/20261130150000_photo_words.sql'));await pool.query(await read('supabase/migrations/20261130150100_photo_find.sql'));
   await pool.query(await read('supabase/migrations/20261224210000_photo_people_keep_faces.sql'));assert.equal((await run('dry-run','9971')).ok,false,'찾는 말 색인 칸이 없으면 멈춘다');
   await pool.query(await read('supabase/migrations/20261209010000_photo_find_fast.sql'));const before=(await pool.query(snapshot)).rows;
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9972');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9973');assert.equal(apply.ok,true,apply.summary);for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);assert.equal((await run('apply','9974')).ok,true);
  });
  let a,b,c;const word=(k,w,hidden=false)=>pool.query("insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,hidden_at) values ($1,'phone',$2,$3,'auto','x',case when $4 then now() end)",[WS_A,'ms:'+k,w,hidden]);
  await t.test('every picked person in the same photo, any of the same-name people, newest first',async()=>{
   a=await person('가짜사람1');b=await person('가짜사람2');c=await person('가짜사람2');
   await face(1,0,'auto',{p:a,d:'2026-10-01'});await face(1,1,'me',{p:b,d:'2026-10-01'});await face(2,0,'auto',{p:a,d:'2026-10-05'});await face(2,1,'auto',{p:c,d:'2026-10-05'});await face(3,0,'auto',{p:a,d:'2026-09-01'});await face(3,1,'auto',{p:a,d:'2026-09-01'});await face(3,2,'pending',{k:b,d:'2026-09-01'});await face(4,0,'auto',{p:b});
   assert.deepEqual(await find([[a]]),{items:[{s:'phone',k:'ms:2',d:'2026-10-05',w:'person'},{s:'phone',k:'ms:1',d:'2026-10-01',w:'person'},{s:'phone',k:'ms:3',d:'2026-09-01',w:'person'}],more:false});
   assert.deepEqual(keys(await find([[a],[b]])),['ms:1']);assert.deepEqual(keys(await find([[a],[b,c]])),['ms:2','ms:1'],'이름이 같은 두 사람은 하나라도');assert.deepEqual(keys(await find([[b]])),['ms:1','ms:4'],'묻는 중은 세지 않음, 날짜 모름은 맨 뒤');
   assert.deepEqual(keys(await find([[a]],{from:'2026-10-01',to:'2026-10-03'})),['ms:1']);const one=await find([[a]],{limit:1});assert.deepEqual([keys(one),one.more],[['ms:2'],true]);
  });
  await t.test('words: every word, start of a word or album name, hidden words left out, special letters are plain',async()=>{
   await word(1,'바다');await word(2,'바닷가');await word(3,'바다',true);await word(2,'100%');await word(4,'바다');
   const tag=(await owner('insert into public.app_photo_tags(workspace_id,name) values ($1,$2) returning id',[WS_A,'가짜여행']))[0].id;await owner("insert into public.app_photo_tag_items(tag_id,workspace_id,source,item_key) values ($1,$2,'phone','ms:1')",[tag,WS_A]);
   assert.deepEqual(keys(await find([[a]],{words:['바']})),['ms:2','ms:1']);assert.deepEqual(keys(await find([[a]],{words:['바다']})),['ms:1']);assert.deepEqual(keys(await find([[a]],{words:[' 바다 ','여행']})),['ms:1']);assert.deepEqual(keys(await find([[a]],{words:['바닷가','여행']})),[]);
   assert.deepEqual(keys(await find([[a]],{words:['100%']})),['ms:2']);assert.deepEqual(keys(await find([[a]],{words:['1%']})),[]);
   const plain=(await as('authenticated',OWNER,"select public.app_photo_find(array['바다'],null,null,null) v"))[0].v;assert.deepEqual(plain.items.map(x=>x.k).sort(),['ms:1','ms:4'],'지금 찾기는 그대로');
  });
  await t.test('companions: photos not faces, most first, not myself, asks not counted',async()=>{
   assert.deepEqual(await withs(a),[{id:b,photos:1},{id:c,photos:1}].sort((x,y)=>x.id<y.id?-1:1));await face(5,0,'auto',{p:a});await face(5,1,'auto',{p:c});await face(5,2,'auto',{p:c});assert.deepEqual((await withs(a))[0],{id:c,photos:2});assert.deepEqual((await withs(b)),[{id:a,photos:1}]);
  });
  await t.test('owner only and strict input',async()=>{
   assert.deepEqual(await find([[a]],{sub:STRANGER}),{items:[],more:false});assert.deepEqual(await withs(a,STRANGER),[]);
   for(const role of ['anon','service_role']){await assert.rejects(find([[a]],{role,sub:''}),{code:'42501'});await assert.rejects(as(role,'','select public.app_photo_people_with($1)',[a]),{code:'42501'});}
   for(const bad of [[],[[]],[a],{a:1},[['x']],[[1]],[[a],[a],[a],[a],[a],[a]],[Array(21).fill(a)]])await assert.rejects(find(bad),{code:'22023'},JSON.stringify(bad).slice(0,60));
   for(const o of [{limit:0},{limit:2001},{words:Array(11).fill('가')},{words:['가'.repeat(31)]},{words:['가\n']},{from:'2026-10-02',to:'2026-10-01'}])await assert.rejects(find([[a]],o),{code:'22023'},JSON.stringify(o).slice(0,60));
  });
  await t.test('10,000 faces and 40,000 words: quick',async()=>{
   await pool.query('delete from public.app_photo_faces;delete from public.app_photo_people;delete from public.app_photo_words');const id=i=>'a0000000-0000-4000-8000-'+String(i).padStart(12,'0');
   await pool.query(`insert into public.app_photo_people(id,workspace_id,name) select ('a0000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,$1,'가짜'||i from generate_series(1,40) i`,[WS_A]);
   await pool.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,state,person_id,taken_day) select $1,'phone','ms:'||(i/2),i%2,'{1,1,9,9}',$2::bytea,'mfn:1','auto',('a0000000-0000-4000-8000-'||lpad((case when i%2=0 then i/2%4+1 else i%39+2 end)::text,12,'0'))::uuid,'2026-01-01'::date+i%300 from generate_series(1,10000) i`,[WS_A,VEC]);
   await pool.query(`insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label) select $1,'phone','ms:'||(i/8),'낱말'||i%8||'-'||i%50,'auto','x' from generate_series(1,40000) i`,[WS_A]);
   const time=async f=>{const t0=Date.now(),v=await f();return [v,Date.now()-t0];};
   const [one,m1]=await time(()=>find([[id(1)]])),[two,m2]=await time(()=>find([[id(1)],[id(5),id(6)]],{words:['낱말1']})),[w,m3]=await time(()=>withs(id(1)));
   t.diagnostic(`한 사람 ${m1}ms ${one.items.length}장 · 둘+낱말 ${m2}ms ${two.items.length}장 · 함께 ${m3}ms ${w.length}명`);assert.ok(one.items.length>1000&&w.length===30&&two.items.length>0);assert.ok(m1<1500&&m2<1500&&m3<1500);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

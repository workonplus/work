// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜사람1·합성 숫자값·가짜 파일 이름).
// PHOTO-사람 없는 사진(20270215000000_photo_people_moved, 설계 docs/design/photo-people-moved.md, 이슈 5625번):
// - 지운 사진의 얼굴은 목록·장수·확인·찾기·함께 찍은 사람에서 빠지고, 되살리면 그대로 돌아온다(줄은 지우지 않는다).
// - 번호가 바뀐 사진은 한 장으로 확실할 때만 잇는다: 같은 파일(이름·크기 지문) → 똑같은 상자 → 거의 같은 상자(나중에 들어온 하나). 둘 이상이면 잇지 않는다. 수백 장도 빠르다.
// - 원드라이브는 색인을 다 받았을 때만 판단한다(끊김·다시 받는 중·빈 색인·꺼 둔 폴더는 '없는 사진'이 아님). 남의 색인·남의 얼굴은 보이지도 바뀌지도 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {WORD_SHOWN,WORD_SHOWN_APPLIED} from './photo-word-shown-fixture.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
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


const drive=`${WORD_SHOWN}
  create table public.app_onedrive_connections(workspace_id uuid primary key,index_done_at timestamptz);
  create table public.app_onedrive_folders(workspace_id uuid not null,item_id text not null,parent_id text,enabled boolean not null default true,role text,primary key(workspace_id,item_id));
  create table public.app_onedrive_photos(workspace_id uuid not null,item_id text not null,parent_id text not null,name text not null,taken_day date not null,size_bytes bigint,kind text not null default 'photo',trashed_at timestamptz,primary key(workspace_id,item_id));
  alter table public.app_onedrive_connections enable row level security;alter table public.app_onedrive_folders enable row level security;alter table public.app_onedrive_photos enable row level security;
  revoke all on public.app_onedrive_connections,public.app_onedrive_folders,public.app_onedrive_photos from public,anon,authenticated;
  insert into supabase_migrations.schema_migrations(version,name) values ('20261028220000','photo_menu_index'),('20261209010000','photo_find_fast');
  create table public.app_photo_tags(id uuid,workspace_id uuid,name text);alter table public.app_photo_tags enable row level security;
  create table public.app_photo_tag_items(tag_id uuid,workspace_id uuid,source text,item_key text);alter table public.app_photo_tag_items enable row level security;
  grant select on public.app_photo_words,public.app_photo_tags,public.app_photo_tag_items to authenticated;`;
const STEM='20270215000000_photo_people_moved',DAY='2026-05-16';
const sigOf=(name,size,ws=WS_A)=>createHash('sha256').update(`${ws}|${name.normalize('NFC').trim().replace(/[A-Z]/g,c=>c.toLowerCase())}|${size}`).digest('hex').slice(0,32);

test('photo people moved: marks, revives and links photos, drive index only when complete, owner only, quick',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-moved-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  await pool.query(drive);
  for(const f of ['20261225000000_photo_people_find','20270113000000_photo_people_small'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(sameAsProduction);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(stem,mode,id)=>runMigrationPlan(prepareMigration({mode,version:stem.slice(0,14),runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,fn)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const owner=fn=>as('authenticated',OWNER,fn);
  const rows=async(sql,args)=>(await pool.query(sql,args)).rows;
  const sync=(away=null,back=null,sigs=null,who=owner)=>who(c=>c.query('select public.app_photo_people_sync($1,$2,$3) v',[away,back,sigs])).then(r=>r.rows[0].v);
  const list=(who=owner)=>who(c=>c.query('select public.app_photo_people_list() v')).then(r=>r.rows[0].v);
  const phone=(who=owner)=>who(c=>c.query('select public.app_photo_people_phone() v')).then(r=>r.rows[0].v);
  const person=nm=>owner(c=>c.query('insert into public.app_photo_people(workspace_id,name) values ($1,$2) returning id',[WS_A,nm])).then(r=>r.rows[0].id);
  const group=()=>owner(c=>c.query('insert into public.app_photo_clusters(workspace_id) values ($1) returning id',[WS_A])).then(r=>r.rows[0].id);
  const face=async(key,box,state,{p=null,g=null,c=null,no=0,day=DAY,old=false}={})=>{const id=(await owner(x=>x.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,embedding,model_ver,quality,state,person_id,cluster_id,cand_person_id,taken_day)
     values ($1,$2,$3,$4,$5,$6,'sface:1',0.5,$7,$8,$9,$10,$11) returning id`,[WS_A,key.startsWith('ms:')?'phone':'onedrive',key,no,box,state==='ignored'?null:Buffer.alloc(128,1),state,p,g,c,day]))).rows[0].id;
   if(old)await pool.query("update public.app_photo_faces set created_at=now()-interval '2 days' where id=$1",[id]);return id;};
  const one=async id=>(await rows('select source,item_key,state,person_id,cluster_id,cand_person_id,gone_at is not null as gone,moved_key from public.app_photo_faces where id=$1',[id]))[0];
  const od=(id,name,size,{day=DAY,folder='F1',ws=WS_A,trashed=null}={})=>pool.query('insert into public.app_onedrive_photos(workspace_id,item_id,parent_id,name,taken_day,size_bytes,trashed_at) values ($1,$2,$3,$4,$5,$6,$7)',[ws,id,folder,name,day,size,trashed]);
  const wipe=()=>pool.query('delete from public.app_photo_faces;delete from public.app_photo_people;delete from public.app_photo_clusters;delete from public.app_onedrive_photos;delete from public.app_onedrive_folders;delete from public.app_onedrive_connections');
  const B1=[100,100,200,220],B2=[500,300,640,480];

  await t.test('plan and flow: passes the workflow rules, dry-run leaves nothing, rollback returns',async()=>{
   const plan=prepareMigration({mode:'apply',version:STEM.slice(0,14),runId:'1',root});assert.equal(plan.flow,'full');
   const summary=await read('docs/'+STEM+'.summary.md');for(const w of ['무엇이 바뀌나','잘못되면','되돌리는 법'])assert.match(summary,new RegExp('^'+w+':','m'));
   assert.equal((await run(STEM,'dry-run','9')).ok,false,'찾는 말 거르기(20270217000000)가 먼저');await pool.query(WORD_SHOWN_APPLIED);
   const snap=await read('docs/'+STEM+'.snapshot.sql'),before=(await pool.query(snap)).rows;
   for(const r of await readOnly(await read('docs/'+STEM+'.precheck.sql')))assert.equal(r.value,'예',r.item);
   const dry=await run(STEM,'dry-run','1');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snap)).rows,before);
   const first=await run(STEM,'apply','2');assert.equal(first.ok,true,first.summary);
   for(const r of await readOnly(await read('docs/'+STEM+'.postcheck.sql')))assert.equal(r.value,'예',r.item);
   await pool.query(await read('docs/'+STEM+'.rollback.sql'));assert.deepEqual((await pool.query(snap)).rows,before);
   assert.equal((await run(STEM,'apply','3')).ok,true);assert.equal((await list()).marks,true);
  });

  await t.test('deleted photos leave every list and count; restoring brings back names and nots untouched',async()=>{
   const a=await person('가짜사람1'),b=await person('가짜사람2'),g=await group();
   const cover=await face('ms:1',B1,'me',{p:a});await face('ms:2',B1,'auto',{p:a,day:'2026-01-02'});await face('ms:1',B2,'auto',{p:b,no:1});await face('ms:3',B1,'pending',{c:a,day:'2026-01-03'});
   for(const k of [4,5,6])await face('ms:'+k,B1,'cluster',{g,day:'2026-02-0'+k});
   await owner(c=>c.query('update public.app_photo_people set cover_face_id=$1 where id=$2',[cover,a]));
   const before=await list(),all=JSON.stringify(await rows('select id,state,person_id,cluster_id,cand_person_id from public.app_photo_faces order by id'));
   assert.deepEqual(await phone(),{live:[1,2,3,4,5,6],gone:[],bare:[1,2,3,4,5,6]});
   assert.deepEqual(await sync(['ms:1','ms:3','ms:6'],[]),{gone:4,back:0,moved:0});
   const v=await list(),of=id=>v.people.find(p=>p.id===id);
   assert.deepEqual([of(a).photos,of(a).asks,of(a).cover.k,of(b).photos,of(b).cover,v.groups.length],[1,0,'ms:2',0,null,0]);
   const find=()=>owner(c=>c.query("select public.app_photo_people_find($1,'{}',null,null,100) v",[JSON.stringify([[a]])])).then(r=>r.rows[0].v.items.map(x=>x.k));
   assert.deepEqual(await find(),['ms:2']);assert.deepEqual((await owner(c=>c.query('select public.app_photo_people_with($1) v',[a]))).rows[0].v,[]);
   assert.deepEqual((await phone()).gone,[1,3,6]);assert.deepEqual(await sync(['ms:1'],[]),{gone:0,back:0,moved:0},'이미 아는 것은 다시 세지 않는다');
   assert.deepEqual(await sync([],['ms:1','ms:3','ms:6']),{gone:0,back:4,moved:0});
   assert.deepEqual(await list(),before);assert.equal(JSON.stringify(await rows('select id,state,person_id,cluster_id,cand_person_id from public.app_photo_faces order by id')),all);await wipe();
  });

  await t.test('name + word: words that are not shown do not match, words the user added do',async()=>{
   const a=await person('가짜사람1');for(const k of [1,2,3,4,5])await face('ms:'+k,B1,'auto',{p:a,day:'2026-03-0'+k});
   await pool.query(`create policy words_test on public.app_photo_words for select to authenticated using (workspace_id='${WS_A}');
     insert into public.app_photo_words(workspace_id,source,item_key,word_key,origin,label,score) values
      ('${WS_A}','phone','ms:1','바다','auto','clip:v1:scene-1',0.4),('${WS_A}','phone','ms:2','바다','auto','mlkit:sea',0.9),('${WS_A}','phone','ms:3','바다','auto','clip:v1:scene-1',0.004),('${WS_A}','phone','ms:4','바다','me',null,null)`);
   const find=words=>owner(c=>c.query('select public.app_photo_people_find($1,$2,null,null,100) v',[JSON.stringify([[a]]),words])).then(r=>r.rows[0].v.items.map(x=>x.k).sort());
   assert.deepEqual(await find(['바다']),['ms:1','ms:4']);assert.equal((await find([])).length,5,'낱말이 없으면 그대로');
   await pool.query('drop policy words_test on public.app_photo_words;delete from public.app_photo_words');await wipe();
  });

  await t.test('moved on the phone: same boxes carry the name, the nots, the cover; nothing is counted twice',async()=>{
   const a=await person('가짜사람1'),b=await person('가짜사람2'),g=await group();
   const o1=await face('ms:10',B1,'me',{p:a}),o2=await face('ms:10',B2,'pending',{no:1}),o3=await face('ms:11',[300,300,420,440],'auto',{p:b});
   await owner(c=>c.query('insert into public.app_photo_face_nots(workspace_id,face_id,person_id) values ($1,$2,$3)',[WS_A,o2,b]));await owner(c=>c.query('update public.app_photo_people set cover_face_id=$1 where id=$2',[o1,a]));
   const n1=await face('ms:900',B1,'cluster',{g}),n2=await face('ms:900',B2,'auto',{p:b,no:1}),n3=await face('ms:901',[300,300,420,440],'cluster',{g});
   assert.deepEqual(await sync(['ms:10','ms:11'],[]),{gone:3,back:0,moved:2});
   assert.deepEqual(await one(n1),{source:'phone',item_key:'ms:900',state:'me',person_id:a,cluster_id:null,cand_person_id:null,gone:false,moved_key:null});
   assert.equal((await one(n2)).person_id,null,'아니라고 한 사람이면 뺀다');assert.equal((await rows('select count(*)::int n from public.app_photo_face_nots where face_id=$1 and person_id=$2',[n2,b]))[0].n,1);
   assert.deepEqual([(await one(n3)).state,(await one(n3)).person_id],['auto',b]);assert.equal((await one(o3)).moved_key,'ms:901');
   const v=await list();assert.deepEqual(v.people.map(p=>p.photos),[1,1]);assert.equal(v.people.find(p=>p.id===a).cover.id,n1,'고른 대표도 따라간다');
   assert.equal((await sync([],[])).moved,0,'한 번 이은 것은 다시 잇지 않는다');await wipe();
  });

  await t.test('only when exactly one fits: two fits, another day, an older neighbour and a changed file are not linked; the user choice on the new photo wins',async()=>{
   const a=await person('가짜사람1'),b=await person('가짜사람2'),near=B1.map(x=>x+6);
   await face('ms:20',B1,'me',{p:a,old:true});const t1=await face('ms:21',B1,'pending'),t2=await face('ms:22',B1,'pending');
   assert.equal((await sync(['ms:20'],[])).moved,0,'둘 이상');assert.equal((await one(t1)).person_id??(await one(t2)).person_id,null);await pool.query('delete from public.app_photo_faces');
   await face('ms:23',B1,'me',{p:a,old:true});await face('ms:24',B1,'pending',{day:'2026-05-17'});assert.equal((await sync(['ms:23'],[])).moved,0,'다른 날');await pool.query('delete from public.app_photo_faces');
   await face('ms:25',B1,'me',{p:a,old:true});await face('ms:26',near,'pending',{old:true});assert.equal((await sync(['ms:25'],[])).moved,0,'함께 있던 이어 찍은 옆 사진');await pool.query('delete from public.app_photo_faces');
   await face('ms:27',B1,'me',{p:a,old:true});const late=await face('ms:28',near,'me',{p:b});assert.equal((await sync(['ms:27'],[],{'ms:27':sigOf('a.jpg',5)})).moved,1,'거의 같은 상자·나중에 들어온 하나');assert.equal((await one(late)).person_id,b,'새 사진에서 이미 정한 사람이 이긴다');await pool.query('delete from public.app_photo_faces');
   await face('ms:29',B1,'me',{p:a,old:true});await face('ms:30',near,'pending');assert.equal((await sync(['ms:29'],[],{'ms:29':sigOf('a.jpg',5),'ms:30':sigOf('b.jpg',6)})).moved,0,'지문이 다르면 거의 같아도 다른 사진');await wipe();
  });

  await t.test('same file left only in OneDrive: boxes, name and nots are carried without a scan; off folder and trash are not',async()=>{
   const a=await person('가짜사람1'),b=await person('가짜사람2');
   await pool.query("insert into public.app_onedrive_connections values ($1,now())",[WS_A]);await pool.query("insert into public.app_onedrive_folders(workspace_id,item_id,enabled) values ($1,'F1',true),($1,'F0',false)",[WS_A]);
   await od('D1','Photo_A.JPG',700);await od('D2','photo_b.jpg',800,{folder:'F0'});await od('D3','photo_c.jpg',900,{trashed:'2026-06-01'});
   const f=await face('ms:30',B1,'me',{p:a});await owner(c=>c.query('insert into public.app_photo_face_nots(workspace_id,face_id,person_id) values ($1,$2,$3)',[WS_A,f,b]));await face('ms:31',B1,'auto',{p:a});await face('ms:32',B2,'auto',{p:a});
   assert.deepEqual(await sync(['ms:30','ms:31','ms:32'],[],{'ms:30':sigOf('photo_a.jpg',700),'ms:31':sigOf('photo_b.jpg',800),'ms:32':sigOf('photo_c.jpg',900)}),{gone:3,back:0,moved:1});
   const made=await rows("select id,box,state,person_id from public.app_photo_faces where source='onedrive'");assert.deepEqual(made.map(x=>[x.box,x.state,x.person_id]),[[B1,'me',a]]);
   assert.equal((await rows('select count(*)::int n from public.app_photo_face_nots where face_id=$1 and person_id=$2',[made[0].id,b]))[0].n,1);assert.equal((await list()).people[0].photos,1);
   await pool.query("update public.app_onedrive_folders set enabled=true where item_id='F0'");assert.equal((await sync()).moved,1,'폴더를 켜면 다음에 잇는다');await wipe();
  });

  await t.test('OneDrive rows: judged only by a complete index; trash marks and restore revives; moving folders and switching one off change nothing',async()=>{
   const a=await person('가짜사람1'),x=await face('D1',B1,'me',{p:a}),y=await face('D2',B1,'auto',{p:a,day:'2026-05-20'});
   assert.deepEqual(await sync(),{gone:0,back:0,moved:0},'연결 없음');
   await pool.query('insert into public.app_onedrive_connections values ($1,null)',[WS_A]);await od('D1','a.jpg',5);assert.equal((await sync()).gone,0,'받는 중');
   await pool.query('delete from public.app_onedrive_photos;update public.app_onedrive_connections set index_done_at=now()');assert.equal((await sync()).gone,0,'빈 색인');
   await od('D1','a.jpg',5);await od('D2','b.jpg',6,{day:'2026-05-20'});await pool.query("insert into public.app_onedrive_folders(workspace_id,item_id,enabled) values ($1,'F1',false)",[WS_A]);assert.equal((await sync()).gone,0,'꺼 둔 폴더');
   await pool.query("update public.app_onedrive_photos set parent_id='F9' where item_id='D1'");assert.equal((await sync()).gone,0,'폴더 옮기기(번호 그대로)');
   await pool.query("update public.app_onedrive_photos set trashed_at=now() where item_id='D2'");assert.equal((await sync()).gone,1);assert.equal((await one(y)).gone,true);assert.equal((await one(x)).gone,false);assert.equal((await list()).people[0].photos,1);
   await pool.query('update public.app_onedrive_connections set index_done_at=null');assert.deepEqual(await sync(),{gone:0,back:0,moved:0});
   await pool.query("update public.app_onedrive_connections set index_done_at=now();update public.app_onedrive_photos set trashed_at=null");assert.equal((await sync()).back,1);assert.equal((await list()).people[0].photos,2);await wipe();
  });

  await t.test('owner only, feature only, bad input refused, other workspaces index never leaks',async()=>{
   await face('ms:1',B1,'pending');const stranger=fn=>as('authenticated',STRANGER,fn);
   await pool.query('insert into public.app_onedrive_connections values ($1,now())',[WS_A]);await od('D1','a.jpg',5);
   await assert.rejects(sync(['ms:1'],[],null,stranger),/PHOTO_PEOPLE_SYNC_DENIED/);assert.deepEqual(await phone(stranger),{live:[],gone:[],bare:[]});
   assert.equal((await stranger(c=>c.query("select * from private.app_photo_people_drive('{D1}','{2026-05-16}')"))).rows.length,0);assert.equal((await owner(c=>c.query("select * from private.app_photo_people_drive('{D1}','{}')"))).rows[0].sig,sigOf('a.jpg',5));
   for(const role of ['anon','service_role'])for(const q of ['select public.app_photo_people_phone()',"select public.app_photo_people_sync(null,null,null)","select * from private.app_photo_people_drive('{}','{}')"])await assert.rejects(as(role,OWNER,c=>c.query(q)),/permission denied/);
   for(const bad of [['D1'],['ms:x'],[null]])await assert.rejects(sync(bad,[]),/INPUT_INVALID/);await assert.rejects(sync([],[],'[]'),/INPUT_INVALID/);
   await pool.query("delete from public.app_operator_features where workspace_id=$1",[WS_A]);await assert.rejects(sync(['ms:1'],[]),/DENIED/);await pool.query("insert into public.app_operator_features values ($1,'photo_people')",[WS_A]);await wipe();
  });

  await t.test('a wedding day: 800 photos with 3 faces each renumbered at once among 15,000 rows, in seconds',async()=>{
   const a=await person('가짜사람1');
   const add=(from,n,state,p,days)=>owner(c=>c.query(`insert into public.app_photo_faces(workspace_id,source,item_key,face_no,box,model_ver,quality,state,person_id,taken_day)
     select $1,'phone','ms:'||($2::int+i),j,array[x,y,x+90,y+110]::smallint[],'sface:1',0.5,$4,$5,date '2026-05-16'+(case when $6::int=1 then 0 else 1+i%$6::int end)
       from generate_series(1,$3::int) i cross join generate_series(0,2) j cross join lateral (select (i*7919+j*331)%880 as x,(i*6271+j*173)%870 as y) b`,[WS_A,from,n,state,p,days]));
   await add(0,800,'auto',a,1);await add(100000,800,'pending',null,1);await add(200000,3400,'pending',null,300);
   const t0=Date.now(),r=await sync(Array.from({length:800},(_,i)=>'ms:'+(i+1)),[]),ms=Date.now()-t0;
   assert.equal(r.gone,2400);assert.equal(r.moved,800);assert.ok(ms<8000,`${ms}ms`);assert.equal((await list()).people[0].photos,800);
   const t1=Date.now();await sync([],[]);assert.ok(Date.now()-t1<2000);t.diagnostic(`link ${ms}ms, again ${Date.now()-t1}ms`);await wipe();
  });
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});

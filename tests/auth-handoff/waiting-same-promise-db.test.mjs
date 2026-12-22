// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up names).
// 요청 #4960: 20261222180000_waiting_same_promise — 잊지 말기 '기다리는 것'에 같은 약속이 두 줄 뜨지 않게.
// - 고치기 전: 출처(source_ref)만 다르면 같은 사람·같은 글이 두 줄이 된다(고장 재현).
// - 정리: 기다리는 중인 겹친 줄만 가장 새로 말한 줄 하나로(지우지 않음), 다른 사람·다른 약속·닫은 줄·남의 작업공간은 그대로.
// - 넣기 함수: 기한·말한 날 새로 고침, 기한 없으면 유지, 옛 메시지는 안 덮음, 닫은 뒤 새 메시지는 새 줄, 동시에 와도 한 줄, 기능 없는 작업공간·다른 역할 거절.
// - rollback 파일: 치운 줄이 다시 기다리는 중으로, 새 함수·칸·기록만 없어지고 다시 적용 가능.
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
import {prepareMigration,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const STEM='20261222180000_waiting_same_promise',MIG='supabase/migrations/';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const OWNER='20000000-0000-4000-8000-000000000001',WS='21000000-0000-4000-8000-000000000001',WS_B='21000000-0000-4000-8000-000000000002',WS_OFF='21000000-0000-4000-8000-000000000003';
const BASE=`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
 grant usage on schema public to anon,authenticated,service_role;
 alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
 create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text primary key,statements text[],name text);
 create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated;
 create schema private; grant usage on schema private to authenticated,service_role;
 create table public.app_workspaces(id uuid primary key,owner_id uuid); create table public.app_feed_items(id uuid primary key);
 create table public.app_operator_features(workspace_id uuid,feature text,primary key(workspace_id,feature));
 revoke all on public.app_workspaces,public.app_operator_features,public.app_feed_items from public,anon,authenticated,service_role;
 create function private.app_is_workspace_owner(p uuid) returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.app_workspaces w where w.id=p and w.owner_id=(select auth.uid())) $$;
 create function private.app_workspace_has_feature(p uuid,f text) returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.app_operator_features o where o.workspace_id=p and o.feature=f) $$;
 create role supabase_read_only_user login bypassrls; grant pg_read_all_data to supabase_read_only_user;
 insert into public.app_workspaces values('${WS}','${OWNER}'),('${WS_B}',null),('${WS_OFF}',null);
 insert into public.app_operator_features values('${WS}','telegram'),('${WS}','calls'),('${WS_B}','telegram');`;

test('기다리는 것: 같은 약속은 한 줄(정리·넣기·동시·되돌리기)',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'waiting-same-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(BASE);await pool.query(await read(MIG+'20261216200000_waiting_items.sql'));
  const docs=Object.fromEntries(await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(async k=>[k.split('.')[0],await read('docs/'+STEM+'.'+k)])));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const query=async(sql,o={})=>{if(o.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version:STEM.slice(0,14),runId:id,root}),query,{saveSnapshot:async()=>{}});
  const values=async sql=>Object.fromEntries((await readOnly(sql)).map(r=>[r.item,r.value]));
  const as=async(role,fn,sub='')=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub]);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  let n=0;
  const seed=async(what,o={})=>(await pool.query(`insert into public.app_waiting_items(workspace_id,origin,who_key,who_name,what,due_day,said_day,source_ref,status,decided_at,remind_at,created_at)
   values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,[o.ws||WS,o.origin||'telegram',o.key===undefined?'k1':o.key,o.name||'가상 위원장',what,o.due||null,o.said||'2026-12-18','wait:tg:s:'+(++n),o.status||'waiting',o.decided||null,o.remind||null,o.created||`${o.said||'2026-12-18'}T03:00:00Z`])).rows[0].id;
  const row=async id=>(await pool.query('select *,due_day::text due,said_day::text said from public.app_waiting_items where id=$1',[id])).rows[0];
  const fingerprint=async()=>(await pool.query("select md5(string_agg(to_jsonb(x)::text,'|' order by id)) h from public.app_waiting_items x")).rows[0].h;

  // 고장 재현 자료: 출처만 다른 같은 약속(기한만 다름) — 지금 표는 둘 다 받는다.
  const old=await seed('가상 요구안 초안 보내 주기',{due:'2026-12-20',said:'2026-12-17',remind:'2026-12-28T23:00:00Z'}),fresh=await seed('가상 요구안 초안 보내주기.',{due:'2026-12-23',said:'2026-12-19'});
  const noDue=await seed('가상 회의록 정리',{said:'2026-12-19'}),withDue=await seed('가상 회의록 정리하기',{said:'2026-12-16',due:'2026-12-21'});
  const kept=[await seed('가상 요구안 초안 보내 주기',{key:'k2'}),await seed('가상 요구안 최종안 보내 주기'),await seed('가상 요구안 초안 보내 주기',{status:'received',decided:'2026-12-18T05:00:00Z'}),
   await seed('가상 요구안 초안 보내 주기',{ws:WS_B}),await seed('가상 자료 보내기',{key:null,name:'A'}),await seed('가상 자료 보내기',{key:null,name:'A'}),
   await seed('1/23 자료 보내기'),await seed('12/3 자료 보내기'),await seed('가상 자료 보내기',{key:null,name:'가상 국장'}),await seed('가상 자료 보내기',{key:null,name:'가상 국장',origin:'call'})];
  assert.equal((await pool.query("select count(*)::int c from public.app_waiting_items where workspace_id=$1 and who_key='k1' and status='waiting' and what like '가상 요구안 초안%'",[WS])).rows[0].c,2,'고치기 전: 같은 약속이 두 줄');
  const before=await Promise.all(kept.map(row));

  await t.test('파일 검사와 dry-run(아무것도 안 바꿈) → apply → 사후 확인, 두 번째 apply 거절',async()=>{
   for(const k of ['precheck','postcheck','snapshot'])assert.equal(checkSQL(docs[k]).baselineNull,false);
   assert.equal(docs.summary.trim().split('\n').length,3);
   const f=await fingerprint(),pre=await values(docs.precheck);
   assert.equal(pre['duplicate rows to merge'],'2');
   assert.equal((await run('dry-run','1')).ok,true);assert.equal(await fingerprint(),f);
   assert.equal((await run('apply','2')).ok,true);
   const post=await values(docs.postcheck);
   assert.equal(post['duplicate rows left'],'0');assert.equal(post['merged rows'],'2');assert.equal(post['all rows'],pre['all rows'],'지운 줄 없음');
   for(const [k,v] of Object.entries(post))assert.notEqual(v,'아니오',k);
   assert.equal((await run('apply','3')).ok,false);
  });

  await t.test('정리: 가장 새로 말한 줄만 남고 나머지는 상태로 치움, 없는 기한·다시 알림은 이어받음, 다른 것은 그대로',async()=>{
   const o=await row(old),f=await row(fresh);
   assert.deepEqual([o.status,o.merged_into,o.auto_closed],['dropped',fresh,false]);
   assert.deepEqual([f.status,f.due,f.remind_at.toISOString()],['waiting','2026-12-23','2026-12-28T23:00:00.000Z']);
   assert.equal((await row(withDue)).merged_into,noDue);assert.equal((await row(noDue)).due,'2026-12-21');
   const after=await Promise.all(kept.map(row));
   after.forEach((r,i)=>{assert.equal(r.merged_into,null);assert.deepEqual([r.status,r.due,r.updated_at],[before[i].status,before[i].due,before[i].updated_at]);});
  });

  await t.test('같은 글 맞추기: 공백·문장부호·끝말만, 다른 뜻은 다르게',async()=>{
   const key=async w=>(await pool.query('select private.app_waiting_same_text($1) k',[w])).rows[0].k;
   const base=await key('요구안 초안 보내 주기');
   for(const w of ['요구안 초안 보내주기.','요구안 초안 보내기','요구안 초안 보내 줌','요구안 초안 보내 드리기','요구안 초안 보내 주기로 함','요구안  초안(보내 주기)'])assert.equal(await key(w),base,w);
   assert.equal(await key('일정 확인해 주기'),await key('일정 확인'));
   for(const [a,b] of [['요구안 초안 보내 주기','요구안 최종안 보내 주기'],['1/23 자료','12/3 자료'],['1차 자료 보내기','2차 자료 보내기'],['자료 보내기','자료 받기'],['자료 보내기','자료 보내지 않기'],['10% 안 보내기','10 안 보내기'],['자료 보내기','회의 자료 보내기']])assert.notEqual(await key(a),await key(b),a+' / '+b);
   assert.equal(await key('...'),'...');assert.equal(await key('주기'),'주기');
  });

  const save=(rows,ws=WS,role='service_role')=>as(role,c=>c.query('select public.app_waiting_save($1,$2) r',[ws,JSON.stringify(rows)])).then(r=>r.rows[0].r);
  const msg=(what,at,o={})=>({origin:'telegram',who_key:'p1',who_name:'가상 총무',what,due_day:null,said_day:at.slice(0,10),said_at:at,source_ref:'wait:tg:n:'+(++n),...o});
  const list=async what=>(await pool.query("select *,due_day::text due,said_day::text said from public.app_waiting_items where workspace_id=$1 and who_key='p1' and what like $2 order by said_at",[WS,what+'%'])).rows;

  await t.test('다시 나오면 기한·말한 날만 새로, 기한 없으면 유지, 옛 메시지·같은 메시지는 안 덮음',async()=>{
   assert.deepEqual(await save([msg('가상 명단 보내 주기','2026-12-20T01:00:00Z',{due_day:'2026-12-22'})]),{added:1,renewed:0,skipped:0});
   const second=msg('가상 명단 보내주기','2026-12-21T01:00:00Z',{due_day:'2026-12-25'});
   assert.deepEqual(await save([second]),{added:0,renewed:1,skipped:0});
   let l=await list('가상 명단');assert.equal(l.length,1);assert.deepEqual([l[0].due,l[0].said,l[0].source_ref,l[0].what],['2026-12-25','2026-12-21',second.source_ref,'가상 명단 보내 주기']);
   await save([msg('가상 명단 보내 주기','2026-12-21T02:00:00Z')]);
   l=await list('가상 명단');assert.deepEqual([l.length,l[0].due],[1,'2026-12-25'],'기한 없는 새 말은 있던 기한 유지');
   assert.deepEqual(await save([msg('가상 명단 보내 주기','2026-12-19T01:00:00Z',{due_day:'2026-12-19'})]),{added:0,renewed:0,skipped:1});
   assert.deepEqual(await save([{...second,source_ref:'wait:tg:n:again'}]),{added:0,renewed:0,skipped:1});
   l=await list('가상 명단');assert.deepEqual([l.length,l[0].due],[1,'2026-12-25']);
   assert.deepEqual(await save([msg('가상 명단 2차 보내 주기','2026-12-21T03:00:00Z')]),{added:1,renewed:0,skipped:0},'비슷하지만 다른 약속');
  });

  await t.test('[받음]·[됐어] 뒤: 그 앞 메시지는 다시 안 넣고, 그 뒤 새 메시지는 새 줄. 저절로 받음은 말한 때 기준',async()=>{
   for(const [what,status] of [['가상 답변 주기','received'],['가상 견적 보내기','dropped']]){
    await save([msg(what,'2026-12-20T01:00:00Z')]);const id=(await list(what))[0].id;
    await as('authenticated',c=>c.query("update public.app_waiting_items set status=$2,decided_at='2026-12-20T05:00:00Z',updated_at=now() where id=$1",[id,status]),OWNER);
    assert.deepEqual(await save([msg(what,'2026-12-20T01:00:00Z')]),{added:0,renewed:0,skipped:1},'같은 옛 메시지');
    assert.deepEqual(await save([msg(what,'2026-12-20T06:00:00Z')]),{added:1,renewed:0,skipped:0},'닫은 뒤 새 메시지');
    assert.deepEqual((await list(what)).map(r=>r.status),[status,'waiting']);
   }
   await save([msg('가상 사진 보내기','2026-12-20T01:00:00Z')]);
   await as('service_role',c=>c.query("update public.app_waiting_items set status='received',auto_closed=true,decided_at='2026-12-20T09:00:00Z',updated_at=now() where workspace_id=$1 and source_ref=$2",[WS,'wait:tg:n:'+n]));
   assert.deepEqual(await save([msg('가상 사진 보내기','2026-12-20T01:00:00Z')]),{added:0,renewed:0,skipped:1});
   assert.deepEqual(await save([msg('가상 사진 보내기','2026-12-20T08:00:00Z')]),{added:1,renewed:0,skipped:0},'받은 뒤 한 새 약속이 수집 시각보다 앞서도 살아남음');
  });

  await t.test('동시에 들어온 두 묶음도 한 줄, 한 묶음 안 겹침도 한 줄',async()=>{
   await Promise.all(Array.from({length:8},(_,i)=>save([msg('가상 도면 보내기',`2026-12-21T0${i}:00:00Z`,{due_day:`2026-12-2${i+1}`})])));
   let l=await list('가상 도면');assert.deepEqual([l.length,l[0].due],[1,'2026-12-28'],'가장 새 메시지의 기한');
   assert.deepEqual(await save([msg('가상 표 보내기','2026-12-21T02:00:00Z',{due_day:'2026-12-24'}),msg('가상 표 보내 주기','2026-12-21T01:00:00Z',{due_day:'2026-12-23'})]),{added:1,renewed:1,skipped:0});
   l=await list('가상 표');assert.deepEqual([l.length,l[0].due],[1,'2026-12-24']);
  });

  await t.test('이름 모르는 라벨은 합치지 않음, 기능 없는 작업공간·다른 역할·틀린 모양 거절, 권한 안 넓어짐',async()=>{
   assert.deepEqual(await save([msg('가상 파일 보내기','2026-12-21T01:00:00Z',{who_key:null,who_name:'B'}),msg('가상 파일 보내기','2026-12-21T02:00:00Z',{who_key:null,who_name:'B'})]),{added:2,renewed:0,skipped:0});
   await assert.rejects(save([msg('가상 글','2026-12-21T01:00:00Z')],WS_OFF),/OPERATOR_FEATURE_REQUIRED/);
   for(const role of ['authenticated','anon'])await assert.rejects(save([],WS,role),/permission denied/);
   await assert.rejects(save([{...msg('가상 글','2026-12-21T01:00:00Z'),said_at:null}]),/WAITING_BAD_INPUT/);
   await assert.rejects(as('service_role',c=>c.query("update public.app_waiting_items set due_day='2027-01-01' where workspace_id=$1",[WS])),/permission denied/);
   await assert.rejects(as('authenticated',c=>c.query('update public.app_waiting_items set merged_into=null where workspace_id=$1',[WS]),OWNER),/permission denied/);
  });

  await t.test('되돌리기: 치운 줄이 다시 기다리는 중, 새 것만 없어지고 다시 적용 가능',async()=>{
   await pool.query("update public.app_waiting_items set status='received',decided_at=now() where id=$1",[noDue]);
   const total=(await pool.query('select count(*)::int c from public.app_waiting_items')).rows[0].c;
   await query(docs.rollback);
   assert.equal((await row(old)).status,'waiting');assert.equal((await row(withDue)).status,'dropped','남긴 줄을 받음 했으면 함께 닫힌 채');
   assert.equal((await pool.query('select count(*)::int c from public.app_waiting_items')).rows[0].c,total);
   const pre=await values(docs.precheck);for(const [k,v] of Object.entries(pre))assert.notEqual(v,'아니오',k);
   assert.equal((await run('apply','4')).ok,true);
  });
 }finally{await closePool(pool).catch(()=>{});await cluster.stop().catch(()=>{});}
});

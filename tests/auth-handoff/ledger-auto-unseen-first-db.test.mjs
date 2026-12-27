// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up names).
// 요청 #4991(자동 기록에서 빠지는 것): 20261227090000_ledger_auto_unseen_first — '아직 안 본 글'을 먼저 고르고 오래된 것부터 준다.
// - 파일: 확장 규칙 통과(DEFINER 없음), dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 모두 예, 두 번째 apply 거절, rollback 뒤 앞 판으로 돌아가고 다시 적용 가능.
// - 빠지던 것: 개인본 21번째, 최근 200줄 밖으로 밀린 노트를 이제 고른다(앞 판 함수에서는 빠짐).
// - 고르기: 가짜 자료 여러 판에서 범위·조건·처리 표 비교가 Edge 시험의 가짜(ledger-unseen-fake.mjs)와 같다. 마이크로초까지 견준다.
// - 권한: 남의 작업공간·비로그인·service_role 거절, 통화 정책이 막으면 통화 없음, 본문은 답에 없음.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,PROJECT_A,PROJECT_B,ORG_A,ORG_B} from './basket4-fixture.mjs';
import {prerequisites as recordOnePrereq} from './record-one-fixture.mjs';
import {unseenFake} from '../security/helpers/ledger-unseen-fake.mjs';
import {prepareMigration,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const STEM='20261227090000_ledger_auto_unseen_first',VERSION=STEM.slice(0,14);
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const uuid=n=>`3a000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const CATS=['주간보고›개인 확정본'];
const T0=Date.parse('2026-12-01T00:00:00Z'),iso=s=>new Date(T0+s*1000).toISOString();
const SINCE=iso(0),CALL_SINCE=iso(100),WEEKLY_SINCE=iso(200);

// 함수가 읽는 칸만 흉내 낸 앞선 표. 정책은 '주인만' 모양.
const more=`
  create function private.app_is_owner_profile(p_user uuid) returns boolean language sql stable security definer set search_path = pg_catalog, public
  as $$ select p_user = (select auth.uid()) $$;
  revoke all on function private.app_is_owner_profile(uuid) from public, anon, authenticated;
  grant execute on function private.app_is_owner_profile(uuid) to authenticated, service_role;
  create table public.app_profiles(user_id uuid primary key, display_name text, job_title text, view_prefs jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
  alter table public.app_profiles enable row level security;
  create policy task12a_owner_all on public.app_profiles for all to authenticated using (private.app_is_owner_profile(user_id)) with check (private.app_is_owner_profile(user_id));
  create policy task12a_profile_self_select on public.app_profiles for select to authenticated using (user_id = (select auth.uid()));
  revoke all on public.app_profiles from public, anon, authenticated;
  grant select, update on public.app_profiles to authenticated;
  insert into public.app_profiles(user_id) values ('${OWNER}'), ('${STRANGER}');
  grant select on public.app_spaces to authenticated;
  alter table public.app_spaces enable row level security;
  create policy synthetic_owner on public.app_spaces for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`;
const columns=`
  alter table public.app_spaces add column if not exists owner_id uuid;
  alter table public.app_meetings add column if not exists transcript_text text, add column if not exists updated_at timestamptz;
  alter table public.app_notes add column if not exists kind text, add column if not exists title text, add column if not exists archived_at timestamptz,
    add column if not exists ai_export_allowed boolean, add column if not exists updated_at timestamptz;
  alter table public.app_feed_items add column if not exists source text, add column if not exists hidden_at timestamptz, add column if not exists created_at timestamptz, add column if not exists moved_at timestamptz;
  alter table public.app_documents add column if not exists category text, add column if not exists extraction_status text, add column if not exists extracted_at timestamptz;
  create table if not exists public.app_project_progress_updates(id uuid primary key, project_id uuid not null references public.app_spaces(id), summary text, created_at timestamptz);
  alter table public.app_project_progress_updates add column if not exists deleted_at timestamptz;
  alter table public.app_suborganization_updates add column if not exists deleted_at timestamptz;
  alter table public.app_business_records add column if not exists deleted_at timestamptz;
  alter table public.app_project_progress_updates enable row level security;
  revoke all on public.app_project_progress_updates from public, anon, authenticated, service_role;
  grant select on public.app_project_progress_updates to authenticated;
  grant select on public.app_meetings to authenticated;
  create policy unseen_test_owner on public.app_project_progress_updates for select to authenticated
    using (exists (select 1 from public.app_spaces s where s.id = project_id and private.app_is_workspace_owner(s.workspace_id)));
  update public.app_spaces set owner_id = case workspace_id when '${WS_A}' then '${OWNER}'::uuid else '${STRANGER}'::uuid end;
  -- 출처 칸끼리의 짝 검사는 여기서 보지 않는다(고르기 규칙만 본다).
  do $$ declare c record; begin
    for c in select conname, conrelid::regclass as t from pg_constraint where contype = 'c' and conrelid in ('public.app_suborganization_updates'::regclass, 'public.app_business_records'::regclass) loop
      execute format('alter table %s drop constraint %I', c.t, c.conname);
    end loop; end $$;`;

test('안 본 글 고르기 DB: 파일, 고르기 규칙, 권한, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ledger-unseen-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(recordOnePrereq);await pool.query(more);
  for(const f of ['20261021082000_ledger_schema','20261021150000_ledger_import','20261021190000_ledger_candidates','20261021234000_ledger_candidate_undo','20261024120000_ledger_auto_record','20261025110000_ledger_sources','20261109100000_record_one_org','20261109110000_record_one_biz','20261110213000_ledger_biz_records'])
   await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(columns);
  await pool.query(await read('supabase/migrations/20261223090000_ledger_auto_unseen.sql'));
  const mig=await read('supabase/migrations/'+STEM+'.sql');
  const docs=Object.fromEntries(await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(async k=>[k.split('.')[0],await read('docs/'+STEM+'.'+k)])));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version:VERSION,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,fn)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub]);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const unseen=(role=['authenticated',OWNER],ws=WS_A,since=SINCE)=>as(...role,c=>c.query('select public.app_auto_ledger_unseen($1,$2,$3,$4,$5) r',[ws,since,CALL_SINCE,WEEKLY_SINCE,CATS])).then(r=>r.rows[0].r);
  const allYes=async sql=>{for(const r of await readOnly(sql))if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);};

  await t.test('파일: 확장 규칙 통과, DEFINER·넓히는 권한 없음, 3줄 요약',()=>{
   for(const k of ['precheck','postcheck','snapshot'])assert.equal(checkSQL(docs[k]).baselineNull,false);
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:VERSION,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,0);}
   const l=docs.summary.trim().split('\n');assert.equal(l.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(l[i].startsWith(p)));
   assert.doesNotMatch(mig.replace(/--.*$/gm,''),/security definer|row level security|(alter|drop|create) policy|\bgrant [^;]*\bto (?:anon|public|service_role)\b|\bgrant [^;]*on table\b|rtw_/i);
  });

  const TABLES=['app_ledger_auto_sources','app_notes','app_meetings','app_suborganization_updates','app_project_progress_updates','app_business_records','app_feed_items','app_documents'];
  const clean=async()=>{await pool.query('set session_replication_role = replica; '+TABLES.map(x=>`delete from public.${x}`).join(';')+'; set session_replication_role = origin');};
  const runId=await as('authenticated',OWNER,c=>c.query('select public.app_auto_ledger_begin($1) r',[WS_A])).then(r=>r.rows[0].r.run_id);
  const seed=async(table,rows)=>{const c=await pool.connect();try{await c.query('set session_replication_role = replica');if(rows.length){const cols=Object.keys(rows[0]);await c.query(`insert into public.${table}(${cols}) select ${cols} from jsonb_populate_recordset(null::public.${table},$1::jsonb)`,[JSON.stringify(rows)]);}}finally{await c.query('set session_replication_role = origin');c.release();}};
  // 빠지던 모양: 개인본 23건(오래된 20건은 봄)·노트 230줄(최근 200줄은 봄, 오래된 30줄은 안 봄).
  const missed=async()=>{
   await clean();
   const docs=Array.from({length:23},(_,i)=>({id:uuid(7000+i),workspace_id:WS_A,category:CATS[0],extraction_status:'ready',extracted_at:iso(1000+i)}));
   const notes=Array.from({length:230},(_,i)=>({id:uuid(1000+i),workspace_id:WS_A,kind:'note',raw_text:'글',ai_export_allowed:true,updated_at:iso(1000+i)}));
   await seed('app_documents',docs);await seed('app_notes',notes);
   await seed('app_ledger_auto_sources',[...docs.slice(0,20).map(d=>({workspace_id:WS_A,source_kind:'weekly_personal',source_id:d.id,seen_updated_at:d.extracted_at,last_run_id:runId})),
    ...notes.slice(30).map(n=>({workspace_id:WS_A,source_kind:'note',source_id:n.id,seen_updated_at:n.updated_at,last_run_id:runId}))]);
   return {docs:docs.slice(20).map(d=>d.id),notes:notes.slice(0,30).map(n=>n.id)};
  };
  await t.test('앞 판 함수: 21번째 개인본과 최근 200줄 밖 노트가 빠진다(고치기 전 모양)',async()=>{
   await missed();assert.deepEqual((await unseen()).unseen,{});
  });

  await t.test('사전 확인 예 → dry-run 그대로 → apply → 사후 확인 예 → 두 번째 apply 거절',async()=>{
   const snap=(await pool.query(docs.snapshot)).rows;await allYes(docs.precheck);
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(docs.snapshot)).rows,snap);
   const ap=await run('apply','9982');assert.equal(ap.ok,true,ap.summary);await allYes(docs.postcheck);
   assert.equal((await run('apply','9983')).ok,false);
  });

  await t.test('새 함수: 빠지던 개인본·노트를 오래된 것부터 고른다. 상한을 넘으면 partial이고 다음 번에 이어진다',async()=>{
   const want=await missed();const got=await unseen();
   assert.deepEqual(got,{unseen:{weekly_personal:want.docs,note:want.notes},partial:false});
   await clean();
   const notes=Array.from({length:230},(_,i)=>({id:uuid(1000+i),workspace_id:WS_A,kind:'note',raw_text:'글',ai_export_allowed:true,updated_at:iso(1000+i)}));
   await seed('app_notes',notes);
   const first=await unseen();assert.equal(first.partial,true);assert.deepEqual(first.unseen.note,notes.slice(0,200).map(x=>x.id));
   await seed('app_ledger_auto_sources',notes.slice(0,200).map(x=>({workspace_id:WS_A,source_kind:'note',source_id:x.id,seen_updated_at:x.updated_at,last_run_id:runId})));
   assert.deepEqual(await unseen(),{unseen:{note:notes.slice(200).map(x=>x.id)},partial:false});
  });

  await t.test('고르기 규칙: 여러 판의 가짜 자료에서 범위·조건·처리 표 비교가 가짜 함수와 같다(상한을 넘는 판 포함, 고른 순서까지)',async()=>{
   let s=11;const rnd=n=>{s=(s*48271)%2147483647;return s%n;};
   const org2=uuid(1);await pool.query('insert into public.app_suborganizations(id,workspace_id) values($1,$2) on conflict do nothing',[org2,WS_A]);
   await pool.query('update public.app_profiles set view_prefs=$1 where user_id=$2',[JSON.stringify({category_roles:{weekly_personal:'보고›내 판'}}),OWNER]);
   let partials=0,picked=0;
   for(let round=0;round<12;round++){
    await clean();
    const big=round%4===3,times=new Set(),when=()=>{let v;do v=rnd(400000)-40000;while(times.has(v));times.add(v);return iso(v);};
    const many=(small,large)=>Array.from({length:big?large:rnd(small)+1},(_,i)=>i);
    const ws=()=>rnd(8)?WS_A:WS_B;
    const db={
     app_notes:many(40,260).map(i=>({id:uuid(1000+i),workspace_id:ws(),kind:['basket','note','diary','other'][rnd(4)],title:rnd(3)?null:'제목',raw_text:rnd(5)?'글':'',archived_at:rnd(8)?null:iso(1),ai_export_allowed:rnd(8)>0,updated_at:when()})),
     app_meetings:many(12,70).map(i=>({id:uuid(2000+i),workspace_id:ws(),transcript_text:[null,'','회의','회의'][rnd(4)],updated_at:when()})),
     app_suborganization_updates:many(30,460).map(i=>({id:uuid(3000+i),organization_id:[ORG_A,org2,ORG_B][rnd(3)],raw_text:'기록',occurred_at:when(),source_kind:[null,'user','feed','status_row','weekly_line'][rnd(5)]})),
     app_project_progress_updates:many(10,230).map(i=>({id:uuid(4000+i),project_id:rnd(6)?PROJECT_A:PROJECT_B,summary:'진행',created_at:when()})),
     app_business_records:many(10,230).map(i=>{const b=rnd(6)>0;return {id:uuid(5000+i),workspace_id:b?WS_A:WS_B,space_id:b?PROJECT_A:PROJECT_B,day:'2026-12-02',body:'사업',source_kind:rnd(4)?'user':'progress',updated_at:when()};}),
     app_feed_items:many(20,230).map(i=>({id:uuid(6000+i),workspace_id:ws(),title:'통화',source:rnd(6)?'call':'telegram',hidden_at:rnd(8)?null:iso(1),created_at:when(),moved_at:rnd(4)?null:when()})),
     app_documents:many(8,40).map(i=>({id:uuid(7000+i),workspace_id:ws(),category:[...CATS,'보고›내 판','다른 분류'][rnd(3)],extraction_status:rnd(5)?'ready':'pending',extracted_at:when()})),
    };
    for(const [table,rows] of Object.entries(db))await seed(table,rows);
    const seenOf=(kind,rows,at)=>rows.filter(()=>rnd(3)).map(r=>({workspace_id:WS_A,source_kind:typeof kind==='string'?kind:kind(r),source_id:r.id,seen_updated_at:rnd(4)?at(r):iso(-90000),last_run_id:runId}));
    const seen=[...seenOf(r=>r.kind==='diary'?'work':r.kind,db.app_notes.filter(r=>r.kind!=='other'),r=>r.updated_at),...seenOf('meeting',db.app_meetings,r=>r.updated_at),...seenOf('org_update',db.app_suborganization_updates,r=>r.occurred_at),
     ...seenOf('project_update',db.app_project_progress_updates,r=>r.created_at),...seenOf('biz_record',db.app_business_records,r=>r.updated_at),...seenOf('call',db.app_feed_items,r=>r.moved_at&&r.moved_at>r.created_at?r.moved_at:r.created_at),...seenOf('weekly_personal',db.app_documents,r=>r.extracted_at)];
    await seed('app_ledger_auto_sources',seen);
    const all={...db,app_ledger_auto_sources:seen,app_suborganizations:[{id:ORG_A,workspace_id:WS_A},{id:org2,workspace_id:WS_A}],
     app_spaces:(await pool.query('select id,workspace_id,owner_id from public.app_spaces')).rows,app_profiles:[{user_id:OWNER,view_prefs:{category_roles:{weekly_personal:'보고›내 판'}}}]};
    const visible={app_suborganization_updates:r=>r.organization_id!==ORG_B,app_project_progress_updates:r=>r.project_id!==PROJECT_B};
    const want=unseenFake(x=>all[x].filter(visible[x]??(()=>true)),{p_workspace_id:WS_A,p_since:SINCE,p_call_since:CALL_SINCE,p_weekly_since:WEEKLY_SINCE,p_weekly_categories:CATS},OWNER);
    const got=await unseen(),norm=o=>Object.fromEntries(Object.entries(o.unseen).sort());
    assert.deepEqual(norm(got),norm(want),'round '+round);assert.equal(got.partial,want.partial,'partial '+round);
    partials+=got.partial;picked+=Object.values(got.unseen).flat().length;
    assert.ok(!/글|회의|통화|사업|제목/.test(JSON.stringify(got)),'본문은 답에 없다');
   }
   assert.ok(picked>100);
  });

  await t.test('처리 표와 마이크로초까지 견준다: 같은 시각이면 본 것, 조금이라도 늦으면 안 본 것, 새 것이 없으면 빈 답',async()=>{
   await clean();
   await seed('app_notes',[{id:uuid(1),workspace_id:WS_A,kind:'note',raw_text:'글',ai_export_allowed:true,updated_at:'2026-12-02T00:00:00.123456Z'}]);
   await seed('app_ledger_auto_sources',[{workspace_id:WS_A,source_kind:'note',source_id:uuid(1),seen_updated_at:'2026-12-02T00:00:00.123456Z',last_run_id:runId}]);
   assert.deepEqual(await unseen(),{unseen:{},partial:false});
   await pool.query("update public.app_ledger_auto_sources set seen_updated_at='2026-12-02T00:00:00.123455Z'");
   assert.deepEqual(await unseen(),{unseen:{note:[uuid(1)]},partial:false});
  });

  await t.test('휴지통에 든 조직 기록·사업 기록·진행 기록은 고르지 않는다',async()=>{
   await clean();
   for(const del of [null,iso(9)]){const n=del?20:10;
    await seed('app_suborganization_updates',[{id:uuid(n),organization_id:ORG_A,raw_text:'기록',occurred_at:iso(5),deleted_at:del}]);
    await seed('app_project_progress_updates',[{id:uuid(n+1),project_id:PROJECT_A,summary:'진행',created_at:iso(5),deleted_at:del}]);
    await seed('app_business_records',[{id:uuid(n+2),workspace_id:WS_A,space_id:PROJECT_A,day:'2026-12-02',body:'사업',source_kind:'user',updated_at:iso(5),deleted_at:del}]);}
   assert.deepEqual((await unseen()).unseen,{org_update:[uuid(10)],project_update:[uuid(11)],biz_record:[uuid(12)]});
  });

  await t.test('권한: 남·비로그인·service_role 거절, 빈 인자 거절, 통화 정책이 막으면 통화 없음, 읽기 전용',async()=>{
   await clean();
   await seed('app_feed_items',[{id:uuid(2),workspace_id:WS_A,title:'통화',source:'call',created_at:iso(500)}]);
   assert.deepEqual((await unseen()).unseen,{call:[uuid(2)]});
   await assert.rejects(unseen(['authenticated',STRANGER]),/LEDGER_AUTO_NOT_OWNER/);
   await assert.rejects(unseen(['authenticated','']),/LEDGER_AUTO_NOT_OWNER/);
   for(const role of ['anon','service_role'])await assert.rejects(unseen([role,OWNER]),/permission denied/);
   await assert.rejects(unseen(undefined,WS_A,null),/LEDGER_AUTO_BAD_INPUT/);
   await pool.query('create policy test_no_calls on public.app_feed_items as restrictive for select to authenticated using (false)');
   assert.deepEqual((await unseen()).unseen,{});
   await pool.query('drop policy test_no_calls on public.app_feed_items');
  });

  await t.test('rollback: 함수를 앞 판으로 되돌리고 기록 1행만 지운다. 다시 적용할 수 있다',async()=>{
   await pool.query(docs.rollback);
   await missed();assert.deepEqual((await unseen()).unseen,{},'앞 판 동작으로 돌아간다');
   await assert.rejects(unseen(['anon',OWNER]),/permission denied/);
   await allYes(docs.precheck);
   const ap=await run('apply','9984');assert.equal(ap.ok,true,ap.summary);await allYes(docs.postcheck);
  });
 }finally{await closePool(pool);await cluster.stop();}
});

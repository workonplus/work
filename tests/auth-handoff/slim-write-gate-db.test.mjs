// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가상 자료).
// 이용자 기능 줄이기 PR 6(20261227070000_slim_users_write_gate, 이슈 #5071, 설계 docs/design/slim-users.md 3-3): 줄인 작업공간의 쓰기만 좁힌다.
// - 확장 규칙을 지나고, 시험 적용은 아무것도 안 바꾸며, 두 번째 적용은 거절. 전체 기능 줄이 통화 작업공간 한 곳에 정확히 하나가 아니면 멈춘다.
// - 읽기는 그대로(읽기 정책 수 그대로). 운영자(전체 기능) 작업공간은 쓰기도 그대로.
// - 줄인 작업공간: 사진 표 다섯은 넣기·고치기·지우기 거절, 업무 자료는 직접 지우기와 파일 바꾸기 칸·자료 정보 칸 고치기 거절.
//   남기는 화면이 쓰는 길(잇는 칸·종류·이름 고치기, 새 줄 넣기)은 그대로. 서버 키·서버 함수 안의 쓰기는 걸리지 않는다.
// - AI 연결 읽기 문지기는 전체 기능 작업공간만(본문은 한 묶음만 더해짐). rollback 뒤 snapshot이 적용 전과 같고 다시 적용된다.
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
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261227070000',name='slim_users_write_gate',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const PHOTO=['app_photo_tags','app_photo_tag_items','app_photo_alikes','app_photo_word_skips','app_photo_info_edits'];
const DOC_A='3d000000-0000-4000-8000-000000000001',DOC_B='3d000000-0000-4000-8000-000000000002';
// 운영과 같은 모양의 최소 바탕: 허용 표·기능 확인 함수(서버 키에는 실행 권한 없음), 업무 자료 표(주인 정책 + 휴지통 숨김), 사진 표 다섯(주인 정책), 앞 판 문지기.
const base=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated, service_role to postgres;
  create table public.app_operator_features(workspace_id uuid not null, feature text not null, primary key(workspace_id,feature));
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from anon, authenticated, service_role;
  create function private.app_workspace_has_feature(p_workspace uuid, p_feature text) returns boolean language sql stable security definer set search_path='' as $f$
    select p_workspace is not null and p_feature is not null and private.app_is_workspace_owner(p_workspace)
       and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = p_feature) $f$;
  revoke all on function private.app_workspace_has_feature(uuid,text) from public, anon, authenticated, service_role;
  grant execute on function private.app_workspace_has_feature(uuid,text) to authenticated;
  -- 한 번만 묻기 짝 함수(20261219060000_rls_owner_once와 같은 본문·권한).
  create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $f$
    select wm.workspace_id from public.app_workspace_members wm where wm.user_id = (select auth.uid()) and wm.role = 'owner' $f$;
  create function private.app_my_feature_workspaces(p_feature text) returns setof uuid language sql stable security definer set search_path='' as $f$
    select f.workspace_id from public.app_operator_features f where f.feature = p_feature and f.workspace_id in (select private.app_my_owner_workspaces()) $f$;
  revoke all on function private.app_my_owner_workspaces() from public, anon, authenticated, service_role;
  revoke all on function private.app_my_feature_workspaces(text) from public, anon, authenticated, service_role;
  grant execute on function private.app_my_owner_workspaces() to authenticated, service_role;
  grant execute on function private.app_my_feature_workspaces(text) to authenticated;
  insert into public.app_operator_features values ('${WS_A}','calls'),('${WS_A}','ai_no_cap');
  create table public.app_documents(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, title text, category text, file_id text, file_name text, drive_url text,
    mime_type text, file_size bigint, tags text[], document_date date, source text, description text, project_id uuid, organization_id uuid, meeting_id uuid, deleted_at timestamptz, updated_at timestamptz);
  alter table public.app_documents enable row level security;
  create policy task12a_owner_all on public.app_documents for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy app_documents_trash_hidden on public.app_documents as restrictive for all to public using (deleted_at is null) with check (deleted_at is null);
  revoke all on public.app_documents from anon;
  ${PHOTO.map(t=>`create table public.${t}(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, name text);
  alter table public.${t} enable row level security;
  create policy ${t.replace('app_','')}_owner_all on public.${t} for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  revoke all on public.${t} from anon;
  insert into public.${t}(workspace_id,name) values ('${WS_A}','가'),('${WS_B}','나');`).join('\n')}
  create table public.app_mcp_clients(workspace_id uuid, client_id text, kind text, enabled boolean, revoked_before timestamptz, client_key text,
    area_diary boolean, area_calls boolean, area_recordings boolean, area_basket boolean, area_family boolean, area_telegram boolean);
  alter table public.app_mcp_clients enable row level security;
  create function auth.jwt() returns jsonb language sql stable as $f$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $f$;
  create table public.app_mcp_read_log(workspace_id uuid, tool text, status text, client_key text, called_at timestamptz not null default now());
  alter table public.app_mcp_read_log enable row level security;
  create function private.app_mcp_locked_areas() returns text[] language sql stable set search_path='' as $f$ select array[]::text[] $f$;
  insert into public.app_mcp_clients values ('${WS_A}','claude-a','general',true,null,'k-a',true,true,true,true,true,true),('${WS_B}','claude-b','general',true,null,'k-b',true,true,true,true,true,true);
  insert into public.app_documents(id,workspace_id,title,file_id,tags) values ('${DOC_A}','${WS_A}','가','file-a','{}'),('${DOC_B}','${WS_B}','나','file-b','{}');
  -- 서버 함수(SECURITY DEFINER) 안에서 파일 칸을 고치는 길의 본보기.
  create function public.synthetic_server_replace(p_id uuid) returns void language sql security definer set search_path='' as $f$ update public.app_documents set file_id = 'server-new' where id = p_id $f$;
  revoke all on function public.synthetic_server_replace(uuid) from public, anon; grant execute on function public.synthetic_server_replace(uuid) to authenticated;
  insert into supabase_migrations.schema_migrations(version,name) values ('20261225020000','slim_users_ai_off');`;

test('slim write gate: guards, reads unchanged, operator unchanged, slim writes refused, kept writes pass, server paths pass, connection gate, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'slim-write-gate-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(base);
  // 앞 판 문지기: 봇이 든 운영 본문(20261226000000_tg_bot_db)과 그것이 부르는 봇 읽기 도구 목록 함수를 그대로 넣는다.
  const mcp=await read('supabase/migrations/20261226000000_tg_bot_db.sql');
  const toolsFrom=mcp.indexOf('create function private.app_mcp_tgb_read_tools()'),toolsTo=mcp.indexOf('\n',mcp.indexOf('grant execute on function private.app_mcp_tgb_read_tools() to authenticated;',toolsFrom))+1;
  assert.ok(toolsFrom>0&&toolsTo>toolsFrom);
  await pool.query(mcp.slice(toolsFrom,toolsTo));
  const from=mcp.indexOf('create or replace function private.app_mcp_gate(p_tool text)'),to=mcp.indexOf('\n',mcp.indexOf('grant execute on function private.app_mcp_gate(text) to authenticated;',from))+1;
  assert.ok(from>0&&to>from);
  await pool.query(mcp.slice(from,to));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const guardFails=async(pattern)=>{const c=await pool.connect();try{await assert.rejects(c.query(migration),pattern);await c.query('rollback');}finally{c.release();}};
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn,claims=null){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);if(claims)await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(claims)]);await c.query('set local role '+role);const r=await fn(c);await c.query('rollback');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),slim=fn=>as('authenticated',STRANGER,fn),server=fn=>as('service_role','',fn);
  const allYes=async sql=>{for(const r of await readOnly(sql))if(/^(예|아니오)$/.test(r.ok??r.value))assert.equal(r.ok??r.value,'예',r.item);};
  const count=async(c,sql)=>Number((await c.query(sql)).rows[0].n);
  const selectPolicies=async()=>Number((await pool.query("select count(*) n from pg_policy where polcmd in ('r','*')")).rows[0].n);

  await t.test('guard: stops when the full_app row is missing, and when the connection-gate step is not recorded',async()=>{
   await guardFails(/SLIM_WRITE_GATE_PREREQUISITE_CHANGED/);
   await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261217180000','mcp_clients')");
   await guardFails(/SLIM_WRITE_GATE_PREREQUISITE_CHANGED/);
   await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261226000000','tg_bot_db')");
   await guardFails(/SLIM_WRITE_GATE_OPERATOR_NOT_SINGLE/);
   await pool.query("insert into public.app_operator_features values ($1,'full_app')",[WS_B]);
   await guardFails(/SLIM_WRITE_GATE_OPERATOR_NOT_SINGLE/);
   await pool.query("update public.app_operator_features set workspace_id=$1 where feature='full_app'",[WS_A]);
   assert.equal(Number((await pool.query("select count(*) n from pg_policy where polname like 'slim%'")).rows[0].n),0);
  });
  const before=(await pool.query(snapshot)).rows,readsBefore=await selectPolicies();

  await t.test('files: rules pass, summary 3 lines, no fixed id, no grants, snapshot reads catalogs only',async()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run'])assert.equal(prepareMigration({mode,version,runId:'1',root}).flow,'full');
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');
   assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/\bgrant\b|\bto\s+(anon|public)\b|disable row level security|rtw_/i);
   assert.doesNotMatch(code,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,'no fixed id in the migration');
   assert.doesNotMatch(snapshot,/from public\./i,'snapshot reads no app table');
  });

  await t.test('precheck as the read-only role; dry-run changes nothing; apply passes postcheck; second apply refused',async()=>{
   await allYes(precheck);await allYes(postcheck);
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9982');assert.equal(apply.ok,true,apply.summary);
   await allYes(postcheck);
   assert.equal((await run('apply','9983')).ok,false);
   assert.equal(await selectPolicies(),readsBefore,'읽기 정책 수 그대로');
  });

  await t.test('reads are unchanged for both workspaces',async()=>{
   for(const who of [owner,slim])await who(async c=>{
    assert.equal(await count(c,'select count(*) n from public.app_documents'),1);
    for(const table of PHOTO)assert.equal(await count(c,`select count(*) n from public.${table}`),1,table);
   });
  });

  await t.test('operator (full_app) workspace: every write still works',async()=>{
   await owner(async c=>{
    for(const table of PHOTO){
     assert.equal((await c.query(`insert into public.${table}(workspace_id,name) values ($1,'새') returning id`,[WS_A])).rowCount,1,table);
     assert.equal((await c.query(`update public.${table} set name='고침' where workspace_id=$1`,[WS_A])).rowCount,2,table);
     assert.equal((await c.query(`delete from public.${table} where workspace_id=$1`,[WS_A])).rowCount,2,table);
    }
    assert.equal((await c.query("update public.app_documents set file_id='new', drive_url='u', mime_type='m', file_size=1, tags='{x}', document_date='2026-12-01', source='s', description='d', title='t' where id=$1",[DOC_A])).rowCount,1);
    assert.equal((await c.query('delete from public.app_documents where id=$1',[DOC_A])).rowCount,1);
   });
  });

  await t.test('slim workspace: photo-table writes and document delete / file / info edits are refused',async()=>{
   for(const table of PHOTO){
    await assert.rejects(slim(c=>c.query(`insert into public.${table}(workspace_id,name) values ($1,'새')`,[WS_B])),/row-level security policy "slim_full_app_insert"/,table);
    await slim(async c=>{
     assert.equal((await c.query(`update public.${table} set name='고침' where workspace_id=$1`,[WS_B])).rowCount,0,table);
     assert.equal((await c.query(`delete from public.${table} where workspace_id=$1`,[WS_B])).rowCount,0,table);
    });
   }
   await slim(async c=>assert.equal((await c.query('delete from public.app_documents where id=$1',[DOC_B])).rowCount,0));
   for(const set of ["file_id='x'","drive_url='x'","mime_type='x'","file_size=9","tags='{a}'","document_date='2026-01-01'","source='x'","description='x'","title='같이', file_id='x'"])
    await assert.rejects(slim(c=>c.query(`update public.app_documents set ${set} where id=$1`,[DOC_B])),e=>e.code==='42501'&&/FEATURE_OFF/.test(e.message),set);
   // 남의 작업공간 자료는 전처럼 보이지도 않는다.
   await slim(async c=>assert.equal((await c.query("update public.app_documents set title='x' where id=$1",[DOC_A])).rowCount,0));
   assert.equal((await pool.query('select file_id from public.app_documents where id=$1',[DOC_B])).rows[0].file_id,'file-b');
  });

  await t.test('slim workspace: the writes kept screens use still work (links, kind, names, new rows)',async()=>{
   await slim(async c=>{
    assert.equal((await c.query("update public.app_documents set project_id=gen_random_uuid(), organization_id=gen_random_uuid(), meeting_id=gen_random_uuid(), category='회의', title='새 이름', file_name='새 이름.pdf', updated_at=now() where id=$1",[DOC_B])).rowCount,1);
    assert.equal((await c.query("update public.app_documents set meeting_id=null, organization_id=null where id=$1",[DOC_B])).rowCount,1);
    // 같은 값을 다시 보내는 고치기(바뀐 것 없음)는 지나간다.
    assert.equal((await c.query("update public.app_documents set file_id='file-b', tags='{}' where id=$1",[DOC_B])).rowCount,1);
    assert.equal((await c.query("insert into public.app_documents(workspace_id,title,file_id) values ($1,'녹음 파일','rec-1') returning id",[WS_B])).rowCount,1);
   });
  });

  await t.test('server key and server functions are not caught by the policies or the trigger',async()=>{
   await server(async c=>{
    assert.equal((await c.query("update public.app_documents set file_id='svc', tags='{s}' where id=$1",[DOC_B])).rowCount,1);
    assert.equal((await c.query('delete from public.app_photo_tags where workspace_id=$1',[WS_B])).rowCount,1);
    assert.equal((await c.query('delete from public.app_documents where id=$1',[DOC_B])).rowCount,1);
   });
   await slim(async c=>{await c.query('select public.synthetic_server_replace($1)',[DOC_B]);});
   assert.equal(await pool.query("select has_function_privilege('service_role','private.app_workspace_has_feature(uuid,text)','execute') ok").then(r=>r.rows[0].ok),false,'the server key never had (and still has no) feature-check execute');
  });

  await t.test('connection read gate: full_app workspace passes, slim workspace is NOT_ALLOWED before any log row',async()=>{
   const call=(sub,client)=>as('authenticated',sub,c=>c.query("select private.app_mcp_gate('web2_notes_search') ws"),{client_id:client,session_id:''});
   assert.equal((await call(OWNER,'claude-a')).rows[0].ws,WS_A);
   await assert.rejects(call(STRANGER,'claude-b'),e=>e.code==='PT403'&&/NOT_ALLOWED/.test(e.message));
   assert.equal(Number((await pool.query('select count(*) n from public.app_mcp_read_log where workspace_id=$1',[WS_B])).rows[0].n),0);
   // 봇 줄이 남아 있다: 봇 읽기 도구는 일반 연결로는 못 쓰고, 문지기 원문에 봇 연결·봇 상한 줄이 그대로 있다.
   await assert.rejects(as('authenticated',OWNER,c=>c.query("select private.app_mcp_gate('tgb_notes_list') ws"),{client_id:'claude-a',session_id:''}),e=>e.code==='PT403');
   const src=(await pool.query("select prosrc from pg_proc where oid=to_regprocedure('private.app_mcp_gate(text)')")).rows[0].prosrc;
   for(const keep of ["private.app_mcp_tgb_read_tools()","v_c.kind not in ('general', 'bot')","private.app_workspace_has_feature(v_ws, 'tg_bot')","v_per_min"])assert.ok(src.includes(keep),keep);
   // 한 줄로 되돌리기: 그 작업공간에 full_app 줄을 넣으면 다시 열린다(코드 배포 없음).
   const c=await pool.connect();
   try{await c.query('begin');await c.query("insert into public.app_operator_features values ($1,'full_app')",[WS_B]);
    await c.query("select set_config('request.jwt.claim.sub',$1,true)",[STRANGER]);await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({client_id:'claude-b',session_id:''})]);
    await c.query('set local role authenticated');
    assert.equal((await c.query("select private.app_mcp_gate('web2_notes_search') ws")).rows[0].ws,WS_B);
    assert.equal((await c.query("update public.app_documents set tags='{다시}' where id=$1",[DOC_B])).rowCount,1);
    await c.query('rollback');
   }finally{c.release();}
  });

  await t.test('rollback: structure returns to the snapshot, the old gate body is back, and the migration applies again',async()=>{
   const applied=(await pool.query(snapshot)).rows;
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await allYes(postcheck);
   await slim(async c=>assert.equal((await c.query("update public.app_documents set tags='{a}' where id=$1",[DOC_B])).rowCount,1));
   {const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/SLIM_WRITE_GATE_ROLLBACK_BLOCKED/);await c.query('rollback');}finally{c.release();}}
   const again=await run('apply','9984');assert.equal(again.ok,true,again.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,applied);
  });
 }finally{await closePool(pool).catch(()=>{});await cluster.stop().catch(()=>{});}
});

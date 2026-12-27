// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜 클라이언트 id·가상 노트).
// PHOTOTAG-P1(20261217180000_mcp_clients, 설계 docs/design/photo-tags-muse.md 3절·8절 P1, 요청 #4521·#4606): AI마다 한 줄인 연결 표.
// 지킬 것: 승인형 workflow 확장 규칙·전체 흐름(dry-run 무변화·apply·postcheck·두 번째 apply 거절), 앞 원문이 다르면 멈춤, 복사 수가 다르면 멈춤,
// Claude 열쇠는 적용 전후 똑같이 통과(끊김 없음), 연결 줄 없는 client_id는 읽기·쓰기 모두 거절, 두 번째 연결(Muse)은 적용 뒤에만 통과(고치기 전 실패·고친 뒤 통과),
// 한 연결 끊기·끄기는 그 연결만 막음(Claude 통과 그대로), 위임 열쇠로는 어느 연결 줄도 못 고침, 사진 전용 줄은 읽기·쓰기 도구 거절,
// 상한은 연결마다 따로, 기록의 연결 이름은 서버가 채움, 옛 설정 화면 고치기가 Claude 줄로 옮겨짐, 동의 화면 카드는 일반 로그인·내 작업공간만,
// 첨부 저장은 확인 때 연결 줄로 다시 봄, 통화·가족 쓰기 영역은 연결 줄 스위치로, 되돌리기 뒤 snapshot 그대로·Claude는 옛 설정으로 계속 통과.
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
const version='20261217180000',name='mcp_clients',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLAUDE='31000000-0000-4000-8000-0000000000c1',MUSE='31000000-0000-4000-8000-0000000000c2',MUSE_PHOTO='31000000-0000-4000-8000-0000000000c3',
 UNKNOWN='31000000-0000-4000-8000-0000000000c9';
const SESSION_NEW='40000000-0000-4000-8000-000000000002',SESSION_B='40000000-0000-4000-8000-000000000003';
const NOTE_A='26000000-0000-4000-8000-0000000000a1';

// 앞 단계 함수 원문은 저장소 migration 파일에서 그대로 가져온다(운영 원문 해시와 같게 — 사전 확인이 md5를 본다).
const fnBlock=(src,fname)=>{
 const re=new RegExp('create (or replace )?function '+fname.replace('.','\\.')+'\\(','g');const all=[...src.matchAll(re)];
 if(!all.length)throw new Error('missing '+fname);const i=all.at(-1).index,a=src.indexOf('$$',i),b=src.indexOf('$$',a+2)+2;
 return src.slice(i,b).replace(/^create function/,'create or replace function')+';';
};
const prereq=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.jwt() to anon, authenticated, service_role;
  create table auth.sessions(id uuid primary key, user_id uuid not null, created_at timestamptz not null default now());
  create table auth.oauth_clients(id uuid primary key, client_name text, redirect_uris text not null, client_type text not null default 'public', deleted_at timestamptz);
  insert into auth.oauth_clients(id, client_name, redirect_uris) values
    ('${CLAUDE}', 'Claude', 'https://claude.example.test/api/mcp/auth_callback'),
    ('${MUSE}', 'Muse', 'https://muse.example.test/oauth/callback'),
    ('${MUSE_PHOTO}', 'Muse photo', 'https://muse.example.test/oauth/callback2');
  create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id) on delete cascade, feature text not null,
    primary key (workspace_id, feature));
  alter table public.app_operator_features enable row level security;
  revoke all on table public.app_operator_features from public, anon, authenticated, service_role;
  create function private.app_workspace_has_feature(p_workspace uuid, p_feature text) returns boolean language sql stable security definer set search_path = '' as $$
    select p_workspace is not null and p_feature is not null and private.app_is_workspace_owner(p_workspace)
       and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = p_feature) $$;
  revoke all on function private.app_workspace_has_feature(uuid, text) from public, anon, service_role;
  grant execute on function private.app_workspace_has_feature(uuid, text) to authenticated;
  -- 앱 잠금 목록(합성): 이 시험은 잠금이 없는 상태만 본다.
  create function private.app_mcp_locked_areas() returns text[] language sql stable security definer set search_path = '' as $$ select '{}'::text[] $$;
  revoke all on function private.app_mcp_locked_areas() from public, anon, authenticated, service_role;
  grant execute on function private.app_mcp_locked_areas() to authenticated;
  -- 옛 설정 표(운영 모양: 칸·정책·칸 단위 고치기 권한).
  create table public.app_mcp_settings(workspace_id uuid primary key references public.app_workspaces(id) on delete cascade, enabled boolean not null default false,
    allowed_client_id text, revoked_before timestamptz, updated_at timestamptz not null default now(),
    area_diary boolean not null default true, area_calls boolean not null default true, area_recordings boolean not null default true,
    area_basket boolean not null default true, area_family boolean not null default true, area_telegram boolean not null default true,
    write_enabled boolean not null default false);
  alter table public.app_mcp_settings enable row level security;
  revoke all on table public.app_mcp_settings from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_settings to authenticated;
  grant update (enabled, revoked_before, updated_at, area_diary, area_calls, area_recordings, area_basket, area_family, area_telegram, write_enabled)
    on table public.app_mcp_settings to authenticated;
  create policy app_mcp_settings_owner_select on public.app_mcp_settings for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create policy app_mcp_settings_owner_update on public.app_mcp_settings for update to authenticated
    using (private.app_is_workspace_owner(workspace_id) and coalesce((select auth.jwt()) ->> 'client_id', '') = '')
    with check (private.app_is_workspace_owner(workspace_id) and coalesce((select auth.jwt()) ->> 'client_id', '') = '');
  create table public.app_mcp_read_log(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    called_at timestamptz not null default now(), tool text not null, status text not null, result_count integer, withheld_count integer);
  alter table public.app_mcp_read_log enable row level security;
  revoke all on table public.app_mcp_read_log from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_read_log to authenticated;
  create policy app_mcp_read_log_owner_select on public.app_mcp_read_log for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create table public.app_mcp_write_log(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    called_at timestamptz not null default now(), tool text not null, kind text not null, target_id uuid, target_day date, action text not null,
    chars_before integer, chars_after integer, after_version timestamptz, undone_at timestamptz, files jsonb, file_bytes bigint);
  create table public.app_mcp_write_before(log_id uuid primary key references public.app_mcp_write_log(id) on delete cascade,
    workspace_id uuid not null references public.app_workspaces(id) on delete cascade, created_at timestamptz not null default now(), vals jsonb not null);
  alter table public.app_mcp_write_log enable row level security;
  alter table public.app_mcp_write_before enable row level security;
  revoke all on table public.app_mcp_write_log, public.app_mcp_write_before from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_write_log to authenticated;
  grant update (undone_at) on table public.app_mcp_write_log to authenticated;
  create policy app_mcp_write_log_owner_select on public.app_mcp_write_log for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), kind text not null default 'note',
    deleted_at timestamptz, attachments jsonb not null default '[]'::jsonb, updated_at timestamptz not null default now());
  create table public.app_tg_send_sessions(workspace_id uuid primary key, status text not null);
  insert into public.app_notes(id, workspace_id, updated_at) values ('${NOTE_A}', '${WS_A}', '2026-12-01T00:00:00Z');
  insert into public.app_mcp_settings(workspace_id, enabled, allowed_client_id, write_enabled, area_family) values
    ('${WS_A}', true, '${CLAUDE}', true, true), ('${WS_B}', true, '${CLAUDE}', true, false);
  insert into public.app_operator_features values ('${WS_A}', 'mcp_write'), ('${WS_A}', 'calls'), ('${WS_B}', 'mcp_write');
  insert into auth.sessions(id, user_id, created_at) values ('${SESSION_NEW}', '${OWNER}', now() - interval '1 hour'), ('${SESSION_B}', '${STRANGER}', now() - interval '1 hour');
  insert into supabase_migrations.schema_migrations(version, name) values ('20261128120000', 'mcp_claude_attach'), ('20261212130000', 'mcp_claude_open_all'),
    ('20261215030000', 'tg_send_db'), ('20261216220000', 'bargaining_mcp_read');`;

test('mcp clients db: plan, dry-run, apply, per-connection gates, Claude unchanged, separate disconnect, photo kind, limits, sync, card, attach, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-clients-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prereq);
  const [w1,att,x1,tg,bar]=await Promise.all(['20261128100000_mcp_claude_write','20261128120000_mcp_claude_attach','20261212130000_mcp_claude_open_all',
   '20261215030000_tg_send_db','20261216220000_bargaining_mcp_read'].map(f=>read('supabase/migrations/'+f+'.sql')));
  for(const [src,fname,sig,to] of [[bar,'private.app_mcp_gate','(text)'],[w1,'private.app_mcp_write_check','(boolean)'],
    [w1,'private.app_mcp_write_note','(uuid, text, text, uuid, date, text, jsonb, integer, integer, timestamptz)'],
    [tg,'private.app_mcp_write_ext_tools','()'],[x1,'private.app_mcp_write_gate','(text)'],[x1,'private.app_mcp_w_area_open','(text)'],
    [tg,'private.app_tg_send_ready','(uuid, boolean)'],[tg,'public.app_mcp_write_tools','()'],[att,'public.app_mcp_attach_commit','(uuid, uuid, timestamptz, jsonb)','service_role']]){
   await pool.query(fnBlock(src,fname));
   await pool.query(to==='service_role'?`revoke all on function ${fname}${sig} from public, anon, authenticated; grant execute on function ${fname}${sig} to service_role;`
    :`revoke all on function ${fname}${sig} from public, anon, service_role; grant execute on function ${fname}${sig} to authenticated;`);
  }
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,claims,sql,params=[]){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[claims?.sub||'',claims?JSON.stringify(claims):'']);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION_NEW});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:SESSION_NEW});
  const gate=(claims,tool='web2_org_status')=>as('authenticated',claims,'select private.app_mcp_gate($1) as r',[tool]).then(r=>r[0].r);
  const wgate=(claims,tool='web2_note_create')=>as('authenticated',claims,'select private.app_mcp_write_gate($1) as r',[tool]).then(r=>r[0].r);
  const tools=claims=>as('authenticated',claims,'select public.app_mcp_write_tools() as r').then(r=>r[0].r);
  const areaOpen=(claims,area)=>as('authenticated',claims,'select private.app_mcp_w_area_open($1) as r',[area]).then(r=>r[0].r);
  const refuse=async(p,msg)=>{await assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});};
  const clearLogs=()=>pool.query('delete from public.app_mcp_read_log; delete from public.app_mcp_write_log');
  const addRow=(client,ck,nm,kind='general',extra='')=>pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind${extra?', '+extra.split('=')[0]:''})
    values ($1, $2, $3, $4, 'https://muse.example.test/oauth/callback', $5${extra?', '+extra.split('=')[1]:''})`,[WS_A,client,ck,nm,kind]);

  await t.test('files: expanded rules, full flow, grants only authenticated (attach commit service role), summary 3 lines, read-only checks',()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded',JSON.stringify(plan.reason||''));
    assert.equal(plan.flow,'full');assert.deepEqual(plan.createdTables,['app_mcp_clients']);assert.equal(plan.functions.length,9);assert.equal(plan.review.definer.length,6);}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--[^\n]*/g,'');
   for(const g of [...code.matchAll(/^grant [^;]*;/gim)].map(m=>m[0].replace(/\s+/g,' ')))
    assert.ok(/ to authenticated;$/.test(g)||g==='grant execute on function public.app_mcp_attach_commit(uuid, uuid, timestamptz, jsonb) to service_role;',g);
   assert.doesNotMatch(code,/\bto (anon|public)\b|disable row level|alter role|app_mcp_pre_request|rtw_|app_collab_|insert into public\.app_operator_features|drop policy|alter policy/i);
   // 저장소에 클라이언트 id·되돌아올 주소 값을 쓰지 않는다(적용 때 Auth에서 읽음).
   assert.doesNotMatch(migration,/claude\.ai|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
   for(const sql of [summary,precheck,postcheck,snapshot])assert.doesNotMatch(sql,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  });

  await t.test('before apply: Claude key passes, a second client is refused (the failing case this PR fixes)',async()=>{
   assert.equal(await gate(key(CLAUDE)),WS_A);
   assert.equal(await wgate(key(CLAUDE)),WS_A);
   await refuse(gate(key(MUSE)),'NOT_ALLOWED');
   assert.deepEqual(await tools(key(CLAUDE)),{allowed:true,tg_send:false});
   await clearLogs();
  });

  await t.test('stops when a prerequisite changed or the Claude copy would miss a row',async()=>{
   await pool.query("update supabase_migrations.schema_migrations set name='other' where version='20261216220000'");
   {const c=await pool.connect();try{await assert.rejects(c.query(migration),/MCP_CLIENTS_PREREQUISITE_CHANGED/);await c.query('rollback');}finally{c.release();}}
   await pool.query("update supabase_migrations.schema_migrations set name='bargaining_mcp_read' where version='20261216220000'");
   // 앞 원문이 하나라도 다르면 멈춤(해시).
   await pool.query("create or replace function private.app_mcp_w_area_open(p_area text) returns boolean language sql stable security definer set search_path = '' as $$ select false $$");
   {const c=await pool.connect();try{await assert.rejects(c.query(migration),/MCP_CLIENTS_PREREQUISITE_CHANGED/);await c.query('rollback');}finally{c.release();}}
   await pool.query(fnBlock(x1,'private.app_mcp_w_area_open'));
   // 허용 클라이언트가 Auth에 없으면(복사 수가 다름) 멈춤 — 끊긴 채로 적용하지 않는다.
   await pool.query(`update public.app_mcp_settings set allowed_client_id='${UNKNOWN}' where workspace_id='${WS_B}'`);
   {const c=await pool.connect();try{await assert.rejects(c.query(migration),/MCP_CLIENTS_COPY_DIFFERS/);await c.query('rollback');}finally{c.release();}}
   await pool.query(`update public.app_mcp_settings set allowed_client_id='${CLAUDE}', updated_at=now() where workspace_id='${WS_B}'`);
  });

  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);
  await t.test('precheck yes, dry-run changes nothing, apply passes postcheck, second apply refused',async()=>{
   assert.deepEqual(beforeCheck.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   assert.equal(beforeCheck.find(r=>r.item==='connection rows').value,'2');
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const ap=await run('apply','9972');assert.equal(ap.ok,true,ap.summary);
   const after=await readOnly(postcheck);
   assert.deepEqual(after.filter(r=>r.ok==='아니오').map(r=>r.item),[]);
   for(const k of ['connection rows','existing boundary hash'])assert.equal(after.find(r=>r.item===k).ok,beforeCheck.find(r=>r.item===k).value,k);
   const again=await run('apply','9973');assert.equal(again.ok,false);
   // 복사된 Claude 줄: 옛 설정 값 그대로, 되돌아올 주소는 Auth 값.
   const rows=(await pool.query('select workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on, photo_on, area_family from public.app_mcp_clients order by workspace_id')).rows;
   assert.deepEqual(rows,[
    {workspace_id:WS_A,client_id:CLAUDE,client_key:'claude',name:'Claude',redirect_uri:'https://claude.example.test/api/mcp/auth_callback',kind:'general',enabled:true,write_on:true,photo_on:false,area_family:true},
    {workspace_id:WS_B,client_id:CLAUDE,client_key:'claude',name:'Claude',redirect_uri:'https://claude.example.test/api/mcp/auth_callback',kind:'general',enabled:true,write_on:true,photo_on:false,area_family:false}]);
  });

  await t.test('Claude key passes exactly as before; logs carry claude; tools answer gains kind and photo',async()=>{
   assert.equal(await gate(key(CLAUDE)),WS_A);
   assert.equal(await gate(key(CLAUDE,STRANGER)),WS_B);
   assert.equal(await wgate(key(CLAUDE)),WS_A);
   assert.deepEqual(await tools(key(CLAUDE)),{allowed:true,tg_send:false,kind:'general',photo:false});
   assert.deepEqual((await pool.query('select distinct client_key from public.app_mcp_read_log')).rows,[{client_key:'claude'}]);
   // 일반 로그인 열쇠는 그대로 거절.
   await refuse(gate(normal()),'NOT_ALLOWED');
   assert.deepEqual(await tools(normal()),{allowed:false,tg_send:false,kind:null,photo:false});
  });

  await t.test('client_id without a connection row is refused for read and write',async()=>{
   await refuse(gate(key(UNKNOWN)),'NOT_ALLOWED');
   await refuse(wgate(key(UNKNOWN)),'NOT_ALLOWED');
   assert.deepEqual(await tools(key(UNKNOWN)),{allowed:false,tg_send:false,kind:null,photo:false});
   // 남의 작업공간에만 있는 줄로는 안 된다(내 작업공간 줄만).
   await pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, enabled) values ('${WS_B}', '${MUSE}', 'muse', 'Muse', 'https://muse.example.test/oauth/callback', true)`);
   await refuse(gate(key(MUSE)),'NOT_ALLOWED');
   assert.equal(await gate(key(MUSE,STRANGER)),WS_B);
   await pool.query(`delete from public.app_mcp_clients where workspace_id='${WS_B}' and client_key='muse'`);
  });

  await t.test('second connection (Muse) passes after apply, off by default, its own areas, its own log name',async()=>{
   await addRow(MUSE,'muse','Muse');
   await refuse(gate(key(MUSE)),'DISCONNECTED');
   await pool.query(`update public.app_mcp_clients set enabled=true where client_key='muse' and workspace_id='${WS_A}'`);
   assert.equal(await gate(key(MUSE)),WS_A);
   // 쓰기는 따로 꺼져 있다(기본).
   await refuse(wgate(key(MUSE)),'WRITE_OFF');
   assert.deepEqual(await tools(key(MUSE)),{allowed:false,tg_send:false,kind:'general',photo:false});
   await pool.query(`update public.app_mcp_clients set write_on=true where client_key='muse' and workspace_id='${WS_A}'`);
   assert.equal(await wgate(key(MUSE)),WS_A);
   const keys=(await pool.query(`select client_key, count(*)::int n from public.app_mcp_read_log where workspace_id='${WS_A}' group by 1 order by 1`)).rows;
   assert.ok(keys.some(r=>r.client_key==='muse'));
   // 영역 스위치는 연결마다: Muse 통화 영역을 끄면 Muse만 AREA_OFF.
   await pool.query(`update public.app_mcp_clients set area_calls=false where client_key='muse' and workspace_id='${WS_A}'`);
   await refuse(gate(key(MUSE),'web2_calls_list'),'AREA_OFF');
   assert.equal(await gate(key(CLAUDE),'web2_calls_list'),WS_A);
   assert.equal(await areaOpen(key(CLAUDE),'calls'),true);
   assert.equal(await areaOpen(key(MUSE),'calls'),false);
   assert.equal(await areaOpen(key(UNKNOWN),'calls'),false);
   await clearLogs();
  });

  await t.test('disconnect one connection: only that one is blocked, Claude still passes (and the reverse)',async()=>{
   await pool.query(`update public.app_mcp_clients set revoked_before=now() where client_key='muse' and workspace_id='${WS_A}'`);
   await refuse(gate(key(MUSE)),'DISCONNECTED');
   await refuse(wgate(key(MUSE)),'DISCONNECTED');
   assert.equal(await gate(key(CLAUDE)),WS_A);
   assert.equal(await wgate(key(CLAUDE)),WS_A);
   await pool.query(`update public.app_mcp_clients set revoked_before=null where client_key='muse' and workspace_id='${WS_A}'`);
   await pool.query(`update public.app_mcp_clients set enabled=false where client_key='claude' and workspace_id='${WS_A}'`);
   await refuse(gate(key(CLAUDE)),'DISCONNECTED');
   assert.equal(await gate(key(MUSE)),WS_A);
   await pool.query(`update public.app_mcp_clients set enabled=true where client_key='claude' and workspace_id='${WS_A}'`);
   assert.equal(await gate(key(CLAUDE)),WS_A);
   await clearLogs();
  });

  await t.test('a delegated key cannot change any connection row (its own or another), the screen can change only switch columns',async()=>{
   for(const k of [key(MUSE),key(CLAUDE)])for(const target of ['claude','muse']){
    const r=await as('authenticated',k,`update public.app_mcp_clients set enabled=false, revoked_before=now() where client_key=$1 returning 1`,[target]);
    assert.equal(r.length,0,target);
   }
   assert.equal((await pool.query(`select count(*)::int n from public.app_mcp_clients where workspace_id='${WS_A}' and enabled and revoked_before is null`)).rows[0].n,2);
   // 일반 로그인(화면): 스위치 칸은 고침, 클라이언트 id·종류·이름·주소는 권한 없음, 넣기·지우기 권한 없음.
   const ok=await as('authenticated',normal(),`update public.app_mcp_clients set photo_on=true, updated_at=now() where client_key='muse' returning photo_on`);
   assert.deepEqual(ok,[{photo_on:true}]);
   for(const col of ["client_id='x'","kind='photo'","name='x'","redirect_uri='https://x.example.test/'","client_key='x'"])
    await assert.rejects(as('authenticated',normal(),`update public.app_mcp_clients set ${col} where client_key='muse'`),/permission denied/,col);
   await assert.rejects(as('authenticated',normal(),`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri) values ('${WS_A}','x','x','x','https://x.example.test/')`),/permission denied/);
   await assert.rejects(as('authenticated',normal(),`delete from public.app_mcp_clients where client_key='muse'`),/permission denied/);
   for(const role of ['anon','service_role'])await assert.rejects(as(role,null,'select 1 from public.app_mcp_clients'),/permission denied/,role);
   // 남의 작업공간 줄은 안 보이고 못 고친다.
   assert.equal((await as('authenticated',normal(STRANGER),`select client_key from public.app_mcp_clients`)).length,1);
   assert.equal((await as('authenticated',normal(STRANGER),`update public.app_mcp_clients set enabled=false where workspace_id='${WS_A}' returning 1`)).length,0);
   await pool.query(`update public.app_mcp_clients set photo_on=false where client_key='muse'`);
  });

  await t.test('photo-only connection: read and write tools refused, tools answer kind photo',async()=>{
   await addRow(MUSE_PHOTO,'muse_photo','Muse 사진','photo','enabled=true');
   await refuse(gate(key(MUSE_PHOTO)),'NOT_ALLOWED');
   await refuse(gate(key(MUSE_PHOTO),'web2_notes_search'),'NOT_ALLOWED');
   await refuse(wgate(key(MUSE_PHOTO)),'NOT_ALLOWED');
   assert.equal(await areaOpen(key(MUSE_PHOTO),'calls'),false);
   assert.deepEqual(await tools(key(MUSE_PHOTO)),{allowed:false,tg_send:false,kind:'photo',photo:true});
   // 사진 전용 줄은 쓰기를 켤 수 없다(표 검사).
   await assert.rejects(pool.query(`update public.app_mcp_clients set write_on=true where client_key='muse_photo'`),/app_mcp_clients_photo_kind_check/);
   assert.equal((await pool.query(`select count(*)::int n from public.app_mcp_read_log where client_key='muse_photo'`)).rows[0].n,0);
  });

  await t.test('limits are counted per connection: Claude at its daily cap does not block Muse',async()=>{
   await as('postgres',key(CLAUDE),`insert into public.app_mcp_read_log(workspace_id, tool, status, called_at)
     select '${WS_A}', 'web2_org_status', 'ok', ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul' from generate_series(1, 300)`); // 서버와 같은 '오늘 0시(KST)' — 몇 분 전으로 넣으면 자정 직후에는 어제 몫이 된다
   await refuse(gate(key(CLAUDE)),'RATE_LIMITED');
   assert.equal(await gate(key(MUSE)),WS_A);
   await as('postgres',key(CLAUDE),`insert into public.app_mcp_write_log(workspace_id, tool, kind, action) select '${WS_A}', 'web2_note_create', 'note', 'create' from generate_series(1, 10)`);
   await refuse(wgate(key(CLAUDE)),'RATE_LIMITED');
   assert.equal(await wgate(key(MUSE)),WS_A);
   // 기록의 연결 이름은 서버가 채운다: 넣는 쪽 값은 덮어쓰고, 연결 줄이 없는 열쇠면 넣지 못한다.
   await as('postgres',key(MUSE),`insert into public.app_mcp_read_log(workspace_id, tool, status, client_key) values ('${WS_A}', 'web2_org_status', 'limited', 'claude')`);
   assert.equal((await pool.query(`select client_key from public.app_mcp_read_log where status='limited'`)).rows[0].client_key,'muse');
   await assert.rejects(as('postgres',key(UNKNOWN),`insert into public.app_mcp_read_log(workspace_id, tool, status) values ('${WS_A}', 'x', 'ok')`),/NOT_ALLOWED/);
   await assert.rejects(as('postgres',null,`insert into public.app_mcp_write_log(workspace_id, tool, kind, action) values ('${WS_A}', 'x', 'note', 'create')`),/NOT_ALLOWED/);
   await clearLogs();
  });

  await t.test('old settings screen still works until the screen moves: switches and [disconnect all] carry to the rows',async()=>{
   await as('authenticated',normal(),`update public.app_mcp_settings set enabled=false, updated_at=now() where workspace_id='${WS_A}'`);
   await refuse(gate(key(CLAUDE)),'DISCONNECTED');
   assert.equal(await gate(key(MUSE)),WS_A);
   await as('authenticated',normal(),`update public.app_mcp_settings set enabled=true, write_enabled=false, area_basket=false, updated_at=now() where workspace_id='${WS_A}'`);
   assert.equal(await gate(key(CLAUDE)),WS_A);
   await refuse(wgate(key(CLAUDE)),'WRITE_OFF');
   await refuse(gate(key(CLAUDE),'web2_basket_search'),'AREA_OFF');
   await as('authenticated',normal(),`update public.app_mcp_settings set write_enabled=true, area_basket=true, revoked_before=now(), updated_at=now() where workspace_id='${WS_A}'`);
   await refuse(gate(key(CLAUDE)),'DISCONNECTED');
   await refuse(gate(key(MUSE)),'DISCONNECTED');
   // 새 세션(끊은 뒤 로그인)은 통과. 다른 작업공간 줄은 그대로.
   await pool.query(`update auth.sessions set created_at=now() + interval '1 second' where id='${SESSION_NEW}'`);
   assert.equal(await gate(key(CLAUDE)),WS_A);
   assert.equal(await gate(key(CLAUDE,STRANGER)),WS_B);
   // 위임 열쇠로 옛 설정을 고치는 길은 정책이 막는다(줄에도 안 옮겨짐).
   assert.equal((await as('authenticated',key(MUSE),`update public.app_mcp_settings set enabled=false where workspace_id='${WS_A}' returning 1`)).length,0);
   assert.equal(await gate(key(CLAUDE)),WS_A);
   await clearLogs();
  });

  await t.test('consent card: normal login, own workspace only, name/address/kind only',async()=>{
   const card=c=>as('authenticated',normal(),'select public.app_mcp_client_card($1) as r',[c]).then(r=>r[0].r);
   assert.deepEqual(await card(MUSE),{name:'Muse',redirect_uri:'https://muse.example.test/oauth/callback',kind:'general'});
   assert.deepEqual(await card(MUSE_PHOTO),{name:'Muse 사진',redirect_uri:'https://muse.example.test/oauth/callback',kind:'photo'});
   assert.equal(await card(UNKNOWN),null);
   assert.equal((await as('authenticated',normal(STRANGER),'select public.app_mcp_client_card($1) as r',[MUSE]))[0].r,null);
   await refuse(as('authenticated',key(CLAUDE),'select public.app_mcp_client_card($1) as r',[MUSE]),'NOT_ALLOWED');
   await refuse(as('authenticated',normal(),'select public.app_mcp_client_card($1) as r',['a b']),'BAD_INPUT');
   for(const role of ['anon','service_role'])await assert.rejects(as(role,null,'select public.app_mcp_client_card($1)',[MUSE]),/permission denied/,role);
  });

  await t.test('attach commit re-checks the connection row recorded at check time',async()=>{
   const logFor=async client=>(await as('authenticated',key(client),`select private.app_mcp_write_note('${WS_A}','web2_attach_file','note','${NOTE_A}',null,'attach',null,null,null,null) as r`))[0].r;
   const commit=(id,base)=>as('service_role',null,'select public.app_mcp_attach_commit($1,$2,$3,$4::jsonb) as r',
    [id,OWNER,base,JSON.stringify({drive_file_id:'synthetic-file-'+id.slice(0,8),file_name:'가상.pdf',mime_type:'application/pdf',size_bytes:10})]).then(r=>r[0].r);
   const base=async()=>(await pool.query(`select updated_at from public.app_notes where id='${NOTE_A}'`)).rows[0].updated_at;
   const muse=await logFor(MUSE);
   assert.equal((await pool.query('select client_key from public.app_mcp_write_log where id=$1',[muse])).rows[0].client_key,'muse');
   await pool.query(`update public.app_mcp_clients set write_on=false where client_key='muse' and workspace_id='${WS_A}'`);
   await refuse(commit(muse,await base()),'WRITE_OFF');
   await pool.query(`update public.app_mcp_clients set write_on=true, revoked_before=now() where client_key='muse' and workspace_id='${WS_A}'`);
   await refuse(commit(muse,await base()),'DISCONNECTED');
   // Muse 줄을 끊어도 Claude 확인 행은 저장된다.
   const claude=await logFor(CLAUDE);
   assert.equal((await commit(claude,await base())).ok,true);
   await pool.query(`update public.app_mcp_clients set revoked_before=null where client_key='muse' and workspace_id='${WS_A}'`);
   await clearLogs();
  });

  await t.test('rollback: settings get the Claude row values, snapshot equals the one before apply, Claude passes on the old gate',async()=>{
   await pool.query(`update public.app_mcp_clients set area_recordings=false where client_key='claude' and workspace_id='${WS_A}'`);
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.equal((await pool.query(`select area_recordings from public.app_mcp_settings where workspace_id='${WS_A}'`)).rows[0].area_recordings,false);
   assert.equal(await gate(key(CLAUDE)),WS_A);
   await refuse(gate(key(MUSE)),'NOT_ALLOWED');
   assert.deepEqual(await tools(key(CLAUDE)),{allowed:true,tg_send:false});
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

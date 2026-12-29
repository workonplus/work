// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜 클라이언트 id·가짜 되돌아올 주소).
// MCP-다른AI(20270118000000_mcp_other_ai_rows, 설계 docs/design/mcp-other-ai.md 5·6절, 요청 #5427): AI 연결에 ChatGPT 줄 하나 넣기.
// 문지기는 이 PR이 바꾸지 않는다 — 문지기 셋(app_mcp_gate·app_mcp_write_check·app_mcp_write_gate)의 저장소 마지막 판(20270117000000 포함) 위에서 새 연결이 Claude와 같은 겹을 그대로 지나는지,
//   적용 앞뒤로 AI 연결 함수가 글자 하나 안 바뀌는지를 본다. Gemini 줄은 이 migration이 넣지 않는다(미룸) — 나중에 다른 AI가 더해진 모양은 시험이 직접 줄을 넣어 본다.
//   (그 뒤 판들이 연결 줄 찾기·연결마다 세는 상한을 그대로 두었는지는 tests/security/mcp-other-ai.test.mjs가 원문으로 본다.)
// 지킬 것: 승인형 workflow 전체 흐름(dry-run 무변화·apply·postcheck·두 번째 apply 거절), 등록 안 된 클라이언트·이름 둘·다른 곳으로 돌아가는 주소·여러 주소면 멈춤,
// 새 줄은 꺼진 채·쓰기 꺼짐, 켜기 전에는 읽기·쓰기 모두 거절, 사용자가 켠 뒤에만 읽기·쓰기 허용(연결마다 따로), 끊은 뒤 옛 열쇠 거절(다른 연결은 그대로),
// 등록 안 된 클라이언트 거절, 남의 작업공간 주인이 같은 열쇠를 써도 거절, 어느 AI 열쇠로도 자기 줄·다른 줄·옛 설정을 못 고침, 상한은 연결마다 따로,
// 기록에 어느 연결인지 남음, Claude 줄·텔레그램 봇 줄은 글자 하나 안 바뀜, 되돌리기 뒤 snapshot 그대로.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,readFile} from 'node:fs/promises';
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
const version='20270118000000',name='mcp_other_ai_rows',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLAUDE='31000000-0000-4000-8000-0000000000c1',MUSE='31000000-0000-4000-8000-0000000000c2',MUSE_PHOTO='31000000-0000-4000-8000-0000000000c3',
 CHATGPT='31000000-0000-4000-8000-0000000000c4',GEMINI='31000000-0000-4000-8000-0000000000c5',BOT='31000000-0000-4000-8000-0000000000c6',
 EXTRA='31000000-0000-4000-8000-0000000000c7',UNKNOWN='31000000-0000-4000-8000-0000000000c9';
const SESSION_NEW='40000000-0000-4000-8000-000000000002',SESSION_B='40000000-0000-4000-8000-000000000003',SESSION_LATER='40000000-0000-4000-8000-000000000004';
const GATES=['private.app_mcp_gate','private.app_mcp_write_check','private.app_mcp_write_gate'],LISTS=['private.app_mcp_tgb_read_tools','private.app_mcp_bot_write_tools','private.app_mcp_write_ext_tools'];
const NOTE_A='26000000-0000-4000-8000-0000000000a1';
// 공식 문서에 나온 되돌아올 주소 모양(값 자체는 공개된 것, 뒤 이름은 지어낸 것).
const CHATGPT_BACK='https://chatgpt.com/connector_platform_oauth_redirect',GEMINI_BACK='https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-gasang';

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
  insert into public.app_operator_features values ('${WS_A}', 'mcp_write'), ('${WS_A}', 'calls'), ('${WS_A}', 'full_app'), ('${WS_B}', 'mcp_write');
  insert into auth.sessions(id, user_id, created_at) values ('${SESSION_NEW}', '${OWNER}', now() - interval '1 hour'), ('${SESSION_B}', '${STRANGER}', now() - interval '1 hour');
  insert into supabase_migrations.schema_migrations(version, name) values ('20261128120000', 'mcp_claude_attach'), ('20261212130000', 'mcp_claude_open_all'),
    ('20261215030000', 'tg_send_db'), ('20261216220000', 'bargaining_mcp_read');`;


test('mcp other ai rows db: plan, stops, dry-run, apply off by default, per-connection read/write/revoke/limits/logs, Claude and bot unchanged, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-other-ai-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  // 연결 표 판(앞 단계)을 그대로 적용하고, 그 뒤 운영에 들어간 모양만 흉내 낸다: 저장한 글 영역 칸·봇 종류 검사·기록 줄.
  await pool.query(await read('supabase/migrations/20261217180000_mcp_clients.sql'));
  await pool.query(`
   alter table public.app_mcp_clients add column area_reading boolean not null default true;
   grant update (area_reading) on table public.app_mcp_clients to authenticated;
   alter table public.app_mcp_clients drop constraint app_mcp_clients_kind_check;
   alter table public.app_mcp_clients add constraint app_mcp_clients_kind_check check (kind in ('general', 'photo', 'bot'));
   insert into supabase_migrations.schema_migrations(version, name) values ('20261228100000', 'mcp_reading_read');
   insert into auth.oauth_clients(id, client_name, redirect_uris) values ('${BOT}', 'Telegram bot', 'https://bot.example.test/callback');
   insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled) values
    ('${WS_A}', '${BOT}', 'tg_bot', '텔레그램 봇', 'https://bot.example.test/callback', 'bot', true),
    ('${WS_A}', '${MUSE}', 'muse', 'Muse', 'https://muse.example.test/oauth/callback', 'general', true);
   insert into auth.sessions(id, user_id, created_at) values ('${SESSION_LATER}', '${OWNER}', now() + interval '1 hour');`);
  // 문지기 셋은 저장소에서 그 함수를 마지막으로 다시 만든 migration의 본문으로 덮는다(운영에 앞 단계가 다 들어간 모양). 권한은 create or replace라 그대로.
  const files=(await readdir(new URL('../../supabase/migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort().reverse();
  const last={};
  for(const f of files){const src=await read('supabase/migrations/'+f);
   for(const fname of [...GATES,...LISTS])if(!last[fname]&&new RegExp('create (or replace )?function '+fname.replace('.','\\.')+'\\(').test(src))last[fname]={f,sql:fnBlock(src,fname)};}
  // 마지막 판이 부르는 목록 함수(더하기만 하는 것)도 저장소 마지막 판으로.
  for(const fname of LISTS)await pool.query(last[fname].sql+` revoke all on function ${fname}() from public, anon, service_role; grant execute on function ${fname}() to authenticated;`);
  for(const fname of GATES)await pool.query(last[fname].sql);
  assert.ok(last['private.app_mcp_write_gate'].f>='20270117000000',last['private.app_mcp_write_gate'].f);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,claims,sql,params=[]){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[claims?.sub||'',claims?JSON.stringify(claims):'']);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client,sub=OWNER,session)=>({sub,role:'authenticated',client_id:client,session_id:session||(sub===STRANGER?SESSION_B:SESSION_NEW)});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:SESSION_NEW});
  const gate=(claims,tool='web2_org_status')=>as('authenticated',claims,'select private.app_mcp_gate($1) as r',[tool]).then(r=>r.rows[0].r);
  const wgate=(claims,tool='web2_note_create')=>as('authenticated',claims,'select private.app_mcp_write_gate($1) as r',[tool]).then(r=>r.rows[0].r);
  const tools=claims=>as('authenticated',claims,'select public.app_mcp_write_tools() as r').then(r=>r.rows[0].r);
  const card=(claims,id)=>as('authenticated',claims,'select public.app_mcp_client_card($1) as r',[id]).then(r=>r.rows[0].r);
  const refuse=async(p,msg)=>{await assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});};
  const stops=async re=>{const c=await pool.connect();try{await assert.rejects(c.query(migration),re);await c.query('rollback');}finally{c.release();}};
  const clearLogs=()=>pool.query('delete from public.app_mcp_read_log; delete from public.app_mcp_write_log');
  // 화면(주인·일반 로그인)이 그 줄 하나를 고친다.
  const screen=(ck,set,claims=normal())=>as('authenticated',claims,`update public.app_mcp_clients set ${set} where workspace_id='${WS_A}' and client_key='${ck}'`).then(r=>r.rowCount);
  const functions=()=>pool.query(`select p.oid::regprocedure::text as f, p.prosrc, p.prosecdef, p.proconfig, p.proacl::text as acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and left(p.proname::text,8)='app_mcp_' order by 1`).then(r=>r.rows);
  const others=()=>pool.query(`select client_key, to_jsonb(c) as row from public.app_mcp_clients c where client_key not in ('chatgpt','gemini') order by workspace_id, client_key`).then(r=>r.rows);
  const addClient=(id,nm,uri)=>pool.query('insert into auth.oauth_clients(id, client_name, redirect_uris) values ($1,$2,$3)',[id,nm,uri]);
  const dropClient=id=>pool.query('delete from auth.oauth_clients where id=$1',[id]);

  await t.test('files: data-only migration, summary 3 lines, read-only checks, no grants, no ids or secrets in the repository files',()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.ok(plan&&plan.mode===mode,JSON.stringify(plan.reason||''));}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--[^\n]*/g,'');
   // 권한·정책·함수·표 모양을 건드리지 않는다. 넣는 줄은 꺼진 채.
   assert.doesNotMatch(code,/\bgrant\b|\brevoke\b|create (or replace )?function|(alter|drop) function|create policy|alter policy|drop policy|alter table|create table|disable row level|alter role|rtw_|app_collab_|insert into public\.app_operator_features|registration/i);
   assert.match(code,/'general', false, false, false, null/);
   for(const sql of [migration,summary,precheck,postcheck,snapshot,rollbackSQL])assert.doesNotMatch(sql,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|secret|client_secret/i);
  });

  await t.test('before apply: an unregistered client is refused for read and write (the failing case), Claude passes',async()=>{
   await refuse(gate(key(CHATGPT)),'NOT_ALLOWED');
   await refuse(wgate(key(CHATGPT)),'NOT_ALLOWED');
   await refuse(gate(key(GEMINI)),'NOT_ALLOWED');
   assert.equal(await gate(key(CLAUDE)),WS_A);
   assert.equal(await wgate(key(CLAUDE)),WS_A);
   await clearLogs();
  });

  await t.test('stops: nothing registered, name twice, redirect to another place, two addresses, wildcard, prerequisite missing, operator Claude row not one, row already present',async()=>{
   await stops(/MCP_OTHER_AI_NO_CLIENT/);
   // 이름만 ChatGPT이고 다른 곳으로 돌아가는 클라이언트 — 넣지 않고 멈춘다.
   await addClient(EXTRA,'ChatGPT','https://evil.example.test/connector_platform_oauth_redirect');
   await stops(/MCP_OTHER_AI_REDIRECT_NOT_EXPECTED/);
   for(const uri of [CHATGPT_BACK+',https://evil.example.test/cb','https://chatgpt.com/*','https://chatgpt.com.evil.example.test/connector_platform_oauth_redirect',
     'http://chatgpt.com/connector_platform_oauth_redirect',CHATGPT_BACK+'?next=https://evil.example.test',CHATGPT_BACK+' ']){
    await pool.query('update auth.oauth_clients set redirect_uris=$2 where id=$1',[EXTRA,uri]);
    await stops(/MCP_OTHER_AI_REDIRECT_NOT_EXPECTED/);
   }
   await dropClient(EXTRA);
   await addClient(CHATGPT,'ChatGPT',CHATGPT_BACK);
   await addClient(EXTRA,'ChatGPT','https://chatgpt.com/connector/oauth/gasang_1');
   await stops(/MCP_OTHER_AI_CLIENT_NAME_NOT_UNIQUE/);
   // 지운 클라이언트는 세지 않는다.
   await pool.query('update auth.oauth_clients set deleted_at=now() where id=$1',[EXTRA]);
   await addClient(GEMINI,'Gemini',GEMINI_BACK);
   await pool.query("update supabase_migrations.schema_migrations set name='other' where version='20261228100000'");
   await stops(/MCP_OTHER_AI_PREREQUISITE_CHANGED/);
   await pool.query("update supabase_migrations.schema_migrations set name='mcp_reading_read' where version='20261228100000'");
   // 운영자 작업공간(통화 기능)이 둘이면 어느 작업공간인지 정할 수 없어 멈춘다. 하나도 없을 때도.
   await pool.query(`insert into public.app_operator_features values ('${WS_B}', 'calls')`);
   await stops(/MCP_OTHER_AI_OPERATOR_CLAUDE_ROW_NOT_ONE/);
   await pool.query(`delete from public.app_operator_features where feature='calls'`);
   await stops(/MCP_OTHER_AI_OPERATOR_CLAUDE_ROW_NOT_ONE/);
   await pool.query(`insert into public.app_operator_features values ('${WS_A}', 'calls')`);
   await pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri) values ('${WS_B}', '${UNKNOWN}', 'chatgpt', 'X', 'https://x.example.test/cb')`);
   await stops(/MCP_OTHER_AI_ROW_ALREADY_PRESENT/);
   await pool.query(`delete from public.app_mcp_clients where client_key='chatgpt'`);
   assert.equal((await pool.query(`select count(*)::int as n from public.app_mcp_clients where client_key in ('chatgpt','gemini')`)).rows[0].n,0);
  });

  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck),untouched=await others(),fnsBefore=await functions();
  await t.test('precheck yes, dry-run changes nothing, apply passes postcheck, second apply refused; new rows are off with write off',async()=>{
   assert.deepEqual(beforeCheck.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   assert.equal(beforeCheck.find(r=>r.item==='clients to insert').value,'1');
   assert.ok(fnsBefore.length>=8);
   assert.equal(beforeCheck.find(r=>r.item==='operator claude rows').value,'1');
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.deepEqual(await functions(),fnsBefore);
   const ap=await run('apply','9982');assert.equal(ap.ok,true,ap.summary);
   const after=await readOnly(postcheck);
   assert.deepEqual(after.filter(r=>(r.ok??r.value)==='아니오').map(r=>r.item),[]);
   const again=await run('apply','9983');assert.equal(again.ok,false);
   const rows=(await pool.query(`select workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on, photo_on, revoked_before, area_diary, area_family, area_reading
     from public.app_mcp_clients where client_key in ('chatgpt','gemini') order by client_key`)).rows;
   assert.deepEqual(rows,[
    {workspace_id:WS_A,client_id:CHATGPT,client_key:'chatgpt',name:'ChatGPT',redirect_uri:CHATGPT_BACK,kind:'general',enabled:false,write_on:false,photo_on:false,revoked_before:null,area_diary:true,area_family:true,area_reading:true}]);
   // 이름이 Gemini인 연결 앱은 등록돼 있어도 넣지 않는다 — 그 열쇠는 전처럼 거절.
   await refuse(gate(key(GEMINI)),'NOT_ALLOWED');
   await refuse(wgate(key(GEMINI)),'NOT_ALLOWED');
   // AI 연결 함수는 본문·권한 모두 그대로(앞 단계가 다시 만든 판을 되돌리지 않음), 사전·사후 확인의 값도 같다.
   assert.deepEqual(await functions(),fnsBefore);
   for(const item of ['mcp functions hash','clients policies hash','clients grants hash'])
    assert.equal(after.find(r=>r.item===item).value,beforeCheck.find(r=>r.item===item).value,item);
   // Claude 줄(두 작업공간)·봇 줄·Muse 줄은 글자 하나 안 바뀜.
   assert.deepEqual(await others(),untouched);
  });
  // 나중에 다른 AI 하나가 더해진 모양(새 번호 migration이 넣을 줄과 같은 꺼진 줄) — 아래는 연결 둘이 서로 섞이지 않는지를 본다.
  await pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on) values ('${WS_A}', '${GEMINI}', 'gemini', 'Gemini', '${GEMINI_BACK}', 'general', false, false)`);

  await t.test('off until the user turns it on: read and write refused, tools hidden; Claude and unknown clients as before',async()=>{
   for(const c of [CHATGPT,GEMINI]){
    await refuse(gate(key(c)),'DISCONNECTED');
    await refuse(wgate(key(c)),'DISCONNECTED');
    assert.equal((await tools(key(c))).allowed,false);
   }
   assert.equal(await gate(key(CLAUDE)),WS_A);
   await refuse(gate(key(UNKNOWN)),'NOT_ALLOWED');
   await refuse(wgate(key(UNKNOWN)),'NOT_ALLOWED');
   await clearLogs();
  });

  await t.test('each connection: the owner turns it on in the screen, read passes, write needs its own switch; the other stays as it was',async()=>{
   assert.equal(await screen('chatgpt','enabled=true'),1);
   assert.equal(await gate(key(CHATGPT)),WS_A);
   await refuse(wgate(key(CHATGPT)),'WRITE_OFF');
   await refuse(gate(key(GEMINI)),'DISCONNECTED');
   assert.equal(await screen('chatgpt','write_on=true'),1);
   assert.equal(await wgate(key(CHATGPT)),WS_A);
   assert.equal((await tools(key(CHATGPT))).allowed,true);
   await refuse(wgate(key(GEMINI)),'DISCONNECTED');
   assert.equal(await screen('gemini','enabled=true, write_on=true'),1);
   assert.equal(await gate(key(GEMINI)),WS_A);
   assert.equal(await wgate(key(GEMINI)),WS_A);
   // 영역 스위치도 연결마다: ChatGPT의 일기만 끄면 Gemini·Claude 일기는 그대로.
   assert.equal(await screen('chatgpt','area_diary=false'),1);
   await refuse(gate(key(CHATGPT),'web2_day_list'),'AREA_OFF');
   assert.equal(await gate(key(GEMINI),'web2_day_list'),WS_A);
   assert.equal(await gate(key(CLAUDE),'web2_day_list'),WS_A);
   assert.equal(await screen('chatgpt','area_diary=true'),1);
   // 허용 도구 밖 이름은 어느 연결이든 거절(문지기 목록 그대로).
   await refuse(gate(key(CHATGPT),'web2_everything'),'NOT_ALLOWED');
   await refuse(wgate(key(GEMINI),'web2_delete_forever'),'NOT_ALLOWED');
  });

  await t.test('logs say which connection; the client cannot choose its own name',async()=>{
   const keys=(await pool.query('select client_key, count(*)::int as n from public.app_mcp_read_log group by client_key order by client_key')).rows;
   assert.deepEqual(keys.map(r=>r.client_key),['chatgpt','claude','gemini']);
   // 쓰기 기록 줄의 연결 이름도 서버가 열쇠로 채운다(넣는 쪽이 claude라고 적어도 gemini로 남는다).
   const w=await as('postgres',key(GEMINI),`insert into public.app_mcp_write_log(workspace_id, tool, kind, action, client_key) values ('${WS_A}', 'web2_note_create', 'note', 'create', 'claude') returning client_key`);
   assert.equal(w.rows[0].client_key,'gemini');
   // 연결 줄이 없는 열쇠로는 기록 줄도 못 남긴다.
   await refuse(as('postgres',key(UNKNOWN),`insert into public.app_mcp_read_log(workspace_id, tool, status) values ('${WS_A}', 'web2_org_status', 'ok')`),'NOT_ALLOWED');
   await clearLogs();
  });

  await t.test('one workspace only: another workspace owner holding the same client key is refused; card shows only my registered row',async()=>{
   await refuse(gate(key(CHATGPT,STRANGER)),'NOT_ALLOWED');
   await refuse(wgate(key(GEMINI,STRANGER)),'NOT_ALLOWED');
   assert.deepEqual(await card(normal(),CHATGPT),{name:'ChatGPT',redirect_uri:CHATGPT_BACK,kind:'general'});
   assert.deepEqual(await card(normal(),GEMINI),{name:'Gemini',redirect_uri:GEMINI_BACK,kind:'general'});
   assert.equal(await card(normal(STRANGER),CHATGPT),null);
   assert.equal(await card(normal(),UNKNOWN),null);
   await refuse(card(key(CHATGPT),CHATGPT),'NOT_ALLOWED');
   await clearLogs();
  });

  await t.test('no AI key can change settings: not its own row, not another row, not the old settings table, no insert, no delete',async()=>{
   for(const c of [CHATGPT,GEMINI,CLAUDE]){
    for(const ck of ['chatgpt','gemini','claude','tg_bot'])assert.equal(await screen(ck,'enabled=true, write_on=true, revoked_before=null, area_family=true',key(c)),0,c+' '+ck);
    assert.equal((await as('authenticated',key(c),`update public.app_mcp_settings set enabled=true, write_enabled=true where workspace_id='${WS_A}'`)).rowCount,0);
   }
   // 일반 로그인이어도 줄을 넣거나 지우거나 클라이언트·주소·종류를 바꿀 수는 없다(SQL로만).
   await assert.rejects(as('authenticated',normal(),`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri) values ('${WS_A}', '${UNKNOWN}', 'other', 'Other', 'https://x.example.test/cb')`),/permission denied/);
   await assert.rejects(as('authenticated',normal(),`delete from public.app_mcp_clients where client_key='chatgpt'`),/permission denied/);
   for(const set of ["redirect_uri='https://evil.example.test/cb'","client_id='"+UNKNOWN+"'","kind='bot'","client_key='claude2'","name='Claude'"])
    await assert.rejects(screen('chatgpt',set),/permission denied/,set);
   // 남의 작업공간 주인은 내 줄을 못 고친다.
   assert.equal(await screen('chatgpt','enabled=false',normal(STRANGER)),0);
   // 로그인 안 한 요청은 표를 못 읽는다.
   await assert.rejects(as('anon',null,'select count(*) from public.app_mcp_clients'),/permission denied/);
  });

  await t.test('limits are counted per connection: one connection at its cap does not stop the others',async()=>{
   await as('postgres',key(CHATGPT),`insert into public.app_mcp_read_log(workspace_id, tool, status) select '${WS_A}', 'web2_org_status', 'ok' from generate_series(1,20)`);
   await refuse(gate(key(CHATGPT)),'RATE_LIMITED');
   assert.equal(await gate(key(GEMINI)),WS_A);
   assert.equal(await gate(key(CLAUDE)),WS_A);
   await as('postgres',key(GEMINI),`insert into public.app_mcp_write_log(workspace_id, tool, kind, action) select '${WS_A}', 'web2_note_create', 'note', 'create' from generate_series(1,10)`);
   await refuse(wgate(key(GEMINI)),'RATE_LIMITED');
   assert.equal(await wgate(key(CHATGPT)),WS_A);
   assert.equal(await wgate(key(CLAUDE)),WS_A);
   await clearLogs();
  });

  await t.test('disconnect one: its old key is refused at once, the others keep working, a new login after that works again; switch off works too',async()=>{
   assert.equal(await screen('chatgpt','revoked_before=now()'),1);
   await refuse(gate(key(CHATGPT)),'DISCONNECTED');
   await refuse(wgate(key(CHATGPT)),'DISCONNECTED');
   assert.equal(await gate(key(GEMINI)),WS_A);
   assert.equal(await wgate(key(GEMINI)),WS_A);
   assert.equal(await gate(key(CLAUDE)),WS_A);
   assert.equal(await wgate(key(CLAUDE)),WS_A);
   // 끊은 뒤 다시 동의해 받은 새 열쇠(세션이 끊은 시각 뒤)는 통과.
   assert.equal(await gate(key(CHATGPT,OWNER,SESSION_LATER)),WS_A);
   // 세션 번호가 없거나 모양이 틀린 열쇠는 끊은 연결에서 통과하지 못한다.
   await refuse(gate({sub:OWNER,role:'authenticated',client_id:CHATGPT}),'DISCONNECTED');
   // Gemini를 끄면 바로 막히고 ChatGPT(새 열쇠)·Claude는 그대로.
   assert.equal(await screen('gemini','enabled=false'),1);
   await refuse(gate(key(GEMINI)),'DISCONNECTED');
   await refuse(wgate(key(GEMINI)),'DISCONNECTED');
   assert.equal(await gate(key(CHATGPT,OWNER,SESSION_LATER)),WS_A);
   assert.equal(await gate(key(CLAUDE)),WS_A);
   // [모든 연결 끊기](옛 설정 표의 끊은 시각)는 다른 AI 줄에도 닿는다.
   assert.equal((await as('authenticated',normal(),`update public.app_mcp_settings set revoked_before=now() + interval '2 hours' where workspace_id='${WS_A}'`)).rowCount,1);
   await refuse(gate(key(CHATGPT,OWNER,SESSION_LATER)),'DISCONNECTED');
   await refuse(gate(key(CLAUDE)),'DISCONNECTED');
   await pool.query(`update public.app_mcp_settings set revoked_before=null where workspace_id='${WS_A}'; update public.app_mcp_clients set revoked_before=null where workspace_id='${WS_A}'`);
   await clearLogs();
  });

  await t.test('rollback: the row and the history row go, a later AI row stays, snapshot equals the one before apply, Claude and bot rows untouched, the keys are refused again',async()=>{
   const keep=(await others()).map(r=>r.client_key);
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.deepEqual((await others()).map(r=>r.client_key),keep);
   await refuse(gate(key(CHATGPT)),'NOT_ALLOWED');
   await refuse(wgate(key(CHATGPT)),'NOT_ALLOWED');
   assert.deepEqual(await functions(),fnsBefore);
   // 나중에 더한 다른 AI 줄은 건드리지 않는다.
   assert.equal(await screen('gemini','enabled=true'),1);
   assert.equal(await gate(key(GEMINI)),WS_A);
   assert.equal(await gate(key(CLAUDE)),WS_A);
   // 되돌린 뒤 한 번 더 되돌리면 멈춘다(지울 것이 없음).
   {const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/MCP_OTHER_AI_ROLLBACK_BLOCKED/);await c.query('rollback');}finally{c.release();}}
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (가짜 클라이언트 id).
// MCP-다른AI Codex(20270129000000_mcp_codex_local, 설계 docs/design/mcp-other-ai.md 10절): 되돌아올 주소 검사에 이 PC 안 주소 하나를 더하고 Codex 줄 하나 넣기.
// 문지기는 이 PR이 바꾸지 않는다 — 저장소 마지막 판의 문지기 위에서 본다(본보기 mcp-other-ai-rows-db.test.mjs와 같은 바탕).
// 지킬 것: 승인형 workflow 전체 흐름(dry-run 무변화·apply·postcheck·두 번째 apply 거절), 등록 없음·이름 둘·다른 주소·검사가 이미 바뀜·줄이 이미 있음이면 멈춤,
// 다른 짧은 이름·다른 종류는 http 주소를 못 넣음, 켜기 전 읽기·쓰기 거절, 켠 뒤 읽기만·쓰기는 따로, 끊은 뒤 옛 열쇠 거절,
// Claude·ChatGPT·텔레그램 봇 줄은 글자 하나 안 바뀜, 되돌리기 뒤 snapshot 그대로.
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
const version='20270129000000',name='mcp_codex_local',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLAUDE='31000000-0000-4000-8000-0000000000c1',MUSE='31000000-0000-4000-8000-0000000000c2',MUSE_PHOTO='31000000-0000-4000-8000-0000000000c3',
 CHATGPT='31000000-0000-4000-8000-0000000000c4',BOT='31000000-0000-4000-8000-0000000000c6',
 CODEX='31000000-0000-4000-8000-0000000000c8',EXTRA='31000000-0000-4000-8000-0000000000c7',UNKNOWN='31000000-0000-4000-8000-0000000000c9';
const SESSION_NEW='40000000-0000-4000-8000-000000000002',SESSION_B='40000000-0000-4000-8000-000000000003',SESSION_LATER='40000000-0000-4000-8000-000000000004';
const GATES=['private.app_mcp_gate','private.app_mcp_write_check','private.app_mcp_write_gate'],LISTS=['private.app_mcp_tgb_read_tools','private.app_mcp_bot_write_tools','private.app_mcp_write_ext_tools'];
const NOTE_A='26000000-0000-4000-8000-0000000000a1';
// 이 PC에서 도는 Codex가 돌아올 주소(Auth에 등록한 값 그대로, 비밀값 아님).
const BACK='http://127.0.0.1:55437/callback/Xr0K-B7IDGHA',CHATGPT_BACK='https://chatgpt.com/connector_platform_oauth_redirect';
const ORIGINAL="CHECK ((((char_length(redirect_uri) >= 9) AND (char_length(redirect_uri) <= 500)) AND (redirect_uri ~ '^https://[^[:space:][:cntrl:],]+$'::text)))";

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
  insert into public.app_operator_features values ('${WS_A}', 'mcp_write'), ('${WS_A}', 'calls'), ('${WS_A}', 'full_app'), ('${WS_A}', 'tg_bot'), ('${WS_B}', 'mcp_write');
  insert into auth.sessions(id, user_id, created_at) values ('${SESSION_NEW}', '${OWNER}', now() - interval '1 hour'), ('${SESSION_B}', '${STRANGER}', now() - interval '1 hour');
  insert into supabase_migrations.schema_migrations(version, name) values ('20261128120000', 'mcp_claude_attach'), ('20261212130000', 'mcp_claude_open_all'),
    ('20261215030000', 'tg_send_db'), ('20261216220000', 'bargaining_mcp_read');`;


test('mcp codex local db: plan, stops, dry-run, apply off by default, redirect check widened by one exact address, read/write/revoke, other rows unchanged, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-codex-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
   insert into supabase_migrations.schema_migrations(version, name) values ('20261228100000', 'mcp_reading_read'), ('20270118000000', 'mcp_other_ai_rows');
   insert into auth.oauth_clients(id, client_name, redirect_uris) values ('${BOT}', 'Telegram bot', 'https://bot.example.test/callback'), ('${CHATGPT}', 'ChatGPT', '${CHATGPT_BACK}');
   insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled) values
    ('${WS_A}', '${CHATGPT}', 'chatgpt', 'ChatGPT', '${CHATGPT_BACK}', 'general', true),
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
  const refuse=async(p,msg)=>{await assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});};
  const stops=async re=>{const c=await pool.connect();try{await assert.rejects(c.query(migration),re);await c.query('rollback');}finally{c.release();}};
  const clearLogs=()=>pool.query('delete from public.app_mcp_read_log; delete from public.app_mcp_write_log');
  // 화면(주인·일반 로그인)이 그 줄 하나를 고친다.
  const screen=(ck,set,claims=normal())=>as('authenticated',claims,`update public.app_mcp_clients set ${set} where workspace_id='${WS_A}' and client_key='${ck}'`).then(r=>r.rowCount);
  const functions=()=>pool.query(`select p.oid::regprocedure::text as f, p.prosrc, p.prosecdef, p.proconfig, p.proacl::text as acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and left(p.proname::text,8)='app_mcp_' order by 1`).then(r=>r.rows);
  const others=()=>pool.query(`select client_key, to_jsonb(c) as row from public.app_mcp_clients c where client_key<>'codex' order by workspace_id, client_key`).then(r=>r.rows);
  const addClient=(id,nm,uri)=>pool.query('insert into auth.oauth_clients(id, client_name, redirect_uris) values ($1,$2,$3)',[id,nm,uri]);
  const dropClient=id=>pool.query('delete from auth.oauth_clients where id=$1',[id]);
  const checkDef=()=>pool.query("select pg_get_constraintdef(oid) as d from pg_constraint where conrelid='public.app_mcp_clients'::regclass and conname='app_mcp_clients_redirect_check'").then(r=>r.rows[0].d);
  // 표 검사만 보는 넣기(문지기·권한 말고): 주인 역할로 넣어 보고 늘 취소한다.
  const putRow=async(ck,uri,kind='general')=>{const c=await pool.connect();try{await c.query('begin');await c.query('insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind) values ($1,$2,$3,$4,$5,$6)',[WS_B,UNKNOWN,ck,'X',uri,kind]);return true;}finally{await c.query('rollback');c.release();}};
  const badUri=(ck,uri,kind)=>assert.rejects(putRow(ck,uri,kind),/app_mcp_clients_redirect_check/,ck+' '+uri);

  await t.test('files: expanded rules accept the check swap as it is, summary 3 lines, checks are read-only, no grants, no ids or secrets',()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.mode,mode);assert.deepEqual(plan.targets,['app_mcp_clients']);}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\bgrant\b|\brevoke\b|create (or replace )?function|(alter|drop) function|create policy|alter policy|drop policy|create table|disable row level|alter role|not valid|rtw_|app_collab_|insert into public\.app_operator_features/i);
   // 표를 고치는 문장은 그 검사 하나를 지우고 다시 거는 둘뿐.
   assert.deepEqual([...code.matchAll(/alter table ([^;]*?)(?: check|;)/g)].map(m=>m[1].trim()),['public.app_mcp_clients drop constraint app_mcp_clients_redirect_check','public.app_mcp_clients add constraint app_mcp_clients_redirect_check']);
   assert.match(code,/'general', false, false, false, null/);
   for(const sql of [migration,summary,precheck,postcheck,snapshot,rollbackSQL])assert.doesNotMatch(sql,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|client_secret/i);
  });

  await t.test('before apply: the callback cannot be stored for any row, the Codex key is refused, the three existing connections pass',async()=>{
   assert.equal(await checkDef(),ORIGINAL);
   for(const ck of ['codex','other'])await badUri(ck,BACK);
   await refuse(gate(key(CODEX)),'NOT_ALLOWED');
   await refuse(wgate(key(CODEX)),'NOT_ALLOWED');
   for(const c of [CLAUDE,CHATGPT,BOT])assert.equal(await gate(key(c)),WS_A);
   await clearLogs();
  });

  await t.test('stops: nothing registered, another address, name twice, prerequisite or check changed, operator Claude row not one, row already present',async()=>{
   await stops(/MCP_CODEX_NO_CLIENT/);
   assert.equal((await readOnly(precheck)).find(r=>r.item==='clients to insert').value,'0');
   await addClient(EXTRA,'Codex',BACK+'/');
   for(const uri of [BACK+'/',BACK.replace('55437','55438'),BACK.replace(':55437',''),BACK.replace('127.0.0.1','localhost'),BACK.replace('127.0.0.1','[::1]'),BACK.replace('http:','https:'),BACK+'?x=1',BACK+',https://evil.example.test/cb',BACK+' ',
     BACK.replace('127.0.0.1','127.0.0.1.evil.example.test'),'http://127.0.0.1:55437/*','https://evil.example.test/callback/Xr0K-B7IDGHA']){
    await pool.query('update auth.oauth_clients set redirect_uris=$2 where id=$1',[EXTRA,uri]);
    await stops(/MCP_CODEX_REDIRECT_NOT_EXPECTED/);
    assert.equal((await readOnly(precheck)).find(r=>r.item==='named clients all have expected redirect').value,'아니오',uri);
   }
   await dropClient(EXTRA);
   await addClient(CODEX,'Codex',BACK);
   await addClient(EXTRA,'Codex',BACK);
   await stops(/MCP_CODEX_CLIENT_NAME_NOT_UNIQUE/);
   assert.equal((await readOnly(precheck)).find(r=>r.item==='client names unique').value,'아니오');
   // 지운 클라이언트는 세지 않는다.
   await pool.query('update auth.oauth_clients set deleted_at=now() where id=$1',[EXTRA]);
   await pool.query("update supabase_migrations.schema_migrations set name='other' where version='20261228100000'");
   await stops(/MCP_CODEX_PREREQUISITE_CHANGED/);
   await pool.query("update supabase_migrations.schema_migrations set name='mcp_reading_read' where version='20261228100000'");
   // 다른 migration이 주소 검사를 먼저 바꿨으면 덮어쓰지 않는다.
   const swap=def=>pool.query(`alter table public.app_mcp_clients drop constraint app_mcp_clients_redirect_check; alter table public.app_mcp_clients add constraint app_mcp_clients_redirect_check ${def}`);
   await swap("check (char_length(redirect_uri) between 9 and 400 and redirect_uri ~ '^https://[^[:space:][:cntrl:],]+$')");
   await stops(/MCP_CODEX_REDIRECT_CHECK_CHANGED/);
   assert.equal((await readOnly(precheck)).find(r=>r.item==='redirect check is the original').value,'아니오');
   await swap("check (char_length(redirect_uri) between 9 and 500 and redirect_uri ~ '^https://[^[:space:][:cntrl:],]+$')");assert.equal(await checkDef(),ORIGINAL);
   await pool.query(`insert into public.app_operator_features values ('${WS_B}', 'calls')`);
   await stops(/MCP_CODEX_OPERATOR_CLAUDE_ROW_NOT_ONE/);
   await pool.query(`delete from public.app_operator_features where feature='calls'`);
   await stops(/MCP_CODEX_OPERATOR_CLAUDE_ROW_NOT_ONE/);
   await pool.query(`insert into public.app_operator_features values ('${WS_A}', 'calls')`);
   for(const [id,ck] of [[UNKNOWN,'codex'],[CODEX,'other']]){
    await pool.query(`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri) values ('${WS_B}', '${id}', '${ck}', 'X', 'https://x.example.test/cb')`);
    await stops(/MCP_CODEX_ROW_ALREADY_PRESENT/);
    await pool.query(`delete from public.app_mcp_clients where client_key='${ck}'`);
   }
   assert.equal(await checkDef(),ORIGINAL);
  });

  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck),untouched=await others(),fnsBefore=await functions();
  const hashes=['other connection rows','other connection rows hash','other constraints hash','mcp functions hash','clients policies hash','clients grants hash'];
  await t.test('precheck yes, dry-run changes nothing, apply passes postcheck, second apply refused; the new row is off with write off',async()=>{
   assert.deepEqual(untouched.filter(r=>r.row.workspace_id===WS_A).map(r=>r.client_key),['chatgpt','claude','muse','tg_bot']);
   assert.deepEqual(beforeCheck.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   assert.equal(beforeCheck.find(r=>r.item==='clients to insert').value,'1');
   // 사전·사후 확인은 예/아니오·개수·해시만 낸다(ID·주소 없음).
   for(const r of beforeCheck)assert.match(r.value,/^(예|아니오|\d+|[0-9a-f]{32})$/,r.item);
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.deepEqual(await readOnly(precheck),beforeCheck);
   assert.deepEqual(await others(),untouched);
   assert.equal(await checkDef(),ORIGINAL);
   const ap=await run('apply','9982');assert.equal(ap.ok,true,ap.summary);
   const after=await readOnly(postcheck);
   assert.deepEqual(after.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   for(const r of after)assert.match(r.value,/^(예|아니오|\d+|[0-9a-f]{32})$/,r.item);
   const again=await run('apply','9983');assert.equal(again.ok,false);
   const rows=(await pool.query(`select workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on, photo_on, revoked_before, area_diary, area_family, area_reading from public.app_mcp_clients where client_key='codex'`)).rows;
   assert.deepEqual(rows,[{workspace_id:WS_A,client_id:CODEX,client_key:'codex',name:'Codex',redirect_uri:BACK,kind:'general',enabled:false,write_on:false,photo_on:false,revoked_before:null,area_diary:true,area_family:true,area_reading:true}]);
   assert.deepEqual(await functions(),fnsBefore);
   for(const item of hashes)assert.equal(after.find(r=>r.item===item).value,beforeCheck.find(r=>r.item===item).value,item);
   // Claude·ChatGPT·텔레그램 봇 줄은 글자 하나 안 바뀜.
   assert.deepEqual(await others(),untouched);
   // snapshot에서 달라진 것은 그 검사 하나와 이번 기록뿐.
   const was=new Set(before.map(r=>JSON.stringify(r)));
   assert.deepEqual((await pool.query(snapshot)).rows.filter(r=>!was.has(JSON.stringify(r))).map(r=>r.name).sort(),[version,'app_mcp_clients_redirect_check']);
  });

  await t.test('redirect check: only a codex general row may hold that one address; every other row is https only as before',async()=>{
   for(const ck of ['other','chatgpt2','claude','codex2','codex_x'])await badUri(ck,BACK);
   for(const kind of ['bot','photo'])await badUri('codex',BACK,kind);
   for(const uri of [BACK+'/',BACK.replace('55437','55438'),BACK.replace('127.0.0.1','localhost'),BACK.replace('127.0.0.1','127.0.0.2'),BACK+'?x=1','http://127.0.0.1/','http://evil.example.test/cb'])
    for(const ck of ['codex','other'])await badUri(ck,uri);
   for(const uri of ['https://x.example.test/a,https://y.example.test/b','https://x.example.test/a b','https://','https://x.example.test/'+'a'.repeat(500)])await badUri('other',uri);
   assert.equal(await putRow('other','https://x.example.test/cb'),true);
   assert.equal(await putRow('codex',BACK),true);
   // 있는 줄의 주소를 이 PC 안으로 바꾸는 것도 표가 막는다.
   for(const ck of ['claude','chatgpt','tg_bot'])await assert.rejects(pool.query(`update public.app_mcp_clients set redirect_uri='${BACK}' where workspace_id='${WS_A}' and client_key='${ck}'`),/app_mcp_clients_redirect_check/);
   // 화면(일반 로그인)은 주소·이름·클라이언트를 못 바꾸고 줄을 못 넣는다.
   for(const set of [`redirect_uri='${BACK}'`,"client_key='codex2'","kind='bot'"])await assert.rejects(screen('codex',set),/permission denied/,set);
   await assert.rejects(as('authenticated',normal(),`insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri) values ('${WS_A}', '${UNKNOWN}', 'codex3', 'X', '${BACK}')`),/permission denied/);
   assert.deepEqual(await others(),untouched);
  });

  await t.test('off until the user turns it on; read opens with the switch, write needs its own switch; other connections as before',async()=>{
   await refuse(gate(key(CODEX)),'DISCONNECTED');
   await refuse(wgate(key(CODEX)),'DISCONNECTED');
   assert.equal((await tools(key(CODEX))).allowed,false);
   // Codex 열쇠로는 자기 줄을 못 켠다. 남의 작업공간 주인도 못 켠다.
   assert.equal(await screen('codex','enabled=true, write_on=true',key(CODEX)),0);
   assert.equal(await screen('codex','enabled=true',normal(STRANGER)),0);
   assert.equal(await screen('codex','enabled=true'),1);
   assert.equal(await gate(key(CODEX)),WS_A);
   await refuse(wgate(key(CODEX)),'WRITE_OFF');
   assert.equal((await tools(key(CODEX))).allowed,false);
   assert.equal(await screen('codex','area_diary=false'),1);
   await refuse(gate(key(CODEX),'web2_day_list'),'AREA_OFF');
   assert.equal(await gate(key(CHATGPT),'web2_day_list'),WS_A);
   assert.equal(await screen('codex','write_on=true'),1);
   assert.equal(await wgate(key(CODEX)),WS_A);
   assert.equal((await tools(key(CODEX))).allowed,true);
   // 남의 작업공간 주인이 같은 연결 앱으로 로그인해도 거절.
   await refuse(gate(key(CODEX,STRANGER)),'NOT_ALLOWED');
   await refuse(wgate(key(CODEX,STRANGER)),'NOT_ALLOWED');
   assert.deepEqual((await pool.query("select distinct client_key from public.app_mcp_read_log order by 1")).rows.map(r=>r.client_key),['chatgpt','codex']);
   assert.deepEqual(await others(),untouched);
   await clearLogs();
  });

  await t.test('disconnect: the old key is refused at once, the others keep working, a new login works again',async()=>{
   assert.equal(await screen('codex','revoked_before=now()'),1);
   await refuse(gate(key(CODEX)),'DISCONNECTED');
   await refuse(wgate(key(CODEX)),'DISCONNECTED');
   for(const c of [CLAUDE,CHATGPT,BOT])assert.equal(await gate(key(c)),WS_A);
   assert.equal(await gate(key(CODEX,OWNER,SESSION_LATER)),WS_A);
   assert.deepEqual(await others(),untouched);
   await clearLogs();
  });

  await t.test('rollback: row and history go, the check is the original again, snapshot equals the one before apply, other rows untouched, key refused',async()=>{
   // 켜 둔 채·끊은 흔적이 있어도 지운다.
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.deepEqual(await readOnly(precheck),beforeCheck);
   assert.equal(await checkDef(),ORIGINAL);
   assert.deepEqual(await others(),untouched);
   assert.deepEqual(await functions(),fnsBefore);
   await badUri('codex',BACK);
   await refuse(gate(key(CODEX)),'NOT_ALLOWED');
   await refuse(wgate(key(CODEX)),'NOT_ALLOWED');
   for(const c of [CLAUDE,CHATGPT,BOT])assert.equal(await gate(key(c)),WS_A);
   {const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/MCP_CODEX_ROLLBACK_BLOCKED/);await c.query('rollback');}finally{c.release();}}
   // 되돌린 뒤 다시 넣을 수 있다.
   const re=await run('apply','9984');assert.equal(re.ok,true,re.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

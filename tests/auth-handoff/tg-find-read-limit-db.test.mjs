// Fresh local PostgreSQL only. No Supabase, Telegram or production credentials. All data synthetic (가상 이름·지어낸 번호·지어낸 암호문).
// TGSEND2 상한 조정(20270106001000_tg_find_read_limit, 12/28 사용자 결정, 설계 docs/design/tg-send-2.md 3.6절) — through the approved DB workflow runner.
// 지킬 것: 텔레그램 받는 사람 찾기·주소록 확인은 쓰기 수에 안 들고 읽기 상한(1분 20, 다른 읽기와 함께)으로 셈, 쓰기 스위치·기능 키·위임 열쇠 같은 문은 모두 그대로,
//   찾기의 기록 줄(find_id)은 그대로, 주소록 저장·초안은 쓰기 그대로, 보내기 하루 50통 그대로, 되돌리면 앞 판 문지기.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,ORG_A,ORG_B} from './basket4-fixture.mjs';
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270106001000',name='tg_find_read_limit',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLIENT='31000000-0000-4000-8000-0000000000c1',CLIENT2='31000000-0000-4000-8000-0000000000c2',BOT='31000000-0000-4000-8000-0000000000b1';
const SESSION='40000000-0000-4000-8000-000000000002';
const SECRET_SESSION='SYNTHETICSESSIONCIPHERTEXT0000000000aaaa';
const MSG='가상 공지: 내일 회의는 3시입니다';
const ORG_A2='23000000-0000-4000-8000-0000000000a2';

const fnBlock=(src,fname)=>{
 const re=new RegExp('create (or replace )?function '+fname.replace('.','\\.')+'\\(','g');const all=[...src.matchAll(re)];
 if(!all.length)throw new Error('missing '+fname);const i=all.at(-1).index,a=src.indexOf('$$',i),b=src.indexOf('$$',a+2)+2;
 return src.slice(i,b).replace(/^create function/,'create or replace function')+';';
};
const prereqTables=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.jwt() to anon, authenticated, service_role;
  create table auth.sessions(id uuid primary key, user_id uuid not null, created_at timestamptz not null default now());
  create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id) on delete cascade, feature text not null,
    primary key (workspace_id, feature),
    constraint app_operator_features_feature_check check (feature in ('calls', 'telegram', 'gdrive_photos', 'files', 'dev_inbox', 'family', 'ai_no_cap', 'arsenal', 'outside', 'ppwu_forms', 'nojo_words', 'blog', 'photo_content', 'mcp_write', 'brief_plus', 'photo_people', 'bargaining')));
  alter table public.app_operator_features enable row level security;
  revoke all on table public.app_operator_features from public, anon, authenticated, service_role;
  create function private.app_workspace_has_feature(p_workspace uuid, p_feature text) returns boolean language sql stable security definer set search_path = '' as $$
    select p_workspace is not null and p_feature is not null and private.app_is_workspace_owner(p_workspace)
       and exists (select 1 from public.app_operator_features f where f.workspace_id = p_workspace and f.feature = p_feature) $$;
  revoke all on function private.app_workspace_has_feature(uuid, text) from public, anon, service_role;
  grant execute on function private.app_workspace_has_feature(uuid, text) to authenticated;
  create table public.app_mcp_settings(workspace_id uuid primary key references public.app_workspaces(id) on delete cascade, enabled boolean not null default false,
    allowed_client_id text, revoked_before timestamptz, write_enabled boolean not null default false, updated_at timestamptz not null default now());
  alter table public.app_mcp_settings enable row level security;
  revoke all on table public.app_mcp_settings from public, anon, authenticated, service_role;
  alter table public.app_mcp_settings add column area_diary boolean not null default true, add column area_calls boolean not null default true, add column area_recordings boolean not null default true,
    add column area_basket boolean not null default true, add column area_family boolean not null default true, add column area_telegram boolean not null default true;
  grant select on table public.app_mcp_settings to authenticated;
  create policy app_mcp_settings_owner_select on public.app_mcp_settings for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create table auth.oauth_clients(id uuid primary key, client_name text, redirect_uris text not null, client_type text not null default 'public', deleted_at timestamptz);
  insert into auth.oauth_clients(id, client_name, redirect_uris) values ('${CLIENT}', 'Claude', 'https://claude.example.test/api/mcp/auth_callback');
  create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path = '' as
    $$ select workspace_id from public.app_workspace_members where user_id = (select auth.uid()) and role = 'owner' $$;
  grant execute on function private.app_my_owner_workspaces() to authenticated;
  create function private.app_mcp_locked_areas() returns text[] language sql stable security definer set search_path = '' as $$ select '{}'::text[] $$;
  revoke all on function private.app_mcp_locked_areas() from public, anon, authenticated, service_role;
  create table public.app_mcp_read_log(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    called_at timestamptz not null default now(), tool text not null, status text not null, result_count integer, withheld_count integer,
    constraint app_mcp_read_log_tool_check check (tool in ('web2_org_status')));
  alter table public.app_mcp_read_log enable row level security;
  revoke all on table public.app_mcp_read_log from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_read_log to authenticated;
  create policy app_mcp_read_log_owner_select on public.app_mcp_read_log for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create table public.app_mcp_write_log (
    id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    called_at timestamptz not null default now(), tool text not null, kind text not null, target_id uuid, target_day date, action text not null,
    chars_before integer, chars_after integer, after_version timestamptz, undone_at timestamptz, files jsonb, file_bytes bigint,
    constraint app_mcp_write_log_tool_check check (tool in ('web2_record_get')), constraint app_mcp_write_log_kind_check check (kind in ('note')),
    constraint app_mcp_write_log_action_check check (action in ('read')));
  create table public.app_mcp_write_before(log_id uuid primary key references public.app_mcp_write_log(id) on delete cascade,
    workspace_id uuid not null references public.app_workspaces(id) on delete cascade, created_at timestamptz not null default now(), vals jsonb not null);
  alter table public.app_mcp_write_log enable row level security;
  alter table public.app_mcp_write_before enable row level security;
  revoke all on table public.app_mcp_write_log, public.app_mcp_write_before from public, anon, authenticated, service_role;
  grant select on table public.app_mcp_write_log to authenticated;
  create policy app_mcp_write_log_owner_select on public.app_mcp_write_log for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  insert into public.app_mcp_settings(workspace_id, enabled, allowed_client_id, write_enabled) values ('${WS_A}', true, '${CLIENT}', true), ('${WS_B}', true, '${CLIENT}', true);
  insert into public.app_operator_features values ('${WS_A}', 'mcp_write'), ('${WS_B}', 'mcp_write');
  insert into supabase_migrations.schema_migrations(version, name) values ('20261214100000', 'bargaining_cases'), ('20261214150000', 'mcp_note_folder_id');
  update public.app_suborganizations set name = 'A노조' where id = '${ORG_A}';
  update public.app_suborganizations set name = 'B노조' where id = '${ORG_B}';
  insert into public.app_suborganizations(id, workspace_id, name) values ('${ORG_A2}', '${WS_A}', 'B노조');`;


test('tg find read limit db: plan, apply, two lookups leave the write cap, share the read cap, stay behind the write switch, send caps unchanged, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-find-limit-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prereqTables);
  const [w1,rA,x1,r1]=await Promise.all(['20261128100000_mcp_claude_write','20261127120000_mcp_claude_read_areas','20261212130000_mcp_claude_open_all','20261120090000_mcp_claude_read'].map(f=>read('supabase/migrations/'+f+'.sql')));
  for(const c of x1.match(/alter table public\.app_mcp_write_log (?:drop|add) constraint [^;]*;/g))await pool.query(c);
  for(const [src,fname,grant] of [[w1,'private.app_mcp_write_check','(boolean)'],[w1,'private.app_mcp_write_note','(uuid, text, text, uuid, date, text, jsonb, integer, integer, timestamptz)'],
    [w1,'private.app_mcp_w_text','(jsonb, text, integer, boolean)'],[r1,'private.app_mcp_arg','(text, integer)'],[rA,'private.app_mcp_uuid','(text)'],[x1,'private.app_mcp_w_keys','(jsonb, text[])'],
    [x1,'private.app_mcp_write_ext_tools','()'],[x1,'private.app_mcp_write_gate','(text)'],[x1,'private.app_mcp_write_ext','(text, jsonb)'],[w1,'public.app_mcp_write_tools','()']]){
   await pool.query(fnBlock(src,fname));
   await pool.query(`revoke all on function ${fname}${grant} from public, anon, service_role; grant execute on function ${fname}${grant} to authenticated;`);
  }
  // 1단계(20261215030000_tg_send_db)를 저장소 원문 그대로 먼저 적용한다(운영과 같은 앞 상태).
  await pool.query(await read('supabase/migrations/20261215030000_tg_send_db.sql'));
  await pool.query(await read('supabase/migrations/20261217140000_tg_send_2_db.sql'));
  await pool.query(await read('supabase/migrations/20261218190000_tg_send_files_db.sql'));
  // 연결 표(20261217180000)를 원문으로 올리고, 문지기 둘·쓰기 확인·봇 도구 목록은 저장소 마지막 판 원문으로 맞춘다(운영과 같은 앞 상태).
  const [clients,bot,close,agree]=await Promise.all(['20261217180000_mcp_clients','20261226000000_tg_bot_db','20261226060000_tgb_commitment_close_open','20261228110000_agreement_mcp_read'].map(f=>read('supabase/migrations/'+f+'.sql')));
  const load=async(src,fname,grant)=>{await pool.query(fnBlock(src,fname));await pool.query(`revoke all on function ${fname}${grant} from public, anon, service_role; grant execute on function ${fname}${grant} to authenticated;`);};
  // 연결 표·기록 표의 연결 이름 칸·트리거까지만 그 migration 원문(그 뒤 함수들은 아래에서 마지막 판으로). 확인용 do 문은 그때의 다른 함수 md5를 보므로 뺀다.
  await pool.query(clients.slice(clients.indexOf('-- 연결 표 ---'),clients.indexOf('-- 읽기 문지기 교체.')).replace(/^do \$\$[\s\S]*?^\$\$;$/gm,''));
  await pool.query('alter table public.app_mcp_clients drop constraint app_mcp_clients_kind_check, drop constraint app_mcp_clients_photo_kind_check'); // 봇 종류는 20261226000000이 넓혔다
  await pool.query('alter table public.app_mcp_clients add column area_reading boolean not null default true');
  await pool.query("alter table public.app_operator_features drop constraint app_operator_features_feature_check");
  for(const [src,fname,grant] of [[bot,'private.app_mcp_tgb_read_tools','()'],[bot,'private.app_mcp_bot_write_tools','()'],[bot,'private.app_mcp_write_check','(boolean)'],[close,'private.app_mcp_write_gate','(text)'],[agree,'private.app_mcp_gate','(text)']])await load(src,fname,grant);
  for(const c of agree.match(/alter table public\.app_mcp_read_log (?:drop|add) constraint [^;]*;/g))await pool.query(c);
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261226060000','tgb_commitment_close_open'),('20261228110000','agreement_mcp_read')");
  const noday=await read('supabase/migrations/20270104010000_mcp_no_day_limit.sql'); // 하루 상한을 푼 판(운영과 같은 앞 상태)
  for(const f of ['private.app_mcp_write_gate','private.app_mcp_gate'])await load(noday,f,'(text)');
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20270104010000','mcp_no_day_limit')");
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,claims,sql,params=[]){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[claims?.sub||'',claims?JSON.stringify(claims):'']);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const delegated=(sub=OWNER,client=CLIENT)=>({sub,role:'authenticated',client_id:client,session_id:SESSION});
  const normal=(sub=OWNER)=>({sub,role:'authenticated'});
  const svc=(sql,params=[])=>as('service_role',null,sql,params).then(r=>r[0]?.r);
  const app=(claims,sql,params=[])=>as('authenticated',claims,sql,params).then(r=>r[0]?.r);
  const refuse=async(p,msg)=>{await assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});};
  const allow=ws=>pool.query(`insert into public.app_operator_features values ('${ws}','tg_send') on conflict do nothing`);
  const connect=ws=>pool.query(`insert into public.app_tg_send_sessions(workspace_id,status,session_ct,tg_user_id,connected_at) values ($1,'connected','${SECRET_SESSION}',777,now())
    on conflict (workspace_id) do update set status='connected',session_ct=excluded.session_ct,tg_user_id=777,connected_at=now(),pending_ct=null,pending_expires_at=null`,[ws]);
  const candidates=(ws,rows)=>pool.query(`insert into public.app_tg_send_candidates(workspace_id,find_id,tg_user_id,access_hash,name,username)
    select $1, gen_random_uuid(), (e->>'u')::bigint, (e->>'h')::bigint, e->>'n', e->>'un' from jsonb_array_elements($2::jsonb) e`,[ws,JSON.stringify(rows)]);
  await pool.query(`create function public.app_mcp_write_tool_probe(p_tool text, p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
    begin if p_tool = any (private.app_mcp_write_ext_tools()) then return private.app_mcp_write_ext(p_tool, p_args); end if;
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'; end $$;
    revoke all on function public.app_mcp_write_tool_probe(text, jsonb) from public, anon, service_role; grant execute on function public.app_mcp_write_tool_probe(text, jsonb) to authenticated;`);
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);
  const tool=async(claims,n,args={})=>(await as('authenticated',claims,'select public.app_mcp_write_tool_probe($1,$2::jsonb) as r',[n,JSON.stringify(args)]))[0].r;
  const find=(claims=delegated(),q='가상')=>tool(claims,'web2_tg_recipients_find',{query:q}),resolve=(claims=delegated(),q='홍길동')=>tool(claims,'web2_tg_contacts_resolve',{query:q});
  const gate=(g,name,claims=delegated())=>as('authenticated',claims,`select private.${g}($1) r`,[name]).then(r=>r[0].r);
  const wipe=()=>pool.query('delete from public.app_mcp_write_log; delete from public.app_mcp_read_log');
  const logs=async table=>(await pool.query(`select tool,count(*)::int n from public.${table} group by 1 order by 1`)).rows;
  // 연결 이름을 채우는 트리거는 부른 연결이 있어야 하므로 씨앗 줄을 넣는 동안만 끈다.
  const seed=async(table,count,toolName,ago='30 minutes')=>{await pool.query(`alter table public.${table} disable trigger user`);await pool.query(table==='app_mcp_read_log'
    ?`insert into public.app_mcp_read_log(workspace_id,client_key,tool,status,called_at) select $1,$2,$3,'ok',greatest(now()-interval '${ago}',((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul') from generate_series(1,$4::int)`
    :`insert into public.app_mcp_write_log(workspace_id,client_key,tool,kind,action,called_at) select $1,$2,$3,'tg_send','find',greatest(now()-interval '${ago}',((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul') from generate_series(1,$4::int)`,[WS_A,'claude',toolName,count]);await pool.query(`alter table public.${table} enable trigger user`);};
  // 하루 셈은 서울 자정부터라, 자정 바로 뒤에 돌면 '30분 전'이 1분 안에 들 수 있다 — 그때는 1분 상한이 먼저 걸려도 같은 코드(RATE_LIMITED)다.
  await allow(WS_A);await connect(WS_A);
  await pool.query("insert into public.app_operator_features values ($1,'full_app') on conflict do nothing",[WS_A]);
  await pool.query("insert into public.app_tg_contacts(workspace_id,kind,name,peer_kind,peer_id,created_via,trusted_at) values ($1,'person','홍길동','user',101,'app',now())",[WS_A]);

  await t.test('plan: full flow, two gates only, summary 3 lines, precheck all yes',async()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.functions.length,2);}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\bto (anon|public|service_role)\b|row level security|(create|alter|drop) (policy|trigger)|create table|alter role|vault\.|cron\.|rtw_|app_tg_send_enqueue/i);
   assert.equal(summary.trim().split('\n').length,3);for(const r of beforeCheck)assert.equal(r.value,'예',r.item);
   // 앞 판과 다른 줄: 더하기만 있고 빠진 줄은 셈 두 줄·이름 목록 끝 한 줄뿐.
   const lines=x=>x.split('\n').map(l=>l.trim()).filter(l=>l&&!l.startsWith('--'));
   for(const [src,f,gone] of [[noday,'private.app_mcp_write_gate',2],[noday,'private.app_mcp_gate',1]]){const a=lines(fnBlock(src,f)),b=lines(fnBlock(migration,f));assert.equal(a.filter(l=>!b.includes(l)).length,gone,f);}
  });
  await t.test('before: lookups use up the write cap (10 a minute)',async()=>{
   for(let i=0;i<5;i++){await find();await resolve();}
   await refuse(find(),'RATE_LIMITED');await refuse(gate('app_mcp_write_gate','web2_tg_contact_save'),'RATE_LIMITED');assert.deepEqual(await logs('app_mcp_read_log'),[]);await wipe();
  });
  await t.test('dry-run leaves everything, apply passes postcheck',async()=>{
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const done=await run('apply','9972');assert.equal(done.ok,true,done.summary);for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
  });
  await t.test('lookups leave the write cap alone, write one read-log row each and share 20 a minute with other reads',async()=>{
   for(let i=0;i<10;i++){const f=(await find()).result;assert.equal((await pool.query('select tool from public.app_mcp_write_log where id=$1',[f.find_id])).rows[0].tool,'web2_tg_recipients_find');assert.equal((await resolve()).result,'one');}
   assert.deepEqual(await logs('app_mcp_read_log'),[{tool:'web2_tg_contacts_resolve',n:10},{tool:'web2_tg_recipients_find',n:10}]);
   await refuse(find(),'RATE_LIMITED');await refuse(resolve(),'RATE_LIMITED');await refuse(gate('app_mcp_gate','ledger_search'),'RATE_LIMITED');           // 다른 읽기와 함께 셈
   assert.equal(await gate('app_mcp_write_gate','web2_tg_contact_save'),WS_A);                                                                       // 쓰기는 하나도 안 쓴 것과 같다
   // 연 찾기는 지금처럼 이어진다(후보 넣기까지).
   await wipe();const f=(await find()).result;assert.equal((await svc('select public.app_tg_send_find_open($1) r',[f.find_id])).workspace_id,WS_A);
   assert.deepEqual(await svc("select public.app_tg_send_candidates_put($1,$2::jsonb) r",[f.find_id,JSON.stringify([{user_id:'301',name:'가상 후보'}])]),{ok:true,count:1});
   // 다른 읽기를 먼저 다 쓰면 찾기도 막힌다.
   await wipe();for(let i=0;i<20;i++)await gate('app_mcp_gate','ledger_search');await refuse(find(),'RATE_LIMITED');await refuse(resolve(),'RATE_LIMITED');await wipe();
  });
  await t.test('no day cap comes back; lookups leave the write minute cap alone',async()=>{
   if((await pool.query("select now()-((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul' > interval '3 minutes' ok")).rows[0].ok){ // 자정 바로 뒤에는 씨앗 줄이 1분 안에 든다
    await seed('app_mcp_read_log',900,'ledger_search');await seed('app_mcp_write_log',500,'web2_tg_sends_list');
    await find();assert.equal((await resolve()).result,'one');assert.equal(await gate('app_mcp_write_gate','web2_tg_contact_save'),WS_A);await wipe();
   }
   for(let i=0;i<9;i++)await tool(delegated(),'web2_tg_sends_list');await find();await tool(delegated(),'web2_tg_sends_list');await refuse(tool(delegated(),'web2_tg_sends_list'),'RATE_LIMITED');await wipe(); // 다른 도구는 1분 10번 그대로
   await tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'301'});assert.deepEqual([await logs('app_mcp_read_log'),(await logs('app_mcp_write_log')).map(r=>r.tool)],[[],['web2_tg_contact_save']]);await wipe();
  });
  await t.test('every write door stays: switch, disconnect, feature keys, unknown connection, photo and bot connections, normal login — refused with no log row',async()=>{
   const closed=async(sql,undo,msg,claims=delegated())=>{await pool.query(sql);try{await refuse(find(claims),msg);await refuse(resolve(claims),msg);}finally{await pool.query(undo);}};
   const set=v=>`update public.app_mcp_clients set ${v} where workspace_id='${WS_A}' and client_key='claude'`;
   await closed(set('write_on=false'),set('write_on=true'),'WRITE_OFF');
   await closed(set('enabled=false'),set('enabled=true'),'DISCONNECTED');
   await closed(set('revoked_before=now()'),set('revoked_before=null'),'DISCONNECTED');
   for(const f of ['mcp_write','tg_send','full_app'])await closed(`delete from public.app_operator_features where workspace_id='${WS_A}' and feature='${f}'`,`insert into public.app_operator_features values ('${WS_A}','${f}')`,'NOT_ALLOWED');
   for(const c of [normal(),delegated(OWNER,CLIENT2),delegated(STRANGER)]){await refuse(find(c),'NOT_ALLOWED');await refuse(resolve(c),'NOT_ALLOWED');}
   await pool.query(`insert into public.app_mcp_clients(workspace_id,client_id,client_key,name,redirect_uri,kind,enabled,write_on) values ($1,$2,'tgbot','가상 봇','https://bot.example.test/functions/v1/tg-bot','bot',true,true)`,[WS_A,BOT]);
   await pool.query(`insert into public.app_operator_features values ('${WS_A}','tg_bot')`);
   for(const kind of ['bot','photo']){await pool.query("update public.app_mcp_clients set kind=$1 where client_key='tgbot'",[kind]);await refuse(find(delegated(OWNER,BOT)),'NOT_ALLOWED');await refuse(resolve(delegated(OWNER,BOT)),'NOT_ALLOWED');}
   await pool.query("delete from public.app_mcp_clients where client_key='tgbot'");
   assert.deepEqual([await logs('app_mcp_read_log'),await logs('app_mcp_write_log')],[[],[]]);
   await refuse(find(delegated(),''),'BAD_INPUT');assert.deepEqual(await logs('app_mcp_read_log'),[]);                                              // 틀린 입력은 횟수를 쓰지 않는다(전과 같음)
  });
  await t.test('send steps unchanged: prepare still counts as a write and still needs a confirm; 50 a day',async()=>{
   const who=(await pool.query('select id from public.app_tg_contacts where peer_id=101')).rows[0].id;
   const d=(await tool(delegated(),'web2_tg_send_prepare',{text:MSG,to:[{contact_id:who}]})).result;assert.ok(d.draft_id);
   assert.deepEqual([await logs('app_mcp_read_log'),(await logs('app_mcp_write_log')).map(r=>r.tool)],[[],['web2_tg_send_prepare']]);
   assert.equal((await pool.query("select status from public.app_tg_sends where id=$1",[d.draft_id])).rows[0].status,'draft');await tool(delegated(),'web2_tg_send_cancel',{draft_id:d.draft_id});
   for(const [i,count] of [20,20,10].entries()){const job=(await pool.query("insert into public.app_tg_sends(workspace_id,text,text_hash,recipient_count,status,source,finished_at) values ($1,'가상 옛 글',repeat('a',64),$2,'done','claude',now()) returning id",[WS_A,count])).rows[0].id;
    await pool.query("insert into public.app_tg_send_items(job_id,workspace_id,position,tg_user_id,name,status,sent_at,tg_message_id) select $1,$2,g,$3::int+g,'가상','sent',now(),g from generate_series(1,$4::int) g",[job,WS_A,2000+i*100,count]);}
   await refuse(tool(delegated(),'web2_tg_send_prepare',{text:MSG+'2',to:[{contact_id:who}]}),'DAILY_LIMIT');await wipe();
  });
  await t.test('rollback brings back the previous gates, keeps log rows, can be applied again',async()=>{
   await find();const kept=await logs('app_mcp_read_log');await pool.query(rollbackSQL);assert.deepEqual(await logs('app_mcp_read_log'),kept);
   const now=(await pool.query(snapshot)).rows;assert.deepEqual(now.filter(r=>r.kind==='function'),before.filter(r=>r.kind==='function'));assert.equal(now.some(r=>r.kind==='history'),false);
   await wipe();for(let i=0;i<10;i++)await resolve();await refuse(find(),'RATE_LIMITED');await wipe();
   await assert.rejects(pool.query(rollbackSQL),/TG_FIND_READ_LIMIT_ROLLBACK_BLOCKED/);await pool.query('rollback').catch(()=>{});
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   const done=await run('apply','9973');assert.equal(done.ok,true,done.summary);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

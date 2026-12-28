// Fresh local PostgreSQL only. No Supabase, Telegram or production credentials. All data synthetic (가상 이름·지어낸 번호·지어낸 암호문).
// TGSEND2 텔레그램 연락처를 하루 한 번 저절로 주소록에(20270107000000_tg_contacts_auto·20270107001000_tg_contacts_auto_cron, 12/28 사용자 결정, 설계 docs/design/tg-send-2.md 3.7절).
// 지킬 것: 새 사람만, 있는 줄·휴지통 줄은 어느 칸도 그대로, 완전히 지운 사람도 안 돌아옴, 최대를 넘으면 0명, 두 번·동시에도 한 줄, 하루 한 번(실패해도),
//   연결 안 됐거나 기능이 꺼진 작업공간은 건너뜀, 서버 키만(일반 로그인·위임 열쇠·비로그인 거절), 저절로 들어온 줄은 24시간 동안 대화 확인으로 못 보냄, 되돌리기는 줄을 남김.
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
const version='20270107000000',name='tg_contacts_auto',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLIENT='claude-test-client-0001';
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
  create table public.app_mcp_write_log (
    id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    called_at timestamptz not null default now(), tool text not null, kind text not null, target_id uuid, target_day date, action text not null,
    chars_before integer, chars_after integer, after_version timestamptz, undone_at timestamptz,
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

// 시험 PostgreSQL에는 pg_cron이 없다 → 같은 이름·같은 모양의 가짜 cron 스키마(같음).
const fakes=`create schema cron; grant usage on schema cron to supabase_read_only_user;
  create table cron.job(jobid bigserial primary key, schedule text not null, command text not null, active boolean default true, jobname text unique);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
    $f$ insert into cron.job(jobname, schedule, command) values (job_name, schedule, command) returning jobid $f$;
  create function cron.unschedule(job_name text) returns boolean language plpgsql as
    $f$ begin delete from cron.job where jobname = job_name; if not found then raise exception 'no job'; end if; return true; end $f$;
  create schema net;
  create table net.fake_requests(id bigserial primary key, url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000)
    returns bigint language sql as $f$ insert into net.fake_requests(url,body,headers) values(url,body,headers) returning id $f$;
  create schema vault;
  create table vault.secrets(id uuid primary key default gen_random_uuid(), name text unique, secret text not null, description text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null) returns uuid language sql as
    $f$ insert into vault.secrets(secret,name,description) values(new_secret,new_name,new_description) returning id $f$;
  create schema if not exists extensions;
  create or replace function extensions.gen_random_bytes(n integer) returns bytea language sql volatile as
    $f$ select substring(decode(md5(random()::text)||md5(random()::text)||md5(random()::text)||md5(random()::text),'hex') from 1 for n) $f$;
  create table public.app_cron_keys(name text primary key, secret_sha256 text not null, constraint app_cron_keys_name_check check (name ~ '^web2_[a-z0-9_]{1,40}$'), constraint app_cron_keys_sha_check check (secret_sha256 ~ '^[0-9a-f]{64}$'));
  insert into vault.secrets(name,secret) values('web2_feed_project_url','https://abcdefghijklmnopqrst.supabase.co');`;

test('tg contacts auto db: only new people, untouched rows, trash and purged people stay away, cap, once a day, server key only, 24 hour rule, cron, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-contacts-auto-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false,options:'-c cron.timezone=GMT'}));
  await pool.query(fixture);await pool.query(prereqTables);await pool.query(fakes);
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
  await pool.query(await read('supabase/migrations/20261219030000_tg_contact_app_add.sql'));
  await pool.query(await read('supabase/migrations/20261227140000_tg_group_add.sql'));
  await pool.query(await read('supabase/migrations/20261227130000_tg_contacts_trash_purge.sql'));
  await pool.query(await read('supabase/migrations/20270106000000_tg_contacts_import.sql'));
  // 읽기 상한 조정(20270106001000)은 다른 문지기만 바꾸므로 여기서는 기록만 둔다(그 시험은 tg-find-read-limit-db).
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values('20270106001000','tg_find_read_limit')");
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,claims,sql,params=[]){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[claims?.sub||'',claims?JSON.stringify(claims):'']);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const delegated=(sub=OWNER)=>({sub,role:'authenticated',client_id:CLIENT});
  const normal=(sub=OWNER)=>({sub,role:'authenticated'});
  // 쓰기 묶음 문지기의 1분 10번·하루 100번은 이 시험의 관심이 아니므로 부를 때마다 기록 시각을 하루 뒤로 민다.
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '25 hours' where called_at > now()-interval '25 hours'");
  const tool=async(claims,n,args={})=>{try{return (await as('authenticated',claims,'select public.app_mcp_write_tool_probe($1,$2::jsonb) as r',[n,JSON.stringify(args)]))[0].r;}finally{await age();}};
  const svc=(sql,params=[])=>as('service_role',null,sql,params).then(r=>r[0]?.r);
  const app=(claims,sql,params=[])=>as('authenticated',claims,sql,params).then(r=>r[0]?.r);
  const refuse=async(p,msg)=>{await assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});};
  const allow=ws=>pool.query(`insert into public.app_operator_features values ('${ws}','tg_send') on conflict do nothing`);
  const connect=ws=>pool.query(`insert into public.app_tg_send_sessions(workspace_id,status,session_ct,tg_user_id,connected_at) values ($1,'connected','${SECRET_SESSION}',777,now())
    on conflict (workspace_id) do update set status='connected',session_ct=excluded.session_ct,tg_user_id=777,connected_at=now(),pending_ct=null,pending_expires_at=null`,[ws]);
  const candidates=(ws,rows)=>pool.query(`insert into public.app_tg_send_candidates(workspace_id,find_id,tg_user_id,access_hash,name,username)
    select $1, gen_random_uuid(), (e->>'u')::bigint, (e->>'h')::bigint, e->>'n', e->>'un' from jsonb_array_elements($2::jsonb) e`,[ws,JSON.stringify(rows)]);
  const finishAll=()=>pool.query("update public.app_tg_send_items set status='sent',sent_at=now(),tg_message_id=1 where status='queued'; update public.app_tg_sends set status='done',finished_at=now() where status in ('queued','sending')");
  await pool.query(`create function public.app_mcp_write_tool_probe(p_tool text, p_args jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
    begin if p_tool = any (private.app_mcp_write_ext_tools()) then return private.app_mcp_write_ext(p_tool, p_args); end if;
    raise exception using errcode = 'PT403', message = 'NOT_ALLOWED'; end $$;
    revoke all on function public.app_mcp_write_tool_probe(text, jsonb) from public, anon, service_role; grant execute on function public.app_mcp_write_tool_probe(text, jsonb) to authenticated;`);
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);
  const open=u=>svc('select public.app_tg_app_import_open($1) r',[u]),put=(u,id,rows)=>svc('select public.app_tg_app_import_put($1,$2,$3::jsonb) r',[u,id,JSON.stringify(rows)]);
  const save=(claims,id)=>app(claims,'select public.app_tg_contact_app_import($1) r',[id]);
  const P=(id,o={})=>({user_id:String(id),access_hash:'-9001',name:'가상 사람'+id,username:'user_'+id+'x',...o});
  const many=(from,n)=>Array.from({length:n},(_,i)=>P(from+i));
  // 한 번 미리 보기: 횟수 상한은 따로 보므로 앞 기록 시각을 이틀 뒤로 민다(담긴 명단은 60분이 지난 것이 된다 — 새 미리 보기가 어차피 비움).
  const preview=async(rows,u=OWNER)=>{await pool.query("update public.app_tg_contact_imports set created_at=created_at-interval '2 days' where people is null or saved_at is not null");const o=await open(u);return put(u,o.import_id,rows);};
  const all=async()=>(await pool.query('select to_jsonb(c) j from public.app_tg_contacts c order by c.id')).rows.map(r=>r.j);
  const n=async(where='deleted_at is null')=>(await pool.query('select count(*)::int n from public.app_tg_contacts where workspace_id=$1 and '+where,[WS_A])).rows[0].n;
  const fill=async(count,ws=WS_A)=>pool.query("insert into public.app_tg_contacts(workspace_id,kind,name,peer_kind,peer_id,created_via,trusted_at) select $1,'person','채움'||g,'user',900000+g,'app',now() from generate_series(1,$2::int) g",[ws,count]);
  const clearFill=()=>pool.query('delete from public.app_tg_contacts where peer_id between 900001 and 990000');

  const autoOpen=()=>svc('select public.app_tg_app_auto_open() r'),autoPut=(run,rows)=>svc('select public.app_tg_app_auto_put($1,$2::jsonb) r',[run,JSON.stringify(rows)]);
  const state=(claims=normal())=>app(claims,'select public.app_tg_contacts_auto_state() r');
  const next=async()=>(await pool.query('select private.app_tg_contacts_auto_next() r')).rows[0].r;
  // 다음 날이 된 것처럼: 마지막으로 해 본 때를 하루 넘게 민다.
  const dayLater=()=>pool.query("update public.app_tg_contact_auto set tried_at=tried_at-interval '25 hours'");
  const settle=ws=>pool.query("update public.app_tg_send_sessions set connected_at=now()-interval '3 days' where workspace_id=$1",[ws]);
  const round=async rows=>{await dayLater();const o=await autoOpen();assert.equal(o.workspace_id,WS_A);return autoPut(o.run_id,rows);};
  const purgeAll=async()=>{await pool.query("alter table public.app_tg_contacts disable trigger app_tg_contacts_touch; update public.app_tg_contacts set deleted_at=now()-interval '31 days', updated_at=now()-interval '31 days' where deleted_at is not null; alter table public.app_tg_contacts enable trigger app_tg_contacts_touch");
   const cmd=(await pool.query("select command from cron.job where jobname='web2_tg_contacts_purge'")).rows[0].command;return Object.values((await pool.query(cmd)).rows[0])[0];};

  await t.test('plan: full flow, ten functions, no cron job here, summary 3 lines, precheck all yes; stops when the manual import is missing',async()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.functions.length,10);assert.deepEqual([plan.review.policies,plan.review.triggers,plan.review.cron||[]],[0,0,[]]);}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);assert.equal(summary.trim().split('\n').length,3);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\bto (anon|public)\b|disable row level security|(create|alter|drop) (policy|trigger)|alter role|vault\.|net\.|rtw_|app_tg_send_enqueue|app_tg_send_candidates/i);
   for(const r of beforeCheck)assert.equal(r.value,'예',r.item);
   for(const v of ['20270106000000','20270106001000']){await pool.query("update supabase_migrations.schema_migrations set version='x'||version where version=$1",[v]);
    await assert.rejects(pool.query(migration),/PREREQUISITE_CHANGED/);await pool.query('rollback');assert.ok((await readOnly(precheck)).some(r=>r.value==='아니오'));await pool.query("update supabase_migrations.schema_migrations set version=$1 where version='x'||$1",[v]);}
  });
  await t.test('before: no automatic way in; a person purged from the trash would look new again',async()=>{
   await assert.rejects(autoOpen(),{code:'42883'});await allow(WS_A);await connect(WS_A);
   await pool.query("insert into public.app_tg_contacts(workspace_id,kind,name,peer_kind,peer_id,created_via,trusted_at,deleted_at) values ($1,'person','가상 지움','user',50,'app',now(),now())",[WS_A]);
   assert.equal(await purgeAll(),1);assert.equal((await preview([P(50)])).fresh,1);
   await pool.query('delete from public.app_tg_contact_imports');await pool.query("delete from public.app_tg_send_sessions");
  });
  await t.test('dry-run leaves everything, apply passes postcheck, manual import answers as before',async()=>{
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const done=await run('apply','9972');assert.equal(done.ok,true,done.summary);for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   await connect(WS_A);const m=await preview([P(1),P(2,{name:null,username:null})]);
   assert.deepEqual({...m,import_id:!!m.import_id},{ok:true,total:2,already:0,trashed:0,unnamed:1,fresh:1,room:2000,max:2000,import_id:true});
   assert.deepEqual(await save(normal(),m.import_id),{ok:true,added:1,skipped:0});assert.equal((await all())[0].created_via,'app');
   await pool.query('delete from public.app_tg_contacts');
  });
  await t.test('whose turn: connected ten minutes, feature on, not sending, once a day from 05:00 Seoul, soon after a new connection',async()=>{
   assert.equal(await next(),null);                                                                                   // 막 연결함
   await settle(WS_A);assert.equal(await next(),WS_A);
   await connect(WS_B);await settle(WS_B);await pool.query("delete from public.app_operator_features where workspace_id=$1 and feature='tg_send'",[WS_B]);
   const job=(await pool.query("insert into public.app_tg_sends(workspace_id,text,text_hash,recipient_count,status,source) values ($1,'가상 글',repeat('a',64),1,'sending','claude') returning id",[WS_A])).rows[0].id;
   assert.equal(await next(),null);await pool.query("update public.app_tg_sends set created_at=now()-interval '20 minutes' where id=$1",[job]);assert.equal(await next(),WS_A);await pool.query('delete from public.app_tg_sends');
   for(const st of ['off','pending_code']){await pool.query(`update public.app_tg_send_sessions set status='${st}',session_ct=null,connected_at=null,tg_user_id=null,display_name=null${st==='off'?'':",pending_ct='SYNTHETICPENDING000000',pending_expires_at=now()+interval '5 minutes'"} where workspace_id=$1`,[WS_A]);assert.equal(await next(),null,st);await pool.query("update public.app_tg_send_sessions set pending_ct=null,pending_expires_at=null,status='off' where workspace_id=$1",[WS_A]);}
   assert.deepEqual(await autoOpen(),{run_id:null});await connect(WS_A);await settle(WS_A);
   const o=await autoOpen();assert.deepEqual([o.workspace_id,o.session_ct],[WS_A,SECRET_SESSION]);assert.deepEqual(await autoOpen(),{run_id:null}); // 실패해도 그날은 다시 안 함
   const at=async sql=>{await pool.query(`update public.app_tg_contact_auto set tried_at=${sql}`);return next();};
   const five="((date_trunc('day',(now() at time zone 'Asia/Seoul')-interval '5 hours')+interval '5 hours') at time zone 'Asia/Seoul')";
   assert.equal(await at(five+"-interval '2 hours'"),WS_A);assert.equal(await at(five+"+interval '1 second'"),null);assert.equal(await at("now()-interval '59 minutes'"),null);
   await pool.query("update public.app_tg_contact_auto set tried_at=now()-interval '61 minutes'");await pool.query("update public.app_tg_send_sessions set connected_at=now()-interval '11 minutes' where workspace_id=$1",[WS_A]);assert.equal(await next(),WS_A); // 새로 연결
   await pool.query('delete from public.app_tg_contact_auto');await settle(WS_A);
   const both=await Promise.all([autoOpen(),autoOpen(),autoOpen()]);assert.equal(both.filter(x=>x.run_id).length,1);await pool.query('delete from public.app_tg_contact_auto');
  });
  await t.test('only new people come in; existing, trashed and purged people stay exactly as they are; 24 hour rule; numbers only in the answer',async()=>{
   await pool.query(`insert into public.app_tg_contacts(workspace_id,kind,name,aliases,roles,peer_kind,peer_id,access_hash,tg_name,tg_username,created_via,trusted_at,send_count,deleted_at,updated_at) values
     ($1,'person','내가 고친 이름',array['가상 별칭'],'[{"title":"위원장","org_id":null}]','user',101,-1,'옛 이름','old_name','chat',now()-interval '2 days',3,null,'2026-12-20T00:00:00Z'),
     ($1,'person','휴지통 사람','{}','[]','user',102,-2,'휴지통 사람',null,'app','2026-12-01T00:00:00Z',0,now(),'2026-12-20T00:00:00Z'),
     ($1,'person','곧 비울 사람','{}','[]','user',103,-3,'곧 비울 사람',null,'app','2026-12-01T00:00:00Z',0,now()-interval '40 days','2026-11-01T00:00:00Z'),
     ($1,'group','가상 방','{}','[]','chat',104,null,'가상 방',null,'app','2026-12-01T00:00:00Z',0,now()-interval '40 days','2026-11-01T00:00:00Z'),
     ($2,'person','남의 줄','{}','[]','user',105,-4,'남의 줄',null,'app','2026-12-01T00:00:00Z',0,null,'2026-12-20T00:00:00Z')`,[WS_A,WS_B]);
   const cmd=(await pool.query("select command from cron.job where jobname='web2_tg_contacts_purge'")).rows[0].command;assert.equal(Object.values((await pool.query(cmd)).rows[0])[0],2);
   assert.deepEqual((await pool.query('select workspace_id,peer_id::text from public.app_tg_contact_gone')).rows,[{workspace_id:WS_A,peer_id:'103'}]);     // 사람 번호만(방·이름 없음)
   const old=await all(),o=await autoOpen();
   const mid=await preview([P(900)]);                                                                                  // 사람이 단추로 세던 명단은 그대로 살아 있다
   const got=await autoPut(o.run_id,[P(101),P(102),P(103),P(104),P(105),P(106,{name:null,username:null}),P(107,{name:'@user_107x'}),P(108,{name:'가'.repeat(63)+' 나',access_hash:null,username:null})]);
   assert.deepEqual(got,{ok:true,added:4,no_room:0});
   const now=await all();assert.deepEqual(now.filter(r=>old.some(x=>x.id===r.id)),old);
   const add=now.filter(r=>!old.some(x=>x.id===r.id)).sort((a,b)=>a.peer_id-b.peer_id);
   assert.deepEqual(add.map(r=>[r.workspace_id,r.kind,r.peer_kind,r.peer_id,r.name,r.created_via,r.aliases,r.roles,r.deleted_at]),[[WS_A,'person','user',104,'가상 사람104','auto',[],[],null],[WS_A,'person','user',105,'가상 사람105','auto',[],[],null],[WS_A,'person','user',107,'@user_107x','auto',[],[],null],[WS_A,'person','user',108,'가'.repeat(63),'auto',[],[],null]]);
   for(const r of add){const h=(Date.parse(r.trusted_at)-Date.now())/3600000;assert.ok(h>23.9&&h<=24.01,String(h));}
   await refuse(autoPut(o.run_id,[P(109)]),'NOT_FOUND');                                                              // 번호는 한 번만
   assert.deepEqual(await save(normal(),mid.import_id),{ok:true,added:1,skipped:0});assert.equal((await preview([P(103)])).fresh,1); // 단추는 사람이 숫자를 보고 누르는 길이라 그대로
   assert.deepEqual(await round([P(101),P(102),P(103),P(104),P(105),P(107),P(108)]),{ok:true,added:0,no_room:0});       // 다음 날: 새 사람 없음
   const kept=await all();assert.deepEqual(await round([]),{ok:true,added:0,no_room:0});assert.deepEqual(await all(),kept); // 0명으로 와도 지우지 않음
   await pool.query("update public.app_tg_contacts set deleted_at=now() where peer_id=107");assert.equal((await round([P(107)])).added,0);
   assert.ok(await purgeAll()>=2);assert.equal((await round([P(102),P(107)])).added,0);assert.equal(await n('peer_id in (102,107)'),0);  // 완전히 지운 뒤에도 안 돌아옴
   await candidates(WS_A,[{u:'107',n:'다시 넣음'}]);assert.equal((await app(normal(),"select public.app_tg_contact_app_add('107') r")).ok,true); // 사람이 직접 넣으면 된다
  });
  await t.test('new automatic person: dialog confirm refused for 24 hours, then a normal draft; nothing is sent by the import',async()=>{
   const id=(await pool.query('select id from public.app_tg_contacts where peer_id=105 and workspace_id=$1',[WS_A])).rows[0].id;
   const d=(await tool(delegated(),'web2_tg_send_prepare',{text:MSG,to:[{contact_id:id}]})).result;assert.equal(d.confirm_level,'strict');
   await refuse(tool(delegated(),'web2_tg_send_confirm',{draft_id:d.draft_id,content_hash:d.content_hash}),'NEEDS_APP_CONFIRM');
   assert.equal((await pool.query("select count(*)::int n from public.app_tg_sends where status<>'draft'")).rows[0].n,0);await tool(delegated(),'web2_tg_send_cancel',{draft_id:d.draft_id});
   await pool.query("update public.app_tg_contacts set trusted_at=now()-interval '1 minute' where id=$1",[id]);
   const e=(await tool(delegated(),'web2_tg_send_prepare',{text:MSG,to:[{contact_id:id}]})).result;assert.equal(e.confirm_level,'normal');await tool(delegated(),'web2_tg_send_cancel',{draft_id:e.draft_id});
   assert.equal((await pool.query('select count(*)::int n from public.app_tg_send_candidates where tg_user_id between 100 and 106')).rows[0].n,0);
  });
  await t.test('cap: over 2,000 brings in nobody and tells the screen how many; a wrong row brings in nobody',async()=>{
   await fill(2000-await n()-3);assert.deepEqual(await round(many(600,4)),{ok:true,added:0,no_room:4});assert.equal(await n('peer_id between 600 and 610'),0);
   const s=await state();assert.deepEqual([s.added,s.no_room,s.max],[0,4,2000]);
   assert.deepEqual(await round(many(600,3)),{ok:true,added:3,no_room:0});assert.equal(await n(),2000);await clearFill();
   await dayLater();const o=await autoOpen();for(const bad of [{},[1],[P(1,{user_id:7})],[P(1,{name:' 앞'})],[P(1),P(1)],[P(1,{workspace_id:WS_B})],null])await refuse(svc('select public.app_tg_app_auto_put($1,$2::jsonb) r',[o.run_id,bad===null?null:JSON.stringify(bad)]),'BAD_INPUT');
   const was=await n();await pool.query("alter table public.app_tg_contacts add constraint qa_stop check (peer_id is distinct from 720) not valid");
   await assert.rejects(autoPut(o.run_id,many(700,30)),{code:'23514'});assert.equal(await n(),was);await pool.query('alter table public.app_tg_contacts drop constraint qa_stop');
   assert.equal((await autoPut(o.run_id,many(700,2))).added,2);
  });
  await t.test('same time: two puts, the button, [+ person] and Claude together make one row each',async()=>{
   await dayLater();const o=await autoOpen(),m=await preview([P(801),P(802)]);await candidates(WS_A,[{u:'801',n:'가상 함께'}]);
   const r=await Promise.allSettled([autoPut(o.run_id,[P(801),P(802),P(803)]),autoPut(o.run_id,[P(801),P(802),P(803)]),save(normal(),m.import_id),app(normal(),"select public.app_tg_contact_app_add('801') r"),tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'801'})]);
   assert.equal(r.slice(0,2).filter(x=>x.status==='fulfilled').length,1);assert.equal(r.slice(0,2).find(x=>x.status==='rejected').reason.message,'NOT_FOUND');
   assert.equal(await n('peer_id in (801,802,803)'),3);
  });
  await t.test('run id: ten minutes, gone when the connection changed or the feature went off',async()=>{
   for(const [sql,back] of [["update public.app_tg_contact_auto set tried_at=now()-interval '11 minutes'",null],["update public.app_tg_send_sessions set connected_at=now()+interval '1 second' where workspace_id='"+WS_A+"'",()=>settle(WS_A)],
     ["delete from public.app_operator_features where workspace_id='"+WS_A+"' and feature='tg_send'",()=>allow(WS_A)]]){
    await dayLater();const o=await autoOpen();assert.ok(o.run_id);await pool.query(sql);await refuse(autoPut(o.run_id,[P(850)]),'NOT_FOUND');if(back)await back();}
   await refuse(autoPut(null,[P(850)]),'NOT_FOUND');await refuse(autoPut('00000000-0000-4000-8000-000000000000',[P(850)]),'NOT_FOUND');assert.equal(await n('peer_id=850'),0);
  });
  await t.test('doors: server functions only for the server key, tables closed, state only for the signed-in owner',async()=>{
   for(const [role,c] of [['authenticated',normal()],['authenticated',delegated()],['anon',null]]){
    for(const sql of ['select public.app_tg_app_auto_open()',"select public.app_tg_app_auto_put(gen_random_uuid(),'[]'::jsonb)",'select private.app_tg_contacts_auto_next()',"select private.app_tg_import_add('"+WS_A+"','[]'::jsonb,'app',now())","select private.app_tg_import_sort('"+WS_A+"','[]'::jsonb,false)"])await assert.rejects(as(role,c,sql),{code:'42501'},sql);
   }
   for(const role of ['anon','authenticated','service_role'])for(const tb of ['app_tg_contact_auto','app_tg_contact_gone'])await assert.rejects(as(role,role==='authenticated'?normal():null,'select * from public.'+tb),{code:'42501'});
   for(const sql of ['select private.app_tg_contacts_auto_next()','select private.app_tg_contacts_trash_purge()'])await assert.rejects(as('service_role',null,sql),{code:'42501'});
   await assert.rejects(as('anon',null,'select public.app_tg_contacts_auto_state()'),{code:'42501'});await assert.rejects(svc('select public.app_tg_contacts_auto_state() r'),{code:'42501'});
   await refuse(state(delegated()),'NOT_ALLOWED');await refuse(state(normal(STRANGER)),'NOT_ALLOWED');await allow(WS_B);assert.equal(await state(normal(STRANGER)),null);await pool.query('delete from public.app_tg_send_sessions where workspace_id=$1',[WS_B]);
   await round([P(860)]);const s=await state();assert.deepEqual(Object.keys(s).sort(),['added','last_at','max','no_room']);assert.equal(s.added,1);assert.ok(Math.abs(Date.parse(s.last_at)-Date.now())<60000);
   await pool.query("update public.app_tg_contact_auto set tried_at=now()-interval '49 hours'");assert.equal(await state(),null);                    // 예약을 껐으면 줄도 없음
   await pool.query('delete from public.app_tg_contact_auto');assert.equal(await state(),null);
  });
  await t.test('cron: SQL Editor only, makes its own key, calls out only when it is someone\'s turn, no secret in the job, own rollback turns only this off',async()=>{
   const cs='20270107001000_tg_contacts_auto_cron',cron=await read('supabase/migrations/'+cs+'.sql'),[cp,co,cn,cr]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+cs+'.'+k+'.sql')));
   assert.throws(()=>prepareMigration({mode:'apply',version:'20270107001000',runId:'1',root}));
   const yes=async sql=>{for(const r of (await pool.query(sql)).rows)assert.equal(r.value,'예',r.item);};
   await yes(cp);const jobs=(await pool.query(cn)).rows;await pool.query(cron);await yes(co);
   await assert.rejects(pool.query(cron),/PREREQUISITE_CHANGED/);await pool.query('rollback');
   const job=(await pool.query("select command,schedule from cron.job where jobname='web2_tg_contacts_auto_tick'")).rows[0],key=(await pool.query("select secret from vault.secrets where name='web2_tg_contacts_tick'")).rows[0].secret;
   assert.match(key,/^[0-9a-f]{64}$/);assert.ok(!cron.includes(key)&&!job.command.includes(key));
   const calls=async()=>{await pool.query('truncate net.fake_requests');await pool.query(job.command);return (await pool.query('select url,body,headers from net.fake_requests')).rows;};
   await pool.query('delete from public.app_tg_send_sessions where workspace_id=$1',[WS_B]);
   assert.deepEqual(await calls(),[{url:'https://abcdefghijklmnopqrst.supabase.co/functions/v1/tg-send?action=contacts-tick',body:{},headers:{'Content-Type':'application/json','X-Tg-Contacts-Tick':key}}]);
   await autoOpen();assert.deepEqual(await calls(),[]);                                                                  // 오늘 했으면 부르지 않음
   const rows=await all();await assert.rejects(pool.query(rollbackSQL),/roll back 20270107001000 first/);await pool.query('rollback');
   await pool.query(cr);assert.deepEqual((await pool.query(cn)).rows,jobs);assert.deepEqual(await all(),rows);await yes(cp);await pool.query(cron);await yes(co);await pool.query(cr); // 다시 켤 수 있음
  });
  await t.test('rollback keeps everyone, restores the earlier functions, can be applied again',async()=>{
   const rows=await all();assert.ok(rows.some(r=>r.created_via==='auto'));await pool.query(rollbackSQL);assert.deepEqual(await all(),rows);
   const strip=x=>x.filter(r=>r.kind!=='constraint');assert.deepEqual(strip((await pool.query(snapshot)).rows),strip(before));
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   const again=await run('apply','9973');assert.equal(again.ok,true,again.summary);await pool.query("delete from public.app_tg_contacts where created_via='auto'");await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await assert.rejects(pool.query(rollbackSQL),/ROLLBACK_BLOCKED/);await pool.query('rollback');
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

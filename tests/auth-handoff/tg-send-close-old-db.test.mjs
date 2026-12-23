// Fresh local PostgreSQL only. No Supabase, Telegram or production credentials. All data synthetic (가상 이름·지어낸 번호·지어낸 암호문).
// TGSEND2 PR7(20261223120000_tg_send_close_old, 요청 #4636, 설계 docs/design/tg-send-2.md 2.4·8.1절) — through the approved DB workflow runner.
// 지킬 것: 옛 갈래 web2_tg_send는 허용된 연결이면 어떤 입력이든 USE_PREPARE(줄·기록 0건), 허용 안 된 연결은 앞과 같은 거절, 옛 줄 세우기 함수는 API 역할이 못 부름,
// 적용 전에 줄에 선 일과 열린 초안은 그대로 이어짐, 초안·확인·안 보냄·보낸 기록·화면 [보내기]는 그대로, dry-run 무변화·apply·postcheck·rollback 뒤 snapshot 같음.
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
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261223120000',name='tg_send_close_old',stem=version+'_'+name;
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

test('tg send close old db: plan, dry-run, apply, old branch refuses with USE_PREPARE, two-step and queued jobs unchanged, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-send-close-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  const prep=async args=>(await tool(delegated(),'web2_tg_send_prepare',args)).result;
  const confirm=d=>tool(delegated(),'web2_tg_send_confirm',{draft_id:d.draft_id,content_hash:d.content_hash});
  const count=async()=>(await pool.query("select (select count(*) from public.app_tg_sends)::int sends,(select count(*) from public.app_tg_send_items)::int items,(select count(*) from public.app_mcp_write_log)::int logs")).rows[0];
  const OLD={text:MSG,recipients:['101']};
  let A,queued,open;

  await t.test('files: expanded rules, full flow, only narrows; before apply the old branch still queues',async()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');}
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.deepEqual([...code.matchAll(/^grant [^;]*;/gim)].map(m=>m[0]),['grant execute on function private.app_mcp_w_tg_send(jsonb) to authenticated;']);
   assert.doesNotMatch(code,/\bto (anon|public|service_role)\b|row level|\bpolicy\b|alter table|\b(drop|delete|update)\b|cron\.|rtw_/i);
   assert.equal(summary.trim().split('\n').length,3);
   await allow(WS_A);await connect(WS_A);
   await candidates(WS_A,[{u:101,h:-5001,n:'홍길동'},{u:102,h:5002,n:'김가상'}]);
   A=(await tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'102',name:'김가상'})).result.contact.contact_id;
   await pool.query("update public.app_tg_contacts set trusted_at=now()-interval '1 minute'");
   queued=(await tool(delegated(),'web2_tg_send',OLD)).result.job_id;assert.match(queued,/^[0-9a-f-]{36}$/);
   open=await prep({text:'적용 전에 만든 초안',to:[{contact_id:A}]});assert.equal(open.confirm_level,'normal');
  });
  await t.test('precheck yes; dry-run leaves the catalog; apply passes postcheck; two-step functions keep their fingerprint',async()=>{
   assert.deepEqual(beforeCheck.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const ap=await run('apply','9992');assert.equal(ap.ok,true,ap.summary);
   const after=await readOnly(postcheck);
   assert.deepEqual(after.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   for(const item of ['two-step functions fingerprint','send table policies'])assert.equal(after.find(r=>r.item===item).value,beforeCheck.find(r=>r.item===item).value,item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('a job queued and a draft opened before apply both go on',async()=>{
   const c=await svc('select public.app_tg_send_claim($1) r',[queued]);assert.equal(c.ok,true);assert.equal(c.text,MSG);assert.equal(c.items.length,1);
   await finishAll();
   assert.equal((await confirm(open)).result.job_id,open.draft_id);
   assert.equal((await svc('select public.app_tg_send_claim($1) r',[open.draft_id])).ok,true);
   await finishAll();
  });
  await t.test('old branch: USE_PREPARE whatever the input, nothing queued or logged; other connections are refused as before',async()=>{
   const n=await count();
   for(const args of [OLD,{text:'새 글',recipients:['101','102']},{},{text:'',recipients:[]},{text:'새 글',recipients:['999']}])
    await assert.rejects(tool(delegated(),'web2_tg_send',args),e=>{assert.equal(e.message,'USE_PREPARE');assert.equal(e.code,'PT403');assert.match(e.hint,/tg_send_prepare/);return true;});
   await refuse(tool(delegated(STRANGER),'web2_tg_send',OLD),'NOT_ALLOWED');
   await refuse(tool(normal(),'web2_tg_send',OLD),'NOT_ALLOWED');
   await refuse(tool({...delegated(),client_id:'someone-else'},'web2_tg_send',OLD),'NOT_ALLOWED');
   assert.deepEqual(await count(),n);
   for(const [role,claims] of [['authenticated',delegated()],['authenticated',normal()],['service_role',null],['anon',null]])
    await assert.rejects(as(role,claims,"select private.app_tg_send_enqueue($1,'x',array[101]::bigint[])",[WS_A]),{code:'42501'});
   assert.deepEqual(await count(),n);
  });
  await t.test('two-step unchanged: draft, chat confirm once, cancel, strict needs the app, app confirm, list',async()=>{
   const d=await prep({text:'두 걸음 글',to:[{contact_id:A}]});
   assert.equal((await confirm(d)).result.action,'confirm');
   await refuse(confirm(d),'DRAFT_USED');
   assert.equal((await svc('select public.app_tg_send_claim($1) r',[d.draft_id])).text,'두 걸음 글');
   await finishAll();
   const x=await prep({text:'안 보낼 글',to:[{contact_id:A}]});
   assert.equal((await tool(delegated(),'web2_tg_send_cancel',{draft_id:x.draft_id})).result.action,'cancel');
   await refuse(confirm(x),'DRAFT_CANCELLED');
   const s=await prep({text:'처음 보내는 사람',to:[{candidate_user_id:'101'}]});
   assert.equal(s.confirm_level,'strict');
   await refuse(confirm(s),'NEEDS_APP_CONFIRM');
   const ok=await app(normal(),'select public.app_tg_send_app_confirm($1,$2) r',[s.draft_id,s.content_hash]);assert.equal(ok.ok,true);
   assert.equal((await svc('select public.app_tg_send_claim($1) r',[s.draft_id])).ok,true);
   await finishAll();
   const list=(await tool(delegated(),'web2_tg_sends_list',{})).records.map(r=>r.job_id);
   for(const id of [queued,open.draft_id,d.draft_id,s.draft_id])assert.ok(list.includes(id),id);
  });
  await t.test('rollback restores the catalog exactly',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

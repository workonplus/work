// Fresh local PostgreSQL only. No Supabase, Telegram or production credentials. All data synthetic (가상 이름·지어낸 번호·지어낸 암호문).
// TGSEND2 주소록 [텔레그램 연락처 모두 가져오기](20270106000000_tg_contacts_import, 12/28 사용자 결정, 설계 docs/design/tg-send-2.md 3.6절) — through the approved DB workflow runner.
// 지킬 것: 저장은 일반 로그인 주인만(위임 열쇠·남·비로그인 거절), 60분 안의 내 명단만, 같은 명단은 한 번(두 번·동시), 이미 있는 줄·휴지통 줄은 어느 칸도 그대로,
//   최대(2,000줄)를 넘거나 중간에 어긋나면 0명, 임시 표는 API 역할에 닫힘, 후보 표에 안 들어감(Claude가 초안을 만들 수 없음), 답에 이름·번호 없음, 명단은 저장·60분 뒤 비움,
//   최대 줄 수는 넣는 함수 넷이 한 곳을 봄, 보내기 하루 50통 그대로, 되돌리기는 넣은 줄을 남김.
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
const version='20270106000000',name='tg_contacts_import',stem=version+'_'+name;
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

// 시험 PostgreSQL에는 pg_cron이 없다 → 같은 이름·같은 모양의 가짜 cron 스키마(tg-contacts-trash-purge-db.test.mjs와 같음).
const fakeCron=`create schema cron; grant usage on schema cron to supabase_read_only_user;
  create table cron.job(jobid bigserial primary key, schedule text not null, command text not null, active boolean default true, jobname text unique);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
    $f$ insert into cron.job(jobname, schedule, command) values (job_name, schedule, command) returning jobid $f$;
  create function cron.unschedule(job_name text) returns boolean language plpgsql as
    $f$ begin delete from cron.job where jobname = job_name; if not found then raise exception 'no job'; end if; return true; end $f$;
  select cron.schedule('web2_feed_tick', '* * * * *', 'select 1');`;

test('tg contacts import db: plan, apply, owner only, own list within 60 minutes, once, untouched rows, cap, all or nothing, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-contacts-import-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prereqTables);await pool.query(fakeCron);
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

  await t.test('plan: full flow, eight functions, one cron job, summary 3 lines, precheck all yes',async()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.functions.length,8);assert.deepEqual(plan.review.cron,['web2_tg_imports_prune']);}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\bto (anon|public)\b|disable row level security|(create|alter|drop) (policy|trigger)|alter role|vault\.|rtw_|app_tg_send_enqueue|insert into public\.app_tg_send_candidates/i);
   assert.equal(code.match(/create table/g).length,1);assert.doesNotMatch(code,/alter table (?!public\.app_tg_contact_imports enable row level security)/);
   assert.equal(code.match(/>= 500/g),null);
   assert.equal(summary.trim().split('\n').length,3);
   for(const r of beforeCheck)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
  });
  await t.test('before: the 500-row cap is in the three add functions and there is no import function',async()=>{
   await assert.rejects(app(normal(),'select public.app_tg_contact_app_import(gen_random_uuid()) r'),{code:'42883'});
   await allow(WS_A);await connect(WS_A);await fill(500);await candidates(WS_A,[{u:'31',n:'가상 상한'}]);
   await refuse(app(normal(),"select public.app_tg_contact_app_add('31') r"),'TOO_MANY');
   await refuse(tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'31'}),'TOO_MANY');
  });
  await t.test('dry-run leaves everything, apply passes postcheck, existing add functions now stop at 2,000',async()=>{
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const done=await run('apply','9972');assert.equal(done.ok,true,done.summary);
   for(const r of await readOnly(postcheck))if(r.item!=='other cron jobs hash')assert.equal(r.value,'예',r.item);
   assert.equal((await app(normal(),"select public.app_tg_contact_app_add('31') r")).ok,true);
   await candidates(WS_A,[{u:'32',n:'가상 대화'},{u:'33',n:'가상 끝'}]);
   assert.equal((await tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'32'})).result.contact.name,'가상 대화');
   await pool.query("insert into public.app_tg_contacts(workspace_id,kind,name,peer_kind,peer_id,created_via,trusted_at) select $1,'person','더 채움'||g,'user',901000+g,'app',now() from generate_series(1,1498) g",[WS_A]);
   assert.equal(await n(),2000);
   await refuse(app(normal(),"select public.app_tg_contact_app_add('33') r"),'TOO_MANY');await refuse(tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'33'}),'TOO_MANY');
   await svc('select public.app_tg_app_groups_put($1,$2::jsonb) r',[OWNER,JSON.stringify([{kind:'chat',peer_id:'44',title:'가상 방'}])]);
   await refuse(app(normal(),"select public.app_tg_contact_app_add_group('chat','44') r"),'TOO_MANY');
   await clearFill();await pool.query('delete from public.app_tg_contacts');
  });
  await t.test('open and put: server key only, feature and connection needed, own import only, bad rows refused',async()=>{
   await refuse(open(STRANGER),'NOT_ALLOWED');await allow(WS_B);await refuse(open(STRANGER),'TG_NOT_CONNECTED');await connect(WS_B);
   const mine=await open(OWNER),theirs=await open(STRANGER);assert.deepEqual([mine.workspace_id,mine.session_ct,theirs.workspace_id],[WS_A,SECRET_SESSION,WS_B]);
   for(const c of [normal(),delegated()]){await assert.rejects(app(c,'select public.app_tg_app_import_open($1) r',[OWNER]),{code:'42501'});await assert.rejects(app(c,"select public.app_tg_app_import_put($1,$2,'[]'::jsonb) r",[OWNER,mine.import_id]),{code:'42501'});}
   await refuse(put(OWNER,theirs.import_id,[P(1)]),'NOT_FOUND');await refuse(put(OWNER,null,[P(1)]),'NOT_FOUND');
   for(const bad of [{},[1],[P(0)],[P(1,{user_id:7})],[P(1,{name:''})],[P(1,{name:' 앞 빈칸'})],[P(1,{name:'줄\n바꿈'})],[P(1,{name:'가'.repeat(129)})],[P(1,{username:'a b'})],[P(1,{access_hash:'9'.repeat(19)})],[P(1,{extra:1})],[P(1),P(1)]])await refuse(put(OWNER,mine.import_id,bad),'BAD_INPUT');
   const c=await put(OWNER,mine.import_id,[P(1)]);assert.equal(c.import_id,mine.import_id);await refuse(put(OWNER,mine.import_id,[P(1)]),'NOT_FOUND'); // 한 번만
   const late=await open(OWNER);await pool.query("update public.app_tg_contact_imports set created_at=now()-interval '11 minutes' where id=$1",[late.import_id]);await refuse(put(OWNER,late.import_id,[P(1)]),'NOT_FOUND');
   await pool.query('delete from public.app_tg_contact_imports');
  });
  await t.test('preview: numbers only; existing by user_id (not by name), trash and unnamed counted apart; list kept outside the candidate table',async()=>{
   await pool.query(`insert into public.app_tg_contacts(workspace_id,kind,name,aliases,roles,peer_kind,peer_id,access_hash,tg_name,tg_username,created_via,trusted_at,send_count,deleted_at,updated_at) values
     ($1,'person','내가 고친 이름',array['가상 별칭'],'[{"title":"위원장","org_id":null}]','user',101,-1,'옛 이름','old_name','chat',now()+interval '20 hours',3,null,'2026-12-20T00:00:00Z'),
     ($1,'person','휴지통 사람','{}','[]','user',102,-2,'휴지통 사람',null,'app','2026-12-01T00:00:00Z',0,now(),'2026-12-20T00:00:00Z'),
     ($1,'person','가상 사람104','{}','[]','user',999,-3,'가상 사람104',null,'app','2026-12-01T00:00:00Z',0,null,'2026-12-20T00:00:00Z'),
     ($2,'person','남의 줄','{}','[]','user',104,-4,'남의 줄',null,'app','2026-12-01T00:00:00Z',0,null,'2026-12-20T00:00:00Z')`,[WS_A,WS_B]);
   const got=await preview([P(101),P(102),P(103,{name:null,username:null}),P(104),P(105,{name:'@user_105x'}),P(106,{name:'가'.repeat(100),access_hash:null,username:null}),P(107,{name:'가'.repeat(63)+' 나'})]);
   const id=got.import_id;assert.match(id,/^[0-9a-f-]{36}$/);delete got.import_id;
   assert.deepEqual(got,{ok:true,total:7,already:1,trashed:1,unnamed:1,fresh:4,room:1998,max:2000});
   assert.equal((await pool.query("select count(*)::int n from public.app_tg_send_candidates where tg_user_id in (104,105,106,107)")).rows[0].n,0);
   await refuse(tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'104'}),'NOT_CONFIRMED');                    // Claude는 그 명단의 사람을 쓸 수 없다
   await refuse(tool(delegated(),'web2_tg_send_prepare',{text:MSG,to:[{candidate_user_id:'104'}]}),'NOT_CONFIRMED');
   for(const role of ['anon','authenticated','service_role'])await assert.rejects(as(role,role==='authenticated'?normal():null,'select * from public.app_tg_contact_imports'),{code:'42501'});
   // 거절: 위임 열쇠·비로그인·서버 키·남·모르는 번호·빈 값.
   await refuse(save(delegated(),id),'NOT_ALLOWED');await refuse(save(normal(STRANGER),id),'NOT_FOUND');await refuse(save(normal(),'00000000-0000-4000-8000-000000000000'),'NOT_FOUND');await refuse(save(normal(),null),'BAD_INPUT');
   await assert.rejects(as('anon',null,'select public.app_tg_contact_app_import($1)',[id]),{code:'42501'});await assert.rejects(svc('select public.app_tg_contact_app_import($1) r',[id]),{code:'42501'});
   const old=await all();
   assert.deepEqual(await save(normal(),id),{ok:true,added:4,skipped:0});
   const now=await all();assert.deepEqual(now.filter(r=>old.some(o=>o.id===r.id)),old);                                    // 있던 줄(휴지통·남의 줄 포함)은 모든 칸 그대로
   const add=now.filter(r=>!old.some(o=>o.id===r.id)).sort((a,b)=>a.peer_id-b.peer_id);
   assert.deepEqual(add.map(r=>[r.workspace_id,r.kind,r.peer_kind,r.peer_id,r.access_hash,r.name,r.tg_username,r.created_via,r.aliases,r.roles,r.deleted_at]),[
    [WS_A,'person','user',104,-9001,'가상 사람104','user_104x','app',[],[],null],[WS_A,'person','user',105,-9001,'@user_105x','user_105x','app',[],[],null],
    [WS_A,'person','user',106,null,'가'.repeat(64),null,'app',[],[],null],[WS_A,'person','user',107,-9001,'가'.repeat(63),'user_107x','app',[],[],null]]);
   assert.equal(add[2].tg_name,'가'.repeat(100));for(const r of add)assert.ok(Date.parse(r.trusted_at)<=Date.now()+1000);         // 24시간 '새 줄' 아님
   const kept=(await pool.query('select people,saved_at is not null saved from public.app_tg_contact_imports where id=$1',[id])).rows[0];assert.deepEqual(kept,{people:null,saved:true}); // 저장하면 바로 비움
   assert.deepEqual(await save(normal(),id),{ok:true,added:4,skipped:0});assert.deepEqual(await all(),now);                 // 두 번 눌러도 같은 답, 바뀐 것 없음
   const again=await preview([P(101),P(102),P(104),P(105),P(106),P(107)]);assert.deepEqual([again.fresh,again.already,again.trashed,again.import_id],[0,5,1,null]); // 넣을 사람이 없으면 명단도 없음
   assert.deepEqual((await preview([])),{ok:true,total:0,already:0,trashed:0,unnamed:0,fresh:0,room:1994,max:2000,import_id:null});
  });
  await t.test('changed after the preview: rows added or trashed meanwhile are skipped; same time saves add once; a new preview clears the old list',async()=>{
   const a=await preview([P(201),P(202),P(203)]);await candidates(WS_A,[{u:'201',n:'먼저 넣음'}]);await app(normal(),"select public.app_tg_contact_app_add('201') r");
   await pool.query("insert into public.app_tg_contacts(workspace_id,kind,name,peer_kind,peer_id,created_via,trusted_at,deleted_at) values ($1,'person','휴지통 새','user',202,'app',now(),now())",[WS_A]);
   assert.deepEqual(await save(normal(),a.import_id),{ok:true,added:1,skipped:2});
   assert.equal((await pool.query('select name from public.app_tg_contacts where peer_id=201')).rows[0].name,'먼저 넣음');assert.equal(await n('peer_id=202 and deleted_at is not null'),1);
   const b=await preview(many(300,50));const was=await n();
   const both=await Promise.all([save(normal(),b.import_id),save(normal(),b.import_id),save(normal(),b.import_id)]);
   for(const r of both)assert.deepEqual(r,{ok:true,added:50,skipped:0});assert.equal(await n(),was+50);
   // [+ 사람]·Claude 저장·모두 가져오기가 함께 와도 줄 하나.
   const c=await preview([P(401)]);await candidates(WS_A,[{u:'401',n:'가상 함께'}]);
   await Promise.allSettled([save(normal(),c.import_id),app(normal(),"select public.app_tg_contact_app_add('401') r"),tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'401'})]);
   assert.equal(await n('peer_id=401'),1);
   const x=await preview([P(501)]),y=await preview([P(502)]);await refuse(save(normal(),x.import_id),'NOT_FOUND');assert.equal((await save(normal(),y.import_id)).added,1);
  });
  await t.test('cap: over 2,000 saves nobody (at preview and again at save); a wrong row in the middle saves nobody',async()=>{
   const have=await n();await fill(2000-have-3);
   const over=await preview(many(600,4));assert.deepEqual([over.fresh,over.room,over.import_id],[4,3,null]);
   assert.equal((await pool.query('select count(*)::int n from public.app_tg_contact_imports where people is not null')).rows[0].n,0);
   const fit=await preview(many(600,3));assert.ok(fit.import_id);
   await pool.query("insert into public.app_tg_contacts(workspace_id,kind,name,peer_kind,peer_id,created_via,trusted_at) values ($1,'person','그사이','user',990000,'app',now())",[WS_A]);
   await refuse(save(normal(),fit.import_id),'TOO_MANY');assert.equal(await n('peer_id between 600 and 610'),0);
   await pool.query('delete from public.app_tg_contacts where peer_id=990000');
   assert.equal((await save(normal(),fit.import_id)).added,3);assert.equal(await n(),2000);await clearFill();                 // 자리를 비우면 같은 명단으로 이어서
   const bad=await preview(many(700,30));await pool.query("update public.app_tg_contact_imports set people=jsonb_set(people,'{20,username}','\"a b\"') where id=$1",[bad.import_id]);
   await assert.rejects(save(normal(),bad.import_id),{code:'23514'});assert.equal(await n('peer_id between 700 and 740'),0);
   assert.equal((await pool.query('select saved_at from public.app_tg_contact_imports where id=$1',[bad.import_id])).rows[0].saved_at,null);
  });
  await t.test('60 minutes: old list refused and emptied by the cron job; numbers gone after a day; 6 previews an hour, 20 a day',async()=>{
   const old=await preview([P(801)]);await pool.query("update public.app_tg_contact_imports set created_at=now()-interval '60 minutes' where id=$1",[old.import_id]);
   await refuse(save(normal(),old.import_id),'NOT_FOUND');
   const cmd=(await pool.query("select command from cron.job where jobname='web2_tg_imports_prune'")).rows[0].command;
   for(const role of ['authenticated','service_role'])await assert.rejects(as(role,normal(),cmd),{code:'42501'});
   await pool.query(cmd);
   assert.deepEqual((await pool.query('select people from public.app_tg_contact_imports where id=$1',[old.import_id])).rows,[{people:null}]);
   await pool.query("update public.app_tg_contact_imports set created_at=now()-interval '26 hours'");await pool.query(cmd);assert.equal((await pool.query('select count(*)::int n from public.app_tg_contact_imports')).rows[0].n,0);
   for(let i=0;i<6;i++)await open(OWNER);await refuse(open(OWNER),'RATE_LIMITED');await open(STRANGER);                       // 남의 횟수와 따로
   await pool.query("update public.app_tg_contact_imports set created_at=now()-interval '2 hours'");for(let i=0;i<6;i++)await open(OWNER);
   await pool.query("update public.app_tg_contact_imports set created_at=now()-interval '2 hours'");for(let i=0;i<6;i++)await open(OWNER);
   await pool.query("update public.app_tg_contact_imports set created_at=now()-interval '2 hours'");await open(OWNER);await open(OWNER);await refuse(open(OWNER),'RATE_LIMITED');
  });
  await t.test('size: 10,000 rows counted and 1,900 saved quickly, 10,001 refused, resolve still answers with a long book',async()=>{
   const wide=Array.from({length:10000},(_,i)=>P(1000000+i,{name:'가상 사람 이름이 긴 '+i}));let at=Date.now();
   const over=await preview(wide);assert.deepEqual([over.total,over.fresh,over.import_id],[10000,10000,null]);assert.ok(Date.now()-at<8000,'preview '+(Date.now()-at)+'ms');
   await pool.query("update public.app_tg_contact_imports set created_at=created_at-interval '2 days'");const o=await open(OWNER);await refuse(put(OWNER,o.import_id,[...wide,P(5)]),'BAD_INPUT');
   const fit=await preview(wide.slice(0,1900));at=Date.now();assert.equal((await save(normal(),fit.import_id)).added,1900);assert.ok(Date.now()-at<5000,'save '+(Date.now()-at)+'ms');
   at=Date.now();const r=await tool(delegated(),'web2_tg_contacts_resolve',{query:'가상 사람 이름이 긴 77'});assert.equal(r.result,'one');assert.ok(Date.now()-at<5000,'resolve '+(Date.now()-at)+'ms');t.diagnostic('resolve over a long book: '+(Date.now()-at)+'ms');
  });
  await t.test('send caps and confirm level unchanged: 50 a day, imported person is a normal draft, no send without confirm',async()=>{
   const who=(await pool.query('select id from public.app_tg_contacts where peer_id=1000000')).rows[0].id;
   const d=(await tool(delegated(),'web2_tg_send_prepare',{text:MSG,to:[{contact_id:who}]})).result;assert.equal(d.confirm_level,'normal');
   assert.equal((await pool.query("select count(*)::int n from public.app_tg_sends where status<>'draft'")).rows[0].n,0);
   await tool(delegated(),'web2_tg_send_cancel',{draft_id:d.draft_id});
   for(const [i,count] of [20,20,10].entries()){const job=(await pool.query("insert into public.app_tg_sends(workspace_id,text,text_hash,recipient_count,status,source,finished_at) values ($1,'가상 옛 글',repeat('a',64),$2,'done','claude',now()) returning id",[WS_A,count])).rows[0].id;
    await pool.query("insert into public.app_tg_send_items(job_id,workspace_id,position,tg_user_id,name,status,sent_at,tg_message_id) select $1,$2,g,$3::int+g,'가상','sent',now(),g from generate_series(1,$4::int) g",[job,WS_A,2000+i*100,count]);}
   await refuse(tool(delegated(),'web2_tg_send_prepare',{text:MSG+'2',to:[{contact_id:who}]}),'DAILY_LIMIT');
  });
  await t.test('rollback keeps the imported people, brings back the 500 cap and can be applied again',async()=>{
   const rows=await all();assert.ok(rows.length>1900);await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await all(),rows);
   await candidates(WS_A,[{u:'1801',n:'가상 뒤'}]);await refuse(app(normal(),"select public.app_tg_contact_app_add('1801') r"),'TOO_MANY');   // 500을 넘은 채 되돌리면 새로 넣기만 막힘
   await assert.rejects(pool.query(rollbackSQL),/TG_CONTACTS_IMPORT_ROLLBACK_BLOCKED/);await pool.query('rollback').catch(()=>{});
   for(const r of await readOnly(precheck))if(r.item!=='other cron jobs hash')assert.equal(r.value,'예',r.item);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

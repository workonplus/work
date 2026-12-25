// Fresh local PostgreSQL only. No Supabase, Telegram or production credentials. All data synthetic (가상 이름·지어낸 번호·지어낸 암호문).
// TGSEND2 단체방(20261227140000_tg_group_add, 요청 #4636, 설계 docs/design/tg-send-2.md 3.5·4절) — through the approved DB workflow runner.
// 지킬 것: [+ 단체방]은 일반 로그인 주인만(위임 열쇠·남·비로그인 거절), 60분 안에 찾은 방만, 같은 방은 한 줄, 휴지통 줄은 되살림, 서버 함수 셋은 서버 키만,
//   단체방 초안은 늘 strict(대화 확인 거절)·화면 확인만, 사람과 섞지 못함, 인원수 견줄 값은 보내는 중인 일만, 되돌리기는 넣은 줄을 남김.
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
const version='20261227140000',name='tg_group_add',stem=version+'_'+name;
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

test('tg group add db: plan, dry-run, apply, signed-in owner only, only groups just found, always strict, restore, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-send-2-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  await pool.query(await read('supabase/migrations/20261219030000_tg_contact_app_add.sql'));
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
  const open=u=>svc('select public.app_tg_app_groups_open($1) r',[u]),put=(u,rows)=>svc('select public.app_tg_app_groups_put($1,$2::jsonb) r',[u,JSON.stringify(rows)]);
  const add=(claims,kind,id)=>app(claims,'select public.app_tg_contact_app_add_group($1,$2) r',[kind,id]);
  const base=job=>svc('select public.app_tg_send_group_base($1) r',[job]);
  const G=(id,o={})=>({kind:'channel',peer_id:String(id),access_hash:'-7001',title:'가상지부 간부방'+id,member_count:12,...o});
  const contacts=async()=>(await pool.query('select id,workspace_id,kind,name,peer_kind,peer_id::text,access_hash::text,tg_name,member_count,created_via,aliases,trusted_at<=now() trusted,deleted_at from public.app_tg_contacts order by created_at')).rows;

  await t.test('plan: full flow, four new definer functions, summary 3 lines, precheck all yes',async()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.functions.length,4);}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\bto (anon|public)\b|disable row level security|(create|alter|drop) (policy|trigger)|alter role|vault\.|cron\.|rtw_|create or replace/i);
   assert.equal(code.match(/create table/g).length,1);assert.doesNotMatch(code,/alter table (?!public\.app_tg_group_candidates enable row level security)/);
   assert.equal(summary.trim().split('\n').length,3);
   for(const r of beforeCheck)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
  });
  await t.test('dry-run leaves everything, apply passes postcheck',async()=>{
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const done=await run('apply','9972');assert.equal(done.ok,true,done.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
  });
  await t.test('find: feature and connection needed, server key only, bad rows refused, table closed to API roles',async()=>{
   await refuse(open(OWNER),'NOT_ALLOWED');await allow(WS_A);await refuse(open(OWNER),'TG_NOT_CONNECTED');await connect(WS_A);
   assert.deepEqual(await open(OWNER),{workspace_id:WS_A,session_ct:SECRET_SESSION});
   await refuse(open(STRANGER),'NOT_ALLOWED');
   for(const c of [normal(),delegated()]){
    await assert.rejects(app(c,'select public.app_tg_app_groups_open($1) r',[OWNER]),{code:'42501'});await assert.rejects(app(c,"select public.app_tg_app_groups_put($1,'[]'::jsonb) r",[OWNER]),{code:'42501'});
    await assert.rejects(app(c,'select public.app_tg_send_group_base($1) r',[WS_A]),{code:'42501'});await assert.rejects(app(c,'select count(*) r from public.app_tg_group_candidates'),{code:'42501'});
   }
   await assert.rejects(svc('select count(*) r from public.app_tg_group_candidates'),{code:'42501'});
   for(const bad of [[G(1,{peer_id:'0'})],[G(1,{title:''})],[G(1,{kind:'user'})],[G(1,{kind:'broadcast'})],[G(1,{extra:1})],[G(1,{member_count:-1})],[G(1,{member_count:'12'})],[G(1),G(1)],Array.from({length:31},(_,i)=>G(i+1))])await refuse(put(OWNER,bad),'BAD_INPUT');
   assert.deepEqual(await put(OWNER,[G(21),G(21,{kind:'chat',access_hash:null,title:'가상지부 간부방'}),G(22,{title:'  가상 긴 방 '+'가'.repeat(70)+' ',member_count:null})]),{ok:true,count:3});
  });
  await t.test('add: only the signed-in owner, only groups just found, one row per group',async()=>{
   await refuse(add(delegated(),'channel','21'),'NOT_ALLOWED');await refuse(add(normal(STRANGER),'channel','21'),'NOT_ALLOWED');
   await assert.rejects(as('anon',null,"select public.app_tg_contact_app_add_group('channel','21')"),{code:'42501'});await assert.rejects(svc("select public.app_tg_contact_app_add_group('channel','21') r"),{code:'42501'});
   await refuse(add(normal(),'channel','99'),'NOT_FOUND');await refuse(add(normal(),'chat','22'),'NOT_FOUND');
   for(const bad of [['user','21'],['channel','0'],['channel','1; drop'],[null,'21'],['channel',null],['channel','-21']])await refuse(add(normal(),...bad),'BAD_INPUT');
   const one=await add(normal(),'channel','21');assert.equal(one.ok,true);
   let rows=await contacts();assert.equal(rows.length,1);
   assert.deepEqual([rows[0].id,rows[0].workspace_id,rows[0].kind,rows[0].name,rows[0].peer_kind,rows[0].peer_id,rows[0].access_hash,rows[0].member_count,rows[0].created_via],[one.id,WS_A,'group','가상지부 간부방21','channel','21','-7001',12,'app']);
   await refuse(add(normal(),'channel','21'),'EXISTS');
   // 아이디 숫자가 같아도 종류가 다르면 다른 방(이름이 비슷한 방 둘).
   const two=await add(normal(),'chat','21');rows=await contacts();assert.equal(rows.length,2);assert.equal(rows.find(r=>r.id===two.id).access_hash,null);
   await add(normal(),'channel','22');rows=await contacts();assert.ok([...rows[2].name].length<=64);assert.equal(rows[2].member_count,null);
   const both=await Promise.allSettled([put(OWNER,[G(23)]).then(()=>add(normal(),'channel','23')),put(OWNER,[G(23)]).then(()=>add(normal(),'channel','23'))]);
   assert.equal(both.filter(x=>x.status==='fulfilled').length,1);assert.equal((await contacts()).filter(r=>r.peer_id==='23').length,1);
  });
  await t.test('sending: a group draft is always strict, chat confirm refused, screen confirm by the person only, never mixed, base count only while sending',async()=>{
   const rows=await contacts(),room=rows.find(r=>r.peer_id==='21'&&r.peer_kind==='channel'),other=rows.find(r=>r.peer_kind==='chat');
   await candidates(WS_A,[{u:901,h:5,n:'가상 사람',un:null}]);
   await assert.rejects(tool(delegated(),'web2_tg_send_prepare',{text:MSG,to:[{contact_id:room.id},{candidate_user_id:'901'}]}),e=>e.message==='BAD_INPUT');
   await assert.rejects(tool(delegated(),'web2_tg_send_prepare',{text:MSG,to:[{contact_id:room.id},{contact_id:other.id}]}),e=>e.message==='BAD_INPUT');
   const d=(await tool(delegated(),'web2_tg_send_prepare',{text:MSG,to:[{contact_id:room.id}]})).result;
   assert.equal(d.confirm_level,'strict');assert.equal(d.recipients[0].peer_kind,'channel');assert.match(d.preview_text,/- \[단체방\] 가상지부 간부방21/);
   const item=d.recipients[0].item_id;
   assert.deepEqual(await base(d.draft_id),[]); // 초안은 아직 보내는 중이 아님
   const put2=await svc('select public.app_tg_send_preview_put($1,$2::jsonb) r',[d.draft_id,JSON.stringify({recipients:[{item_id:item,tg_name:'가상지부 간부방21',member_count:12,is_admin:false,slow_mode:false}],notified:true})]);
   assert.match(put2.preview_text,/\[단체방\] 가상지부 간부방21 · 12명/);
   await assert.rejects(tool(delegated(),'web2_tg_send_confirm',{draft_id:d.draft_id,content_hash:d.content_hash}),e=>e.message==='NEEDS_APP_CONFIRM');
   await assert.rejects(app(delegated(),'select public.app_tg_send_app_confirm($1,$2) r',[d.draft_id,d.content_hash]));
   assert.equal((await pool.query("select status from public.app_tg_sends where id=$1",[d.draft_id])).rows[0].status,'draft');
   const ok=await app(normal(),'select public.app_tg_send_app_confirm($1,$2) r',[d.draft_id,d.content_hash]);assert.equal(ok.ok,true);
   assert.deepEqual(await base(ok.job_id),[]); // 줄 섰지만 아직 잡지 않음
   const claim=await svc('select public.app_tg_send_claim($1) r',[ok.job_id]);assert.equal(claim.ok,true);
   assert.deepEqual(claim.items.map(i=>[i.peer_kind,i.user_id,i.access_hash]),[['channel','21','-7001']]);
   assert.deepEqual(await base(ok.job_id),[{item_id:item,member_count:12}]);
   // 사람이 WORK ON+에서 누른 일만 답한다: 확인 자리·등급이 다르게 적힌 일은 빈 답(Edge는 보내지 않고 멈춤).
   await pool.query("update public.app_tg_sends set confirm_via='chat' where id=$1",[ok.job_id]);assert.deepEqual(await base(ok.job_id),[]);
   await pool.query("update public.app_tg_sends set confirm_via='app',confirm_level='normal' where id=$1",[ok.job_id]);assert.deepEqual(await base(ok.job_id),[]);
   await pool.query("update public.app_tg_sends set confirm_level='strict' where id=$1",[ok.job_id]);assert.deepEqual(await base(ok.job_id),[{item_id:item,member_count:12}]);
   // 초안 때 인원수를 못 읽은 일은 null(Edge는 보내지 않음).
   await pool.query("update public.app_tg_sends set preview='{}'::jsonb where id=$1",[ok.job_id]);assert.deepEqual(await base(ok.job_id),[{item_id:item,member_count:null}]);
   await finishAll();assert.deepEqual(await base(ok.job_id),[]);
  });
  await t.test('trash row comes back with its aliases; old finds are refused; 60 finds an hour',async()=>{
   await pool.query("update public.app_tg_contacts set deleted_at=now(),aliases=array['가상 별칭'] where peer_id=21 and peer_kind='channel'");
   const back=await add(normal(),'channel','21');const row=(await contacts()).find(r=>r.id===back.id);assert.equal(row.deleted_at,null);assert.deepEqual(row.aliases,['가상 별칭']);
   await pool.query("update public.app_tg_contacts set deleted_at=now() where peer_id=21 and peer_kind='channel'");await pool.query("update public.app_tg_group_candidates set found_at=now()-interval '61 minutes'");
   await refuse(add(normal(),'channel','21'),'NOT_FOUND');
   await pool.query("insert into public.app_tg_group_candidates(workspace_id,find_id,peer_kind,peer_id,title) select $1,gen_random_uuid(),'chat',500+g,'가상' from generate_series(1,60) g",[WS_A]);
   await refuse(open(OWNER),'RATE_LIMITED');
  });
  await t.test('rollback removes the functions and the candidate table and keeps the address book rows',async()=>{
   const rows=await contacts();await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await contacts(),rows);
   await assert.rejects(pool.query(rollbackSQL),/TG_GROUP_ADD_ROLLBACK_BLOCKED/);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

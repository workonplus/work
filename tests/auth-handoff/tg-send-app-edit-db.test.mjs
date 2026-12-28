// Fresh local PostgreSQL only. No Supabase, Telegram or production credentials. All data synthetic (가상 이름·지어낸 번호·지어낸 암호문).
// 앱에서 보낼 글 고치기(20270104000000_tg_send_app_edit, 설계 docs/design/tg-send-2.md 2.7절) — through the approved DB workflow runner.
// 지킬 것: 로그인한 주인만(위임 열쇠·봇·남·anon·서버 키 거절), 기다리는 초안·지금 해시일 때만, 받는 사람·파일은 그대로, 글 검사·해시는 초안 때와 같은 값,
// 고친 뒤 옛 해시로는 어디서도 못 보내고 새 해시도 대화로는 못 보냄(앱 [보내기]만), 이미 보냄·안 보냄·만료·확인 전 첨부 거절, 기한 10분 새로·60분 상한,
// 고치기와 보내기·안 보냄·기한 정리가 겹쳐도 옛 글이 안 나가고 한 번만, AI 쪽 목록에 '앱에서 고침', 호출 기록·표에 옛 글 없음, dry-run 무변화·apply·rollback 뒤 snapshot 같음.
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
const version='20270104000000',name='tg_send_app_edit',stem=version+'_'+name;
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

test('tg send app edit db: plan, dry-run, apply, owner edits an open draft, delegated and stranger refused, hash and expiry, chat confirm closed, races, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-send-edit-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  for(const f of ['20261217140000_tg_send_2_db','20261218190000_tg_send_files_db','20261223120000_tg_send_close_old'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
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
  const F=(n,o={})=>({src:'drive',id:'file-'+n,name:'가상 자료 '+n+'.pdf',size:1258291,mime:'application/pdf',md5:String(n).repeat(32).slice(0,32),modified:'2026-12-18T01:02:03.456Z',as:'file',...o});
  const put=(id,files)=>svc('select public.app_tg_send_files_put($1,$2::jsonb) r',[id,JSON.stringify(files)]);
  const prep=async args=>(await tool(delegated(),'web2_tg_send_prepare',args)).result;
  const confirm=d=>tool(delegated(),'web2_tg_send_confirm',{draft_id:d.draft_id,content_hash:d.content_hash});
  const editSql='select public.app_tg_send_app_edit($1,$2,$3) r';
  const edit=(d,text,hash=d.content_hash,claims=normal())=>app(claims,editSql,[d.draft_id,hash,text]);
  const send=(id,hash,claims=normal())=>app(claims,'select public.app_tg_send_app_confirm($1,$2) r',[id,hash]);
  const row=async id=>(await pool.query('select * from public.app_tg_sends where id=$1',[id])).rows[0];
  const itemsOf=async id=>(await pool.query('select tg_user_id::text u,status,reason from public.app_tg_send_items where job_id=$1 order by position',[id])).rows;
  const openDrafts=async()=>(await app(normal(),'select public.app_tg_send_drafts_open() r')).drafts;
  // 두 연결이 같은 초안을 만진다: 앞 연결이 줄을 잡은 채 뒤 연결을 시작하고, 뒤가 기다리는 것을 본 뒤 앞을 끝낸다.
  async function race(first,second){
   const one=await pool.connect(),two=await pool.connect(),login=c=>c.query(`begin; select set_config('request.jwt.claim.sub','${OWNER}',true), set_config('request.jwt.claims','${JSON.stringify(normal())}',true); set local role authenticated`);
   try{
    await login(one);await login(two);const pid=(await two.query('select pg_backend_pid() p')).rows[0].p;
    const a=(await one.query(...first)).rows[0].r;
    const late=two.query(...second).then(r=>({r:r.rows[0].r}),e=>({e:e.message}));
    for(let i=0;;i++){const w=(await pool.query("select wait_event_type t from pg_stat_activity where pid=$1",[pid])).rows[0]?.t;if(w==='Lock')break;assert.ok(i<200,'뒤 연결이 잠금을 기다려야 한다');await new Promise(r=>setTimeout(r,20));}
    await one.query('commit');const b=await late;await two.query(b.e?'rollback':'commit');return [a,b];
   }finally{one.release();two.release();}
  }
  let A,B;

  await t.test('files: expanded rules, full flow, no widening, summary 3 lines',async()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.functions.length,11);}
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const code=migration.replace(/--[^\n]*/g,'').split('insert into supabase_migrations')[0];
   for(const g of [...code.matchAll(/^grant [^;]*;/gim)].map(m=>m[0].replace(/\s+/g,' ')))assert.match(g,/^grant execute on function .* to (authenticated|service_role);$/,g);
   assert.equal([...code.matchAll(/ to service_role;/g)].length,1,'서버 키 함수는 앞에도 서버 키뿐이던 첨부 채우기 하나');
   assert.doesNotMatch(code,/\bto (anon|public)\b|row level|\bpolicy\b|alter role|create extension|vault\.|cron\.|rtw_/i);
   assert.equal(summary.trim().split('\n').length,3);
   await allow(WS_A);await connect(WS_A);await allow(WS_B);await connect(WS_B);
   await candidates(WS_A,[{u:101,h:-5001,n:'홍길동'},{u:102,h:5002,n:'김가상'}]);await candidates(WS_B,[{u:301,h:1,n:'남의 사람'}]);
   A=(await tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'101',name:'홍길동'})).result.contact.contact_id;
   B=(await tool(delegated(),'web2_tg_contact_save',{candidate_user_id:'102',name:'김가상'})).result.contact.contact_id;
   await pool.query("update public.app_tg_contacts set trusted_at=now()-interval '1 minute'");
  });
  let kept;
  await t.test('precheck yes; dry-run leaves the catalog; apply passes postcheck; policies and grants unchanged; second apply refused; same draft hash before and after',async()=>{
   assert.deepEqual(beforeCheck.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   kept=await prep({text:'적용 전에 만든 초안',to:[{contact_id:A}]});const was=await row(kept.draft_id);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const ap=await run('apply','9992');assert.equal(ap.ok,true,ap.summary);
   const after=await readOnly(postcheck);
   assert.deepEqual(after.filter(r=>r.value==='아니오').map(r=>r.item),[]);
   for(const r of beforeCheck.filter(r=>/grants$|policies$/.test(r.item)))assert.equal(after.find(x=>x.item===r.item).value,r.value,r.item);
   assert.equal((await run('apply','9993')).ok,false);
   // 도움 함수로 옮긴 해시는 앞과 글자까지 같다(같은 글을 다시 만든 초안).
   assert.equal((await prep({text:'적용 전에 만든 초안',to:[{contact_id:A}]})).content_hash,kept.content_hash);
   assert.equal((await pool.query("select private.app_tg_send_text_hash('적용 전에 만든 초안','[]') h")).rows[0].h,was.text_hash);
  });
  await t.test('owner edits: text, hash, strict, new expiry; recipients and files stay; screen and AI list show the mark; old text is nowhere',async()=>{
   const d=await prep({text:'고치기 전 글',to:[{contact_id:A},{contact_id:B}]});assert.equal(d.confirm_level,'normal');
   let open=(await openDrafts())[0];assert.deepEqual([open.editable,open.edited],[true,false]);
   await pool.query("update public.app_tg_sends set draft_expires_at=now()+interval '1 minute' where id=$1",[d.draft_id]);
   const people=await itemsOf(d.draft_id),r=await edit(d,'  고친 글\r\n\r\n둘째 줄\n');
   assert.deepEqual([r.ok,r.text,r.edited,r.draft_id],[true,'고친 글\n\n둘째 줄',true,d.draft_id]);assert.notEqual(r.content_hash,d.content_hash);
   const s=await row(d.draft_id);
   assert.deepEqual([s.text,s.status,s.confirm_level,s.content_hash,s.confirm_via],['고친 글\n\n둘째 줄','draft','strict',r.content_hash,null]);
   assert.ok(Math.abs(s.draft_expires_at-Date.now()-600000)<20000,'기한 10분 새로');
   assert.deepEqual(await itemsOf(d.draft_id),people);
   open=(await openDrafts())[0];assert.deepEqual([open.edited,open.content_hash,open.text],[true,r.content_hash,r.text]);assert.match(open.preview_text,/고친 글[\s\S]*\[보내기\]를 눌러야/);
   const listed=(await tool(delegated(),'web2_tg_sends_list',{job_id:d.draft_id})).records[0];assert.equal(listed.edited_in_app,true);assert.equal(listed.text,r.text);
   // 옛 해시로는 앱에서도, 대화에서도 못 보낸다. 새 해시여도 대화로는 못 보낸다.
   await refuse(send(d.draft_id,d.content_hash),'CHANGED');
   await refuse(confirm(d),'NEEDS_APP_CONFIRM');
   await refuse(confirm({draft_id:d.draft_id,content_hash:r.content_hash}),'NEEDS_APP_CONFIRM');
   // 표도 막는다: 고친 글을 대화 확인으로 적을 수 없고 등급을 되돌릴 수 없다.
   await assert.rejects(pool.query("update public.app_tg_sends set confirm_via='chat',confirmed_at=now(),status='queued' where id=$1",[d.draft_id]),{code:'23514'});
   await assert.rejects(pool.query("update public.app_tg_sends set confirm_level='normal' where id=$1",[d.draft_id]),{code:'23514'});
   assert.equal((await send(d.draft_id,r.content_hash)).ok,true);
   const c=await svc('select public.app_tg_send_claim($1) r',[d.draft_id]);assert.equal(c.text,r.text);assert.equal(c.items.length,2);
   await finishAll();
   const recs=(await tool(delegated(),'web2_tg_sends_list',{})).records;assert.equal(recs.find(x=>x.job_id===d.draft_id).edited_in_app,true);assert.equal(recs.find(x=>x.job_id===kept.draft_id).edited_in_app,false);
   const all=(await pool.query("select coalesce(string_agg(row_to_json(x)::text,''),'') j from (select row_to_json(l) from public.app_mcp_write_log l union all select row_to_json(b) from public.app_mcp_write_before b union all select row_to_json(s) from public.app_tg_sends s) x")).rows[0].j;
   assert.doesNotMatch(all,/고치기 전 글/);
   assert.doesNotMatch((await pool.query("select coalesce(string_agg(row_to_json(l)::text,''),'') j from public.app_mcp_write_log l")).rows[0].j,/고친 글/);
   // 고친 글도 같은 사람에게 10분 중복 막기에 걸린다(처음부터 그 글로 만든 것과 같은 지문).
   await refuse(tool(delegated(),'web2_tg_send_prepare',{text:r.text,to:[{contact_id:A}]}),'DUPLICATE');
  });
  await t.test('refused: delegated keys (AI, bot), strangers, no feature, no login, server key; nothing changes',async()=>{
   const d=await prep({text:'남이 못 고치는 글',to:[{contact_id:A}]}),was=await row(d.draft_id);
   await refuse(edit(d,'바꿈',d.content_hash,delegated()),'NOT_ALLOWED');
   await refuse(edit(d,'바꿈',d.content_hash,{...normal(),client_id:'web2-telegram-bot'}),'NOT_ALLOWED');
   await assert.rejects(as('authenticated',delegated(),'select private.app_tg_send_edit_core($1,$2,$3,$4)',[WS_A,d.draft_id,d.content_hash,'바꿈']),{message:'NOT_ALLOWED'});
   await refuse(edit(d,'바꿈',d.content_hash,normal(STRANGER)),'NOT_FOUND');
   await assert.rejects(as('authenticated',normal(STRANGER),'select private.app_tg_send_edit_core($1,$2,$3,$4)',[WS_A,d.draft_id,d.content_hash,'바꿈']),{message:'NOT_ALLOWED'});
   for(const role of ['anon','service_role'])await assert.rejects(as(role,null,editSql,[d.draft_id,d.content_hash,'바꿈']),{code:'42501'});
   for(const n of ['web2_tg_send_app_edit','app_tg_send_app_edit','web2_tg_send_edit'])await refuse(tool(delegated(),n,{draft_id:d.draft_id,content_hash:d.content_hash,text:'바꿈'}),'NOT_ALLOWED');
   await assert.rejects(as('authenticated',normal(),"update public.app_tg_sends set text='바꿈' where id=$1",[d.draft_id]),{code:'42501'});
   await pool.query("delete from public.app_operator_features where workspace_id=$1 and feature='tg_send'",[WS_A]);
   await refuse(edit(d,'바꿈'),'NOT_ALLOWED');await allow(WS_A);
   assert.deepEqual(await row(d.draft_id),was);
  });
  await t.test('refused: wrong hash, bad text, over 4,096 letters, sent, cancelled, expired; same text only renews the time',async()=>{
   const d=await prep({text:'상태 보기',to:[{contact_id:A}]}),was=await row(d.draft_id);
   await refuse(edit(d,'바꿈','a'.repeat(64)),'CHANGED');
   for(const bad of ['',' \n ','글\u0007자','가'.repeat(4097)])await refuse(edit(d,bad),'BAD_INPUT');
   for(const args of [[d.draft_id,'x','글'],[d.draft_id,null,'글'],[d.draft_id,d.content_hash,null],[null,d.content_hash,'글']])await refuse(app(normal(),editSql,args),'BAD_INPUT');
   assert.deepEqual(await row(d.draft_id),was);
   assert.equal([...(await edit(d,'😀'.repeat(4096))).text].length,4096,'초안 때와 같은 셈(글자 수)');
   const e=await prep({text:'기한만',to:[{contact_id:A}]});await pool.query("update public.app_tg_sends set draft_expires_at=now()+interval '5 seconds' where id=$1",[e.draft_id]);
   const same=await edit(e,'기한만');assert.deepEqual([same.content_hash,same.edited],[e.content_hash,false]);assert.ok(Date.parse(same.expires_at)-Date.now()>580000);
   await refuse(confirm(e),'NEEDS_APP_CONFIRM'); // 앱에서 고치기 시작한 초안은 대화의 "예"로 나가지 않는다
   // 상한: 만든 때부터 60분.
   await pool.query("update public.app_tg_sends set drafted_at=now()-interval '55 minutes' where id=$1",[e.draft_id]);
   const cap=await edit(e,'상한 안');assert.ok(Math.abs(Date.parse(cap.expires_at)-Date.now()-300000)<20000,'남은 5분만');
   await pool.query("update public.app_tg_sends set draft_expires_at=now()-interval '1 second' where id=$1",[e.draft_id]);
   assert.deepEqual(await edit(e,'늦음',cap.content_hash),{ok:false,reason:'DRAFT_EXPIRED'});
   assert.deepEqual([(await row(e.draft_id)).status,(await row(e.draft_id)).text],['expired','상한 안']);
   await refuse(edit(e,'늦음',cap.content_hash),'DRAFT_EXPIRED');
   const x=await prep({text:'안 보낼 글',to:[{contact_id:A}]});await app(normal(),'select public.app_tg_send_app_cancel($1) r',[x.draft_id]);await refuse(edit(x,'바꿈'),'DRAFT_CANCELLED');
   const y=await prep({text:'옛 초안',to:[{contact_id:A}]});await prep({text:'새 초안',to:[{contact_id:A}]});await refuse(edit(y,'바꿈'),'DRAFT_CANCELLED');
   const z=await prep({text:'보낸 글',to:[{contact_id:A}]});await confirm(z);await refuse(edit(z,'바꿈'),'DRAFT_USED');await finishAll();await refuse(edit(z,'바꿈'),'DRAFT_USED');
   assert.equal((await row(z.draft_id)).text,'보낸 글');
  });
  await t.test('files: not while files are unchecked; the note under a file can be edited or emptied, files stay, hash and duplicate mark cover files',async()=>{
   const d=await prep({text:'설명 글',to:[{contact_id:A}],file_count:1});
   assert.equal((await openDrafts())[0].editable,false);await refuse(edit(d,'바꿈'),'BAD_INPUT');
   const p=await put(d.draft_id,[F(1)]);assert.equal((await openDrafts())[0].editable,true);
   const now={draft_id:d.draft_id,content_hash:p.content_hash},r=await edit(now,'고친 설명');
   assert.deepEqual((await row(d.draft_id)).files,[F(1)]);
   const e=await edit({...now,content_hash:r.content_hash},'');assert.equal(e.text,'');
   assert.equal((await send(d.draft_id,e.content_hash)).ok,true);
   const c=await svc('select public.app_tg_send_claim($1) r',[d.draft_id]);assert.deepEqual([c.text,c.files.length],['',1]);await finishAll();
   const again=await prep({to:[{contact_id:A}],file_count:1});await refuse(put(again.draft_id,[F(1)]),'DUPLICATE');
  });
  await t.test('races: edit and send, edit and edit, edit and cancel, edit and the expiry sweep — one wins, old text never leaves',async()=>{
   let d=await prep({text:'겹침 가',to:[{contact_id:A}]});
   let [a,b]=await race([editSql,[d.draft_id,d.content_hash,'겹침 가 고침']],['select public.app_tg_send_app_confirm($1,$2) r',[d.draft_id,d.content_hash]]);
   assert.equal(a.ok,true);assert.deepEqual(b,{e:'CHANGED'});assert.deepEqual([(await row(d.draft_id)).status,(await row(d.draft_id)).text],['draft','겹침 가 고침']);
   d=await prep({text:'겹침 나',to:[{contact_id:A}]});
   [a,b]=await race(['select public.app_tg_send_app_confirm($1,$2) r',[d.draft_id,d.content_hash]],[editSql,[d.draft_id,d.content_hash,'겹침 나 고침']]);
   assert.equal(a.ok,true);assert.deepEqual(b,{e:'DRAFT_USED'});assert.equal((await svc('select public.app_tg_send_claim($1) r',[d.draft_id])).text,'겹침 나');await finishAll();
   d=await prep({text:'겹침 다',to:[{contact_id:A}]});
   [a,b]=await race([editSql,[d.draft_id,d.content_hash,'먼저']],[editSql,[d.draft_id,d.content_hash,'나중']]);
   assert.equal(a.text,'먼저');assert.deepEqual(b,{e:'CHANGED'});assert.equal((await row(d.draft_id)).text,'먼저');
   d=await prep({text:'겹침 라',to:[{contact_id:A}]});
   [a,b]=await race(['select public.app_tg_send_app_cancel($1) r',[d.draft_id]],[editSql,[d.draft_id,d.content_hash,'고침']]);
   assert.equal(a.ok,true);assert.deepEqual(b,{e:'DRAFT_CANCELLED'});
   d=await prep({text:'겹침 마',to:[{contact_id:A}]});
   [a,b]=await race([editSql,[d.draft_id,d.content_hash,'고침']],['select public.app_tg_send_app_cancel($1) r',[d.draft_id]]);
   assert.equal(a.ok,true);assert.equal(b.r.ok,true);assert.equal((await row(d.draft_id)).status,'cancelled');
   // 기한이 다 된 순간: 고치기가 줄을 잡고 기한을 새로 받는 사이 다른 곳(새 초안·확인)이 지난 초안을 치우러 온다 → 초안과 받는 사람 줄이 함께 살아남는다.
   d=await prep({text:'겹침 바',to:[{contact_id:A}]});await pool.query("update public.app_tg_sends set draft_expires_at=clock_timestamp()+interval '700 milliseconds' where id=$1",[d.draft_id]);
   const one=await pool.connect(),two=await pool.connect();
   try{
    await one.query(`begin; select set_config('request.jwt.claim.sub','${OWNER}',true), set_config('request.jwt.claims','${JSON.stringify(normal())}',true); set local role authenticated`);
    assert.equal((await one.query(editSql,[d.draft_id,d.content_hash,'겹침 바 고침'])).rows[0].r.ok,true);
    await new Promise(r=>setTimeout(r,900));
    const pid=(await two.query('select pg_backend_pid() p')).rows[0].p,late=two.query('select private.app_tg_send_drafts_expire($1) n',[WS_A]);
    for(let i=0;;i++){if((await pool.query('select wait_event_type t from pg_stat_activity where pid=$1',[pid])).rows[0]?.t==='Lock')break;assert.ok(i<200);await new Promise(r=>setTimeout(r,20));}
    await one.query('commit');assert.equal((await late).rows[0].n,0);
   }finally{one.release();two.release();}
   const s=await row(d.draft_id);assert.deepEqual([s.status,s.text],['draft','겹침 바 고침']);assert.deepEqual((await itemsOf(d.draft_id)).map(i=>i.status),['draft']);
   assert.equal((await send(d.draft_id,s.content_hash)).ok,true);await finishAll();
  });
  await t.test('rollback restores the catalog exactly; an edited open draft still needs the app',async()=>{
   const d=await prep({text:'되돌리기 전',to:[{contact_id:B}]}),r=await edit(d,'되돌리기 전 고침');
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await refuse(confirm({draft_id:d.draft_id,content_hash:r.content_hash}),'NEEDS_APP_CONFIRM');
   assert.equal((await send(d.draft_id,r.content_hash)).ok,true);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up names).
// 요청 #4696(약속 자동 정리의 보호 장치): 20261229030000_ledger_needs_check_user_keep — app_auto_ledger_record의 '확인필요' 표시가 사람이 손댄 기록을 건너뛴다.
// - 파일: 확장 규칙 통과(DEFINER 없음), dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 모두 예, 두 번째 apply 거절.
// - 고치기 전(앞 판): AI 연결로 고친 기록도 확인필요가 된다. 고친 뒤: 사용자가 넣거나 고치거나(수정 요청·AI 연결) 되돌린 기록과 그 기록을 이어받은 기록은 그대로(skipped에 셈),
//   손대지 않은 기록·되돌려 없던 일이 된 손길만 있는 기록은 전처럼 확인필요. 남·비로그인은 여전히 못 쓴다.
// - rollback 파일: 함수를 앞 판 본문으로, 기록 1행만 지우고 다시 적용 가능.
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
const STEM='20261229030000_ledger_needs_check_user_keep',VERSION=STEM.slice(0,14),SIG='public.app_auto_ledger_record(uuid,jsonb)';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const MIG='supabase/migrations/';
const FEATURES="'calls','telegram','gdrive_photos','files','dev_inbox','family','ai_no_cap','arsenal','outside','ppwu_forms','nojo_words','blog','photo_content','mcp_write','brief_plus','photo_people','bargaining','tg_send'";
const PREFIX={event:'EVT',change:'CHG',decision:'DEC',evidence:'EVD',commitment:'COM',source:'SRC',organization:'ORG',topic:'TOP'};
const cut=(src,name)=>{const m=src.match(new RegExp('create (?:or replace )?function '+name.replace('.','\\.')+'\\([\\s\\S]*?\\n\\$\\$;\\n'));assert.ok(m,name);return m[0];};

test('원장 자동 기록의 확인필요 표시는 사람이 손댄 기록을 건드리지 않는다 DB: 파일, dry-run, apply, 주인만, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ledger-keep-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query('create role supabase_read_only_user login bypassrls; grant pg_read_all_data to supabase_read_only_user; grant authenticated to postgres;');
  for(const f of ['20261021082000_ledger_schema','20261021150000_ledger_import','20261021190000_ledger_candidates','20261021234000_ledger_candidate_undo','20261024120000_ledger_auto_record','20261024200000_ledger_fix_add'])
   await pool.query(await read(MIG+f+'.sql'));
  await pool.query(`create table if not exists public.app_profiles(user_id uuid primary key);
   alter table public.app_profiles enable row level security;grant select,update on public.app_profiles to authenticated;revoke all on public.app_profiles from anon;`);
  const have=(await pool.query("select count(*)::int n from pg_policy where polrelid='public.app_profiles'::regclass")).rows[0].n;
  for(let i=have;i<2;i++)await pool.query(`create policy fake_self_${i} on public.app_profiles for ${i?'update':'select'} to authenticated using (user_id=(select auth.uid()))`);
  await pool.query('grant select on public.app_suborganizations to authenticated');
  await pool.query(await read(MIG+'20261025110000_ledger_sources.sql'));
  const w1=await read(MIG+'20261128100000_mcp_claude_write.sql'),w2=await read(MIG+'20261212130000_mcp_claude_open_all.sql');
  await pool.query(`create table public.app_operator_features(workspace_id uuid not null, feature text not null, primary key(workspace_id,feature), constraint app_operator_features_feature_check check (feature in (${FEATURES})));
   alter table public.app_operator_features enable row level security;revoke all on public.app_operator_features from public,anon,authenticated,service_role;
   ${cut(await read(MIG+'20261029090000_operator_features.sql'),'private.app_workspace_has_feature')}
   revoke all on function private.app_workspace_has_feature(uuid,text) from public,anon,authenticated,service_role;grant execute on function private.app_workspace_has_feature(uuid,text) to authenticated;
   create table public.app_mcp_write_log(id uuid primary key default gen_random_uuid(),workspace_id uuid not null,called_at timestamptz not null default now(),tool text,kind text,target_id uuid,target_day date,action text,after_version timestamptz,undone_at timestamptz);
   alter table public.app_mcp_write_log enable row level security;revoke all on public.app_mcp_write_log from public,anon,authenticated,service_role;grant select on public.app_mcp_write_log to authenticated;
   create policy log_owner on public.app_mcp_write_log for select to authenticated using (private.app_is_workspace_owner(workspace_id));
   create function private.app_mcp_write_gate(p_tool text) returns uuid language sql security definer set search_path='' as $$ select m.workspace_id from public.app_workspace_members m where m.user_id=(select auth.uid()) and m.role='owner' limit 1 $$;
   create function private.app_mcp_write_note(p_ws uuid,p_tool text,p_kind text,p_target uuid,p_day date,p_action text,p_before jsonb,p_cb integer,p_ca integer,p_after timestamptz) returns uuid language sql security definer set search_path='' as $$
     insert into public.app_mcp_write_log(workspace_id,tool,kind,target_id,target_day,action,after_version) values(p_ws,p_tool,p_kind,p_target,p_day,p_action,p_after) returning id $$;`);
  for(const f of ['app_mcp_w_text','app_mcp_w_version','app_mcp_w_day'])await pool.query(cut(w1,'private.'+f));
  for(const f of ['app_mcp_w_keys','app_mcp_w_pick','app_mcp_w_ledger_fields','app_mcp_w_ledger_supersede'])await pool.query(cut(w2,'private.'+f));
  await pool.query('revoke all on function private.app_mcp_w_ledger_supersede(jsonb) from public,anon,service_role;grant execute on function private.app_mcp_w_ledger_supersede(jsonb) to authenticated;');
  for(const f of ['20261218110000_ledger_commitment_cols','20261218110100_ledger_commitment_fns'])await pool.query(await read(MIG+f+'.sql'));
  // 운영 정책 모양(20261219060000의 주인 작업공간 함수 + 20261220070000의 원장 기록·감사 기록 정책)으로 바꿔 둔다.
  const once=await read(MIG+'20261219060000_rls_owner_once.sql'),main=await read(MIG+'20261220070000_rls_owner_once_main.sql');
  const ownFn=once.match(/create function private\.app_my_owner_workspaces\(\)[\s\S]*?\n\$\$;\n/);assert.ok(ownFn,'owner workspaces fn');
  await pool.query(ownFn[0]+'revoke all on function private.app_my_owner_workspaces() from public, anon; grant execute on function private.app_my_owner_workspaces() to authenticated;');
  for(const name of ['ledger_records_owner_all on public.app_ledger_records','ledger_audit_owner_read on public.app_ledger_audit']){
   const pol=main.match(new RegExp('drop policy '+name.replace(/\./g,'\\.')+';\\ncreate policy [\\s\\S]*?;\\n'));assert.ok(pol,name);await pool.query(pol[0]);
  }

  const docs=Object.fromEntries(await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(async k=>[k.split('.')[0],await read('docs/'+STEM+'.'+k)])));
  const mig=await read(MIG+STEM+'.sql');
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version:VERSION,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),anon=fn=>as('anon','',fn);

  const call=(sql,args,who=owner)=>who(c=>c.query('select '+sql+' r',args)).then(r=>r.rows[0].r);
  const allYes=async sql=>{const rows=await readOnly(sql);for(const r of rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);return Object.fromEntries(rows.map(r=>[r.item,r.value]));};
  const one=async(sql,args=[])=>(await pool.query(sql,args)).rows[0];
  const srcMd5=async()=>(await one("select md5(prosrc) h from pg_proc where oid=to_regprocedure($1)",[SIG])).h;
  const finger=async()=>(await one(`select md5(coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_records x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_record_changes x),'')||(select md5(prosrc) from pg_proc where oid=to_regprocedure('${SIG}'))) h`)).h;
  for(const [ws,who] of [[WS_A,owner],[WS_B,stranger]])
   await who(c=>c.query(`insert into public.app_ledger_id_counters(workspace_id,scope,prefix) select $1,k,v from jsonb_each_text($2::jsonb) e(k,v)`,[ws,JSON.stringify(PREFIX)]));
  const add=(title,who=owner,ws=WS_A)=>who(c=>c.query(`insert into public.app_ledger_records(workspace_id,kind,title,summary,counterparty,commitment_status,follow_up_on)
    values($1,'commitment',$2,'가상 요지','가상회사','waiting','2026-10-03') returning id,ledger_id`,[ws,title])).then(r=>r.rows[0]);
  const validity=async id=>(await one('select validity from public.app_ledger_records where id=$1',[id])).validity;
  // 자동 기록 한 번: 확인필요로 바꿔 달라는 기록 번호만 보낸다. 하루 횟수가 시험을 막지 않게 지난 실행의 시작 시각을 하루 앞으로 옮긴다.
  const flag=async(ids,who=owner,ws=WS_A)=>{
   await pool.query("update public.app_ledger_auto_runs set started_at=started_at-interval '1 day' where status<>'running'");
   const {run_id}=await call('public.app_auto_ledger_begin($1)',[ws],who);
   return call('public.app_auto_ledger_record($1,$2)',[run_id,JSON.stringify({sources:[],items:[],needs_check:ids.map(record=>({record})),excluded:0,tokens_in:1,tokens_out:1})],who);};
  const mcpTouch=(id,undone=false)=>pool.query("insert into public.app_mcp_write_log(workspace_id,tool,kind,target_id,action,undone_at) values($1,'ledger_supersede','ledger',$2,'update',$3)",[WS_A,id,undone?new Date().toISOString():null]);
  // 변화 기록 한 줄: 수정 요청(correction)은 수정 요청 줄에, 자동(auto)은 지난 실행에 매단다(표의 값 규칙 그대로).
  const changeRow=async(id,route,action)=>{
   const fix=route==='correction'?(await one("insert into public.app_ledger_fix_requests(workspace_id,request) values($1,'{}'::jsonb) returning id",[WS_A])).id:null;
   const runId=route==='auto'?(await one("select id from public.app_ledger_auto_runs where workspace_id=$1 order by started_at limit 1",[WS_A])).id:null;
   await pool.query("insert into public.app_ledger_record_changes(workspace_id,record_id,action,route,run_id,fix_request_id) values($1,$2,$3,$4,$5,$6)",[WS_A,id,action,route,runId,fix]);};


  await t.test('파일: 확장 규칙 통과, DEFINER 없음, 3줄 요약, 넓히는 권한 없음, 본문은 앞 판에 조건 한 줄만 더함',async()=>{
   for(const k of ['precheck','postcheck','snapshot'])assert.equal(checkSQL(docs[k]).baselineNull,false);
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:VERSION,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,0);}
   assert.match(toDryRun(mig),/rollback;\s*$/);
   const l=docs.summary.trim().split('\n');assert.equal(l.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(l[i].startsWith(p)));
   const code=mig.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/security definer|disable row level security|alter policy|drop policy|create policy|\bgrant [^;]*\bto (?:anon|public|service_role)\b|\bgrant [^;]*on table\b|alter table|create table|drop |rtw_/i);
   assert.doesNotMatch(docs.rollback,/cascade|truncate|drop /i);
   const prev=cut(await read(MIG+'20261218110100_ledger_commitment_fns.sql'),'public.app_auto_ledger_record'),now=cut(mig,'public.app_auto_ledger_record');
   const strip=s=>s.split('\n').filter(x=>!/^\s*--/.test(x)&&!x.includes('private.app_ledger_user_touched_at(id) is null')).join('\n');
   assert.equal(strip(now),strip(prev),'조건 한 줄과 주석 말고는 앞 판과 글자 그대로 같다');
   assert.equal(cut(docs.rollback,'public.app_auto_ledger_record'),prev,'되돌리기는 앞 판 본문 그대로');
  });

  const old1=await add('가상 약속 옛 1');
  await t.test('고치기 전(앞 판): AI 연결로 고친 기록도 자동으로 확인필요가 된다',async()=>{
   await mcpTouch(old1.id);
   const r=await flag([old1.ledger_id]);assert.equal(r.needs_check,1);assert.equal(await validity(old1.id),'needs_check');
  });

  await t.test('사전 확인 예, dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 예, 두 번째 apply 거절',async()=>{
   const before=await finger(),was=await srcMd5();
   const pre=await allYes(docs.precheck);
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);assert.equal(await finger(),before,'dry-run changes nothing');
   const ap=await run('apply','9982');assert.equal(ap.ok,true,ap.summary);
   const post=await allYes(docs.postcheck);assert.equal(post['ledger records policies'],pre['ledger records policies']);
   assert.notEqual(await srcMd5(),was);
   const again=await run('apply','9983');assert.equal(again.ok,false,'second apply must stop');
  });

  await t.test('고친 뒤: 사람이 손댄 기록·그 기록을 이어받은 기록은 그대로, 손대지 않은 기록은 확인필요',async()=>{
   const plain=await add('가상 약속 손 안 댐'),mcp=await add('가상 약속 AI 연결로 고침'),fix=await add('가상 약속 수정 요청'),back=await add('가상 약속 되돌림'),gone=await add('가상 약속 없던 일이 된 손길'),autoOnly=await add('가상 약속 자동 손길만');
   const prev=await add('가상 약속 앞 기록'),next=await add('가상 약속 이어받은 기록');
   await mcpTouch(mcp.id);await changeRow(fix.id,'correction','created');await changeRow(back.id,'auto','restored');await mcpTouch(gone.id,true);await changeRow(autoOnly.id,'auto','source_added');
   await mcpTouch(prev.id);
   await pool.query("update public.app_ledger_records set validity='superseded',superseded_by=$2,supersede_reason='가상 사유' where id=$1",[prev.id,next.id]);
   const all=[plain,mcp,fix,back,gone,autoOnly,next];
   const r=await flag(all.map(x=>x.ledger_id));
   assert.equal(r.ok,true);assert.equal(r.needs_check,3,JSON.stringify(r));assert.equal(r.skipped,4,JSON.stringify(r));
   assert.deepEqual(await Promise.all(all.map(x=>validity(x.id))),['needs_check','current','current','current','needs_check','needs_check','current']);
   const log=(await pool.query("select record_id from public.app_ledger_record_changes where action='needs_check' and record_id=any($1)",[all.map(x=>x.id)])).rows.map(x=>x.record_id).sort();
   assert.deepEqual(log,[plain.id,gone.id,autoOnly.id].sort(),'바꾼 것만 변화 기록에 남는다');
  });

  await t.test('주인만: 남·비로그인은 남의 실행에 쓰지 못하고, 남의 기록 번호를 보내도 바뀌지 않는다',async()=>{
   const mine=await add('가상 약속 내 것');
   const {run_id}=await (async()=>{await pool.query("update public.app_ledger_auto_runs set started_at=started_at-interval '1 day' where status<>'running'");return call('public.app_auto_ledger_begin($1)',[WS_A]);})();
   const batch=JSON.stringify({sources:[],items:[],needs_check:[{record:mine.ledger_id}],excluded:0,tokens_in:1,tokens_out:1});
   await assert.rejects(call('public.app_auto_ledger_record($1,$2)',[run_id,batch],stranger));
   await assert.rejects(call('public.app_auto_ledger_record($1,$2)',[run_id,batch],anon));
   assert.equal(await validity(mine.id),'current');
   const theirs=await add('남의 가상 약속',stranger,WS_B);
   await call('public.app_auto_ledger_record($1,$2)',[run_id,JSON.stringify({sources:[],items:[],needs_check:[{record:theirs.ledger_id}],excluded:0,tokens_in:1,tokens_out:1})]);
   assert.equal(await validity(theirs.id),'current');
  });

  await t.test('rollback 파일: 함수를 앞 판 본문으로, 기록 1행만 지우고, 다시 적용 가능',async()=>{
   const rows=(await one('select count(*)::int n from public.app_ledger_records')).n;
   await pool.query(docs.rollback);
   assert.equal((await one("select count(*)::int n from supabase_migrations.schema_migrations where version=$1",[VERSION])).n,0);
   assert.equal((await one('select count(*)::int n from public.app_ledger_records')).n,rows);
   await allYes(docs.precheck);
   const touched=await add('가상 약속 되돌린 뒤');await mcpTouch(touched.id);
   await flag([touched.ledger_id]);assert.equal(await validity(touched.id),'needs_check','앞 판으로 돌아감');
   await assert.rejects(pool.query(docs.rollback),/ROLLBACK_PREREQUISITE_CHANGED/);
   const ap=await run('apply','9984');assert.equal(ap.ok,true,ap.summary);await allYes(docs.postcheck);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

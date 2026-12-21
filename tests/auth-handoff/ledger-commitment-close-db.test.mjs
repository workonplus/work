// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up names).
// 요청 4905번(설계 docs/design/ledger-commitment-auto.md A3.1·A5): 20261221193000_ledger_commitment_close.
// - 파일: 확장 규칙 통과(DEFINER 없음), dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 모두 예, 두 번째 apply 거절.
// - 닫기: 주인만·약속·기다림·대체 아님일 때만, 옛 줄은 대체됨(제목·요지·상태 그대로) + 상태만 바꾼 새 줄(근거 줄·연결 옮김), 감사 기록에 남음.
// - 거절: 남의 작업공간·비로그인·약속 아닌 줄·기다림 아닌 줄·이미 대체된 줄·정해진 값 밖의 상태.
// - 되돌리기: 새 줄 폐기 + 옛 줄 이전 유효(확인필요 포함)로, 그 사이 다른 변경이 있으면 거절, 남·비로그인 거절.
// - rollback 파일: 새 함수 둘과 기록 1행만 지우고 다시 적용 가능.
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
const STEM='20261221193000_ledger_commitment_close';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const MIG='supabase/migrations/';
const FEATURES="'calls','telegram','gdrive_photos','files','dev_inbox','family','ai_no_cap','arsenal','outside','ppwu_forms','nojo_words','blog','photo_content','mcp_write','brief_plus','photo_people','bargaining','tg_send'";
const PREFIX={event:'EVT',change:'CHG',decision:'DEC',evidence:'EVD',commitment:'COM',source:'SRC',organization:'ORG',topic:'TOP'};
const cut=(src,name)=>{const m=src.match(new RegExp('create (?:or replace )?function '+name.replace('.','\\.')+'\\([\\s\\S]*?\\n\\$\\$;\\n'));assert.ok(m,name);return m[0];};

test('지난 약속 닫기 DB: 파일, 주인만, 대체됨 + 새 기록, 되돌리기, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ledger-close-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version:STEM.slice(0,14),runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),anon=fn=>as('anon','',fn);
  const call=(sql,args,who=owner)=>who(c=>c.query('select '+sql+' r',args)).then(r=>r.rows[0].r);
  const close=(id,to,who=owner)=>call('public.app_ledger_commitment_close($1,$2)',[id,to],who);
  const undo=(id,who=owner)=>call('public.app_ledger_commitment_close_undo($1)',[id],who);
  const allYes=async sql=>{const rows=await readOnly(sql);for(const r of rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);return Object.fromEntries(rows.map(r=>[r.item,r.value]));};
  const one=async(sql,args=[])=>(await pool.query(sql,args)).rows[0];
  const rec=id=>one("select *,follow_up_on::text as follow_text from public.app_ledger_records where id=$1",[id]);
  const finger=async()=>(await one(`select md5(coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_records x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_record_sources x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_links x),'')) h`)).h;

  for(const [ws,who] of [[WS_A,owner],[WS_B,stranger]])
   await who(c=>c.query(`insert into public.app_ledger_id_counters(workspace_id,scope,prefix) select $1,k,v from jsonb_each_text($2::jsonb) e(k,v)`,[ws,JSON.stringify(PREFIX)]));
  const add=(who,ws,title,over={})=>who(c=>c.query(`insert into public.app_ledger_records(workspace_id,kind,title,summary,counterparty,commitment_status,follow_up_on,validity)
    values($1,$5,$2,'가상 요지',$6,$3,$4,$7) returning id`,[ws,title,over.kind==='event'?null:(over.status||'waiting'),over.kind==='event'?null:'2026-10-03',over.kind||'commitment',over.kind==='event'?null:'가상회사',over.validity||'current'])).then(r=>r.rows[0].id);
  const srcId=await owner(c=>c.query(`insert into public.app_ledger_sources(workspace_id,title,doc_type) values($1,'가상 공문','official_letter') returning id`,[WS_A])).then(r=>r.rows[0].id);
  const orgId=await owner(c=>c.query(`insert into public.app_ledger_organizations(workspace_id,name) values($1,'가 지부') returning id`,[WS_A])).then(r=>r.rows[0].id);
  const a1=await add(owner,WS_A,'가상 약속 1'),a2=await add(owner,WS_A,'가상 약속 2',{validity:'needs_check'}),a3=await add(owner,WS_A,'가상 약속 3',{status:'fulfilled'});
  const a4=await add(owner,WS_A,'가상 약속 4'),a5=await add(owner,WS_A,'가상 약속 5'),e1=await owner(c=>c.query(`insert into public.app_ledger_records(workspace_id,kind,title,event_status) values($1,'event','가상 사건','tracking') returning id`,[WS_A])).then(r=>r.rows[0].id);
  const b1=await add(stranger,WS_B,'남의 가상 약속');
  await owner(c=>c.query(`insert into public.app_ledger_record_sources(workspace_id,record_id,source_id,locator) values($1,$2,$3,'가상 3쪽')`,[WS_A,a1,srcId]));
  await owner(c=>c.query(`insert into public.app_ledger_links(workspace_id,record_id,target_organization_id,relation) values($1,$2,$3,'counterpart')`,[WS_A,a1,orgId]));

  await t.test('파일: 확장 규칙 통과, DEFINER 없음, 3줄 요약, 넓히는 권한 없음',()=>{
   for(const k of ['precheck','postcheck','snapshot'])assert.equal(checkSQL(docs[k]).baselineNull,false);
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:STEM.slice(0,14),runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,0);}
   assert.match(toDryRun(mig),/rollback;\s*$/);
   const l=docs.summary.trim().split('\n');assert.equal(l.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(l[i].startsWith(p)));
   const code=mig.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/security definer|disable row level security|alter policy|drop policy|create policy|\bgrant [^;]*\bto (?:anon|public|service_role)\b|\bgrant [^;]*on table\b|rtw_/i);
   assert.doesNotMatch(docs.rollback,/cascade|truncate/i);
  });

  await t.test('사전 확인 예, dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 예, 두 번째 apply 거절',async()=>{
   const before=await finger(),snap=(await pool.query(docs.snapshot)).rows;
   const pre=await allYes(docs.precheck);
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(docs.snapshot)).rows,snap);assert.equal(await finger(),before);
   const ap=await run('apply','9972');assert.equal(ap.ok,true,ap.summary);
   const post=await allYes(docs.postcheck);
   assert.equal(post['records policies'],pre['records policies']);
   assert.equal(await finger(),before);
   assert.equal((await run('apply','9973')).ok,false);
  });

  await t.test('[지킴]: 옛 줄은 대체됨(제목·요지·상태 그대로) + 상태만 지킴인 새 줄, 근거 줄·연결 옮김, 감사 기록',async()=>{
   const before=await rec(a1);
   const r=await close(a1,'fulfilled');
   assert.equal(r.ok,true);assert.equal(r.status,'fulfilled');assert.equal(r.replaced,before.ledger_id);assert.match(r.ledger_id,/^COM-/);
   const o=await rec(a1),x=await rec(r.id);
   assert.equal(o.validity,'superseded');assert.equal(o.superseded_by,r.id);assert.equal(o.supersede_reason,'사용자가 지킴으로 닫음');
   for(const k of ['title','summary','commitment_status','counterparty','follow_text'])assert.equal(o[k],before[k],'old '+k);
   assert.equal(x.commitment_status,'fulfilled');assert.equal(x.validity,'current');
   for(const k of ['title','summary','counterparty','follow_text','sensitivity','scope'])assert.equal(x[k],before[k],'new '+k);
   assert.equal((await one('select count(*)::int n from public.app_ledger_record_sources where record_id=$1 and source_id=$2',[r.id,srcId])).n,1);
   assert.equal((await one('select count(*)::int n from public.app_ledger_record_sources where record_id=$1',[a1])).n,1,'old lines stay');
   assert.equal((await one('select count(*)::int n from public.app_ledger_links where record_id=$1 and target_organization_id=$2',[r.id,orgId])).n,1);
   const audit=(await pool.query(`select detail from public.app_ledger_audit where target_id=$1 and event='row_update' order by created_at desc limit 1`,[a1])).rows[0];
   assert.deepEqual(Object.keys(audit.detail.before).sort(),['superseded_by','supersede_reason','validity'].sort());
   assert.equal(audit.detail.before.validity,'current');
   // 다시 닫기는 거절(이미 대체됨).
   await assert.rejects(close(a1,'cancelled'),/LEDGER_CLOSE_CHANGED/);
   // 지난 약속 목록 조건(기다림·유효)에서 둘 다 빠짐.
   assert.equal((await one(`select count(*)::int n from public.app_ledger_records where id in ($1,$2) and commitment_status='waiting' and validity in ('current','needs_check')`,[a1,r.id])).n,0);
   // 되돌리기: 새 줄 폐기, 옛 줄 다시 기다림·유효.
   const u=await undo(r.id);assert.equal(u.ok,true);assert.equal(u.id,a1);
   const o2=await rec(a1),x2=await rec(r.id);
   assert.equal(o2.validity,'current');assert.equal(o2.superseded_by,null);assert.equal(o2.supersede_reason,null);assert.equal(o2.commitment_status,'waiting');assert.equal(o2.title,before.title);
   assert.equal(x2.validity,'retired');assert.equal(x2.commitment_status,'fulfilled');
   await assert.rejects(undo(r.id),/LEDGER_CLOSE_UNDO_CHANGED/,'second undo');
   // 되돌린 뒤 다시 닫을 수 있다.
   const again=await close(a1,'cancelled');assert.equal((await rec(again.id)).commitment_status,'cancelled');
   assert.equal((await rec(a1)).supersede_reason,'사용자가 됐어로 닫음');
  });

  await t.test('[됐어]: 확인필요 약속도 닫히고, 되돌리면 확인필요로 돌아감',async()=>{
   const r=await close(a2,'cancelled');
   assert.equal((await rec(r.id)).commitment_status,'cancelled');assert.equal((await rec(a2)).validity,'superseded');
   await undo(r.id);
   assert.equal((await rec(a2)).validity,'needs_check');assert.equal((await rec(a2)).superseded_by,null);
  });

  await t.test('되돌리기: 그 사이 다른 변경이 있으면 거절',async()=>{
   // 새 줄을 고침.
   let r=await close(a4,'fulfilled');
   await owner(c=>c.query(`update public.app_ledger_records set note='가상 메모' where id=$1`,[r.id]));
   await assert.rejects(undo(r.id),/LEDGER_CLOSE_UNDO_CHANGED/);
   // 옛 줄을 뒤에 고침.
   r=await close(a5,'fulfilled');
   await owner(c=>c.query(`update public.app_ledger_records set note='가상 메모' where id=$1`,[a5]));
   await assert.rejects(undo(r.id),/LEDGER_CLOSE_UNDO_CHANGED/);
   // 새 줄에 근거 줄이 뒤에 더해짐.
   const a6=await add(owner,WS_A,'가상 약속 6');r=await close(a6,'cancelled');
   await owner(c=>c.query(`insert into public.app_ledger_record_sources(workspace_id,record_id,source_id,locator) values($1,$2,$3,'뒤 근거')`,[WS_A,r.id,srcId]));
   await assert.rejects(undo(r.id),/LEDGER_CLOSE_UNDO_CHANGED/);
   // 닫기로 만든 줄이 아닌 것(AI 연결 고치기로 생긴 대체)은 되돌리지 않음.
   const a7=await add(owner,WS_A,'가상 약속 7');
   const v=(await one(`select to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') v,ledger_id from public.app_ledger_records where id=$1`,[a7]));
   const m=(await call('private.app_mcp_w_ledger_supersede($1)',[JSON.stringify({ledger_id:v.ledger_id,base_version:v.v,reason:'가상 이유',commitment_status:'fulfilled'})])).result;
   await assert.rejects(undo(m.id),/LEDGER_CLOSE_UNDO_CHANGED/);
   // 대체 없는 줄.
   await assert.rejects(undo(a3),/LEDGER_CLOSE_UNDO_CHANGED/);
  });

  await t.test('거절: 남의 작업공간·비로그인·약속 아님·기다림 아님·정해진 값 밖',async()=>{
   const fp=await finger();
   await assert.rejects(close(b1,'fulfilled'),/LEDGER_CLOSE_NOT_FOUND/);
   const a8=await add(owner,WS_A,'가상 약속 8');
   await assert.rejects(close(a8,'fulfilled',stranger),/LEDGER_CLOSE_NOT_FOUND/);
   await assert.rejects(close(a8,'fulfilled',anon),/permission denied/);
   await assert.rejects(close(e1,'fulfilled'),/LEDGER_CLOSE_CHANGED/);
   await assert.rejects(close(a3,'cancelled'),/LEDGER_CLOSE_CHANGED/);
   for(const to of ['waiting','broken','',null])await assert.rejects(close(a8,to),/LEDGER_CLOSE_BAD_INPUT/);
   await assert.rejects(close(null,'fulfilled'),/LEDGER_CLOSE_BAD_INPUT/);
   assert.equal((await rec(b1)).validity,'current');assert.equal((await rec(a8)).validity,'current');
   // 남이 내 닫기를 되돌리지 못함, 비로그인도.
   const r=await close(a8,'fulfilled');
   await assert.rejects(undo(r.id,stranger),/LEDGER_CLOSE_NOT_FOUND/);
   await assert.rejects(undo(r.id,anon),/permission denied/);
   assert.equal((await rec(a8)).validity,'superseded');
   assert.notEqual(await finger(),fp);
  });

  await t.test('rollback 파일: 새 함수 둘과 기록 1행만 지우고, 닫은 기록은 그대로, 다시 적용 가능',async()=>{
   const fp=await finger();
   await pool.query(docs.rollback);
   assert.equal((await one("select to_regprocedure('public.app_ledger_commitment_close(uuid,text)') a, to_regprocedure('public.app_ledger_commitment_close_undo(uuid)') b")).a,null);
   assert.equal((await one("select count(*)::int n from supabase_migrations.schema_migrations where version='20261221193000'")).n,0);
   assert.equal(await finger(),fp);
   await allYes(docs.precheck);
   const ap=await run('apply','9974');assert.equal(ap.ok,true,ap.summary);
   await allYes(docs.postcheck);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

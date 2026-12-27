// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up names).
// 이슈 4931(규칙 docs/rules/ledger.md): 20270101040000_ledger_records_update_narrow — 원장 기록 표에서 쓰지 않는 직접 수정 권한(칸 19개)을 거둔다.
// - 파일: 확장 규칙 통과(REVOKE 하나뿐·DEFINER 없음·넓히는 것 없음), dry-run은 아무것도 안 바꿈, apply·사후 확인 예, 두 번째 apply 거절.
// - 쓰는 길 그대로: 새 기록 넣기, [지킴]·[2주 뒤에 다시]와 되돌리기, AI 연결로 고치기(대체됨 + 새 기록), 자동 기록의 확인필요와 되돌리기, 주제 채우기.
// - 거둔 칸 19개는 주인이 직접 고치려 해도 거절(42501), 남긴 칸 넷은 주인만.
// - 남의 작업공간: 읽기 0줄·고치기 0줄·넣기 거절·함수 거절, 비로그인 거절.
// - rollback 파일: 권한을 처음 모양으로 돌리고 기록 1행만 지움, 다시 적용 가능.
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
const STEM='20270101040000_ledger_records_update_narrow';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const MIG='supabase/migrations/';
const FEATURES="'calls','telegram','gdrive_photos','files','dev_inbox','family','ai_no_cap','arsenal','outside','ppwu_forms','nojo_words','blog','photo_content','mcp_write','brief_plus','photo_people','bargaining','tg_send'";
const PREFIX={event:'EVT',change:'CHG',decision:'DEC',evidence:'EVD',commitment:'COM',source:'SRC',organization:'ORG',topic:'TOP'};
const cut=(src,name)=>{const m=src.match(new RegExp('create (?:or replace )?function '+name.replace('.','\\.')+'\\([\\s\\S]*?\\n\\$\\$;\\n'));assert.ok(m,name);return m[0];};

test('원장 기록 직접 수정 권한 줄이기 DB: 파일, 쓰는 길 그대로, 거둔 칸 거절, 남의 작업공간 거절, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ledger-narrow-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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

  // 지금 운영에 있는 닫기 함수까지 넣고, 전체 기능(full_app)을 주인 A에게만 켠다. WS_B는 기능 없는 주인.
  await pool.query(await read(MIG+'20261221193000_ledger_commitment_close.sql'));
  await pool.query(`alter table public.app_operator_features drop constraint app_operator_features_feature_check;
   ${cut(await read(MIG+'20261029090000_operator_features.sql'),'public.app_my_features')}
   revoke all on function public.app_my_features() from public,anon,authenticated,service_role;grant execute on function public.app_my_features() to authenticated;
   insert into public.app_operator_features values ('${WS_A}','full_app');`);
  // 지금 main의 원장 함수 판까지 올린다(확인필요 보호·약속 이력·2주 뒤에 다시).
  for(const f of ['20261229030000_ledger_needs_check_user_keep','20261229070000_ledger_promise_history'])await pool.query(await read(MIG+f+'.sql'));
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
  const rec=id=>one('select * from public.app_ledger_records where id=$1',[id]);
  const finger=async()=>(await one(`select md5(coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_records x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_record_sources x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_links x),'')) h`)).h;
  const updCols=async()=>(await one(`select coalesce(string_agg(attname::text,',' order by attname::text collate "C"),'') c from pg_attribute
    where attrelid='public.app_ledger_records'::regclass and attnum>0 and not attisdropped and has_column_privilege('authenticated',attrelid,attnum,'update')`)).c;
  for(const [ws,who] of [[WS_A,owner],[WS_B,stranger]])
   await who(c=>c.query(`insert into public.app_ledger_id_counters(workspace_id,scope,prefix) select $1,k,v from jsonb_each_text($2::jsonb) e(k,v)`,[ws,JSON.stringify(PREFIX)]));
  const add=(title,o={},who=owner,ws=WS_A)=>who(c=>c.query(`insert into public.app_ledger_records(workspace_id,kind,title,summary,counterparty,commitment_status,follow_up_on,validity)
    values($1,'commitment',$2,'가상 요지','가상회사','waiting',$3,$4) returning id,ledger_id`,[ws,title,o.due||'2026-10-03',o.validity||'current'])).then(r=>r.rows[0]);
  // 거둔 칸마다 '같은 값으로 다시 적기'(값은 바뀌지 않음 — 권한만 본다).
  const DROPPED=['title','summary','scope','sensitivity','importance','confidence','verification','date_start','date_end','date_precision','date_note',
   'event_status','decision_type','decision_reason','evidence_type','counterparty','commitment_status','follow_up_on','note'];
  const KEPT=['supersede_reason','superseded_by','topic_id','validity'];
  const touch=(col,id,who=owner)=>who(c=>c.query(`update public.app_ledger_records set ${col}=${col} where id=$1`,[id]));
  const flag=async(ids,who=owner,ws=WS_A)=>{
   await pool.query("update public.app_ledger_auto_runs set started_at=started_at-interval '1 day' where status<>'running'");
   const {run_id}=await call('public.app_auto_ledger_begin($1)',[ws],who);
   return call('public.app_auto_ledger_record($1,$2)',[run_id,JSON.stringify({sources:[],items:[],needs_check:ids.map(record=>({record})),excluded:0,tokens_in:1,tokens_out:1})],who);};

  await t.test('파일: 확장 규칙 통과, REVOKE 하나뿐, DEFINER 없음, 3줄 요약, 넓히는 것 없음',()=>{
   for(const k of ['precheck','postcheck','snapshot'])assert.equal(checkSQL(docs[k]).baselineNull,false);
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:STEM.slice(0,14),runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,0);}
   assert.match(toDryRun(mig),/rollback;\s*$/);
   const l=docs.summary.trim().split('\n');assert.equal(l.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(l[i].startsWith(p)));
   const code=mig.replace(/--.*$/gm,'').replace(/insert into supabase_migrations\.schema_migrations[\s\S]*$/,'');
   assert.doesNotMatch(code,/^\s*(?:grant|create|alter|drop|update|delete|truncate)\b|security definer|disable row level security|rtw_/im);
   const revokes=code.match(/\brevoke\b[^;]*;/gi);assert.equal(revokes.length,1);
   const m=revokes[0].match(/^revoke update \(([^)]*)\)\s+on table public\.app_ledger_records from authenticated;$/i);assert.ok(m,'revoke shape');
   assert.deepEqual(m[1].split(',').map(x=>x.trim()).sort(),[...DROPPED].sort());
   // rollback은 같은 칸 19개만, authenticated에만 다시 준다.
   const back=docs.rollback.replace(/--.*$/gm,'').match(/\bgrant\b[^;]*;/gi);assert.equal(back.length,1);
   const g=back[0].match(/^grant update \(([^)]*)\)\s+on table public\.app_ledger_records to authenticated;$/i);assert.ok(g,'grant shape');
   assert.deepEqual(g[1].split(',').map(x=>x.trim()).sort(),[...DROPPED].sort());
   assert.doesNotMatch(docs.rollback.replace(/--.*$/gm,''),/cascade|truncate|drop |\bto (?:anon|public|service_role)\b/i);
  });

  const first=await add('가상 약속 처음');
  await t.test('고치기 전: 주인은 쓰지 않는 칸도 직접 고칠 수 있다(권한 23칸)',async()=>{
   assert.equal((await updCols()).split(',').length,23);
   for(const col of DROPPED)assert.equal((await touch(col,first.id)).rowCount,1,col);
  });

  let snap;
  await t.test('사전 확인 예, dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 예, 두 번째 apply 거절',async()=>{
   snap=(await pool.query(docs.snapshot)).rows;
   const before=await finger(),pre=await allYes(docs.precheck);
   const dry=await run('dry-run','9961');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(docs.snapshot)).rows,snap);assert.equal(await finger(),before,'dry-run changes nothing');
   const ap=await run('apply','9962');assert.equal(ap.ok,true,ap.summary);
   const post=await allYes(docs.postcheck);
   for(const k of ['ledger records policies','ledger records policies hash','ledger records triggers','insert columns hash','other ledger tables column grants hash'])assert.equal(post[k],pre[k],k);
   assert.equal(await finger(),before,'apply changes no rows');
   assert.equal(await updCols(),KEPT.join(','));
   assert.equal((await run('apply','9963')).ok,false,'second apply must stop');
  });

  await t.test('거둔 칸 19개는 주인도 직접 고칠 수 없다(42501), 값은 그대로',async()=>{
   const before=await rec(first.id);
   for(const col of DROPPED)await assert.rejects(touch(col,first.id),{code:'42501'},col);
   await assert.rejects(owner(c=>c.query("update public.app_ledger_records set title='바로 고침' where id=$1",[first.id])),{code:'42501'});
   // 남긴 칸과 거둔 칸을 한 문장에 섞어도 거절.
   await assert.rejects(owner(c=>c.query("update public.app_ledger_records set validity='retired',note='섞어 고침' where id=$1",[first.id])),{code:'42501'});
   // 만든 뒤 못 바꾸는 칸은 전과 같이 거절.
   for(const col of ['ledger_id','workspace_id','kind','import_id','created_at','updated_at','follow_up_basis','event_turn'])await assert.rejects(touch(col,first.id),{code:'42501'},col);
   assert.deepEqual(await rec(first.id),before);
  });

  await t.test('쓰는 길 그대로: 새 기록, [지킴]·[2주 뒤에 다시]와 되돌리기, 고친 때는 DB가 적음',async()=>{
   const a=await add('가상 약속 지킴');
   const done=await close(a.id,'fulfilled');assert.equal(done.status,'fulfilled');
   let old=await rec(a.id);assert.deepEqual([old.validity,old.superseded_by,old.title,old.commitment_status],['superseded',done.id,'가상 약속 지킴','waiting']);
   assert.ok(old.updated_at>old.created_at,'updated_at is written by the trigger');
   await undo(done.id);
   old=await rec(a.id);assert.deepEqual([old.validity,old.superseded_by],['current',null]);assert.equal((await rec(done.id)).validity,'retired');
   const later=await close(a.id,'later');assert.equal((await rec(a.id)).superseded_by,later.id);assert.equal((await rec(later.id)).commitment_status,'waiting');
   await undo(later.id);assert.equal((await rec(a.id)).validity,'current');
   // 바뀐 줄은 감사 기록에 남는다(트리거 그대로).
   assert.ok((await one("select count(*)::int n from public.app_ledger_audit where target_table='records' and target_id=$1 and event='row_update'",[a.id])).n>=4);
  });

  await t.test('쓰는 길 그대로: AI 연결로 고치기(대체됨 + 새 기록), 자동 기록의 확인필요와 되돌리기, 주제 채우기',async()=>{
   const a=await add('가상 약속 연결로 고침');
   const v=await one(`select to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') v from public.app_ledger_records where id=$1`,[a.id]);
   const b=(await call('private.app_mcp_w_ledger_supersede($1)',[JSON.stringify({ledger_id:a.ledger_id,base_version:v.v,reason:'가상 이유',follow_up_on:'2027-02-01'})])).result.id;
   assert.deepEqual([(await rec(a.id)).validity,(await rec(a.id)).superseded_by,(await rec(a.id)).supersede_reason],['superseded',b,'가상 이유']);
   const c=await add('가상 약속 자동 표시');
   const r=await flag([c.ledger_id]);assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.needs_check,1);assert.equal((await rec(c.id)).validity,'needs_check');
   const back=await call('public.app_auto_ledger_undo($1)',[r.run_id]);assert.equal(back.status,'undone',JSON.stringify(back));assert.equal(back.needs_check_restored,1);assert.equal((await rec(c.id)).validity,'current');
   // 주제 채우기(자동 정리가 쓰는 칸): 주인의 주제만 붙는다.
   const topic=(await owner(q=>q.query("insert into public.app_ledger_topics(workspace_id,name) values($1,'가상 주제') returning id",[WS_A]))).rows[0].id;
   assert.equal((await owner(q=>q.query('update public.app_ledger_records set topic_id=$2 where id=$1 and topic_id is null',[c.id,topic]))).rowCount,1);
   assert.equal((await rec(c.id)).topic_id,topic);
  });

  await t.test('남의 작업공간은 여전히 안 된다: 읽기·고치기 0줄, 넣기·함수 거절, 비로그인 거절',async()=>{
   const mine=await add('가상 약속 주인 것'),theirs=await add('가상 약속 남의 것',{},stranger,WS_B),before=await rec(mine.id);
   assert.equal((await stranger(c=>c.query('select id from public.app_ledger_records where id=$1',[mine.id]))).rowCount,0);
   for(const [col,val] of [['validity',"'retired'"],['topic_id','null'],['supersede_reason',"'남이 고침'"]])
    assert.equal((await stranger(c=>c.query(`update public.app_ledger_records set ${col}=${val} where id=$1`,[mine.id]))).rowCount,0,col);
   // 남의 기록을 내 기록으로 '대체됨' 처리하려 해도 0줄, 내 기록이 남의 기록을 가리키게도 못 한다(같은 작업공간 묶음 키).
   assert.equal((await stranger(c=>c.query("update public.app_ledger_records set validity='superseded',superseded_by=$2 where id=$1",[mine.id,theirs.id]))).rowCount,0);
   await assert.rejects(stranger(c=>c.query("update public.app_ledger_records set validity='superseded',superseded_by=$2 where id=$1",[theirs.id,mine.id])),{code:'23503'});
   await assert.rejects(stranger(c=>c.query("update public.app_ledger_records set title='남이 고침' where id=$1",[mine.id])),{code:'42501'});
   await assert.rejects(add('가상 약속 남의 곳에 넣기',{},stranger,WS_A),{code:'42501'});
   assert.equal((await stranger(c=>c.query('delete from public.app_ledger_records where id=$1',[mine.id]))).rowCount,0);
   await assert.rejects(close(mine.id,'fulfilled',stranger),/LEDGER_CLOSE_NOT_FOUND|LEDGER_CLOSE_NOT_ALLOWED/);
   for(const sql of ['select id from public.app_ledger_records limit 1',"update public.app_ledger_records set validity='retired'","delete from public.app_ledger_records"])
    await assert.rejects(anon(c=>c.query(sql)),{code:'42501'},sql);
   await assert.rejects(as('service_role','',c=>c.query("update public.app_ledger_records set validity='retired'")),{code:'42501'});
   assert.deepEqual(await rec(mine.id),before);
   // 남도 자기 것은 전처럼 된다.
   assert.equal((await close(theirs.id,'fulfilled',stranger)).status,'fulfilled');
  });

  await t.test('rollback은 권한을 처음 모양으로 돌리고 기록 1행만 지움, 다시 적용 가능',async()=>{
   const fp=await finger();
   await pool.query(docs.rollback);assert.deepEqual((await pool.query(docs.snapshot)).rows,snap);assert.equal(await finger(),fp);
   assert.equal((await updCols()).split(',').length,23);assert.equal((await touch('note',first.id)).rowCount,1);
   await allYes(docs.precheck);const ap=await run('apply','9964');assert.equal(ap.ok,true,ap.summary);await allYes(docs.postcheck);
   await assert.rejects(touch('note',first.id),{code:'42501'});
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

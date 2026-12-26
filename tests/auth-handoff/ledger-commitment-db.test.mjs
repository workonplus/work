// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (09xx ids, made-up names).
// LEDGER 1단계(요청 #4696, 설계 docs/design/ledger-commitment-auto.md 10·11절): 20261218110000_ledger_commitment_cols + 20261218110100_ledger_commitment_fns.
// - 두 파일 모두 확장 규칙 통과, dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 모두 예. 옛 Edge 묶음 모양도 그대로 통과.
// - 주인만: 남·비로그인은 실행·약속·할 일 줄·정리를 읽지도 바꾸지도 못한다.
// - 약속 고치기(대체됨 + 새 기록)·근거 줄 옮기기·확인일 + 14일·할 일 보낼 줄·한 번 정리와, 그 되돌리기(약속 하나·실행 하나·최근 것부터).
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
const COLS='20261218110000_ledger_commitment_cols',FNS='20261218110100_ledger_commitment_fns';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const MIG='supabase/migrations/';
const uid=n=>'36000000-0000-4000-8000-'+String(n).padStart(12,'0');
const FEATURES="'calls','telegram','gdrive_photos','files','dev_inbox','family','ai_no_cap','arsenal','outside','ppwu_forms','nojo_words','blog','photo_content','mcp_write','brief_plus','photo_people','bargaining','tg_send'";
const cut=(src,name)=>{const m=src.match(new RegExp('create (?:or replace )?function '+name.replace('.','\\.')+'\\([\\s\\S]*?\\n\\$\\$;\\n'));assert.ok(m,name);return m[0];};

test('LEDGER stage 1 DB: plan, dry-run, apply, owner only, follow-up date, replace/undo, outbox, tidy, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ledger-commit-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query('create role supabase_read_only_user login bypassrls; grant pg_read_all_data to supabase_read_only_user; grant authenticated to postgres;');
  for(const f of ['20261021082000_ledger_schema','20261021150000_ledger_import','20261021190000_ledger_candidates','20261021234000_ledger_candidate_undo','20261024120000_ledger_auto_record','20261024200000_ledger_fix_add'])
   await pool.query(await read(MIG+f+'.sql'));
  // 20261025110000이 기대하는 프로필 표(정책 두 개)와 허용 표·AI 연결 쓰기 기록(운영 모양의 작은 사본).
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

  const docs={};for(const stem of [COLS,FNS])docs[stem]=Object.fromEntries(await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(async k=>[k.split('.')[0],await read('docs/'+stem+'.'+k)])));
  const mig={[COLS]:await read(MIG+COLS+'.sql'),[FNS]:await read(MIG+FNS+'.sql')};
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(stem,mode,id)=>runMigrationPlan(prepareMigration({mode,version:stem.slice(0,14),runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),anon=fn=>as('anon','',fn);
  const call=(sql,args,who=owner)=>who(c=>c.query('select '+sql+' r',args)).then(r=>r.rows[0].r);
  const allYes=async sql=>{const rows=await readOnly(sql);for(const r of rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);return Object.fromEntries(rows.map(r=>[r.item,r.value]));};
  const one=async(sql,args=[])=>(await pool.query(sql,args)).rows[0];
  const rec=lid=>one("select *,follow_up_on::text as follow_text from public.app_ledger_records where workspace_id=$1 and ledger_id=$2",[WS_A,lid]);
  const recId=id=>one("select *,follow_up_on::text as follow_text from public.app_ledger_records where id=$1",[id]);
  const lines=async id=>(await pool.query('select s.location,l.locator,l.said_on::text,l.said_by,l.said_where from public.app_ledger_record_sources l join public.app_ledger_sources s on s.id=l.source_id where l.record_id=$1 order by l.created_at,s.location',[id])).rows;
  // 서울 날짜(오늘 ± n일)는 DB 시계로 잡는다(밤 12시 근처에도 같게).
  const day=async n=>(await one("select ((now() at time zone 'Asia/Seoul')::date + $1::int)::text d",[n])).d;
  // 하위 시험마다 다시 센다: 한 번만 정하면 시험 도중 서울 자정을 넘긴 뒤 '오늘 + 14일' 같은 기대값이 하루 밀린다.
  const D={},setDays=async()=>{const today=await day(0);for(const n of [-60,-30,-5,-3,-2,-1,0,5,9,12,13,14,30])D[n]=new Date(Date.parse(today)+n*864e5).toISOString().slice(0,10);};
  await setDays();t.beforeEach(setDays);
  const T='2026-10-24T01:00:00Z',NOW=()=>new Date(Date.now()+60000).toISOString();
  const begin=(who=owner,ws=WS_A)=>call('public.app_auto_ledger_begin($1)',[ws],who);
  const src=(kind,n,date=D[-2])=>({kind,id:uid(n),title:'가상 원문 '+n,doc_type:kind==='call'?'call_transcript':'internal_doc',source_date:date});
  const go=async(items,extra={},who=owner)=>{
   const {run_id}=await begin();const seen=new Map();
   for(const i of [...items,...(extra.our_tasks||[])])if(i.source?.kind)seen.set(i.source.kind+i.source.id,{kind:i.source.kind,id:i.source.id,updated_at:NOW()});
   const r=await call('public.app_auto_ledger_record($1,$2)',[run_id,JSON.stringify({sources:[...seen.values()],items,needs_check:[],excluded:0,tokens_in:1,tokens_out:1,...extra})],who);
   return r;};
  // 하루 횟수(16회·10회)가 시험을 막지 않게, 지난 실행의 시작 시각만 하루 앞으로 옮긴다(약속 하루 10건은 변화 기록 시각으로 세므로 그대로).
  const freshDay=()=>pool.query("update public.app_ledger_auto_runs set started_at=started_at-interval '1 day' where status<>'running'");
  const commit=(over={})=>({op:'new',kind:'commitment',title:over.title,sensitivity:'S1',dedup_key:'k:'+over.title,record:{summary:'가상 요지',counterparty:'가상회사',...over.record},source:over.source||src('work',1),...(over.more||{})});
  const made=async title=>recId((await one("select id from public.app_ledger_records where workspace_id=$1 and title=$2 and validity<>'superseded' order by created_at desc limit 1",[WS_A,title])).id);
  const undo=(id,who=owner)=>call('public.app_auto_ledger_undo($1)',[id],who);
  const undoChange=(id,who=owner)=>call('public.app_auto_ledger_undo_change($1)',[id],who);
  // 앱 표 줄 전체(원장·변화 기록·할 일 줄)의 지문: '아무것도 안 바뀜'을 이것으로 본다.
  const finger=async()=>(await one(`select md5(coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_records x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_record_sources x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_links x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_record_changes x),'')) h`)).h;

  await call('public.app_import_ledger_apply($1,$2,false)',[WS_A,JSON.stringify({format:'kptu-ledger-import',version:1,kind:'sheet',label:'가상 원장',sha256:'3'.repeat(64),
   id_prefixes:{event:'EVT',change:'CHG',decision:'DEC',evidence:'EVD',commitment:'COM',source:'SRC',organization:'ORG',topic:'TOP'},
   topics:[{ledger_id:'TOP-0901',name:'가상 주제'}],organizations:[{ledger_id:'ORG-0901',name:'가 지부'},{ledger_id:'ORG-0902',name:'나 지부'}],sources:[{ledger_id:'SRC-0901',title:'가상 공문',doc_type:'official_letter'}],
   records:[{kind:'event',ledger_id:'EVT-0901',title:'가상 기존 사건',event_status:'tracking'}]})]);
  await pool.query("update public.app_ledger_imports set status='confirmed',decided_at=now() where status='applied'");

  const supersede=async(lid,args)=>call('private.app_mcp_w_ledger_supersede($1)',[JSON.stringify({ledger_id:lid,base_version:(await one('select to_char(updated_at at time zone \'UTC\',\'YYYY-MM-DD"T"HH24:MI:SS.US"Z"\') v from public.app_ledger_records where workspace_id=$1 and ledger_id=$2',[WS_A,lid])).v,reason:'가상 이유',...args})]);
  let oldMcp;

  await t.test('before: no follow-up date, MCP supersede drops source lines, evidence items fail (what this change fixes)',async()=>{
   assert.equal((await go([commit({title:'앞 약속'})])).ok,true);
   const x=await made('앞 약속');assert.equal(x.follow_up_on,null);assert.equal((await lines(x.id).catch(()=>null)),null,'said_on column does not exist yet');
   oldMcp=(await supersede(x.ledger_id,{title:'앞 약속 고침'})).result;
   assert.equal((await one('select count(*)::int n from public.app_ledger_record_sources where record_id=$1',[oldMcp.id])).n,0,'old function loses the evidence');
   assert.equal((await go([{...commit({title:'앞 근거'}),kind:'evidence',record:{}}])).ok,false);
  });

  const base={[COLS]:(await pool.query(docs[COLS].snapshot)).rows};

  await t.test('files: expanded rules pass, rollback is SQL Editor only, 3-line summaries, invoker only, no wider access',()=>{
   for(const stem of [COLS,FNS]){
    for(const k of ['precheck','postcheck','snapshot'])assert.equal(checkSQL(docs[stem][k]).baselineNull,false);
    for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:stem.slice(0,14),runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,0);}
    assert.throws(()=>prepareMigration({mode:'rollback',version:stem.slice(0,14),runId:'1',root}));
    assert.match(toDryRun(mig[stem]),/rollback;\s*$/);
    const l=docs[stem].summary.trim().split('\n');assert.equal(l.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(l[i].startsWith(p)));
    const code=mig[stem].replace(/--.*$/gm,'');
    assert.doesNotMatch(code,/security definer|disable row level security|alter policy|drop policy|\bgrant [^;]*\bto (?:anon|public|service_role)\b|rtw_|insert into public\.app_operator_features/i);
   }
   assert.doesNotMatch(mig[FNS].replace(/--.*$/gm,''),/\bgrant [^;]*on table\b/i);
   assert.doesNotMatch(docs[COLS].rollback+docs[FNS].rollback,/cascade|truncate/i);
  });

  await t.test('precheck yes, dry-run leaves the snapshot and rows as they were, apply passes the postcheck, second apply refused',async()=>{
   const beforeRows=await finger();
   for(const stem of [COLS,FNS]){
    if(stem===FNS)base[FNS]=(await pool.query(docs[FNS].snapshot)).rows;
    const pre=await allYes(docs[stem].precheck);
    const dry=await run(stem,'dry-run','9981');assert.equal(dry.ok,true,dry.summary);
    assert.deepEqual((await pool.query(docs[stem].snapshot)).rows,base[stem]);
    const ap=await run(stem,'apply','9982');assert.equal(ap.ok,true,ap.summary);
    const post=await allYes(docs[stem].postcheck);
    for(const k of Object.keys(pre).filter(k=>k.endsWith('hash')&&k in post))assert.equal(post[k],pre[k],k);
    assert.equal((await run(stem,'apply','9983')).ok,false);
   }
   const now=await finger();assert.notEqual(now,beforeRows,'rows gain empty columns');
   assert.equal((await one('select count(*)::int n from public.app_ledger_records where follow_up_basis is not null or event_turn is not null')).n,0,'existing records untouched');
  });

  await t.test('a different function body or feature list in production stops the migration',async()=>{
   for(const [stem,code] of [[COLS,/LEDGER_COMMITMENT_COLS_PREREQUISITE_CHANGED/],[FNS,/LEDGER_COMMITMENT_FNS_PREREQUISITE_CHANGED/]]){
    const c=await pool.connect();try{await assert.rejects(c.query(mig[stem]),code);await c.query('rollback');}finally{c.release();}
   }
  });

  await t.test('old Edge batch shape still works; follow-up date: +14 days auto, stated kept, past start falls back to today, not for other kinds',async()=>{
   const r=await go([{op:'new',kind:'event',title:'옛 모양 사건',sensitivity:'S1',dedup_key:'o1',record:{summary:'요지',event_status:'tracking'},source:src('basket',2)},
    {op:'new',kind:'change',title:'옛 모양 변화',sensitivity:'S1',dedup_key:'o2',record:{},source:src('basket',2),belongs_to_item:1,links:[{target_organization:'ORG-0901',relation:'direct'}]},
    commit({title:'빈 기한',record:{date_start:D[-5]}}),commit({title:'말한 기한',record:{follow_up_on:D[5]}}),commit({title:'오래된 약속',record:{date_start:D[-60]}}),
    commit({title:'끝난 약속',record:{commitment_status:'fulfilled'}}),commit({title:'기간 약속',record:{date_start:D[-5],date_end:D[-1],date_precision:'range'}})]);
   assert.deepEqual([r.ok,r.records_new,r.changes_linked,r.sources_added],[true,7,1,0]);
   const pick=async t=>{const x=await made(t);return [x.follow_text,x.follow_up_basis];};
   assert.deepEqual(await pick('빈 기한'),[D[9],'auto']);
   assert.deepEqual(await pick('말한 기한'),[D[5],'stated']);
   assert.deepEqual(await pick('오래된 약속'),[D[14],'auto']);
   assert.deepEqual(await pick('끝난 약속'),[null,null]);
   assert.deepEqual(await pick('기간 약속'),[D[13],'auto']);
   assert.deepEqual(await pick('옛 모양 사건'),[null,null]);
   const add=await go([{op:'add_source',target:(await made('빈 기한')).ledger_id,source:src('meeting',3),locator:''}]);
   assert.equal(add.sources_added,1);
   const bad=await go([{op:'add_source',target:'COM-9999',source:src('meeting',3),locator:''}]);assert.deepEqual([bad.ok,bad.error],[false,'LEDGER_AUTO_BROKEN_REF']);
  });

  await t.test('one meeting = head + decision, commitment and evidence hung on it; said_* kept; same item twice = one record, two lines',async()=>{
   const said={said_on:D[-2],said_by:'가상 부장',said_where:'2차 협의',locator:'다음 주에 자료를 주겠다고 함'};
   const r=await go([{op:'new',kind:'event',title:'2차 협의',sensitivity:'S1',dedup_key:'h1',record:{event_turn:'settled',topic:'TOP-0901'},source:src('meeting',10)},
    {op:'new',kind:'decision',title:'가상 결정',sensitivity:'S1',dedup_key:'h2',record:{decision_reason:'가상 이유'},source:src('meeting',10),belongs_to_item:1},
    {op:'new',kind:'evidence',title:'시설 12곳 중 5곳',sensitivity:'S1',dedup_key:'h3',record:{evidence_type:'statistics'},source:src('meeting',10),belongs_to_item:1},
    {...commit({title:'자료 보내기',source:src('meeting',10)}),belongs_to_item:1,...said},
    {op:'add_source',target_item:4,source:src('work',11),locator:'자료 받기로 함',said_by:'010-1234-5678'},
    {op:'new',kind:'decision',title:'머리 없는 결정',sensitivity:'S1',dedup_key:'h4',record:{},source:src('meeting',10),belongs_to:'EVT-9999'}],{counts:{cut_items:2}});
   assert.deepEqual([r.ok,r.records_new,r.attached,r.sources_added],[true,5,3,1],JSON.stringify(r));
   const c=await made('자료 보내기'),l=await lines(c.id);
   assert.deepEqual(l.map(x=>[x.said_on,x.said_by,x.said_where,x.locator]),[[D[-2],'가상 부장','2차 협의',said.locator],[null,null,null,'자료 받기로 함']],'phone number never stored');
   const head=await made('2차 협의');assert.equal(head.event_turn,'settled');assert.ok(head.topic_id);
   assert.equal((await one("select count(*)::int n from public.app_ledger_links where target_record_id=$1 and relation='belongs_to'",[head.id])).n,3);
   const counts=(await one('select counts from public.app_ledger_auto_runs where id=$1',[r.run_id])).counts;assert.equal(counts.cut_items,2);assert.equal(counts.unlinked,1);
   assert.equal((await go([],{counts:{note:'글'}})).ok,false,'run counts hold numbers only');
   // 같은 머리가 다시 와도(열쇠가 같음) 뒤 항목은 이미 있는 머리에 매달린다.
   const again=await go([{op:'new',kind:'event',title:'2차 협의',sensitivity:'S1',dedup_key:'h1',record:{},source:src('meeting',10)},
    {op:'new',kind:'decision',title:'나중 결정',sensitivity:'S1',dedup_key:'h5',record:{},source:src('meeting',10),belongs_to_item:1}]);
   assert.deepEqual([again.ok,again.records_new,again.attached],[true,1,1]);
  });

  const replace=(target,effect,n,set,over={})=>({op:'replace',target,effect,...(set?{set}:{}),source:src(over.kind||'work',n,over.date||D[-1]),locator:over.locator??'미루기로 했다고 함',...(over.more||{})});
  let changedRun,changedNew,changedOld;
  await t.test('replace: old becomes 대체됨, the new one keeps lines and links; fulfilled and cancelled the same way',async()=>{
   await freshDay();
   const old=await made('자료 보내기');
   const r=await go([replace(old.ledger_id,'changed',20,{follow_up_on:D[30]},{more:{said_by:'가상 과장'}})]);
   assert.deepEqual([r.ok,r.replaced,r.held],[true,1,0],JSON.stringify(r));
   const o=await recId(old.id),n=await recId(o.superseded_by);changedRun=r.run_id;changedNew=n;changedOld=o;
   assert.deepEqual([o.validity,o.title,n.validity,n.title,n.follow_text,n.follow_up_basis,n.commitment_status,n.counterparty],['superseded','자료 보내기','current','자료 보내기',D[30],'stated','waiting','가상회사']);
   assert.equal((await lines(n.id)).length,3,'two old lines copied + the new one');assert.equal((await lines(o.id)).length,2,'old lines stay');
   assert.equal((await one("select count(*)::int n from public.app_ledger_links where record_id=$1 and relation='belongs_to'",[n.id])).n,1);
   const a=await made('빈 기한'),b=await made('말한 기한'),c=await made('기간 약속');
   const r2=await go([replace(a.ledger_id,'fulfilled',21),replace(b.ledger_id,'cancelled',21),replace(c.ledger_id,'changed',22,{follow_up_on:''},{kind:'call',date:D[0]})]);
   assert.equal(r2.replaced,3,JSON.stringify(r2));
   assert.equal((await made('빈 기한')).commitment_status,'fulfilled');assert.equal((await made('말한 기한')).commitment_status,'cancelled');
   const c2=await made('기간 약속');assert.deepEqual([c2.follow_text,c2.follow_up_basis,c2.validity],[D[14],'auto','needs_check'],'postponed without a date = text day + 14; a phone call stays 확인필요');
  });

  await t.test('replace is held back (evidence only) when the text is older, has no quote, is a calendar entry, changes nothing, or the user edited later',async()=>{
   await go([commit({title:'지킬 약속',record:{follow_up_on:D[5]},source:src('work',30,D[-2])})]);
   const x=await made('지킬 약속');
   for(const [label,item] of [['older',replace(x.ledger_id,'fulfilled',31,null,{date:D[-5]})],['no quote',replace(x.ledger_id,'fulfilled',32,null,{locator:''})],
     ['calendar',replace(x.ledger_id,'cancelled',33,null,{kind:'calendar_ref'})],['same date',replace(x.ledger_id,'changed',34,{follow_up_on:D[5]})]]){
    const r=await go([item]);assert.deepEqual([r.ok,r.replaced,r.held,r.sources_added],[true,0,1,1],label);
   }
   assert.equal((await recId(x.id)).updated_at.getTime(),x.updated_at.getTime(),'the commitment itself is untouched');
   // 한 실행에서 같은 약속 두 번: 한 번만 바뀌고 둘째는 새 기록의 근거로. 없는 대상·약속 아닌 대상은 건너뛰고 실행은 계속.
   const r=await go([replace(x.ledger_id,'changed',35,{follow_up_on:D[12]}),replace(x.ledger_id,'fulfilled',36),replace('COM-9999','fulfilled',35),replace('EVT-0901','fulfilled',35)]);
   assert.deepEqual([r.ok,r.replaced,r.held,r.skipped],[true,1,1,2],JSON.stringify(r));
   assert.equal((await made('지킬 약속')).commitment_status,'waiting');
   // 사용자가 Claude로 고친 뒤: 그 전에 쓴 글은 못 바꾸고, 뒤에 쓴 글은 바꾼다.
   const u=(await supersede((await made('지킬 약속')).ledger_id,{title:'사용자가 고친 약속'})).result;
   const {run_id}=await begin();const S=src('work',37,D[0]);
   const batch=w=>JSON.stringify({sources:[{kind:S.kind,id:S.id,updated_at:NOW(),...(w?{written_at:w}:{})}],items:[{...replace(u.ledger_id,'fulfilled',37),source:S}],needs_check:[]});
   assert.equal((await call('public.app_auto_ledger_record($1,$2)',[run_id,batch(T)])).held,1,'an old text edited today is still an old text');
   const r3=(await begin()).run_id;assert.equal((await call('public.app_auto_ledger_record($1,$2)',[r3,batch(null)])).replaced,1);
   const shape=await go([replace(x.ledger_id,'broken',35)]);assert.deepEqual([shape.ok,shape.error],[false,'LEDGER_AUTO_BAD_ITEM'],'the AI may not call a promise broken');
  });

  await t.test('limits: 5 per run, 10 per Seoul day, the rest only add evidence',async()=>{
   await freshDay();
   const done=(await one("select count(*)::int n from public.app_ledger_record_changes where action='replaced' and route='auto' and detail ? 'effect' and created_at>=((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul'")).n; // 상한과 같은 '서울 하루' 몫만
   assert.ok(done<9);
   const names=Array.from({length:12},(_,i)=>'상한 '+i);await go(names.map(title=>commit({title,record:{follow_up_on:D[5]}})));
   const ids=[];for(const n of names)ids.push((await made(n)).ledger_id);
   const r1=await go(ids.slice(0,6).map((l,i)=>replace(l,'fulfilled',40+i)));
   const first=Math.min(5,10-done);assert.deepEqual([r1.replaced,r1.held],[first,6-first]);
   const r2=await go(ids.slice(6).map((l,i)=>replace(l,'fulfilled',50+i)));assert.equal(r1.replaced+r2.replaced+done,10);assert.equal(r2.held,6-r2.replaced);
   await pool.query("update public.app_ledger_record_changes set created_at=created_at-interval '2 days'");await pool.query("update public.app_ledger_auto_runs set finished_at=finished_at-interval '2 days',started_at=started_at-interval '2 days'");await pool.query("update public.app_ledger_audit set created_at=created_at-interval '2 days'");await pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 days'");
  });

  await t.test('undo one change: new one retired, old one back, strangers refused, not twice; a later change blocks it',async()=>{
   await assert.rejects(undoChange(changedNew.id,stranger),/LEDGER_AUTO_UNDO_NOT_FOUND/);
   await assert.rejects(undoChange(changedNew.id,anon),{code:'42501'});
   const r=await undoChange(changedNew.id);assert.deepEqual(r,{ok:true,restored:changedOld.ledger_id,retired:changedNew.ledger_id});
   const o=await recId(changedOld.id);assert.deepEqual([o.validity,o.superseded_by,o.supersede_reason,o.commitment_status],['current',null,null,'waiting']);
   assert.equal((await recId(changedNew.id)).validity,'retired');
   await assert.rejects(undoChange(changedNew.id),/LEDGER_AUTO_UNDO_CHANGED/);
   await assert.rejects(undoChange(changedOld.id),/LEDGER_AUTO_UNDO_NOT_FOUND/);
   // 실행째 되돌려도 이미 푼 짝은 그대로 두고 끝난다.
   assert.equal((await undo(changedRun)).status,'undone');assert.equal((await recId(changedOld.id)).validity,'current');
   await go([commit({title:'두 번 바뀐 약속',record:{follow_up_on:D[5]}})]);const a=await made('두 번 바뀐 약속');
   const r1=await go([replace(a.ledger_id,'changed',60,{follow_up_on:D[9]})]);const b=await made('두 번 바뀐 약속');
   const r2=await go([replace(b.ledger_id,'fulfilled',61,null,{date:D[0]})]);const c=await made('두 번 바뀐 약속');
   assert.deepEqual([r1.replaced,r2.replaced],[1,1]);
   await assert.rejects(undoChange(b.id),/LEDGER_AUTO_UNDO_CHANGED/);await assert.rejects(undo(r1.run_id),/LEDGER_AUTO_UNDO_CHANGED/);
   // 실행 하나 되돌리기: 최근 것부터 차례로.
   const u2=await undo(r2.run_id);assert.deepEqual([u2.records_retired,u2.records_restored],[1,1]);assert.equal((await recId(b.id)).validity,'current');
   const u1=await undo(r1.run_id);assert.deepEqual([u1.records_retired,u1.records_restored],[1,1]);
   assert.deepEqual([(await recId(a.id)).validity,(await recId(b.id)).validity,(await recId(c.id)).validity],['current','retired','retired']);
   await assert.rejects(undo(r1.run_id),/LEDGER_AUTO_UNDO_NOT_DONE/);await assert.rejects(undo(r1.run_id,stranger),/LEDGER_AUTO_UNDO_NOT_FOUND/);
   // 되돌린 약속은 사용자의 뜻이므로, 그 전에 쓴 글이 다시 바꾸지 못한다.
   const {run_id}=await begin();const S=src('work',62,D[0]);
   const held=await call('public.app_auto_ledger_record($1,$2)',[run_id,JSON.stringify({sources:[{kind:S.kind,id:S.id,updated_at:T}],items:[{...replace(a.ledger_id,'fulfilled',62),source:S}]})]);
   assert.deepEqual([held.replaced,held.held],[0,1]);
  });

  await t.test('MCP supersede now carries source lines and the date basis',async()=>{
   await go([{...commit({title:'근거 있는 약속'}),said_by:'가상 부장',said_where:'1차 협의',locator:'하겠다고 함'}]);
   const x=await made('근거 있는 약속');assert.equal(x.follow_up_basis,'auto');
   const n=(await supersede(x.ledger_id,{summary:'고친 요지'})).result;
   assert.deepEqual(await lines(n.id),await lines(x.id));assert.equal((await recId(n.id)).follow_up_basis,'auto');
   const m=(await supersede(n.ledger_id,{follow_up_on:D[30]})).result;assert.equal((await recId(m.id)).follow_up_basis,'stated');assert.equal((await lines(m.id)).length,1);
  });

  await t.test('our own promises go to the outbox: user-written texts only, once per text and title, 5 a day, undo cancels what was not sent',async()=>{
   await freshDay();
   const task=(n,title,kind='work',over={})=>({title,counterparty:'가상회사',due_on:D[5],quote:'우리가 자료를 보내기로 함',source:{kind,id:uid(n)},...over});
   const r=await go([],{our_tasks:[task(70,'자료 보내 주기'),task(70,'자료  보내 주기'),task(71,'통화에서 나온 일','call'),task(72,'일정에서 나온 일','calendar_ref'),task(73,'전화 010-1234-5678')]});
   assert.deepEqual([r.ok,r.tasks,r.tasks_dropped,r.skipped],[true,1,3,1],JSON.stringify(r));
   const row=await one('select * from public.app_ledger_task_outbox where workspace_id=$1',[WS_A]);assert.deepEqual([row.status,row.title,row.source_kind],['pending','자료 보내 주기','work']);
   const more=await go([],{our_tasks:[1,2,3,4,5,6].map(i=>task(74,'할 일 '+i,'note'))});assert.deepEqual([more.tasks,more.tasks_dropped],[4,2]);
   // 주인은 보냄 표시만, 남은 아무것도. 지우기는 아무도 못 한다.
   await owner(c=>c.query("update public.app_ledger_task_outbox set status='sent',google_task_id='g1',done_at=now() where id=$1",[row.id]));
   assert.equal((await stranger(c=>c.query('select count(*)::int n from public.app_ledger_task_outbox'))).rows[0].n,0);
   assert.equal((await stranger(c=>c.query("update public.app_ledger_task_outbox set status='cancelled',done_at=now()"))).rowCount,0);
   await assert.rejects(stranger(c=>c.query("insert into public.app_ledger_task_outbox(workspace_id,run_id,source_kind,source_id,title,title_key,quote) values($1,$2,'work',$3,'x','x','x')",[WS_A,r.run_id,uid(1)])),{code:'42501'});
   for(const who of [owner,stranger])await assert.rejects(who(c=>c.query('delete from public.app_ledger_task_outbox')),{code:'42501'});
   await assert.rejects(anon(c=>c.query('select 1 from public.app_ledger_task_outbox')),{code:'42501'});
   await assert.rejects(owner(c=>c.query("update public.app_ledger_task_outbox set title='y'")),{code:'42501'});
   assert.equal((await undo(more.run_id)).tasks_cancelled,4);assert.equal((await undo(r.run_id)).tasks_cancelled,0,'a sent task is not touched');
   await pool.query("update public.app_ledger_task_outbox set created_at=created_at-interval '1 day'");
   const back=await go([],{our_tasks:[task(74,'할 일 1','note'),task(70,'자료 보내 주기')]});assert.equal(back.tasks,0,'cancelled or sent never comes back');
  });

  const tidyBegin=(dry,who=owner,ws=WS_A)=>call('public.app_ledger_tidy_begin($1,$2)',[ws,dry],who);
  const tidy=async(dry,records,items)=>{const b=await tidyBegin(dry);return call('public.app_ledger_tidy($1,$2)',[b.run_id,JSON.stringify({records,items,tokens_in:5,tokens_out:5})]);};
  const feature=(f,on=true)=>pool.query(on?'insert into public.app_operator_features(workspace_id,feature) values($1,$2)':'delete from public.app_operator_features where workspace_id=$1 and feature=$2',[WS_A,f]);
  const live=async title=>(await made(title)).ledger_id;
  let items,seen;
  await t.test('tidy: off by default, numbers-only mode changes nothing, then classify/retire/merge/fold/attach/to_task with the guards',async()=>{
   await freshDay();
   await assert.rejects(tidyBegin(true),/LEDGER_TIDY_OFF/);
   await assert.rejects(tidyBegin(true,stranger),/LEDGER_AUTO_NOT_OWNER/);await assert.rejects(tidyBegin(true,anon),{code:'42501'});
   const ev=(title,n,kind='event')=>({op:'new',kind,title,sensitivity:'S1',dedup_key:'t:'+title,record:{},source:src('meeting',n)});
   await go([ev('참석 인원 공지',80),ev('같은 협의 A',81),ev('같은 협의 B',82),{...ev('B에 매달린 결정',82,'decision'),belongs_to_item:3},ev('자잘한 조각',81),ev('떠 있는 결정',81,'decision'),
    commit({title:'우리 쪽 약속',source:src('work',83),record:{follow_up_on:D[5]}}),commit({title:'우리 쪽 지난 약속',source:src('work',84),record:{follow_up_on:D[-3]}}),
    commit({title:'통화에서 나온 우리 약속',source:src('call',85),record:{follow_up_on:D[5]}}),commit({title:'기다리는 상대 약속',source:src('work',86)})]);
   const L={};for(const n of ['참석 인원 공지','같은 협의 A','같은 협의 B','B에 매달린 결정','자잘한 조각','떠 있는 결정','우리 쪽 약속','우리 쪽 지난 약속','통화에서 나온 우리 약속','기다리는 상대 약속','2차 협의'])L[n]=await live(n);
   const user=(await supersede((await made('떠 있는 결정')).ledger_id,{summary:'사용자가 고침'})).result.ledger_id;L['떠 있는 결정']=user;
   await go([ev('매달 결정',81,'decision')]);L['매달 결정']=await live('매달 결정');
   seen=Object.values(L);
   items=[{op:'classify',record:L['같은 협의 A'],topic:'TOP-0901',organizations:[{target_organization:'ORG-0902'},{target_organization:'ORG-9999'}]},
    {op:'classify',record:L['2차 협의'],topic:'TOP-0901'},
    {op:'retire',record:L['참석 인원 공지'],code:'notice'},{op:'retire',record:L['떠 있는 결정'],code:'office'},{op:'retire',record:L['기다리는 상대 약속'],code:'office'},
    {op:'retire',record:L['2차 협의'],code:'office'},{op:'retire',record:L['자잘한 조각'],code:'office',sure:false},
    {op:'merge',record:L['같은 협의 B'],into:L['같은 협의 A']},{op:'fold',record:L['자잘한 조각'],into:L['같은 협의 A']},{op:'attach',record:L['매달 결정'],into:L['같은 협의 A']},
    {op:'to_task',record:L['우리 쪽 약속']},{op:'to_task',record:L['우리 쪽 지난 약속']},{op:'to_task',record:L['통화에서 나온 우리 약속']}];
   const want={looked:12,topics:1,links:1,retired:2,merged:1,folded:1,attached:1,tasks:1,needs_check:1,kept_user:1,kept_waiting:1,kept_linked:1,kept_cap:0,skipped:3,retired_total:2};
   await feature('ledger_tidy_dry');await assert.rejects(tidyBegin(false),/LEDGER_TIDY_OFF/);
   const before=await finger(),boxes=(await one('select count(*)::int n from public.app_ledger_task_outbox')).n;
   const dry=await tidy(true,seen,items);const {ok,run_id,dry:isDry,...n}=dry;assert.equal(ok,true,JSON.stringify(dry));assert.equal(isDry,true);assert.deepEqual(n,want);
   assert.equal(await finger(),before,'numbers-only mode leaves every row');assert.equal((await one('select count(*)::int n from public.app_ledger_task_outbox')).n,boxes);
   assert.deepEqual((await one('select counts from public.app_ledger_auto_runs where id=$1',[run_id])).counts,want);
   await feature('ledger_tidy');
   const real=await tidy(false,seen,items);const {ok:ok2,run_id:realRun,dry:d2,...m}=real;assert.deepEqual([ok2,d2],[true,false],JSON.stringify(real));assert.deepEqual(m,want);
   const A=await rec(L['같은 협의 A']),B=await rec(L['같은 협의 B']);
   assert.ok(A.topic_id);assert.deepEqual([B.validity,B.superseded_by,A.title],['superseded',A.id,'같은 협의 A']);assert.equal((await lines(A.id)).length,2,'meeting 81 (shared) + 82');
   assert.equal((await one("select count(*)::int n from public.app_ledger_links where target_record_id=$1 and relation='belongs_to'",[A.id])).n,2,'the decision of B follows to A, and the attached one');
   assert.deepEqual([(await rec(L['참석 인원 공지'])).validity,(await rec(L['우리 쪽 약속'])).validity,(await rec(L['우리 쪽 지난 약속'])).validity,(await rec(L['통화에서 나온 우리 약속'])).validity,(await rec(L['기다리는 상대 약속'])).validity,(await rec(user)).validity],
    ['retired','retired','needs_check','current','current','current']);
   const twice=await tidy(false,seen,items);assert.deepEqual([twice.ok,twice.retired,twice.merged,twice.folded,twice.attached,twice.topics,twice.links,twice.tasks,twice.needs_check],[true,0,0,0,0,0,0,0,0],'running it twice gives the same result');
   // 실행째 되돌리기: 기록·주제·연결·근거 줄·할 일 줄이 원래대로. 뒤의 빈 실행부터 차례로.
   await undo(twice.run_id);const u=await undo(realRun);
   assert.deepEqual([u.records_restored,u.topics_cleared,u.tasks_cancelled,u.needs_check_restored],[4,1,1,1],JSON.stringify(u));
   const strip=async()=>JSON.stringify((await pool.query("select ledger_id,title,validity,superseded_by,supersede_reason,topic_id,commitment_status from public.app_ledger_records where ledger_id=any($1) order by 1",[seen])).rows);
   for(const k of ['참석 인원 공지','같은 협의 A','같은 협의 B','자잘한 조각','우리 쪽 약속','우리 쪽 지난 약속'])assert.equal((await rec(L[k])).validity,'current',k);
   assert.ok(!(await strip()).includes('대표'));assert.equal((await rec(L['같은 협의 A'])).topic_id,null);assert.equal((await lines(A.id)).length,1);
   assert.equal((await one("select count(*)::int n from public.app_ledger_links where target_record_id=$1",[A.id])).n,0);
   await assert.rejects(call('public.app_ledger_tidy($1,$2)',[realRun,'{}'],stranger),/LEDGER_AUTO_RUN_NOT_FOUND/);
  });

  await t.test('tidy stops at 60 retired records and 10 runs a day; a normal run cannot use the tidy function and the other way round',async()=>{
   await freshDay();
   const titles=Array.from({length:61},(_,i)=>'업계 소식 '+i);
   for(let i=0;i<61;i+=61)await go(titles.map(title=>({op:'new',kind:'event',title,sensitivity:'S1',dedup_key:'n:'+title,record:{},source:src('note',90)})));
   const ids=(await pool.query("select ledger_id from public.app_ledger_records where title like '업계 소식 %' order by 1")).rows.map(r=>r.ledger_id);assert.equal(ids.length,61);
   const r1=await tidy(false,ids.slice(0,40),ids.slice(0,40).map(record=>({op:'retire',record,code:'news'})));assert.equal(r1.retired,40);
   const r2=await tidy(false,ids.slice(40),ids.slice(40).map(record=>({op:'retire',record,code:'news'})));assert.deepEqual([r2.retired,r2.kept_cap,r2.retired_total],[20,1,60]);
   await assert.rejects(tidyBegin(false),/LEDGER_TIDY_RETIRE_LIMIT/);
   await undo(r2.run_id);const run=(await tidyBegin(false)).run_id;
   const wrong=c=>c.query('select public.app_auto_ledger_record($1,$2)',[run,'{}']);await assert.rejects(owner(wrong),/LEDGER_AUTO_RUN_NOT_RUNNING/);
   await assert.rejects(begin(),/LEDGER_AUTO_BUSY/,'one at a time');
   const bad=await call('public.app_ledger_tidy($1,$2)',[run,JSON.stringify({records:[ids[0]],items:[{op:'retire',record:ids[1],code:'news'}]})]);assert.deepEqual([bad.ok,bad.error],[false,'LEDGER_AUTO_BAD_ITEM']);
   const rec1=(await begin()).run_id;await assert.rejects(call('public.app_ledger_tidy($1,$2)',[rec1,'{}']),/LEDGER_AUTO_RUN_NOT_RUNNING/);
   await pool.query("update public.app_ledger_auto_runs set status='failed',finished_at=now(),fail_code='TEST_CLEANUP' where status='running'");
   for(let i=0;i<10;i++)await pool.query("insert into public.app_ledger_auto_runs(workspace_id,run_kind,status,finished_at,tokens_in) values($1,'tidy_dry','done',now(),1)",[WS_A]);
   await assert.rejects(tidyBegin(true),/LEDGER_AUTO_DAILY_LIMIT/);
   const rec2=await begin();assert.ok(rec2.run_id,'tidy runs do not use up the 16 automatic runs');
   await call('public.app_auto_ledger_record($1,$2)',[rec2.run_id,'{}']);
   await undo(r1.run_id);
  });

  await t.test('strangers and anonymous cannot reach any of it; other workspace rows never change',async()=>{
   const before=await finger();const x=await made('기다리는 상대 약속');const {run_id}=await begin();
   for(const who of [stranger,anon]){
    await assert.rejects(call('public.app_auto_ledger_begin($1)',[WS_A],who));
    await assert.rejects(call('public.app_auto_ledger_record($1,$2)',[run_id,'{}'],who));
    await assert.rejects(call('public.app_auto_ledger_undo_change($1)',[x.id],who));
    await assert.rejects(call('public.app_ledger_tidy_begin($1,true)',[WS_A],who));
   }
   // 남의 작업공간 실행으로 이 작업공간의 약속을 가리켜도 못 찾은 것으로 건너뛴다.
   await pool.query("insert into public.app_ledger_id_counters(workspace_id,scope,prefix) values($1,'commitment','COM'),($1,'source','SRC') on conflict do nothing",[WS_B]);
   const theirs=(await begin(stranger,WS_B)).run_id;const S=src('work',95,D[0]);
   const r=await call('public.app_auto_ledger_record($1,$2)',[theirs,JSON.stringify({sources:[{kind:S.kind,id:S.id,updated_at:NOW()}],items:[{...replace(x.ledger_id,'fulfilled',95),source:S}]})],stranger);
   assert.deepEqual([r.ok,r.replaced,r.skipped],[true,0,1]);assert.equal(await finger(),before);
   await call('public.app_auto_ledger_record($1,$2)',[run_id,'{}']);
  });

  // 2단계(ai-assist) 묶음이 실제 함수와 맞물리는지: AI 답 → 서버 검사 → 묶음 → DB. 이름·글은 지어낸 것.
  await t.test('Edge batch (ledger-auto.ts) against the real functions: head + children, change, fulfilled, our task, sources once',async()=>{
   await freshDay();
   const auto=await import('../../supabase/functions/ai-assist/ledger-auto.ts'),TODAY=D[0];
   const row=async title=>{const r=await made(title);return {ledger_id:r.ledger_id,title:r.title,kind:r.kind,validity:r.validity,sensitivity:r.sensitivity,counterparty:r.counterparty,commitment_status:r.commitment_status,follow_up_on:r.follow_text,follow_up_basis:r.follow_up_basis};};
   const source=(n,kind,text,over={})=>({kind,id:uid(n),stamp:NOW(),written:NOW(),day:TODAY,at:n,text,ref:'r'+n,...over});
   const item=(over={})=>({kind:'event',title:'엣지 협의.',summary:'가상 요지.',date:'',sensitivity:'S1',source:'r701',event:'',same_as:'',counterparty:'',follow_up_on:'',decision_type:'',sure:true,reference:false,
    skip:'',event_item:0,same_item:0,effect:'',quote:'',said_by:'',said_where:'',topic:'',organizations:[],event_turn:'',decision_reason:'',evidence_type:'',source_name:'',...over});
   const orgs=[{ledger_id:'ORG-0901',name:'가 지부',aliases:[]},{ledger_id:'ORG-0902',name:'나 지부',aliases:[]}],topics=[{ledger_id:'TOP-0901',name:'가상 주제',aliases:[],description:''}];
   const go2=async(items,packed,{our_tasks=[],...extra}={})=>{
    const parsed=auto.parseLedgerAuto(JSON.stringify({items,our_tasks,outdated:[]}),packed,new Map(),[],TODAY,{orgs,topics,...extra});
    const batch=auto.buildAutoBatch(parsed,packed,new Map(),{input:1,output:1},[],{v2:true,counts:{commitments_cut:0}});
    const {run_id}=await begin();const r=await call('public.app_auto_ledger_record($1,$2)',[run_id,JSON.stringify(batch)]);assert.equal(r.ok,true,JSON.stringify(r));return r;};
   const y=D[0].slice(0,4),m=Number(D[0].slice(5,7));
   const first=[source(701,'meeting',`나 지부 협의. 점검표를 ${D[9]}까지 주겠다고 함. 시설 12곳 중 5곳 1인 근무(${y}년 ${m}월 현장 조사). 나 지부에 의견서를 보내 주기로 함`),source(702,'work','나 지부가 점검표 준다고 함')];
   // 회의 연결은 실제 회의 행이 있어야 하므로 이 시험에서는 업무일지로 둔다.
   first[0].kind='work';
   const r1=await go2([item(),item({kind:'commitment',title:'엣지 점검표 제공 약속',counterparty:'나 지부',follow_up_on:D[9],event_item:1,quote:`점검표를 ${D[9]}까지 주겠다고 함`,said_by:'담당자',topic:'TOP-0901',organizations:['ORG-0902']}),
    item({kind:'decision',title:'엣지 조사 먼저.',decision_type:'adopted',decision_reason:'자료가 모자라서',event_item:1}),
    item({kind:'evidence',title:'엣지 시설 12곳 중 5곳 1인 근무.',date:`${y}-${String(m).padStart(2,'0')}`,evidence_type:'field_fact',source_name:'현장 조사',event_item:1}),
    item({kind:'commitment',title:'점검표 준다는 약속',counterparty:'나 지부',source:'r702',same_item:2,quote:'점검표 준다고 함'})],first,
    {our_tasks:[{title:'엣지 의견서 보내기',counterparty:'나 지부',due_on:'',quote:'나 지부에 의견서를 보내 주기로 함',source:'r701'}]});
   assert.equal(r1.records_new,4);assert.equal(r1.attached,3);assert.equal(r1.tasks,1);assert.equal(r1.sources_added,1);
   const c=await made('엣지 점검표 제공 약속');assert.equal(c.follow_text,D[9]);assert.equal(c.follow_up_basis,'stated');assert.ok(c.topic_id);
   assert.equal((await lines(c.id)).length,2,'약속한 자리 둘');assert.equal((await made('엣지 시설 12곳 중 5곳 1인 근무.')).date_precision,'month');
   assert.equal((await one("select status from public.app_ledger_task_outbox where title='엣지 의견서 보내기'")).status,'pending');
   // 기한이 바뀌고(새 기록), 같은 실행의 다른 글 근거도 새 기록에 붙는다.
   const r2=await go2([item({kind:'commitment',title:'엣지 점검표 제공 약속',counterparty:'나 지부',source:'r703',same_as:c.ledger_id,effect:'changed',follow_up_on:D[30],quote:'점검표는 다음 달에 주겠다고 함'}),
    item({kind:'commitment',title:'엣지 점검표 제공 약속',counterparty:'나 지부',source:'r704',same_as:c.ledger_id})],
    [source(703,'work','나 지부 점검표는 다음 달에 주겠다고 함'),source(704,'work','나 지부 점검표 밀림')],{commitments:[await row('엣지 점검표 제공 약속')]});
   assert.equal(r2.replaced,1);assert.equal((await recId(c.id)).validity,'superseded');assert.equal((await recId(c.id)).title,'엣지 점검표 제공 약속','옛 제목·요지는 그대로');
   const c2=await made('엣지 점검표 제공 약속');assert.notEqual(c2.id,c.id);assert.equal(c2.follow_text,D[30]);assert.equal((await lines(c2.id)).length,4);
   const r3=await go2([item({kind:'commitment',title:'엣지 점검표 제공 약속',counterparty:'나 지부',source:'r705',same_as:c2.ledger_id,effect:'fulfilled',quote:'나 지부 점검표 받았음'})],[source(705,'work','나 지부 점검표 받았음')],{commitments:[await row('엣지 점검표 제공 약속')]});
   assert.equal(r3.replaced,1);assert.equal((await made('엣지 점검표 제공 약속')).commitment_status,'fulfilled');
   assert.equal((await undoChange((await made('엣지 점검표 제공 약속')).id)).ok,true);assert.equal((await recId(c2.id)).commitment_status,'waiting','되돌리면 기다리는 약속으로');
  });
  await t.test('rollback: wrong order and used columns stop it; functions go back to the old bodies; re-apply works',async()=>{
   await assert.rejects(pool.query(docs[COLS].rollback),/ROLLBACK_BLOCKED: wrong order/);
   // 되돌리지 않은 한 번 정리가 있으면 멈춘다.
   const kept=(await one("insert into public.app_ledger_auto_runs(workspace_id,run_kind,status,finished_at) values($1,'tidy','done',now()) returning id",[WS_A])).id;
   await assert.rejects(pool.query(docs[FNS].rollback),/undo tidy runs first/);
   await pool.query("update public.app_ledger_auto_runs set status='undone',undone_at=now() where id=$1",[kept]);
   await pool.query(docs[FNS].rollback);
   const norm=rows=>rows.map(r=>r.name==='app_auto_ledger_undo(uuid)'?{...r,definition:r.definition.replace(/:[0-9a-f]{32}$/,'')}:r);
   assert.deepEqual(norm((await pool.query(docs[FNS].snapshot)).rows),norm(base[FNS]),'only the undo note text differs (no personal name in the repository)');
   await assert.rejects(pool.query(docs[COLS].rollback),/new columns or values are in use/);
   const again=await run(FNS,'apply','9984');assert.equal(again.ok,true,again.summary);await allYes(docs[FNS].postcheck);
   // 새 칸을 하나도 안 쓴 상태라면 칸도 원래대로 돌아간다(시험에서만 자료를 비운다).
   await pool.query(docs[FNS].rollback);
   await pool.query(`delete from public.app_ledger_task_outbox;delete from public.app_operator_features where feature like 'ledger_tidy%';delete from public.app_ledger_record_changes where action in ('classified','restored');
    update public.app_ledger_records set follow_up_basis=null,event_turn=null;update public.app_ledger_record_sources set said_on=null,said_by=null,said_where=null;update public.app_ledger_auto_runs set run_kind='record',counts='{}'`);
   await pool.query(docs[COLS].rollback);
   assert.deepEqual((await pool.query(docs[COLS].snapshot)).rows.filter(r=>r.kind!=='function'),base[COLS].filter(r=>r.kind!=='function'));
   for(const stem of [COLS,FNS]){const r=await run(stem,'apply','9985');assert.equal(r.ok,true,r.summary);await allYes(docs[stem].postcheck);}
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

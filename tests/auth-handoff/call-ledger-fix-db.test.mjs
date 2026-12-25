// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up names).
// 요청 #4723·#4696의 남은 것(이미 저장된 것 한 번 바로잡기): 20261228200000_call_title_helpers · 20261228210000_call_title_person_fix · 20261228220000_ledger_commitment_fix.
// - 글자 함수 열은 서버 규칙(_shared/call-counterpart.mjs)보다 좁다: 확실할 때만 읽고, 읽은 것·바꾼 것은 모두 서버 규칙과 같은 결과다(여러 가짜 글).
// - 통화 제목: 믿을 만한 상대(손으로 고친 값·연락처 이름·텔레그램)만, 사람 이름 한 자리만. 이미 상대 이름이 든 제목·애매한 것·사용자가 고친 제목·원문·요점은 그대로. 사본은 바뀐 줄의 제목만.
// - 원장: 지우지 않고 '대체됨'만, 제목·요지 그대로, 사용자가 손댄 기록은 대표로만. 자국은 자동 기록과 같은 모양이라 주인의 실행 되돌리기로 풀린다.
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
const uid=n=>'37000000-0000-4000-8000-'+String(n).padStart(12,'0');
const FEATURES="'calls','telegram','gdrive_photos','files','dev_inbox','family','ai_no_cap','arsenal','outside','ppwu_forms','nojo_words','blog','photo_content','mcp_write','brief_plus','photo_people','bargaining','tg_send'";
const cut=(src,name)=>{const m=src.match(new RegExp('create (?:or replace )?function '+name.replace('.','\\.')+'\\([\\s\\S]*?\\n\\$\\$;\\n'));assert.ok(m,name);return m[0];};

test('통화 제목·원장 약속 한 번 바로잡기 DB: 글자 함수 = 서버 규칙, 제목 맞추기, 약속 상대 바로잡기·같은 약속 묶기, 되돌리기',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'call-ledger-fix-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  // 통화 표(업무 통화·개인 통화함·손으로 고친 값·근거 칸). 운영자 기능 길목 트리거는 이름만 같은 가짜(이 시험은 길목을 보지 않는다).
  await pool.query('grant select on public.app_spaces to authenticated; alter table public.app_spaces enable row level security;');
  await pool.query('create policy fake_owner_read on public.app_spaces for select to authenticated using (private.app_is_workspace_owner(workspace_id))');
  for(const f of ['20261024140000_call_tg_feed','20261024210000_feed_item_guard_public','20261025200000_call_personal_box','20261026120000_call_user_edit','20261026190000_tg_sender_names','20261215160000_call_counterpart_basis'])
   await pool.query(await read(MIG+f+'.sql'));
  await pool.query(`create function private.fake_feature_guard() returns trigger language plpgsql as $$ begin return new; end $$;
   create trigger trg_op_feature_guard before insert or update on public.app_feed_items for each row execute function private.fake_feature_guard();
   create trigger trg_op_feature_guard before insert or update on public.app_call_personal for each row execute function private.fake_feature_guard();`);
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
  const D={};for(const n of [-60,-30,-5,-3,-2,-1,0,5,9,12,13,14,30])D[n]=await day(n);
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

  for(const stem of [COLS,FNS])await pool.query(mig[stem]);
  // 약속 닫기(앱 [지킴]·[됐어], 텔레그램 봇 단추가 함께 부르는 서버 함수).
  await pool.query(await read(MIG+'20261221193000_ledger_commitment_close.sql'));
  await pool.query("insert into public.app_operator_features(workspace_id,feature) values($1,'calls')",[WS_A]);
  const {parseContact,callTitlePerson}=await import('../../supabase/functions/_shared/call-counterpart.mjs');
  const H='20261228200000_call_title_helpers',TFIX='20261228210000_call_title_person_fix',LFIX='20261228220000_ledger_commitment_fix';
  const D2={};for(const stem of [H,TFIX,LFIX])D2[stem]=Object.fromEntries(await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(async k=>[k.split('.')[0],await read('docs/'+stem+'.'+k)])));
  const M2={};for(const stem of [H,TFIX,LFIX])M2[stem]=await read(MIG+stem+'.sql');
  const titleCount=await read('docs/ops/call-title-person-count.sql'),ledgerCount=await read('docs/ops/ledger-commitment-fix-count.sql');
  // 건수 SQL은 숫자만 낸다: 읽기 전용으로 돌고, 줄마다 정해 둔 영어 이름표와 숫자 하나뿐(제목·이름·요지·id가 결과에 없다).
  // 약속 바로잡기를 '넣은 적 없는' 상태로: 기록 1행과 한 번 쓴 함수만 치운다(자료는 그대로).
  const forget=()=>pool.query("delete from supabase_migrations.schema_migrations where version='20261228220000';drop function if exists private.app_ledger_commitment_fix_run()");
  const counts=async sql=>{const c=await pool.connect();let rows;try{await c.query('begin read only');rows=(await c.query(sql)).rows;}finally{await c.query('rollback').catch(()=>{});c.release();}
   for(const r of rows){assert.deepEqual(Object.keys(r),['item','value']);assert.match(r.value,/^\d+$/,r.item);assert.match(r.item,/^[\x20-\x7e]+$/);assert.ok(sql.includes("'"+r.item+"'"),'이름표는 SQL에 적힌 글 그대로');}
   return Object.fromEntries(rows.map(r=>[r.item,r.value]));};

  // 가짜 통화: c1 틀린 이름+직책(근거 연락처) / c2 같은 모양(근거 분석 본문) / c3 사용자가 상대를 고침 / c4 사용자가 제목을 고침 / c5 이미 맞음 / p1 개인 통화함(근거 텔레그램)
  const CALLS=[
   [1,'가상노조 · 김가상 위원장 · 일정 협의','가상노조 박가상 국장','contact'],
   [2,'가상노조 · 김가상 위원장 · 자료 요청','가상노조 박가상 국장','analysis'],
   [3,'예시지부 · 김가상 · 회의 건','최가상',null],
   [4,'가상노조 · 김가상 위원장 · 제목 고침','가상노조 박가상 국장','contact'],
   [5,'가상노조 · 박가상 국장 · 이미 맞음','가상노조 박가상 국장','contact'],
   // 이미 맞는 제목인데 꼬리 없는 소속을 이름으로 잘못 읽던 것들(그대로여야 한다)
   [10,'가상노조 · 김가상 위원장 · 교섭 일정','가나부 김가상 위원장','contact'],
   [11,'가상노조 · 김가상 국장 · 자료 요청','민주단체 김가상 국장','contact'],
   [12,'가상노조 · 김가상 · 안부','서울 김가상','contact'],
   [13,'가상노조 · 박가상 변호사 · 법률 검토','가상노조 법률 박가상 변호사','telegram'],
   // 가운데가 이름이 아닌 낱말, 상대에 이름이 둘(그대로여야 한다)
   [14,'가상노조 · 교섭 · 일정 협의','가상노조 박가상 국장','contact'],
   [15,'가상노조 · 정책 국장 · 자료 요청','가상노조 박가상 국장','contact'],
   [16,'가상노조 · 최가상 위원장 · 회의','김가상 위원장 박가상 국장','contact'],
   // 꼬리 없는 소속이 앞에 있어도 이름이 확실하면 고친다
   [17,'가나부 · 김가상 위원장 · 회의 준비','가나부 박가상 국장','contact'],
   [18,'가상노조 · 최가상위원장 · 붙은 직책','가상노조 박가상 국장','telegram'],
   // 고치면 80자를 넘는 제목(그대로여야 한다)
   [19,'가상노조 · 김가상 위원장 · '+'가'.repeat(63),'가상노조 박가상 수석부위원장','contact'],
  ];
  for(const [n,title,who,basis] of CALLS)await pool.query(`insert into public.app_feed_items(id,workspace_id,source,day,occurred_at,title,points,counterpart,counterpart_basis,source_ref,raw_count,raw_text)
    values($1,$2,'call','2026-12-15','2026-12-15T01:10:00Z',$3,'["가상 요점"]',$4,$5,$6,0,'가상 원문 글자')`,[uid(100+n),WS_A,title,who,basis,'SRCFAKE'+String(n).padStart(6,'0')]);
  await pool.query(`insert into public.app_call_personal(id,workspace_id,kind,day,occurred_at,title,counterpart,counterpart_basis,source_ref)
    values($1,$2,'personal','2026-12-15','2026-12-15T02:10:00Z','김가상 부장 · 안부','박가상','telegram','SRCFAKE000009')`,[uid(109),WS_A]);
  await pool.query("insert into public.app_call_edits(call_id,workspace_id,vals) values($1,$3,'{\"counterpart\":\"예시지부 이가상\"}'),($2,$3,'{\"title\":\"손으로 고친 제목\"}')",[uid(103),uid(104),WS_A]);
  // 텔레그램 줄 하나(통화 원문과 함께 사본에 들어가면 안 되는 글).
  await pool.query(`insert into public.app_feed_items(id,workspace_id,source,day,occurred_at,room_key,room_label,title,summary,raw_text,raw_count,source_ref)
    values($1,$2,'telegram','2026-12-15','2026-12-15T03:10:00Z','room1','가상 방','가상 소식','가상 요약','가상 텔레그램 원문',1,'SRCFAKETG0001')`,[uid(190),WS_A]);
  const titles=async()=>Object.fromEntries((await pool.query("select id,title from public.app_feed_items where source='call' union all select id,title from public.app_call_personal")).rows.map(r=>[Number(r.id.slice(-3))-100,r.title]));

  await t.test('files: 세 파일 모두 확장 규칙 통과, DEFINER·넓히는 권한·기록 지우기 없음, 3줄 요약, 건수 SQL은 migration과 같은 조건',()=>{
   for(const stem of [H,TFIX,LFIX]){
    for(const k of ['precheck','postcheck','snapshot'])assert.equal(checkSQL(D2[stem][k]).baselineNull,false);
    for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:stem.slice(0,14),runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,0);}
    const l=D2[stem].summary.trim().split('\n');assert.equal(l.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(l[i].startsWith(p)));
    const code=M2[stem].replace(/--.*$/gm,'');
    assert.doesNotMatch(code,/security definer|(?:disable|no force) row level security|(alter|drop|create) policy|\bgrant [^;']*\bto \w|rtw_|\bdelete from public\.|\btruncate\b/i);
   }
   // 원장 규칙: 제목·요지를 덮어쓰지 않는다(옛 기록에는 유효·대체 칸만 쓴다).
   const upd=M2[LFIX].replace(/--.*$/gm,'').match(/update public\.app_ledger_records[\s\S]*?;/g);assert.equal(upd.length,1);
   assert.match(upd[0],/set validity = 'superseded', superseded_by = [^,]+,\s+supersede_reason = /);assert.doesNotMatch(upd[0],/\b(title|summary|counterparty)\s*=/);
   // 건수 SQL의 고르는 글이 migration 안의 글과 같다.
   const pick=s=>{const m=s.match(/-- \[고르는 글\][^\n]*\n([\s\S]*?)-- \[고르는 글 끝\]/g);assert.equal(m?.length,1,'고르는 글은 파일마다 한 번만');return m[0].slice(m[0].indexOf('\n'));};
   assert.equal(pick(ledgerCount),pick(M2[LFIX]));assert.equal(pick(titleCount),pick(M2[TFIX]));
   assert.match(pick(titleCount),/between 1 and 80[\s\S]*\[\[:cntrl:\]\]/);
   // 통화 표 전체 사본(원문·텔레그램)을 만들지 않는다: workflow가 통째로 복사하는 대상이 없다. updated_at은 건드리지 않는다.
   assert.deepEqual(prepareMigration({mode:'apply',version:TFIX.slice(0,14),runId:'1',root}).targets,[]);
   assert.deepEqual(prepareMigration({mode:'apply',version:LFIX.slice(0,14),runId:'1',root}).targets,['app_ledger_records']);
   assert.doesNotMatch(M2[TFIX].replace(/--.*$/gm,'').replace(/insert into supabase_migrations[\s\S]*/,''),/updated_at|raw_text|points/);
   assert.doesNotMatch(titleCount+ledgerCount,/\b(insert|update|delete|create|drop|alter)\b/i);
  });

  await t.test('글자 함수: 사전 확인 예 → dry-run 그대로 → apply → 사후 확인 예. 읽은 것·바꾼 것은 모두 서버 규칙(parseContact·callTitlePerson)과 같고, 애매하면 그대로',async()=>{
   const snap=(await pool.query(D2[H].snapshot)).rows;await allYes(D2[H].precheck);
   const dry=await run(H,'dry-run','9971');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(D2[H].snapshot)).rows,snap);
   const ap=await run(H,'apply','9972');assert.equal(ap.ok,true,ap.summary);await allYes(D2[H].postcheck);assert.equal((await run(H,'apply','9973')).ok,false);
   for(const role of ['authenticated','service_role','anon'])await assert.rejects(as(role,OWNER,c=>c.query("select private.app_call_person_part('x')")),/permission denied/);
   let s=7;const rnd=n=>{s=(s*48271)%2147483647;return s%n;};
   const NAMES=['김가상','박가상','이가상','최가상','남궁가상'],ROLES=['위원장','국장','님','부장','지부장','수석부위원장','위원','대표'];
   const WORDS=['가상노조','예시지부','가상공사','일정','협의','통화','회의','건','확인필요','부위원장','엄마','친구','가상씨의','2차','교섭','**굵게**','홍길동님','가상병원','A'];
   const word=()=>{const k=rnd(10);return k<3?NAMES[rnd(NAMES.length)]:k<5?NAMES[rnd(NAMES.length)]+ROLES[rnd(ROLES.length)]:k<7?ROLES[rnd(ROLES.length)]:WORDS[rnd(WORDS.length)];};
   const words=n=>Array.from({length:rnd(n)+1},word).join(rnd(9)?' ':'  ');
 const cases=Array.from({length:6000},()=>({title:Array.from({length:rnd(4)+1},()=>words(3)).join(rnd(12)?' · ':' ·'),who:words(3)}));
   cases.push({title:'가상노조 · 김가상 위원장 · 교섭 일정',who:'가나부 김가상 위원장'},{title:'가상노조 · 김가상 위원장 · 일정 협의',who:'가상노조 박가상 국장'},{title:'예시지부 · 김가상 · 회의 건',who:'이가상'},{title:'김가상 부장 · 안부',who:'박가상'},{title:'한 조각 제목',who:'박가상'},{title:'가상노조 · 부위원장 · 회의',who:'박가상 국장'});
   const judge=async list=>(await pool.query(`select t.n, p.pp, private.app_call_title_person(t.title, (p.pp)[1], (p.pp)[2]) as fixed
     from unnest($1::text[], $2::text[]) with ordinality as t(title, who, n) cross join lateral (select private.app_call_person_part(t.who) as pp) p order by t.n`,[list.map(c=>c.title),list.map(c=>c.who)])).rows;
   const got=await judge(cases);
   let changed=0,read=0;
   cases.forEach((c,i)=>{const {pp,fixed}=got[i],sv=parseContact(c.who);
    if(pp[0]){read++;assert.deepEqual(pp,[sv.name,sv.role],'상대 글: '+c.who);}else assert.deepEqual(pp,['','']);
    if(fixed[1]){changed++;assert.ok(pp[0]);assert.equal(fixed[0],callTitlePerson(c.title,{name:pp[0],role:pp[1]}),'제목: '+c.title+' / '+c.who);assert.ok(!c.title.replace(/\s+/g,'').includes(pp[0]),'이미 상대 이름이 든 제목은 바꾸지 않는다: '+c.title);assert.ok([...fixed[0]].length<=80);}
    else assert.equal(fixed[0],c.title);});
   assert.ok(changed>30&&read>1000,'바뀌는 경우가 충분히 섞여 있다: '+changed+'/'+read);
   // 상대 글 읽기: 뒤에서부터(직책 → 이름), 애매하면 빈칸.
   const WHO=[['가나부 김가상 위원장','김가상','위원장'],['민주단체 김가상 국장','김가상','국장'],['서울 김가상','김가상',''],['가상노조 법률 박가상 변호사','박가상','변호사'],['가상노조 박가상국장','박가상','국장'],['남궁가상 부장','남궁가상','부장'],['가상노조(김가상 국장)','김가상','국장'],
    ['김가상 위원장 박가상 국장','',''],['김가상, 박가상','',''],['김가상·박가상 국장','',''],['김가상과 박가상 국장','',''],['허준 김가상 국장','',''],['김가상 정책 국장','',''],['김가상 정책담당','',''],['김가상 가나부','',''],['정책 국장','',''],['교섭','',''],['조직부장','',''],['가상지부장','',''],['유가족 대표','',''],['이용자','',''],['허준','',''],['가상노조','',''],['위원장','',''],['010-0000-0000','',''],['','','']];
   const who=await judge(WHO.map(([w])=>({title:'x',who:w})));WHO.forEach(([w,n,role],i)=>assert.deepEqual(who[i].pp,[n,role],w));
   assert.deepEqual((await one('select private.app_call_person_part(null) p')).p,['','']);
   // 제목: 확실할 때만. 마지막 칸은 바꾼 제목(없으면 그대로).
   const TT=[['가상노조 · 김가상 위원장 · 교섭 일정','가나부 김가상 위원장'],['가상노조 · 김 가상 위원장 · 교섭','가상노조 김가상 위원장'],['가상노조 · 최가상 위원장 · 박가상 국장 건','박가상 국장'],['가상노조 · 교섭 · 일정','박가상 국장'],['가상노조 · 정책 국장 · 일정','박가상 국장'],['가상노조 · 정책국장 · 일정','박가상 국장'],['가상노조 · 조직부장 · 일정','박가상 국장'],['가상노조 · 부위원장 · 일정','박가상 국장'],['가상노조 · 유가족 · 면담','박가상 국장'],['가상노조 · 조합원 · 상담','박가상 국장'],['가상노조 · 이용자 대표 · 면담','박가상 국장'],
    ['가상노조 · 김가상·최가상 · 회의','박가상 국장'],['가상노조 · 김가상 위원장, 최가상 국장 · 회의','박가상 국장'],['가상노조 · 김가상 위원장 외 1명 · 회의','박가상 국장'],['김가상 부장 · 최가상 국장 · 회의','박가상 국장'],['김가상국장 · 이가상지부장 · 회의','박가상 국장'],['김가상 국장 · 부위원장 · 회의','박가상 국장'],['김가상 위원장 통화','박가상 국장'],['가상노조 · 최가상 위원장 · 회의','김가상 위원장 박가상 국장'],['가상노조 · 최가상 위원장 · 회의','김가상 정책 국장'],
    ['한진 · 김가상 부장 · 회의','박가상 국장','한진 · 박가상 국장 · 회의'],['가상노조 · 김가상 위원장 · 일정','서울 박가상 국장','가상노조 · 박가상 국장 · 일정'],['예시지부 · 김가상 · 회의','이가상','예시지부 · 이가상 · 회의'],['김가상위원장 · 안부','박가상','박가상 · 안부'],['가나부 · 김가상 위원장 · 회의','가나부 박가상 국장','가나부 · 박가상 국장 · 회의']];
   const tt=await judge(TT.map(([title,w])=>({title,who:w})));TT.forEach(([title,w,want],i)=>{assert.equal(tt[i].fixed[0],want??title,title+' / '+w);assert.equal(tt[i].fixed[1]!=='',want!==undefined);});
  });

  await t.test('통화 제목 맞추기: 믿을 만한 상대만, 사람 이름 한 자리만. dry-run은 그대로, 두 번째 apply 거절',async()=>{
   const before=await titles();
   const c0=await counts(titleCount);assert.equal(c0['would change: trusted (the migration fixes these)'],'5');assert.equal(c0['would change but title is user-edited (kept)'],'1');assert.equal(c0['would change: other basis (not fixed, for reference)'],'1');
   assert.deepEqual(['rule: role glued to the name','rule: role right after the name','rule: name alone in the middle','basis: user-edited counterpart','basis: contact name','basis: telegram'].map(k=>c0['would change by '+k]),['1','3','1','1','2','2']);
   assert.deepEqual([c0['would change in box: work calls'],c0['would change in box: personal calls']],['4','1']);
   const zero=c=>{const ks=Object.keys(c).filter(k=>k.startsWith('must be 0'));assert.ok(ks.length>=2);for(const k of ks)assert.equal(c[k],'0',k);};zero(c0);
   const stamps=async()=>(await pool.query("select id,updated_at from public.app_feed_items union all select id,updated_at from public.app_call_personal order by 1")).rows;const st0=await stamps();
   await allYes(D2[TFIX].precheck);
   const dry=await run(TFIX,'dry-run','9974');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await titles(),before);
   const ap=await run(TFIX,'apply','9975');assert.equal(ap.ok,true,ap.summary);await allYes(D2[TFIX].postcheck);assert.equal((await run(TFIX,'apply','9976')).ok,false);
   assert.deepEqual(await titles(),{...before,1:'가상노조 · 박가상 국장 · 일정 협의',3:'예시지부 · 이가상 · 회의 건',9:'박가상 · 안부',17:'가나부 · 박가상 국장 · 회의 준비',18:'가상노조 · 박가상 국장 · 붙은 직책'});
   // 사본: 바뀐 줄의 제목만(원문·텔레그램 없음), 통화 표 전체 사본은 생기지 않는다. updated_at은 그대로(하루 기록 고르기가 다시 돌지 않게).
   const copies=(await pool.query('select * from public.app_call_title_copies order by call_id')).rows;assert.deepEqual(copies.map(r=>Number(r.call_id.slice(-3))-100),[1,3,9,17,18]);
   for(const r of copies)assert.equal(r.old_title,before[Number(r.call_id.slice(-3))-100]);assert.doesNotMatch(JSON.stringify(copies),/원문|요점|소식/);
   assert.equal((await one("select count(*)::int n from pg_tables where schemaname='ops_backup' and tablename like '20261228210000%'")).n,0);
   assert.deepEqual(await stamps(),st0);
   for(const role of ['authenticated','service_role','anon'])await assert.rejects(as(role,OWNER,c=>c.query('select 1 from public.app_call_title_copies')),/permission denied/);
   assert.equal((await counts(titleCount))['would change: trusted (the migration fixes these)'],'0');
   // 되돌리기: 사본의 옛 제목으로. 그사이 업무 통화로 옮겨 새로 채운 제목은 그대로, 사본 표와 기록 1행은 사라진다. 사본이 없으면 전체 취소.
   const after=await titles();
   await pool.query("update public.app_feed_items set title='새로 채운 제목',moved_at=now(),refilled_at=now() where id=$1",[uid(101)]);
   await pool.query(D2[TFIX].rollback);
   assert.deepEqual(await titles(),{...before,1:'새로 채운 제목'});assert.equal((await one("select to_regclass('public.app_call_title_copies') t")).t,null);
   await assert.rejects(pool.query(D2[TFIX].rollback),/does not exist/);await pool.query('rollback');assert.deepEqual(await titles(),{...before,1:'새로 채운 제목'});
   await pool.query('update public.app_feed_items set title=$2,moved_at=null,refilled_at=null where id=$1',[uid(101),before[1]]);
   await allYes(D2[TFIX].precheck);assert.equal((await counts(titleCount))['would change: trusted (the migration fixes these)'],'5');
   // 겹쳐 쓰기: 다른 저장이 같은 통화를 고치는 중이면 5초 기다렸다가 전체 취소하고 아무것도 바꾸지 않는다.
   const busy=await pool.connect();
   try{await busy.query('begin');await busy.query("update public.app_feed_items set pinned_at=now() where id=$1",[uid(101)]);assert.equal((await run(TFIX,'apply','9983')).ok,false);}finally{await busy.query('rollback');busy.release();}
   assert.deepEqual(await titles(),before);assert.equal((await one("select to_regclass('public.app_call_title_copies') t")).t,null);
   // 되돌린 뒤 다시 적용해도 같은 결과(뒤 단계는 맞춘 제목 위에서 돈다).
   const ap2=await run(TFIX,'apply','9981');assert.equal(ap2.ok,true,ap2.summary);assert.deepEqual(await titles(),after);
   // 두 번 돌려도 같은 결과: 기록과 사본을 치우고 다시 넣으면 바뀌는 줄이 없다.
   await pool.query(await read('docs/ops/call-title-copies-drop.sql'));await pool.query("delete from supabase_migrations.schema_migrations where version='20261228210000'");
   const ap3=await run(TFIX,'apply','9984');assert.equal(ap3.ok,true,ap3.summary);assert.deepEqual(await titles(),after);assert.equal((await one('select count(*)::int n from public.app_call_title_copies')).n,0);
   assert.equal((await one("select count(*)::int n from public.app_feed_items where source='call' and (raw_text<>'가상 원문 글자' or points<>'[\"가상 요점\"]')")).n,0,'원문·요점은 그대로');
  });

  // 원장: 통화 c1에서 나온 약속(틀린 사람) X, 같은 통화의 맞는 사람 약속 Z, 근거 분석 본문 통화 c2의 약속 Y(안 건드림), 같은 약속 셋, 사용자가 손댄 것이 낀 같은 약속 둘.
  const callSrc=n=>({...src('call',1),id:uid(100+n)});
  const ids={};
  await t.test('원장 약속 바로잡기: A 상대만 바로잡은 새 약속(확인필요)+옛 것 대체됨, B 같은 약속은 가장 새 것(손댄 것 우선)으로 대체됨. 제목·요지 그대로, 지우지 않음',async()=>{
   const mk=async(title,record,source)=>{assert.equal((await go([commit({title,record,source})])).ok,true,title);const r=await made(title);await pool.query("update public.app_ledger_records set created_at=created_at-interval '1 hour'*$2 where id=$1",[r.id,100-Object.keys(ids).length]);return r;};
   ids.x=await mk('자료 보내 주기로 함',{counterparty:'가상노조 김가상 위원장'},callSrc(1));
   ids.z=await mk('회의 날짜 알려 주기로 함',{counterparty:'박가상 국장'},callSrc(1));
   ids.y=await mk('요청 자료 회신',{counterparty:'가상노조 김가상 위원장'},callSrc(2));
   ids.b1=await mk('안전 인력 충원 회신',{counterparty:'가상회사'},src('work',11));
   ids.b2=await mk('안전인력 충원 회신.',{counterparty:'가상 회사'},src('work',12));
   ids.b3=await mk('안전 인력  충원 회신',{counterparty:'가상회사.'},src('work',13));
   ids.u1=await mk('교섭 일정 회신',{counterparty:'예시기관'},src('work',14));
   ids.u2=await mk('교섭 일정 회신!',{counterparty:'예시 기관'},src('work',15));
   ids.solo=await mk('혼자인 약속',{counterparty:'가상회사'},src('work',16));
   await freshDay();
   // 제3자 약속일 수 있어 건드리지 않는 것: 사용자가 고친 요점 / 약속 제목 / 약속 요지에 그 이름이 있음, 소속이 다름, 이름이 애매함.
   await pool.query("insert into public.app_call_edits(call_id,workspace_id,vals) values($1,$2,'{\"points\":[\"정가상 부장에게 자료를 받기로 함\"]}')",[uid(105),WS_A]);
   ids.t1=await mk('제3자 자료 받기',{counterparty:'가상노조 정가상 부장'},callSrc(5));
   ids.t2=await mk('최가상 위원장 답 듣기',{counterparty:'가상노조 최가상 위원장'},callSrc(1));
   ids.t3=await mk('제3자 회신 받기',{counterparty:'가상노조 최가상 위원장',summary:'최가상 위원장이 회신하기로 함'},callSrc(1));
   ids.t4=await mk('다른 소속 회신',{counterparty:'예시지부 윤가상 국장'},callSrc(1));
   ids.t5=await mk('부서 회신',{counterparty:'가상노조 정책 국장'},callSrc(1));
   ids.t6=await mk('꼬리 없는 소속 회신',{counterparty:'김가상 위원장'},callSrc(10));
   // 기한이 다르거나 숫자 사이 부호만 다른 글은 같은 약속이 아니다.
   await freshDay();
   ids.d1=await mk('기한 있는 자료 회신',{counterparty:'가상회사',follow_up_on:D[9]},src('work',41));
   ids.d2=await mk('기한 있는 자료 회신.',{counterparty:'가상회사',follow_up_on:D[13]},src('work',42));
   ids.n1=await mk('1/23 자료 회신',{counterparty:'가상회사',follow_up_on:D[9]},src('work',43));
   ids.n2=await mk('12/3 자료 회신',{counterparty:'가상회사',follow_up_on:D[9]},src('work',44));
   ids.n3=await mk('1 / 23 자료 회신',{counterparty:'가상회사',follow_up_on:D[12]},src('work',45));
   ids.n4=await mk('1 23 자료 회신',{counterparty:'가상회사',follow_up_on:D[12]},src('work',46));
   ids.n5=await mk('123 자료 회신',{counterparty:'가상회사',follow_up_on:D[12]},src('work',47));
   await pool.query("insert into public.app_mcp_write_log(workspace_id,tool,kind,target_id,action) values($1,'ledger_supersede','ledger',$2,'edit')",[WS_A,ids.u1.id]);
   const c0=await counts(ledgerCount);
   assert.equal(c0['A would fix: call commitment whose person differs from the call counterpart'],'1');
   assert.equal(c0['B would merge: same counterpart, title and due date (rows that become superseded)'],'3');assert.equal(c0['B groups (representatives kept)'],'2');
   assert.deepEqual([c0['A by basis: contact name'],c0['A by basis: user-edited counterpart'],c0['A by basis: telegram']],['1','0','0']);
   assert.deepEqual([c0['A kept: that name is in the call title or points'],c0['A kept: that name is in the commitment itself'],c0['A kept: the organization words differ']],['1','2','1']);
   assert.equal(c0['B kept apart: same text but different due dates (groups)'],'1');assert.equal(c0['B kept apart: of those, only dates set by the server differ (groups)'],'0');
   const zero=c=>{const ks=Object.keys(c).filter(k=>k.startsWith('must be 0'));assert.equal(ks.length,2);for(const k of ks)assert.equal(c[k],'0',k);};zero(c0);
   const snapBefore=await finger();await allYes(D2[LFIX].precheck);
   // 겹쳐 쓰기: 다른 저장이 원장 기록을 고치는 중이면 5초 기다렸다가 전체 취소하고 아무것도 바꾸지 않는다.
   const busy=await pool.connect();
   try{await busy.query('begin');await busy.query('update public.app_ledger_records set note=note where id=$1',[ids.x.id]);assert.equal((await run(LFIX,'apply','9985')).ok,false);}finally{await busy.query('rollback');busy.release();}
   assert.equal(await finger(),snapBefore,'겹치면 아무것도 안 바꾼다');
   const dry=await run(LFIX,'dry-run','9977');assert.equal(dry.ok,true,dry.summary);assert.equal(await finger(),snapBefore,'dry-run은 아무것도 안 바꾼다');
   const nBefore=(await one('select count(*)::int n from public.app_ledger_records')).n;
   const ap=await run(LFIX,'apply','9978');assert.equal(ap.ok,true,ap.summary);const post=await allYes(D2[LFIX].postcheck);
   assert.equal(post['commitments superseded by the fix'],'4');assert.equal(post['new needs_check commitments made by the fix'],'1');assert.equal(post['one-time fix runs'],'1');
   assert.equal((await run(LFIX,'apply','9979')).ok,false);
   assert.equal((await one('select count(*)::int n from public.app_ledger_records')).n,nBefore+1,'기록은 하나도 지우지 않고 새 약속 하나만 는다');
   // A
   const x=await recId(ids.x.id);assert.equal(x.validity,'superseded');assert.equal(x.title,ids.x.title);assert.equal(x.summary,ids.x.summary);assert.equal(x.counterparty,'가상노조 김가상 위원장','옛 기록 글은 그대로');
   const nx=await recId(x.superseded_by);assert.equal(nx.counterparty,'가상노조 박가상 국장');assert.equal(nx.validity,'needs_check');assert.equal(nx.commitment_status,'waiting');
   assert.equal(nx.title,ids.x.title);assert.equal(nx.follow_text,ids.x.follow_text);assert.match(nx.ledger_id,/^COM-/);
   assert.deepEqual((await lines(nx.id)).map(l=>l.location),['web2:call:'+uid(101)]);
   for(const k of ['z','y','solo','t1','t2','t3','t4','t5','t6','d1','d2','n1','n2','n3','n4','n5']){const r=await recId(ids[k].id);assert.equal(r.validity,ids[k].validity,k);assert.equal(r.superseded_by,null,k);}
   // B: 가장 새 것(b3)이 대표, 손댄 것(u1)이 있으면 그것이 대표.
   const [b1,b2,b3,u1,u2]=await Promise.all(['b1','b2','b3','u1','u2'].map(k=>recId(ids[k].id)));
   assert.equal(b1.superseded_by,b3.id);assert.equal(b2.superseded_by,b3.id);assert.equal(b3.superseded_by,null);assert.equal(b3.validity,ids.b3.validity);
   assert.equal(b1.supersede_reason,'같은 약속을 대표 기록으로 묶음');assert.equal(b1.title,ids.b1.title);
   assert.deepEqual((await lines(b3.id)).map(l=>l.location).sort(),[11,12,13].map(n=>'web2:work:'+uid(n)));
   assert.equal(u2.superseded_by,u1.id);assert.equal(u1.superseded_by,null);
   assert.deepEqual((await lines(u1.id)).map(l=>l.location).sort(),[14,15].map(n=>'web2:work:'+uid(n)));
   // 넣은 뒤에는 더 바로잡을 것이 없다.
   const c1=await counts(ledgerCount);assert.equal(c1['A would fix: call commitment whose person differs from the call counterpart'],'0');assert.equal(c1['B would merge: same counterpart, title and due date (rows that become superseded)'],'0');zero(c1);
   // 두 번 돌려도 같은 결과: 기록 1행을 지우고 다시 넣어도 바뀌는 것이 없고 실행 줄도 늘지 않는다.
   const f1=await finger();await forget();
   const again=await run(LFIX,'apply','9986');assert.equal(again.ok,true,again.summary);assert.equal(await finger(),f1);assert.equal((await one("select count(*)::int n from public.app_ledger_auto_runs where counts ? 'one_time_fix'")).n,1);
  });

  await t.test('바로잡는 동안 들어온 [지킴]은 기다렸다가 이미 대체된 옛 약속을 닫지 않는다(두 저장이 섞이지 않음)',async()=>{
   await freshDay();
   const mk=async(title,record,source)=>{assert.equal((await go([commit({title,record,source})])).ok,true,title);return made(title);};
   const a=await mk('겹쳐 닫을 약속',{counterparty:'가상회사'},src('work',51));await pool.query("update public.app_ledger_records set created_at=created_at-interval '1 hour' where id=$1",[a.id]);
   const b=await mk('겹쳐 닫을 약속.',{counterparty:'가상회사'},src('work',52));
   await forget();
   const c=await pool.connect();let closing;
   try{
    // migration을 commit 직전까지 돌려 둔 채(잠금을 쥔 채) 다른 로그인이 옛 약속을 닫으려 한다.
    await c.query(M2[LFIX].replace(/commit;\s*$/,''));
    let settled=false;closing=call('public.app_ledger_commitment_close($1,$2)',[a.id,'fulfilled']).then(r=>({r}),e=>({e})).finally(()=>{settled=true;});
    await new Promise(r=>setTimeout(r,400));assert.equal(settled,false,'잠금이 풀릴 때까지 기다린다');
    await c.query('commit');
   }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
   const out=await closing;assert.ok(out.e||out.r?.ok!==true,'이미 대체된 약속은 닫히지 않는다');
   assert.equal((await recId(a.id)).superseded_by,b.id);assert.equal((await recId(b.id)).commitment_status,'waiting');
   assert.equal((await one('select count(*)::int n from public.app_ledger_records where superseded_by=$1',[b.id])).n,1);
   // 이 시험의 실행만 되돌려 다음 시험에 영향이 없게 한다.
   const run2=(await one("select run_id from public.app_ledger_record_changes where record_id=$1 and action='replaced'",[a.id])).run_id;assert.equal((await undo(run2)).status,'undone');
  });

  await t.test('되돌리기: 짝 rollback은 옮겨 적은 줄을 떼고 옛 약속을 되살리며 새 약속은 폐기(지우지 않음). 다시 적용한 뒤에는 주인의 실행 되돌리기로도 풀린다. 남은 거절',async()=>{
   const n=(await one('select count(*)::int n from public.app_ledger_records')).n;
   await pool.query(D2[LFIX].rollback);
   assert.equal((await one('select count(*)::int n from public.app_ledger_records')).n,n,'되돌려도 기록은 지우지 않는다');
   for(const k of Object.keys(ids)){const r=await recId(ids[k].id);assert.equal(r.validity,ids[k].validity,k);assert.equal(r.superseded_by,null,k);}
   assert.equal((await one("select count(*)::int n from public.app_ledger_records where validity='retired' and counterparty='가상노조 박가상 국장'")).n,1);
   assert.deepEqual((await lines(ids.b3.id)).map(l=>l.location),['web2:work:'+uid(13)]);
   assert.equal((await one("select status from public.app_ledger_auto_runs where counts ? 'one_time_fix'")).status,'undone');
   // 되살린 약속은 '사람이 되살린 것'으로 남아, 다시 적용해도 건드리지 않는다(되돌린 결정을 뒤집지 않음).
   const again=await counts(ledgerCount);assert.equal(again['A would fix: call commitment whose person differs from the call counterpart'],'0');assert.equal(again['B would merge: same counterpart, title and due date (rows that become superseded)'],'0');
   // 새로 생긴 같은 모양(통화 c1의 틀린 사람 약속 하나, 같은 약속 둘)에 다시 적용 → 주인의 실행 되돌리기(app_auto_ledger_undo)로도 풀린다 = 자국 모양이 자동 기록과 같다.
   await freshDay();
   const mk=async(title,record,source)=>{assert.equal((await go([commit({title,record,source})])).ok,true,title);return made(title);};
   const f={x:await mk('두 번째 자료 약속',{counterparty:'김가상 위원장'},callSrc(1)),t1:await mk('새 겹친 약속',{counterparty:'가상회사'},src('work',21))};
   await pool.query("update public.app_ledger_records set created_at=created_at-interval '1 hour' where id=$1",[f.t1.id]);
   f.t2=await mk('새 겹친  약속.',{counterparty:'가상 회사'},src('work',22));
   // 바로잡으면 이미 있던 같은 약속과 겹치는 경우: 적용 전 B에는 안 세고, 적용 뒤 B에 그 수만큼(A 이하) 남는다 — CC가 할 순서의 멈출 기준.
   f.same=await mk('두 번째  자료 약속.',{counterparty:'가상노조 박가상 국장'},src('work',23));
   const A='A would fix: call commitment whose person differs from the call counterpart',B='B would merge: same counterpart, title and due date (rows that become superseded)';
   const c0=await counts(ledgerCount);assert.equal(c0[A],'1');assert.equal(c0[B],'1');
   await allYes(D2[LFIX].precheck);
   const ap=await run(LFIX,'apply','9980');assert.equal(ap.ok,true,ap.summary);const post=await allYes(D2[LFIX].postcheck);
   assert.equal(post['commitments superseded by the fix'],'2');assert.equal(post['new needs_check commitments made by the fix'],'1');
   assert.equal((await recId(f.t1.id)).superseded_by,f.t2.id);
   const c1=await counts(ledgerCount);assert.equal(c1[A],'0');assert.equal(c1[B],'1');
   const runId=(await one("select id from public.app_ledger_auto_runs where counts ? 'one_time_fix' and status='done'")).id;
   await assert.rejects(undo(runId,stranger));
   const out=await undo(runId);assert.equal(out.status,'undone');assert.equal(out.records_restored,2);assert.equal(out.records_retired,1);assert.equal(out.sources_unlinked,1);
   for(const k of Object.keys(f)){const r=await recId(f[k].id);assert.equal(r.validity,f[k].validity,k);assert.equal(r.superseded_by,null,k);}
  });

  await t.test('바로잡은 뒤 사용자가 [지킴]으로 닫은 약속은 짝 rollback이 되살리지 않는다(닫지 않은 것만 되돌림)',async()=>{
   await freshDay();
   const mk=async(title,record,source)=>{assert.equal((await go([commit({title,record,source})])).ok,true,title);return made(title);};
   const pair=async(title,n)=>{const a=await mk(title,{counterparty:'가상회사'},src('work',n));await pool.query("update public.app_ledger_records set created_at=created_at-interval '1 hour' where id=$1",[a.id]);return[a,await mk(title+'.',{counterparty:'가상 회사'},src('work',n+1))];};
   const x=await mk('닫을 통화 약속',{counterparty:'김가상 위원장'},callSrc(1)),[a1,a2]=await pair('닫을 겹친 약속',31),[k1,k2]=await pair('안 닫을 겹친 약속',33);
   // 앞 시험은 주인의 실행 되돌리기로 풀어 기록 1행이 남아 있다 → 다시 적용하려고 그 줄만 지운다.
   await forget();
   const ap=await run(LFIX,'apply','9982');assert.equal(ap.ok,true,ap.summary);
   const nx=(await recId(x.id)).superseded_by;assert.equal((await recId(a1.id)).superseded_by,a2.id);assert.equal((await recId(k1.id)).superseded_by,k2.id);
   for(const id of [nx,a2.id])assert.equal((await call('public.app_ledger_commitment_close($1,$2)',[id,'fulfilled'])).ok,true);
   const repLines=await lines(a2.id);
   await pool.query(D2[LFIX].rollback);
   for(const [old,rep] of [[x.id,nx],[a1.id,a2.id]]){const r=await recId(old);assert.equal(r.validity,'superseded');assert.equal(r.superseded_by,rep);assert.equal((await recId((await recId(rep)).superseded_by)).commitment_status,'fulfilled');}
   assert.deepEqual(await lines(a2.id),repLines,'닫힌 약속의 근거 줄은 떼지 않는다');
   const k=await recId(k1.id);assert.equal(k.validity,k1.validity);assert.equal(k.superseded_by,null);assert.deepEqual((await lines(k2.id)).map(l=>l.location),['web2:work:'+uid(34)]);
   assert.equal((await one("select count(*)::int n from public.app_ledger_records where commitment_status='waiting' and superseded_by is null and validity in ('current','needs_check') and title like '닫을 %'")).n,0,'닫은 약속이 다시 기다림으로 나오지 않는다');
  });

  await t.test('글자 함수 치우기(rollback): 함수 열과 기록 1행만 지운다',async()=>{
   await pool.query(D2[H].rollback);
   assert.equal((await one("select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname like 'app\\_call\\_name%'")).n,0);
   await allYes(D2[H].precheck);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

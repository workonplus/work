// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up names).
// 요청 #4696(설계 docs/design/ledger-commitment-auto.md 2.2·10절 4번·11절 4번·A5): 20261229070000_ledger_promise_history.
// - 파일: 확장 규칙 통과(DEFINER 없음), dry-run은 아무것도 안 바꿈, apply·사후 확인 예, 두 번째 apply 거절, rollback은 앞 함수 그대로.
// - 이력: 대체된 약속까지 세 번 약속이면 3번, 옮겨 적은 근거 줄은 두 번 세지 않음, 지켰다는 원문은 약속으로 세지 않음, 모르는 칸은 null.
// - 미룸: 말한 기한이 뒤로 간 것만. 앞당김·같은 일 묶기·내가 '2주 뒤에 다시'로 미룬 것은 세지 않음.
// - 거절: 남·비로그인·운영자 기능 없는 주인·약속 아닌 기록·폐기된 약속. 글로 복사용 제목·기한에 통화·내부 전략 없음.
// - 2주 뒤에 다시: 대체됨 + 확인일만 오늘 + 14일인 새 약속(매달린 사건 연결까지 이어받음), 되돌리기, 앞 [지킴]·[됐어]는 그대로.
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
const STEM='20261229070000_ledger_promise_history';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const MIG='supabase/migrations/';
const FEATURES="'calls','telegram','gdrive_photos','files','dev_inbox','family','ai_no_cap','arsenal','outside','ppwu_forms','nojo_words','blog','photo_content','mcp_write','brief_plus','photo_people','bargaining','tg_send'";
const PREFIX={event:'EVT',change:'CHG',decision:'DEC',evidence:'EVD',commitment:'COM',source:'SRC',organization:'ORG',topic:'TOP'};
const cut=(src,name)=>{const m=src.match(new RegExp('create (?:or replace )?function '+name.replace('.','\\.')+'\\([\\s\\S]*?\\n\\$\\$;\\n'));assert.ok(m,name);return m[0];};

test('약속 이력 한 장 DB: 파일, 권한, 횟수·미룸·원문 줄, 다른 약속, 2주 뒤에 다시, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ledger-history-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  const history=(id,who=owner)=>call('public.app_ledger_promise_history($1)',[id],who);
  const rec=id=>one("select *,follow_up_on::text as follow_text from public.app_ledger_records where id=$1",[id]);
  const finger=async()=>(await one(`select md5(coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_records x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_record_sources x),'')
    ||coalesce((select string_agg(to_jsonb(x)::text,'|' order by x.id) from public.app_ledger_links x),'')) h`)).h;

  for(const [ws,who] of [[WS_A,owner],[WS_B,stranger]])
   await who(c=>c.query(`insert into public.app_ledger_id_counters(workspace_id,scope,prefix) select $1,k,v from jsonb_each_text($2::jsonb) e(k,v)`,[ws,JSON.stringify(PREFIX)]));
  // 하위 시험마다 다시 센다(시험 도중 서울 자정을 넘겨도 DB의 오늘과 같게).
  let TODAY;const setToday=async()=>{TODAY=(await one("select (now() at time zone 'Asia/Seoul')::date::text d")).d;};
  await setToday();t.beforeEach(setToday);
  const plus=n=>{const d=new Date(TODAY+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const add=(title,o={},who=owner,ws=WS_A)=>who(c=>c.query(`insert into public.app_ledger_records(workspace_id,kind,title,summary,counterparty,commitment_status,follow_up_on,follow_up_basis,validity,sensitivity)
    values($1,'commitment',$2,'가상 요지',$3,$4,$5,$6,$7,$8) returning id`,[ws,title,o.who||'가상회사',o.status||'waiting',o.due===undefined?plus(-20):o.due,o.basis||null,o.validity||'current',o.s||'S1'])).then(r=>r.rows[0].id);
  let srcN=0;
  const source=(o={},who=owner,ws=WS_A)=>who(c=>c.query(`insert into public.app_ledger_sources(workspace_id,title,doc_type,location,source_date,sensitivity) values($1,$2,$3,$4,$5,$6) returning id`,
    [ws,o.title||'가상 원문 '+(++srcN),o.doc||'other',o.loc||'',o.day||null,o.s||'S1'])).then(r=>r.rows[0].id);
  const line=(rec,src,o={},who=owner,ws=WS_A)=>who(c=>c.query(`insert into public.app_ledger_record_sources(workspace_id,record_id,source_id,locator,said_on,said_by,said_where) values($1,$2,$3,$4,$5,$6,$7)`,[ws,rec,src,o.q||'',o.on||null,o.by||null,o.at||null]));
  // 자동 기록이 약속을 고치는 것과 같은 순서로(한 거래: 새 기록 → 근거 줄 옮기기 → 새 근거 줄 → 옛 기록 대체됨).
  const replace=(old,o)=>owner(async c=>{
   const id=(await c.query(`insert into public.app_ledger_records(workspace_id,kind,title,summary,counterparty,commitment_status,follow_up_on,follow_up_basis,validity,sensitivity)
     select workspace_id,kind,coalesce($2,title),summary,counterparty,$3,coalesce($4::date,follow_up_on),coalesce($5,follow_up_basis),'current',coalesce($6,sensitivity) from public.app_ledger_records where id=$1 returning id`,
     [old,o.title||null,o.status||'waiting',o.due||null,o.basis||(o.due?'stated':null),o.s||null])).rows[0].id;
   await c.query('select private.app_ledger_copy_lines($1,$2,$3)',[WS_A,old,id]);
   if(o.src)await c.query(`insert into public.app_ledger_record_sources(workspace_id,record_id,source_id,locator,said_on,said_by,said_where) values($1,$2,$3,$4,$5,$6,$7)`,[WS_A,id,o.src,o.q||'',o.on||null,o.by||null,o.at||null]);
   await c.query(`update public.app_ledger_records set validity='superseded',superseded_by=$2,supersede_reason=$3 where id=$1`,[old,id,o.reason||'새 기록에서 내용·기한이 바뀜']);
   return id;});

  await t.test('파일: 확장 규칙 통과, DEFINER 없음, 3줄 요약, 넓히는 권한 없음',()=>{
   for(const k of ['precheck','postcheck','snapshot'])assert.equal(checkSQL(docs[k]).baselineNull,false);
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:STEM.slice(0,14),runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,0);}
   assert.match(toDryRun(mig),/rollback;\s*$/);
   const l=docs.summary.trim().split('\n');assert.equal(l.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(l[i].startsWith(p)));
   const code=mig.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/security definer|disable row level security|alter (?:policy|table)|drop |create (?:policy|table)|\bgrant [^;]*\bto (?:anon|public|service_role)\b|\bgrant [^;]*on table\b|rtw_/i);
   assert.doesNotMatch(docs.rollback,/cascade|truncate/i);
  });

  let snap;
  await t.test('사전 확인 예, dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 예, 두 번째 apply 거절',async()=>{
   snap=(await pool.query(docs.snapshot)).rows;
   const pre=await allYes(docs.precheck),dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(docs.snapshot)).rows,snap);
   const ap=await run('apply','9972');assert.equal(ap.ok,true,ap.summary);
   const post=await allYes(docs.postcheck);assert.equal(post['records policies'],pre['records policies']);
   assert.equal((await run('apply','9973')).ok,false);
  });

  // 가상 약속 하나: 세 자리에서 약속, 기한 두 번 미룸(대체 두 번).
  const s1=await source({title:'가상 1차 회의',day:'2026-11-12',loc:'web2:meeting:11111111-1111-4111-8111-111111111111'}),s2=await source({title:'가상 2차 회의',day:'2026-11-20'}),s3=await source({title:'가상 3차 회의',day:'2026-12-03'});
  const p1=await add('점검표 공개',{due:plus(-30)});await line(p1,s1,{q:'11월 안에 공개하겠다',on:'2026-11-11',by:'가상 본부장',at:'가상 본사'});
  const p3Due=plus(-3); // 이 약속은 아래 여러 하위 시험이 함께 본다 — 넣은 날짜를 그대로 기대값으로
  const p2=await replace(p1,{src:s2,q:'12월 초로 미룬다',due:plus(-10)}),p3=await replace(p2,{src:s3,q:'한 번 더 미룬다',due:p3Due});

  await t.test('대체된 약속까지 세 번 약속이면 3번, 두 번 세지 않음, 기한 미룸 2번',async()=>{
   assert.equal((await one('select count(*)::int n from public.app_ledger_record_sources where record_id=any($1)',[[p1,p2,p3]])).n,6,'옮겨 적은 줄까지 6줄');
   const h=await history(p3);
   assert.equal(h.count,3);assert.equal(h.delays,2);assert.equal(h.lines.length,3);assert.equal(h.id,p3);assert.equal(h.due,p3Due);assert.equal(h.check,null);assert.equal(h.status,'waiting');
   assert.deepEqual(h.lines.map(l=>l.source),['가상 3차 회의','가상 2차 회의','가상 1차 회의']);
   // 아는 칸은 그대로, 모르는 칸은 null(짐작하지 않음). 말한 날을 모르면 그 글의 날짜.
   assert.deepEqual([h.lines[2].day,h.lines[2].by,h.lines[2].place,h.lines[2].quotes],['2026-11-11','가상 본부장','가상 본사',['11월 안에 공개하겠다']]);
   assert.deepEqual([h.lines[0].day,h.lines[0].by,h.lines[0].place],['2026-12-03',null,null]);
   assert.equal(h.lines[2].location,'web2:meeting:11111111-1111-4111-8111-111111111111');
   // 옛 약속을 물어도 같은 이력.
   assert.deepEqual(await history(p1),h);
   // 같은 원문이 두 곳(말)에서 나와도 한 번.
   await line(p3,s3,{q:'같은 자리의 다른 말'});
   const h2=await history(p3);assert.equal(h2.count,3);assert.deepEqual(h2.lines[0].quotes,['한 번 더 미룬다','같은 자리의 다른 말']);
  });

  await t.test('지켰다는 원문은 약속한 횟수에 넣지 않고, Claude 연결로 고친 약속도 이력이 이어진다',async()=>{
   const a=await add('회비 명세 보내기',{who:'가상지부'}),src=await source({day:'2026-12-01'}),kept=await source({day:'2026-12-09'});await line(a,src,{q:'보내겠다'});
   const v=await one(`select to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') v,ledger_id from public.app_ledger_records where id=$1`,[a]);
   const b=(await call('private.app_mcp_w_ledger_supersede($1)',[JSON.stringify({ledger_id:v.ledger_id,base_version:v.v,reason:'가상 이유',follow_up_on:plus(3)})])).result.id;
   assert.deepEqual([(await history(b)).count,(await history(b)).delays],[1,1]);
   const c=await replace(b,{status:'fulfilled',src:kept,q:'명세를 받음',reason:'새 기록에서 지켜짐'}),h=await history(c);
   assert.equal(h.status,'fulfilled');assert.equal(h.count,1);assert.deepEqual(h.lines.map(l=>[l.day,l.closed]),[['2026-12-09',true],['2026-12-01',false]]);
   // 처음부터 지킴으로 적힌 약속의 원문은 약속한 자리로 센다. 원문이 없으면 0(화면은 숫자를 그리지 않는다).
   const d=await add('이미 지킨 약속',{status:'fulfilled',who:'가상재단'});assert.equal((await history(d)).count,0);await line(d,src);assert.equal((await history(d)).count,1);
  });

  await t.test('기한 미룸: 앞당김·같은 일 묶기·저절로 붙은 확인일은 세지 않고, 새 기한 없이 미룬 것은 센다',async()=>{
   const early=await replace(await add('앞당긴 약속',{due:plus(-5),who:'가상기관'}),{due:plus(-9)});assert.equal((await history(early)).delays,0);
   const old=await add('묶인 약속',{due:plus(-40),who:'가상기관'}),rep=await add('대표 약속',{due:plus(-4),who:'가상기관'});
   for(const [x,s] of [[old,s1],[rep,s2]])await line(x,s);
   await owner(c=>c.query(`update public.app_ledger_records set validity='superseded',superseded_by=$2,supersede_reason='같은 일을 대표 기록으로 묶음' where id=$1`,[old,rep]));
   const m=await history(rep);assert.deepEqual([m.count,m.delays,m.due],[2,0,plus(-4)]);
   // 확인일 없는 약속: 트리거가 +14일(auto)을 붙인다 → 기한은 모름(null), 확인할 때만.
   const auto=await add('기한 없는 약속',{due:null,who:'가상기관'}),h=await history(auto);assert.equal(h.due,null);assert.equal(h.check,plus(14));
   const said=await history(await replace(auto,{due:plus(20)}));assert.equal(said.delays,0,'처음 말한 기한은 미룸이 아님');assert.equal(said.due,plus(20));
   const vague=await history(await replace(await add('미룬 약속',{due:plus(-6),who:'가상기관'}),{due:plus(8),basis:'auto'}));assert.deepEqual([vague.delays,vague.due,vague.check],[1,null,plus(8)]);
  });

  await t.test('같은 상대의 다른 약속: 지킴·안 지킴(기한 지남)·기다림, 됐어·폐기·대체·다른 상대는 빼고 이 약속도 뺀다',async()=>{
   const W='나 회사',me=await add('이 약속',{who:W});
   await add('지킨 것',{who:'나회사',status:'fulfilled'});await add('안 지킨 것',{who:W,due:plus(-1)});await add('오늘까지',{who:W,due:TODAY});await add('앞날',{who:W,due:plus(9)});
   await add('확인할 때 지남',{who:W,due:plus(-2),basis:'auto'});await add('어김 앞날',{who:W,status:'broken',due:plus(5)});await add('됐어',{who:W,status:'cancelled'});await add('폐기',{who:W,validity:'retired'});await add('다른 곳',{who:'다 회사'});
   const o=(await history(me)).others;
   assert.deepEqual([o.kept,o.late,o.waiting],[1,1,3]);
   assert.deepEqual(o.rows.map(r=>[r.title,r.state]),[['안 지킨 것','late'],['확인할 때 지남','waiting'],['오늘까지','waiting'],['앞날','waiting'],['지킨 것','kept']]);
  });

  await t.test('글로 복사 재료: 통화·내부 전략 줄에 표시, 그 줄에서 만들어진 제목·기한은 주지 않음',async()=>{
   const call_=await source({doc:'call_transcript',day:'2026-12-05',loc:'web2:call:22222222-2222-4222-8222-222222222222'}),secret=await source({s:'S2',day:'2026-12-06'}),open_=await source({day:'2026-12-01'});
   const a=await add('공개 제목',{due:plus(-8),who:'라 회사'});await line(a,open_);
   const b=await replace(a,{title:'통화에서 바뀐 제목',due:plus(-2),src:call_}),h=await history(b);
   assert.deepEqual(h.lines.map(l=>l.skip),['call',null]);assert.equal(h.title,'통화에서 바뀐 제목');assert.deepEqual(h.copy,{title:'공개 제목',due:null});
   const c=await replace(b,{src:secret,s:'S2'}),k=await history(c);assert.deepEqual(k.lines.map(l=>l.skip),['internal','call',null]);assert.deepEqual(k.copy,{title:'공개 제목',due:null});
   const s2=await add('전략 약속',{s:'S2',who:'라 회사'});await line(s2,open_);const z=await history(s2);assert.equal(z.lines[0].skip,'internal');assert.deepEqual(z.copy,{title:null,due:null});
   assert.deepEqual((await history(p3)).copy,{title:'점검표 공개',due:p3Due});
   // 근거만 더한 통화 줄은 앞서 적힌 제목·기한을 가리지 않는다.
   await line(a,call_);assert.equal((await history(p3)).copy.title,'점검표 공개');
  });

  await t.test('2주 뒤에 다시: 대체됨 + 확인일만 오늘 + 14일, 확인필요는 그대로, 말한 기한·횟수·미룸은 안 바뀜, 되돌리기',async()=>{
   const a=await add('미뤄 볼 약속',{due:plus(-7),validity:'needs_check',who:'마 회사'});await line(a,s1);
   const before=await rec(a),r=await close(a,'later');assert.equal(r.ok,true);assert.equal(r.status,'later');
   const o=await rec(a),x=await rec(r.id);
   assert.equal(o.validity,'superseded');assert.equal(o.superseded_by,r.id);assert.equal(o.follow_text,before.follow_text);assert.equal(o.title,before.title);
   assert.deepEqual([x.commitment_status,x.validity,x.follow_text,x.follow_up_basis],['waiting','needs_check',plus(14),'auto']);
   const h=await history(r.id);assert.deepEqual([h.count,h.delays,h.due,h.check],[1,0,plus(-7),plus(14)]);
   // 미룬 뒤 다시 미뤄도 말한 기한은 남고, 그 뒤 상대가 새 기한을 말하면 그때 한 번으로 센다.
   const again=await close(r.id,'later');assert.equal((await history(again.id)).due,plus(-7));assert.equal((await history(await replace(again.id,{due:plus(2),src:s2}))).delays,1);
   const b=await add('되돌릴 약속',{due:plus(-7),validity:'needs_check',who:'마 회사'}),n=await close(b,'later');
   await assert.rejects(undo(n.id,stranger),/LEDGER_CLOSE_NOT_FOUND/);
   await undo(n.id);const back=await rec(b);assert.deepEqual([back.validity,back.superseded_by,back.follow_text,back.commitment_status],['needs_check',null,plus(-7),'waiting']);assert.equal((await rec(n.id)).validity,'retired');
   await assert.rejects(undo(n.id),/LEDGER_CLOSE_UNDO_CHANGED/);
   const m=await close(b,'later');await owner(c=>c.query(`update public.app_ledger_records set note='가상 메모' where id=$1`,[m.id]));await assert.rejects(undo(m.id),/LEDGER_CLOSE_UNDO_CHANGED/);
   // 앞 [지킴]·[됐어]는 그대로.
   for(const [to,why] of [['fulfilled','사용자가 지킴으로 닫음'],['cancelled','사용자가 됐어로 닫음']]){const k=await add('닫을 약속',{who:'바 회사',validity:'needs_check'}),d=await close(k,to);
    assert.deepEqual([(await rec(d.id)).commitment_status,(await rec(d.id)).validity,(await rec(d.id)).follow_text,(await rec(k)).supersede_reason],[to,'current',plus(-20),why]);await undo(d.id);assert.equal((await rec(k)).validity,'needs_check');}
   for(const to of ['undo','waiting','broken','',null])await assert.rejects(close(b,to),/LEDGER_CLOSE_BAD_INPUT/);
  });

  await t.test("2주 뒤에 다시: 매달린 사건 연결(belongs_to)까지 새 약속이 이어받고, 되돌리면 옛 약속이 제 연결 그대로. 지킴·됐어는 전처럼 사건 연결을 옛 줄에 둔다",async()=>{
   const org=(await owner(c=>c.query(`insert into public.app_ledger_organizations(workspace_id,name) values($1,'가상지부') returning id`,[WS_A]))).rows[0].id;
   const ev=(await owner(c=>c.query(`insert into public.app_ledger_records(workspace_id,kind,title,event_status) values($1,'event','가상 협의','tracking') returning id`,[WS_A]))).rows[0].id;
   const tie=(id,o)=>owner(c=>c.query(`insert into public.app_ledger_links(workspace_id,record_id,target_record_id,target_organization_id,relation,note) values($1,$2,$3,$4,$5,$6)`,[WS_A,id,o.rec||null,o.org||null,o.rel,o.note||'']));
   const links=async id=>(await pool.query(`select target_record_id rec,target_organization_id org,relation rel,note from public.app_ledger_links where record_id=$1 order by relation,note`,[id])).rows;
   const make=async title=>{const id=await add(title,{who:'사 회사',due:plus(-7)});await tie(id,{rec:ev,rel:'belongs_to',note:'가상 메모'});return id;};
   const a=await make('사건으로만 조직을 아는 약속'),had=await links(a),n=await close(a,'later');
   assert.deepEqual(await links(n.id),had,'새 약속이 같은 사건에 매달린다');assert.deepEqual(await links(a),had,'옛 약속의 연결은 그대로');
   // 이 연결 때문에 '그사이 변경'으로 거절하지 않는다. 되돌린 뒤 옛 약속은 제 연결을 잃지 않고, 다시 미룰 수 있다.
   assert.equal((await undo(n.id)).id,a);assert.deepEqual(await links(a),had);assert.equal((await rec(a)).validity,'current');assert.equal((await rec(n.id)).validity,'retired');
   const again=await close(a,'later'),more=await close(again.id,'later');assert.deepEqual(await links(more.id),had,'거듭 미뤄도 이어진다');await undo(more.id);
   // 미룬 뒤 새 약속에 연결을 더했으면(그사이 변경) 전처럼 거절.
   await tie(again.id,{org,rel:'direct'});await assert.rejects(undo(again.id),/LEDGER_CLOSE_UNDO_CHANGED/);
   for(const to of ['fulfilled','cancelled']){const b=await make('닫을 약속 '+to);await tie(b,{org,rel:'direct'});const d=await close(b,to);
    assert.deepEqual((await links(d.id)).map(l=>[l.rec,l.org,l.rel]),[[null,org,'direct']],to);await undo(d.id);assert.equal((await links(b)).length,2);}
  });

  await t.test('폐기된 약속 id로 물으면 없음: 되돌린 2주 미룸의 새 약속, 폐기한 약속, 폐기한 약속으로 이어진 옛 약속',async()=>{
   const a=await add('되돌린 약속',{who:'아 회사'}),n=await close(a,'later');await undo(n.id);
   await assert.rejects(history(n.id),/LEDGER_HISTORY_NOT_FOUND/);assert.equal((await history(a)).id,a);
   const gone=await add('폐기한 약속',{who:'아 회사',validity:'retired'});await assert.rejects(history(gone),/LEDGER_HISTORY_NOT_FOUND/);
   const old=await add('옛 약속',{who:'아 회사'}),next=await replace(old,{due:plus(4)});await owner(c=>c.query(`update public.app_ledger_records set validity='retired' where id=$1`,[next]));
   await assert.rejects(history(old),/LEDGER_HISTORY_NOT_FOUND/);
  });

  await t.test('거절: 남·비로그인·운영자 기능 없는 주인·약속 아닌 기록',async()=>{
   const theirs=await add('남의 약속',{},stranger,WS_B),ev=await owner(c=>c.query(`insert into public.app_ledger_records(workspace_id,kind,title,event_status) values($1,'event','가상 사건','tracking') returning id`,[WS_A])).then(r=>r.rows[0].id);
   await assert.rejects(history(p3,stranger),/LEDGER_HISTORY_NOT_ALLOWED/);await assert.rejects(history(theirs,stranger),/LEDGER_HISTORY_NOT_ALLOWED/);
   await assert.rejects(close(theirs,'later',stranger),/LEDGER_CLOSE_NOT_ALLOWED/);
   // 기능 없는 주인의 [지킴]은 전처럼 된다(지금 화면 그대로).
   assert.equal((await close(theirs,'fulfilled',stranger)).status,'fulfilled');
   await assert.rejects(history(p3,anon),/permission denied/);await assert.rejects(call('private.app_ledger_promise_due($1,$2)',[WS_A,p3],anon),/permission denied/);
   for(const x of [theirs,ev,'00000000-0000-4000-8000-000000000000'])await assert.rejects(history(x),/LEDGER_HISTORY_NOT_FOUND/);
   await assert.rejects(history(null),/LEDGER_HISTORY_BAD_INPUT/);
   // 두 번째 주인도 기능이 켜지면 자기 것만(남의 원장은 '없음').
   await pool.query(`insert into public.app_operator_features values ('${WS_B}','full_app')`);await assert.rejects(history(p3,stranger),/LEDGER_HISTORY_NOT_FOUND/);
   assert.equal(await call('private.app_ledger_promise_due($1,$2)',[WS_A,p3],stranger),null);
  });

  await t.test('이력 읽기는 아무것도 바꾸지 않고, rollback은 앞 함수 그대로 돌린 뒤 다시 적용 가능',async()=>{
   const fp=await finger();await history(p3);assert.equal(await finger(),fp);
   await pool.query(docs.rollback);assert.deepEqual((await pool.query(docs.snapshot)).rows,snap);assert.equal(await finger(),fp);
   await allYes(docs.precheck);const ap=await run('apply','9974');assert.equal(ap.ok,true,ap.summary);await allYes(docs.postcheck);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

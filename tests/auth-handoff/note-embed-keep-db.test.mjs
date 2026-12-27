// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4980 넣은 기록 지킴이(20261223182000_note_embed_keep, 설계 docs/design/note-record-embed.md 2-6절):
// - 승인형 workflow plan·dry-run·apply 통과, dry-run은 아무것도 남기지 않음, 되돌리기 = snapshot 그대로, 다시 적용 가능.
// - 블록 세대 표시(doc.g ≥ 2)가 없는 저장이 넣은 기록을 떨어뜨리면 본문 끝에 다시 붙는다(있던 차례·한 번씩·모양 맞는 것만).
// - 표시가 있는 저장, 본문 비우기(doc null), 기록 노트·업데이트, 넣은 기록이 없던 노트는 받은 그대로.
// - 저장을 막지 않는다: 크기 검사를 넘길 때는 붙이지 않고, 모양이 틀린 본문은 지금처럼 본문 검사가 거절한다.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,MEETING_A} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261223182000',stem=version+'_note_embed_keep';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=(k,n)=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const NOTE=n=>id('a',n),REC=n=>id('d',n),READ=n=>id('f',n);
const para=text=>({type:'paragraph',content:[{type:'text',text}]});
const embed=(kind,ref,look)=>({type:'record_embed',attrs:{kind,id:ref,...(look?{look}:{})}});
const ed=(content,more={})=>({v:'ed1',...more,doc:{type:'doc',content}});
const E_MEET=embed('meeting',MEETING_A),E_NOTE=embed('note',NOTE(8),'line'),E_REC=embed('org_record',REC(1),'full'),E_READ=embed('reading',READ(1));
// 넣은 기록 셋: 맨 위 단 하나, 접기 안 하나, 맨 위 단 하나(이 차례).
const START=[para('가'),E_MEET,{type:'toggle',content:[para('접은 글'),E_NOTE]},E_REC,para('나')];

const tables=`
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
  select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
 revoke all on function private.app_my_owner_workspaces() from public;
 grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
 create table public.app_notes(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,kind text not null default 'note',
  title text,raw_text text,doc jsonb,metadata jsonb not null default '{}',updated_at timestamptz not null default '2026-12-11T00:00:00Z',deleted_at timestamptz,record_kind text,record_ref uuid,
  constraint app_notes_doc_check check (doc is null or coalesce(jsonb_typeof(doc) = 'object' and doc ->> 'v' = 'ed1' and jsonb_typeof(doc -> 'doc' -> 'content') = 'array' and octet_length(doc::text) <= 1048576, false)));
 alter table public.app_notes enable row level security;
 revoke all on public.app_notes from anon,service_role;
 create policy own on public.app_notes for all to authenticated using (workspace_id = any (array(select private.app_my_owner_workspaces()))) with check (private.app_is_workspace_owner(workspace_id));
 create policy hid on public.app_notes as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);
 -- 운영처럼 노트 표에 다른 트리거가 이미 있다(이름 차례로 먼저·나중에 도는 것 하나씩).
 create function private.fixture_touch() returns trigger language plpgsql as $$ begin return new; end $$;
 create trigger a_fixture_first before update on public.app_notes for each row execute function private.fixture_touch();
 create trigger z_fixture_last before update on public.app_notes for each row execute function private.fixture_touch();`;
const rows=`insert into public.app_notes(id,workspace_id,kind,title,raw_text,doc,record_kind,record_ref) values
  ('${NOTE(1)}','${WS_A}','note','넣은 기록이 든 노트','가 나',$1,null,null),('${NOTE(2)}','${WS_A}','note','보통 노트','글',$2,null,null),
  ('${NOTE(3)}','${WS_A}','note','4차 준비','글',$3,'report','${MEETING_A}'),('${NOTE(4)}','${WS_A}','note','서식 없는 노트','글',null,null,null),
  ('${NOTE(5)}','${WS_A}','basket',null,'업데이트',$3,null,null),('${NOTE(6)}','${WS_A}','note','모양이 섞인 노트','글',$4,null,null),
  ('${NOTE(9)}','${WS_B}','note','남의 노트','글',$1,null,null)`;
const MIXED=[E_READ,{type:'record_embed',attrs:{kind:'Tele gram!',id:NOTE(8)}},{type:'record_embed',attrs:{kind:'note',id:'x'}},{type:'record_embed'},E_READ,
 {type:'record_embed',attrs:{kind:'note',id:NOTE(7),look:'weird',extra:{deep:[1,2]}}},{type:'record_embed',attrs:{kind:'note',id:NOTE(7).toUpperCase()}},7,'글',null,
 {type:'record_embed',attrs:{kind:'record_link',id:NOTE(5),look:'line'}},{type:'record_embed',attrs:{kind:'x'.repeat(41),id:NOTE(5)}}];

test('note embed keep db: plan, dry-run, apply, unmarked saves keep embeds, marked saves pass, never blocks, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'note-embed-keep-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role; alter default privileges in schema private grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);
  await pool.query(rows,[ed(START),ed([para('글')]),ed([{type:'record_body',content:[para('결과')]},E_MEET,para('메모')]),ed(MIXED)].map(v=>JSON.stringify(v)));
  const [precheck,postcheck,snapshot,rollbackSQL,migration]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),read('supabase/migrations/'+stem+'.sql')]);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const me=fn=>as('authenticated',OWNER,fn),other=fn=>as('authenticated',STRANGER,fn);
  // 화면 저장과 같은 모양: 주인 권한(RLS)으로 본문·글자·고친 때를 한 번에 쓴다. 돌려받는 것은 저장된 본문.
  const save=(n,doc,who=me)=>who(c=>c.query('update public.app_notes set doc=$1::jsonb,raw_text=$2,updated_at=now() where id=$3 returning doc',[doc===null?null:JSON.stringify(doc),'글',NOTE(n)])).then(r=>r.rows[0]?.doc);
  const set=async(n,doc)=>{await pool.query('alter table public.app_notes disable trigger user');try{await pool.query('update public.app_notes set doc=$1::jsonb where id=$2',[doc===null?null:JSON.stringify(doc),NOTE(n)]);}finally{await pool.query('alter table public.app_notes enable trigger user');}};
  const stored=n=>pool.query('select doc from public.app_notes where id=$1',[NOTE(n)]).then(r=>r.rows[0].doc);
  const before=(await pool.query(snapshot)).rows;

  await t.test('plan: expanded rules, one trigger on notes, no definer, no grant',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,[]);assert.equal(Array.isArray(plan.review.triggers)?plan.review.triggers.length:plan.review.triggers,1);assert.deepEqual(plan.targets,[]);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.equal(Array.isArray(plan.review.grants)?plan.review.grants.length:plan.review.grants,0,'권한을 주는 줄이 없다');
   assert.doesNotMatch(code,/\brtw_|security\s+definer|\bto\s+(anon|public|service_role|authenticated)\b/i);
   assert.match(code,/before update of doc on public\.app_notes/);
  });
  await t.test('적용 전: 표시 없는 저장은 넣은 기록을 잃는다(지금 동작)',async()=>{
   assert.deepEqual(await save(1,ed([para('가 고침'),para('나')])),ed([para('가 고침'),para('나')]));
   await set(1,ed(START));
  });
  await t.test('precheck yes; dry-run leaves nothing; apply passes; second apply refused',async()=>{
   for(const r of (await pool.query(precheck)).rows)if(!['recent migrations','note triggers'].includes(r.item))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)if(r.item==='note triggers')assert.equal(r.value,'3');else assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
   const trig=(await pool.query(`select t.tgattr::text attr,(select attnum from pg_attribute where attrelid=t.tgrelid and attname='doc')::text doc from pg_trigger t where t.tgname='app_note_embed_keep'`)).rows[0];
   assert.equal(trig.attr,trig.doc,'본문 칸을 고치는 저장에서만 돈다');
  });
  await t.test('표시 없는 저장(옛 판): 떨어뜨린 넣은 기록이 본문 끝에, 있던 차례대로 붙는다',async()=>{
   const got=await save(1,ed([para('가 고침'),para('나')]));
   assert.deepEqual(got,ed([para('가 고침'),para('나'),E_MEET,E_NOTE,E_REC]));
   assert.deepEqual(await stored(1),got);
   // 그 뒤 옛 판이 또 저장해도(붙은 것을 또 떨어뜨려도) 같은 결과 — 늘어나지 않는다.
   assert.deepEqual(await save(1,ed([para('가 또 고침')])),ed([para('가 또 고침'),E_MEET,E_NOTE,E_REC]));
   // 일부를 지닌 저장(넣은 기록을 알지만 표시를 안 찍는 쓰는 곳): 없는 것만 붙는다. 접기 안에 있어도 있는 것으로 본다.
   await set(1,ed(START));
   assert.deepEqual(await save(1,ed([{type:'toggle',content:[E_REC]},para('나')])),ed([{type:'toggle',content:[E_REC]},para('나'),E_MEET,E_NOTE]));
   // 모양(look)이 달라도 같은 기록이면 있는 것.
   await set(1,ed(START));
   assert.deepEqual(await save(1,ed([embed('meeting',MEETING_A,'full'),embed('note',NOTE(8)),embed('org_record',REC(1))])),ed([embed('meeting',MEETING_A,'full'),embed('note',NOTE(8)),embed('org_record',REC(1))]));
  });
  await t.test('표시 있는 저장(넣은 기록을 아는 판): 받은 그대로 — 사람이 뺀 것은 빠진다',async()=>{
   await set(1,ed(START));
   const next=ed([para('가'),E_REC],{g:2});
   assert.deepEqual(await save(1,next),next);assert.equal((await stored(1)).g,2,'표시는 저장된 본문에 남는다');
   await set(1,ed(START));assert.deepEqual(await save(1,ed([para('다 뺌')],{g:3})),ed([para('다 뺌')],{g:3}),'더 새 판도 아는 판');
   await set(1,ed(START));assert.deepEqual(await save(1,ed([para('다 뺌')],{g:2.5})),ed([para('다 뺌')],{g:2.5}));
   for(const g of [1,0,-2,'2','x',true,null,[2],{n:2}]){
    await set(1,ed(START));
    assert.deepEqual((await save(1,ed([para('옛 판')],{g}))).doc.content,[para('옛 판'),E_MEET,E_NOTE,E_REC],'표시 아님: '+JSON.stringify(g));
   }
  });
  await t.test('손대지 않는 것: 넣은 기록이 없던 노트, 같은 본문, 본문 비우기·다시 채우기, 기록 노트, 업데이트, 다른 칸 저장',async()=>{
   assert.deepEqual(await save(2,ed([para('고친 글')])),ed([para('고친 글')]));
   await set(1,ed(START));assert.deepEqual(await save(1,ed(START)),ed(START),'같은 본문을 다시 저장');
   assert.equal(await save(1,null),null,'본문 비우기(글 통째 바꾸기)는 그대로');assert.equal(await stored(1),null);
   assert.deepEqual(await save(1,ed([para('다시')])),ed([para('다시')]),'비어 있던 본문을 채우는 저장');
   assert.deepEqual(await save(4,ed([para('처음 서식')])),ed([para('처음 서식')]));
   assert.deepEqual(await save(3,ed([{type:'record_body',content:[para('결과')]}])),ed([{type:'record_body',content:[para('결과')]}]),'기록 노트는 대상 아님');
   assert.deepEqual(await save(5,ed([para('업데이트 고침')])),ed([para('업데이트 고침')]),'업데이트(kind basket)는 대상 아님');
   await set(1,ed(START));
   await me(c=>c.query(`update public.app_notes set title='제목만',metadata='{"folder":"모음"}' where id=$1`,[NOTE(1)]));
   assert.deepEqual(await stored(1),ed(START));
   // 종류가 바뀌는 저장(노트 → 기록 노트)은 대상 아님.
   assert.deepEqual((await me(c=>c.query(`update public.app_notes set doc=$1::jsonb,record_kind='report' where id=$2 returning doc`,[JSON.stringify(ed([para('바뀜')])),NOTE(1)]))).rows[0].doc,ed([para('바뀜')]));
   await pool.query('update public.app_notes set record_kind=null where id=$1',[NOTE(1)]);
  });
  await t.test('모양 맞는 것만, 같은 기록은 한 번만, 모양 칸은 아는 값만 — 종류는 낱말 모양이면 지킨다(뒤에 늘 종류 포함)',async()=>{
   const got=await save(6,ed([para('옛 판 저장')]));
   assert.deepEqual(got,ed([para('옛 판 저장'),E_READ,embed('note',NOTE(7)),embed('record_link',NOTE(5),'line')]));
  });
  await t.test('저장을 막지 않는다: 크기 검사를 넘기면 붙이지 않고, 틀린 본문은 지금처럼 거절된다',async()=>{
   await set(1,ed(START));
   const filler=n=>ed([para('가'.repeat(n))]);
   let n=349400;while(Buffer.byteLength(JSON.stringify(filler(n)))<1048576-120)n+=1;while(Buffer.byteLength(JSON.stringify(filler(n)))>1048576-60)n-=1;
   const nearly=filler(n),bytes=(await pool.query('select octet_length($1::jsonb::text) n',[JSON.stringify(nearly)])).rows[0].n;
   assert.ok(bytes<=1048576&&bytes>1048576-400,'시험 본문이 상한 바로 아래: '+bytes);
   assert.deepEqual(await save(1,nearly),nearly,'붙이면 상한을 넘으므로 받은 그대로 저장');
   await set(1,ed(START));
   await assert.rejects(save(1,ed([para('가'.repeat(360000))])),{code:'23514'},'상한을 넘는 본문은 지금처럼 거절');
   await assert.rejects(save(1,{v:'ed1',doc:{type:'doc',content:'글'}}),{code:'23514'},'모양이 틀린 본문을 고쳐서 받지 않는다');
   await assert.rejects(save(1,{v:'ed0',doc:{type:'doc',content:[]}}),{code:'23514'});
   await assert.rejects(save(1,[1,2]),{code:'23514'});
   assert.deepEqual(await stored(1),ed(START),'거절된 저장은 아무것도 바꾸지 않는다');
   // 옛 본문 안쪽이 이상해도(배열 안 글자·숫자) 저장은 된다.
   await set(1,{v:'ed1',doc:{type:'doc',content:[1,'글',null,[E_MEET],{type:'record_embed',attrs:'x'},{content:{type:'record_embed',attrs:{kind:'reading',id:READ(1)}}}]}});
   assert.deepEqual(await save(1,ed([para('고침')])),ed([para('고침'),E_MEET,E_READ]));
  });
  await t.test('저장을 막지 않는다: 상한 가까이 많은 칸·아주 깊은 접기에서도 짧은 제한 시간 안에 저장된다',async()=>{
   // 옛 본문에 서로 다른 칸 5,000개(약 0.7MB), 표시 없는 새 본문에는 그 가운데 절반만: 견줄 짝이 가장 많은 모양.
   const many=Array.from({length:5000},(_,i)=>embed('note',id('e',i)));
   const quick=(n,doc)=>me(async c=>{await c.query("set local statement_timeout='3s'");return (await c.query('update public.app_notes set doc=$1::jsonb where id=$2 returning doc',[JSON.stringify(doc),NOTE(n)])).rows[0].doc;});
   await set(1,ed(many));
   const got=await quick(1,ed(many.filter((_,i)=>i%2)));
   assert.deepEqual(got.doc.content,[...many.filter((_,i)=>i%2),...many.filter((_,i)=>!(i%2))]);
   await set(1,ed(many));assert.equal((await quick(1,ed([para('다 떨어뜨림')]))).doc.content.length,5001);
   let deep=E_MEET;for(let i=0;i<1500;i++)deep={type:'toggle',content:[deep]};
   await set(1,ed([deep]));assert.deepEqual((await quick(1,ed([para('옛 판')]))).doc.content,[para('옛 판'),E_MEET]);
  });
  await t.test('권한: 남은 내 노트를 못 고치고(RLS 그대로), 함수는 아무도 직접 못 부른다',async()=>{
   await set(1,ed(START));
   assert.equal(await save(1,ed([para('남이 고침')]),other),undefined);assert.deepEqual(await stored(1),ed(START));
   assert.deepEqual((await save(9,ed([para('남의 옛 판')]),other)).doc.content,[para('남의 옛 판'),E_MEET,E_NOTE,E_REC],'남도 자기 노트는 같은 보호');
   for(const role of ['authenticated','anon','service_role'])assert.equal((await pool.query(`select has_function_privilege($1,'private.app_note_embed_keep()','execute') ok`,[role])).rows[0].ok,false,role);
   await assert.rejects(as('anon',null,c=>c.query('update public.app_notes set doc=null where id=$1',[NOTE(1)])),{code:'42501'});
  });
  await t.test('되돌리기: 지킴이만 지우고 앞 모양 그대로, 다시 적용',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await set(1,ed(START));assert.deepEqual(await save(1,ed([para('지킴이 없음')])),ed([para('지킴이 없음')]));
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);
   await set(1,ed(START));assert.deepEqual((await save(1,ed([para('다시 지킴')]))).doc.content,[para('다시 지킴'),E_MEET,E_NOTE,E_REC]);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

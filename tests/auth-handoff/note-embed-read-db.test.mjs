// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4980 노트 본문에 넣은 기록 읽기 DB(20261223181000_note_embed_read, 설계 docs/design/note-record-embed.md 3절):
// - 승인형 workflow plan·dry-run·apply 통과, dry-run은 아무것도 남기지 않음, 되돌리기 = snapshot 그대로, 다시 적용 가능.
// - 글은 부른 사람 RLS로만(INVOKER): 주인은 자기 것, 남은 '없음'과 같은 답, 비로그인·service_role은 못 부름.
// - 휴지통은 상태와 제목만(글 없음), 없음·남의 것·영구 삭제는 같은 답, 앞 300자·전체 글 상한·한 번 50개·전체 글 3개.
// - 고르기 목록: 종류마다 최근 20개, 찾는 말은 띄어쓰기·대소문자 무시, 글(본문)은 답하지 않음.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,ORG_A,ORG_B,MEETING_A,MEETING_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261223181000',stem=version+'_note_embed_read';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=(k,n)=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const NOTE=n=>id('a',n),REC=n=>id('d',n),READ=n=>id('f',n),MEET=n=>id('5',n),ORG_T=id('3',1);
const note=(n,more={})=>({type:'note',ref:NOTE(n),...more}),rec=(n,more={})=>({type:'org_record',ref:REC(n),...more}),reading=(n,more={})=>({type:'reading',ref:READ(n),...more}),
 meet=(ref,more={})=>({type:'meeting',ref,...more});
const para=text=>({type:'paragraph',content:[{type:'text',text}]}),ed=content=>JSON.stringify({v:'ed1',doc:{type:'doc',content}});
const LONG='가나다라마 '.repeat(80).trim(); // 479자
const BIG=ed([para('큰'.repeat(40000))]); // 12만 바이트 남짓

// 운영과 같은 모양: 다섯 표 모두 주인 정책 + 휴지통 숨김(restrictive). 조직 기록은 조직을 거쳐 주인을 본다.
const tables=`
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
  select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
 revoke all on function private.app_my_owner_workspaces() from public;
 grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
 create function private.app_is_owner_organization(p uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.app_suborganizations o where o.id=p and o.workspace_id=any(array(select private.app_my_owner_workspaces()))) $$;
 revoke all on function private.app_is_owner_organization(uuid) from public;
 grant execute on function private.app_is_owner_organization(uuid) to authenticated,service_role;
 create function private.app_tie_line(p_text text) returns text language sql immutable security invoker set search_path='' as $$
  select nullif(pg_catalog.btrim(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.left(coalesce(p_text, ''), 4000), '[[:cntrl:][:space:]]+', ' ', 'g')), 300)), '') $$;
 revoke all on function private.app_tie_line(text) from public,anon,authenticated,service_role;
 alter table public.app_suborganizations add column deleted_at timestamptz;
 alter table public.app_meetings add column series_name text,add column meeting_at timestamptz,add column updated_at timestamptz not null default '2026-12-10T00:00:00Z',
  add column transcript_text text,add column notes text,add column next_plan text,add column deleted_at timestamptz;
 create table public.app_notes(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,kind text not null default 'note',
  title text,raw_text text,doc jsonb,metadata jsonb not null default '{}',updated_at timestamptz not null default '2026-12-11T00:00:00Z',
  occurred_at timestamptz not null default '2026-12-05T01:00:00Z',deleted_at timestamptz,record_kind text,record_ref uuid);
 create table public.app_suborganization_updates(id uuid primary key,organization_id uuid not null references public.app_suborganizations(id) on delete cascade,
  raw_text text,detail_text text,doc jsonb,one_line text,occurred_at timestamptz default '2026-12-03T01:00:00Z',updated_at timestamptz,
  created_at timestamptz not null default '2026-12-03T02:00:00Z',deleted_at timestamptz);
 create table public.app_reading_items(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,url text,title text,site text,
  saved_at timestamptz not null default '2026-12-06T01:00:00Z',body text,updated_at timestamptz not null default '2026-12-06T02:00:00Z',
  note_id uuid references public.app_notes(id) on delete cascade,deleted_at timestamptz);
 do $$ declare t text; begin
  foreach t in array array['app_notes','app_suborganization_updates','app_suborganizations','app_meetings','app_reading_items'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from anon,service_role',t);
   execute format('create policy hid on public.%I as restrictive for all to public using (deleted_at is null) with check (deleted_at is null)',t);
  end loop;
  foreach t in array array['app_notes','app_meetings','app_reading_items'] loop
   execute format('create policy own on public.%I for all to authenticated using (workspace_id = any (array(select private.app_my_owner_workspaces())))',t);
  end loop;
 end $$;
 create policy own on public.app_suborganization_updates for all to authenticated using (private.app_is_owner_organization(organization_id));`;
const rows=`
 update public.app_suborganizations set name=case id when '${ORG_A}' then '가상지부' else '남의지부' end;
 insert into public.app_suborganizations(id,workspace_id,name,deleted_at) values ('${ORG_T}','${WS_A}','휴지통 지부',now());
 update public.app_meetings set title=case id when '${MEETING_A}' then '4차 준비' else '남의 보고' end,meeting_at='2026-12-04T01:00:00Z',
  transcript_text=case id when '${MEETING_A}' then '결과 글 첫 줄' else '남의 결과' end,notes=case id when '${MEETING_A}' then '특이한 점' end,next_plan=case id when '${MEETING_A}' then '다음에 할 일' end;
 insert into public.app_meetings(id,workspace_id,title,series_name,meeting_at,transcript_text,deleted_at) values
  ('${MEET(2)}','${WS_A}',null,'주간 회의','2026-12-08T01:00:00Z','거울 노트 없는 보고',null),('${MEET(3)}','${WS_A}','휴지통 보고',null,'2026-12-09T01:00:00Z','지운 글',now());
 insert into public.app_notes(id,workspace_id,kind,title,raw_text,doc,metadata,deleted_at,record_kind,record_ref) values
  ('${NOTE(1)}','${WS_A}','note','생각 노트','${LONG}','${ed([para(LONG)])}','{"folder_id":"f-1","folder":"모음"}',null,null,null),
  ('${NOTE(2)}','${WS_A}','note','  ',E'첫 줄 제목\\n둘째 줄',null,'{}',null,null,null),
  ('${NOTE(3)}','${WS_A}','note','휴지통 노트','지운 노트의 글','${ed([para('지운 노트의 글')])}','{"folder_id":"f-9","folder":"잠글 폴더"}',now(),null,null),
  ('${NOTE(4)}','${WS_A}','basket','잊지 말기','업데이트 글',null,'{}',null,null,null),
  ('${NOTE(5)}','${WS_A}','note','4차 준비','거울 글','${ed([{type:'record_line',content:[{type:'text',text:'한 줄'}]},{type:'record_body',content:[para('서식 있는 결과')]},para('보고 밖 메모')])}','{}',null,'report','${MEETING_A}'),
  ('${NOTE(6)}','${WS_A}','note','직접 쓴 글','내가 쓴 본문','${ed([para('내가 쓴 본문')])}','{"folder_id":"f-2"}',null,null,null),
  ('${NOTE(7)}','${WS_A}','note','큰 노트','${'긴'.repeat(20500)}','${BIG}','{}',null,null,null),
  ('${NOTE(9)}','${WS_B}','note','남의 노트','남의 글','${ed([para('남의 글')])}','{}',null,null,null);
 insert into public.app_suborganization_updates(id,organization_id,raw_text,detail_text,doc,one_line,updated_at,deleted_at) values
  ('${REC(1)}','${ORG_A}',E'간담회 기록\\n둘째 줄','자세한 내용',null,null,null,null),
  ('${REC(2)}','${ORG_A}','긴 기록 글',null,'${ed([para('서식 기록')])}','한 줄 요약','2026-12-07T00:00:00Z',null),
  ('${REC(3)}','${ORG_A}','지운 기록',null,null,null,null,now()),('${REC(4)}','${ORG_T}','휴지통 지부의 기록',null,null,null,null,null),
  ('${REC(9)}','${ORG_B}','남의 기록',null,null,null,null,null);
 insert into public.app_reading_items(id,workspace_id,url,title,site,body,note_id,saved_at,deleted_at) values
  ('${READ(1)}','${WS_A}','https://example.test/a','걷기 좋은 도시','가상신문','기사 본문 글',null,'2026-12-06T01:00:00Z',null),
  ('${READ(2)}','${WS_A}',null,null,null,null,'${NOTE(6)}','2026-12-07T01:00:00Z',null),
  ('${READ(3)}','${WS_A}','https://example.test/c','지운 글','가상잡지','지운 본문',null,'2026-12-05T01:00:00Z',now()),
  ('${READ(4)}','${WS_A}',null,null,null,null,'${NOTE(3)}','2026-12-04T01:00:00Z',null),
  ('${READ(5)}','${WS_A}','https://example.test/e',null,'100%_가상',null,null,'2026-12-03T01:00:00Z',null),
  ('${READ(9)}','${WS_B}','https://example.test/z','남의 글','남의 신문','남의 본문',null,'2026-12-06T01:00:00Z',null);`;

test('note embed read db: plan, dry-run, apply, owner reads, trash and gone, limits, pick, privileges, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'note-embed-read-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  // 운영과 같은 함수 기본 권한(새 함수에 API 역할 실행권이 딸려 옴)에서도 회수되는지 본다.
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role; alter default privileges in schema private grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);await pool.query(rows);
  const [precheck,postcheck,snapshot,rollbackSQL,migration]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),read('supabase/migrations/'+stem+'.sql')]);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const me=fn=>as('authenticated',OWNER,fn),other=fn=>as('authenticated',STRANGER,fn);
  const call=(who,sql,args)=>who(c=>c.query('select '+sql+' r',args)).then(r=>r.rows[0].r);
  const embed=(refs,who=me)=>call(who,'public.app_embed_read($1::jsonb)',[JSON.stringify(refs)]).then(r=>r.rows);
  const pick=(q,kind,who=me)=>call(who,'public.app_embed_pick($1,$2)',[q,kind]).then(r=>r.rows);
  const bad=(p,message='EMBED_BAD_INPUT',code='22023')=>assert.rejects(p,e=>{assert.equal(e.message,message);assert.equal(e.code,code);return true;});
  const before=(await pool.query(snapshot)).rows;

  await t.test('plan: expanded rules, one definer helper, no table touched',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,['private.app_embed_hidden']);assert.deepEqual(plan.targets,[]);
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\brtw_|\bto\s+(anon|public|service_role)\b|\b(insert|update|delete)\b(?![^;]*schema_migrations)/i,'쓰기 없음(기록 1행만)');
   assert.doesNotMatch(code,/app_collab_|app_feed_|app_call|telegram/i,'공유·통화·텔레그램 길 없음');
  });
  await t.test('precheck yes; dry-run leaves nothing; apply passes; second apply refused',async()=>{
   for(const r of (await pool.query(precheck)).rows)if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const r of (await pool.query(postcheck)).rows)if(r.item!=='RLS still on for the five tables')assert.equal(r.value,'아니오',r.item);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('주인: 물은 차례 그대로, 제목·날짜·판·앞 300자',async()=>{
   const got=await embed([reading(1),note(1),rec(1),meet(MEETING_A),note(2),rec(2),meet(MEET(2)),reading(5)]);
   assert.deepEqual(got.map(r=>[r.type,r.ref,r.state]),[['reading',READ(1),'live'],['note',NOTE(1),'live'],['org_record',REC(1),'live'],['meeting',MEETING_A,'live'],
    ['note',NOTE(2),'live'],['org_record',REC(2),'live'],['meeting',MEET(2),'live'],['reading',READ(5),'live']]);
   const [rd,n1,r1,m1,n2,r2,m2,rd5]=got;
   assert.deepEqual([n1.title,n1.head,n1.more,n1.folder_id,n1.folder,n1.rev!=null,n1.at!=null,'doc' in n1,'text' in n1],['생각 노트',LONG.slice(0,300),true,'f-1','모음',true,true,false,false]);
   assert.deepEqual([n2.title,n2.head,n2.more,n2.folder_id??null],['첫 줄 제목','첫 줄 제목\n둘째 줄',false,null]);
   assert.deepEqual([r1.title,r1.head,r1.more,'lead' in r1],['가상지부 · 간담회 기록','간담회 기록\n둘째 줄\n자세한 내용',false,false]);
   assert.equal(new Date(r1.rev).toISOString(),'2026-12-03T02:00:00.000Z','고친 적 없으면 만든 때가 판');
   assert.deepEqual([r2.title,new Date(r2.rev).toISOString()],['가상지부 · 한 줄 요약','2026-12-07T00:00:00.000Z']);
   assert.deepEqual([m1.title,m1.head],['4차 준비','결과 글 첫 줄\n\n특이사항\n특이한 점\n\n다음 할 일\n다음에 할 일']);
   assert.deepEqual([m2.title,m2.head],['주간 회의','거울 노트 없는 보고']);
   assert.deepEqual([rd.title,rd.sub,rd.head,rd.note_id??null],['걷기 좋은 도시','가상신문','기사 본문 글',null]);
   assert.deepEqual([rd5.title,rd5.sub??null,rd5.head,rd5.more],['100%_가상',null,'',false],'제목이 없으면 사이트 이름이 제목(작은 글자로 또 쓰지 않는다)');
  });
  await t.test('head:false는 제목·상태만, 같은 것을 두 번 물으면 두 번 답한다',async()=>{
   const got=await embed([note(1,{head:false}),note(1)]);
   assert.deepEqual(Object.keys(got[0]).sort(),['at','folder','folder_id','ref','rev','state','title','type']);
   assert.equal(got[1].head.length,300);
  });
  await t.test('전체 글: 서식은 10만 바이트까지, 넘으면 글자 2만 자와 잘림 표시',async()=>{
   const [n1,big,r2]=await embed([note(1,{full:true}),note(7,{full:true}),rec(2,{full:true})]);
   assert.deepEqual(n1.doc,JSON.parse(ed([para(LONG)])));assert.equal('text' in n1,false);
   assert.deepEqual(['doc' in big,big.text.length,big.cut],[false,20000,true]);
   assert.deepEqual([r2.doc,r2.lead],[JSON.parse(ed([para('서식 기록')])),'긴 기록 글']);
   const [r1,m1,m2]=await embed([rec(1,{full:true}),meet(MEETING_A,{full:true}),meet(MEET(2),{full:true})]);
   assert.deepEqual([r1.text,r1.cut,r1.lead,'doc' in r1],['간담회 기록\n둘째 줄\n자세한 내용',false,'간담회 기록\n둘째 줄',false]);
   assert.deepEqual(m1.doc,JSON.parse(ed([para('서식 있는 결과')])),'사업 보고 서식은 거울 노트의 결과 블록에서(보고 밖 메모는 빼고)');
   assert.deepEqual([m2.text,m2.cut,'doc' in m2],['거울 노트 없는 보고',false,false]);
   const [rd,rd2]=await embed([reading(1,{full:true}),reading(2,{full:true})]);
   assert.deepEqual([rd.text,rd.cut],['기사 본문 글',false]);
   assert.deepEqual([rd2.title,rd2.note_id,rd2.folder_id,rd2.doc,'sub' in rd2],['직접 쓴 글',NOTE(6),'f-2',JSON.parse(ed([para('내가 쓴 본문')])),false],'직접 쓴 글은 그 노트의 글');
  });
  await t.test('휴지통: 상태와 제목만, 글은 없다(전체 글로 물어도)',async()=>{
   const got=[...await embed([note(3,{full:true}),rec(3,{full:true}),rec(4)]),...await embed([meet(MEET(3),{full:true}),reading(3,{full:true}),reading(4,{full:true})])];
   assert.deepEqual(got,[{type:'note',ref:NOTE(3),state:'trash',title:'휴지통 노트',folder_id:'f-9',folder:'잠글 폴더'},{type:'org_record',ref:REC(3),state:'trash',title:'가상지부 · 지운 기록'},
    {type:'org_record',ref:REC(4),state:'trash',title:'휴지통 지부 · 휴지통 지부의 기록',via:'organization'},{type:'meeting',ref:MEET(3),state:'trash',title:'휴지통 보고'},
    {type:'reading',ref:READ(3),state:'trash',title:'지운 글'},{type:'reading',ref:READ(4),state:'trash',title:'휴지통 노트',via:'note',folder_id:'f-9',folder:'잠글 폴더'}],
    '담긴 곳(조직·노트)이 휴지통이면 via로 알리고, 노트는 잠금 판정에 쓸 폴더 칸도 함께 온다');
  });
  await t.test('없음·남의 것·다른 종류는 모두 같은 답(글자 없음)',async()=>{
   const gone=(type,ref)=>({type,ref,state:'gone'});
   assert.deepEqual(await embed([note(9,{full:true}),note(99),note(4),rec(9),rec(99),meet(MEETING_B,{full:true}),reading(9),reading(99)]),
    [gone('note',NOTE(9)),gone('note',NOTE(99)),gone('note',NOTE(4)),gone('org_record',REC(9)),gone('org_record',REC(99)),gone('meeting',MEETING_B),gone('reading',READ(9)),gone('reading',READ(99))]);
   // 남이 내 것을 물어도 같다 — 살아 있는 것도, 휴지통 것도(제목조차 없음).
   assert.deepEqual(await embed([note(1,{full:true}),note(3),rec(1),rec(3),meet(MEETING_A),meet(MEET(3)),reading(1),reading(3),reading(2)],other),
    [gone('note',NOTE(1)),gone('note',NOTE(3)),gone('org_record',REC(1)),gone('org_record',REC(3)),gone('meeting',MEETING_A),gone('meeting',MEET(3)),gone('reading',READ(1)),gone('reading',READ(3)),gone('reading',READ(2))]);
   assert.equal((await embed([note(9)],other))[0].title,'남의 노트','남은 자기 것만 읽는다');
   assert.equal((await embed([{type:'NOTE'.toLowerCase(),ref:NOTE(1).toUpperCase()}]))[0].ref,NOTE(1),'id는 소문자로 맞춘다');
  });
  await t.test('상한과 모양: 1~50개, 전체 글은 한 번에 3개, 모르는 종류·id 모양·칸 모양은 거절',async()=>{
   await bad(embed([]));await bad(embed(Array.from({length:51},(_,i)=>note(i+100))));
   assert.equal((await embed(Array.from({length:50},(_,i)=>note(i+100)))).length,50);
   await bad(embed([note(1,{full:true}),note(2,{full:true}),rec(1,{full:true}),rec(2,{full:true})]));
   assert.equal((await embed([note(1,{full:true}),note(2,{full:true}),rec(1,{full:true}),rec(2,{full:false})])).length,4);
   for(const one of [{type:'memo',ref:NOTE(1)},{type:'telegram',ref:NOTE(1)},{type:'event',ref:'abc'},{type:'note',ref:'x'},{type:'note'},{ref:NOTE(1)},'note',null,
    {type:'note',ref:NOTE(1),full:'true'},{type:'note',ref:NOTE(1),head:0},{type:'note',ref:NOTE(1)+' '}])await bad(embed([one]));
   await bad(call(me,'public.app_embed_read($1::jsonb)',[JSON.stringify({type:'note',ref:NOTE(1)})]));await bad(call(me,'public.app_embed_read(null)',[]));
  });
  await t.test('고르기 목록: 종류마다 최근 것, 휴지통·남의 것 없음, 글(본문)은 답하지 않는다',async()=>{
   const list=await pick('','');
   // 조직 기록 → 사업 보고 → 저장한 글, 종류 안에서는 최근 것부터(같은 때면 id 큰 것부터). 휴지통 지부의 기록·휴지통 노트를 가리키는 줄은 없다.
   assert.deepEqual(list.map(r=>[r.type,r.ref]),[['org_record',REC(2)],['org_record',REC(1)],['meeting',MEET(2)],['meeting',MEETING_A],
    ['reading',READ(2)],['reading',READ(1)],['reading',READ(5)]]);
   const keys=new Set(list.flatMap(r=>Object.keys(r)));for(const k of keys)assert.ok(['type','ref','title','sub','at','note_id','folder_id','folder'].includes(k),k);
   assert.deepEqual(list.find(r=>r.ref===READ(2)),{type:'reading',ref:READ(2),title:'직접 쓴 글',at:list.find(r=>r.ref===READ(2)).at,note_id:NOTE(6),folder_id:'f-2'});
   assert.deepEqual(list.find(r=>r.ref===REC(2)).title,'가상지부 · 한 줄 요약');
   assert.deepEqual((await pick('걷기좋은','')).map(r=>r.ref),[READ(1)],'띄어쓰기를 가리지 않는다');
   assert.deepEqual((await pick('  걷기  좋은 ','reading')).map(r=>r.ref),[READ(1)]);
   assert.deepEqual((await pick('가상지부','org_record')).map(r=>r.ref).sort(),[REC(1),REC(2)]);
   assert.deepEqual((await pick('주간','meeting')).map(r=>r.ref),[MEET(2)]);
   assert.deepEqual((await pick('100%_','')).map(r=>r.ref),[READ(5)],'%와 _는 글자 그대로');
   assert.deepEqual((await pick('%','')).map(r=>r.ref),[READ(5)]);assert.deepEqual(await pick('없는말',''),[]);
   assert.deepEqual((await pick('휴지통','')).length,0,'휴지통 것은 나오지 않는다');
   assert.deepEqual((await pick('','',other)).map(r=>r.ref).sort(),[MEETING_B,READ(9),REC(9)].sort(),'남은 자기 것만');
   await bad(pick('','note'));await bad(pick('','telegram'));await bad(pick('가'.repeat(201),''));
   assert.equal((await pick(null,null)).length,list.length);
  });
  await t.test('고르기 목록 상한: 전체는 종류마다 20개, 한 종류는 40개',async()=>{
   await pool.query(`insert into public.app_reading_items(id,workspace_id,url,title,saved_at) select ('f0000000-0000-4000-8000-0000000'||lpad((1000+g)::text,5,'0'))::uuid,'${WS_A}','https://example.test/n'||g,'묶음 '||g,
    timestamptz '2026-11-01T00:00:00Z'+g*interval '1 minute' from generate_series(1,45) g`);
   assert.equal((await pick('묶음','')).length,20);assert.equal((await pick('묶음','reading')).length,40);
   assert.equal((await pick('묶음','reading'))[0].title,'묶음 45','최근 것부터');
   await pool.query(`delete from public.app_reading_items where title like '묶음 %'`);
  });
  await t.test('권한: 읽기·고르기는 INVOKER, 비로그인·service_role은 못 부르고, 휴지통 도우미는 내 휴지통만 답한다',async()=>{
   const fn=(await pool.query(`select p.proname,p.prosecdef,p.provolatile from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname like 'app\\_embed\\_%' order by 1`)).rows;
   assert.deepEqual(fn.map(r=>[r.proname,r.prosecdef,r.provolatile]),[['app_embed_hidden',true,'s'],['app_embed_pick',false,'s'],['app_embed_read',false,'s']]);
   for(const role of ['anon','service_role']){
    await assert.rejects(as(role,null,c=>c.query('select public.app_embed_read($1::jsonb)',[JSON.stringify([note(1)])])),{code:'42501'});
    await assert.rejects(as(role,null,c=>c.query(`select public.app_embed_pick('','')`)),{code:'42501'});
    await assert.rejects(as(role,null,c=>c.query(`select private.app_embed_hidden('note','${NOTE(3)}')`)),{code:'42501'});
   }
   const hidden=(who,type,ref)=>call(who,'private.app_embed_hidden($1,$2)',[type,ref]);
   assert.deepEqual(await hidden(me,'note',NOTE(3)),{state:'trash',title:'휴지통 노트',folder_id:'f-9',folder:'잠글 폴더'});
   assert.equal(await hidden(other,'note',NOTE(3)),null,'남의 휴지통은 없음과 같다');
   assert.equal(await hidden(me,'note',NOTE(1)),null,'살아 있는 것은 답하지 않는다(글은 RLS 길로만)');
   assert.equal(await hidden(me,'note',NOTE(9)),null);assert.equal(await hidden(me,'memo',NOTE(3)),null);
   await pool.query('update public.app_notes set deleted_at=now() where id=$1',[NOTE(9)]);
   assert.equal(await hidden(me,'note',NOTE(9)),null,'남의 휴지통 노트 제목도 안 나온다');
   assert.deepEqual(await embed([note(9)]),[{type:'note',ref:NOTE(9),state:'gone'}]);
   await pool.query('update public.app_notes set deleted_at=null where id=$1',[NOTE(9)]);
  });
  await t.test('정책이 없으면 아무것도 읽지 못한다(읽기가 RLS에 기대는지)',async()=>{
   await pool.query('drop policy own on public.app_notes');
   try{assert.deepEqual(await embed([note(1,{full:true})]),[{type:'note',ref:NOTE(1),state:'gone'}]);}
   finally{await pool.query('create policy own on public.app_notes for all to authenticated using (workspace_id = any (array(select private.app_my_owner_workspaces())))');}
   assert.equal((await embed([note(1)]))[0].state,'live');
  });
  await t.test('휴지통 숨김 정책이 없어도 휴지통 글은 나오지 않는다(함수도 휴지통 밖 조건을 직접 건다)',async()=>{
   for(const tb of ['app_notes','app_suborganization_updates','app_suborganizations','app_meetings','app_reading_items'])await pool.query(`drop policy hid on public.${tb}`);
   try{
    const got=[...await embed([note(3,{full:true}),rec(3,{full:true}),rec(4)]),...await embed([meet(MEET(3),{full:true}),reading(3,{full:true}),reading(4,{full:true})])];
    assert.deepEqual(got.map(r=>[r.state,Object.keys(r).filter(k=>!['type','ref','state','title','via','folder_id','folder'].includes(k)).length]),Array(6).fill(['trash',0]));
    assert.equal((await pick('휴지통','')).length,0);assert.equal((await pick('지운','')).length,0);
   }finally{
    for(const tb of ['app_notes','app_suborganization_updates','app_suborganizations','app_meetings','app_reading_items'])await pool.query(`create policy hid on public.${tb} as restrictive for all to public using (deleted_at is null) with check (deleted_at is null)`);
   }
  });
  await t.test('되돌리기: 함수 셋만 지우고 앞 모양 그대로, 다시 적용',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await assert.rejects(me(c=>c.query('select public.app_embed_read($1::jsonb)',[JSON.stringify([note(1)])])),{code:'42883'});
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);
   assert.equal((await embed([note(1)]))[0].state,'live');
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

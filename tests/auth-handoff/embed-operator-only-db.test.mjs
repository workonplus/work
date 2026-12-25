// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4980·#5071 넣은 기록 읽기는 운영자만(20261227041000_embed_operator_only):
// - 승인형 workflow plan·dry-run·apply 통과, 되돌리기 = snapshot 그대로.
// - 운영자 기능 키(full_app)가 없는 사람은 두 함수 모두 EMBED_NOT_ALLOWED(자료를 읽기 전에), 있는 사람은 적용 전과 같은 답.
// - 남의 작업공간에 키가 있어도 내 것이 아니면 거절. 실행권은 그대로(authenticated만). 확인 줄 말고 본문은 앞 판과 글자까지 같다.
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
const version='20261227041000',stem=version+'_embed_operator_only',FIRST='20261223181000_note_embed_read';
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


const features=`
 create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id) on delete cascade,feature text not null,primary key(workspace_id,feature));
 alter table public.app_operator_features enable row level security;
 revoke all on public.app_operator_features from public,anon,authenticated,service_role;
 create function public.app_my_features() returns text[] language sql stable security definer set search_path='' as $$
  select coalesce(pg_catalog.array_agg(distinct f.feature order by f.feature),'{}'::text[]) from public.app_operator_features f where private.app_is_workspace_owner(f.workspace_id) $$;
 revoke all on function public.app_my_features() from public,anon,authenticated,service_role;
 grant execute on function public.app_my_features() to authenticated;`;
test('embed operator only db: plan, dry-run, apply, refused without full_app, same answers with it, privileges, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'embed-operator-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role; alter default privileges in schema private grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);await pool.query(rows);
  const [precheck,postcheck,snapshot,rollbackSQL,migration,first]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),read('supabase/migrations/'+stem+'.sql'),read('supabase/migrations/'+FIRST+'.sql')]);
  await pool.query(first);await pool.query(features);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const me=fn=>as('authenticated',OWNER,fn),other=fn=>as('authenticated',STRANGER,fn);
  const call=(who,sql,args)=>who(c=>c.query('select '+sql+' r',args)).then(r=>r.rows[0].r);
  const REFS=JSON.stringify([{type:'meeting',ref:MEETING_A,full:true},{type:'note',ref:'a0000000-0000-4000-8000-000000000001'},{type:'org_record',ref:'d0000000-0000-4000-8000-000000000001'},{type:'reading',ref:'f0000000-0000-4000-8000-000000000001'}]);
  const readAs=who=>call(who,'public.app_embed_read($1::jsonb)',[REFS]),pickAs=(who,q='',k='')=>call(who,'public.app_embed_pick($1,$2)',[q,k]);
  const src=()=>pool.query(`select proname,prosrc from pg_proc where proname in ('app_embed_read','app_embed_pick') order by 1`).then(r=>r.rows);
  const before=(await pool.query(snapshot)).rows,bodies=await src(),wasRead=await readAs(me),wasPick=await pickAs(me);
  assert.ok(wasRead.rows.some(r=>r.state==='live'),'적용 전에는 주인이 읽는다(견줄 답)');

  await t.test('plan: expanded rules, no new definer, no grant, no table change',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.deepEqual(plan.review.definer,[]);assert.deepEqual(plan.targets,[]);
   assert.equal(Array.isArray(plan.review.grants)?plan.review.grants.length:plan.review.grants,2,'앞 판과 같은 실행권 두 줄만 다시 준다');
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\brtw_|security\s+definer|\bto\s+(anon|public|service_role)\b|insert into public\./i);
   assert.equal((code.match(/create or replace function public\.app_embed_(read|pick)\(/g)||[]).length,2);
  });
  await t.test('precheck yes; dry-run leaves nothing; apply passes; second apply refused',async()=>{
   for(const r of (await pool.query(precheck)).rows)if(!['recent migrations','full_app rows'].includes(r.item))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)if(r.item!=='full_app rows')assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('확인 줄 말고 본문은 앞 판과 글자까지 같다',async()=>{
   const now=await src();
   for(const [i,f] of now.entries()){
    const cut=f.prosrc.replace(/\n  -- 운영자 기능\(full_app\)[^\n]*\n  if not \('full_app' = any \(public\.app_my_features\(\)\)\) then\n    raise exception using errcode = '42501', message = 'EMBED_NOT_ALLOWED';\n  end if;/,'');
    assert.notEqual(cut,f.prosrc,f.proname);assert.equal(cut,bodies[i].prosrc,f.proname);
   }
  });
  await t.test('운영자 기능 키가 없으면 두 함수 모두 거절(틀린 입력이어도 같은 거절 — 자료를 읽기 전에)',async()=>{
   for(const ask of [()=>readAs(me),()=>pickAs(me),()=>call(me,'public.app_embed_read($1::jsonb)',['"x"']),()=>pickAs(me,'','nope'),()=>readAs(other)])
    await assert.rejects(ask(),e=>e.code==='42501'&&/EMBED_NOT_ALLOWED/.test(e.message));
   // 다른 키만 있거나, 남의 작업공간에만 full_app이 있어도 거절.
   await pool.query(`insert into public.app_operator_features values ('${WS_A}','calls'),('${WS_B}','full_app')`);
   await assert.rejects(readAs(me),/EMBED_NOT_ALLOWED/);await assert.rejects(pickAs(me),/EMBED_NOT_ALLOWED/);
  });
  await t.test('키가 있는 작업공간의 주인은 적용 전과 같은 답. 남의 기록은 여전히 못 읽는다(RLS 그대로)',async()=>{
   await pool.query(`insert into public.app_operator_features values ('${WS_A}','full_app')`);
   assert.deepEqual(await readAs(me),wasRead);assert.deepEqual(await pickAs(me),wasPick);
   const theirs=await readAs(other); // 남(자기 작업공간에 키 있음)이 내 기록을 물으면 모두 없음
   assert.deepEqual(theirs.rows.map(r=>r.state),['gone','gone','gone','gone']);
   assert.ok(!JSON.stringify(theirs).includes('가상'));
   await assert.rejects(call(me,'public.app_embed_read($1::jsonb)',['"x"']),/EMBED_BAD_INPUT/,'키가 있으면 입력 검사는 전과 같다');
  });
  await t.test('실행권은 그대로: authenticated만',async()=>{
   for(const [role,ok] of [['authenticated',true],['anon',false],['service_role',false]])for(const f of ['public.app_embed_read(jsonb)','public.app_embed_pick(text,text)'])
    assert.equal((await pool.query('select has_function_privilege($1,$2,$3) ok',[role,f,'execute'])).rows[0].ok,ok,role+' '+f);
   await assert.rejects(as('anon','',c=>c.query('select public.app_embed_pick($1,$2)',['',''])),/permission denied/);
  });
  await t.test('되돌리기: snapshot 그대로(본문 지문까지), 다시 적용 가능',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await src(),bodies);
   await pool.query(`delete from public.app_operator_features`);
   assert.deepEqual(await readAs(me),wasRead,'되돌리면 키 없이도 읽힌다(앞 판)');
   assert.equal((await run('apply','9994')).ok,true);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

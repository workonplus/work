// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4325 연결 지도 읽기(20261229061000_ties_map, 설계 docs/design/highlight-note-link.md 17절):
// - 승인형 workflow plan·dry-run·apply 통과, dry-run은 아무것도 남기지 않음, 되돌리기 = 앞 snapshot 그대로.
// - 둘레: 물은 기록·바로 이어진 것·한 다리 건너, 8개까지. 전체: 연결 있는 것만 다섯 칸, 칸마다 8개까지 + 남은 수.
// - 안 나오는 것: 휴지통·지워진 것·남의 것·거절 줄·확정 전 줄. 권한: 운영자 기능 없으면 거절, 남의 기록은 '없음'.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,ORG_A,PROJECT_A,MEETING_A} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261229061000',stem=version+'_ties_map',BASE=['20261222233000_record_ties','20261223183000_record_ties_more'];
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=(k,n)=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const NOTE=n=>id('a',n),HL=n=>id('b',n),MEMO=n=>id('c',n),REC=n=>id('d',n),DOC=n=>id('e',n),READ=n=>id('f',n),UPD=n=>id('8',n),LINK=n=>id('7',n);

// 끝점 표들: 함수가 읽는 칸만, 운영과 같은 주인 정책 + 휴지통 숨김 정책(restrictive).
const tables=`
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
  select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
 revoke all on function private.app_my_owner_workspaces() from public;
 grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
 alter table public.app_suborganizations add column deleted_at timestamptz;
 alter table public.app_spaces add column name text, add column status text, add column deleted_at timestamptz;
 alter table public.app_meetings add column series_name text, add column deleted_at timestamptz, add column meeting_at timestamptz default '2026-12-04T01:00:00Z';
 create table public.app_notes(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,kind text not null default 'note',
  title text,raw_text text,metadata jsonb not null default '{}',deleted_at timestamptz,record_kind text,record_ref uuid,occurred_at timestamptz not null default '2026-12-05T01:00:00Z');
 create table public.app_news_highlights(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  source_type text not null,source_id uuid not null,quote text not null,source_title text);
 create table public.app_memos(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  target_type text not null,target_id uuid not null,target_title text,body text not null);
 create table public.app_suborganization_updates(id uuid primary key,organization_id uuid not null references public.app_suborganizations(id) on delete cascade,
  raw_text text,one_line text,occurred_at timestamptz default '2026-12-03T01:00:00Z',deleted_at timestamptz);
 create table public.app_documents(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,title text,file_name text,deleted_at timestamptz);
 create table public.app_reading_items(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,url text,title text,site text,
  saved_at timestamptz not null default '2026-12-06T01:00:00Z',note_id uuid references public.app_notes(id) on delete cascade,deleted_at timestamptz);
 create table public.app_feed_items(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,hidden_at timestamptz);
 create table public.app_record_links(id uuid primary key,workspace_id uuid not null references public.app_workspaces(id) on delete cascade,note_id uuid references public.app_notes(id) on delete cascade,
  organization_id uuid references public.app_suborganizations(id),project_id uuid references public.app_spaces(id),meeting_id uuid,status text not null default 'confirmed',summary text);
 do $$ declare t text; begin
  foreach t in array array['app_notes','app_news_highlights','app_memos','app_suborganization_updates','app_documents','app_reading_items','app_feed_items','app_meetings','app_record_links','app_spaces'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from anon,service_role',t);
  end loop;
  foreach t in array array['app_notes','app_documents','app_reading_items','app_meetings'] loop
   execute format('create policy own on public.%I for all to authenticated using (private.app_is_workspace_owner(workspace_id))',t);
   execute format('create policy hid on public.%I as restrictive for all to authenticated using (deleted_at is null)',t);
  end loop;
 execute 'create policy own on public.app_news_highlights for all to authenticated using (private.app_is_workspace_owner(workspace_id))';
  execute 'create policy own on public.app_memos for all to authenticated using (private.app_is_workspace_owner(workspace_id))';
  execute 'create policy own on public.app_record_links for all to authenticated using (private.app_is_workspace_owner(workspace_id))';
  execute 'create policy own on public.app_spaces for all to authenticated using (private.app_is_workspace_owner(workspace_id))';
  execute 'create policy own on public.app_suborganization_updates for all to authenticated using (exists (select 1 from public.app_suborganizations o where o.id=organization_id))';
  execute 'grant select on public.app_spaces,public.app_meetings,public.app_suborganizations to authenticated';
 end $$;
 create table public.app_operator_features(user_id uuid,feature text);revoke all on public.app_operator_features from anon,authenticated,service_role;
 create function public.app_my_features() returns text[] language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(f.feature),'{}') from public.app_operator_features f where f.user_id=(select auth.uid()) $$;
 revoke all on function public.app_my_features() from public,anon,service_role;grant execute on function public.app_my_features() to authenticated;`;
const rows=`
 insert into public.app_operator_features values ('${OWNER}','full_app');
 update public.app_suborganizations set name='가상지부';update public.app_spaces set name='가상 사업';update public.app_meetings set title='가상 회의';
 insert into public.app_notes(id,workspace_id,title,raw_text,metadata) values ('${NOTE(1)}','${WS_A}','가운데 노트','비밀본문','{}'),('${NOTE(2)}','${WS_A}',null,E'첫 줄 제목\\n비밀본문','{"folder_id":"${id('9',1)}","folder":"보통"}'),
  ('${NOTE(3)}','${WS_A}','외톨이','글','{}'),('${NOTE(4)}','${WS_A}','휴지통 갈 노트','글','{}'),('${NOTE(9)}','${WS_B}','남의 노트','글','{}'),('${NOTE(8)}','${WS_B}','남의 노트 둘','글','{}');
 insert into public.app_notes(id,workspace_id,title,raw_text,record_kind,record_ref) values ('${NOTE(5)}','${WS_A}','가상 회의','글','report','${MEETING_A}');
 insert into public.app_notes(id,workspace_id,kind,raw_text) values ('${UPD(1)}','${WS_A}','basket','사진 기록');
 insert into public.app_suborganization_updates(id,organization_id,raw_text) values ('${REC(1)}','${ORG_A}','간담회 기록');
 insert into public.app_documents(id,workspace_id,title,file_name) values ('${DOC(1)}','${WS_A}',null,'초안.hwp');
 insert into public.app_reading_items(id,workspace_id,url,title,note_id) values ('${READ(1)}','${WS_A}','https://example.test/a','저장한 글',null),('${READ(2)}','${WS_A}',null,null,'${NOTE(1)}');
 insert into public.app_news_highlights(id,workspace_id,source_type,source_id,quote) values ('${HL(1)}','${WS_A}','note','${NOTE(2)}','노트 밑줄'),('${HL(2)}','${WS_A}','note','${NOTE(4)}','휴지통 노트의 밑줄');
 insert into public.app_record_links(id,workspace_id,note_id,organization_id,project_id,meeting_id,status) values ('${LINK(1)}','${WS_A}','${NOTE(1)}','${ORG_A}',null,null,'confirmed'),('${LINK(2)}','${WS_A}','${NOTE(1)}',null,'${PROJECT_A}',null,'suggested'),
  ('${LINK(3)}','${WS_A}','${NOTE(2)}',null,null,'${MEETING_A}','confirmed'),('${LINK(4)}','${WS_A}','${UPD(1)}',null,'${PROJECT_A}',null,'confirmed'),('${LINK(5)}','${WS_A}','${NOTE(5)}','${ORG_A}',null,null,'confirmed');`;

test('ties map db: plan, dry-run, apply, ring, whole, who is left out, permissions, rollback',{timeout:240000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'ties-map-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);await pool.query('alter table public.app_record_links add column document_id uuid');await pool.query(rows);
  for(const f of BASE)await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,sql,args=[]){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await c.query(sql,args);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const map=(type,ref,all=false,who=OWNER)=>as('authenticated',who,'select public.app_ties_map($1,$2,$3) r',[type,ref,all]).then(r=>r[0].r);
  const tie=(a,b,o={})=>pool.query('insert into public.app_record_ties(workspace_id,a_type,a_ref,a_calendar,b_type,b_ref,b_calendar,origin,status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)',[o.ws||WS_A,a[0],a[1],a[2]||null,b[0],b[1],b[2]||null,o.status==='dismissed'?'ai':'manual',o.status||'confirmed']);
  const names=(m,d)=>m.nodes.filter(n=>d===undefined||n.d===d).map(n=>n.type+':'+n.title).sort(),bad=(p,message,code)=>assert.rejects(p,e=>{assert.equal(e.message,message);assert.equal(e.code,code);return true;});
  const allYes=(list,skip=[])=>{for(const r of list)if(!skip.includes(r.item))assert.equal(r.value,'예',r.item);};
  await tie(['note',NOTE(1)],['org_record',REC(1)]);await tie(['highlight',HL(1)],['note',NOTE(1)]);await tie(['note',NOTE(1)],['event','ev1','primary']);
  await tie(['org_record',REC(1)],['note',NOTE(2)]);await tie(['reading',READ(1)],['org_record',REC(1)]);await tie(['record_link',LINK(4)],['org_record',REC(1)]);
  await tie(['note',NOTE(1)],['note',NOTE(3)],{status:'dismissed'});await tie(['note',NOTE(1)],['note',NOTE(4)]);await tie(['note',NOTE(1)],['highlight',HL(2)]);await tie(['note',NOTE(1)],['note',id('a',77)]);
  await tie(['note',NOTE(8)],['note',NOTE(9)],{ws:WS_B});
  await pool.query('update public.app_notes set deleted_at=now() where id=$1',[NOTE(4)]);

  allYes((await pool.query(precheck)).rows,['tie rows','recent migrations']);
  const before=(await pool.query(snapshot)).rows;
  assert.equal((await run('dry-run','1')).ok,true);assert.deepEqual((await pool.query(snapshot)).rows,before);
  assert.equal((await run('apply','2')).ok,true);allYes((await pool.query(postcheck)).rows);

  // 둘레.
  const ring=await map('note',NOTE(1));
  assert.deepEqual(names(ring,0),['note:가운데 노트']);
  assert.deepEqual(names(ring,1),['event:','highlight:노트 밑줄','org_record:가상지부 · 간담회 기록','organization:가상지부']);
  assert.deepEqual(names(ring,2),['note:첫 줄 제목','reading:저장한 글','record_link:가상 사업 · 사진 기록']);
  assert.deepEqual(ring.more,{});assert.equal(ring.nodes[0].d,0,'물은 기록이 맨 앞');
  const at=(m,t)=>m.nodes.findIndex(n=>n.title===t),joined=(m,a,b)=>m.edges.some(([x,y])=>(x===a&&y===b)||(x===b&&y===a));
  assert.ok(joined(ring,0,at(ring,'노트 밑줄')));assert.ok(joined(ring,at(ring,'가상지부 · 간담회 기록'),at(ring,'저장한 글')));assert.ok(!joined(ring,0,at(ring,'저장한 글')));
  assert.equal(ring.nodes.find(n=>n.type==='event').calendar,'primary');assert.equal(ring.nodes.find(n=>n.type==='record_link').place,'project');
  const marked=ring.nodes.find(n=>n.type==='highlight');assert.deepEqual([marked.home_type,marked.home_ref,marked.folder_id],['note',NOTE(2),id('9',1)],'잠금 판정에 쓰는 달린 노트의 폴더');
  assert.ok(!JSON.stringify(ring).includes('비밀본문'));
  assert.deepEqual(await map('reading',READ(2)),ring,'직접 쓴 글 줄은 그 노트');assert.deepEqual(await map('note',NOTE(5)),await map('meeting',MEETING_A),'거울 노트는 그 사업 보고');
  assert.deepEqual(names(await map('meeting',MEETING_A),1),['note:첫 줄 제목'],'거울 노트가 놓인 곳은 보고의 연결이 아니다');
  const lone=await map('note',NOTE(3));assert.deepEqual([names(lone),lone.edges],[['note:외톨이'],[]]);
  assert.equal((await map('event','ev1')).nodes[0].type,'event');

  // 전체: 연결 있는 것만, 다섯 칸.
  const whole=await map('note',NOTE(1),true);
  assert.deepEqual(names(whole),[...names(ring),'meeting:가상 회의'].sort());
  assert.deepEqual(Object.fromEntries(whole.nodes.map(n=>[n.type,n.col])),{note:2,event:5,highlight:1,org_record:3,organization:3,reading:5,record_link:4,meeting:4});
  // 많을 때: 바로 이어진 것 8개까지, 칸은 7개 + 남은 수. 물은 기록은 늘 있다.
  await pool.query(`insert into public.app_notes(id,workspace_id,title) select ('a1000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'${WS_A}','많은 노트 '||lpad(g::text,2,'0') from generate_series(1,30) g;
   insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) select '${WS_A}','note','${NOTE(1)}','note','a1000000-0000-4000-8000-'||lpad(g::text,12,'0'),'manual' from generate_series(1,12) g;
   insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) select '${WS_A}','org_record','${REC(1)}','note','a1000000-0000-4000-8000-'||lpad(g::text,12,'0'),'manual' from generate_series(13,30) g;`);
  const big=await map('note',NOTE(1)),all=await map('note',NOTE(1),true);
  assert.deepEqual([0,1,2].map(d=>big.nodes.filter(n=>n.d===d).length),[1,8,8]);
  const column=all.nodes.filter(n=>n.col===2);assert.equal(column.length,7);assert.equal(column[0].title,'가운데 노트');assert.equal(all.more['2'],32-7);
  for(const [x,y] of [...big.edges,...all.edges])assert.ok(x>=0&&y>=0&&x!==y);
  assert.ok(JSON.stringify(all).length<12000);

  // 권한.
  await bad(map('note',NOTE(1),false,STRANGER),'TIE_NOT_ALLOWED','42501');
  await pool.query(`insert into public.app_operator_features values ('${STRANGER}','full_app')`);
  await bad(map('note',NOTE(1),false,STRANGER),'TIE_NOT_FOUND','42501');assert.deepEqual(names(await map('note',NOTE(9),true,STRANGER)),['note:남의 노트','note:남의 노트 둘']);
  await bad(map('note',NOTE(9)),'TIE_NOT_FOUND','42501');await bad(map('note',NOTE(4)),'TIE_NOT_FOUND','42501');
  await bad(map('organization',ORG_A),'TIE_BAD_INPUT','22023');await bad(map('note',"x' or 1=1"),'TIE_BAD_INPUT','22023');await bad(map('note',NOTE(1),null),'TIE_BAD_INPUT','22023');
  for(const role of ['anon','service_role'])await assert.rejects(as(role,OWNER,'select public.app_ties_map($1,$2,false)',['note',NOTE(1)]),/permission denied/);

  // 기록이 많을 때(노트 5천·연결 4천·놓인 곳 2천5백): 화면 요청 제한(8초) 안. 연결 수를 기록마다 다시 세면 수십 초가 걸렸다.
  await pool.query(`insert into public.app_notes(id,workspace_id,title,raw_text) select ('a2000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'${WS_A}','가상 노트 '||g,repeat('가상 본문 ',100) from generate_series(1,5000) g;
   insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref,origin) select '${WS_A}','note','a2000000-0000-4000-8000-'||lpad(g::text,12,'0'),'note','a2000000-0000-4000-8000-'||lpad(((g*7919)%5000+1)::text,12,'0'),'manual' from generate_series(1,4000) g where g<>(g*7919)%5000+1 on conflict do nothing;
   insert into public.app_record_links(id,workspace_id,note_id,organization_id,status) select gen_random_uuid(),'${WS_A}',('a2000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'${ORG_A}','confirmed' from generate_series(1,2500) g;
   analyze;`);
  for(const whole of [false,true]){const t=Date.now(),many=await map('note','a2000000-0000-4000-8000-000000000001',whole);
   assert.ok(Date.now()-t<8000,'많을 때도 8초 안: '+(Date.now()-t)+'ms');assert.ok(many.nodes.length<=41&&JSON.stringify(many).length<12000,'많아도 41개·몇 KB');}

  await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
  assert.equal((await run('apply','3')).ok,true);allYes((await pool.query(postcheck)).rows);
 }finally{if(pool)await closePool(pool);await cluster.stop();}
});

// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4954 목록 판 견주기 DB(20261224200000_list_marks, 설계 docs/design/egress/plan.md 4.1절):
// - 표 아홉의 모든 칸(뒤에 더한 칸 포함)을 하나씩 바꾸면 그 줄 지문과 목록 판이 달라진다. 큰 글 칸은 저장 크기로.
// - 고친 시각이 그대로여도 잡는다. 휴지통에 넣으면 판에서 빠지고 되살리면 앞 판으로 돌아온다.
// - 지문 합(XOR)이 상쇄되지 않는지: 두 줄의 값을 맞바꿔도, 같은 값의 줄이 둘이어도 판이 달라진다.
// - 남의 작업공간 0줄, 작업공간은 로그인으로만, anon·service_role 실행 거절, 표 권한·정책 그대로, 적용 → 두 번째 적용 거절 → 되돌리기 → 다시 적용.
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
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261224200000',stem=version+'_list_marks';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=(k,n)=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
// 목록 → [표, 열쇠 칸, 조건]. app/list-sync.mjs·migration과 같은 이름.
const LISTS={note_folders:['app_note_folders','id',''],library_folders:['app_library_folders','id',''],library_items:['app_library_folder_items','document_id',''],documents:['app_documents','id',''],meetings:['app_meetings','id',''],
 notes:['app_notes','id',"kind='note'"],updates:['app_notes','id',"kind='basket'"],note_links:['app_record_links','id','note_id is not null'],spaces:['app_spaces','id',''],suborgs:['app_suborganizations','id','']};
const TABLES=[...new Set(Object.values(LISTS).map(l=>l[0]))];
// 큰 글 칸: 내용 대신 저장 크기로 지문에 들어간다. 여기 없는 칸은 모두 내용이 들어가야 한다.
const BIG={app_documents:['extracted_text'],app_meetings:['transcript_text','transcript_doc','notes_doc'],app_notes:['doc','raw_text']};

// 운영 모양을 흉내 낸 표: 앱·서버가 쓰는 칸들, 주인 정책 + 휴지통 숨김 정책(restrictive), 표 단위 select.
const tables=`
 drop table public.app_spaces,public.app_suborganizations,public.app_meetings cascade;
 create policy own_member on public.app_workspace_members for select to authenticated using (user_id=(select auth.uid()));
 alter table public.app_workspace_members enable row level security;grant select on public.app_workspace_members to authenticated;
 create table public.app_note_folders(id uuid primary key,workspace_id uuid not null,parent_id uuid,name text,sort_order integer default 0,created_at timestamptz default now(),updated_at timestamptz default now(),color smallint,note_sort text,record_role text,record_ref uuid,props_def jsonb,table_view jsonb,timeline_def jsonb);
 create table public.app_library_folders(id uuid primary key,workspace_id uuid not null,project_id uuid,parent_id uuid,name text,sort_order integer default 0,created_at timestamptz default now(),updated_at timestamptz default now(),color smallint,item_sort text,organization_id uuid,meeting_key text,drive_folder_id text,deleted_at timestamptz,deleted_root_id uuid);
 create table public.app_library_folder_items(document_id uuid primary key,folder_id uuid,workspace_id uuid not null,sort_order bigint,created_at timestamptz default now(),moved_at timestamptz not null default now());
 create table public.app_documents(id uuid primary key,workspace_id uuid not null,project_id uuid,meeting_id uuid,organization_id uuid,title text,category text,source text,document_date date,description text,tags text[],drive_url text,file_id text,file_name text,mime_type text,file_size bigint,
  auto_classified boolean,classification_note text,field_origin jsonb default '{}',previous_files jsonb default '[]',reclassify_needed boolean,extraction_status text,extraction_error text,extracted_at timestamptz,extracted_text text,visibility text,uploaded_by uuid,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz);
 create table public.app_meetings(id uuid primary key,workspace_id uuid not null,title text,series_name text,round_no integer,meeting_at timestamptz,activity_kind text,project_id uuid,business_area_id uuid,business_area_none boolean,location text,attendees text,next_plan text,result_status text,finalized_at timestamptz,decisions text,notes text,
  notes_doc jsonb,transcript_text text,transcript_doc jsonb,report_group text,attendee_count integer,created_by uuid,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz);
 create table public.app_notes(id uuid primary key,workspace_id uuid not null,kind text not null default 'note',title text,raw_text text,doc jsonb,occurred_at timestamptz,created_at timestamptz default now(),updated_at timestamptz default now(),archived_at timestamptz,ai_export_allowed boolean default true,attachments jsonb default '[]',
  metadata jsonb default '{}',tags text[] default '{}',props jsonb,parent_note_id uuid,record_kind text,record_ref uuid,created_by uuid,deleted_at timestamptz);
 create table public.app_record_links(id uuid primary key,workspace_id uuid not null,note_id uuid,task_id uuid,status text,summary text,origin text,project_id uuid,organization_id uuid,meeting_id uuid,document_id uuid,bundle_id uuid,created_at timestamptz default now());
 create table public.app_spaces(id uuid primary key,workspace_id uuid not null,name text,status text,parent_id uuid,owner_id uuid,sort_order integer,metadata jsonb default '{}',created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz,deleted_root_id uuid);
 create table public.app_suborganizations(id uuid primary key,workspace_id uuid not null,name text,aliases text[],active boolean,sort_order integer,list_no integer,created_by uuid,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz);
 do $$ declare t text;begin
  foreach t in array array['${TABLES.join("','")}'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,service_role,authenticated',t);execute format('grant select on public.%I to authenticated',t);
   execute format('create policy own on public.%I for all to authenticated using (private.app_is_workspace_owner(workspace_id))',t);
   if exists(select 1 from pg_attribute where attrelid=('public.'||t)::regclass and attname='deleted_at') then execute format('create policy hid on public.%I as restrictive for all to authenticated using (deleted_at is null)',t);end if;
  end loop;end $$;`;
const long=n=>Array.from({length:n},(_,i)=>String.fromCharCode(0xac00+((i*7919+n)%11172))).join('');
async function seed(pool){
 const q=(sql,args)=>pool.query(sql,args);
 for(const t of TABLES){
  const key=t==='app_library_folder_items'?'document_id':'id';
  for(const [ws,k] of [[WS_A,'0'],[WS_A,'0'],[WS_A,'a'],[WS_A,'f'],[WS_B,'b']].map((x,i)=>[x[0],[x[1],i]]))await q(`insert into public.${t}(${key},workspace_id) values($1,$2)`,[id(k[0],k[1]+1),ws]);
 }
 await q("update public.app_notes set raw_text=$1,doc=$2",[long(3000),JSON.stringify({type:'doc',content:[{text:long(2000)}]})]);
 await q("update public.app_notes set kind='basket',raw_text='짧은 글' where id=any($1)",[[id('0',2),id('f',4)]]);
 await q("update public.app_record_links set note_id=$1 where id<>$2",[id('a',3),id('0',1)]);
 await q('update public.app_documents set extracted_text=$1',[long(9000)]);
 await q('update public.app_meetings set transcript_text=$1',[long(5000)]);
}

test('list marks db: every column counted, trash and owners, no cancelling, plan, dry-run, apply, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'list-marks-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  // 운영과 같은 함수 기본 권한(새 public 함수에 API 역할 실행권이 딸려 옴)에서도 회수되는지 본다.
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);await seed(pool);
  const [precheck,postcheck,snapshot,rollbackSQL,migration]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),read('supabase/migrations/'+stem+'.sql')]);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const stamp=(names=Object.keys(LISTS),who=OWNER,role='authenticated')=>as(role,who,c=>c.query('select public.app_list_stamp($1) s',[names])).then(r=>r.rows[0].s);
  // PostgREST가 계산 칸을 고르는 모양 그대로("표"."함수").
  const marks=(name,who=OWNER)=>{const [table,key,cond]=LISTS[name];return as('authenticated',who,c=>c.query(`select "public"."${table}"."${key}" k,"public"."${table}"."${table}_mark" m from "public"."${table}"${cond?' where '+cond:''}`)).then(r=>new Map(r.rows.map(x=>[x.k,x.m])));};
  // 앱이 세는 법(app/list-sync.mjs)과 같은 계산.
  const count=map=>{let x=0n;const b={};for(const [k,m] of map){const v=BigInt('0x'+m);x^=v;b[k[0]]=(b[k[0]]??0n)^v;}return {n:map.size,x:BigInt.asIntN(64,x).toString(),b:Object.fromEntries(Object.entries(b).map(([k,v])=>[k,BigInt.asIntN(64,v).toString()]))};};
  const admin=async(sql,args)=>{const c=await pool.connect();try{await c.query('set session_replication_role=replica');await c.query(sql,args);}finally{await c.query('set session_replication_role=default');c.release();}};
  const before=(await pool.query(snapshot)).rows;

  await t.test('plan: 확장 규칙 통과, DEFINER 없음, 회수가 먼저',()=>{
   for(const mode of ['dry-run','apply']){const plan=prepareMigration({mode,version,runId:'1',root});assert.ok(plan&&!plan.rejected,JSON.stringify(plan).slice(0,400));assert.equal(plan.rules,'expanded');assert.deepEqual(plan.review.definer,[]);}
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\brtw_|\bto\s+(anon|public|service_role)\b|security definer/i);
   assert.ok(code.lastIndexOf('revoke all on function')<code.indexOf('grant execute on function'));
  });
  await t.test('precheck 예, dry-run은 아무것도 남기지 않음, 적용, 두 번째 적용 거절',async()=>{
   const pre=(await pool.query(precheck)).rows;
   for(const r of pre)if(!/hash|recent/.test(r.item))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   const old=Object.fromEntries(pre.map(r=>[r.item,r.value]));
   for(const r of (await pool.query(postcheck)).rows)assert.equal(r.value,/hash/.test(r.item)?old[r.item]:'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });

  await t.test('판 = 줄 지문을 앱이 센 것과 같다(목록 열 개, 조건까지)',async()=>{
   const s=await stamp();assert.deepEqual(Object.keys(s).sort(),Object.keys(LISTS).sort());
   for(const name of Object.keys(LISTS)){const m=await marks(name);assert.ok([...m.values()].every(v=>/^[0-9a-f]{16}$/.test(v)),name);assert.deepEqual(s[name],count(m),name);}
   assert.deepEqual([s.notes.n,s.updates.n,s.note_links.n,s.library_items.n],[2,2,3,4]);
   assert.deepEqual(await stamp(['note_folders','없는 목록','note_folders','app_notes; select 1']),{note_folders:s.note_folders},'모르는 이름은 뺀다');
   assert.deepEqual(await stamp([]),{});assert.deepEqual(await stamp(null),{});
  });

  await t.test('모든 표의 모든 칸: 하나만 바꿔도 줄 지문과 판이 달라진다(나중에 더한 칸도)',async()=>{
   for(const table of TABLES)await pool.query(`alter table public.${table} add column later_added_cell text`);
   const VALUE={uuid:`'${id('9',9)}'::uuid`,text:"coalesce(%s,'')||'가'",'text[]':"array['가','나']",int2:'coalesce(%s,0)+1',int4:'coalesce(%s,0)+1',int8:'coalesce(%s,0)+1',bool:'not coalesce(%s,false)',jsonb:"'{\"바뀜\":1}'::jsonb",timestamptz:"coalesce(%s,now())+interval '1 microsecond'",date:"coalesce(%s,'2026-01-01')+1"};
   let seen=0;
   for(const table of TABLES){
    const cols=(await pool.query("select attname c,format_type(atttypid,null) k,typname u from pg_attribute join pg_type y on y.oid=atttypid where attrelid=$1::regclass and attnum>0 and not attisdropped",['public.'+table])).rows;
    const names=Object.keys(LISTS).filter(n=>LISTS[n][0]===table),key=table==='app_library_folder_items'?'document_id':'id';
    for(const col of cols){
     if(['workspace_id','deleted_at','kind',key].includes(col.c)||(table==='app_record_links'&&col.c==='note_id'))continue; // 줄이 목록에서 빠지거나 옮겨 가는 칸은 아래에서 따로
     const type=col.k==='text[]'?'text[]':col.u;assert.ok(VALUE[type],`${table}.${col.c}: ${type}`);
     for(const name of names){
      const target=[...(await marks(name)).keys()][0],was=await stamp([name]),wasMark=(await marks(name)).get(target);
      const saved=(await pool.query(`select to_jsonb(r)::text j from public.${table} r where ${key}=$1`,[target])).rows[0].j;
      await admin(`update public.${table} set ${col.c}=${VALUE[type].replaceAll('%s',col.c)} where ${key}=$1`,[target]);
      const now=await stamp([name]);
      assert.notEqual((await marks(name)).get(target),wasMark,`${table}.${col.c} 지문`);assert.notEqual(now[name].x,was[name].x,`${table}.${col.c} 판`);assert.equal(now[name].n,was[name].n);
      // 되돌리면 앞 판으로: 값이 같으면 지문도 같다.
      await admin(`update public.${table} set ${col.c}=(jsonb_populate_record(null::public.${table},$2::jsonb)).${col.c} where ${key}=$1`,[target,saved]);
      if(!BIG[table]?.includes(col.c))assert.deepEqual(await stamp([name]),was,`${table}.${col.c} 되돌림`);
      seen++;
     }
    }
   }
   assert.ok(seen>110,String(seen));
   for(const table of TABLES)await pool.query(`alter table public.${table} drop column later_added_cell`);
  });

  await t.test('큰 글 칸: 크기로만 들어가고(같은 크기 내용은 같은 지문), 업데이트 글은 내용으로 들어간다',async()=>{
   const set=(sql,args)=>admin(sql,args);
   await set("update public.app_notes set raw_text='가나다' where id=$1",[id('0',1)]);const a=await stamp(['notes']);
   await set("update public.app_notes set raw_text='라마바' where id=$1",[id('0',1)]);assert.deepEqual(await stamp(['notes']),a);
   await set("update public.app_notes set raw_text='라마바사' where id=$1",[id('0',1)]);assert.notDeepEqual(await stamp(['notes']),a);
   await set("update public.app_notes set raw_text='가나다' where id=$1",[id('0',2)]);const u=await stamp(['updates']);
   await set("update public.app_notes set raw_text='라마바' where id=$1",[id('0',2)]);assert.notDeepEqual(await stamp(['updates']),u);
  });
  await t.test('빈 값과 빈 글자, 칸 사이 경계가 섞이지 않는다',async()=>{
   const seenMarks=new Set();
   for(const [title,source] of [[null,null],['',null],[null,''],['',''],['가,','나'],['가',',나'],['가,나',null]]){await admin('update public.app_documents set title=$2,source=$3 where id=$1',[id('0',1),title,source]);seenMarks.add((await marks('documents')).get(id('0',1)));}
   assert.equal(seenMarks.size,7);
  });
  await t.test('상쇄되지 않는다: 두 줄의 값을 맞바꾸거나 두 줄을 똑같이 바꿔도 판이 달라진다',async()=>{
   const x=id('0',1),y=id('0',2),put=(a,b)=>admin('update public.app_note_folders set name=case id when $1 then $3 else $4 end where id in ($1,$2)',[x,y,a,b]);
   await put('가','나');const one=await stamp(['note_folders']);
   await put('나','가');const two=await stamp(['note_folders']);
   await put('다','다');const three=await stamp(['note_folders']);
   assert.equal(new Set([one,two,three].map(s=>s.note_folders.x)).size,3);assert.equal(new Set([one,two,three].map(s=>s.note_folders.b['0'])).size,3);
   assert.equal(one.note_folders.b.a,two.note_folders.b.a,'안 바뀐 칸은 그대로');
  });
  await t.test('휴지통: 넣으면 판에서 빠지고 되살리면 앞 판으로, 첫 글자 칸이 비면 칸이 없다',async()=>{
   for(const name of ['library_folders','documents','meetings','notes','spaces','suborgs']){
    const table=LISTS[name][0],was=await stamp([name]);
    await admin(`update public.${table} set deleted_at=now() where id=$1`,[id('a',3)]);
    const gone=await stamp([name]);assert.equal(gone[name].n,was[name].n-1,name);assert.ok(!('a' in gone[name].b),name);assert.ok(!(await marks(name)).has(id('a',3)));
    await admin(`update public.${table} set deleted_at=null where id=$1`,[id('a',3)]);assert.deepEqual(await stamp([name]),was,name);
   }
  });
  await t.test('종류가 바뀐 글은 두 목록 사이를 옮겨 가고, 노트가 빠진 연결 줄은 목록에서 빠진다',async()=>{
   const was=await stamp();await admin("update public.app_notes set kind='basket' where id=$1",[id('a',3)]);await admin('update public.app_record_links set note_id=null where id=$1',[id('a',3)]);
   const now=await stamp();assert.deepEqual([now.notes.n,now.updates.n,now.note_links.n],[was.notes.n-1,was.updates.n+1,was.note_links.n-1]);
  });
  await t.test('줄이 하나도 없으면 0·빈 칸',async()=>{
   await admin('create table public.keep_folders as select * from public.app_note_folders');await admin('delete from public.app_note_folders where workspace_id=$1',[WS_A]);
   assert.deepEqual(await stamp(['note_folders']),{note_folders:{n:0,x:'0',b:{}}});
   await admin('insert into public.app_note_folders select * from public.keep_folders where workspace_id=$1',[WS_A]);await pool.query('drop table public.keep_folders');
  });

  await t.test('권한: 남의 줄은 0, 로그인 없으면 빈 답, anon·service_role 실행 거절, 주인 작업공간이 둘이면 빈 답',async()=>{
   const mine=await stamp(),theirs=await stamp(Object.keys(LISTS),STRANGER);
   for(const name of Object.keys(LISTS)){assert.notDeepEqual(theirs[name],mine[name],name);assert.ok(theirs[name].n<=1,name);for(const k of (await marks(name,STRANGER)).keys())assert.equal(k[0],'b');}
   assert.deepEqual(await stamp(['notes'],''),{});
   assert.deepEqual(await stamp(['notes'],id('9',1)),{},'소속 없는 사람');
   for(const role of ['anon','service_role']){
    await assert.rejects(stamp(['notes'],OWNER,role),{code:'42501'});
    await assert.rejects(as(role,OWNER,c=>c.query("select public.app_notes_mark(null::public.app_notes)")),{code:'42501'});
   }
   await pool.query('insert into public.app_workspace_members values($1,$2,$3)',[WS_B,OWNER,'member']);assert.deepEqual(await stamp(),mine,'주인이 아닌 소속은 세지 않는다');
   await pool.query("update public.app_workspace_members set role='owner' where workspace_id=$1 and user_id=$2",[WS_B,OWNER]);assert.deepEqual(await stamp(),{});
   await pool.query('delete from public.app_workspace_members where workspace_id=$1 and user_id=$2',[WS_B,OWNER]);
  });
  await t.test('묻지 않은 목록의 표는 읽지 않는다',async()=>{
   const plan=await as('authenticated',OWNER,async c=>{
    // 함수 본문을 그대로 펼쳐 실행 계획을 본다(함수 안 계획은 explain에 나오지 않음).
    const body=(await c.query("select prosrc from pg_proc where oid='public.app_list_stamp(text[])'::regprocedure")).rows[0].prosrc.replaceAll('p_lists',"(array['note_folders']::text[])");
    return (await c.query('explain (analyze,costs off,timing off,summary off) '+body)).rows.map(r=>r['QUERY PLAN']).join('\n');
   });
   const scans=[...plan.matchAll(/Scan(?: using \S+)? on (app_\w+)[^\n]*\(([^)]*)\)/g)].filter(m=>!/never executed/.test(m[2])).map(m=>m[1]).filter(n=>n!=='app_workspace_members');
   assert.deepEqual(scans,['app_note_folders'],plan);
  });

  await t.test('되돌리기 = 적용 전 그대로, 다시 적용 가능',async()=>{
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   await assert.rejects(marks('notes'),{code:'42703'},'칸이 없는 서버의 거절(앱은 이때 예전 길)');await assert.rejects(stamp(),{code:'42883'});
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);assert.equal((await stamp()).note_folders.n,4);
  });
 }finally{await closePool(pool);try{await cluster.stop();}catch{}}
});

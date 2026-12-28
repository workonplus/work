// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 목록 줄 지문을 쓸 때 찍어 두기(20270102010000_list_marks_stored, 앞 작업 20261224200000_list_marks의 뒤):
// - 확장 규칙 통과, dry-run은 아무것도 남기지 않음, 적용·사후 확인·두 번째 적용 거절·되돌리기(앞 판 지문으로)·다시 적용.
// - 판에 드는 줄(줄 수·어느 줄인지)은 앞 판과 같다. 판 = 앱이 줄 지문으로 센 것(app/list-sync.mjs stampOf)과 같다.
// - 표 아홉의 모든 칸(뒤에 더한 칸·큰 글 칸 포함)을 하나씩 바꾸면 그 줄 지문과 판이 달라진다. 같은 값으로 고쳐 써도, 같은 길이의 글로 바꿔도 달라진다.
//   넣기·지우기·휴지통·되살리기·종류 바꾸기도 판을 바꾼다. 어떤 역할·어떤 길(화면 역할·서버 역할·복제 모드·ON CONFLICT·딸린 고치기)로 써도 트리거가 돈다.
// - 화면이 지문 칸에 값을 보내도 덮어쓴다. 남의 줄 0, anon·service_role 실행 거절, 트리거 함수는 API 역할이 부르지 못한다. 표 권한·정책 그대로.
// - 지문 함수는 질의 안에 펼쳐진다(줄을 통째로 넘기지 않아 큰 글을 꺼내지 않는다).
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
import {stampOf,MARK} from '../../app/list-sync.mjs';
const version='20270102010000',stem=version+'_list_marks_stored';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=(k,n)=>`${k}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
// 목록 → [표, 열쇠 칸, 조건]. app/list-sync.mjs·migration과 같은 이름.
const LISTS={note_folders:['app_note_folders','id',''],library_folders:['app_library_folders','id',''],library_items:['app_library_folder_items','document_id',''],documents:['app_documents','id',''],meetings:['app_meetings','id',''],
 notes:['app_notes','id',"kind='note'"],updates:['app_notes','id',"kind='basket'"],note_links:['app_record_links','id','note_id is not null'],spaces:['app_spaces','id',''],suborgs:['app_suborganizations','id','']};
const TABLES=[...new Set(Object.values(LISTS).map(l=>l[0]))];
const BIG={app_documents:['extracted_text'],app_meetings:['transcript_text','transcript_doc','notes_doc'],app_notes:['doc','raw_text']};

// 운영 모양을 흉내 낸 표(tests/auth-handoff/list-marks-db.test.mjs와 같은 칸): 주인 정책 + 휴지통 숨김 정책(restrictive). 화면 역할은 읽고 쓴다(정책 안에서).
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
 -- 같은 표에 이미 있는 '앞' 트리거(운영의 app_documents_slim_update 같은 것): 새 트리거가 그 뒤에 도는지 본다.
 create function private.fake_gate() returns trigger language plpgsql set search_path='' as $$begin if tg_op='UPDATE' and (pg_catalog.to_jsonb(new)->>'list_mark') is distinct from (pg_catalog.to_jsonb(old)->>'list_mark') and new.title='문지기' then raise exception 'GATE_SAW_MARK'; end if; return new; end$$;
 do $$ declare t text;begin
  foreach t in array array['${TABLES.join("','")}'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,service_role,authenticated',t);execute format('grant select,insert,update,delete on public.%I to authenticated',t);
   execute format('grant select,insert,update,delete on public.%I to service_role',t);
   execute format('create policy own on public.%I for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id))',t);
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

test('list marks stored: every write moves the mark, same rows counted, no forged marks, plan, dry-run, apply, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'list-marks-stored-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  // 운영과 같은 함수 기본 권한(새 public 함수에 API 역할 실행권이 딸려 옴)에서도 회수되는지 본다.
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;');
  await pool.query('grant service_role to postgres');
  await pool.query(tables);
  await pool.query('create trigger app_documents_fake_gate before update on public.app_documents for each row execute function private.fake_gate()');
  await seed(pool);
  // 앞 migration(지금 운영의 지문·판 함수)을 원문 그대로.
  await pool.query(await read('supabase/migrations/20261224200000_list_marks.sql'));
  const [precheck,postcheck,snapshot,rollbackSQL,migration,summary]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),read('supabase/migrations/'+stem+'.sql'),read('docs/'+stem+'.summary.md')]);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const stamp=(names=Object.keys(LISTS),who=OWNER,role='authenticated')=>as(role,who,c=>c.query('select public.app_list_stamp($1) s',[names])).then(r=>r.rows[0].s);
  // PostgREST가 계산 칸을 고르는 모양 그대로("표"."함수").
  const marks=(name,who=OWNER)=>{const [table,key,cond]=LISTS[name];return as('authenticated',who,c=>c.query(`select "public"."${table}"."${key}" k,"public"."${table}"."${table}_mark" m from "public"."${table}"${cond?' where '+cond:''}`)).then(r=>new Map(r.rows.map(x=>[x.k,x.m])));};
  // 앱이 세는 법 그대로(app/list-sync.mjs stampOf).
  const count=(name,map)=>stampOf([...map].map(([k,m])=>({[LISTS[name][1]]:k,[MARK]:m})),LISTS[name][1]);
  // 복제 모드로 쓰기: 보통 트리거는 안 도는 길. 새 트리거는 여기서도 돈다.
  const admin=async(sql,args)=>{const c=await pool.connect();try{await c.query('set session_replication_role=replica');await c.query(sql,args);}finally{await c.query('set session_replication_role=default');c.release();}};
  const stored=async(table,key,value)=>(await pool.query(`select list_mark m from public.${table} where ${key}=$1`,[value])).rows[0].m;
  const before=(await pool.query(snapshot)).rows;
  const earlier={mine:await stamp(),theirs:await stamp(Object.keys(LISTS),STRANGER)},earlierKeys={};
  for(const name of Object.keys(LISTS))earlierKeys[name]=[...(await marks(name)).keys()].sort();

  await t.test('plan: 확장 규칙 통과, DEFINER 없음, 회수가 먼저, 일상어 3줄',()=>{
   for(const mode of ['dry-run','apply']){const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,[]);assert.equal(plan.review.triggers,9);}
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\brtw_|\bto\s+(anon|public|service_role)\b|security definer|(create|drop|alter) policy|disable (trigger|row level)|\bgrant\b[^;]*\bon\s+(table\s+)?public\.app_\w+\s+to/i);
   assert.ok(code.lastIndexOf('revoke all on function')<code.indexOf('grant execute on function'));
   assert.doesNotMatch(code,/\bupdate\s+public\.|\bdelete\s+from\s+public\.|create (unique )?index/i,'옛 줄을 채우지 않고 색인도 만들지 않는다');
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
  });
  await t.test('precheck 예, dry-run은 아무것도 남기지 않음, 적용, 사후 확인 예, 두 번째 적용 거절',async()=>{
   for(const r of (await pool.query(precheck)).rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.deepEqual(await stamp(),earlier.mine,'시험 적용 뒤 판 그대로');
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });

  await t.test('판에 드는 줄은 앞 판과 같고, 판 = 앱이 줄 지문으로 센 것. 한 번도 안 쓰인 줄은 열쇠로 만든 지문(줄마다 다름, 물을 때마다 같음)',async()=>{
   const s=await stamp(),theirs=await stamp(Object.keys(LISTS),STRANGER);assert.deepEqual(Object.keys(s).sort(),Object.keys(LISTS).sort());
   for(const name of Object.keys(LISTS)){
    const m=await marks(name);assert.ok([...m.values()].every(v=>/^[0-9a-f]{16}$/.test(v)),name);
    assert.deepEqual(s[name],count(name,m),name);
    assert.equal(s[name].n,earlier.mine[name].n,name+' 줄 수');assert.equal(theirs[name].n,earlier.theirs[name].n,name+' 남의 줄 수');
    assert.deepEqual([...m.keys()].sort(),earlierKeys[name],name+' 같은 줄');
    assert.notEqual(s[name].x,earlier.mine[name].x,name+': 지문 계산이 바뀌었으니 앞 판과는 다르다(열려 있던 화면은 한 번 다시 받는다)');
    assert.equal(new Set(m.values()).size,m.size,name+' 줄마다 다른 지문');
   }
   assert.deepEqual(await stamp(),s,'안 바뀌면 같은 판');
   for(const table of TABLES)assert.equal((await pool.query(`select count(*)::int n from public.${table} where list_mark is not null`)).rows[0].n,0,table+': 옛 줄은 채우지 않는다');
   assert.deepEqual(await stamp(['note_folders','없는 목록','note_folders','app_notes; select 1']),{note_folders:s.note_folders},'모르는 이름은 뺀다');
  });

  await t.test('모든 표의 모든 칸: 하나만 바꿔도, 같은 값으로 고쳐 써도, 되돌려도 줄 지문과 판이 달라진다(나중에 더한 칸·큰 글 칸도)',async()=>{
   for(const table of TABLES)await pool.query(`alter table public.${table} add column later_added_cell text`);
   const VALUE={uuid:`'${id('9',9)}'::uuid`,text:"coalesce(%s,'')||'가'",'text[]':"array['가','나']",int2:'coalesce(%s,0)+1',int4:'coalesce(%s,0)+1',int8:'coalesce(%s,0)+1',bool:'not coalesce(%s,false)',jsonb:"'{\"바뀜\":1}'::jsonb",timestamptz:"coalesce(%s,now())+interval '1 microsecond'",date:"coalesce(%s,'2026-01-01')+1"};
   let seen=0;
   for(const table of TABLES){
    const cols=(await pool.query("select attname c,format_type(atttypid,null) k,typname u from pg_attribute join pg_type y on y.oid=atttypid where attrelid=$1::regclass and attnum>0 and not attisdropped",['public.'+table])).rows;
    const names=Object.keys(LISTS).filter(n=>LISTS[n][0]===table),key=table==='app_library_folder_items'?'document_id':'id';
    for(const col of cols){
     if(['workspace_id','deleted_at','kind','list_mark',key].includes(col.c)||(table==='app_record_links'&&col.c==='note_id'))continue; // 줄이 목록에서 빠지거나 옮겨 가는 칸·지문 칸은 아래에서 따로
     const type=col.k==='text[]'?'text[]':col.u;assert.ok(VALUE[type],`${table}.${col.c}: ${type}`);
     for(const name of names){
      const target=[...(await marks(name)).keys()][0],was=await stamp([name]),wasMark=(await marks(name)).get(target);
      const saved=(await pool.query(`select to_jsonb(r)::text j from public.${table} r where ${key}=$1`,[target])).rows[0].j;
      // 바꾸기(복제 모드 — 보통 트리거가 안 도는 길에서도).
      await admin(`update public.${table} set ${col.c}=${VALUE[type].replaceAll('%s',col.c)} where ${key}=$1`,[target]);
      const now=await stamp([name]),nowMark=(await marks(name)).get(target);
      assert.notEqual(nowMark,wasMark,`${table}.${col.c} 지문`);assert.notEqual(now[name].x,was[name].x,`${table}.${col.c} 판`);assert.equal(now[name].n,was[name].n);
      assert.deepEqual(now[name],count(name,await marks(name)),`${table}.${col.c} 판 = 지문 합`);
      // 같은 값으로 고쳐 쓰기: 그래도 달라진다(안 바뀐 것으로 잘못 답하는 쪽이 아니라 한 번 더 받는 쪽).
      await pool.query(`update public.${table} set ${col.c}=${col.c} where ${key}=$1`,[target]);
      const again=(await marks(name)).get(target);assert.notEqual(again,nowMark,`${table}.${col.c} 같은 값으로 고쳐 씀`);
      // 되돌리기: 앞 지문으로 돌아가지 않는다.
      await pool.query(`update public.${table} set ${col.c}=(jsonb_populate_record(null::public.${table},$2::jsonb)).${col.c} where ${key}=$1`,[target,saved]);
      const back=(await marks(name)).get(target);assert.ok(back!==again&&back!==wasMark&&back!==nowMark,`${table}.${col.c} 되돌림`);
      assert.notEqual((await stamp([name]))[name].x,was[name].x,`${table}.${col.c} 되돌린 판`);
      seen++;
     }
    }
   }
   assert.ok(seen>110,String(seen));
   for(const table of TABLES)await pool.query(`alter table public.${table} drop column later_added_cell`);
  });

  await t.test('큰 글 칸: 같은 길이로 바꿔도 달라진다(전에는 크기로만 보아 못 잡던 것)',async()=>{
   for(const [name,table,col] of [['notes','app_notes','raw_text'],['documents','app_documents','extracted_text'],['meetings','app_meetings','transcript_text']]){
    const target=[...(await marks(name)).keys()][0];
    await pool.query(`update public.${table} set ${col}='가나다' where id=$1`,[target]);const a=await stamp([name]);
    await pool.query(`update public.${table} set ${col}='라마바' where id=$1`,[target]);assert.notEqual((await stamp([name]))[name].x,a[name].x,name);
   }
  });

  await t.test('넣기·지우기·휴지통·되살리기·종류 바꾸기·상쇄 없음',async()=>{
   // 넣기: 새 줄은 무작위 지문을 받는다(열쇠로 만든 지문이 아니다).
   const was=await stamp(['note_folders']);
   await pool.query('insert into public.app_note_folders(id,workspace_id,name) values($1,$2,$3)',[id('c',50),WS_A,'새 폴더']);
   const m=await stored('app_note_folders','id',id('c',50));assert.match(m,/^[0-9a-f]{16}$/);
   assert.notEqual(m,(await pool.query("select substr(md5($1::uuid::text),1,16) k",[id('c',50)])).rows[0].k);
   let now=await stamp(['note_folders']);assert.equal(now.note_folders.n,was.note_folders.n+1);assert.deepEqual(now.note_folders,count('note_folders',await marks('note_folders')));
   // 지웠다가 같은 열쇠·같은 값으로 다시 넣어도 다른 지문.
   await pool.query('delete from public.app_note_folders where id=$1',[id('c',50)]);assert.equal((await stamp(['note_folders'])).note_folders.n,was.note_folders.n);
   await pool.query('insert into public.app_note_folders(id,workspace_id,name) values($1,$2,$3)',[id('c',50),WS_A,'새 폴더']);assert.notEqual(await stored('app_note_folders','id',id('c',50)),m);
   // ON CONFLICT로 고치기(넣기 트리거 → 고치기 트리거).
   const c1=await stored('app_note_folders','id',id('c',50));
   await pool.query("insert into public.app_note_folders(id,workspace_id,name) values($1,$2,'x') on conflict(id) do update set name=excluded.name",[id('c',50),WS_A]);assert.notEqual(await stored('app_note_folders','id',id('c',50)),c1);
   await pool.query('delete from public.app_note_folders where id=$1',[id('c',50)]);
   // 두 줄의 값을 맞바꾸거나 똑같이 바꿔도 판이 달라진다.
   const x=id('0',1),y=id('0',2),put=(a,b)=>pool.query('update public.app_note_folders set name=case id when $1 then $3 else $4 end where id in ($1,$2)',[x,y,a,b]);
   await put('가','나');const one=await stamp(['note_folders']);await put('나','가');const two=await stamp(['note_folders']);await put('다','다');const three=await stamp(['note_folders']);
   assert.equal(new Set([one,two,three].map(s=>s.note_folders.x)).size,3);assert.equal(one.note_folders.b.a,two.note_folders.b.a,'안 바뀐 칸은 그대로');
   // 휴지통: 넣으면 판에서 빠지고, 되살리면 줄 수는 돌아오되 판은 새 값(되살린 것도 쓰기다).
   for(const name of ['library_folders','documents','meetings','notes','spaces','suborgs']){
    const table=LISTS[name][0],b0=await stamp([name]);
    await pool.query(`update public.${table} set deleted_at=now() where id=$1`,[id('a',3)]);
    const gone=await stamp([name]);assert.equal(gone[name].n,b0[name].n-1,name);assert.ok(!('a' in gone[name].b),name);assert.ok(!(await marks(name)).has(id('a',3)));
    await pool.query(`update public.${table} set deleted_at=null where id=$1`,[id('a',3)]);
    const back=await stamp([name]);assert.equal(back[name].n,b0[name].n,name);assert.notEqual(back[name].x,b0[name].x,name);assert.deepEqual(back[name],count(name,await marks(name)),name);
   }
   // 종류가 바뀐 글은 두 목록 사이를 옮겨 가고, 노트가 빠진 연결 줄은 목록에서 빠진다.
   const all=await stamp();await pool.query("update public.app_notes set kind='basket' where id=$1",[id('a',3)]);await pool.query('update public.app_record_links set note_id=null where id=$1',[id('a',3)]);
   now=await stamp();assert.deepEqual([now.notes.n,now.updates.n,now.note_links.n],[all.notes.n-1,all.updates.n+1,all.note_links.n-1]);
   for(const name of ['notes','updates','note_links'])assert.deepEqual(now[name],count(name,await marks(name)),name);
   // 줄이 하나도 없으면 0·빈 칸.
   await pool.query('create table public.keep_folders as select * from public.app_note_folders');await pool.query('delete from public.app_note_folders where workspace_id=$1',[WS_A]);
   assert.deepEqual(await stamp(['note_folders']),{note_folders:{n:0,x:'0',b:{}}});
   await pool.query('insert into public.app_note_folders select * from public.keep_folders where workspace_id=$1',[WS_A]);await pool.query('drop table public.keep_folders');
   const copied=await pool.query('select count(*)::int n,count(distinct list_mark)::int d from public.app_note_folders where workspace_id=$1',[WS_A]);assert.equal(copied.rows[0].n,copied.rows[0].d,'통째로 다시 넣은 줄도 줄마다 새 지문');
  });

  await t.test('어느 역할이 써도 트리거가 돌고, 화면이 지문 칸에 보낸 값은 버려진다. 다른 앞 트리거보다 뒤에 돈다',async()=>{
   const target=id('0',1),FORGED='0000000000000000';
   // 화면 역할(정책 안에서 자기 줄 고치기): 지문 칸을 같이 보내도 저장되는 것은 새 무작위 값.
   const b0=await stored('app_documents','id',target);
   await as('authenticated',OWNER,c=>c.query('update public.app_documents set title=$2,list_mark=$3 where id=$1',[target,'화면이 고침',FORGED]));
   const b1=await stored('app_documents','id',target);assert.ok(b1!==FORGED&&b1!==b0);assert.match(b1,/^[0-9a-f]{16}$/);
   await as('authenticated',OWNER,c=>c.query('update public.app_documents set list_mark=$2 where id=$1',[target,b0]));assert.notEqual(await stored('app_documents','id',target),b0,'앞 지문으로 되돌려 놓지 못한다');
   await as('authenticated',OWNER,c=>c.query('update public.app_documents set list_mark=null where id=$1',[target]));assert.match(await stored('app_documents','id',target),/^[0-9a-f]{16}$/,'비워 놓지도 못한다');
   await as('authenticated',OWNER,c=>c.query('insert into public.app_note_folders(id,workspace_id,name,list_mark) values($1,$2,$3,$4)',[id('c',60),WS_A,'x',FORGED]));assert.notEqual(await stored('app_note_folders','id',id('c',60)),FORGED);
   await pool.query('delete from public.app_note_folders where id=$1',[id('c',60)]);
   // 서버 역할.
   const s0=await stored('app_documents','id',target);await as('service_role','',c=>c.query('update public.app_documents set title=$2 where id=$1',[target,'서버가 고침']));assert.notEqual(await stored('app_documents','id',target),s0);
   // 같은 표의 다른 '앞' 트리거는 새 지문을 보지 못한다(새 트리거가 맨 뒤). 본다면 아래 고치기가 GATE_SAW_MARK로 막힌다.
   await as('authenticated',OWNER,c=>c.query("update public.app_documents set title='문지기' where id=$1",[target]));
   // 화면 역할은 트리거 함수를 직접 부르지 못한다(부를 길도 없고 실행권도 없다).
   for(const role of ['anon','authenticated','service_role'])assert.equal((await pool.query("select has_function_privilege($1,'private.app_list_mark_touch()','execute') ok",[role])).rows[0].ok,false,role);
   // 남의 줄은 고치지 못하고(정책), 남의 줄이 바뀌어도 내 판은 그대로다.
   const mine=await stamp();
   await as('authenticated',OWNER,c=>c.query("update public.app_documents set title='남의 것' where workspace_id=$1",[WS_B]));
   assert.equal((await pool.query('select count(*)::int n from public.app_documents where workspace_id=$1 and list_mark is not null',[WS_B])).rows[0].n,0);
   for(const table of TABLES)await pool.query(`update public.${table} set workspace_id=workspace_id where workspace_id=$1`,[WS_B]);
   assert.deepEqual(await stamp(),mine);
  });

  await t.test('권한: 남의 줄은 0, 로그인 없으면 빈 답, anon·service_role 실행 거절, 주인 작업공간이 둘이면 빈 답. 표 권한·정책은 그대로',async()=>{
   const mine=await stamp(),theirs=await stamp(Object.keys(LISTS),STRANGER);
   for(const name of Object.keys(LISTS)){assert.notDeepEqual(theirs[name],mine[name],name);assert.ok(theirs[name].n<=1,name);for(const k of (await marks(name,STRANGER)).keys())assert.equal(k[0],'b');}
   assert.deepEqual(await stamp(['notes'],''),{});assert.deepEqual(await stamp(['notes'],id('9',1)),{},'소속 없는 사람');
   for(const role of ['anon','service_role']){
    await assert.rejects(stamp(['notes'],OWNER,role),{code:'42501'});
    for(const table of TABLES)await assert.rejects(as(role,OWNER,c=>c.query(`select public.${table}_mark(null::public.${table})`)),{code:'42501'},role+' '+table);
   }
   await pool.query("insert into public.app_workspace_members values($1,$2,'owner')",[WS_B,OWNER]);assert.deepEqual(await stamp(),{});
   await pool.query('delete from public.app_workspace_members where workspace_id=$1 and user_id=$2',[WS_B,OWNER]);
   const pick=rows=>rows.filter(r=>r.kind==='table acl'||r.kind==='policy');
   assert.deepEqual(pick((await pool.query(snapshot)).rows),pick(before),'표 권한·정책은 적용 전과 같다');
  });

  await t.test('지문 함수는 질의 안에 펼쳐진다: 줄을 통째로 넘기지 않고 큰 글 칸을 읽지 않는다',async()=>{
   const lines=sql=>as('authenticated',OWNER,c=>c.query('explain (verbose,costs off) '+sql)).then(r=>r.rows.map(x=>x['QUERY PLAN']).join('\n'));
   for(const table of TABLES){
    const plan=await lines(`select "public"."${table}"."${table}_mark" m from "public"."${table}"`);
    assert.match(plan,/COALESCE\((\w+\.)?list_mark, substr\(md5\(/,table+'\n'+plan);assert.doesNotMatch(plan,new RegExp(table+'_mark\\(|\\.\\*'),table+'\n'+plan);
   }
   // 판 함수 본문을 그대로 펼친 계획에도 줄 통째(t.*)·큰 글 칸이 없다.
   const body=(await pool.query("select prosrc from pg_proc where oid='public.app_list_stamp(text[])'::regprocedure")).rows[0].prosrc.replaceAll('p_lists',"(array['documents','notes','meetings']::text[])");
   const plan=await lines(body);
   assert.doesNotMatch(plan,/\bt(_\d+)?\.\*|extracted_text|transcript_text|raw_text|notes_doc|\bdoc\b/,plan);assert.match(plan,/list_mark/);
  });

  await t.test('되돌리기 = 적용 전 그대로(앞 판 지문으로), 다시 적용 가능',async()=>{
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const s=await stamp();for(const name of Object.keys(LISTS)){assert.deepEqual(s[name],count(name,await marks(name)),name);}
   // 앞 판은 내용으로 계산한다: 같은 값이면 같은 지문.
   const a=(await marks('note_folders')).get(id('0',1));await pool.query('update public.app_note_folders set name=name where id=$1',[id('0',1)]);assert.equal((await marks('note_folders')).get(id('0',1)),a);
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);
   const now=await stamp();for(const name of Object.keys(LISTS))assert.deepEqual(now[name],count(name,await marks(name)),name);
  });
 }finally{await closePool(pool);try{await cluster.stop();}catch{}}
});

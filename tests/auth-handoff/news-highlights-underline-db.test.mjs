// Fresh local PostgreSQL only. No Supabase, Edge or production credentials. All data synthetic.
// 요청 5559번 진짜 밑줄 DB(20270206000000_news_highlights_underline): 형광 줄의 모양 칸 mark_style과, 밑줄에만 style을 더하는 공유 읽기 함수.
// - 승인형 DB workflow 실행기 그대로(확장 규칙: 새 칸 권한 + 같은 함수 다시 만들기) dry-run·apply가 되고 사전·사후 확인이 모두 예. 앞 단계가 다르면 멈춘다.
// - 옛 밑줄 줄·형광 줄은 한 글자도 바뀌지 않는다. 밑줄은 형광 줄에만, 다른 값은 거절. 모양만 바꾸면 줄 번호·만든 때가 그대로다.
// - 권한을 넓히지 않는다: 남의 작업공간·익명·service_role은 표를 못 보고, 모양 말고 다른 칸(mark_kind·글)은 여전히 못 고친다.
// - 공유 함수: 켠 링크만, 칠하기 줄의 답은 지금과 같고 밑줄 줄에만 style. service_role만 부른다.
// - 되돌리기는 밑줄 줄이 있으면 멈추고, 없으면 표·함수·기록이 적용 전과 같다.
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
import {askSchema,askChain} from './ask-web2-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270206000000',name='news_highlights_underline',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;`;
const BEFORE=['20261029061500_ask_web2.sql','20261108070000_news_highlights.sql','20261115194000_news_highlights_note.sql','20261122100000_reading_items.sql','20261125010000_news_highlights_brief.sql',
 '20261125113000_news_highlights_marks.sql','20261208170000_news_highlights_eight_colors.sql','20261209230000_news_highlights_part.sql','20261020005000_share_pages_links.sql'];
// 공유 함수가 읽는 만큼의 노트 칸과 댓글 표(운영 모양의 읽는 칸만).
const shareSchema=`
  alter table public.app_notes add column if not exists title text, add column if not exists doc jsonb, add column if not exists deleted_at timestamptz, add column if not exists archived_at timestamptz;
  alter table public.app_share_pages add column if not exists deleted_at timestamptz;
  create table public.app_memos(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), target_type text not null, target_id uuid not null,
    body text not null, quote text, created_at timestamptz not null default now());
  alter table public.app_memos enable row level security;
  revoke all on table public.app_memos from public, anon, authenticated, service_role;
  insert into supabase_migrations.schema_migrations(version,name) values('20261125030000','memos');`;

test('highlight underline: style column, own-row edits only, share output, guarded rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'news-hl-underline-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false,max:8}));
  await pool.query(fixture);await pool.query(prerequisites);await pool.query(askSchema);
  for(const file of [...askChain,...BEFORE])await pool.query(await read('supabase/migrations/'+file));
  await pool.query(shareSchema);
  for(const file of ['20261124230000_note_share_pages.sql'])await pool.query(await read('supabase/migrations/'+file));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,user,fn){const c=await pool.connect();try{await c.query('begin');await c.query('set local role '+role);if(user)await c.query(`select set_config('request.jwt.claim.sub',$1,true)`,[user]);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),server=fn=>as('service_role','',fn);
  const failsWith=async(sql,pattern)=>{const c=await pool.connect();try{await assert.rejects(c.query(sql),pattern);await c.query('rollback');}finally{c.release();}};
  const noteA=(await pool.query("insert into public.app_notes(workspace_id,kind,title,raw_text) values($1,'note','가상 노트','가상 본문') returning id",[WS_A])).rows[0].id;
  const add=(user,ws,extra)=>{const row={workspace_id:ws,source_type:'note',source_id:noteA,quote:'가상 문장',quote_prefix:'앞',quote_suffix:'뒤',...extra},k=Object.keys(row);
   return as('authenticated',user,c=>c.query(`insert into public.app_news_highlights(${k}) values(${k.map((_,i)=>'$'+(i+1))}) returning id`,Object.values(row))).then(r=>r.rows[0].id);};
  const pen=(color,style)=>({mark_kind:'highlight',mark_color:color,...(style===undefined?{}:{mark_style:style})});
  const rowOf=async id=>(await pool.query('select * from public.app_news_highlights where id=$1',[id])).rows[0];
  const history=async()=>(await pool.query('select count(*)::int n from supabase_migrations.schema_migrations where version=$1 and name=$2',[version,name])).rows[0].n;

  await t.test('guard: stops without changes before the share step (20270204000000)',async()=>{
   await failsWith(migration,/NEWS_HIGHLIGHTS_UNDERLINE_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/20270204000000_note_share_marks.sql'));
  });
  const oldLine=await add(OWNER,WS_A,{memo:'옛 한 줄'}),oldPen=await add(OWNER,WS_A,pen('green'));
  const page=(await owner(c=>c.query("insert into public.app_share_pages(workspace_id,title,status) values($1,'가상 공유','published') returning id",[WS_A]))).rows[0].id;
  await owner(c=>c.query('insert into public.app_note_share_pages(workspace_id,page_id,note_id) values($1,$2,$3)',[WS_A,page,noteA]));
  await owner(c=>c.query('update public.app_note_share_pages set share_highlights=true where page_id=$1',[page]));
  const share=async()=>(await server(c=>c.query('select public.app_note_share_marks($1) v',[page]))).rows[0].v;
  const before=await readOnly(snapshot),beforeRows=[await rowOf(oldLine),await rowOf(oldPen)],beforeShare=await share();

  await t.test('files: approved flow, one new column, one rebuilt function, summary 3 lines',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.newColumnGrantTables,['app_news_highlights']);assert.deepEqual([...plan.createdTables],[]);
   const lines=summary.trim().split('\n');
   assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--.*$/gm,'');
   assert.deepEqual(code.match(/^grant .*$/gm),['grant insert (mark_style), update (mark_style) on table public.app_news_highlights to authenticated;','grant execute on function public.app_note_share_marks(uuid) to service_role;']);
   assert.doesNotMatch(code.slice(0,code.indexOf('insert into supabase_migrations')),/policy news_highlights|drop constraint|create trigger|to (anon|public)\b|rtw_|\bupdate public\.|\bdelete from/i);
  });
  await t.test('before: underline is refused (no column); a changed share function stops apply; dry-run leaves no trace',async()=>{
   await assert.rejects(add(OWNER,WS_A,pen('green','underline')),{code:'42703'});
   for(const r of await readOnly(precheck))if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   await failsWith(migration.replace(/is distinct from '[0-9a-f]{32}'/,"is distinct from 'x'"),/NEWS_HIGHLIGHTS_UNDERLINE_PREREQUISITE_CHANGED/);
   await run('dry-run','11');
   assert.equal(await history(),0);assert.deepEqual(await readOnly(snapshot),before);
  });
  await t.test('apply: old rows and share output unchanged; underline only on highlight rows',async()=>{
   await run('apply','12');assert.equal(await history(),1);
   for(const r of await readOnly(postcheck))if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);
   assert.deepEqual([await rowOf(oldLine),await rowOf(oldPen)],beforeRows.map(r=>({...r,mark_style:null})));
   assert.deepEqual(await share(),beforeShare);
   for(const color of ['yellow','green','blue','pink','orange','deep_green','deep_blue','deep_pink'])await add(OWNER,WS_A,pen(color,'underline'));
   for(const style of ['','UNDERLINE','fill','wavy'])await assert.rejects(add(OWNER,WS_A,pen('green',style)),{code:'23514'},style);
   await assert.rejects(add(OWNER,WS_A,{mark_style:'underline'}),{code:'23514'},'an old plain row has no style');
   await assert.rejects(add(OWNER,WS_A,{mark_kind:'highlight',mark_style:'underline'}),{code:'23514'},'underline needs a color');
   await assert.rejects(add(OWNER,WS_A,{...pen('green','underline'),memo:'댓글'}),{code:'23514'},'comments live in the comment table');
   await assert.rejects(owner(c=>c.query("update public.app_news_highlights set mark_style='underline' where id=$1",[oldLine])),{code:'23514'});
   await failsWith(migration,/NEWS_HIGHLIGHTS_UNDERLINE_PREREQUISITE_CHANGED/);
  });
  await t.test('fill to underline and back keeps the row; others and other columns stay blocked',async()=>{
   for(const style of ['underline',null])assert.equal((await owner(c=>c.query('update public.app_news_highlights set mark_style=$2 where id=$1 returning id',[oldPen,style]))).rowCount,1);
   assert.deepEqual(await rowOf(oldPen),{...beforeRows[1],mark_style:null});
   for(const set of ["mark_kind=null","quote='x'","source_id=gen_random_uuid()","workspace_id=workspace_id"])await assert.rejects(owner(c=>c.query(`update public.app_news_highlights set ${set} where id=$1`,[oldPen])),{code:'42501'},set);
   assert.equal((await stranger(c=>c.query("update public.app_news_highlights set mark_style='underline' where id=$1",[oldPen]))).rowCount,0);
   assert.equal((await stranger(c=>c.query('select mark_style from public.app_news_highlights'))).rowCount,0);
   await assert.rejects(add(STRANGER,WS_A,pen('green','underline')),/row-level security/);
   for(const role of ['anon','service_role']){await assert.rejects(as(role,'',c=>c.query('select mark_style from public.app_news_highlights')),{code:'42501'});await assert.rejects(as(role,'',c=>c.query("update public.app_news_highlights set mark_style='underline'")),{code:'42501'});}
  });
  await t.test('share: style only on underline rows, nothing else added, off means null, service_role only',async()=>{
   const v=await share();
   assert.equal(v.highlights.length,10);
   for(const h of v.highlights.slice(0,8))assert.deepEqual([Object.keys(h).sort(),h.style],[['color','prefix','quote','style','suffix'],'underline']);
   for(const h of v.highlights.slice(8))assert.equal('style' in h,false);
   for(const role of ['anon','authenticated'])await assert.rejects(as(role,OWNER,c=>c.query('select public.app_note_share_marks($1)',[page])),{code:'42501'});
   await owner(c=>c.query('update public.app_note_share_pages set share_highlights=false where page_id=$1',[page]));
   assert.equal((await server(c=>c.query('select public.app_note_share_marks($1) v',[page]))).rows[0].v,null);
   await owner(c=>c.query('update public.app_note_share_pages set share_highlights=true where page_id=$1',[page]));
  });
  await t.test('rollback stops while underline rows exist, then restores the table, the function and the record',async()=>{
   await failsWith(rollbackSQL,/NEWS_HIGHLIGHTS_UNDERLINE_ROLLBACK_BLOCKED/);
   assert.equal(await history(),1);
   await pool.query("delete from public.app_news_highlights where mark_style='underline'");
   await pool.query(rollbackSQL);
   assert.equal(await history(),0);assert.deepEqual(await readOnly(snapshot),before);
   assert.deepEqual([await rowOf(oldLine),await rowOf(oldPen)],beforeRows);assert.deepEqual(await share(),beforeShare);
   await run('apply','13');assert.equal(await history(),1);
  });
 }finally{
  await closePool(pool);
  await cluster?.stop();
 }
});

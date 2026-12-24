// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 보드 링크 공유 ①: app_board_share_pages (one share page row ↔ one board + snapshot) and app_board_share_seen. Checks the prerequisite guard,
// the pair files (existing tables unchanged), owner read-only without the snapshot column, no screen writes, what service_role may do,
// the view counter, board delete leaving an empty board_id (reader 404), page delete cascade and the guarded rollback.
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
const base='20261020005000_share_pages_links',version='20261226110000',name='board_share',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// The board table as far as this migration refers to it (key, owner RLS, authenticated grants; no anon) and its history row.
const boards=`
 create table public.app_note_boards(workspace_id uuid not null references public.app_workspaces(id) on delete cascade, id text not null, name text not null, primary key (workspace_id, id));
 alter table public.app_note_boards enable row level security;
 revoke all on table public.app_note_boards from public, anon, authenticated, service_role;
 grant select, insert, update, delete on table public.app_note_boards to authenticated;
 create policy note_boards_owner_all on public.app_note_boards for all to authenticated
  using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
 insert into supabase_migrations.schema_migrations(version,name,statements) values('20261205140000','note_boards_folders',array['test']);
 create or replace function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as
  $$ select m.workspace_id from public.app_workspace_members m where m.user_id = (select auth.uid()) and m.role = 'owner' $$;
 revoke all on function private.app_my_owner_workspaces() from public;
 grant execute on function private.app_my_owner_workspaces() to authenticated;`;
const SNAP=JSON.stringify({v:1,title:'가상 보드',at:'2026-12-24T00:00:00Z',boxes:[],lines:[],media:{}}),HASH='a'.repeat(64);

test('board share: guard, pair files, owner read-only, server-only writes, counter, board delete, guarded rollback',{timeout:120000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'board-share-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query(await read('supabase/migrations/'+base+'.sql'));
  await pool.query(boards);
  const migration=await read('supabase/migrations/'+stem+'.sql'),rollback=await read('docs/'+stem+'.rollback.sql');
  const precheck=await read('docs/'+stem+'.precheck.sql'),postcheck=await read('docs/'+stem+'.postcheck.sql'),snapshot=await read('docs/'+stem+'.snapshot.sql');
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),server=fn=>as('service_role',null,fn);
  const items=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value]));
  const one=async(fn,sql,args)=>(await fn(c=>c.query(sql,args))).rows[0];
  await owner(c=>c.query("insert into public.app_note_boards(workspace_id,id,name) values($1,'bboard001','보드 하나'),($1,'bboard002','보드 둘')",[WS_A]));
  await stranger(c=>c.query("insert into public.app_note_boards(workspace_id,id,name) values($1,'bboard001','남의 보드')",[WS_B]));
  const newPage=(fn=owner,ws=WS_A)=>one(fn,"insert into public.app_share_pages(workspace_id,title,status) values($1,'보드','published') returning id",[ws]);
  const page=await newPage(),page2=await newPage(),otherPage=await newPage(stranger,WS_B);

  let pre;
  await t.test('precheck before apply: expected values, snapshot reads catalogs',async()=>{
   pre=items((await pool.query(precheck)).rows);
   for(const k of ['prerequisite recorded','new migration absent','new table absent','new function absent','server version 15 or later','RLS on existing tables','owner check function'])assert.equal(pre[k],'예',k);
   const snap=(await pool.query(snapshot)).rows;
   assert.ok(snap.some(r=>r.kind==='new table'&&r.definition==='absent'));
  });
  await t.test('prerequisite guard stops when the new table already exists',async()=>{
   const c=await pool.connect();
   try{await c.query('begin');await c.query('create table public.app_board_share_pages(id int)');
    await assert.rejects(c.query(migration.replace(/^begin;/,'').replace(/commit;\s*$/,'')),/BOARD_SHARE_PREREQUISITE_CHANGED/);}
   finally{await c.query('rollback');c.release();}
  });
  await t.test('apply once; existing tables unchanged (postcheck = precheck); second apply refused',async()=>{
   await pool.query(migration);
   const post=items((await pool.query(postcheck)).rows);
   for(const k of ['migration recorded','new table with RLS','one read policy for authenticated','no anon or public privilege','authenticated cannot write or read snapshot','service_role cannot delete','seen function service_role only'])assert.equal(post[k],'예',k);
   assert.equal(post['new table rows'],'0');
   for(const k of ['existing tables columns hash','existing tables constraints hash','existing tables policies hash','existing tables grants hash','existing tables triggers hash'])assert.equal(post[k],pre[k],k);
   await assert.rejects(pool.query(migration),/BOARD_SHARE_PREREQUISITE_CHANGED/);await pool.query('rollback');
  });
  const pairSql='insert into public.app_board_share_pages(workspace_id,page_id,board_id) values($1,$2,$3)';
  await t.test('the screen (authenticated) cannot insert, update or delete, and cannot read the snapshot column',async()=>{
   await assert.rejects(owner(c=>c.query(pairSql,[WS_A,page.id,'bboard001'])),{code:'42501'});
   await server(c=>c.query(pairSql,[WS_A,page.id,'bboard001']));
   await server(c=>c.query('update public.app_board_share_pages set snapshot=$1,snapshot_bytes=$2,taken_at=now(),source_hash=$3 where page_id=$4',[SNAP,SNAP.length,HASH,page.id]));
   await assert.rejects(owner(c=>c.query("update public.app_board_share_pages set snapshot='{}'")),{code:'42501'});
   await assert.rejects(owner(c=>c.query('update public.app_board_share_pages set views=0')),{code:'42501'});
   await assert.rejects(owner(c=>c.query('delete from public.app_board_share_pages')),{code:'42501'});
   await assert.rejects(owner(c=>c.query('select snapshot from public.app_board_share_pages')),{code:'42501'});
   await assert.rejects(owner(c=>c.query('select * from public.app_board_share_pages')),{code:'42501'});
   const mine=(await owner(c=>c.query('select page_id,board_id,taken_at,source_hash,views,snapshot_bytes from public.app_board_share_pages'))).rows;
   assert.equal(mine.length,1);assert.equal(mine[0].board_id,'bboard001');assert.equal(mine[0].views,0);
   assert.equal((await stranger(c=>c.query('select page_id from public.app_board_share_pages'))).rowCount,0,'another workspace sees nothing');
   await assert.rejects(stranger(c=>c.query(pairSql,[WS_B,otherPage.id,'bboard001'])),{code:'42501'});
   await assert.rejects(as('anon',null,c=>c.query('select page_id from public.app_board_share_pages')),{code:'42501'});
   await assert.rejects(as('anon',null,c=>c.query('select public.app_board_share_seen($1)',[page.id])),{code:'42501'});
   await assert.rejects(owner(c=>c.query('select public.app_board_share_seen($1)',[page.id])),{code:'42501'});
  });
  await t.test('service_role: needed columns only, no delete; one pair per page and per board; board must exist in that workspace; shape checks',async()=>{
   const row=(await server(c=>c.query('select page_id,board_id,snapshot,taken_at from public.app_board_share_pages where page_id=$1',[page.id]))).rows[0];
   assert.equal(row.snapshot.title,'가상 보드');
   await assert.rejects(server(c=>c.query('select workspace_id from public.app_board_share_pages')),{code:'42501'});
   await assert.rejects(server(c=>c.query('select source_hash from public.app_board_share_pages')),{code:'42501'});
   await assert.rejects(server(c=>c.query('delete from public.app_board_share_pages')),{code:'42501'});
   await assert.rejects(server(c=>c.query("update public.app_board_share_pages set board_id='bboard002'")),{code:'42501'},'pair cannot be moved to another board');
   await assert.rejects(server(c=>c.query(pairSql,[WS_A,page.id,'bboard002'])),{code:'23505'},'same page twice');
   await assert.rejects(server(c=>c.query(pairSql,[WS_A,page2.id,'bboard001'])),{code:'23505'},'same board twice');
   await assert.rejects(server(c=>c.query(pairSql,[WS_A,page2.id,'bnothere1'])),{code:'23503'},'no such board');
   await assert.rejects(server(c=>c.query(pairSql,[WS_B,otherPage.id,'bboard002'])),{code:'23503'},'board of another workspace');
   await assert.rejects(server(c=>c.query("update public.app_board_share_pages set snapshot='[]' where page_id=$1",[page.id])),{code:'23514'});
   await assert.rejects(server(c=>c.query('update public.app_board_share_pages set snapshot=null where page_id=$1',[page.id])),{code:'23514'},'emptying needs the four columns together');
   await assert.rejects(server(c=>c.query("update public.app_board_share_pages set source_hash='x' where page_id=$1",[page.id])),{code:'23514'});
  });
  await t.test('view counter: one number, only while a snapshot exists',async()=>{
   await server(c=>c.query('select public.app_board_share_seen($1)',[page.id]));
   await server(c=>c.query('select public.app_board_share_seen($1)',[page.id]));
   await server(c=>c.query('select public.app_board_share_seen($1)',[page2.id]));
   assert.equal((await one(owner,'select views from public.app_board_share_pages where page_id=$1',[page.id])).views,2);
   await server(c=>c.query('update public.app_board_share_pages set snapshot=null,snapshot_bytes=0,taken_at=null,source_hash=null where page_id=$1',[page.id]));
   await server(c=>c.query('select public.app_board_share_seen($1)',[page.id]));
   assert.equal((await one(owner,'select views from public.app_board_share_pages where page_id=$1',[page.id])).views,2,'stopped share is not counted');
   const cols=(await pool.query("select attname from pg_attribute where attrelid='public.app_board_share_pages'::regclass and attnum>0 and not attisdropped order by 1")).rows.map(r=>r.attname);
   assert.deepEqual(cols,['board_id','created_at','id','page_id','snapshot','snapshot_bytes','source_hash','taken_at','views','workspace_id'],'no viewer, address or device column');
  });
  await t.test('deleting the board empties board_id (reader 404), the same board id can be shared again; deleting the page removes the pair',async()=>{
   await owner(c=>c.query("delete from public.app_note_boards where workspace_id=$1 and id='bboard001'",[WS_A]));
   const row=await one(owner,'select board_id,workspace_id from public.app_board_share_pages where page_id=$1',[page.id]);
   assert.equal(row.board_id,null);assert.equal(row.workspace_id,WS_A);
   await owner(c=>c.query("insert into public.app_note_boards(workspace_id,id,name) values($1,'bboard001','다시 만든 보드')",[WS_A]));
   await server(c=>c.query(pairSql,[WS_A,page2.id,'bboard001']));
   await pool.query('delete from public.app_board_share_pages where page_id=$1',[page.id]);
   await pool.query('alter table public.app_share_pages disable trigger user');
   await pool.query('delete from public.app_share_pages where id=$1',[page2.id]);
   await pool.query('alter table public.app_share_pages enable trigger user');
   assert.equal((await pool.query('select count(*)::int n from public.app_board_share_pages')).rows[0].n,0);
  });
  await t.test('rollback: blocked while a shared board exists, then removes only the new table, function and record',async()=>{
   await server(c=>c.query(pairSql,[WS_A,page.id,'bboard002']));
   await server(c=>c.query('update public.app_board_share_pages set snapshot=$1,snapshot_bytes=$2,taken_at=now(),source_hash=$3 where page_id=$4',[SNAP,SNAP.length,HASH,page.id]));
   await assert.rejects(pool.query(rollback),/BOARD_SHARE_ROLLBACK_BLOCKED: shared boards exist/);await pool.query('rollback');
   await pool.query("delete from public.app_note_boards where id='bboard002'");
   assert.equal((await pool.query('select count(*)::int n from public.app_board_share_pages where board_id is null and snapshot is not null')).rows[0].n,1,'보드를 지운 짝(이미 404)은 되돌리기를 막지 않는다');
   await pool.query(rollback);
   const after=items((await pool.query(precheck)).rows);
   for(const k of Object.keys(pre))assert.equal(after[k],pre[k],k);
   await assert.rejects(pool.query(rollback),/BOARD_SHARE_ROLLBACK_BLOCKED: migration record differs/);await pool.query('rollback');
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

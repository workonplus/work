// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// DBSIZE130(20261220010000_cloud_pieces_trim, 요청 #3646, SQL Editor 전용): 파일 목록 사본에서 텔레그램 자동 수집 조각 줄만 지운다.
// 지키는 것: Edge cloud-files/pieces.mjs와 같은 판정, 보통 json·다른 작업공간·원드라이브·폴더 줄 보존, 사전 조건마다 멈춤, 다시 적용 거절, 권한·RLS 그대로, 되돌리기(다시 훑기).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {isPiece} from '../../supabase/functions/cloud-files/pieces.mjs';
const version='20261220010000',stem=version+'_cloud_pieces_trim';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const WS='00000000-0000-0000-0000-000000000001',WS2='00000000-0000-0000-0000-000000000002';
const setup=`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema supabase_migrations; create schema private;
  create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
  create function private.app_is_workspace_owner(p uuid) returns boolean language sql stable as $$ select p::text = current_setting('test.ws', true) $$;
  grant usage on schema private to authenticated;
  create table public.app_cloud_sync(workspace_id uuid not null, source text not null, cursor text, next_page text, scan_started_at timestamptz, index_done_at timestamptz, synced_at timestamptz, updated_at timestamptz not null default now(), primary key (workspace_id, source));
  create table public.app_cloud_items(workspace_id uuid not null, source text not null, item_id text not null, parent_id text, name text not null,
    is_folder boolean not null default false, mime text, size_bytes bigint, modified_at timestamptz, created_at timestamptz, hash text,
    trashed boolean not null default false, seen_at timestamptz not null default now(), updated_at timestamptz not null default now(), primary key (workspace_id, source, item_id));
  create index app_cloud_items_parent_idx on public.app_cloud_items(workspace_id, source, parent_id);
  create table public.app_cloud_stars(workspace_id uuid not null, source text not null, item_id text not null, primary key (workspace_id, source, item_id));
  create table public.app_cloud_jobs(workspace_id uuid not null, src_source text not null, src_id text, status text not null);
  create table public.app_documents(workspace_id uuid not null, file_id text);
  alter table public.app_cloud_items enable row level security;
  revoke all on public.app_cloud_items from public, anon, authenticated, service_role;
  create policy cloud_items_owner_read on public.app_cloud_items for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  grant select on public.app_cloud_items to authenticated;
  grant select, insert, update, delete on public.app_cloud_items to service_role;`;
// 폴더: H=messages, M=달, X=messages 아래 달 아님, Y=messages 아닌 곳 아래 달, 가짜 이름만.
const folders=[['R',null,'12345678_가상방'],['H','R','messages'],['M','H','2026-12'],['M13','H','2026-13'],['X','H','기타'],['D',null,'가상 자료'],['Y','D','2026-12']];
const files=[['p1','M','1.json',900],['p2','M','123456789.json',65536],['p3','M','77.json',0],
  ['k-big','M','78.json',65537],['k-nosize','M','79.json',null],['k-name','M','room.json',900],['k-neg','M','-5.json',900],['k-case','M','5.JSON',900],['k-copy','M','5 (2).json',900],['k-long','M','9'.repeat(21)+'.json',900],['k-txt','M','5.json.txt',900],
  ['k-m13','M13','1.json',900],['k-x','X','1.json',900],['k-y','Y','1.json',900],['k-root',null,'2026.json',900],['k-home','H','1.json',900],['k-orphan','NONE','1.json',900]];

test('cloud pieces trim: same rule as Edge, keeps everything else, stops when unexpected, rollback rescans',{timeout:120000},async t=>{
 let cluster,pool;
 const {default:EmbeddedPostgres}=await import('embedded-postgres');
 const directory=await mkdtemp(join(tmpdir(),'cloud-pieces-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex');
 cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 await cluster.initialise();await cluster.start();
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(setup);
  const put=(ws,src,id,parent,name,folder,size)=>pool.query("insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name,is_folder,size_bytes,seen_at) values($1,$2,$3,$4,$5,$6,$7,now()-interval '1 day')",[ws,src,id,parent,name,folder,size]);
  for(const [id,up,name] of folders){await put(WS,'gd',id,up,name,true,null);await put(WS,'od',id,up,name,true,null);}
  for(const [id,up,name,size] of files){await put(WS,'gd',id,up,name,false,size);await put(WS,'od',id,up,name,false,size);}
  // 다른 작업공간: 폴더 없이 같은 번호의 줄(폴더를 작업공간 너머로 잇지 않음).
  await put(WS2,'gd','p1','M','1.json',false,900);await put(WS2,'gd','own','D2','내 파일.json',false,900);
  await pool.query("insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name,size_bytes,seen_at) select $1,'gd','bulk'||g,'M',(1000+g)||'.json',1000,now()-interval '1 day' from generate_series(1,5000) g",[WS]);
  await pool.query("insert into public.app_cloud_sync(workspace_id,source,cursor,index_done_at) values($1,'gd','c1',now()),($1,'od','c2',now()),($2,'gd','c3',now())",[WS,WS2]);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary,vacuum]=await Promise.all([...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)),read('docs/ops/cloud-pieces-vacuum.sql')]);
  const run=async sql=>{const c=await pool.connect();try{return await c.query(sql);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const kv=async sql=>Object.fromEntries((await pool.query(sql)).rows.map(r=>[r.item,r.value]));
  const yes=(sql,got,n)=>{const keys=[...sql.matchAll(/^-- expect: (.+) = 예$/gm)].map(m=>m[1]);assert.equal(keys.length,n);for(const k of keys)assert.equal(got[k],'예',k);};
  const all=async()=>(await pool.query("select workspace_id ws,source,item_id,parent_id,name,is_folder,size_bytes::int from public.app_cloud_items order by 1,2,3")).rows;
  const stops=async(sql,undo,re)=>{await pool.query(sql);const n=(await all()).length;await assert.rejects(run(migration),re);assert.equal((await all()).length,n);await pool.query(undo);};

  await t.test('files: SQL Editor only, one transaction, read-only checks, vacuum alone, no names in outputs',()=>{
   for(const mode of ['apply','dry-run'])assert.throws(()=>prepareMigration({mode,version,runId:'1',root}),undefined,mode);
   assert.match(migration.trim(),/^begin;[\s\S]*commit;$/);
   const code=migration.replace(/--.*$/gm,'').replace(/insert into supabase_migrations[\s\S]*?\]\);/,'');
   assert.doesNotMatch(code,/\bgrant\b|create policy|security definer|rtw_|\bcascade\b|\bdrop\b|\balter\b|\btruncate\b|https?:/i);
   assert.equal(code.match(/\bdelete from\b/g).length,1);
   for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(sql.replace(/--.*$/gm,'').replace(/'[^']*'/g,"''"),/\b(insert|update|delete|create|drop|alter|begin|commit)\b/i);
   assert.equal(vacuum.trim(),'vacuum (full, analyze) public.app_cloud_items;');
   assert.equal(summary.trim().split('\n').length,3);
  });

  const before=await all(),pre=await kv(precheck);
  // Edge 판정(JS)으로 고른 남길 줄 = migration 뒤 남는 줄.
  const at=new Map(before.map(r=>[[r.ws,r.source,r.item_id].join(),r])),up=r=>r?.parent_id?at.get([r.ws,r.source,r.parent_id].join()):null;
  const keep=before.filter(r=>!isPiece(r,up(r),up(up(r))));
  await t.test('precheck yes and counts; each unexpected state stops and changes nothing',async()=>{
   yes(precheck,pre,8);
   assert.equal(before.length-keep.length,5003);assert.equal(pre['pieces to delete'],'5003');assert.equal(pre['rows to keep'],String(keep.length));
   await pool.query(snapshot);
   await stops("update public.app_cloud_items set seen_at=now() where item_id='p1' and source='gd'","update public.app_cloud_items set seen_at=now()-interval '1 day'",/CLOUD_PIECES_STILL_WRITTEN/);
   await stops(`insert into public.app_cloud_stars values('${WS}','gd','p1')`,'delete from public.app_cloud_stars',/CLOUD_PIECES_IN_USE/);
   await stops(`insert into public.app_documents values('${WS}','p1')`,'delete from public.app_documents',/CLOUD_PIECES_IN_USE/);
   await stops(`insert into public.app_cloud_jobs values('${WS}','gd','p1','queued')`,'delete from public.app_cloud_jobs',/CLOUD_PIECES_IN_USE/);
   await stops(`insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name,is_folder) values('${WS2}','gd','H','R','messages',true),('${WS2}','gd','M','H','2026-12',true)`,`delete from public.app_cloud_items where workspace_id='${WS2}' and item_id in ('H','M')`,/CLOUD_PIECES_COUNT_UNEXPECTED/);
   await stops('alter table public.app_cloud_items disable row level security','alter table public.app_cloud_items enable row level security',/CLOUD_PIECES_PREREQUISITE_CHANGED/);
   // 끝난 전송 기록은 막지 않는다.
   await pool.query(`insert into public.app_cloud_jobs values('${WS}','gd','p1','done')`);
  });

  await t.test('apply: only pieces go, same as the Edge rule; policies, grants, RLS same; second apply refused; vacuum shrinks',async()=>{
   const size=async()=>Number((await pool.query("select pg_total_relation_size('public.app_cloud_items') n")).rows[0].n),big=await size();
   await run(migration);
   assert.deepEqual(await all(),keep);
   const post=await kv(postcheck);yes(postcheck,post,3);
   assert.equal(post['policy and grant hash'],pre['policy and grant hash']);assert.equal(post['rows to keep'],pre['rows to keep']);
   await assert.rejects(run(migration),/CLOUD_PIECES_PREREQUISITE_CHANGED/);
   await pool.query(vacuum);assert.ok(await size()<big/4);
   assert.deepEqual(await all(),keep);
   const c=await pool.connect();
   try{
    await c.query(`begin; set local role authenticated; set local test.ws='${WS2}'`);
    assert.deepEqual((await c.query('select item_id from public.app_cloud_items order by 1')).rows.map(r=>r.item_id),['own','p1']);
    await assert.rejects(c.query('delete from public.app_cloud_items'),/permission denied/);
    await c.query('rollback; begin; set local role anon');
    await assert.rejects(c.query('select 1 from public.app_cloud_items'),/permission denied/);
   }finally{await c.query('rollback');c.release();}
  });

  await t.test('rollback: resets only that workspace Google scan, removes history, twice is harmless, can apply again',async()=>{
   const sync=async()=>(await pool.query("select workspace_id||source k,cursor,index_done_at is null fresh from public.app_cloud_sync order by 1")).rows;
   await run(rollbackSQL);
   const once=await sync();
   assert.deepEqual(once.map(r=>[r.cursor,r.fresh]),[[null,true],['c2',false],['c3',false]]);
   await pool.query("update public.app_cloud_sync set cursor='again' where cursor is null");
   await run(rollbackSQL);assert.equal((await sync())[0].cursor,'again');
   await put(WS,'gd','p1','M','1.json',false,900);
   yes(precheck,await kv(precheck),8);await run(migration);assert.deepEqual(await all(),keep);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

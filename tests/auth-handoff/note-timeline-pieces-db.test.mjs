// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 기록 조각 순서 칸(요청 #4187, 20261220110000_note_timeline_pieces): 승인형 workflow plan·dry-run·apply 통과, 주인만 쓰기, 모양 검사,
// 옛 줄은 그대로(비어 있음), 되돌리면 snapshot 그대로, 다시 적용 가능.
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
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261220110000',name='note_timeline_pieces',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
const F1='36000000-0000-4000-8000-000000000001',F_OTHER='36000000-0000-4000-8000-000000000002';
const N1='37000000-0000-4000-8000-000000000001',N_TRASH='37000000-0000-4000-8000-000000000002',N_OTHER='37000000-0000-4000-8000-000000000003';
const att=id=>({drive_file_id:id,file_name:id+'.jpg',mime_type:'image/jpeg',size_bytes:1000});
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

test('note timeline pieces db: plan, dry-run, apply, owner only, shapes, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'note-pieces-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query(`create table public.app_notes(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id),
     kind text not null default 'note', title text, archived_at timestamptz, metadata jsonb not null default '{}'::jsonb,
     attachments jsonb not null default '[]'::jsonb, deleted_at timestamptz, updated_at timestamptz not null default now());
   alter table public.app_notes enable row level security;
   revoke all on table public.app_notes from public, anon, authenticated, service_role;
   grant select, insert, update, delete on table public.app_notes to authenticated;
   create policy notes_owner_all on public.app_notes for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`);
  await pool.query(await read('supabase/migrations/20261028170000_note_folders.sql'));
  await pool.query(await read('supabase/migrations/20261211080000_note_properties.sql'));
  await pool.query(`insert into public.app_note_folders(id,workspace_id,name,sort_order) values ('${F1}','${WS_A}','가상 식물',1024),('${F_OTHER}','${WS_B}','남의 폴더',1024)`);
  await pool.query(`insert into public.app_notes(id,workspace_id,title,attachments,deleted_at) values
    ('${N1}','${WS_A}','P-001 가상 화분',$1,null),('${N_TRASH}','${WS_A}','P-002 휴지통',$1,now()),('${N_OTHER}','${WS_B}','남의 노트',$2,null)`,
    [JSON.stringify([att('photoA1'),att('photoA2'),att('photoA3')]),JSON.stringify([att('photoB1')])]);
  await pool.query(await read('supabase/migrations/20261217030000_note_timeline.sql'));
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const add=(who,pieces,extra={})=>who(c=>c.query('insert into public.app_note_timeline(note_id,day,memo,photo_files,pieces) values ($1,$2,$3,$4,$5) returning id,version,pieces',
   [extra.note??N1,'2026-12-01',extra.memo??null,JSON.stringify(extra.photos??[]),pieces===null?null:JSON.stringify(pieces)])).then(r=>r.rows[0]);
  const old=(await owner(c=>c.query("insert into public.app_note_timeline(note_id,day,memo) values ($1,'2026-11-01','옛 기록') returning id,version",[N1]))).rows[0];
  const before=(await pool.query(snapshot)).rows;

  await t.test('plan: expanded rules, no definer function',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.ok(plan&&!plan.rejected,JSON.stringify(plan).slice(0,400));
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/create\s+(extension|function|policy|trigger|table)|\brtw_|\bto\s+(anon|public)\b/i);
  });
  await t.test('precheck yes; dry-run leaves no trace; apply passes; second apply refused',async()=>{
   for(const r of (await pool.query(precheck)).rows)if(!/grants|hash|triggers/.test(r.item))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)if(!/grants|hash|triggers/.test(r.item))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('old rows stay as they were; owner writes pieces, keeps order, edit bumps version',async()=>{
   assert.deepEqual((await owner(c=>c.query('select memo,version,pieces from public.app_note_timeline where id=$1',[old.id]))).rows,[{memo:'옛 기록',version:1,pieces:null}]);
   const list=[{t:'text',text:'처음'},{t:'photo',id:'photoA2',memo:'잎'},{t:'video',id:'vid_1',ms:4200},{t:'photo',id:'photoA1'}];
   const made=await add(owner,list,{memo:'처음\n잎',photos:['photoA2','photoA1']});assert.deepEqual(made.pieces,list);
   const turned=[...list].reverse();
   const r=await owner(c=>c.query('update public.app_note_timeline set pieces=$1 where id=$2 and version=1 returning version,pieces',[JSON.stringify(turned),made.id]));
   assert.equal(r.rows[0].version,2);assert.deepEqual(r.rows[0].pieces,turned);
   await owner(c=>c.query('update public.app_note_timeline set pieces=null where id=$1',[made.id]));
  });
  await t.test('others cannot read or write pieces',async()=>{
   await assert.rejects(add(stranger,[{t:'text',text:'x'}]),{message:/NOTE_TIMELINE_NOTE/});
   assert.equal(await stranger(c=>c.query("update public.app_note_timeline set pieces='[{\"t\":\"text\",\"text\":\"x\"}]'")).then(r=>r.rowCount),0);
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query('select pieces from public.app_note_timeline')),{code:'42501'});
  });
  await t.test('shape check',async()=>{
   const bads=[[],{},'x',5,[1],['x'],[null],[{t:'file',id:'a'}],[{t:'text'}],[{t:'text',text:3}],[{t:'photo'}],[{t:'photo',id:'bad id'}],[{t:'video',id:7}],[{t:'video',id:''}],
    [{t:'text',text:'a'},{t:'photo',id:'a/b'}],Array.from({length:81},()=>({t:'text',text:'a'})),[{t:'text',text:'가'.repeat(9000)}]];
   for(const b of bads)await assert.rejects(add(owner,b),{code:'23514'},JSON.stringify(b).slice(0,80));
  });
  await t.test('rollback restores the snapshot; apply again works',async()=>{
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

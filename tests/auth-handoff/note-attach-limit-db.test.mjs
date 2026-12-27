// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic.
// NOTE-첨부한도없애기 ②(20261206010000_note_attach_limit_high): app_notes_attachments_check의 개수 상한 20 → 1000 + 전체 크기 16 MiB 상한.
// 노트 표는 이 migration이 쓰는 칸·정책 모양만 합성하고, 옛 검사는 운영에 있는 20261013034836의 정의 원문을 그대로 꺼내 붙인다.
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
import {fixture,OWNER,STRANGER,WS_A} from './basket4-fixture.mjs';
import {prepareMigration,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
const version='20261206010000',name='note_attach_limit_high',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const notesShape=`
  insert into supabase_migrations.schema_migrations(version,name) values ('20261013034836','basket_photo_ocr_db');
  create table public.app_notes(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    kind text not null default 'note',raw_text text not null default 'x',attachments jsonb not null default '[]'::jsonb,deleted_at timestamptz);
  alter table public.app_notes enable row level security;
  revoke all on public.app_notes from public,anon,authenticated,service_role;
  grant select,insert,update,delete on public.app_notes to authenticated;
  create policy notes_owner_all on public.app_notes for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy app_notes_trash_hidden on public.app_notes as restrictive for all to authenticated using (deleted_at is null) with check (deleted_at is null);`;
const att=i=>({drive_file_id:'f'+i,file_name:'x'+i+'.png',mime_type:'image/png',size_bytes:42});
const list=n=>JSON.stringify(Array.from({length:n},(_,i)=>att(i)));
// 큰 OCR 글자가 든 첨부 n개(앞 20칸은 칸별 글자 수 검사에 맞게 짧게, 20번째 뒤는 길게).
const bigSql=(n,len)=>`select jsonb_agg(jsonb_build_object('drive_file_id','f'||g,'file_name','x.png','mime_type','image/png','size_bytes',42,
  'ocr',jsonb_build_object('state','done','attempt_id','11111111-1111-4111-8111-111111111111','original_file_id','f'||g,
  'text',case when g<=20 then 'a' else repeat('a',${len}) end,'cleanup_state','created','temp_document_id','t'||g))) from generate_series(1,${n}) g`;

test('NOTE-첨부한도없애기 DB: 20개 상한이 풀리고 높은 보호선만 남는다, 정책·권한 그대로, rollback은 20개 넘는 노트가 있으면 멈춤',async t=>{
 let cluster,pool;
 const directory=await mkdtemp(join(tmpdir(),'note-attach-limit-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex');
 cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1']});
 await cluster.initialise();await cluster.start();
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(notesShape);
  const oldFile=await read('supabase/migrations/20261013034836_basket_photo_ocr_db.sql');
  const start=oldFile.indexOf('alter table public.app_notes\nadd constraint app_notes_attachments_check check ('),end=oldFile.indexOf('    else false end\n  );',start)+'    else false end\n  );'.length;
  assert.ok(start>0&&end>start);
  await pool.query(oldFile.slice(start,end));
  const migration=await read('supabase/migrations/'+stem+'.sql'),rollbackSQL=await read('docs/'+stem+'.rollback.sql');
  const snapshot=await read('docs/'+stem+'.snapshot.sql'),precheck=await read('docs/'+stem+'.precheck.sql'),postcheck=await read('docs/'+stem+'.postcheck.sql');
  const v=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value??r.ok]));
  const yesNo=rows=>Object.entries(v(rows)).filter(([,x])=>x==='예'||x==='아니오');
  const history=async()=>(await pool.query('select count(*)::int n from supabase_migrations.schema_migrations where version=$1 and name=$2',[version,name])).rows[0].n;
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const put=json=>pool.query('insert into public.app_notes(workspace_id,attachments) values($1,$2::jsonb) returning id',[WS_A,json]);
  const before=(await pool.query(snapshot)).rows,beforeCheck=(await pool.query(precheck)).rows;

  await t.test('pair files pass the workflow parser; the migration takes the approval-once expanded flow',async()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   assert.equal(prepareMigration({mode:'apply',version,runId:'1',root}).rules,'expanded');
   assert.equal(prepareMigration({mode:'dry-run',version,runId:'1',root}).rules,'expanded');
  });
  await t.test('before: 20 attachments are accepted, the 21st is refused by the old check; precheck reads the real definition (all 예)',async()=>{
   await put(list(20));
   await assert.rejects(put(list(21)),/app_notes_attachments_check/);
   for(const [k,x] of yesNo(beforeCheck))assert.equal(x,'예',k);
   assert.equal(v(beforeCheck)['attachments check still caps at 20 per note'],'예');
   await pool.query('delete from public.app_notes');
  });
  await t.test('a changed previous step stops apply and changes nothing; dry-run leaves no trace',async()=>{
   await pool.query("update supabase_migrations.schema_migrations set name='x' where version='20261013034836'");
   await assert.rejects(pool.query(migration),/NOTE_ATTACH_LIMIT_PREREQUISITE_CHANGED/);await pool.query('rollback');
   await pool.query("update supabase_migrations.schema_migrations set name='basket_photo_ocr_db' where version='20261013034836'");
   assert.equal(await history(),0);assert.deepEqual((await pool.query(snapshot)).rows,before);
   await pool.query(migration.replace(/commit;\s*$/,'rollback;'));
   assert.equal(await history(),0);assert.deepEqual((await pool.query(snapshot)).rows,before);
   await assert.rejects(put(list(21)),/app_notes_attachments_check/);
  });
  await t.test('apply: record 1 row; postcheck all 예; 21, 80 and 1000 attachments are accepted, 1001 is refused',async()=>{
   await pool.query(migration);assert.equal(await history(),1);
   for(const [k,x] of yesNo((await pool.query(postcheck)).rows))assert.equal(x,'예',k);
   for(const n of [21,25,80,1000])await put(list(n));
   await assert.rejects(put(list(1001)),/app_notes_attachments_check/);
   // 칸 모양 검사는 그대로: 파일 이름이 없거나 모르는 열쇠가 있으면 21개째 뒤에서도 거절.
   const bad=JSON.parse(list(30));delete bad[25].file_name;
   await assert.rejects(put(JSON.stringify(bad)),/app_notes_attachments_check/);
   const extra=JSON.parse(list(30));extra[27].secret='x';
   await assert.rejects(put(JSON.stringify(extra)),/app_notes_attachments_check/);
   await assert.rejects(put('{"a":1}'),/app_notes_attachments_check/);
  });
  await t.test('OCR text: the first 20 keep the per-item limit; the total size cap (16 MiB) covers the rest',async()=>{
   const ok=(await pool.query(bigSql(300,30000))).rows[0].jsonb_agg; // 약 9 MB
   await put(JSON.stringify(ok));
   const tooBig=(await pool.query(bigSql(700,30000))).rows[0].jsonb_agg; // 약 21 MB
   await assert.rejects(put(JSON.stringify(tooBig)),/app_notes_attachments_check/);
   const first=(await pool.query(bigSql(30,30000))).rows[0].jsonb_agg;first[3].ocr.text='a'.repeat(16385);
   await assert.rejects(put(JSON.stringify(first)),/app_notes_attachments_check/);
   await pool.query('delete from public.app_notes');
  });
  await t.test('the owner saves 25 attachments through RLS; a stranger sees nothing; anon still has no access; policies unchanged',async()=>{
   await as('authenticated',OWNER,c=>c.query('insert into public.app_notes(workspace_id,attachments) values($1,$2::jsonb)',[WS_A,list(25)]));
   assert.equal((await as('authenticated',OWNER,c=>c.query('select jsonb_array_length(attachments) n from public.app_notes'))).rows[0].n,25);
   assert.equal((await as('authenticated',STRANGER,c=>c.query('select count(*)::int n from public.app_notes'))).rows[0].n,0);
   assert.equal((await pool.query("select has_table_privilege('anon','public.app_notes','select,insert,update,delete') g")).rows[0].g,false);
   assert.deepEqual((await pool.query("select polname,polpermissive from pg_policy where polrelid='public.app_notes'::regclass order by polname")).rows.map(r=>r.polname+':'+r.polpermissive),['app_notes_trash_hidden:false','notes_owner_all:true']);
  });
  await t.test('rollback stops while a note has more than 20 attachments, then restores the old check and removes the record',async()=>{
   await assert.rejects(pool.query(rollbackSQL),/NOTE_ATTACH_LIMIT_ROLLBACK_BLOCKED/);await pool.query('rollback');
   assert.equal(await history(),1);
   await pool.query('delete from public.app_notes where jsonb_array_length(attachments)>20');
   await pool.query(rollbackSQL);
   assert.equal(await history(),0);assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const [k,x] of yesNo((await pool.query(postcheck)).rows))assert.equal(x,'예',k);
   await put(list(20));await assert.rejects(put(list(21)),/app_notes_attachments_check/);
  });
  // 요청 #4724: 서버가 저장하는 찍은 시각(taken_at)을 DB 검사가 거절해 일기 사진이 올라가지 않던 고장.
  await t.test('taken_at: refused before, accepted after (UTC ISO text only), other keys still refused, rollback guards stored values',async()=>{
   const stem2='20261218180000_note_attach_taken_at',version2='20261218180000';
   const [mig2,roll2,pre2,post2,snap2]=await Promise.all(['supabase/migrations/'+stem2+'.sql',...['rollback','precheck','postcheck','snapshot'].map(x=>'docs/'+stem2+'.'+x+'.sql')].map(read));
   for(const sql of [pre2,post2,snap2])assert.equal(checkSQL(sql).baselineNull,false);
   assert.equal(prepareMigration({mode:'apply',version:version2,runId:'1',root}).rules,'expanded');
   await assert.rejects(pool.query(mig2),/NOTE_ATTACH_TAKEN_AT_PREREQUISITE_CHANGED/);await pool.query('rollback');
   await pool.query('delete from public.app_notes');await pool.query(migration);
   const taken=x=>JSON.stringify([att(1),{...att(2),taken_at:x}]);
   await assert.rejects(put(taken('2026-12-18T02:30:00.000Z')),/app_notes_attachments_check/);
   for(const [k,x] of yesNo((await pool.query(pre2)).rows))assert.equal(x,'예',k);
   const was=(await pool.query(snap2)).rows;
   await pool.query(mig2.replace(/commit;\s*$/,'rollback;'));assert.deepEqual((await pool.query(snap2)).rows,was);
   await pool.query(mig2);
   for(const [k,x] of yesNo((await pool.query(post2)).rows))assert.equal(x,'예',k);
   for(const ok of ['2026-12-18T02:30:00.000Z','1999-01-02T03:04:05Z'])await put(taken(ok));
   await put(list(80));await assert.rejects(put(list(1001)),/app_notes_attachments_check/);
   for(const bad of [1,null,'','어제','2026-12-18','2026-12-18T02:30:00+09:00',{a:1},['2026-12-18T02:30:00Z']])await assert.rejects(put(taken(bad)),/app_notes_attachments_check/,JSON.stringify(bad));
   await assert.rejects(put(JSON.stringify([{...att(1),secret:'x'}])),/app_notes_attachments_check/);
   await assert.rejects(pool.query(roll2),/NOTE_ATTACH_TAKEN_AT_ROLLBACK_BLOCKED/);await pool.query('rollback');
   await pool.query('delete from public.app_notes');await pool.query(roll2);
   assert.deepEqual((await pool.query(snap2)).rows,was);
   for(const [k,x] of yesNo((await pool.query(post2)).rows))assert.equal(x,'예',k);
   await assert.rejects(put(taken('2026-12-18T02:30:00.000Z')),/app_notes_attachments_check/);
  });
 }finally{
  if(pool)await closePool(pool);
  await cluster.stop();
 }
});

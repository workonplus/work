// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (no real file, folder or account names).
// 드라이브 폴더 목록 이어 받기(20261223200000_cloud_list_page):
// - 승인형 DB workflow 규칙 통과, dry-run은 아무것도 안 바꿈, 적용·사후 확인·되돌리기·다시 적용.
// - 쪽을 이어 붙이면 빠짐 0·겹침 0이고 전체 개수가 첫 쪽부터 맞다. 네 정렬 × 두 방향의 차례가 화면 차례(files-model.mjs sortRows, 폴더 → 파일 → 사진)와 같다.
// - 판이 같으면 줄 없음, 바뀌면 바뀐 줄·없어진 줄만. 이어 받는 사이 바뀌면 changed. 다른 작업공간·anon은 못 읽음.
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
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
import {sortRows,kindOf,isLockedItem} from '../../app/files-model.mjs';
import {readView,readAll,viewRows} from '../../app/files-paged.mjs';
const version='20261223200000',name='cloud_list_page',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const WS_A='10000000-0000-4000-8000-000000000001',WS_B='10000000-0000-4000-8000-000000000002',OWNER='20000000-0000-4000-8000-000000000001',STRANGER='20000000-0000-4000-8000-000000000002';
const oldList=(await read('supabase/migrations/20261102160000_cloud_files_index.sql')).match(/create function public\.app_cloud_list\([\s\S]*?\$\$;/)[0];
// 표·정책은 운영 migration과 같은 칸·같은 조건(20261102160000 · 20261219060000 · 20261220070000)의 필요한 부분만.
const fixture=`
 create role anon;create role authenticated;create role service_role bypassrls;create role supabase_read_only_user login bypassrls;grant pg_read_all_data to supabase_read_only_user;grant authenticated to postgres;
 create schema auth;create schema private;create schema supabase_migrations;
 create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
 insert into supabase_migrations.schema_migrations values('20261102160000','cloud_files_index',null);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.app_workspace_members(workspace_id uuid,user_id uuid,role text);
 insert into public.app_workspace_members values('${WS_A}','${OWNER}','owner'),('${WS_B}','${STRANGER}','owner');
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$select workspace_id from public.app_workspace_members where user_id=(select auth.uid()) and role='owner'$$;
 grant usage on schema auth,private to authenticated;
 create table public.app_cloud_items(workspace_id uuid not null,source text not null,item_id text not null,parent_id text,name text not null,is_folder boolean not null default false,mime text,size_bytes bigint,modified_at timestamptz,created_at timestamptz,hash text,trashed boolean not null default false,seen_at timestamptz not null default now(),updated_at timestamptz not null default now(),primary key(workspace_id,source,item_id));
 create index app_cloud_items_parent_idx on public.app_cloud_items(workspace_id,source,parent_id);
 create table public.app_cloud_stars(workspace_id uuid not null,source text not null,item_id text not null,created_at timestamptz not null default now(),primary key(workspace_id,source,item_id));
 create table public.app_documents(id uuid primary key,workspace_id uuid not null,file_id text);
 alter table public.app_cloud_items enable row level security;alter table public.app_cloud_stars enable row level security;alter table public.app_documents enable row level security;
 create policy cloud_items_owner_read on public.app_cloud_items for select to authenticated using(workspace_id=any(array(select private.app_my_owner_workspaces())));
 create policy cloud_stars_owner_read on public.app_cloud_stars for select to authenticated using(workspace_id=any(array(select private.app_my_owner_workspaces())));
 create policy docs_owner on public.app_documents for select to authenticated using(workspace_id=any(array(select private.app_my_owner_workspaces())));
 grant select on public.app_cloud_items,public.app_cloud_stars,public.app_documents to authenticated;
 ${oldList}
 revoke all on function public.app_cloud_list(text,text) from public;grant execute on function public.app_cloud_list(text,text) to authenticated;`;
const FN='public.app_cloud_list_page($1,$2,$3,$4,$5,$6,$7,$8)';

test('cloud list page: rules, paging, order, delta, privileges, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'cloud-list-page-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const callAs=sub=>b=>as('authenticated',sub,c=>c.query('select '+FN+' r',[b.p_source,b.p_parent_id,b.p_sort,b.p_desc,b.p_offset,b.p_limit,b.p_stamp,b.p_known])).then(r=>r.rows[0].r);
  const calls=[],call=async b=>{const r=await callAs(OWNER)(b);calls.push({b,r});return r;};
  const values=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value]));
  const before=(await pool.query(snapshot)).rows;

  await t.test('files pass the workflow rules; summary is 3 lines; nothing widens access',async()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run'])prepareMigration({mode,version,runId:'1',root});
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/\bto\s+(anon|public|service_role)\b|security definer|disable row level|create policy|drop\s|create (unique )?index|rtw_/i);
  });
  await t.test('precheck yes; dry-run changes nothing; apply passes; second apply refused; rollback restores; apply again',async()=>{
   for(const [item,value] of Object.entries(values(await readOnly(precheck))))if(/^(예|아니오)$/.test(value))assert.equal(value,'예',item);
   const dry=await run('dry-run','9001');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9002');assert.equal(apply.ok,true,apply.summary);
   for(const [item,value] of Object.entries(values(await readOnly(postcheck))))if(/^(예|아니오)$/.test(value))assert.equal(value,'예',item);
   assert.equal((await run('apply','9003')).ok,false);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const again=await run('apply','9004');assert.equal(again.ok,true,again.summary);
  });

  // 섞인 폴더: 폴더 230(쪽보다 많음) · 문서류 · 사진 · 같은 이름 40 · 대소문자만 다름 · 까다로운 글자 · 구글 문서 · 모르는 종류 · 잠긴 줄.
  const row=(i,o)=>({source:'od',item_id:'I!'+String(i).padStart(5,'0'),parent_id:'BIG',is_folder:false,mime:null,size_bytes:100+(i*7919)%5000,modified_at:new Date(Date.UTC(2026,0,1)+((i*104729)%900)*3600000).toISOString(),hash:null,...o});
  const EXT=['jpg','png','pdf','hwp','docx','xlsx','pptx','txt','mp4','mp3','zip','html','bin','','HEIC'];
  const all=[];let n=0;
  for(let i=1;i<=230;i++)all.push(row(++n,{name:'가짜 폴더 '+i,is_folder:true,size_bytes:null}));
  for(let i=1;i<=1500;i++){const e=EXT[i%EXT.length];all.push(row(++n,{name:`가짜 ${i%3?'문서':'사진'} ${i}${e?'.'+e:''}`,mime:e==='bin'?'image/x-raw':e===''?'text/plain':'application/octet-stream'}));}
  for(let i=0;i<40;i++)all.push(row(++n,{name:'같은 이름.pdf'}));
  for(const x of ["a,b(1)'\"\\&%.txt",'A.TXT','a.txt','B 2.txt','b 10.txt','007.txt','7.txt','20240101_000000001.jpg','20240101_99.jpg','🌿 잎.png','_밑줄.md','ㄱ.txt','123456789012345678901234567.txt'])all.push(row(++n,{name:x,mime:'text/plain'}));
  all.push(row(++n,{name:'잠긴 곳',size_bytes:0}));
  all.push(row(++n,{source:'gd',parent_id:'G',name:'구글 문서.jpg',mime:'application/vnd.google-apps.document',size_bytes:null}),row(++n,{source:'gd',parent_id:'G',name:'짝 있는 것.pdf',mime:'application/pdf'}),row(++n,{source:'gd',parent_id:'G',name:'구글 0.txt',size_bytes:0}));
  all.push(row(++n,{parent_id:null,name:'맨 위 파일.txt',mime:'text/plain'}));
  const put=(ws,r)=>pool.query('insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name,is_folder,mime,size_bytes,modified_at,hash) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[ws,r.source,r.item_id,r.parent_id,r.name,r.is_folder,r.mime,r.size_bytes,r.modified_at,r.hash]);
  await pool.query(`insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name,is_folder,mime,size_bytes,modified_at,hash)
   select '${WS_A}',source,item_id,parent_id,name,is_folder,mime,size_bytes,modified_at,hash from jsonb_populate_recordset(null::public.app_cloud_items,$1::jsonb)`,[JSON.stringify(all)]);
  await put(WS_A,row(++n,{name:'버린 것.txt'}));await pool.query("update public.app_cloud_items set trashed=true where name='버린 것.txt'");
  await put(WS_B,row(90001,{name:'남의 것.txt'}));
  await pool.query('insert into public.app_cloud_stars values($1,$2,$3)',[WS_A,'od','I!00300']);
  const gdPair=all.find(r=>r.name==='짝 있는 것.pdf').item_id;
  await pool.query('insert into public.app_documents values($1,$2,$3)',['30000000-0000-4000-8000-000000000001',WS_A,gdPair]);
  const here=all.filter(r=>r.source==='od'&&r.parent_id==='BIG'),shown=here.filter(r=>!isLockedItem(r));
  const ids=rows=>rows.map(r=>r.item_id),where={source:'od',parent:'BIG'};
  const grp=r=>r.is_folder?0:isLockedItem(r)?3:kindOf(r)==='image'?2:1;

  await t.test('first page: exact totals, every folder, server window; pages join with nothing missing or doubled',async()=>{
   let v=await readView(call,where,{want:200});
   assert.deepEqual(v.n,{folders:230,files:shown.length-230,images:shown.filter(r=>kindOf(r)==='image').length,locked:1});
   assert.equal(v.rows.length,230,'폴더 전부');assert.ok(v.rows.every(r=>r.is_folder));
   for(let turn=0;v.rows.length<v.total&&turn<50;turn++)v=await readView(call,where,{view:v,want:v.rows.length+137});
   assert.equal(new Set(ids(v.rows)).size,here.length);assert.equal(v.rows.length,here.length);
   assert.deepEqual([...ids(v.rows)].sort(),[...ids(here)].sort());
   assert.equal(v.rows.find(r=>r.item_id==='I!00300').starred,true);
   for(const r of v.rows){const o=here.find(x=>x.item_id===r.item_id);assert.deepEqual([r.name,r.is_folder,r.mime,r.size_bytes,Date.parse(r.modified_at),r.parent_id,r.source],[o.name,o.is_folder,o.mime,o.size_bytes,Date.parse(o.modified_at),'BIG','od']);}
   const whole=await readAll(call,where,{page:500});assert.deepEqual([...ids(whole.rows)].sort(),[...ids(here)].sort());
  });
  await t.test('order matches the screen for name, date, size and kind in both directions',async()=>{
   // 화면 비교(naturalCompare)는 대소문자를 같게 보고 특수문자를 다르게 다룰 수 있어, 글자가 특별한 줄은 빼고 견준다(차례가 정해져 있는지는 위 시험이 본다).
   const plain=r=>/^(가짜|같은 이름)/.test(r.name);
   for(const key of ['name','modified','size','kind'])for(const dir of ['asc','desc']){
    const v=await readAll(call,where,{sort:key,desc:dir==='desc',page:700});
    const want=sortRows(here.filter(plain),key,dir).map((r,i)=>[grp(r),i,r.item_id]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(x=>x[2]);
    assert.deepEqual(ids(v.rows.filter(plain)),want,key+' '+dir);
   }
  });
  await t.test('google docs are not photos, zero-size google files are not locked, library mark, top folder, other sources',async()=>{
   const g=await readView(call,{source:'gd',parent:'G'},{want:200});
   assert.deepEqual(g.n,{folders:0,files:3,images:0,locked:0});assert.equal(g.rows.find(r=>r.item_id===gdPair).library_doc_id,'30000000-0000-4000-8000-000000000001');
   assert.deepEqual((await readView(call,{source:'od',parent:null},{want:200})).rows.map(r=>r.name),['맨 위 파일.txt']);
   assert.deepEqual((await readView(call,{source:'od',parent:'NONE'},{want:200})).rows,[]);
  });
  await t.test('reopen: same stamp sends no rows; a change sends only that row; removal, rename, star, insert in order',async()=>{
   let v=await readView(call,where,{want:600});calls.length=0;
   const same=await readView(call,where,{view:v});assert.deepEqual(calls.map(c=>[c.r.same,c.r.rows]),[[true,undefined]]);assert.deepEqual(ids(same.rows),ids(v.rows));
   const inWin=v.rows.filter(r=>!r.is_folder);
   await pool.query('delete from public.app_cloud_items where item_id=$1',[inWin[3].item_id]);
   await pool.query("update public.app_cloud_items set name='가짜 문서 0.pdf' where item_id=$1",[inWin[9].item_id]);
   await pool.query('insert into public.app_cloud_stars values($1,$2,$3)',[WS_A,'od',inWin[20].item_id]);
   await put(WS_A,row(++n,{name:'가짜 문서 5.5.txt',mime:'text/plain'}));calls.length=0;
   const next=await readView(call,where,{view:v});
   assert.equal(calls.length,1);assert.ok(calls[0].r.rows.length<=5,'바뀐 줄만: '+calls[0].r.rows.length);
   const fresh=await readView(call,where,{want:600});assert.deepEqual(next.rows,fresh.rows);assert.deepEqual(next.n,fresh.n);assert.equal(next.stamp,fresh.stamp);
   v=next;
  });
  await t.test('a change between pages never drops or doubles rows',async()=>{
   let v=await readView(call,where,{want:300});
   for(let i=0;v.rows.length<v.total&&i<60;i++){
    if(i%2)await put(WS_A,row(++n,{name:`가짜 문서 ${i*7}.pdf`}));else await pool.query('delete from public.app_cloud_items where item_id=$1',[v.rows[250+i].item_id]);
    v=await readView(call,where,{view:v,want:v.rows.length+150});assert.equal(new Set(ids(v.rows)).size,v.rows.length);
   }
   const db=(await pool.query("select item_id from public.app_cloud_items where workspace_id=$1 and source='od' and parent_id='BIG' and not trashed",[WS_A])).rows;
   assert.deepEqual([...ids(v.rows)].sort(),ids(db).sort());
   assert.equal(viewRows(v).length,db.length);
  });
  await t.test('names: same name in any case and numbered copies only',async()=>{
   const names=(who,list,parent='BIG')=>as('authenticated',who,c=>c.query('select public.app_cloud_names_in($1,$2,$3) r',['od',parent,list])).then(r=>r.rows[0].r);
   await put(WS_A,row(++n,{name:'보고 (2).PDF'}));await put(WS_A,row(++n,{name:'보고 (11).pdf'}));await put(WS_A,row(++n,{name:'보고서.pdf'}));
   assert.deepEqual((await names(OWNER,['보고.pdf'])).sort(),['보고 (11).pdf','보고 (2).PDF']);
   assert.deepEqual((await names(OWNER,['보고 (2).pdf'])).sort(),['보고 (11).pdf','보고 (2).PDF']);
   assert.deepEqual(await names(OWNER,['a.TXT']).then(x=>x.sort()),['A.TXT','a.txt']);
   assert.deepEqual(await names(OWNER,['없는 것.pdf']),[]);assert.deepEqual(await names(OWNER,['맨 위 파일.txt'],null),['맨 위 파일.txt']);
   assert.deepEqual(await names(STRANGER,['보고.pdf']),[]);
  });
  await t.test('only the owner reads; anon and service_role cannot run; bad input refused',async()=>{
   const s=await readView(callAs(STRANGER),where,{want:200});assert.deepEqual(s.rows.map(r=>r.name),['남의 것.txt']);
   assert.equal((await readView(callAs('20000000-0000-4000-8000-000000000009'),where,{want:200})).total,0);
   for(const role of ['anon','service_role'])for(const sql of ["select public.app_cloud_list_page('od','BIG','name',false,0,10,null,null)","select public.app_cloud_names_in('od','BIG',array['a'])"])
    await assert.rejects(as(role,OWNER,c=>c.query(sql)),{code:'42501'});
   for(const bad of [{p_source:'xx'},{p_sort:'id'},{p_offset:-1},{p_limit:0},{p_limit:5001},{p_known:'가'},{p_known:'0123456789',p_offset:5}])
    await assert.rejects(call({p_source:'od',p_parent_id:'BIG',p_sort:'name',p_desc:false,p_offset:0,p_limit:10,p_stamp:null,p_known:null,...bad}),{code:'22023'});
  });
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});

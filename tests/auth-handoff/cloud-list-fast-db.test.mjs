// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (no real file, folder or account names).
// 드라이브 폴더 목록 가볍게(20270102000000_cloud_list_fast):
// - 승인형 DB workflow 규칙 통과, dry-run은 아무것도 안 바꿈, 적용·사후 확인·두 번째 적용 거절·되돌리기·다시 적용.
// - 새 함수의 답이 예전 함수의 답과 글자까지 같다(판·줄 지문·차례·개수·차이 묻기): 적용 전에 받아 둔 답, 그리고 그대로 남긴 예전 본문(app_cloud_list_page_plain)과 견준다.
//   무작위 가짜 자료(숫자 뭉치·대소문자·한글·특수 글자·같은 이름·빈 값·구글 문서·잠긴 줄·휴지통·남의 줄) × 네 정렬 × 두 방향 × 쪽 × 판 × 차이 묻기 × 계획 방식 셋.
// - 줄을 하나라도 바꾸면(넣기·고치기·옮기기·휴지통·지우기·별표·업무 자료 표시) 판이 달라지고 그 값이 예전 계산과 같다 — '바뀐 것 없음'으로 잘못 답하는 길이 없다.
// - 새 칸은 DB가 스스로 채운다(서버 역할의 쓰기 그대로 통과). 화면 역할은 쓰지 못하고, anon·service_role은 목록 함수를 실행하지 못한다. 남의 줄·주인 아닌 사람 0줄.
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
import {readAll} from '../../app/files-paged.mjs';
const version='20270102000000',name='cloud_list_fast',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const WS_A='10000000-0000-4000-8000-000000000001',WS_B='10000000-0000-4000-8000-000000000002',WS_C='10000000-0000-4000-8000-000000000003';
const OWNER='20000000-0000-4000-8000-000000000001',STRANGER='20000000-0000-4000-8000-000000000002',TWO='20000000-0000-4000-8000-000000000003',NOBODY='20000000-0000-4000-8000-000000000009';
const oldList=(await read('supabase/migrations/20261102160000_cloud_files_index.sql')).match(/create function public\.app_cloud_list\([\s\S]*?\$\$;/)[0];
// 표·정책·색인은 운영 migration과 같은 칸·같은 조건(20261102160000 · 20261104120000 · 20261219060000 · 20261219210000 · 20261220070100)의 필요한 부분만.
const fixture=`
 create role anon;create role authenticated;create role service_role bypassrls;create role supabase_read_only_user login bypassrls;grant pg_read_all_data to supabase_read_only_user;grant authenticated to postgres;grant service_role to postgres;
 create schema auth;create schema private;create schema supabase_migrations;
 create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
 insert into supabase_migrations.schema_migrations values('20261102160000','cloud_files_index',null);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.app_workspace_members(workspace_id uuid,user_id uuid,role text);
 insert into public.app_workspace_members values('${WS_A}','${OWNER}','owner'),('${WS_B}','${STRANGER}','owner'),('${WS_A}','${TWO}','owner'),('${WS_C}','${TWO}','owner');
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$select workspace_id from public.app_workspace_members where user_id=(select auth.uid()) and role='owner'$$;
 revoke all on function private.app_my_owner_workspaces() from public;grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
 grant usage on schema auth,private to authenticated,service_role;
 create table public.app_cloud_items(workspace_id uuid not null,source text not null,item_id text not null,parent_id text,name text not null,is_folder boolean not null default false,mime text,size_bytes bigint,modified_at timestamptz,created_at timestamptz,hash text,trashed boolean not null default false,seen_at timestamptz not null default now(),updated_at timestamptz not null default now(),primary key(workspace_id,source,item_id),
  constraint app_cloud_items_name_check check (char_length(name) between 1 and 400));
 create index app_cloud_items_parent_idx on public.app_cloud_items(workspace_id,source,parent_id);
 create index app_cloud_items_seen_idx on public.app_cloud_items(workspace_id,source,seen_at);
 create index app_cloud_items_big_idx on public.app_cloud_items(workspace_id,source,size_bytes desc nulls last) where not is_folder and not trashed;
 create index app_cloud_items_recent_idx on public.app_cloud_items(workspace_id,source,modified_at desc nulls last) where not is_folder and not trashed;
 create table public.app_cloud_stars(workspace_id uuid not null,source text not null,item_id text not null,created_at timestamptz not null default now(),primary key(workspace_id,source,item_id));
 create table public.app_documents(id uuid primary key,workspace_id uuid not null,file_id text);
 create index app_documents_workspace_file_idx on public.app_documents(workspace_id,file_id) where file_id is not null;
 alter table public.app_cloud_items enable row level security;alter table public.app_cloud_stars enable row level security;alter table public.app_documents enable row level security;
 revoke all on public.app_cloud_items,public.app_cloud_stars,public.app_documents from public,anon,authenticated,service_role;
 create policy cloud_items_owner_read on public.app_cloud_items for select to authenticated using(workspace_id=any(array(select private.app_my_owner_workspaces())));
 create policy cloud_stars_owner_read on public.app_cloud_stars for select to authenticated using(workspace_id=any(array(select private.app_my_owner_workspaces())));
 create policy docs_owner on public.app_documents for select to authenticated using(workspace_id=any(array(select private.app_my_owner_workspaces())));
 grant select on public.app_cloud_items,public.app_cloud_stars,public.app_documents to authenticated;
 grant select,insert,update,delete on public.app_cloud_items,public.app_cloud_stars to service_role;
 ${oldList}
 revoke all on function public.app_cloud_list(text,text) from public;grant execute on function public.app_cloud_list(text,text) to authenticated;`;
const ARGS='($1,$2,$3,$4,$5,$6,$7,$8)',FN='public.app_cloud_list_page',PLAIN='public.app_cloud_list_page_plain';

// ── 가짜 자료: 씨앗이 정해진 난수(같은 실행 = 같은 자료) ──
function dice(seed){let s=seed>>>0;return n=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return Math.floor(s/4294967296*n);};}
const WORDS=['가짜','문서','사진','보고','Report','report','IMG','img','Scan','회의','ㄱ','Zeta','alpha','Ålpha','漢字','かな','🌿','_밑줄','a,b','(1)',"it's",'100%','a&b','x'];
const EXT=['jpg','JPG','jpeg','png','heic','HEIC','gif','pdf','PDF','hwp','hwpx','docx','xlsx','csv','pptx','txt','md','mp4','mov','mp3','zip','html','bin','','tar.gz','7z'];
const MIME=[null,null,'','application/octet-stream','image/jpeg','IMAGE/PNG','image/x-raw','video/mp4','audio/mpeg','text/plain','application/pdf','Application/PDF','application/vnd.google-apps.document','application/vnd.google-apps.folder','application/zip'];
function fakeName(roll){
 const parts=[];
 for(let k=1+roll(3);k>0;k--){
  const kind=roll(10);
  if(kind<4)parts.push(WORDS[roll(WORDS.length)]);
  else if(kind<8){const len=[1,1,2,3,4,6,8,14,19,20,21,27][roll(12)];let d='';for(let i=0;i<len;i++)d+=String(roll(i===0?4:10));parts.push(d);} // 숫자 뭉치(앞자리 0·20자리 안팎 포함)
  else if(kind<9)parts.push(String(roll(30)));
  else parts.push(['_','-',' ','.','  ','\u0001','(',')'][roll(8)]);
  if(roll(3)===0)parts.push([' ','_','-',''][roll(4)]);
 }
 const ext=EXT[roll(EXT.length)];
 return (parts.join('')||'x')+(ext?'.'+ext:'');
}
function fakeRows(roll,{ws,source,parent,count,prefix}){
 const out=[];
 for(let i=0;i<count;i++){
  const folder=roll(12)===0,locked=!folder&&roll(40)===0;
  const base=Date.UTC(2026,0,1)+(roll(900)-300)*3600000*24,time=[null,new Date(base).toISOString(),new Date(base+roll(1000)).toISOString().replace('Z',String(roll(1000)).padStart(3,'0')+'Z'),'1969-12-31T23:59:59.5Z','2026-03-01T00:00:00Z'][roll(5)];
  out.push({workspace_id:ws,source,item_id:`${prefix}!${String(i).padStart(5,'0')}.${roll(1e6).toString(36)}`,parent_id:parent,name:roll(15)===0?'같은 이름.pdf':fakeName(roll),is_folder:folder,
   mime:locked?['',null][roll(2)]:folder?[null,'application/vnd.google-apps.folder'][roll(2)]:MIME[roll(MIME.length)],
   size_bytes:locked?[0,null][roll(2)]:folder?[null,roll(5000)][roll(2)]:[null,0,roll(100),roll(100),roll(9e9),1234][roll(6)],
   modified_at:time,hash:roll(3)===0?'qx:'+roll(1e9).toString(36):null,trashed:roll(25)===0});
 }
 return out;
}

test('cloud list fast: rules, same answers as before, stamps never miss a change, privileges, rollback',{timeout:600000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'cloud-list-fast-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  // 앞 migration(지금 운영의 함수)을 원문 그대로 적용해 둔다.
  await pool.query(await read('supabase/migrations/20261223200000_cloud_list_page.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn,mode){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);if(mode)await c.query('set local plan_cache_mode='+mode);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  // 답을 글자로 견준다. gone(없어진 지문)은 차례 약속이 없는 묶음이라 정렬해서.
  const text=r=>{if(r&&Array.isArray(r.gone))r.gone=[...r.gone].sort();return JSON.stringify(r);};
  const ask=(fn,sub,a,mode)=>as('authenticated',sub,c=>c.query(`select ${fn}${ARGS} r`,a),mode).then(r=>text(r.rows[0].r),e=>'ERR '+e.code+' '+e.message);
  const values=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value]));
  const put=rows=>pool.query(`insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name,is_folder,mime,size_bytes,modified_at,hash,trashed)
   select workspace_id,source,item_id,parent_id,name,is_folder,mime,size_bytes,modified_at,hash,trashed from jsonb_populate_recordset(null::public.app_cloud_items,$1::jsonb)`,[JSON.stringify(rows)]);

  // 폴더: 큰 섞인 폴더 · 작은 폴더 · 맨 위(부모 없음) · 구글 폴더(업무 자료 표시) · 폴더만 250개(첫 쪽이 쪽 크기보다 큼) · 남의 줄(같은 부모 이름) · 둘째 주인의 다른 작업공간.
  const roll=dice(20270102);
  const data=[...fakeRows(roll,{ws:WS_A,source:'od',parent:'BIG',count:2600,prefix:'B'}),...fakeRows(roll,{ws:WS_A,source:'od',parent:'SMALL',count:120,prefix:'S'}),
   ...fakeRows(roll,{ws:WS_A,source:'od',parent:null,count:60,prefix:'T'}),...fakeRows(roll,{ws:WS_A,source:'gd',parent:'G',count:500,prefix:'G'}),...fakeRows(roll,{ws:WS_A,source:'gd',parent:null,count:30,prefix:'H'}),
   ...Array.from({length:250},(_,i)=>({workspace_id:WS_A,source:'od',item_id:'D!'+i,parent_id:'DIRS',name:'가짜 폴더 '+(i%7?i:'0'+i),is_folder:true,mime:null,size_bytes:null,modified_at:null,hash:null,trashed:false})),
   ...fakeRows(roll,{ws:WS_A,source:'od',parent:'DIRS',count:40,prefix:'E'}),
   ...fakeRows(roll,{ws:WS_B,source:'od',parent:'BIG',count:150,prefix:'B'}),...fakeRows(roll,{ws:WS_C,source:'od',parent:'BIG',count:80,prefix:'C'})];
  await put(data);
  const mine=data.filter(r=>r.workspace_id===WS_A);
  await pool.query('insert into public.app_cloud_stars(workspace_id,source,item_id) select $1,x->>0,x->>1 from jsonb_array_elements($2::jsonb) x',[WS_A,JSON.stringify(mine.filter(()=>roll(12)===0).map(r=>[r.source,r.item_id]))]);
  await pool.query('insert into public.app_cloud_stars values($1,$2,$3)',[WS_B,'od',data.find(r=>r.workspace_id===WS_B).item_id]);
  // 업무 자료 표시: 구글 파일의 1/3, 그 가운데 일부는 자료가 둘(가장 앞 id가 보인다), 폴더·원드라이브 id에 붙은 것(안 보여야 함), 남의 자료.
  const docs=[];let dn=0;const did=()=>`30000000-0000-4000-8000-${String(++dn*7919%1e12).padStart(12,'0')}`;
  for(const r of mine.filter(x=>x.source==='gd'))if(roll(3)===0){docs.push([did(),WS_A,r.item_id]);if(roll(4)===0)docs.push([did(),WS_A,r.item_id]);}
  docs.push([did(),WS_A,mine.find(r=>r.source==='od'&&r.parent_id==='BIG'&&!r.is_folder).item_id],[did(),WS_B,mine.find(r=>r.source==='gd'&&!r.is_folder).item_id],[did(),WS_A,null]);
  await pool.query('insert into public.app_documents select (x->>0)::uuid,(x->>1)::uuid,x->>2 from jsonb_array_elements($1::jsonb) x',[JSON.stringify(docs)]);
  await pool.query('analyze');
  const before=(await pool.query(snapshot)).rows;

  // 물어볼 것: 폴더 × 정렬 × 방향 × (첫 쪽 · 여러 창 · 판 맞음/틀림 · 차이 묻기).
  const FOLDERS=[['od','BIG'],['od','SMALL'],['od',null],['gd','G'],['gd',null],['od','DIRS'],['od','NONE'],['od',''],['gd','']];
  async function askAll(fn,sub,mode,light=false){
   const out=[],pick=dice(7);
   for(const [source,parent] of FOLDERS)for(const sort of ['name','modified','size','kind'])for(const desc of [false,true]){
    const base=[source,parent,sort,desc],first=await ask(fn,sub,[...base,0,200,null,null],mode);out.push(first);
    if(first.startsWith('ERR'))continue;
    const f=JSON.parse(first),total=f.n.folders+f.n.files+f.n.locked,hs=f.rows.map(r=>r.h);
    const windows=light?[[0,1],[Math.max(0,f.n.folders-1),3],[pick(total+1),1+pick(300)]]
     :[[0,1],[0,37],[0,5000],[1,1],[Math.max(0,f.n.folders-1),3],[f.n.folders,1],[Math.max(0,f.n.folders+f.n.files-f.n.images-2),5],[Math.max(0,f.n.folders+f.n.files-2),4],[Math.max(0,total-5),10],[total,5],[total+10,5],[pick(total+1),1+pick(700)],[pick(total+1),1+pick(700)]];
    for(const [offset,limit] of windows){out.push(await ask(fn,sub,[...base,offset,limit,f.stamp,null],mode));if(!light)out.push(await ask(fn,sub,[...base,offset,limit,'0.x',null],mode));}
    out.push(await ask(fn,sub,[...base,0,200,f.stamp,hs.join(',')],mode));
    out.push(await ask(fn,sub,[...base,0,300,'1.x',hs.filter((_,i)=>i%3).concat(['0123456789','abcdefabcd']).join(',')],mode));
    if(!light){out.push(await ask(fn,sub,[...base,0,50,null,''],mode));out.push(await ask(fn,sub,[...base,0,6000,'9.z',hs.slice(0,50).join(',')],mode));}
   }
   for(const bad of [['xx','BIG','name',false,0,10,null,null],['od','BIG','id',false,0,10,null,null],['od','BIG','name',null,0,10,null,null],['od','BIG','name',false,-1,10,null,null],['od','BIG','name',false,0,0,null,null],
     ['od','BIG','name',false,0,5001,null,null],['od','BIG','name',false,0,10,null,'가'],['od','BIG','name',false,5,10,null,'0123456789'],[null,'BIG','name',false,0,10,null,null],['od','BIG','name',false,null,10,null,null]])out.push(await ask(fn,sub,bad,mode));
   return out;
  }
  const same=(got,want,label)=>{assert.equal(got.length,want.length,label);for(let i=0;i<want.length;i++)if(got[i]!==want[i])assert.fail(`${label}: 답 ${i}번이 다르다\n새: ${got[i].slice(0,400)}\n옛: ${want[i].slice(0,400)}`);};

  await t.test('files pass the workflow rules; summary is 3 lines; nothing widens access',async()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run'])assert.equal(prepareMigration({mode,version,runId:'1',root}).flow,'full');
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/\bto\s+(anon|public)\b|security definer|disable row level|(create|drop|alter) policy|\bgrant\b[^;]*\bon\s+(table\s+)?public\.app_|rtw_/i);
   // 실행 권한은 목록 함수 둘 = authenticated만, 이름 열쇠 도우미 = authenticated와 service_role(줄을 쓰는 서버가 계산한다).
   assert.deepEqual(code.match(/grant execute[^;]+;/g).map(s=>s.replace(/\s+/g,' ')),[
    'grant execute on function public.app_cloud_name_key(text) to authenticated, service_role;',
    'grant execute on function public.app_cloud_list_page_plain(text, text, text, boolean, integer, integer, text, text) to authenticated;',
    'grant execute on function public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text) to authenticated;']);
   // 남긴 예전 본문은 앞 migration의 본문과 글자까지 같다(이름만 다르다).
   const body=sql=>sql.match(/create (?:or replace )?function public\.app_cloud_list_page(?:_plain)?\(p_source[\s\S]*?\nas \$\$([\s\S]*?)\$\$;/);
   const older=await read('supabase/migrations/20261223200000_cloud_list_page.sql');
   assert.equal(migration.match(/create function public\.app_cloud_list_page_plain\([\s\S]*?\nas \$\$([\s\S]*?)\$\$;/)[1],body(older)[1]);
  });

  let wanted;
  await t.test('answers of the function as it is today are kept for comparison',async()=>{
   wanted={owner:await askAll(FN,OWNER),stranger:await askAll(FN,STRANGER,undefined,true),two:await askAll(FN,TWO,undefined,true),nobody:await askAll(FN,NOBODY,undefined,true)};
   assert.ok(wanted.owner.length>1500,'물음 수 '+wanted.owner.length);
   assert.ok(wanted.owner.filter(x=>x.startsWith('ERR 22023')).length>=10);
   assert.ok(wanted.owner.some(x=>x.includes('"same":true'))&&wanted.owner.some(x=>x.includes('"changed":true'))&&wanted.owner.some(x=>x.includes('"gone":["0123456789"')));
   assert.ok(wanted.owner.some(x=>x.includes('"library_doc_id"'))&&wanted.owner.some(x=>x.includes('"starred":true')));
  });

  await t.test('precheck yes; dry-run changes nothing; apply passes; postcheck yes; second apply refused',async()=>{
   for(const [item,value] of Object.entries(values(await readOnly(precheck))))if(/^(예|아니오)$/.test(value))assert.equal(value,'예',item);
   const dry=await run('dry-run','9001');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9002');assert.equal(apply.ok,true,apply.summary);
   for(const [item,value] of Object.entries(values(await readOnly(postcheck))))if(/^(예|아니오)$/.test(value))assert.equal(value,'예',item);
   assert.equal((await run('apply','9003')).ok,false);
   await pool.query('analyze');
  });

  await t.test('same answers as before for the owner, a stranger, a two-workspace owner and nobody — in every plan mode',async()=>{
   same(await askAll(FN,OWNER),wanted.owner,'주인(새 함수 = 적용 전 답)');
   // 연결이 오래 쓰이면 DB가 값 없이 짠 계획으로 바꾼다. 어느 계획이든 답이 같아야 한다.
   same(await askAll(FN,OWNER,'force_generic_plan'),wanted.owner,'주인(값 없이 짠 계획)');
   const light=await askAll(PLAIN,OWNER,undefined,true);
   same(await askAll(FN,OWNER,'force_custom_plan',true),light,'주인(값으로 짠 계획)');
   same(await askAll(FN,STRANGER,undefined,true),wanted.stranger,'남');
   same(await askAll(FN,TWO,undefined,true),wanted.two,'작업공간 둘의 주인(예전 계산으로 넘김)');
   same(await askAll(FN,NOBODY,undefined,true),wanted.nobody,'주인 아닌 사람');
   assert.ok(wanted.nobody.filter(x=>!x.startsWith('ERR')).every(x=>JSON.parse(x).stamp==='0.'+JSON.parse(wanted.nobody[0]).stamp.slice(2)&&!x.includes('item_id')),'주인 아닌 사람은 빈 폴더');
   assert.ok(!wanted.stranger.join('').includes('"B!00000.'+data[0].item_id.split('.')[1]+'"'),'남은 내 줄을 못 본다');
  });

  await t.test('stored columns: filled by the database, equal the earlier formula, written through by the server role only',async()=>{
   // 서버 역할의 upsert(폴더 맞추기가 쓰는 모양 — 새 칸을 모른다)가 그대로 통과하고 칸이 따라 바뀐다.
   const up=r=>as('service_role','',c=>c.query(`insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name,is_folder,mime,size_bytes,modified_at,hash,trashed,seen_at,updated_at) values($1,'od',$2,'SMALL',$3,false,$4,$5,now(),null,false,now(),now())
     on conflict(workspace_id,source,item_id) do update set parent_id=excluded.parent_id,name=excluded.name,mime=excluded.mime,size_bytes=excluded.size_bytes,seen_at=excluded.seen_at,updated_at=excluded.updated_at
     returning list_mark,list_at,list_grp,list_key`,[WS_A,r.id,r.name,r.mime,r.size])).then(x=>x.rows[0]);
   const a=await up({id:'W!1',name:'Photo 7.JPG',mime:'image/jpeg',size:10}),b=await up({id:'W!1',name:'Photo 10.JPG',mime:'image/jpeg',size:10}),c=await up({id:'W!1',name:'Photo 10.pdf',mime:null,size:10}),d=await up({id:'W!1',name:'Photo 10.pdf',mime:'',size:0});
   assert.deepEqual([a.list_grp,b.list_grp,c.list_grp,d.list_grp],[2,2,1,3]);
   assert.equal(a.list_at,b.list_at);assert.notEqual(a.list_mark,b.list_mark);assert.notEqual(b.list_mark,c.list_mark);assert.notEqual(c.list_mark,d.list_mark);
   assert.equal(a.list_key,'ㄔㄌㄓㄘㄓ 00000000000000000007.ㄎㄔㄋ');assert.ok(a.list_key<b.list_key,'7 < 10');
   // 칸에 직접 쓰기는 누구도 못 한다(DB가 계산하는 칸). 화면 역할은 표에 쓰지 못한다.
   await assert.rejects(as('service_role','',c=>c.query("update public.app_cloud_items set list_mark=1 where item_id='W!1'")),{code:'428C9'});
   await assert.rejects(as('service_role','',c=>c.query("insert into public.app_cloud_items(workspace_id,source,item_id,name,list_key) values($1,'od','W!2','x','y')",[WS_A])),{code:'428C9'});
   for(const sql of ["insert into public.app_cloud_items(workspace_id,source,item_id,name) values('"+WS_A+"','od','W!3','x')","update public.app_cloud_items set name='y' where item_id='W!1'","delete from public.app_cloud_items where item_id='W!1'"])
    await assert.rejects(as('authenticated',OWNER,c=>c.query(sql)),{code:'42501'});
   // 이름 열쇠 도우미: 예전 함수 안의 계산과 같은 글자(특별한 이름 포함).
   const old=`(select string_agg(case when c.o % 2 = 0 and length(c.x) < 20 then lpad(c.x, 20, '0') else c.x end, '' order by c.o)
     from unnest(string_to_array(regexp_replace(translate(lower(v.n), 'abcdefghijklmnopqrstuvwxyz', 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄚㄛㄜㄝㄞ'), '([0-9]+)', chr(1) || '\\1' || chr(1), 'g'), chr(1))) with ordinality c(x, o))`;
   const names=['7','007','a7','7a','a7b08c','12345678901234567890','123456789012345678901','0000000000000000000000001','a\u00011','\u0001','\u00015\u0001','.','A.B','가1나22다333','😀9','x'.repeat(400),'9'.repeat(400),null,''];
   const diff=await pool.query(`select v.n from unnest($1::text[]) v(n) where public.app_cloud_name_key(v.n) is distinct from ${old}`,[names]);assert.deepEqual(diff.rows,[]);
   assert.equal((await pool.query(`select count(*)::int n from public.app_cloud_items v0, lateral (select v0.name n) v where v0.list_key is distinct from ${old}`)).rows[0].n,0);
   assert.equal((await pool.query("select count(*)::int n from public.app_cloud_items where list_at is distinct from hashtextextended(workspace_id::text||'|'||source||'|'||coalesce(parent_id,''),0)")).rows[0].n,0);
   for(const [item,value] of Object.entries(values(await readOnly(postcheck))))if(/^(예|아니오)$/.test(value))assert.equal(value,'예',item);
   await pool.query("delete from public.app_cloud_items where item_id='W!1'");
  });

  await t.test('every single change moves the stamp, to the value the earlier calculation gives',async()=>{
   const A=['name',false,0,200,null,null],stampOf=async(fn,source,parent)=>JSON.parse(await ask(fn,OWNER,[source,parent,...A])).stamp;
   const seen=new Map();let steps=0;
   async function step(label,sql,args,folders){
    await pool.query(sql,args);steps++;
    for(const [source,parent] of folders){
     const key=source+'/'+parent,now=await stampOf(FN,source,parent);
     assert.equal(now,await stampOf(PLAIN,source,parent),label+': 예전 계산과 같은 판 '+key);
     assert.notEqual(now,seen.get(key),label+': 판이 달라져야 한다 '+key);seen.set(key,now);
    }
   }
   for(const [s,p] of [['od','BIG'],['od','SMALL'],['gd','G'],['od',null]])seen.set(s+'/'+p,await stampOf(FN,s,p));
   const od=mine.filter(r=>r.source==='od'&&r.parent_id==='BIG'&&!r.trashed),gd=mine.filter(r=>r.source==='gd'&&r.parent_id==='G'&&!r.trashed&&!r.is_folder),top=mine.filter(r=>r.source==='od'&&r.parent_id===null&&!r.trashed);
   const one=(i,list=od)=>[WS_A,list[i].source,list[i].item_id];
   const where="where workspace_id=$1 and source=$2 and item_id=$3",BIG=[['od','BIG']],G=[['gd','G']];
   await step('이름',`update public.app_cloud_items set name=name||'x' ${where}`,one(0),BIG);
   await step('이름 대소문자만',`update public.app_cloud_items set name=upper(name)||'A' ${where}`,one(1),BIG);
   await step('크기',`update public.app_cloud_items set size_bytes=coalesce(size_bytes,0)+1 ${where}`,one(2),BIG);
   await step('크기 비움',`update public.app_cloud_items set size_bytes=case when size_bytes is null then 5 else null end ${where}`,one(2),BIG);
   await step('바뀐 날(1/1000초)',`update public.app_cloud_items set modified_at=coalesce(modified_at,now())+interval '1 millisecond' ${where}`,one(3),BIG);
   await step('바뀐 날 비움',`update public.app_cloud_items set modified_at=null ${where}`,one(3),BIG);
   await step('종류',`update public.app_cloud_items set mime=coalesce(mime,'')||'x' ${where}`,one(4),BIG);
   await step('해시',`update public.app_cloud_items set hash='qx:new' ${where}`,one(5),BIG);
   await step('폴더로',`update public.app_cloud_items set is_folder=not is_folder ${where}`,one(6),BIG);
   await step('휴지통',`update public.app_cloud_items set trashed=true ${where}`,one(7),BIG);
   await step('되살림',`update public.app_cloud_items set trashed=false ${where}`,one(7),BIG);
   await step('옮김(두 폴더 모두)',`update public.app_cloud_items set parent_id='SMALL' ${where}`,one(8),[['od','BIG'],['od','SMALL']]);
   await step('맨 위로 옮김',`update public.app_cloud_items set parent_id=null ${where}`,one(9),[['od','BIG'],['od',null]]);
   await step('맨 위에서 고침',`update public.app_cloud_items set name=name||'1' ${where}`,one(0,top),[['od',null]]);
   await step('지움',`delete from public.app_cloud_items ${where}`,one(10),BIG);
   await step('넣음',"insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name) values($1,$2,$3,'BIG','새 줄 5.txt')",[WS_A,'od','N!1'],BIG);
   await step('같은 값의 줄 하나 더',"insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name) values($1,$2,$3,'BIG','새 줄 5.txt')",[WS_A,'od','N!2'],BIG);
   await step('두 줄 값 맞바꿈',"update public.app_cloud_items set name=case item_id when $3 then (select name from public.app_cloud_items where workspace_id=$1 and source=$2 and item_id=$4) else (select name from public.app_cloud_items where workspace_id=$1 and source=$2 and item_id=$3) end where workspace_id=$1 and source=$2 and item_id in ($3,$4)",[WS_A,'od',od[11].item_id,od[12].item_id],BIG);
   await step('별표',"insert into public.app_cloud_stars values($1,$2,$3) on conflict do nothing",one(13),BIG);
   await step('별표 줄 고침',`update public.app_cloud_items set name=name||'s' ${where}`,one(13),BIG);
   await step('별표 뗌',"delete from public.app_cloud_stars where workspace_id=$1 and source=$2 and item_id=$3",one(13),BIG);
   const free=gd.find(r=>!docs.some(d=>d[2]===r.item_id)),has=gd.find(r=>docs.filter(d=>d[2]===r.item_id&&d[1]===WS_A).length===1);
   await step('업무 자료 표시',"insert into public.app_documents select '3fffffff-0000-4000-8000-000000000001'::uuid,$1,$3 where $2::text='gd'",[WS_A,'gd',free.item_id],G);
   await step('더 앞 id의 자료가 생김(보이는 자료가 바뀜)',"insert into public.app_documents select '00000000-0000-4000-8000-000000000001'::uuid,$1,$3 where $2::text='gd'",[WS_A,'gd',free.item_id],G);
   await step('표시와 별표 함께',"insert into public.app_cloud_stars values($1,$2,$3)",[WS_A,'gd',free.item_id],G);
   await step('표시 줄 고침',`update public.app_cloud_items set size_bytes=77 ${where}`,[WS_A,'gd',free.item_id],G);
   await step('표시 뗌',"delete from public.app_documents where workspace_id=$1 and file_id=$3 and $2::text='gd'",[WS_A,'gd',has.item_id],G);
   await step('구글 줄 넣음',"insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name,mime) values($1,$2,$3,'G','구글 새 문서','application/vnd.google-apps.document')",[WS_A,'gd','N!3'],G);
   assert.ok(steps>=27);
   // 남의 줄·남의 별표·남의 자료·다른 폴더가 바뀌어도 내 폴더의 판은 그대로다.
   const quiet=await stampOf(FN,'od','BIG');
   await pool.query("update public.app_cloud_items set name=name||'z' where workspace_id=$1",[WS_B]);
   await pool.query("insert into public.app_cloud_stars select workspace_id,source,item_id from public.app_cloud_items where workspace_id=$1 on conflict do nothing",[WS_B]);
   await pool.query("update public.app_cloud_items set name=name||'q' where workspace_id=$1 and parent_id='SMALL'",[WS_A]);
   assert.equal(await stampOf(FN,'od','BIG'),quiet);assert.equal(await stampOf(PLAIN,'od','BIG'),quiet);
   // 바뀐 뒤의 모든 답도 예전 계산과 같다(주인, 계획 방식 셋).
   await pool.query('analyze');
   const now=await askAll(PLAIN,OWNER);
   same(await askAll(FN,OWNER),now,'바뀐 뒤 주인');
   same(await askAll(FN,OWNER,'force_generic_plan',true),await askAll(PLAIN,OWNER,undefined,true),'바뀐 뒤 주인(값 없이 짠 계획)');
  });

  await t.test('many stars and a big google folder: both ways of finding marked rows give the earlier answers',async()=>{
   // 구글 폴더를 2,000줄 넘게(자료 쪽에서 찾는 길) 키우고 별표를 수백 개 단다.
   const more=fakeRows(dice(99),{ws:WS_A,source:'gd',parent:'G',count:2300,prefix:'X'});await put(more);
   const files=more.filter(r=>!r.is_folder);
   await pool.query('insert into public.app_documents select gen_random_uuid(),$1,x from unnest($2::text[]) x',[WS_A,files.filter((_,i)=>i%5===0).map(r=>r.item_id)]);
   await pool.query('insert into public.app_documents select gen_random_uuid(),$1,x from unnest($2::text[]) x',[WS_A,files.filter((_,i)=>i%35===0).map(r=>r.item_id)]);
   await pool.query("insert into public.app_cloud_stars select $1,'gd',x from unnest($2::text[]) x on conflict do nothing",[WS_A,more.filter((_,i)=>i%4===0).map(r=>r.item_id)]);
   await pool.query('analyze');
   for(const mode of [undefined,'force_generic_plan'])for(const sort of ['name','modified','size','kind'])for(const desc of [false,true]){
    const base=['gd','G',sort,desc],a=await ask(FN,OWNER,[...base,0,400,null,null],mode);
    assert.equal(a,await ask(PLAIN,OWNER,[...base,0,400,null,null]),'큰 구글 폴더 '+sort+desc+(mode||''));
    const f=JSON.parse(a);assert.ok(f.n.files>2000);
    for(const args of [[...base,1500,700,f.stamp,null],[...base,0,3000,'0.x',f.rows.slice(0,300).map(r=>r.h).join(',')],[...base,0,200,f.stamp,f.rows.map(r=>r.h).join(',')]])
     assert.equal(await ask(FN,OWNER,args,mode),await ask(PLAIN,OWNER,args),'큰 구글 폴더 창 '+sort+desc);
   }
  });

  await t.test('the screen reader joins pages with nothing missing or doubled',async()=>{
   const call=b=>as('authenticated',OWNER,c=>c.query(`select ${FN}${ARGS} r`,[b.p_source,b.p_parent_id,b.p_sort,b.p_desc,b.p_offset,b.p_limit,b.p_stamp,b.p_known])).then(r=>r.rows[0].r);
   for(const sort of ['name','modified'])for(const desc of [false,true]){
    const v=await readAll(call,{source:'od',parent:'BIG'},{sort,desc,page:333});
    const db=(await pool.query("select item_id from public.app_cloud_items where workspace_id=$1 and source='od' and parent_id='BIG' and not trashed",[WS_A])).rows.map(r=>r.item_id);
    assert.deepEqual(v.rows.map(r=>r.item_id).sort(),db.sort());
   }
  });

  await t.test('only the owner reads; anon and service_role cannot run the list functions; the helper is closed to anon',async()=>{
   for(const role of ['anon','service_role'])for(const fn of [FN,PLAIN])
    await assert.rejects(as(role,OWNER,c=>c.query(`select ${fn}('od','BIG','name',false,0,10,null,null)`)),{code:'42501'});
   await assert.rejects(as('anon','',c=>c.query("select public.app_cloud_name_key('a1')")),{code:'42501'});
   assert.equal((await as('authenticated',OWNER,c=>c.query("select public.app_cloud_name_key('a1') k"))).rows[0].k,'ㄅ00000000000000000001');
   // 화면 역할이 새 칸을 표에서 바로 읽어도 정책이 가른다: 남의 줄 0.
   assert.equal((await as('authenticated',STRANGER,c=>c.query('select count(*)::int n from public.app_cloud_items where workspace_id=$1',[WS_A]))).rows[0].n,0);
   assert.equal((await as('anon','',c=>c.query('select 1 from public.app_cloud_items limit 1')).catch(e=>e.code)),'42501');
  });

  await t.test('rollback restores the earlier state and answers; apply again passes',async()=>{
   const now=await askAll(PLAIN,OWNER,undefined,true);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   same(await askAll(FN,OWNER,undefined,true),now,'되돌린 뒤(예전 본문이 제 이름으로)');
   const again=await run('apply','9004');assert.equal(again.ok,true,again.summary);
   same(await askAll(FN,OWNER,undefined,true),now,'다시 적용한 뒤');
  });
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});

// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic (no real file, folder or account names).
// 큰 드라이브 폴더의 첫 쪽(20270105000000_cloud_folder_sums):
// - 승인형 DB workflow 규칙 통과, 기존 표에 alter table 없음(표 통째 백업 대상 0), 적용하는 동안 읽기는 기다리지 않음, 되돌리기·다시 적용.
// - 답이 예전 함수(app_cloud_list_page_plain)와 글자까지 같다: 네 정렬 × 두 방향 × 쪽 × 판 × 차이 묻기 × 계획 방식 셋, 통계를 지운 채로도.
// - 폴더 합(app_cloud_folder_sums)이 어긋나지 않는다: 줄 하나씩·섞인 큰 문장·취소된 쓰기·여럿이 동시에 쓰기·마지막 줄 지우기와 넣기가 겹칠 때. 그동안 읽는 사람도 늘 맞는 답을 본다.
// - 합이 어긋나면 스스로 확인하는 함수가 찾아내고 고친다. 합 줄이 빠져도 목록은 비어 보이지 않는다.
// - 첫 쪽이 읽는 쪽 수가 폴더 크기를 따라 늘지 않는다.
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
import {WS_A,WS_B,WS_C,OWNER,STRANGER,TWO,NOBODY,fixture,dice,fakeRows} from './cloud-list-fixture.mjs';
const version='20270105000000',name='cloud_folder_sums',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const ARGS='($1,$2,$3,$4,$5,$6,$7,$8)',FN='public.app_cloud_list_page',PLAIN='public.app_cloud_list_page_plain';
const COLS='workspace_id,source,item_id,parent_id,name,is_folder,mime,size_bytes,modified_at,hash,trashed';
// 서버(폴더 맞추기)가 쓰는 모양의 upsert.
const UPSERT=`insert into public.app_cloud_items(${COLS}) select ${COLS} from jsonb_populate_recordset(null::public.app_cloud_items,$1::jsonb)
 on conflict(workspace_id,source,item_id) do update set parent_id=excluded.parent_id,name=excluded.name,is_folder=excluded.is_folder,mime=excluded.mime,size_bytes=excluded.size_bytes,modified_at=excluded.modified_at,hash=excluded.hash,trashed=excluded.trashed,seen_at=now(),updated_at=now()`;

test('cloud folder sums: rules, same answers, sums never drift, big folders read little, privileges, rollback',{timeout:600000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'cloud-folder-sums-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic','-c','autovacuum=off','-c','deadlock_timeout=200ms'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false,max:20}));
  await pool.query(fixture);
  // 앞 두 migration(지금 운영의 함수)을 원문 그대로 적용해 둔다.
  for(const f of ['20261223200000_cloud_list_page','20270102000000_cloud_list_fast'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn,mode){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);if(mode)await c.query('set local plan_cache_mode='+mode);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const text=r=>{if(r&&Array.isArray(r.gone))r.gone=[...r.gone].sort();return JSON.stringify(r);};
  const ask=(fn,sub,a,mode)=>as('authenticated',sub,c=>c.query(`select ${fn}${ARGS} r`,a),mode).then(r=>text(r.rows[0].r),e=>'ERR '+e.code+' '+e.message);
  const values=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value]));
  const allYes=async sql=>{for(const [item,value] of Object.entries(values(await readOnly(sql))))if(/^(예|아니오)$/.test(value))assert.equal(value,'예',item);};
  const upsert=(rows,c=pool)=>c.query(UPSERT,[JSON.stringify(rows)]);
  const drift=async(fix=false)=>Number((await pool.query('select private.app_cloud_folder_sums_check($1) n',[fix])).rows[0].n);

  const roll=dice(20270105);
  const data=[...fakeRows(roll,{ws:WS_A,source:'od',parent:'BIG',count:2600,prefix:'B'}),...fakeRows(roll,{ws:WS_A,source:'od',parent:'SMALL',count:120,prefix:'S'}),
   ...fakeRows(roll,{ws:WS_A,source:'od',parent:null,count:60,prefix:'T'}),...fakeRows(roll,{ws:WS_A,source:'gd',parent:'G',count:900,prefix:'G'}),...fakeRows(roll,{ws:WS_A,source:'gd',parent:'GS',count:90,prefix:'I'}),...fakeRows(roll,{ws:WS_A,source:'gd',parent:null,count:30,prefix:'H'}),
   ...Array.from({length:250},(_,i)=>({workspace_id:WS_A,source:'od',item_id:'D!'+i,parent_id:'DIRS',name:'가짜 폴더 '+(i%7?i:'0'+i),is_folder:true,mime:null,size_bytes:null,modified_at:null,hash:null,trashed:false})),
   ...fakeRows(roll,{ws:WS_B,source:'od',parent:'BIG',count:150,prefix:'B'}),...fakeRows(roll,{ws:WS_C,source:'od',parent:'BIG',count:80,prefix:'C'})];
  await upsert(data);
  const mine=data.filter(r=>r.workspace_id===WS_A);
  await pool.query('insert into public.app_cloud_stars(workspace_id,source,item_id) select $1,x->>0,x->>1 from jsonb_array_elements($2::jsonb) x',[WS_A,JSON.stringify([...mine.filter(()=>roll(12)===0).map(r=>[r.source,r.item_id]),['od','GONE!1']])]);
  await pool.query('insert into public.app_cloud_stars values($1,$2,$3)',[WS_B,'od',data.find(r=>r.workspace_id===WS_B).item_id]);
  // 업무 자료 표시: 구글 파일의 1/3(일부는 자료가 둘 — 가장 앞 id가 보인다, 일부는 휴지통 자료 — 안 보인다), 폴더·원드라이브 id에 붙은 것, 남의 자료.
  const docs=[];let dn=0;const did=()=>`30000000-0000-4000-8000-${String(++dn*7919%1e12).padStart(12,'0')}`;
  for(const r of mine.filter(x=>x.source==='gd'))if(roll(3)===0){docs.push([did(),WS_A,r.item_id,roll(6)===0]);if(roll(4)===0)docs.push([did(),WS_A,r.item_id,false]);}
  docs.push([did(),WS_A,mine.find(r=>r.source==='od'&&r.parent_id==='BIG'&&!r.is_folder).item_id,false],[did(),WS_B,mine.find(r=>r.source==='gd'&&!r.is_folder).item_id,false],[did(),WS_A,null,false]);
  await pool.query("insert into public.app_documents select (x->>0)::uuid,(x->>1)::uuid,x->>2,case when (x->>3)::boolean then now() end from jsonb_array_elements($1::jsonb) x",[JSON.stringify(docs)]);
  await pool.query('analyze');
  const before=(await pool.query(snapshot)).rows;

  const FOLDERS=[['od','BIG'],['od','SMALL'],['od',null],['gd','G'],['gd','GS'],['gd',null],['od','DIRS'],['od','NONE'],['od',''],['gd','']];
  async function askAll(fn,sub,mode){
   const out=[],pick=dice(7);
   for(const [source,parent] of FOLDERS)for(const sort of ['name','modified','size','kind'])for(const desc of [false,true]){
    const base=[source,parent,sort,desc],first=await ask(fn,sub,[...base,0,200,null,null],mode);out.push(first);
    const f=JSON.parse(first),total=f.n.folders+f.n.files+f.n.locked,hs=f.rows.map(r=>r.h);
    for(const [offset,limit] of [[0,37],[Math.max(0,f.n.folders-1),3],[Math.max(0,f.n.folders+f.n.files-2),4],[total,5],[pick(total+1),1+pick(500)]]){out.push(await ask(fn,sub,[...base,offset,limit,f.stamp,null],mode));out.push(await ask(fn,sub,[...base,offset,limit,'0.x',null],mode));}
    out.push(await ask(fn,sub,[...base,0,200,f.stamp,hs.join(',')],mode));
    out.push(await ask(fn,sub,[...base,0,300,'1.x',hs.filter((_,i)=>i%3).concat(['0123456789','abcdefabcd']).join(',')],mode));
   }
   for(const bad of [['xx','BIG','name',false,0,10,null,null],['od','BIG','name',false,-1,10,null,null],['od','BIG','name',false,0,5001,null,null],['od','BIG','name',false,5,10,null,'0123456789']])out.push(await ask(fn,sub,bad,mode));
   return out;
  }
  const same=(got,want,label)=>{assert.equal(got.length,want.length,label);for(let i=0;i<want.length;i++)if(got[i]!==want[i])assert.fail(`${label}: 답 ${i}번이 다르다\n새: ${got[i].slice(0,400)}\n옛: ${want[i].slice(0,400)}`);};

  await t.test('files pass the workflow rules; no existing table is altered or copied; only the trigger function is definer',async()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run']){
    const plan=prepareMigration({mode,version,runId:'1',root});assert.equal(plan.flow,'full');
    assert.deepEqual(plan.targets,[],'기존 표 백업 대상 없음');assert.deepEqual(plan.createdTables,['app_cloud_folder_sums']);
    assert.deepEqual(plan.review.definer,['private.app_cloud_folder_sums_keep']);
   }
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--.*$/gm,'');
   assert.deepEqual(code.match(/alter table [^;]+;/g),['alter table public.app_cloud_folder_sums enable row level security;']);
   assert.deepEqual(code.match(/\bgrant [^;]+;/g).map(s=>s.replace(/\s+/g,' ')),['grant select on table public.app_cloud_folder_sums to authenticated;',
    'grant execute on function public.app_cloud_list_page(text, text, text, boolean, integer, integer, text, text) to authenticated;']);
   assert.doesNotMatch(code,/\bto\s+(anon|public)\b|rtw_/i);
   // 줄 고르기·답 만들기(3·4번)와 앞머리 검사는 앞 판과 글자까지 같다. 되돌리기의 본문은 앞 판 전체와 같다.
   const body=sql=>sql.match(/create or replace function public\.app_cloud_list_page\(p_source[\s\S]*?\nas \$\$([\s\S]*?)\$\$;/)[1],older=body(await read('supabase/migrations/20270102000000_cloud_list_fast.sql')),newer=body(migration);
   assert.equal(newer.slice(newer.indexOf("  v_stamp := v_n::text")),older.slice(older.indexOf("  v_stamp := v_n::text")));
   assert.equal(newer.slice(0,newer.indexOf('  -- 1) ')),older.slice(0,older.indexOf('  -- 1) ')));
   assert.equal(body(rollbackSQL),older);
  });

  let wanted;
  await t.test('answers of the function as it is today are kept for comparison',async()=>{
   wanted={owner:await askAll(FN,OWNER),stranger:await askAll(FN,STRANGER),two:await askAll(FN,TWO),nobody:await askAll(FN,NOBODY)};
   assert.ok(wanted.owner.length>900,'물음 수 '+wanted.owner.length);
   for(const part of ['"same":true','"changed":true','"library_doc_id"','"starred":true'])assert.ok(wanted.owner.some(x=>x.includes(part)),part);
   same(await askAll(PLAIN,OWNER),wanted.owner,'지금 함수 = 예전 본문');
  });

  await t.test('while it is being applied lists still open and only writes wait; dry-run changes nothing; second apply refused',async()=>{
   await allYes(precheck);
   const holder=await pool.connect();
   try{
    await holder.query(migration.replace(/commit;\s*$/,'')); // 끝(commit) 직전에 멈춘 적용
    const first=await as('authenticated',OWNER,async c=>{await c.query("set local lock_timeout='500ms'");return (await c.query(`select ${FN}${ARGS} r`,['od','BIG','name',false,0,200,null,null])).rows[0].r;});
    assert.equal(text(first),wanted.owner[0],'적용하는 동안에도 목록이 열린다');
    await assert.rejects(as('service_role','',async c=>{await c.query("set local lock_timeout='200ms'");await c.query("update public.app_cloud_items set seen_at=now() where item_id='D!1'");}),{code:'55P03'},'쓰기는 기다린다');
   }finally{await holder.query('rollback');holder.release();}
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const dry=await run('dry-run','9001');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9002');assert.equal(apply.ok,true,apply.summary);
   await allYes(postcheck);assert.equal(await drift(),0);
   assert.equal((await run('apply','9003')).ok,false);
   assert.equal((await pool.query("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='ops_backup'")).rows[0].n,0,'백업 표 없음');
  });

  await t.test('same answers for the owner, a stranger, a two-workspace owner and nobody — every plan mode, with and without statistics',async()=>{
   same(await askAll(FN,OWNER),wanted.owner,'주인(적용 직후, 새 표 통계 없음)');
   await pool.query('analyze');
   for(const mode of [undefined,'force_generic_plan','force_custom_plan'])same(await askAll(FN,OWNER,mode),wanted.owner,'주인 '+(mode||'자동'));
   same(await askAll(FN,STRANGER),wanted.stranger,'남');same(await askAll(FN,TWO),wanted.two,'작업공간 둘의 주인');same(await askAll(FN,NOBODY),wanted.nobody,'주인 아닌 사람');
   assert.ok(wanted.nobody.every(x=>!x.includes('item_id')),'주인 아닌 사람은 빈 폴더');
  });

  await t.test('every single change keeps the sums right and moves the stamp to the value the earlier calculation gives',async()=>{
   const A=['name',false,0,200,null,null],stampOf=async(fn,source,parent)=>JSON.parse(await ask(fn,OWNER,[source,parent,...A])).stamp,seen=new Map();
   async function step(label,sql,args,folders){
    await pool.query(sql,args);assert.equal(await drift(),0,label+': 합이 맞다');
    for(const [source,parent] of folders){const key=source+'/'+parent,now=await stampOf(FN,source,parent);assert.equal(now,await stampOf(PLAIN,source,parent),label+' '+key);assert.notEqual(now,seen.get(key),label+': 판이 달라져야 한다 '+key);seen.set(key,now);}
   }
   for(const [s,p] of FOLDERS)seen.set(s+'/'+p,await stampOf(FN,s,p));
   const od=mine.filter(r=>r.source==='od'&&r.parent_id==='BIG'&&!r.trashed),gd=mine.filter(r=>r.source==='gd'&&r.parent_id==='G'&&!r.trashed&&!r.is_folder),small=mine.filter(r=>r.source==='gd'&&r.parent_id==='GS'&&!r.trashed&&!r.is_folder);
   const w="where workspace_id=$1 and source=$2 and item_id=$3",at=(i,list=od)=>[WS_A,list[i].source,list[i].item_id],BIG=[['od','BIG']],G=[['gd','G']];
   await step('이름',`update public.app_cloud_items set name=name||'x' ${w}`,at(0),BIG);
   await step('바뀐 날(1/1000초)',`update public.app_cloud_items set modified_at=coalesce(modified_at,now())+interval '1 millisecond' ${w}`,at(3),BIG);
   await step('폴더로(묶음이 바뀜)',`update public.app_cloud_items set is_folder=not is_folder ${w}`,at(6),BIG);
   await step('사진으로(묶음이 바뀜)',`update public.app_cloud_items set is_folder=false,mime='application/pdf',size_bytes=5,name='가짜 77.pdf' ${w}`,at(6),BIG);
   await step('휴지통',`update public.app_cloud_items set trashed=true ${w}`,at(7),BIG);
   await step('되살림',`update public.app_cloud_items set trashed=false ${w}`,at(7),BIG);
   await step('옮김(두 폴더 모두)',`update public.app_cloud_items set parent_id='SMALL' ${w}`,at(8),[['od','BIG'],['od','SMALL']]);
   await step('맨 위로 옮김',`update public.app_cloud_items set parent_id=null ${w}`,at(9),[['od','BIG'],['od',null]]);
   await step('지움',`delete from public.app_cloud_items ${w}`,at(10),BIG);
   await step('없던 폴더에 첫 줄',"insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name) values($1,$2,$3,'NONE','새 줄 5.txt')",[WS_A,'od','N!1'],[['od','NONE']]);
   await step('마지막 줄이 떠남',`update public.app_cloud_items set parent_id='BIG' ${w}`,[WS_A,'od','N!1'],[['od','NONE'],['od','BIG']]);
   assert.equal((await pool.query("select count(*)::int n from public.app_cloud_folder_sums where parent_id='NONE'")).rows[0].n,0,'빈 폴더의 합 줄은 남지 않는다');
   await step('별표',"insert into public.app_cloud_stars values($1,$2,$3) on conflict do nothing",at(13),BIG);
   await step('별표 줄 고침',`update public.app_cloud_items set name=name||'s' ${w}`,at(13),BIG);
   await step('별표 뗌',"delete from public.app_cloud_stars where workspace_id=$1 and source=$2 and item_id=$3",at(13),BIG);
   for(const [list,where] of [[gd,G],[small,[['gd','GS']]]]){ // 큰 구글 폴더(자료 쪽에서 찾음)와 작은 구글 폴더(폴더 쪽에서 찾음)
    const free=list.find(r=>!docs.some(d=>d[2]===r.item_id)).item_id,add="insert into public.app_documents(id,workspace_id,file_id) select $4::uuid,$1,$3 where $2::text='gd'";
    await step('업무 자료 표시',add,[WS_A,'gd',free,list===gd?'3fffffff-0000-4000-8000-000000000001':'3fffffff-0000-4000-8000-000000000002'],where);
    await step('더 앞 id의 자료',add,[WS_A,'gd',free,list===gd?'00000000-0000-4000-8000-000000000001':'00000000-0000-4000-8000-000000000002'],where);
    await step('그 자료를 휴지통으로',"update public.app_documents set deleted_at=now() where workspace_id=$1 and file_id=$3 and $2::text='gd' and id::text like '00000000-%'",[WS_A,'gd',free],where);
    await step('표시와 별표 함께',"insert into public.app_cloud_stars values($1,$2,$3)",[WS_A,'gd',free],where);
    await step('표시 줄 고침',`update public.app_cloud_items set size_bytes=77 ${w}`,[WS_A,'gd',free],where);
    await step('표시 뗌',"delete from public.app_documents where workspace_id=$1 and file_id=$3 and $2::text='gd'",[WS_A,'gd',free],where);
   }
   // 본 시각만 고치는 쓰기·남의 줄이 바뀌는 쓰기: 내 폴더의 판도, 합 줄도 그대로(합 표를 쓰지 않는다 = 기다릴 일이 없다).
   const quiet=await stampOf(FN,'od','BIG'),rowOf=async()=>(await pool.query("select xmin::text x,ctid::text c from public.app_cloud_folder_sums where workspace_id=$1 and source='od' and parent_id='BIG'",[WS_A])).rows,was=await rowOf();
   await pool.query('update public.app_cloud_items set seen_at=now() where workspace_id=$1',[WS_A]);
   await pool.query("update public.app_cloud_items set name=name||'z' where workspace_id=$1",[WS_B]);
   assert.deepEqual(await rowOf(),was);assert.equal(await stampOf(FN,'od','BIG'),quiet);assert.equal(await drift(),0);
  });

  await t.test('large mixed statements, repeated random writes and cancelled writes keep the sums right',async()=>{
   const r=dice(41);
   for(let k=0;k<40;k++){
    const c=await pool.connect();
    try{
     await c.query('begin');
     // 한 문장에 새 줄·고친 줄·옮긴 줄·휴지통 줄이 섞인다(폴더 맞추기의 upsert). 이어서 지우기.
     const rows=fakeRows(dice(1000+k),{ws:r(5)?WS_A:WS_B,source:r(4)?'od':'gd',parent:['BIG','SMALL',null,'M1','M2'][r(5)],count:1+r(300),prefix:'R'}).map(x=>({...x,item_id:x.item_id.split('.')[0]}));
     await upsert(rows,c);
     if(r(2))await c.query("delete from public.app_cloud_items where item_id like 'R!%' and hashtext(item_id||$1)%3=0",[String(k)]);
     if(r(3)===0)await c.query("update public.app_cloud_items set parent_id=case when parent_id='M1' then 'M2' else 'M1' end where item_id like 'R!%' and hashtext(item_id||$1)%2=0",[String(k)]);
     await c.query(r(4)?'commit':'rollback');
    }catch(e){await c.query('rollback');throw e;}finally{c.release();}
    assert.equal(await drift(),0,'문장 '+k);
   }
   same(await askAll(FN,OWNER),await askAll(PLAIN,OWNER),'섞인 쓰기 뒤');
  });

  await t.test('many writers at once in the same folders: no deadlock, no drift, and a reader always sees a matching answer',async()=>{
   // 쓰는 사람 8명 × 40번, 서버처럼 한 번에 한 문장. 한 upsert 안에 새 줄과 있던 줄이 섞여 트리거가 두 번(넣기·고치기) 돈다 — 폴더 합을 차례 없이 잡으면 서로 물린다.
   // 줄의 일부(S!…)는 모두가 함께 고친다.
   const parents=['P1','P2','P3','P4','P5','P6'];let done=false,reads=0;
   const writer=async n=>{
    const r=dice(500+n);
    for(let k=0;k<40;k++){
     const c=await pool.connect();
     try{
      await c.query('begin');await c.query('set local role service_role');
      if(r(4)===0)await c.query("delete from public.app_cloud_items where workspace_id=$1 and source='od' and item_id=any($2)",[WS_A,Array.from({length:12},()=>`W${n}!${r(80)}`)]);
      else await upsert([...new Map(Array.from({length:3+r(12)},()=>{const id=r(5)?`W${n}!${r(80)}`:`S!${r(20)}`;return [id,{workspace_id:WS_A,source:'od',item_id:id,parent_id:parents[r(6)],name:`가짜 ${r(1000)}.${['jpg','pdf'][r(2)]}`,is_folder:r(15)===0,mime:null,size_bytes:1+r(100),modified_at:null,hash:null,trashed:r(9)===0}];})).values()]
       .sort((x,y)=>x.item_id<y.item_id?-1:1),c);
      await c.query(r(6)?'commit':'rollback');
     }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
    }
   };
   const reader=async()=>{while(!done)for(const p of parents){
    // 한 문장 안의 두 함수는 같은 시점 자료를 본다: 쓰는 도중이라도 합과 줄이 어긋나 보이면 답이 갈린다.
    const x=(await as('authenticated',OWNER,c=>c.query(`select ${FN}('od',$1,'name',false,0,200,null,null)::text a,${PLAIN}('od',$1,'name',false,0,200,null,null)::text b`,[p]))).rows[0];
    assert.equal(x.a,x.b);reads++;}};
   const readers=[reader(),reader()];
   try{await Promise.all(Array.from({length:8},(_,n)=>writer(n)));}finally{done=true;}
   await Promise.all(readers);assert.ok(reads>=10,'읽은 수 '+reads);assert.equal(await drift(),0);
   // 폴더의 마지막 줄을 지우는 문장과 첫 줄을 넣는 문장이 겹칠 때(지우는 쪽이 합 줄을 없앤다).
   for(const end of ['commit','rollback']){
    await pool.query("insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name) values($1,'od','L!1','LAST','가짜.txt') on conflict do nothing",[WS_A]);
    const a=await pool.connect(),b=await pool.connect();
    try{
     await a.query('begin');await a.query("delete from public.app_cloud_items where item_id='L!1'");
     const waiting=b.query("insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name) values($1,'od','L!2','LAST','가짜 2.txt')",[WS_A]);
     await new Promise(r=>setTimeout(r,150));await a.query(end);await waiting;
    }finally{a.release();b.release();}
    assert.equal(await drift(),0,'마지막 줄 '+end);
    assert.deepEqual((await pool.query("select folders,others,images,locked from public.app_cloud_folder_sums where parent_id='LAST'")).rows,[{folders:0,others:0,images:0,locked:end==='commit'?1:2}]);
    await pool.query("delete from public.app_cloud_items where parent_id='LAST'");
   }
   assert.equal(await drift(),0);
  });

  await t.test('drift is found and repaired; a missing sum row never makes a folder look empty',async()=>{
   // 트리거가 안 도는 길(복원 도구의 replica 방식)로 일부러 어긋나게 한다.
   const c=await pool.connect();
   try{await c.query('begin');await c.query('set local session_replication_role=replica');await c.query("update public.app_cloud_items set name=name||'!' where workspace_id=$1 and parent_id in ('BIG','SMALL') and not trashed",[WS_A]);await c.query('commit');}finally{c.release();}
   assert.equal(await drift(),2);assert.equal(values(await readOnly(postcheck))['every folder sum equals its rows'],'아니오');
   assert.equal(await drift(true),2);assert.equal(await drift(),0);await allYes(postcheck);
   await pool.query("delete from public.app_cloud_folder_sums where workspace_id=$1 and parent_id='G'",[WS_A]);
   assert.equal(await drift(),1);
   const a=['gd','G','name',false,0,200,null,null];assert.equal(await ask(FN,OWNER,a),await ask(PLAIN,OWNER,a));
   assert.equal(await drift(true),1);assert.equal(await drift(),0);
  });

  await t.test('the first page reads about the same amount however big the folder is — any plan mode, with and without statistics',async()=>{
   const roomy=(source,parent,from,to)=>pool.query(`insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name,mime,size_bytes,hash)
    select $1,$2,$3||'!'||md5(g::text),$3,'IMG_'||g||'.jpg','image/jpeg',g,'qx:'||md5('h'||g) from generate_series($4::int,$5::int) g`,[WS_A,source,parent,from,to]);
   // explain의 맨 위 줄에 안쪽 질의까지 모두 읽은 쪽 수(shared hit + read)가 담긴다. 같은 연결에서 한 번 불러 카탈로그 읽기를 뺀다.
   const pages=(fn,source,parent,mode)=>as('authenticated',OWNER,async c=>{const q=`explain (analyze,buffers,format json) select ${fn}('${source}','${parent}','name',false,0,200,null,null)`;await c.query(q);const p=(await c.query(q)).rows[0]['QUERY PLAN'][0].Plan;return p['Shared Hit Blocks']+p['Shared Read Blocks'];},mode);
   const modes=[undefined,'force_generic_plan','force_custom_plan'],small={};
   for(const [s,p] of [['od','HUGE'],['gd','HUGEG']]){await roomy(s,p,1,1000);await pool.query('analyze');for(const m of modes)small[s+m]=await pages(FN,s,p,m);await roomy(s,p,1001,12000);}
   await pool.query('analyze');
   const check=async label=>{for(const [s,p] of [['od','HUGE'],['gd','HUGEG']])for(const m of modes){const n=await pages(FN,s,p,m);assert.ok(n<small[s+m]*1.5+100,`${label} ${s} ${m||'자동'}: 줄 1,000개 ${small[s+m]}쪽 → 12,000개 ${n}쪽`);}};
   await check('통계 있음');
   await pool.query("delete from pg_statistic where starelid in ('public.app_cloud_items'::regclass,'public.app_cloud_folder_sums'::regclass,'public.app_documents'::regclass,'public.app_cloud_stars'::regclass)");
   await check('통계 없음');
   await pool.query('analyze');assert.equal(await drift(),0);
   for(const [s,p] of [['od','HUGE'],['gd','HUGEG']])assert.equal(await ask(FN,OWNER,[s,p,'name',false,6000,300,null,null]),await ask(PLAIN,OWNER,[s,p,'name',false,6000,300,null,null]));
   await pool.query("delete from public.app_cloud_items where parent_id in ('HUGE','HUGEG')");assert.equal(await drift(),0);
  });

  await t.test('privileges: owner reads own sums only; no role writes them or runs the trigger and check functions',async()=>{
   const count=(role,sub)=>as(role,sub,c=>c.query('select workspace_id::text w,count(*)::int n from public.app_cloud_folder_sums group by 1')).then(r=>r.rows.map(x=>x.w).sort());
   assert.deepEqual(await count('authenticated',OWNER),[WS_A]);assert.deepEqual(await count('authenticated',STRANGER),[WS_B]);assert.deepEqual(await count('authenticated',NOBODY),[]);
   await assert.rejects(count('anon',''),{code:'42501'});await assert.rejects(count('service_role',''),{code:'42501'});
   for(const role of ['authenticated','service_role','anon'])for(const sql of ['update public.app_cloud_folder_sums set folders=0 where folders>0','delete from public.app_cloud_folder_sums where folders=0',`insert into public.app_cloud_folder_sums values('${WS_A}','od','X',1,1,1,1,1)`,'select private.app_cloud_folder_sums_check(true)'])
    await assert.rejects(as(role,OWNER,c=>c.query(sql)),{code:'42501'},role+' '+sql);
   for(const role of ['anon','service_role'])await assert.rejects(as(role,OWNER,c=>c.query(`select ${FN}('od','BIG','name',false,0,10,null,null)`)),{code:'42501'});
   // 서버 역할의 쓰기는 새 표 권한 없이 그대로 통과하고 합이 따라온다.
   await as('service_role','',c=>c.query("insert into public.app_cloud_items(workspace_id,source,item_id,parent_id,name) values($1,'od','SV!1','SMALL','서버 줄.txt')",[WS_A]));assert.equal(await drift(),0);
  });

  await t.test('removing a whole workspace leaves no sums behind',async()=>{
   await pool.query('create table public.zz_ws(id uuid primary key)');await pool.query('insert into public.zz_ws select distinct workspace_id from public.app_cloud_items');
   await pool.query('alter table public.app_cloud_items add constraint zz_ws_fk foreign key(workspace_id) references public.zz_ws(id) on delete cascade');
   await pool.query('delete from public.zz_ws where id=$1',[WS_C]);
   assert.equal((await pool.query('select count(*)::int n from public.app_cloud_folder_sums where workspace_id=$1',[WS_C])).rows[0].n,0);assert.equal(await drift(),0);
   await pool.query('alter table public.app_cloud_items drop constraint zz_ws_fk');await pool.query('drop table public.zz_ws');
  });

  await t.test('rollback restores the earlier state and answers; apply again passes',async()=>{
   const now=await askAll(PLAIN,OWNER);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   same(await askAll(FN,OWNER),now,'되돌린 뒤');
   // 여기서는 줄 수 어림값이 실제와 다르다(여러 번 고친 뒤 통계를 다시 모으지 않음). 색인을 만드는 시험 적용이 취소돼도 그 값은 새로 적히므로, precheck가 그 숫자를 보이면 적용이 멈춘다.
   const again=await run('apply','9004');assert.equal(again.ok,true,again.summary);assert.equal(await drift(),0);
   same(await askAll(FN,OWNER),now,'다시 적용한 뒤');
  });
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});

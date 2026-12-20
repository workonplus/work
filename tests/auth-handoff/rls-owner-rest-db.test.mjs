// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 남은 표의 주인·기능 확인을 질의마다 한 번만(20261220070000_rls_owner_once_main·20261220070100_rls_owner_once_rest).
// 저장소의 마지막 정책 정의로 가짜 표 166개를 만들고, 사람 7 × 읽기·넣기·고치기·옮기기·지우기 답을 적용 전·후·되돌린 뒤로 견준다.
// 승인형 DB workflow 실행기로 계획 → 시험 적용 → 적용까지 돌고, 표마다 확인 함수가 줄마다 불리지 않는지 센다.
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
import {scope,functionSource,policySQL,columnSQL,columnsOf,LOOKED_AT} from './rls-owner-rest-fixture.mjs';
import {asksEveryRow} from '../security/helpers/final-policies.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const FILES=[['20261220070000','rls_owner_once_main',40],['20261220070100','rls_owner_once_rest',169]];
const root=new URL('../../',import.meta.url).pathname,doc=(f,k)=>readFile(`${root}docs/${f[0]}_${f[1]}.${k}.sql`,'utf8');
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const id=(kind,n)=>`${kind}000000-0000-4000-8000-00000000000${n}`;
const [A,B,C,D]=[1,2,3,4].map(n=>id('21',n)),[OWNER,STRANGER,EDITOR,HALF,NOBODY]=[1,2,3,4,5].map(n=>id('20',n));
// OWNER: A의 owner(모든 기능). STRANGER: B의 owner(기능 없음). EDITOR: A의 editor. HALF: C(telegram만)·D(기능 없음)의 owner이자 A의 editor.
const ACTORS=[['owner','authenticated',OWNER],['other owner','authenticated',STRANGER],['member who is not owner','authenticated',EDITOR],
 ['owner of two, one feature','authenticated',HALF],['signed in without workspace','authenticated',NOBODY],['authenticated without sub','authenticated',''],['anon','anon','']];
const OUTSIDERS=['member who is not owner','signed in without workspace','authenticated without sub','anon'];
const {tables,policies}=scope(),targets=policies.filter(p=>asksEveryRow(p.using));
// 작업공간마다 가리키는 id를 하나로 맞춰(21… → 26…) '같은 작업공간 것인가' 조건이 실제로 참·거짓이 되게 한다.
const ref=ws=>ws&&ws.replace(/^21/,'26');
const SPLIT={source:['call','telegram','other',null],origin:['call','telegram','other',null],source_kind:['telegram','note',null],deleted_at:[null,'2026-12-01'],target_kind:['note','document'],target_type:['note','document'],source_type:['manual','meeting']};
const FIXED={kind:'note',status:'applied',event:'legacy_write_request',created_at:'2026-12-01',updated_at:'2026-12-01',is_default:false,stage_date:'2026-12-01',deleted_root_id:null,token_hash:'t',role:'editor',user_id:NOBODY};
const variants=table=>{let rows=[{}];for(const c of columnsOf(table))if(SPLIT[c])rows=rows.flatMap(r=>SPLIT[c].map(v=>({...r,[c]:v})));return rows;};
function row(table,ws,v={}){
 const out=table==='app_workspaces'?{id:ws}:{id:ref(ws),workspace_id:ws};
 for(const c of columnsOf(table))out[c]=c in v?v[c]:c in FIXED?FIXED[c]:ref(ws);
 return out;
}
const insertSQL=(table,r)=>[`insert into public.${table}(${Object.keys(r)}) values (${Object.keys(r).map((_,i)=>'$'+(i+1))})`,Object.values(r)];

test('rls owner rest db: plan, dry-run, apply, same answers for everyone, one check per query, rollback',{timeout:600000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'rls-owner-rest-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic','-c','fsync=off'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(`
   create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;
   create role supabase_read_only_user login bypassrls;grant pg_read_all_data to supabase_read_only_user;
   create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
   insert into supabase_migrations.schema_migrations(version,name) values ('20261219060000','rls_owner_once');
   create schema auth;create schema private;grant usage on schema auth, private, public to anon, authenticated, service_role;
   create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
   create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('client_id', nullif(current_setting('request.jwt.claim.client_id', true), '')) $$;`);
  const every=[...new Set([...tables,...LOOKED_AT])];
  for(const table of every)await pool.query(`create table public.${table}(${columnSQL(table)});alter table public.${table} enable row level security;grant all on public.${table} to anon, authenticated`);
  await pool.query('revoke all on public.app_operator_features from anon, authenticated');
  const used=[...new Set(policies.flatMap(p=>[...`${p.using} ${p.check}`.matchAll(/private\.(app_\w+)/g)].map(m=>m[1])))];
  const setup=await pool.connect();try{await setup.query('set check_function_bodies=off');for(const s of functionSource([...used,'app_my_owner_workspaces','app_my_feature_workspaces']))await setup.query(s);}finally{setup.release(true);}
  await pool.query(`revoke all on all functions in schema private from public;grant execute on all functions in schema private to authenticated, service_role;revoke execute on function private.app_workspace_has_feature(uuid,text), private.app_my_feature_workspaces(text) from service_role`);
  for(const p of policies)await pool.query(policySQL(p));
  for(const table of every){
   if(table==='app_workspace_members'||table==='app_operator_features')continue;
   for(const ws of [A,B,C,D,...(table==='app_workspaces'?[]:[null])])for(const v of variants(table))await pool.query(...insertSQL(table,row(table,ws,v)));
  }
  await pool.query(`insert into public.app_workspace_members(workspace_id,user_id,role) values ('${A}','${OWNER}','owner'),('${B}','${STRANGER}','owner'),('${A}','${EDITOR}','editor'),('${C}','${HALF}','owner'),('${D}','${HALF}','owner'),('${A}','${HALF}','editor')`);
  for(const f of ['calls','telegram','family','blog','bargaining','photo_people','tg_send'])await pool.query('insert into public.app_operator_features(workspace_id,feature) values ($1,$2)',[A,f]);
  await pool.query(`insert into public.app_operator_features(workspace_id,feature) values ('${C}','telegram')`);

  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(f,mode,runId)=>runMigrationPlan(prepareMigration({mode,version:f[0],runId,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,work,client='')=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.client_id',$2,true)",[sub,client]);await c.query('set local role '+role);return await work(c);}finally{await c.query('rollback');c.release();}};
  // 한 사람 × 한 표의 모든 답. 쓰기는 늘 되돌린다.
  async function answers(c,table){
   const out={},key=table==='app_workspaces'?'id':'workspace_id';
   const n=async(name,sql,args)=>{await c.query('savepoint s');try{const r=await c.query(sql,args);out[name]=r.command==='SELECT'||/ returning /.test(sql)?r.rows.map(x=>JSON.stringify(x)).sort():r.rowCount;}catch(e){out[name]=e.code;}await c.query('rollback to savepoint s');};
   await n('read',`select * from public.${table}`);
   for(const ws of [A,B,C,null])for(const [i,v] of variants(table).entries())await n(`insert ${ws} ${i}`,...insertSQL(table,row(table,ws,v)));
   await n('insert returning',insertSQL(table,row(table,A,variants(table)[0]))[0]+` returning ${key}`,Object.values(row(table,A,variants(table)[0])));
   if(table!=='app_workspaces')await n('insert pointing at another workspace',...insertSQL(table,{...row(table,B,variants(table)[0]),workspace_id:A}));
   await n('update',`update public.${table} set memo='고침'`);
   await n('update returning',`update public.${table} set memo='고침' returning *`);
   for(const ws of [A,B,C,null])await n(`move to ${ws}`,`update public.${table} set ${key}=$1`,[ws]);
   await n('delete',`delete from public.${table}`);
   await n('delete returning',`delete from public.${table} returning *`);
   return out;
  }
  const matrix=async()=>{const out={};
   for(const [who,role,sub] of ACTORS)await as(role,sub,async c=>{for(const table of tables)out[`${who} / ${table}`]=await answers(c,table);});
   // AI 연결 열쇠(client_id)로는 설정·쓰기 기록을 못 고치는 조건도 그대로인지.
   await as('authenticated',OWNER,async c=>{for(const table of tables.filter(x=>x.startsWith('app_mcp_')))out[`owner with client_id / ${table}`]=await answers(c,table);},'가상연결');
   return out;};
  // 표마다 3백 줄을 더 넣고 주인이 한 번 읽을 때 확인 함수가 몇 번 불렸나.
  const cost=async(table,rows=300)=>{const c=await pool.connect();try{
   await c.query('begin');await c.query("set local track_functions='all'");
   const r=row(table,A,variants(table)[0]),cols=Object.keys(r);
   await c.query(`insert into public.${table}(${cols}) select ${cols.map((_,i)=>'x.'+cols[i])} from generate_series(1,${rows}) g, (select ${cols.map((k,i)=>`$${i+1}::${/^(id|.*_id|from_note|to_note|parent_note)$/.test(k)?'uuid':/_at$/.test(k)?'timestamptz':k==='is_default'?'boolean':'text'} as ${k}`)}) x`,Object.values(r));
   // 같은 연결의 앞 질의 몫이 남아 있을 수 있어 앞뒤 차이로 센다.
   const counted=async()=>Object.fromEntries((await c.query("select funcname,calls::int from pg_stat_xact_user_functions where schemaname='private'")).rows.map(x=>[x.funcname,x.calls]));
   const base=await counted();
   await c.query(`select set_config('request.jwt.claim.sub','${OWNER}',true)`);await c.query('set local role authenticated');
   const start=process.hrtime.bigint(),n=(await c.query(`select count(*)::int n from public.${table}`)).rows[0].n,ms=Number(process.hrtime.bigint()-start)/1e6;
   const plan=(await c.query(`explain (analyze, timing off, format json) select * from public.${table}`)).rows[0]['QUERY PLAN'][0].Plan;
   await c.query('reset role');
   const then=await counted(),calls=Object.fromEntries(Object.entries(then).map(([k,v])=>[k,v-(base[k]??0)]).filter(([,v])=>v));
   return {n,ms,calls,plan};
  }finally{await c.query('rollback');c.release();}};
  const rowsNow=async()=>{const out={};for(const x of every)out[x]=(await pool.query(`select * from public.${x} order by 1,2`)).rows.map(r=>JSON.stringify(r)).sort();return out;};
  const pair=async f=>({f,precheck:await doc(f,'precheck'),postcheck:await doc(f,'postcheck'),snapshot:await doc(f,'snapshot'),rollback:await doc(f,'rollback'),sql:await readFile(`${root}supabase/migrations/${f[0]}_${f[1]}.sql`,'utf8')});
  const pairs=await Promise.all(FILES.map(pair)),snapshots=async()=>Promise.all(pairs.map(async p=>(await pool.query(p.snapshot)).rows));
  const before=await snapshots(),rowsBefore=await rowsNow(),answersBefore=await matrix(),bigBefore=await cost('app_library_folder_items',3500);

  await t.test('plan: both files accepted, together they cover every remaining policy',()=>{
   const plans=FILES.map(([version,,count])=>{const p=prepareMigration({mode:'apply',version,runId:'1',root});assert.equal(p.flow,'full');assert.equal(p.policyReplacements.length,count);assert.deepEqual(p.targets,[]);return p;});
   assert.deepEqual(plans.flatMap(p=>p.policyReplacements.map(r=>`${r.table}.${r.name}`)).sort(),targets.map(p=>`${p.table}.${p.name}`).sort());
  });
  await t.test('before: owner sees own rows on every table, other owner only theirs, outsiders nothing and cannot write',()=>{
   const own=(table,x)=>JSON.parse(x)[table==='app_workspaces'?'id':'workspace_id'];
   for(const table of tables){
    const mine=answersBefore[`owner / ${table}`];
    assert.ok(mine.read.length>0,table);for(const x of mine.read)assert.equal(own(table,x),A,table);
    for(const x of answersBefore[`other owner / ${table}`].read)assert.equal(own(table,x),B,table);
    for(const who of OUTSIDERS){const r=answersBefore[`${who} / ${table}`];
     if(table==='app_workspace_members')for(const x of r.read)assert.equal(JSON.parse(x).user_id,EDITOR); // 자기 소속 한 줄은 다른 정책이 보여 준다
     else assert.deepEqual(r.read,[],who+table);
     for(const k of Object.keys(r).filter(k=>k.startsWith('insert')))assert.equal(r[k],'42501',`${who} ${table} ${k}`);
     assert.equal(r.update,0,who+table);assert.equal(r.delete,0,who+table);}
    assert.equal(answersBefore[`owner / ${table}`][`insert ${B} 0`],'42501',table);
   }
   for(const table of ['app_documents','app_library_folder_items','app_notes','app_record_links','app_events'])assert.equal(answersBefore[`owner / ${table}`][`insert ${A} 0`],1,table);
   assert.ok(answersBefore['owner / app_mcp_settings'].update>0);assert.equal(answersBefore['owner with client_id / app_mcp_settings'].update,0);
  });
  for(const {f,precheck,postcheck,sql} of pairs){
   await t.test(`${f[1]}: precheck all yes; one changed or extra policy stops it and is named`,async()=>{
    const bad=async()=>(await readOnly(precheck)).filter(r=>r.item!=='recent migrations'&&r.value!=='예').map(r=>r.item);
    assert.deepEqual(await bad(),[]);
    const first=targets.find(p=>sql.includes(`create policy ${p.name} on public.${p.table} for select`));
    await pool.query(`alter policy ${first.name} on public.${first.table} using (${first.using} and memo is not null)`);
    assert.ok((await bad()).includes(`changed policy ${first.table} ${first.name}`));
    assert.equal((await run(f,'apply','9970')).ok,false);
    await assert.rejects(pool.query(sql),new RegExp(f[1].toUpperCase()+'_PREREQUISITE_CHANGED'));await pool.query('rollback').catch(()=>{});
    await pool.query(`alter policy ${first.name} on public.${first.table} using (${first.using})`);
    await pool.query(`create policy unknown_extra on public.${first.table} for select to authenticated using (memo = '모르는 정책')`);
    assert.equal((await bad()).length,1);await assert.rejects(pool.query(sql),/PREREQUISITE_CHANGED/);await pool.query('rollback').catch(()=>{});
    await pool.query(`drop policy unknown_extra on public.${first.table}`);
    assert.deepEqual(await bad(),[]);
   });
   await t.test(`${f[1]}: dry-run changes nothing, apply passes postcheck, second apply refused`,async()=>{
    const now=await snapshots(),dry=await run(f,'dry-run','9971');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await snapshots(),now);
    const apply=await run(f,'apply','9972');assert.equal(apply.ok,true,apply.summary);
    for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
    assert.equal((await run(f,'apply','9973')).ok,false);
   });
  }
  await t.test('after: rows, grants, functions, WITH CHECK, names, commands, roles and kinds are untouched',async()=>{
   assert.deepEqual(await rowsNow(),rowsBefore);
   const after=await snapshots(),strip=rows=>rows.filter(r=>r.kind!=='history').map(r=>r.kind==='policy'?{...r,definition:r.definition.replace(/ using [\s\S]* check /,' check ')}:r);
   assert.deepEqual(after.map(strip),before.map(strip));
   assert.equal((await pool.query("select count(*)::int n from pg_policies where schemaname='public' and qual ~ 'app_is_workspace_owner|app_workspace_has_feature'")).rows[0].n,0);
  });
  await t.test('after: every answer is the same for everyone on every table',async()=>{
   const after=await matrix();let count=0;
   assert.equal(Object.keys(after).length,Object.keys(answersBefore).length);
   for(const key of Object.keys(answersBefore)){assert.deepEqual(after[key],answersBefore[key],key);count+=Object.keys(after[key]).length;}
   t.diagnostic(`${tables.length} tables, ${count} answers compared`);
  });
  await t.test('reading never asks per row any more: helper calls stay a small constant on every table',async()=>{
   // 기능 확인 함수 안에서 허용 표 줄 수(여기서는 8)에 따라 몇 번 더 부를 수 있지만, 읽는 표의 줄 수와는 상관없다: 3백 줄과 9백 줄이 같은 횟수.
   for(const table of tables){const r=await cost(table);
    assert.ok(r.n>=300||table==='app_workspace_members',table+r.n);
    assert.equal(r.calls.app_is_workspace_owner,undefined,table);assert.equal(r.calls.app_workspace_has_feature,undefined,table);
    assert.ok(r.calls.app_my_owner_workspaces>=2,table);const more=(await cost(table,900)).calls;for(const f of ['app_my_owner_workspaces','app_my_feature_workspaces'])assert.equal(more[f],r.calls[f],table+' '+f);
    const init=[];const walk=p=>{if(p['Parent Relationship']==='InitPlan')init.push(p['Actual Loops']);(p.Plans||[]).forEach(walk);};walk(r.plan);
    assert.ok(init.length>0&&init.every(n=>n<=1),table+init);
   }
   const big=await cost('app_library_folder_items',3500);
   assert.equal(big.n,bigBefore.n);assert.ok(bigBefore.calls.app_is_workspace_owner>=7000);assert.equal(big.calls.app_my_owner_workspaces,2);
   t.diagnostic(`app_library_folder_items count over ${big.n} rows: ${bigBefore.ms.toFixed(1)}ms → ${big.ms.toFixed(1)}ms`);
  });
  await t.test('rollback returns the original policies',async()=>{
   for(const {f,rollback} of [...pairs].reverse()){await pool.query(rollback);await assert.rejects(pool.query(rollback),new RegExp(f[1].toUpperCase()+'_ROLLBACK_BLOCKED'));await pool.query('rollback').catch(()=>{});}
   assert.deepEqual(await snapshots(),before);assert.deepEqual(await rowsNow(),rowsBefore);assert.deepEqual(await matrix(),answersBefore);
   for(const {precheck} of pairs)for(const r of await readOnly(precheck))if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

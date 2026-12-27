// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// MEALPHOTO(요청 #4344) DB(20261213120000_repeat_meal_photo_goal) — through the approved DB workflow runner.
// 지킬 것: 기록 줄 사진 = 앞 판 한 장 모양 그대로 + 1~4장 배열(ph 폰 번호·att 일기 첨부·gd), 그 밖 모양 거절.
// 식사 하루 목표(fields.goal) = 식사 모양에서만, 숫자 칸 1~4개·범위 안. 정책·권한 그대로(남의 작업공간 거절), 되돌리기 = snapshot 그대로.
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
const version='20261213120000',name='repeat_meal_photo_goal',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;`;
const MEAL={slot:'lunch',items:[{name:'비빔밥',amount:'1인분',kcal:600,carb_g:90,protein_g:20,fat_g:15}]};
const NOTE='00000000-0000-4000-8000-0000000000aa';

test('repeat meal photo/goal db: plan, dry-run, apply, photo refs, meal goal, owner only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'repeat-mealphoto-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  await pool.query(await read('supabase/migrations/20261212110000_repeat_tracks.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const track=(who,ws,nm,shape,cadence='log',fields={})=>who(c=>c.query(
   'insert into public.app_repeat_tracks(workspace_id,name,shape,cadence,fields) values ($1,$2,$3,$4,$5) returning id',[ws,nm,shape,cadence,JSON.stringify(fields)])).then(r=>r.rows[0].id);
  const entry=(who,ws,tr,photo=null)=>who(c=>c.query('insert into public.app_repeat_entries(workspace_id,track_id,day,kind,data,photo) values ($1,$2,$3,$4,$5,$6) returning id',
   [ws,tr,'2026-12-13','meal',JSON.stringify(MEAL),photo===null?null:JSON.stringify(photo)])).then(r=>r.rows[0].id);
  const setPhoto=(who,id,photo)=>who(c=>c.query('update public.app_repeat_entries set photo=$2 where id=$1 returning id',[id,photo===null?null:JSON.stringify(photo)])).then(r=>r.rowCount);
  const setFields=(who,id,fields)=>who(c=>c.query('update public.app_repeat_tracks set fields=$2 where id=$1 returning id',[id,JSON.stringify(fields)])).then(r=>r.rowCount);
  const bad=p=>assert.rejects(p,{code:'23514'});

  const meal=await track(owner,WS_A,'식사','meal');
  const walk=await track(owner,WS_A,'걷기','check','daily');
  const oldOne=await entry(owner,WS_A,meal,{src:'gd',id:'photo-1'}); // 앞 판 모양(한 장)
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);

  await t.test('approval plan: expanded rules, full flow, no definer function',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer||[],[]);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/create\s+extension|\brtw_|\bto\s+anon\b|\bto\s+public\b|create\s+policy|disable\s+row|security\s+definer/i);
  });
  await t.test('precheck: all yes before apply',()=>{
   for(const r of beforeCheck)if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
  });
  await t.test('before apply: photo lists and meal goals are refused (needs this change)',async()=>{
   await bad(setPhoto(owner,oldOne,[{src:'ph',id:'123'}]));
   await bad(setFields(owner,meal,{goal:{kcal:2000}}));
  });
  await t.test('dry-run leaves schema and history unchanged',async()=>{
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply: postcheck all yes, old one-photo row kept',async()=>{
   const r=await run('apply','9992');assert.equal(r.ok,true,r.summary);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
   const got=(await owner(c=>c.query('select photo from public.app_repeat_entries where id=$1',[oldOne]))).rows[0].photo;
   assert.deepEqual(got,{src:'gd',id:'photo-1'});
  });
  await t.test('photo refs: 1~4 of ph(digits)·att·gd accepted, other shapes refused',async()=>{
   assert.equal(await setPhoto(owner,oldOne,[{src:'ph',id:'1000012345'}]),1);
   assert.equal(await setPhoto(owner,oldOne,[{src:'ph',id:'1'},{src:'att',id:`${NOTE}:drive-file-1`},{src:'gd',id:'g1'},{src:'ph',id:'2'}]),1);
   assert.equal(await setPhoto(owner,oldOne,null),1);
   assert.ok(await entry(owner,WS_A,meal,[{src:'att',id:`${NOTE}:drive-file-2`}]));
   await bad(setPhoto(owner,oldOne,[]));
   await bad(setPhoto(owner,oldOne,[{src:'ph',id:'1'},{src:'ph',id:'2'},{src:'ph',id:'3'},{src:'ph',id:'4'},{src:'ph',id:'5'}]));
   await bad(setPhoto(owner,oldOne,[{src:'ph',id:'abc'}]));
   await bad(setPhoto(owner,oldOne,[{src:'ph',id:'1234567890123456789'}]));
   await bad(setPhoto(owner,oldOne,[{src:'url',id:'https://example.invalid/x.jpg'}]));
   await bad(setPhoto(owner,oldOne,[{src:'att',id:'a b'}]));
   await bad(setPhoto(owner,oldOne,[{src:'att',id:'x'.repeat(301)}]));
   await bad(setPhoto(owner,oldOne,[{src:'ph',id:'1',bytes:'AAAA'}]));
   await bad(setPhoto(owner,oldOne,[{src:'ph',id:1}]));
   await bad(setPhoto(owner,oldOne,{src:'ph',id:'1'})); // 한 장 object는 앞 판 모양(gd·att)만
   await bad(setPhoto(owner,oldOne,'"text"'));
  });
  await t.test('meal goal: only on meal, numbers 1~4 keys in range',async()=>{
   assert.equal(await setFields(owner,meal,{goal:{kcal:2000,carb_g:250,protein_g:90,fat_g:60}}),1);
   assert.equal(await setFields(owner,meal,{goal:{protein_g:100.5}}),1);
   assert.equal(await setFields(owner,meal,{}),1);
   await bad(setFields(owner,meal,{goal:{}}));
   await bad(setFields(owner,meal,{goal:{kcal:0}}));
   await bad(setFields(owner,meal,{goal:{kcal:10001}}));
   await bad(setFields(owner,meal,{goal:{fat_g:2001}}));
   await bad(setFields(owner,meal,{goal:{kcal:'2000'}}));
   await bad(setFields(owner,meal,{goal:{sugar_g:10}}));
   await bad(setFields(owner,meal,{goal:2000}));
   await bad(setFields(owner,meal,{goal:{kcal:2000},memo:true}));
   await bad(setFields(owner,walk,{goal:{kcal:2000}}));
   assert.equal(await setFields(owner,walk,{number_unit:'보',minutes:true}),1); // 체크 칸 규칙 그대로
   await bad(setFields(owner,walk,{number_unit:'보',minutes:true,memo:true}));
  });
  await t.test('owner only: stranger cannot touch the entry or track; anon/service_role cannot run the checks',async()=>{
   assert.equal(await setPhoto(stranger,oldOne,[{src:'ph',id:'9'}]),0);
   assert.equal(await setFields(stranger,meal,{goal:{kcal:1}}),0);
   await assert.rejects(entry(stranger,WS_B,meal,[{src:'ph',id:'9'}]),e=>['23503','23514','42501'].includes(e.code));
   await assert.rejects(as('anon','',c=>c.query("select private.app_repeat_photo_ok('[]'::jsonb)")),{code:'42501'});
   await assert.rejects(as('service_role','',c=>c.query("select private.app_repeat_goal_ok('{}'::jsonb)")),{code:'42501'});
  });
  await t.test('rollback is blocked while new shapes are in use, then returns to the snapshot',async()=>{
   await setPhoto(owner,oldOne,[{src:'ph',id:'1'}]);
   await setFields(owner,meal,{goal:{kcal:2000}});
   const c=await pool.connect();
   try{await assert.rejects(c.query(rollbackSQL),/REPEAT_MEAL_PHOTO_GOAL_ROLLBACK_BLOCKED/);}finally{await c.query('rollback').catch(()=>{});c.release();}
   await setPhoto(owner,oldOne,{src:'gd',id:'photo-1'});
   await pool.query("update public.app_repeat_entries set photo=null where photo is not null and jsonb_typeof(photo)<>'object'");
   await setFields(owner,meal,{});
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

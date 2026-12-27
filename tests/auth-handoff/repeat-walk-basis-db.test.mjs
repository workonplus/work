// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// HLTH-걷기(요청 4321번, 설계 docs/design/health-steps.md 14절) DB(20261229190000_repeat_walk_basis) — through the approved DB workflow runner.
// 지킬 것: 걷기 습관에만 '지난 30일 맞춤' 표시(walk_basis 3), 다른 값·다른 모양 거절, 앞 판 규칙(목표·phone_run)·정책·권한 그대로,
// 되돌리기 = 그 표시만 빼고 snapshot 그대로(목표는 남음).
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
const version='20261229190000',name='repeat_walk_basis',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;`;

// 휴지통(20261213030000)은 필요한 모양(칸·숨김 정책·기록 1행)만 원문에서 옮긴다(repeat-steps-db 시험과 같은 방식).
async function trashShape(){
 const sql=await read('supabase/migrations/20261213030000_repeat_track_trash.sql');
 const policies=sql.match(/create policy app_repeat_\w+_trash_hidden[\s\S]*?;\n/g);
 assert.equal(policies.length,3);
 return `alter table public.app_repeat_tracks add column deleted_at timestamptz;
  ${policies.join('')}
  insert into supabase_migrations.schema_migrations(version,name) values ('20261213030000','repeat_track_trash');`;
}

test('repeat walk basis db: plan, dry-run, apply, walk_basis 3 on steps only, owner only, rollback strips the mark',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'repeat-walk-basis-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261212110000_repeat_tracks','20261212213000_repeat_track_reshape'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(await trashShape());
  for(const f of ['20261213120000_repeat_meal_photo_goal','20261214160000_repeat_check_goal','20261220090000_repeat_meal_day','20261221090000_repeat_steps','20261221120000_repeat_meal_maintain_kcal','20261227060000_repeat_phone_run'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const runPlan=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const track=(who,ws,nm,shape,cadence='log',fields={})=>who(c=>c.query(
   'insert into public.app_repeat_tracks(workspace_id,name,shape,cadence,fields) values ($1,$2,$3,$4,$5) returning id',[ws,nm,shape,cadence,JSON.stringify(fields)])).then(r=>r.rows[0].id);
  const setFields=(who,id,fields)=>who(c=>c.query('update public.app_repeat_tracks set fields=$2 where id=$1 returning id',[id,JSON.stringify(fields)])).then(r=>r.rowCount);
  const bad=p=>assert.rejects(p,{code:'23514'});

  const fieldsOf=id=>pool.query('select fields from public.app_repeat_tracks where id=$1',[id]).then(r=>r.rows[0].fields);

  const walk=await track(owner,WS_A,'걷기','steps','daily',{goal:{num:7000}});
  const run=await track(owner,WS_A,'달리기','distance','log',{phone_run:true});
  const meal=await track(owner,WS_A,'식사','meal','log',{goal:{kcal:1850,maintain_kcal:2300}});
  const cups=await track(owner,WS_A,'물','check','daily',{number_unit:'잔',goal:{num:8}});
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);

  await t.test('approval plan: expanded rules, full flow, no definer function',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer||[],[]);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/create\s+(extension|table|index|unique|policy|function|or)|\brtw_|\bgrant\s|\bto\s+anon\b|\bto\s+public\b|disable\s+row|security\s+definer/i);
  });
  await t.test('precheck: all yes before apply',()=>{
   for(const r of beforeCheck)if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
  });
  await t.test('before apply: walk_basis is refused and the track stays as it was',async()=>{
   await bad(setFields(owner,walk,{goal:{num:7000},walk_basis:3}));
   assert.deepEqual(await fieldsOf(walk),{goal:{num:7000}});
  });
  await t.test('dry-run leaves schema and history unchanged',async()=>{
   const dry=await runPlan('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply: postcheck all yes, old fields and rules kept',async()=>{
   const r=await runPlan('apply','9992');assert.equal(r.ok,true,r.summary);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
   assert.deepEqual(await fieldsOf(meal),{goal:{kcal:1850,maintain_kcal:2300}});
   assert.deepEqual(await fieldsOf(run),{phone_run:true});
   assert.equal(await setFields(owner,walk,{goal:{num:8000}}),1);
   await bad(setFields(owner,walk,{goal:{num:0}}));
   await bad(setFields(owner,walk,{phone_run:true}));
  });
  await t.test('walk_basis: 3 on a steps track only, with or without a goal',async()=>{
   assert.equal(await setFields(owner,walk,{walk_basis:3}),1);
   assert.equal(await setFields(owner,walk,{goal:{num:7000},walk_basis:3}),1);
   for(const v of [2,4,0,-3,3.5,'3',true,null,[3],{n:3}])await bad(setFields(owner,walk,{walk_basis:v}));
   await bad(setFields(owner,walk,{walk_basis:3,other:1}));
   await bad(setFields(owner,run,{phone_run:true,walk_basis:3}));
   await bad(setFields(owner,meal,{walk_basis:3}));
   await bad(setFields(owner,cups,{number_unit:'잔',walk_basis:3}));
   for(const s of ['sets','drink'])await bad(track(owner,WS_A,'가짜 '+s,s,'log',{walk_basis:3}));
   assert.deepEqual(await fieldsOf(walk),{goal:{num:7000},walk_basis:3});
  });
  await t.test('owner only: a stranger cannot mark the track, anon reads nothing',async()=>{
   assert.equal(await setFields(stranger,walk,{walk_basis:3}),0);
   await assert.rejects(as('anon','',c=>c.query('select count(*) from public.app_repeat_tracks')),{code:'42501'});
  });
  await t.test('rollback strips only the mark and returns to the snapshot',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
   assert.deepEqual(await fieldsOf(walk),{goal:{num:7000}});
   assert.deepEqual(await fieldsOf(run),{phone_run:true});
   await bad(setFields(owner,walk,{walk_basis:3}));
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// HLTH-달리기(요청 4321번) DB(20261227060000_repeat_phone_run) — through the approved DB workflow runner.
// 지킬 것: 거리 습관에만 '폰에서 달리기 받기' 표시(phone_run true), 작업공간마다 살아 있는 표시 하나,
// 시작 시각이 있는 거리 기록은 습관·날짜·시작 시각마다 한 줄(휴지통·시작 시각 없는 줄은 해당 없음),
// 앞 판 규칙·정책·권한 그대로(남의 작업공간 거절), 되돌리기 = snapshot 그대로(표시가 켜져 있으면 멈춤).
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
const version='20261227060000',name='repeat_phone_run',stem=version+'_'+name;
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

test('repeat phone run db: plan, dry-run, apply, phone_run on distance only, one per workspace, one row per start, owner only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'repeat-phone-run-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261212110000_repeat_tracks','20261212213000_repeat_track_reshape'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(await trashShape());
  for(const f of ['20261213120000_repeat_meal_photo_goal','20261214160000_repeat_check_goal','20261220090000_repeat_meal_day','20261221090000_repeat_steps','20261221120000_repeat_meal_maintain_kcal'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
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

  const add=(who,ws,tr,d,day='2026-12-20')=>who(c=>c.query('insert into public.app_repeat_entries(workspace_id,track_id,day,kind,data) values ($1,$2,$3,$4,$5) returning id',[ws,tr,day,'distance',JSON.stringify(d)])).then(r=>r.rows[0].id);
  const dup=p=>assert.rejects(p,{code:'23505'});
  const RUN={sport:'run',meters:5000,seconds:1800};

  const run=await track(owner,WS_A,'달리기','distance');
  const swim=await track(owner,WS_A,'수영','distance');
  const meal=await track(owner,WS_A,'식사','meal');
  const walk=await track(owner,WS_A,'걷기','check','daily',{number_unit:'보'});
  await setFields(owner,meal,{goal:{kcal:1850,maintain_kcal:2300}}); // 앞 판 값 — 적용 뒤에도 그대로여야 한다
  await setFields(owner,walk,{number_unit:'보',goal:{num:10000}});
  await add(owner,WS_A,run,RUN); await add(owner,WS_A,run,RUN); // 손으로 적은 줄(시작 시각 없음)은 같은 날 여럿이어도 된다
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
  await t.test('before apply: phone_run is refused (needs this change)',async()=>{
   await bad(setFields(owner,run,{phone_run:true}));
  });
  await t.test('dry-run leaves schema and history unchanged',async()=>{
   const dry=await runPlan('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply: postcheck all yes, old fields kept',async()=>{
   const r=await runPlan('apply','9992');assert.equal(r.ok,true,r.summary);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
   const got=(await owner(c=>c.query('select fields from public.app_repeat_tracks where id=$1',[meal]))).rows[0].fields;
   assert.deepEqual(got,{goal:{kcal:1850,maintain_kcal:2300}});
   assert.equal(await setFields(owner,walk,{number_unit:'보',goal:{num:8000}}),1);
   await bad(setFields(owner,meal,{goal:{kcal:10001}})); // 앞 판 범위 그대로
  });
  await t.test('phone_run: true on a distance track only',async()=>{
   assert.equal(await setFields(owner,run,{phone_run:true}),1);
   await bad(setFields(owner,swim,{phone_run:false}));
   await bad(setFields(owner,swim,{phone_run:'true'}));
   await bad(setFields(owner,swim,{phone_run:1}));
   await bad(setFields(owner,swim,{phone_run:true,other:1}));
   await bad(setFields(owner,swim,{phone_run:true,memo:true})); // 거리 모양에는 기록 칸이 없다(앞 판 그대로)
   await bad(setFields(owner,meal,{phone_run:true}));
   await bad(setFields(owner,walk,{number_unit:'보',phone_run:true}));
   await bad(track(owner,WS_A,'걸음','steps','log',{phone_run:true}));
  });
  await t.test('one live phone_run track per workspace; archived ones do not count; another workspace is separate',async()=>{
   await dup(setFields(owner,swim,{phone_run:true}));
   await owner(c=>c.query('update public.app_repeat_tracks set archived_at=now() where id=$1',[run]));
   assert.equal(await setFields(owner,swim,{phone_run:true}),1);
   await dup(owner(c=>c.query('update public.app_repeat_tracks set archived_at=null where id=$1',[run])));
   assert.equal(await setFields(owner,swim,{}),1);
   await owner(c=>c.query('update public.app_repeat_tracks set archived_at=null where id=$1',[run]));
   const other=await track(stranger,WS_B,'달리기','distance','log',{phone_run:true});
   assert.ok(other);
  });
  await t.test('one live distance row per track, day and start; rows without start and trashed rows are free',async()=>{
   const first=await add(owner,WS_A,run,{...RUN,start:'07:00'});
   await dup(add(owner,WS_A,run,{...RUN,meters:5100,start:'07:00'}));
   assert.ok(await add(owner,WS_A,run,{...RUN,start:'19:30'}));
   assert.ok(await add(owner,WS_A,run,{...RUN,start:'07:00'},'2026-12-21'));
   assert.ok(await add(owner,WS_A,swim,{...RUN,start:'07:00'}));
   assert.ok(await add(owner,WS_A,run,RUN));
   await owner(c=>c.query('update public.app_repeat_entries set deleted_at=now() where id=$1',[first]));
   assert.ok(await add(owner,WS_A,run,{...RUN,start:'07:00'}));
   await dup(owner(c=>c.query('update public.app_repeat_entries set deleted_at=null where id=$1',[first]))); // 되살리면 다시 겹친다
  });
  await t.test('owner only: a stranger cannot mark or write into the track',async()=>{
   assert.equal(await setFields(stranger,swim,{phone_run:true}),0);
   await assert.rejects(add(stranger,WS_A,run,{...RUN,start:'08:00'}));
   await assert.rejects(as('anon','',c=>c.query('select count(*) from public.app_repeat_tracks')),{code:'42501'});
  });
  await t.test('rollback is blocked while phone_run is in use, then returns to the snapshot',async()=>{
   const c=await pool.connect();
   try{await assert.rejects(c.query(rollbackSQL),/REPEAT_PHONE_RUN_ROLLBACK_BLOCKED/);}finally{await c.query('rollback').catch(()=>{});c.release();}
   await pool.query("update public.app_repeat_tracks set fields=fields-'phone_run' where fields ? 'phone_run'");
   await setFields(owner,walk,{number_unit:'보',goal:{num:10000}});
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

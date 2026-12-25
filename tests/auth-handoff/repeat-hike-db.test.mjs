// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// HAB-등산 DB(20261229150000_repeat_hike) — through the approved DB workflow runner, on the real app_repeat_* migrations.
// 지킬 것: 등산 줄 = 산 이름 + 왕복 시간(거리 칸 거절), 달리기·수영 등 앞 판 규칙·정책·권한 그대로(남의 작업공간 거절),
// 봇의 거리 기록은 등산 줄을 종목·개수·바꾸기에서 보지 않음, 적용 전에도 지금 화면·봇이 그대로, 되돌리기 = snapshot 그대로(등산 줄이 있으면 멈춤).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir} from 'node:fs/promises';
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
const version='20261229150000',name='repeat_hike',stem=version+'_'+name;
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

// 봇 함수(tgb_habit_set)는 저장소 원문 그대로 싣고, 문지기·기능 확인·호출 기록만 흉내 낸다(진짜 문지기 시험은 tg-bot-db-all).
async function lastSource(name){
 const dir=new URL('../../supabase/migrations/',import.meta.url),files=(await readdir(dir)).filter(f=>f.endsWith('.sql')&&f<version).sort().reverse();
 const re=new RegExp(`create (?:or replace )?function private\\.${name}\\([\\s\\S]*?\\n\\$\\$;`,'g');
 for(const f of files){const m=(await readFile(new URL(f,dir),'utf8')).match(re);if(m)return m.at(-1).replace(/^create function/,'create or replace function');}
 throw new Error('no source for '+name);
}
const botGate=`
  create or replace function private.app_mcp_write_gate(p_tool text) returns uuid language sql stable as $f$ select '${WS_A}'::uuid $f$;
  create or replace function private.app_workspace_has_feature(p_ws uuid, p_feature text) returns boolean language sql stable as $f$ select true $f$;
  create or replace function private.app_mcp_write_note(p_ws uuid, p_tool text, p_kind text, p_target uuid, p_day date, p_action text, p_before jsonb, p_cb integer, p_ca integer, p_after timestamptz)
   returns uuid language sql as $f$ select null::uuid $f$;
  grant usage on schema private to authenticated;`;

test('repeat hike db: plan, dry-run, apply, hike rows on the same table, bot run rows keep hikes, owner only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'repeat-hike-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261212110000_repeat_tracks','20261212213000_repeat_track_reshape'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(await trashShape());
  for(const f of ['20261213120000_repeat_meal_photo_goal','20261214160000_repeat_check_goal','20261220090000_repeat_meal_day','20261221090000_repeat_steps','20261221120000_repeat_meal_maintain_kcal','20261227060000_repeat_phone_run'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(botGate);
  for(const f of ['app_mcp_arg','app_mcp_uuid','app_mcp_w_text','app_mcp_w_version','app_mcp_w_keys','app_mcp_w_pick','app_mcp_w_tgb_life_day','app_mcp_w_tgb_habit_set'])await pool.query(await lastSource(f));
  await pool.query('revoke all on function private.app_mcp_w_tgb_habit_set(jsonb) from public, anon, service_role; grant execute on function private.app_mcp_w_tgb_habit_set(jsonb) to authenticated;');
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261226040000','tg_bot_life')");
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const runPlan=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const track=(who,ws,nm)=>who(c=>c.query("insert into public.app_repeat_tracks(workspace_id,name,shape,cadence,fields) values ($1,$2,'distance','log','{}') returning id",[ws,nm])).then(r=>r.rows[0].id);
  const add=(who,ws,tr,d,day)=>who(c=>c.query("insert into public.app_repeat_entries(workspace_id,track_id,day,kind,data) values ($1,$2,$3,'distance',$4) returning id",[ws,tr,day,JSON.stringify(d)])).then(r=>r.rows[0].id);
  const edit=(who,id,d)=>who(c=>c.query('update public.app_repeat_entries set data=$2 where id=$1 returning id',[id,JSON.stringify(d)])).then(r=>r.rowCount);
  const trash=(id,on)=>owner(c=>c.query(`update public.app_repeat_entries set deleted_at=${on?'now()':'null'} where id=$1 returning id`,[id])).then(r=>r.rowCount);
  const live=async(tr,day)=>(await owner(c=>c.query('select data from public.app_repeat_entries where track_id=$1 and day=$2 and deleted_at is null order by created_at',[tr,day]))).rows.map(r=>r.data);
  const done=async(tr,day)=>(await owner(c=>c.query('select 1 from public.app_repeat_checks where track_id=$1 and day=$2',[tr,day]))).rowCount;
  const bot=args=>owner(c=>c.query('select private.app_mcp_w_tgb_habit_set($1::jsonb) r',[JSON.stringify(args)])).then(r=>r.rows[0].r.result);
  const bad=p=>assert.rejects(p,{code:'23514'});
  const RUN={sport:'run',meters:5000,seconds:1800},SWIM={sport:'swim',meters:1000,seconds:1500},HIKE={sport:'hike',mountain:'가상산',seconds:12000};
  const D1='2026-12-01',D2='2026-12-02',D3='2026-12-03',D4='2026-12-04';

  const run=await track(owner,WS_A,'달리기');
  const oldRun=await add(owner,WS_A,run,{...RUN,avg_hr:150,start:'07:00'},D1),oldSwim=await add(owner,WS_A,run,SWIM,D1);
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);

  await t.test('approval plan: expanded rules, full flow, no definer function',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer||[],[]);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/create\s+extension|\brtw_|\bto\s+anon\b|\bto\s+public\b|(create|drop|alter)\s+(policy|table)|disable\s+row|security\s+definer/i);
  });
  await t.test('precheck: all yes before apply',()=>{
   for(const r of beforeCheck)if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
  });
  await t.test('before apply: hike is refused (needs this change)',()=>bad(add(owner,WS_A,run,HIKE,D2)));
  await t.test('dry-run leaves functions and history unchanged',async()=>{
   const dry=await runPlan('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply: postcheck all yes, old rows kept and editable',async()=>{
   const r=await runPlan('apply','9992');assert.equal(r.ok,true,r.summary);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
   assert.deepEqual(await live(run,D1),[{...RUN,avg_hr:150,start:'07:00'},SWIM]);
   assert.equal(await edit(owner,oldRun,{...RUN,meters:5100,avg_hr:151,start:'07:00'}),1);
   assert.equal(await edit(owner,oldSwim,{...SWIM,meters:1200}),1);
  });
  await t.test('hike: name and time, add, edit, trash, restore; the day is marked done by the existing trigger',async()=>{
   const id=await add(owner,WS_A,run,HIKE,D2);
   assert.equal(await done(run,D2),1);
   assert.equal(await edit(owner,id,{...HIKE,mountain:'가짜 봉우리',seconds:60}),1);
   assert.equal(await trash(id,true),1);assert.deepEqual(await live(run,D2),[]);
   assert.equal(await trash(id,false),1);assert.deepEqual(await live(run,D2),[{...HIKE,mountain:'가짜 봉우리',seconds:60}]);
   assert.equal(await edit(owner,oldRun,{...HIKE,start:'07:00',avg_hr:120}),1); // 폰에서 온 달리기를 등산으로(시작 시각은 남음)
   assert.equal(await edit(owner,oldRun,{...RUN,avg_hr:150,start:'07:00'}),1);
   assert.ok(await add(owner,WS_A,run,{...HIKE,mountain:'가'.repeat(30),seconds:86400},'2026-11-30'));
  });
  await t.test('hike: bad shapes are refused; run and swim rules are the old ones',async()=>{
   for(const d of [{sport:'hike',seconds:100},{sport:'hike',mountain:'가상산'},{...HIKE,mountain:''},{...HIKE,mountain:' 가상산'},{...HIKE,mountain:'가'.repeat(31)},{...HIKE,mountain:'가\n상'},{...HIKE,mountain:3},
     {...HIKE,seconds:0},{...HIKE,seconds:86401},{...HIKE,seconds:1.5},{...HIKE,seconds:'100'},{...HIKE,meters:5000},{...HIKE,meters:null},{...HIKE,memo:'x'},{...HIKE,start:'25:00'},{...HIKE,avg_hr:10},
     {...RUN,mountain:'가상산'},{sport:'run',seconds:100},{sport:'run',meters:0,seconds:100},{sport:'run',meters:200001,seconds:100},{sport:'run',meters:100},{sport:'walk',meters:100,seconds:100},{meters:100,seconds:100},{sport:null,meters:100,seconds:100},{sport:['hike'],mountain:'가상산',seconds:100}])
    await bad(add(owner,WS_A,run,d,D3));
   assert.deepEqual(await live(run,D3),[]);
  });
  await t.test('bot: a run on a hike day is just added, sport comes from the last run or swim row, replace leaves the hike',async()=>{
   await add(owner,WS_A,run,HIKE,D4);
   const a=await bot({track_id:run,day:D4,mode:'new',distance:5.2,seconds:1710});
   assert.equal(a.action,'create');assert.equal(a.fresh,true);
   const swimLast=(await live(run,D4)).at(-1);assert.equal(swimLast.sport,'swim'); // D1의 마지막 줄이 수영 — 앞 판과 같은 규칙
   const ask=await bot({track_id:run,day:D4,mode:'new',distance:900,seconds:900});
   assert.equal(ask.exists,true);assert.equal(ask.count,1);assert.equal(ask.entries.length,1);assert.notEqual(ask.entries[0].sport,'hike');
   const rep=await bot({track_id:run,day:D4,mode:'replace',distance:900,seconds:900,base_version:ask.version,base_count:ask.count});
   assert.equal(rep.action,'edit');
   assert.deepEqual(await live(run,D4),[HIKE,{sport:'swim',meters:900,seconds:900}]);
   // 등산만 적은 습관: 종목은 이름으로 정한다(기록 없는 습관과 같음).
   const only=await track(owner,WS_A,'러닝');await add(owner,WS_A,only,HIKE,D4);
   await bot({track_id:only,day:D4,mode:'new',distance:3,seconds:900});
   assert.deepEqual(await live(only,D4),[HIKE,{sport:'run',meters:3000,seconds:900}]);
  });
  await t.test('owner only: a stranger and anon cannot add, read or edit hikes',async()=>{
   await assert.rejects(add(stranger,WS_A,run,HIKE,D3));
   assert.equal((await stranger(c=>c.query('select 1 from public.app_repeat_entries where track_id=$1',[run]))).rowCount,0);
   assert.equal(await edit(stranger,oldRun,HIKE),0);
   await assert.rejects(as('anon','',c=>c.query('select count(*) from public.app_repeat_entries')),{code:'42501'});
  });
  await t.test('rollback is blocked while hike rows exist, then returns to the snapshot',async()=>{
   const c=await pool.connect();
   try{await assert.rejects(c.query(rollbackSQL),/REPEAT_HIKE_ROLLBACK_BLOCKED: hike rows exist/);}finally{await c.query('rollback').catch(()=>{});c.release();}
   await pool.query("delete from public.app_repeat_entries where data->>'sport'='hike'");
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
   await bad(add(owner,WS_A,run,HIKE,D3));
   assert.ok(await add(owner,WS_A,run,RUN,D3));
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

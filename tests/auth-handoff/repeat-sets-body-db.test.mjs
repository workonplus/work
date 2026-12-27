// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 근력 세트의 '맨몸에 더한 무게'(20261229180000_repeat_sets_body) — through the approved DB workflow runner, on the real app_repeat_* migrations.
// 지킬 것: 세트의 body는 참만, 옛 세트·다른 갈래 규칙·정책·권한 그대로(남의 작업공간 거절), 되돌리기 = snapshot 그대로(body 줄이 있으면 멈춤).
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
const version='20261229180000',name='repeat_sets_body',stem=version+'_'+name;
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
 const dir=new URL('../../supabase/migrations/',import.meta.url),files=(await readdir(dir)).filter(f=>f.endsWith('.sql')&&f<'20261229150000').sort().reverse();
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

test('repeat sets body db: plan, dry-run, apply, body sets on the same table, owner only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'repeat-sets-body-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  await pool.query(await read('supabase/migrations/20261229150000_repeat_hike.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const runPlan=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const add=(who,ws,tr,d,day,kind='sets')=>who(c=>c.query("insert into public.app_repeat_entries(workspace_id,track_id,day,kind,data) values ($1,$2,$3,$4,$5) returning id",[ws,tr,day,kind,JSON.stringify(d)])).then(r=>r.rows[0].id);
  const track=(who,ws,nm,shape)=>who(c=>c.query("insert into public.app_repeat_tracks(workspace_id,name,shape,cadence,fields) values ($1,$2,$3,'log','{}') returning id",[ws,nm,shape])).then(r=>r.rows[0].id);
  const edit=(who,id,d)=>who(c=>c.query('update public.app_repeat_entries set data=$2 where id=$1 returning id',[id,JSON.stringify(d)])).then(r=>r.rowCount);
  const bad=p=>assert.rejects(p,{code:'23514'});
  const S=(...sets)=>({exercise:'가상 턱걸이',sets}),D1='2026-12-01',D2='2026-12-02';
  const gym=await track(owner,WS_A,'근력','sets'),run=await track(owner,WS_A,'달리기','distance');
  const old=await add(owner,WS_A,gym,S({kg:60,reps:8},{kg:0,reps:12}),D1);
  const before=(await pool.query(snapshot)).rows;

  await t.test('approval plan: expanded rules, no definer function; precheck all yes',async()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer||[],[]);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/create\s+extension|\brtw_|\bto\s+anon\b|\bto\s+public\b|(create|drop|alter)\s+(policy|table)|disable\s+row|security\s+definer/i);
   for(const r of await readOnly(precheck))if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
  });
  await t.test('before apply: body is refused; dry-run changes nothing',async()=>{
   await bad(add(owner,WS_A,gym,S({kg:10,reps:8,body:true}),D2));
   const dry=await runPlan('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply: body sets are kept, old sets and other kinds follow the old rules',async()=>{
   const r=await runPlan('apply','9992');assert.equal(r.ok,true,r.summary);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
   const id=await add(owner,WS_A,gym,S({kg:10,reps:8,body:true},{kg:0,reps:10,body:true},{kg:60,reps:5}),D2);
   assert.equal(await edit(owner,id,S({kg:12.5,reps:6,body:true})),1);
   assert.equal(await edit(owner,old,S({kg:62.5,reps:8})),1);
   for(const s of [{kg:10,reps:8,body:false},{kg:10,reps:8,body:null},{kg:10,reps:8,body:'true'},{kg:10,reps:8,body:1},{kg:10,reps:8,memo:'x'},{reps:8,body:true},{kg:10,body:true},{kg:0.3,reps:8,body:true},{kg:501,reps:8,body:true},{kg:10,reps:0,body:true},{kg:10,reps:101}])
    await bad(add(owner,WS_A,gym,S(s),D2));
   assert.ok(await add(owner,WS_A,run,{sport:'run',meters:5000,seconds:1800},D2,'distance'));
   assert.ok(await add(owner,WS_A,run,{sport:'hike',mountain:'가상산',seconds:1800},D2,'distance'));
   await bad(add(owner,WS_A,run,{sport:'run',meters:5000,seconds:1800,body:true},D2,'distance'));
  });
  await t.test('owner only: a stranger and anon cannot add, read or edit',async()=>{
   await assert.rejects(add(stranger,WS_A,gym,S({kg:10,reps:8,body:true}),D2));
   assert.equal((await stranger(c=>c.query('select 1 from public.app_repeat_entries where track_id=$1',[gym]))).rowCount,0);
   assert.equal(await edit(stranger,old,S({kg:1,reps:1})),0);
   await assert.rejects(as('anon','',c=>c.query('select count(*) from public.app_repeat_entries')),{code:'42501'});
  });
  await t.test('rollback is blocked while body rows exist, then returns to the snapshot',async()=>{
   const c=await pool.connect();
   try{await assert.rejects(c.query(rollbackSQL),/ROLLBACK_BLOCKED: body rows exist/);}finally{await c.query('rollback').catch(()=>{});c.release();}
   await pool.query("delete from public.app_repeat_entries where data @? '$.sets[*].body'");
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const row of await readOnly(postcheck))assert.equal(row.ok,'예',row.item);
   await bad(add(owner,WS_A,gym,S({kg:10,reps:8,body:true}),D2));
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

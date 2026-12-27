// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// MEALDAY(요청 #4184) DB(20261220090000_repeat_meal_day) — through the approved DB workflow runner.
// 지킬 것: 식사 끼니에 'day' 하나만 더 받고 나머지 거절은 그대로, 앞에 적은 줄 그대로, 옛 줄을 하루로 옮길 수 있음,
// 정책·권한 그대로(남의 작업공간·anon·service_role 거절), 되돌리기 = snapshot 그대로('하루' 줄이 있으면 멈춤).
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
const version='20261220090000',name='repeat_meal_day',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;`;
const item={name:'가상 김밥 2줄',amount:'1인분',kcal:900,carb_g:120,protein_g:30,fat_g:25};
const data=(slot,items=[item])=>({slot,items});

test('repeat meal day db: plan, dry-run, apply, day slot only, move old rows, owner only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'repeat-mealday-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  await pool.query(await read('supabase/migrations/20261212110000_repeat_tracks.sql'));
  await pool.query(await read('supabase/migrations/20261213120000_repeat_meal_photo_goal.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const track=(who,ws,nm,shape)=>who(c=>c.query('insert into public.app_repeat_tracks(workspace_id,name,shape,cadence) values ($1,$2,$3,$4) returning id',[ws,nm,shape,'log'])).then(r=>r.rows[0].id);
  const add=(who,ws,tr,d,kind='meal')=>who(c=>c.query('insert into public.app_repeat_entries(workspace_id,track_id,day,kind,data) values ($1,$2,$3,$4,$5) returning id',[ws,tr,'2026-12-19',kind,JSON.stringify(d)])).then(r=>r.rows[0].id);
  const edit=(who,id,d)=>who(c=>c.query('update public.app_repeat_entries set data=$2 where id=$1 returning id',[id,JSON.stringify(d)])).then(r=>r.rowCount);
  const bad=p=>assert.rejects(p,{code:'23514'});
  const rows=async()=>(await pool.query('select id,data,updated_at from public.app_repeat_entries order by id')).rows;

  const meal=await track(owner,WS_A,'식사','meal'),drink=await track(owner,WS_A,'음주','drink');
  const lunch=await add(owner,WS_A,meal,data('lunch'));
  await add(owner,WS_A,drink,{items:[{type:'beer',unit:'bottle',n:2}]},'drink');
  const before=(await pool.query(snapshot)).rows,kept=await rows();

  await t.test('approval plan: expanded rules, full flow, no definer function',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer||[],[]);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/create\s+extension|\brtw_|\bto\s+anon\b|\bto\s+public\b|policy|row\s+level|security\s+definer|\btable\s+public/i);
  });
  await t.test('only one value is added to the last definition',async()=>{
   const body=s=>/as \$\$([\s\S]*?)\$\$;/.exec(s.slice(s.indexOf('function private.app_repeat_data_ok(p_kind')))[1];
   assert.equal(body(migration).replace(", 'day')",')'),body(await read('supabase/migrations/20261212110000_repeat_tracks.sql')));
   assert.equal(body(rollbackSQL),body(await read('supabase/migrations/20261212110000_repeat_tracks.sql')));
  });
  await t.test('precheck: all yes before apply; day is refused before apply',async()=>{
   for(const r of await readOnly(precheck))if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
   await bad(add(owner,WS_A,meal,data('day')));
  });
  await t.test('dry-run leaves schema, history and rows unchanged',async()=>{
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await rows(),kept);
  });
  await t.test('apply: postcheck all yes, saved rows untouched',async()=>{
   const r=await run('apply','9992');assert.equal(r.ok,true,r.summary);
   for(const row of await readOnly(postcheck))assert.equal(row.value,'예',row.item);
   assert.deepEqual(await rows(),kept);
  });
  let day;
  await t.test('day is accepted; other slots, keys and ranges are refused as before',async()=>{
   day=await add(owner,WS_A,meal,data('day'));
   for(const s of ['breakfast','lunch','dinner','snack'])await add(owner,WS_A,meal,data(s));
   for(const s of ['하루','Day','',null,1])await bad(add(owner,WS_A,meal,data(s)));
   await bad(add(owner,WS_A,meal,{items:[item]}));
   await bad(add(owner,WS_A,meal,{...data('day'),extra:1}));
   await bad(add(owner,WS_A,meal,data('day',Array(16).fill(item))));
   await bad(add(owner,WS_A,meal,data('day',[{...item,kcal:5001}])));
  });
  await t.test('an old row moves to day with one key changed',async()=>{
   const r=await pool.query("update public.app_repeat_entries set data=jsonb_set(data,'{slot}','\"day\"') where id=$1 and kind='meal' and deleted_at is null and data->>'slot'='lunch' returning data",[lunch]);
   assert.deepEqual(r.rows.map(x=>x.data),[data('day')]);
   assert.equal(await edit(owner,lunch,data('lunch')),1);
  });
  await t.test('owner only: stranger sees nothing; anon/service_role cannot run the check',async()=>{
   assert.equal(await edit(stranger,day,data('lunch')),0);
   await assert.rejects(add(stranger,WS_A,meal,data('day')),{code:'42501'});
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query("select private.app_repeat_data_ok('meal','{}'::jsonb)")),{code:'42501'});
  });
  await t.test('rollback is blocked while a day row exists, then returns to the snapshot',async()=>{
   const c=await pool.connect();
   try{await assert.rejects(c.query(rollbackSQL),/day entries exist/);}finally{await c.query('rollback').catch(()=>{});c.release();}
   await edit(owner,day,data('snack'));
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await bad(add(owner,WS_A,meal,data('day')));
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

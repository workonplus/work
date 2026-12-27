// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// HLTH-걷기 ①(요청 4321번) DB(20261221090000_repeat_steps) — through the approved DB workflow runner.
// 지킬 것: 걷기(steps) 모양·종류만 더 받고 나머지 거절은 그대로, 기록 모양 검사(정수·범위·고친 칸·앱 이름),
// 걷기 목표 {num}, 모양 바꾸기로 걷기 가능, 작업공간마다 살아 있는 걷기 하나·날짜마다 한 줄,
// 출처 칸 넣기 권한 없음 그대로, 정책·권한 그대로(남의 작업공간·anon·service_role 거절),
// 되돌리기 = snapshot 그대로(걷기 항목·기록이 있으면 멈춤).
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
const version='20261221090000',name='repeat_steps',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;`;
// 휴지통(20261213030000)은 다른 휴지통 종류가 많이 필요해, 이 시험에 필요한 모양(칸·숨김 정책·기록 1행)만 원문에서 옮긴다.
async function trashShape(){
 const sql=await read('supabase/migrations/20261213030000_repeat_track_trash.sql');
 const policies=sql.match(/create policy app_repeat_\w+_trash_hidden[\s\S]*?;\n/g);
 assert.equal(policies.length,3);
 return `alter table public.app_repeat_tracks add column deleted_at timestamptz;
  ${policies.join('')}
  insert into supabase_migrations.schema_migrations(version,name) values ('20261213030000','repeat_track_trash');`;
}

test('repeat steps db: plan, dry-run, apply, steps shape and data, one track, one row a day, owner only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'repeat-steps-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261212110000_repeat_tracks','20261212213000_repeat_track_reshape'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(await trashShape());
  for(const f of ['20261213120000_repeat_meal_photo_goal','20261214160000_repeat_check_goal','20261220090000_repeat_meal_day'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const track=(who,ws,nm,shape,fields={},cadence='daily')=>who(c=>c.query('insert into public.app_repeat_tracks(workspace_id,name,shape,cadence,fields) values ($1,$2,$3,$4,$5) returning id',[ws,nm,shape,cadence,JSON.stringify(fields)])).then(r=>r.rows[0].id);
  const add=(who,ws,tr,d,day='2026-12-20',kind='steps')=>who(c=>c.query('insert into public.app_repeat_entries(workspace_id,track_id,day,kind,data) values ($1,$2,$3,$4,$5) returning id',[ws,tr,day,kind,JSON.stringify(d)])).then(r=>r.rows[0].id);
  const edit=(who,id,d)=>who(c=>c.query('update public.app_repeat_entries set data=$2 where id=$1 returning id',[id,JSON.stringify(d)])).then(r=>r.rowCount);
  const bad=p=>assert.rejects(p,{code:'23514'});
  const dup=p=>assert.rejects(p,{code:'23505'});
  const reshape=(who,id,shape,fields={})=>who(async c=>{
   const u=(await c.query('select updated_at::text updated_at,name from public.app_repeat_tracks where id=$1',[id])).rows[0];
   return (await c.query('select public.app_repeat_track_reshape($1,$2,$3,$4,$5,null,null,$6,null,null) r',[id,u.updated_at,shape,u.name,'daily',JSON.stringify(fields)])).rows[0].r;
  });

  const walkOld=await track(owner,WS_A,'걷기','check',{number_unit:'보',goal:{num:10000}});
  const meal=await track(owner,WS_A,'식사','meal',{},'log');
  await add(owner,WS_A,meal,{slot:'day',items:[{name:'가상 김밥',kcal:400}]},'2026-12-20','meal');
  const before=(await pool.query(snapshot)).rows;

  await t.test('approval plan: expanded rules, full flow, only the reshape function is definer',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer||[],['public.app_repeat_track_reshape']);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/create\s+extension|\brtw_|\bto\s+anon\b|\bto\s+public\b|create\s+policy|drop\s+policy|row\s+level|add\s+column|grant\s+(insert|update|select)/i);
  });
  await t.test('function bodies: only the steps branch and one list value change',async()=>{
   const body=(s,key)=>{const i=s.indexOf(key),a=s.indexOf('$$',i)+2;return s.slice(a,s.indexOf('$$',a));};
   const dataKey='function private.app_repeat_data_ok(p_kind',shapeKey='function public.app_repeat_track_reshape(';
   const mealDay=await read('supabase/migrations/20261220090000_repeat_meal_day.sql'),old=await read('supabase/migrations/20261212213000_repeat_track_reshape.sql');
   const added=body(migration,dataKey);
   assert.equal(added.replace(/  elsif p_kind = 'steps' then[\s\S]*?    return true;\n(?=  end if;\n  return false;)/,''),body(mealDay,dataKey));
   assert.equal(body(migration,shapeKey).replace(", 'drink', 'steps')",", 'drink')"),body(old,shapeKey));
   assert.equal(body(rollbackSQL,dataKey),body(mealDay,dataKey));
   assert.equal(body(rollbackSQL,shapeKey),body(old,shapeKey));
  });
  await t.test('precheck: all yes before apply; steps is refused before apply',async()=>{
   for(const r of await readOnly(precheck))if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);
   await bad(track(owner,WS_A,'걸음','steps'));
  });
  await t.test('dry-run leaves schema and history unchanged',async()=>{
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply: postcheck all yes',async()=>{
   const r=await run('apply','9992');assert.equal(r.ok,true,r.summary);
   for(const row of await readOnly(postcheck))assert.equal(row.value,'예',row.item);
  });
  let steps,day;
  await t.test('steps track: goal {num}, one live track per workspace',async()=>{
   await bad(track(owner,WS_A,'걸음','steps',{number_unit:'보'}));
   await bad(track(owner,WS_A,'걸음','steps',{goal:{kcal:2000}}));
   await bad(track(owner,WS_A,'걸음','steps',{goal:{num:0}}));
   steps=await track(owner,WS_A,'걸음','steps',{goal:{num:7000}});
   await dup(track(owner,WS_A,'걸음2','steps'));
   await assert.rejects(track(owner,WS_B,'걸음','steps'),{code:'42501'});
  });
  await t.test('steps data: integers in range, edited names, app name; one live row a day',async()=>{
   day=await add(owner,WS_A,steps,{steps:8412,m:6120,min:34,app:'가상 걸음 앱'});
   await add(owner,WS_A,steps,{steps:0},'2026-12-19');
   await add(owner,WS_A,steps,{m:300000,min:1440,edited:['m','min']},'2026-12-18');
   await add(owner,WS_A,steps,{steps:200000,edited:[]},'2026-12-17');
   await dup(add(owner,WS_A,steps,{steps:1}));
   const reject=[{},{app:'가상'},{edited:['steps']},{steps:-1},{steps:200001},{m:300001},{min:1441},{steps:1.5},{steps:'100'},{steps:null},
    {steps:1,extra:1},{steps:1,edited:'steps'},{steps:1,edited:['steps','steps']},{steps:1,edited:['kcal']},{steps:1,edited:[1]},{steps:1,edited:['steps','m','min','steps']},
    {steps:1,app:''},{steps:1,app:' 앞칸'},{steps:1,app:'x'.repeat(41)},{steps:1,app:'줄\n바꿈'},{steps:1,app:3}];
   for(const d of reject)await bad(add(owner,WS_A,steps,d,'2026-12-01'));
   assert.equal(await edit(owner,day,{steps:9000,m:6120,min:34,edited:['steps'],app:'가상 걸음 앱'}),1);
   await bad(edit(owner,day,{steps:9000,edited:['steps','steps']}));
   // 휴지통으로 보낸 줄은 그날 새 줄을 막지 않는다.
   await owner(c=>c.query('update public.app_repeat_entries set deleted_at=now() where id=$1',[day]));
   await add(owner,WS_A,steps,{steps:100});
   // 다른 모양의 기록 줄·다른 모양에 steps 줄은 그대로 거절.
   await bad(add(owner,WS_A,meal,{steps:1},'2026-12-20','steps'));
   await assert.rejects(add(owner,WS_A,steps,{slot:'day',items:[]},'2026-12-02','meal'),/REPEAT_ENTRY_KIND_MISMATCH/);
  });
  await t.test('reshape: an old check walk can become steps only when no other live steps track',async()=>{
   await dup(reshape(owner,walkOld,'steps',{goal:{num:10000}}));
   await owner(c=>c.query('update public.app_repeat_tracks set archived_at=now() where id=$1',[steps]));
   const r=await reshape(owner,walkOld,'steps',{goal:{num:10000}});
   assert.equal(r.status,'ok');assert.equal(r.track.shape,'steps');
   await assert.rejects(reshape(owner,walkOld,'walk'),{code:'22023'});
  });
  await t.test('owner only: stranger sees nothing; source columns stay closed; anon/service_role cannot run the check',async()=>{
   assert.equal(await edit(stranger,day,{steps:1}),0);
   // 남의 항목은 보이지 않아 종류 확인(23514) 또는 주인 정책(42501)에서 거절된다.
   await assert.rejects(add(stranger,WS_A,walkOld,{steps:1},'2026-12-05'),e=>['42501','23514'].includes(e.code));
   await assert.rejects(owner(c=>c.query("insert into public.app_repeat_entries(workspace_id,track_id,day,kind,data,source,source_ref) values ($1,$2,'2026-12-06','steps','{\"steps\":1}','app','day:2026-12-06')",[WS_A,walkOld])),{code:'42501'});
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query("select private.app_repeat_data_ok('steps','{\"steps\":1}'::jsonb)")),{code:'42501'});
   await assert.rejects(as('anon','',c=>c.query('select public.app_repeat_track_reshape(null,null,null,null,null,null,null,null,null,null)')),{code:'42501'});
  });
  await t.test('rollback is blocked while steps tracks or rows exist, then returns to the snapshot',async()=>{
   const c=await pool.connect();
   try{await assert.rejects(c.query(rollbackSQL),/steps tracks or entries exist/);}finally{await c.query('rollback').catch(()=>{});c.release();}
   await pool.query("delete from public.app_repeat_tracks where shape='steps'");
   await pool.query("update public.app_repeat_tracks set shape='check' where id=$1",[walkOld]).catch(()=>{});
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   await bad(track(owner,WS_A,'걸음','steps'));
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

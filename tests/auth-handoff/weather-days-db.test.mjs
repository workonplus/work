// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 옷장 오늘 날씨 표와 함수(20261220003000_weather_days): 승인형 workflow plan·dry-run·apply 통과, 부른 사람 지역의 오늘·내일만,
// 표는 service_role만 쓰고 anon·authenticated는 못 읽음, 값 모양 검사, 되돌리기 = snapshot 그대로.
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
const version='20261220003000',name='weather_days',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

test('weather days db: plan, dry-run, apply, own region only, no table access, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'weather-days-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query(`create table public.app_note_folders (id uuid primary key, workspace_id uuid not null, name text not null, table_view jsonb);
   alter table public.app_note_folders enable row level security; revoke all on public.app_note_folders from public;
   create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
    select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
   revoke all on function private.app_my_owner_workspaces() from public; grant execute on function private.app_my_owner_workspaces() to authenticated;`);
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const now_=(role,sub)=>as(role,sub,c=>c.query('select public.app_weather_today() as v')).then(r=>r.rows[0].v);
  const before=(await pool.query(snapshot)).rows;
  const plan=prepareMigration({mode:'apply',version,runId:'1',root});assert.ok(plan&&!plan.rejected,JSON.stringify(plan).slice(0,400));
  for(const r of (await pool.query(precheck)).rows)assert.equal(r.value,'예',r.item);
  const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
  const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
  for(const r of (await pool.query(postcheck)).rows)assert.equal(r.value,'예',r.item);

  await t.test('내 지역의 오늘·내일만, 지역 없으면 빈 답, 표는 아무도 직접 못 읽음',async()=>{
   const today=(await pool.query("select (now() at time zone 'Asia/Seoul')::date::text d")).rows[0].d,at=n=>new Date(Date.parse(today)+n*864e5).toISOString().slice(0,10);
   const row=(grid,n,x={})=>({grid,day:at(n),tmin:-2,tmax:4,sky:'맑음',ptype:'',source:'open_meteo',...x}),put=r=>as('service_role','',c=>c.query(`insert into public.app_weather_days(${Object.keys(r)}) values (${Object.keys(r).map((_,i)=>'$'+(i+1))}) on conflict (grid,day) do update set tmax=excluded.tmax,fetched_at=now()`,Object.values(r)));
   for(const n of [-1,0,1,2])await put(row('59,127',n));await put(row('60,127',0,{tmax:30}));
   assert.deepEqual(await now_('authenticated',OWNER),{region:null,fresh:false,days:[]});
   await pool.query("insert into public.app_note_folders(id,workspace_id,name,table_view) values ('d0000000-0000-4000-8000-000000000001',$1,'가상 옷장',$2)",[WS_A,{life:'wardrobe',wardrobe:{on:true,region:'59,127 서울 마포구'}}]);
   const got=await now_('authenticated',OWNER);assert.equal(got.region,'59,127 서울 마포구');assert.equal(got.fresh,true);assert.deepEqual(got.days.map(d=>d.day),[at(0),at(1)]);assert.deepEqual([got.days[0].tmax,got.days[0].wet,got.days[0].feel],[4,'',null]);
   await pool.query("update public.app_weather_days set fetched_at=now()-interval '1 day' where grid='59,127'");assert.equal((await now_('authenticated',OWNER)).fresh,false);
   assert.deepEqual(await now_('authenticated',STRANGER),{region:null,fresh:false,days:[]});
   for(const role of ['anon','service_role'])await assert.rejects(now_(role,OWNER),{code:'42501'});
   for(const role of ['anon','authenticated'])for(const q of ['select * from public.app_weather_days','delete from public.app_weather_days'])await assert.rejects(as(role,OWNER,c=>c.query(q)),{code:'42501'});
   for(const bad of [{grid:'x'},{tmin:99},{sky:'<b>'},{ptype:'우박'},{source:'other'},{pop:101}])await assert.rejects(put(row('59,127',3,bad)),{code:'23514'});
   await pool.query('delete from public.app_weather_days');await pool.query('delete from public.app_note_folders');
  });
  await t.test('되돌리면 처음 그대로이고 다시 적용된다',async()=>{
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

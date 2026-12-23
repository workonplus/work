// Fresh local PostgreSQL only. No Supabase, pg_cron or production credentials. All data synthetic.
// 요청 #5020 쓰던 글 서버 임시 저장 DB(20261223190000_input_drafts, 설계 docs/design/input-resume.md 3절):
// - 승인형 workflow plan·dry-run·apply 통과, dry-run은 아무것도 남기지 않음, 되돌리기 = snapshot 그대로, 다시 적용 가능(쓰던 글이 있으면 멈춤).
// - 비로그인·남·service_role·위임 열쇠 거절, 표 직접 접근 없음.
// - 새 글 창끼리 서로 덮지 않음, 고치던 기록은 하나만, 늦은 저장이 덮거나 지운 초안을 되살리지 않음, 이어받기.
// - 크기·줄 수 상한, 7일 정리(정리와 저장·이어받기가 같은 순간에 겹쳐도 답이 사실과 같음, 이어받으면 7일을 다시 셈), 작업공간 삭제 때 정리, 서버 오류 기록에 글이 남지 않음.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261223190000',stem=version+'_input_drafts',JOB='web2_input_drafts_expire';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// 시험 PostgreSQL에는 pg_cron이 없다 → 같은 이름·같은 모양의 가짜 cron 스키마. auth.jwt()도 운영과 같은 모양으로.
const extra=`
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
  select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
 revoke all on function private.app_my_owner_workspaces() from public;
 grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
 create schema cron;
 create table cron.job(jobid bigserial primary key,schedule text not null,command text not null,active boolean default true,jobname text unique);
 create function cron.schedule(job_name text,schedule text,command text) returns bigint language sql as
  $f$ insert into cron.job(jobname,schedule,command) values(job_name,schedule,command) returning jobid $f$;
 create function cron.unschedule(job_name text) returns boolean language plpgsql as
  $f$ begin delete from cron.job where jobname=job_name; if not found then raise exception 'no job'; end if; return true; end $f$;
 select cron.schedule('web2_feed_tick','* * * * *','select 1');
 alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
 alter default privileges in schema private grant execute on functions to anon,authenticated,service_role;`;
const NOBODY='20000000-0000-4000-8000-00000000000f',V1='2026-12-23T01:02:03.123456+00:00',V2='2026-12-23T02:00:00.5+00:00';

test('input drafts db: plan, dry-run, apply, owner only, windows never overwrite each other, late saves, limits, expiry, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'input-drafts-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),logs=[];
 // 실패한 문장 자체는 찍지 않되 오류의 DETAIL은 찍히는 기본 설정으로 본다.
 const cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:m=>logs.push(String(m)),onError:m=>logs.push(String(m))});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false,options:'-c cron.timezone=GMT'}));
  await pool.query(fixture);await pool.query(extra);
  const [precheck,postcheck,snapshot,rollbackSQL,migration]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),read('supabase/migrations/'+stem+'.sql')]);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,sql,args,claims={}){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[sub||'',JSON.stringify({sub,...claims})]);await c.query('set local role '+role);const r=await c.query(sql,args);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const call=(sql,args,{who=OWNER,role='authenticated',claims}={})=>as(role,who,'select '+sql+' r',args,claims).then(r=>r[0].r);
  const save=(id,seq,body,{kind='note',target=null,base=null,...o}={})=>call('public.app_input_draft_save($1,$2,$3,$4,$5,$6::jsonb)',[id,seq,kind,target,base,body==null?null:JSON.stringify(body)],o);
  const drop=(id,o)=>call('public.app_input_draft_drop($1)',[id],o),take=(id,to,o)=>call('public.app_input_draft_take($1,$2)',[id,to],o),list=o=>call('public.app_input_draft_list()',[],o);
  const row=async id=>(await pool.query('select * from public.app_input_drafts where id=$1',[id])).rows[0];
  const live=async()=>(await pool.query('select count(*)::int n from public.app_input_drafts where body is not null')).rows[0].n;
  const clear=()=>pool.query('delete from public.app_input_drafts');
  const bad=(p,message,code)=>assert.rejects(p,e=>{assert.equal(e.message,message);assert.equal(e.code,code);assert.equal(e.detail,undefined);return true;});
  const before=(await pool.query(snapshot)).rows;

  await t.test('plan: expanded rules, four definer functions, no wider role',()=>{
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version,runId:'1',root});
    assert.ok(plan&&!plan.rejected,JSON.stringify(plan).slice(0,400));assert.equal(plan.rules,'expanded');assert.equal(plan.review.definer.length,4);}
   assert.doesNotMatch(migration.replace(/--[^\n]*/g,''),/\brtw_|\bto\s+(anon|public|service_role)\b|disable row level/i);
  });
  await t.test('precheck yes; dry-run leaves nothing; apply passes; second apply refused',async()=>{
   for(const r of (await pool.query(precheck)).rows)if(!['recent migrations','other cron jobs hash'].includes(r.item))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of (await pool.query(postcheck)).rows)if(r.item!=='other cron jobs hash')assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });

  await t.test('비로그인·service_role·작업공간 없는 사람·위임 열쇠는 거절, 표는 누구도 직접 못 봄',async()=>{
   const id=randomUUID();assert.equal(await save(id,1,{t:'내 글'}),'saved');
   for(const role of ['anon','service_role'])for(const f of [()=>save(randomUUID(),1,{t:1},{role}),()=>drop(id,{role}),()=>take(id,randomUUID(),{role}),()=>list({role})])await assert.rejects(f(),{code:'42501'});
   for(const o of [{who:NOBODY},{who:null},{claims:{client_id:'ai-client'}}])for(const f of [()=>save(randomUUID(),1,{t:1},o),()=>drop(id,o),()=>take(id,randomUUID(),o),()=>list(o)])await bad(f(),'DRAFT_REFUSED','42501');
   for(const role of ['anon','authenticated','service_role'])for(const sql of ['select * from public.app_input_drafts','delete from public.app_input_drafts','update public.app_input_drafts set seq=9','insert into public.app_input_drafts(workspace_id,id) values (gen_random_uuid(),gen_random_uuid())'])
    await assert.rejects(as(role,OWNER,sql),{code:'42501'},role+' '+sql);
   await assert.rejects(as('authenticated',OWNER,'select private.app_input_draft_ws()'),{code:'42501'});
   // 남은 내 열쇠를 알아도 못 보고, 못 고치고, 못 지운다(자기 작업공간에만 남음).
   const o={who:STRANGER};assert.deepEqual((await list(o)).rows,[]);assert.deepEqual(await take(id,randomUUID(),o),{result:'gone'});
   assert.equal(await drop(id,o),'dropped');assert.equal(await save(id,99,{t:'남의 글'},o),'closed');
   const mine=(await pool.query('select workspace_id,body from public.app_input_drafts where id=$1 and body is not null',[id])).rows;
   assert.deepEqual(mine,[{workspace_id:WS_A,body:{t:'내 글'}}]);await clear();
  });
  await t.test('새 글 창 둘(두 기기·두 탭)은 동시에 저장해도 서로 덮지 않는다',async()=>{
   const [a,b]=[randomUUID(),randomUUID()];
   assert.deepEqual(await Promise.all([save(a,1,{t:'PC 글',label:'가상 회의'}),save(b,1,{t:'폰 글'})]),['saved','saved']);
   assert.equal(await save(a,2,{t:'PC 글 더',label:'가상 회의'}),'saved');
   assert.deepEqual((await row(a)).body.t,'PC 글 더');assert.deepEqual((await row(b)).body.t,'폰 글');
   const l=await list();assert.deepEqual(l.rows.map(r=>[r.id,r.kind,r.target,r.label]),[[a,'note',null,'가상 회의'],[b,'note',null,null]]);
   assert.ok(l.now>=l.rows[0].updated_at);assert.doesNotMatch(JSON.stringify(l),/글/,'목록에 본문 없음');await clear();
  });
  await t.test('고치던 기록은 살아 있는 초안 하나: 다른 창이 덮지 못하고, 버린 뒤에는 저장된다',async()=>{
   const [a,b]=[randomUUID(),randomUUID()],o={target:'rec-1',base:V1};
   const both=await Promise.all([save(a,1,{t:'a'},o),save(b,1,{t:'b'},o)]);assert.deepEqual([...both].sort(),['other','saved']);
   const [won,lost]=both[0]==='saved'?[a,b]:[b,a];assert.equal(await row(lost),undefined);
   const r=(await list()).rows;assert.deepEqual([r.length,r[0].id,r[0].target,r[0].base],[1,won,'rec-1',V1],'판은 받은 글자 그대로');
   assert.equal(await save(randomUUID(),1,{t:'c'},{...o,kind:'report'}),'saved','종류가 다르면 다른 기록');
   assert.equal(await save(randomUUID(),1,{t:'d'},{...o,who:STRANGER}),'saved','남의 작업공간과 무관');
   assert.equal(await drop(won),'dropped');assert.equal(await save(lost,2,{t:'lost'},o),'saved');
   assert.equal(await save(lost,3,{t:'lost'},{target:'rec-1',base:V2}),'saved');assert.equal((await row(lost)).base,V2);
   await assert.rejects(pool.query(`insert into public.app_input_drafts(workspace_id,id,kind,target,base,body) values ($1,$2,'note','rec-1','v','{}')`,[WS_A,randomUUID()]),{code:'23505'});
   await clear();
  });
  await t.test('늦게 닿은 옛 저장은 새 초안을 덮지 않는다(같은 글로 되돌아온 뒤에도)',async()=>{
   const id=randomUUID();await save(id,1,{t:'A'});assert.equal(await save(id,3,{t:'A'}),'saved');
   assert.equal(await save(id,2,{t:'B'}),'stale');assert.equal(await save(id,3,{t:'B'}),'stale');
   const r=await row(id);assert.deepEqual([r.body.t,r.seq],['A','3']);
   const out=randomUUID(),order=[5,1,4,2,3];await Promise.all(order.map(n=>save(out,n,{n})));assert.deepEqual((await row(out)).body,{n:5});await clear();
  });
  await t.test('지운 초안은 되살아나지 않는다(지우기가 먼저 닿아도), 글은 바로 비워진다',async()=>{
   const [a,b]=[randomUUID(),randomUUID()],o={target:'rec-2',base:V1};
   await save(a,1,{t:'지울 글'},o);assert.equal(await drop(a),'dropped');
   const r=await row(a);assert.deepEqual([r.body,r.kind,r.target,r.base,r.seq],[null,null,null,null,'0']);
   assert.equal(await save(a,9,{t:'늦은 글'},o),'closed');assert.equal(await drop(a),'dropped');
   assert.equal(await drop(b),'dropped');assert.equal(await save(b,1,{t:'첫 저장이 늦음'}),'closed');
   assert.equal(await live(),0);assert.deepEqual((await list()).rows,[]);await clear();
  });
  await t.test('이어받기: 새 열쇠로 옮기고 옛 창은 못 덮음, 답을 못 받아 다시 불러도 같은 글, 두 번째 사람은 gone',async()=>{
   const [old,next,third]=[randomUUID(),randomUUID(),randomUUID()],o={target:'rec-3',base:V1};
   await save(old,7,{t:'쓰던 글'},o);
   const got=await take(old,next);assert.deepEqual({...got,updated_at:0},{result:'taken',kind:'note',target:'rec-3',base:V1,updated_at:0,body:{t:'쓰던 글'}});
   assert.deepEqual(await take(old,next),got);assert.deepEqual(await take(old,third),{result:'gone'});
   assert.equal(await save(old,8,{t:'옛 창 글'},o),'closed');assert.equal(await save(next,1,{t:'이어 쓴 글'},o),'saved');
   assert.deepEqual((await row(next)).body,{t:'이어 쓴 글'});assert.equal(await live(),1);
   await drop(next);assert.deepEqual(await take(old,next),{result:'gone'});
   const x=randomUUID();await save(x,1,{t:1});await bad(take(x,next),'DRAFT_BAD_INPUT','22023');await bad(take(x,x),'DRAFT_BAD_INPUT','22023');
   const race=await Promise.all([take(x,randomUUID()),take(x,randomUUID())]);assert.deepEqual(race.map(r=>r.result).sort(),['gone','taken'],'두 기기가 함께 눌러도 한쪽만');
   await clear();
  });
  await t.test('잘못된 값은 거절, 크기·줄 수 상한은 답으로 알리고 앞 저장은 그대로',async()=>{
   const id=randomUUID(),B=['DRAFT_BAD_INPUT','22023'];
   // 잘 눌리지 않는 한글(글자마다 다름): 색인 한도에 걸리던 모양.
   const longHangul=n=>Array.from({length:n},()=>String.fromCharCode(0xAC00+randomBytes(2).readUInt16BE()%11172)).join('');
   for(const p of [()=>save(null,1,{}),()=>save(id,0,{}),()=>save(id,null,{}),()=>save(id,1,null),()=>save(id,1,[1]),()=>save(id,1,'글'),()=>save(id,1,{},{kind:'telegram'}),()=>save(id,1,{},{kind:null}),
    ()=>save(id,1,{},{target:'x'}),()=>save(id,1,{},{base:'v'}),()=>save(id,1,{},{target:'',base:'v'}),()=>save(id,1,{},{target:'x'.repeat(1025),base:'v'}),()=>save(id,1,{},{target:'가'.repeat(342),base:'v'}),()=>save(id,1,{},{target:longHangul(1000),base:'v'}),()=>save(id,1,{},{target:'a\nb',base:'v'}),()=>save(id,1,{},{target:'x',base:'v'.repeat(201)}),()=>drop(null)])await bad(p(),...B);
   for(const kind of ['report','update','note','task','event','diary','org_record','project_record'])assert.equal(await save(randomUUID(),1,{},{kind}),'saved',kind);
   assert.equal(await save(randomUUID(),1,{},{target:'x'.repeat(1024),base:'v'}),'saved');assert.equal(await save(randomUUID(),1,{},{target:longHangul(341),base:'v'}),'saved','1,023바이트');
   await clear();
   // {"t": "…"} = 겉 9바이트 + 글.
   assert.equal(await save(id,1,{t:'a'.repeat(262144-9)}),'saved');assert.equal(await save(id,2,{t:'a'.repeat(262144-8)}),'too_big');
   assert.equal(await save(id,3,{t:'가'.repeat(90000)}),'too_big','글자 수가 아니라 바이트');assert.equal((await row(id)).seq,'1');
   await bad(save(id,4,{},{kind:'task'}),...B);
   await clear();
   const ids=Array.from({length:50},()=>randomUUID());for(const i of ids)assert.equal(await save(i,1,{t:1}),'saved');
   assert.equal(await save(id,1,{t:1}),'full');assert.equal(await save(ids[0],2,{t:2}),'saved','있던 창은 계속 저장');
   assert.equal(await save(id,1,{t:1},{who:STRANGER}),'saved');assert.equal(await live(),51);
   await drop(ids[1]);assert.equal(await save(id,1,{t:1}),'saved');await clear();
   // 지운 표시는 최근 500개만.
   await pool.query(`insert into public.app_input_drafts(workspace_id,id,updated_at) select $1,gen_random_uuid(),now()-interval '1 day' from generate_series(1,505)`,[WS_A]);
   await drop(id);assert.equal((await pool.query('select count(*)::int n from public.app_input_drafts')).rows[0].n,500);assert.ok(await row(id));await clear();
  });
  await t.test('7일 정리: 예약 명령은 날짜로만, 정리 전이라도 목록에서 빠지고 자리를 막지 않음',async()=>{
   const [oldDraft,oldMark,fresh]=[randomUUID(),randomUUID(),randomUUID()],o={target:'rec-4',base:V1};
   await save(oldDraft,1,{t:1},o);await drop(oldMark);await save(fresh,1,{t:1});
   const age=()=>pool.query(`update public.app_input_drafts set updated_at=now()-interval '7 days 1 minute' where id=any($1)`,[[oldDraft,oldMark]]);
   await pool.query(`update public.app_input_drafts set updated_at=now()-interval '6 days 23 hours' where id=$1`,[fresh]);await age();
   assert.deepEqual((await list()).rows.map(r=>r.id),[fresh]);
   const {command}=(await pool.query('select command from cron.job where jobname=$1',[JOB])).rows[0];assert.doesNotMatch(command,/body|kind|target/);
   await pool.query(command);assert.deepEqual((await pool.query('select id from public.app_input_drafts')).rows,[{id:fresh}]);
   await save(oldDraft,1,{t:1},o);await age();assert.equal(await save(randomUUID(),1,{t:2},o),'saved','기한 지난 내 초안은 새 저장을 막지 않는다');
   await clear();
   // 오래 열어 둔 창: 정리된 뒤 다시 쓰면 새로 저장된다.
   await save(fresh,1,{t:1});await pool.query(command);await clear();assert.equal(await save(fresh,2,{t:2}),'saved');await clear();
  });
  await t.test('하루 정리와 같은 순간에 겹쳐도 saved·taken이면 글이 있다',async()=>{
   const {command}=(await pool.query('select command from cron.job where jobname=$1',[JOB])).rows[0];
   const age=id=>pool.query(`update public.app_input_drafts set updated_at=now()-interval '7 days 1 minute' where id=$1`,[id]);
   const waiting=async()=>{for(let i=0;i<200;i++){if((await pool.query("select count(*)::int n from pg_stat_activity where wait_event_type='Lock' and datname=current_database()")).rows[0].n)return;await new Promise(r=>setTimeout(r,10));}assert.fail('기다리는 문장이 없다');};
   // 정리가 줄을 지우고 아직 끝나지 않은 사이에 fn이 들어온다.
   const duringSweep=async fn=>{const c=await pool.connect();try{await c.query('begin');await c.query(command);const p=fn();p.catch(()=>{});await waiting();await c.query('commit');return await p;}finally{await c.query('rollback');c.release();}};
   const a=randomUUID(),o={target:'rec-5',base:V1};await save(a,1,{t:'옛'},o);await age(a);
   assert.equal(await duringSweep(()=>save(a,2,{t:'새'},o)),'saved');assert.deepEqual([(await row(a))?.body,(await row(a))?.seq],[{t:'새'},'2']);
   await save(a,3,{t:'그대로'},o);await age(a);assert.equal(await duringSweep(()=>save(a,4,{t:'그대로'},o)),'saved','글이 같아도');assert.deepEqual((await row(a))?.body,{t:'그대로'});
   await age(a);assert.deepEqual(await duringSweep(()=>take(a,randomUUID())),{result:'gone'});assert.equal(await live(),0);
   // 이어받은 뒤 답을 못 받아 다시 부르는 때도 같다.
   const [b,b2]=[randomUUID(),randomUUID()];await save(b,1,{t:1});await take(b,b2);await age(b2);assert.deepEqual(await duringSweep(()=>take(b,b2)),{result:'gone'});
   // 반대로 저장이 먼저면 정리가 새 날짜를 보고 남긴다.
   const d=randomUUID();await save(d,1,{t:1});await age(d);
   const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await c.query("select public.app_input_draft_save($1,2,'note',null,null,'{\"t\":2}')",[d]);
    const sweep=pool.query(command);await waiting();await c.query('commit');await sweep;}finally{await c.query('rollback');c.release();}
   assert.deepEqual((await row(d))?.body,{t:2});await clear();
  });
  await t.test('이어받으면 7일을 다시 센다(곧바로 정리돼 사라지지 않음)',async()=>{
   const {command}=(await pool.query('select command from cron.job where jobname=$1',[JOB])).rows[0],[old,next]=[randomUUID(),randomUUID()];
   await save(old,1,{t:'오래된 글'});await pool.query(`update public.app_input_drafts set updated_at=now()-interval '6 days 23 hours 59 minutes'`);
   const got=await take(old,next);assert.ok(Date.now()-Date.parse(got.updated_at)<60000,got.updated_at);
   await pool.query(command.replace('7 days','6 days'));assert.deepEqual((await row(next))?.body,{t:'오래된 글'});await clear();
  });
  await t.test('작업공간이 지워지면(탈퇴) 초안도 함께 사라진다',async()=>{
   const ws='91000000-0000-4000-8000-000000000001';await pool.query('insert into public.app_workspaces(id) values ($1)',[ws]);
   await pool.query('insert into public.app_workspace_members values ($1,$2,$3)',[ws,NOBODY,'owner']);
   assert.equal(await save(randomUUID(),1,{t:1},{who:NOBODY}),'saved');
   await pool.query('delete from public.app_workspace_members where workspace_id=$1',[ws]);await pool.query('delete from public.app_workspaces where id=$1',[ws]);
   assert.equal(await live(),0);
  });
  await t.test('서버 오류 기록에 쓰던 글이 남지 않는다',async()=>{
   const secret='zz-draft-text-zz',id=randomUUID();
   await save(id,1,{t:secret});for(const p of [()=>save(id,2,{t:secret},{kind:'task'}),()=>save(randomUUID(),1,[secret]),()=>save(randomUUID(),1,{t:secret},{target:'x'}),()=>save(id,3,{t:secret},{who:NOBODY})])await assert.rejects(p());
   assert.equal(await save(id,4,{t:secret.repeat(30000)}),'too_big');
   await new Promise(r=>setTimeout(r,300));const text=logs.join('\n');
   assert.match(text,/DRAFT_BAD_INPUT/,'오류 기록을 실제로 읽고 있다');assert.doesNotMatch(text,/zz-draft-text-zz/);await clear();
  });
  await t.test('되돌리기: 쓰던 글이 있으면 멈춤, 지운 표시만 있으면 snapshot 그대로, 다시 적용',async()=>{
   const id=randomUUID();await save(id,1,{t:1});
   const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/ROLLBACK_BLOCKED: live drafts exist/);await c.query('rollback');}finally{c.release();}
   assert.equal(await live(),1);assert.equal((await pool.query('select count(*)::int n from cron.job where jobname=$1',[JOB])).rows[0].n,1);
   await drop(id);await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   for(const r of (await pool.query(postcheck)).rows)if(r.item!=='other cron jobs hash')assert.equal(r.value,'아니오',r.item);
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);assert.equal(await save(id,1,{t:1}),'saved');
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});

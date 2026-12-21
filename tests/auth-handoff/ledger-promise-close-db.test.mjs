// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up names).
// 요청 4905번(2026-12-21 사용자 결정): 잊지 말기 '지난 약속' 줄 [지킴]·[됐어]는 새 DB 함수·권한 없이 기존 길(로그인 토큰 PATCH)로 상태 칸 하나만 바꾼다.
// 이 시험은 그 기존 경계를 실제 PostgreSQL로 지킨다 — 앱이 보내는 것과 같은 조건(id·workspace_id·kind=commitment·commitment_status=지금 값)의 update:
// - 주인: 기다림 → 지킴·됐어 1줄, 되돌리기(지킴·됐어 → 기다림) 1줄, 제목·요지·확인일·상대는 그대로, 바꾸기 전 값이 감사 기록에 남음.
// - 기다림이 아닌 약속(그사이 바뀜)은 0줄(덮어쓰지 않음). 남의 작업공간 약속은 0줄(RLS)·남의 작업공간 id를 넣어도 0줄. 비로그인은 권한 오류.
// - authenticated는 다른 칸 일부만 고칠 수 있고(칸별 권한), 지우기는 RLS로 남의 것 0줄.
// 정책 모양은 운영 기준(20261220070000_rls_owner_once_main.sql의 ledger_records_owner_all)으로 다시 만든다.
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
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const PREFIX={event:'EVT',change:'CHG',decision:'DEC',evidence:'EVD',commitment:'COM',source:'SRC',organization:'ORG',topic:'TOP'};

test('지난 약속 [지킴]·[됐어]: 주인만, 기다림인 것만, 상태 칸 하나, 감사 기록, 되돌리기',{timeout:120000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ledger-close-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query(await read('supabase/migrations/20261021082000_ledger_schema.sql'));
  // 운영 정책 모양(20261219060000의 주인 작업공간 함수 + 20261220070000의 ledger_records_owner_all).
  const once=await read('supabase/migrations/20261219060000_rls_owner_once.sql');
  const fn=once.match(/create function private\.app_my_owner_workspaces\(\)[\s\S]*?\n\$\$;\n/);assert.ok(fn,'owner workspaces fn');
  await pool.query(fn[0]+'revoke all on function private.app_my_owner_workspaces() from public, anon; grant execute on function private.app_my_owner_workspaces() to authenticated;');
  const main=await read('supabase/migrations/20261220070000_rls_owner_once_main.sql');
  const pol=main.match(/drop policy ledger_records_owner_all on public\.app_ledger_records;\ncreate policy ledger_records_owner_all[\s\S]*?;\n/);assert.ok(pol,'policy');
  await pool.query(pol[0]);

  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),anon=fn=>as('anon','',fn);
  for(const [ws,who] of [[WS_A,owner],[WS_B,stranger]])
   await who(c=>c.query(`insert into public.app_ledger_id_counters(workspace_id,scope,prefix) select $1,k,v from jsonb_each_text($2::jsonb) e(k,v)`,[ws,JSON.stringify(PREFIX)]));
  const add=(who,ws,title,status='waiting')=>who(c=>c.query(`insert into public.app_ledger_records(workspace_id,kind,title,summary,counterparty,commitment_status,follow_up_on) values($1,'commitment',$2,'가상 요지','가상회사',$3,'2026-10-03') returning id`,[ws,title,status])).then(r=>r.rows[0].id);
  const a1=await add(owner,WS_A,'가상 약속 1'),a2=await add(owner,WS_A,'가상 약속 2'),a3=await add(owner,WS_A,'가상 약속 3','fulfilled');
  const b1=await add(stranger,WS_B,'남의 가상 약속');
  // 앱(forget-promise-model.mjs movePromise)이 보내는 PATCH와 같은 조건.
  const move=(who,ws,id,from,to)=>who(c=>c.query(`update public.app_ledger_records set commitment_status=$4 where id=$1 and workspace_id=$2 and kind='commitment' and commitment_status=$3 returning id`,[id,ws,from,to])).then(r=>r.rowCount);
  const row=async id=>(await pool.query('select title,summary,counterparty,commitment_status,follow_up_on::text f,validity from public.app_ledger_records where id=$1',[id])).rows[0];

  await t.test('주인: 기다림 → 지킴 1줄, 다른 칸은 그대로, 감사 기록에 바꾸기 전 값',async()=>{
   const before=await row(a1);
   assert.equal(await move(owner,WS_A,a1,'waiting','fulfilled'),1);
   const after=await row(a1);
   assert.equal(after.commitment_status,'fulfilled');
   for(const k of ['title','summary','counterparty','f','validity'])assert.equal(after[k],before[k],k);
   const audit=(await pool.query(`select event,target_table,detail from public.app_ledger_audit where target_id=$1 order by created_at desc limit 1`,[a1])).rows[0];
   assert.equal(audit.event,'row_update');assert.equal(audit.target_table,'records');
   assert.equal(audit.detail.before.commitment_status,'waiting');
   assert.deepEqual(Object.keys(audit.detail.before).sort(),['commitment_status']);
  });
  await t.test('주인: 되돌리기 = 내가 바꾼 상태인 것만 기다림으로, 두 번째는 0줄',async()=>{
   assert.equal(await move(owner,WS_A,a1,'cancelled','waiting'),0);
   assert.equal(await move(owner,WS_A,a1,'fulfilled','waiting'),1);
   assert.equal((await row(a1)).commitment_status,'waiting');
   assert.equal(await move(owner,WS_A,a1,'fulfilled','waiting'),0);
  });
  await t.test('주인: 기다림 → 됐어(cancelled) 1줄',async()=>{
   assert.equal(await move(owner,WS_A,a2,'waiting','cancelled'),1);
   assert.equal((await row(a2)).commitment_status,'cancelled');
  });
  await t.test('기다림이 아닌 약속은 0줄(그사이 바뀐 것을 덮어쓰지 않음)',async()=>{
   assert.equal(await move(owner,WS_A,a3,'waiting','cancelled'),0);
   assert.equal((await row(a3)).commitment_status,'fulfilled');
  });
  await t.test('남의 작업공간: 남의 약속은 0줄, 남의 작업공간 id를 넣어도 0줄, 남이 내 약속도 0줄',async()=>{
   assert.equal(await move(owner,WS_B,b1,'waiting','fulfilled'),0);
   assert.equal(await move(owner,WS_A,b1,'waiting','fulfilled'),0);
   assert.equal((await row(b1)).commitment_status,'waiting');
   assert.equal(await move(stranger,WS_A,a3,'fulfilled','waiting'),0);
   assert.equal(await move(stranger,WS_B,a3,'fulfilled','waiting'),0);
   assert.equal((await row(a3)).commitment_status,'fulfilled');
   // 다른 작업공간으로 옮기기도 막힘(칸별 권한에 workspace_id 고치기 없음).
   await assert.rejects(owner(c=>c.query(`update public.app_ledger_records set workspace_id=$2 where id=$1`,[a3,WS_B])),/permission denied/);
  });
  await t.test('비로그인은 권한 오류, 지우기는 남의 것 0줄',async()=>{
   await assert.rejects(anon(c=>c.query(`update public.app_ledger_records set commitment_status='fulfilled' where id=$1`,[b1])),/permission denied/);
   assert.equal(await stranger(c=>c.query('delete from public.app_ledger_records where id=$1',[a3])).then(r=>r.rowCount),0);
  });
  await t.test('정해진 값 밖의 상태는 DB가 거절',async()=>{
   await assert.rejects(move(owner,WS_A,a2,'cancelled','gone'),/check/i);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

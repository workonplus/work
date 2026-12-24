// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #4954 나가는 데이터 09 DB(20261227010000_meeting_transcript_head, 설계 docs/design/egress/09-body-with-list.md 가-3):
// - 계산 칸 값 = 결과 글 앞 6,000자(짧으면 그대로, 없으면 null). PostgREST가 고르는 모양("표"."함수")으로 읽힌다.
// - 남의 작업공간·휴지통 줄 0줄, anon·service_role 실행 거절, 표 권한·정책 그대로, 적용 → 두 번째 적용 거절 → 되돌리기 → 다시 적용.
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
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261227010000',stem=version+'_meeting_transcript_head';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const id=n=>`a0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
// 운영 모양을 흉내 낸 표: 주인 정책 + 휴지통 숨김 정책(restrictive), 표 단위 select.
const tables=`
 drop table public.app_meetings cascade;
 create table public.app_meetings(id uuid primary key,workspace_id uuid not null,title text,meeting_at timestamptz,transcript_text text,transcript_doc jsonb,created_by uuid,updated_at timestamptz default now(),deleted_at timestamptz);
 alter table public.app_meetings enable row level security;
 revoke all on public.app_meetings from public,anon,service_role,authenticated;grant select on public.app_meetings to authenticated;
 create policy own on public.app_meetings for all to authenticated using (private.app_is_workspace_owner(workspace_id));
 create policy hid on public.app_meetings as restrictive for all to authenticated using (deleted_at is null);`;
const LONG='가나다라마'.repeat(1400); // 7,000자

test('meeting transcript head db: value, owners and trash, roles, plan, dry-run, apply, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'meeting-head-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  // 운영과 같은 함수 기본 권한(새 public 함수에 API 역할 실행권이 딸려 옴)에서도 회수되는지 본다.
  await pool.query('alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;');
  await pool.query(tables);
  await pool.query('insert into public.app_meetings(id,workspace_id,transcript_text,deleted_at) values($1,$6,$7,null),($2,$6,$8,null),($3,$6,null,null),($4,$9,$10,null),($5,$6,$11,now())',
   [id(1),id(2),id(3),id(4),id(5),WS_A,LONG,'짧은 글\n둘째 줄',WS_B,'남의 글','휴지통 글']);
  const [precheck,postcheck,snapshot,rollbackSQL,migration]=await Promise.all([...['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')),read('supabase/migrations/'+stem+'.sql')]);
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  // PostgREST가 계산 칸을 고르는 모양 그대로("표"."함수").
  const heads=(who=OWNER,role='authenticated')=>as(role,who,c=>c.query('select "public"."app_meetings"."id" k,"public"."app_meetings"."app_meetings_transcript_head" h from "public"."app_meetings" order by 1')).then(r=>new Map(r.rows.map(x=>[x.k,x.h])));
  const before=(await pool.query(snapshot)).rows;

  await t.test('plan: 확장 규칙 통과, DEFINER 없음, 회수가 먼저',()=>{
   for(const mode of ['dry-run','apply']){const plan=prepareMigration({mode,version,runId:'1',root});assert.ok(plan&&!plan.rejected,JSON.stringify(plan).slice(0,400));assert.equal(plan.rules,'expanded');assert.deepEqual(plan.review.definer,[]);}
   const code=migration.replace(/--[^\n]*/g,'');
   assert.doesNotMatch(code,/\brtw_|\bto\s+(anon|public|service_role)\b|security definer/i);
   assert.ok(code.lastIndexOf('revoke all on function')<code.indexOf('grant execute on function'));
  });
  await t.test('precheck 예, dry-run은 아무것도 남기지 않음, 적용, 두 번째 적용 거절',async()=>{
   const pre=(await pool.query(precheck)).rows;
   for(const r of pre)if(!/hash|recent/.test(r.item))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   const old=Object.fromEntries(pre.map(r=>[r.item,r.value]));
   for(const r of (await pool.query(postcheck)).rows)assert.equal(r.value,/hash/.test(r.item)?old[r.item]:'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('값: 앞 6,000자, 짧은 글은 그대로, 글이 없으면 null. 휴지통 줄과 남의 줄은 없다',async()=>{
   const mine=await heads();
   assert.deepEqual([...mine.keys()],[id(1),id(2),id(3)]);
   assert.equal(mine.get(id(1)),LONG.slice(0,6000));assert.equal([...mine.get(id(1))].length,6000);
   assert.equal(mine.get(id(2)),'짧은 글\n둘째 줄');assert.equal(mine.get(id(3)),null);
   assert.deepEqual([...(await heads(STRANGER))],[[id(4),'남의 글']]);
   assert.equal((await heads('')).size,0,'로그인 없으면 0줄');
  });
  await t.test('권한: anon·service_role 실행 거절',async()=>{
   for(const role of ['anon','service_role'])await assert.rejects(as(role,OWNER,c=>c.query('select public.app_meetings_transcript_head(null::public.app_meetings)')),{code:'42501'});
  });
  await t.test('되돌리기 = 적용 전 그대로, 다시 적용 가능',async()=>{
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   await assert.rejects(heads(),{code:'42703'},'칸이 없는 서버의 거절(앱은 이때 전처럼 전문을 받는다)');
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);assert.equal((await heads()).size,3);
  });
 }finally{await closePool(pool);try{await cluster.stop();}catch{}}
});

// Fresh local PostgreSQL only. No Supabase, Edge or production credentials. All data synthetic.
// 옷장 스타일(20261229171000_news_topic_retention_style, 앞 20261208230000 판 위에 주제 매체 목록만 늘림, 승인형 workflow).
// - plan(확장 규칙)·사전 조건 멈춤·dry-run·apply·사후 확인, 적용 순간에는 한 줄도 지우지 않음. rollback 모드는 받지 않음(SQL Editor 전용).
// - 주제 묶음 매체 공용 기사는 받은 지 35일까지, 그 밖의 매체·매체 키 없는 기사는 72시간, 사람이 남긴 글(읽을 거리 줄·노트 메모)은 매체와 상관없이 남음.
// - service_role만 실행, p_limit 지킴, 되돌리기 뒤 이전 본문 그대로(해시)·다시 적용 가능.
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
import {OWNER,WS_A} from './basket4-fixture.mjs';
import {setupSteps} from './reading-one-store-fixture.mjs';
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261229171000',name='news_topic_retention_style',stem=version+'_'+name;
const OLD_HASH='af9fd0a90c73308849599084e986a09a'; // 앞 판(20261208230000)의 본문 해시
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const A=n=>'41000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0');

test('news topic retention: plan, guard, dry-run, apply, 35 day topic rule, 72 hour rest, kept human marks, service role only, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'news-topic-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  for(const sql of await setupSteps(read))await pool.query(sql);
  await pool.query(await read('supabase/migrations/20261122230000_reading_one_store.sql'));
  for(const v of ['20261207120000_news_topic_retention','20261208230000_news_topic_retention_more'])await pool.query(await read('supabase/migrations/'+v+'.sql')); // 앞 판이 먼저 적용돼 있어야 한다
  const q=(sql,p)=>pool.query(sql,p);

  // ---- 합성 기사(제목·내용은 가짜). 받은 시각은 지금(now)에서 거꾸로 센다.
  const art=(n,interval,key)=>q(`insert into public.app_news_articles(id,origin,lane,url,url_key,title,summary,state,created_at,source_key,lang)
    values ($1,'site','media',$2,$3,'합성','합성','ok',now()-$4::interval,$5,'ko')`,[A(n),'https://news.example.org/t/'+n,'news.example.org/t/'+n,interval,key]);
  await art(1,'40 days','news-esquire-kr');               // 새로 더한 주제 매체, 35일 넘음 → 지움
  await art(2,'34 days','news-esquire-kr');               // 새로 더한 주제 매체, 35일 안 → 남음(앞 판 목록에는 없어서 앞 판이면 72시간 뒤 지워짐)
  await art(3,'4 days','news-hani');                    // 그 밖의 매체, 72시간 넘음 → 지움
  await art(4,'2 days','news-hani');                    // 그 밖의 매체, 72시간 안 → 남음
  await art(5,'36 days','news-guardian-football');      // 주제, 읽을 거리 줄이 가리킴 → 남음
  await art(6,'36 days','news-simonwillison');          // 주제, 노트 메모 → 남음
  await art(7,'36 days','news-labortoday');             // 주제 아님, 오래됨 → 지움
  await art(8,'4 days',null);                           // 매체 키 없음, 72시간 넘음 → 지움
  await art(9,'35 days 1 hour','news-oneusefulthing');  // 주제, 35일 막 넘음 → 지움
  await art(10,'34 days 23 hours','news-oneusefulthing'); // 주제, 35일 막 안 → 남음
  await q(`insert into public.app_reading_items(workspace_id,url,title,origin,news_article_id) values ($1,'https://news.example.org/t/5','합성','news',$2)`,[WS_A,A(5)]);
  await q('insert into public.app_notes(workspace_id,raw_text,metadata) values ($1,$2,$3::jsonb)',[WS_A,'합성 메모',JSON.stringify({news_item_id:A(6)})]);

  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const values=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value]));
  const history=async()=>(await q('select count(*)::int n from supabase_migrations.schema_migrations where version=$1 and name=$2',[version,name])).rows[0].n;
  const hash=async()=>(await q("select md5(prosrc) h from pg_proc where oid='public.app_news_prune(timestamptz,integer)'::regprocedure")).rows[0].h;
  const ids=async()=>(await q('select url from public.app_news_articles order by url')).rows.map(r=>Number(r.url.split('/').pop())).sort((a,b)=>a-b);
  const prune=(limit=5000)=>as('service_role','',async c=>(await c.query('select public.app_news_prune(now(),$1) n',[limit])).rows[0].n);
  const before=(await q(snapshot)).rows;
  assert.equal(await hash(),OLD_HASH);

  await t.test('precheck before apply: all 예',async()=>{
   const pre=values(await readOnly(precheck));
   for(const [k,v] of Object.entries(pre))if(/^(예|아니오)$/.test(v))assert.equal(v,'예',k);
  });

  await t.test('guard stops when the prune function changed or a record is missing',async()=>{
   for(const change of [
    `create or replace function public.app_news_prune(p_now timestamptz, p_limit integer) returns integer language plpgsql security definer set search_path = '' as $f$ begin return 0; end $f$`,
    `delete from supabase_migrations.schema_migrations where version='20261208230000'`,
   ]){
    const c=await pool.connect();
    try{await c.query('begin');await c.query(change);
     await assert.rejects(c.query(migration.replace(/^begin;/,'').replace(/commit;\s*$/,'')),/NEWS_TOPIC_STYLE_PREREQUISITE_CHANGED/,change);}
    finally{await c.query('rollback');c.release();}
   }
   assert.equal(await history(),0);assert.equal(await hash(),OLD_HASH);
  });

  await t.test('dry-run and apply delete nothing; postcheck passes; second apply refused',async()=>{
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.equal(await history(),0);assert.deepEqual((await q(snapshot)).rows,before);
   const result=await run('apply','9992');assert.equal(result.ok,true,result.summary);
   assert.equal(await history(),1);assert.deepEqual(await ids(),[1,2,3,4,5,6,7,8,9,10],'적용 순간에는 줄을 지우지 않음');
   const post=values(await readOnly(postcheck));
   for(const [k,v] of Object.entries(post))if(/^(예|아니오)$/.test(v))assert.equal(v,'예',k);
   assert.equal((await run('apply','9993')).ok,false);
  });

  await t.test('only service_role runs it',async()=>{
   for(const role of ['authenticated','anon'])await assert.rejects(as(role,OWNER,c=>c.query('select public.app_news_prune(now(),10)')),{code:'42501'});
  });

  await t.test('prune: topic sources 35 days, the rest 72 hours, kept marks stay, limit respected',async()=>{
   assert.equal(await prune(1),1,'p_limit');
   assert.equal(await prune(),4,'나머지: 3·7·8과 주제 매체 둘 중 남은 것');
   assert.deepEqual(await ids(),[2,4,5,6,10]);
   assert.equal(await prune(),0,'두 번 불러도 같은 결과');
  });

  await t.test('rollback (SQL Editor): earlier function text and record restored, re-apply works',async()=>{
   await q(rollbackSQL);
   assert.equal(await history(),0);assert.equal(await hash(),OLD_HASH);
   assert.deepEqual((await q(snapshot)).rows,before);
   const again=await run('apply','9994');assert.equal(again.ok,true,again.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

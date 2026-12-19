// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// DBSIZE130C ①(20261220014500_outside_old_sentences_empty, 요청 #3646, SQL Editor 전용): 옛 사회운동 문장 표만 비움.
// - 공용 문장에 똑같은 줄이 없으면(글자 다름·차례 없음·공용 글 없음) 멈추고 아무것도 안 바뀜. 지도가 빠진 글은 같은 주소로 대조.
// - 비운 뒤: 다른 표·정책·권한 그대로, 수집기(service_role)는 새 글 문장을 계속 넣을 수 있음. 두 번째 적용은 멈춤.
// - 되돌리기: 공용 표에서 다시 채워 비우기 전과 똑같은 줄(그새 들어온 줄도 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {OWNER,WS_A,WS_B} from './basket4-fixture.mjs';
import {setupSteps} from './reading-one-store-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
const version='20261220014500',stem=version+'_outside_old_sentences_empty';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

test('old outside sentences empty: stops unless every row is in the shared table, only that table, refill rollback',{timeout:300000},async()=>{
 const {default:EmbeddedPostgres}=await import('embedded-postgres');
 const directory=await mkdtemp(join(tmpdir(),'old-sentences-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex');let pool;
 const cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 await cluster.initialise();await cluster.start();
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  for(const sql of await setupSteps(read))await pool.query(sql);
  const q=(sql,p)=>pool.query(sql,p);
  const url=n=>'https://union.example.org/s/'+n;
  // 공용 글 1·2·3. 글 1은 두 작업공간 옛 줄(같은 id 하나 + 다른 id 하나), 글 2는 지도가 빠진 옛 줄, 글 3은 옛 줄 없음.
  const art=async n=>(await q("insert into public.app_outside_articles(source_key,kind,lang,title,url,has_body) values('kctu','statement','ko','합성 성명',$1,true) returning id",[url(n)])).rows[0].id;
  const A=[await art(1),await art(2),await art(3)];
  const post=async(ws,n,id)=>(await q("insert into public.app_outside_posts(id,workspace_id,source_key,kind,lang,title,url,has_body) values(coalesce($3,gen_random_uuid()),$1,'kctu','statement','ko','합성 성명',$2,true) returning id",[ws,url(n),id||null])).rows[0].id;
  const PA1=await post(WS_A,1,A[0]),PB1=await post(WS_B,1),PA2=await post(WS_A,2);
  await q('insert into public.app_outside_id_map(old_id,workspace_id,article_id) values($1,$2,$3),($4,$5,$3)',[PA1,WS_A,A[0],PB1,WS_B]);
  for(const [a,c] of [[A[0],40],[A[1],3],[A[2],2]])await q("insert into public.app_outside_article_sentences(article_id,idx,text) select $1,g,'합성 문장 '||g from generate_series(0,$2::int-1) g",[a,c]);
  for(const [p,ws,c] of [[PA1,WS_A,40],[PB1,WS_B,40],[PA2,WS_A,3]])await q("insert into public.app_outside_sentences(post_id,workspace_id,idx,text) select $1,$2,g,'합성 문장 '||g from generate_series(0,$3::int-1) g",[p,ws,c]);
  await q('insert into public.app_outside_marks(post_id,workspace_id,starred_at) values($1,$2,now())',[PA1,WS_A]);

  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const run=async sql=>{const c=await pool.connect();try{return await c.query(sql);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');return (await c.query(sql)).rows;}finally{await c.query('rollback').catch(()=>{});c.release();}};
  const kv=async sql=>Object.fromEntries((await readOnly(sql)).map(r=>[r.item,r.value]));
  const rows=async()=>(await q('select post_id::text,workspace_id::text,lang,idx,text from public.app_outside_sentences order by post_id,idx')).rows;
  const others=async()=>(await q(`select (select count(*) from public.app_outside_posts)::int posts,(select count(*) from public.app_outside_articles)::int articles,
   (select count(*) from public.app_outside_article_sentences)::int shared,(select count(*) from public.app_outside_marks)::int marks,(select count(*) from public.app_outside_id_map)::int map`)).rows[0];
  for(const mode of ['apply','dry-run'])assert.throws(()=>prepareMigration({mode,version,runId:'1',root}),undefined,mode);
  assert.match(migration.trim(),/^begin;[\s\S]*commit;$/);
  const code=migration.replace(/--.*$/gm,'');
  assert.deepEqual(code.match(/^truncate .*$/gm),['truncate table public.app_outside_sentences;']);
  assert.doesNotMatch(code,/\b(drop|alter|grant|revoke|delete|update|cascade)\b|rtw_/i);
  for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(sql.replace(/--.*$/gm,'').replace(/'[^']*'/g,"''"),/\b(insert|update|delete|create|drop|alter|truncate|begin|commit)\b/i);
  assert.doesNotMatch(snapshot,/from public\./i);
  const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));

  const before=await rows(),rest=await others(),pre=await kv(precheck);
  assert.equal(before.length,83);
  assert.deepEqual([pre['new migration absent'],pre['shared tables recorded'],pre['no foreign key to table'],pre['rows without shared copy'],pre['old rows'],pre['shared rows']],['예','예','예','0','83','45']);

  // 멈춤: 공용 쪽에 ① 글자가 다른 줄 ② 빠진 차례 ③ 공용 글 자체가 없는 글. 매번 아무것도 안 바뀜.
  const stops=async(breakIt,fix)=>{await q(...breakIt);assert.notEqual((await kv(precheck))['rows without shared copy'],'0');await assert.rejects(run(migration),/OLD_SENTENCES_EMPTY_NOT_COPIED/);await q(...fix);assert.equal((await rows()).length,83);};
  await stops(["update public.app_outside_article_sentences set text='다른 글자' where article_id=$1 and idx=7",[A[0]]],["update public.app_outside_article_sentences set text='합성 문장 7' where article_id=$1 and idx=7",[A[0]]]);
  await stops(['delete from public.app_outside_article_sentences where article_id=$1 and idx=2',[A[1]]],["insert into public.app_outside_article_sentences values($1,2,'합성 문장 2')",[A[1]]]);
  const lone=await post(WS_B,9);
  await q("insert into public.app_outside_sentences(post_id,workspace_id,idx,text) values($1,$2,0,'합성')",[lone,WS_B]);
  await assert.rejects(run(migration),/OLD_SENTENCES_EMPTY_NOT_COPIED/);
  await q('delete from public.app_outside_posts where id=$1',[lone]);
  await q("update supabase_migrations.schema_migrations set version='x' where version='20261115150000'");
  await assert.rejects(run(migration),/OLD_SENTENCES_EMPTY_PREREQUISITE_CHANGED/);
  await q("update supabase_migrations.schema_migrations set version='20261115150000' where version='x'");
  assert.deepEqual(await rows(),before);

  await run(migration);
  const post1=await kv(postcheck);
  assert.deepEqual([post1['migration recorded'],post1['rls kept'],post1['old rows'],post1['shared rows'],post1['table MB']],['예','예','0','45','0']);
  assert.equal(post1['policies and grants hash'],pre['policies and grants hash']);
  assert.deepEqual(await others(),rest);
  await assert.rejects(run(migration),/OLD_SENTENCES_EMPTY_PREREQUISITE_CHANGED/);
  // 공용 찾기는 그대로(주인 로그인).
  const c=await pool.connect();
  try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await c.query('set local role authenticated');
   assert.ok((await c.query("select * from public.app_outside_search_shared('합성 문장 7',null,null,null,null,30,0)")).rows.length>=1);}
  finally{await c.query('rollback');c.release();}
  // 지금 배포된 수집기는 새 글 문장을 계속 넣을 수 있다. 되돌리면 그 줄은 그대로, 나머지는 비우기 전과 같다.
  const s=await pool.connect();
  try{await s.query('set role service_role');await s.query("insert into public.app_outside_sentences(post_id,workspace_id,lang,idx,text) values($1,$2,'ko',0,'합성 문장 0')",[PA2,WS_A]);}
  finally{await s.query('reset role');s.release();}
  await run(rollbackSQL);
  assert.deepEqual(await rows(),before);
  assert.equal((await kv(precheck))['new migration absent'],'예');
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

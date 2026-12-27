// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// DBSIZE130C ③(20261220060000_feed_old_tables_empty, 요청 #3646, SQL Editor 전용): 작업공간별 옛 뉴스·사회운동 표 비우기.
// - 빠진 것(글·본문·별표·숨김·읽음·자세히·반응)은 먼저 옮기고, 그래도 하나라도 공용 쪽에 없으면 전체 취소.
// - 사람이 공용 쪽에서 푼 보관·숨김은 되살리지 않는다. 남의 작업공간 것으로 옮기지 않는다.
// - 수집기가 아직 옛 표에 쓰는 중·모르는 외래 키·앞 단계 없음이면 멈춤. 사람이 남긴 옛 줄은 그대로, 정책·권한 그대로.
// - 되돌리기: 옛 번호 그대로 다시 채움(제목·본문·문장·별표·숨김), 외래 키 7개 되살림, 다시 적용 가능.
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
const version='20261220060000',stem=version+'_feed_old_tables_empty';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const A=n=>'41000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0'),I=n=>'44000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0');
const O=n=>'45000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0'),P=n=>'46000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0');
const T='2026-12-01T00:00:00Z',T2='2026-12-02T00:00:00Z';

test('old feed tables empty: carries what is missing, stops otherwise, keeps human rows, refill rollback',{timeout:300000},async t=>{
 const {default:EmbeddedPostgres}=await import('embedded-postgres');
 const directory=await mkdtemp(join(tmpdir(),'old-feed-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex');let pool;
 const cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 await cluster.initialise();await cluster.start();
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  for(const sql of await setupSteps(read))await pool.query(sql);
  await pool.query(await read('supabase/migrations/20261122230000_reading_one_store.sql'));
  const q=(sql,p)=>pool.query(sql,p),one=async(sql,p)=>(await q(sql,p)).rows[0];
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const run=async sql=>{const c=await pool.connect();try{return await c.query(sql);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');return (await c.query(sql)).rows;}finally{await c.query('rollback').catch(()=>{});c.release();}};
  const kv=async sql=>Object.fromEntries((await readOnly(sql)).map(r=>[r.item,r.value]));
  // 앞 단계(보충 함수)가 없으면 멈춤.
  await assert.rejects(run(migration),/FEED_OLD_EMPTY_PREREQUISITE_CHANGED/);
  await pool.query(await read('supabase/migrations/20261115160000_news_refs_sync.sql'));

  // ---- 합성 자료. 뉴스 n: 공용 A(n)·옛 I(n), 사회운동 n: 공용 O(n)·옛 P(n).
  const art=n=>q(`insert into public.app_news_articles(id,origin,lane,url,url_key,title,state,created_at,body,body_kind) values ($1,'site','media',$2,$3,$4,'ok',$5,'합성 본문','full')`,[A(n),'https://news.example.org/t/'+n,'news.example.org/t/'+n,n===7?null:'합성 기사 '+n,T]);
  const old=(n,ws,x={})=>q(`insert into public.app_news_items(id,workspace_id,lane,url,url_key,title,state,created_at,starred_at,hidden_at,body,body_kind) values ($1,$2,'media',$3,$4,$5,'ok',$6,$7,$8,'합성 본문','full')`,[x.id||I(n),ws,'https://news.example.org/t/'+n,'news.example.org/t/'+n,'합성 기사 '+n,T,x.star||null,x.hide||null]);
  const map=(id,ws,a)=>q('insert into public.app_news_id_map(old_id,workspace_id,article_id) values($1,$2,$3)',[id,ws,a]);
  const block='[{"t":"p","text":"합성"}]';
  for(const n of [1,2,3,4,5,6,7])await art(n);
  await old(1,WS_A,{star:T});await map(I(1),WS_A,A(1));                        // 별표가 옮겨지지 않음 → 읽을 거리 한 줄
  await old(2,WS_A,{star:T});await map(I(2),WS_A,A(2));                        // 사람이 공용에서 보관을 푼 글(표시만 남음) → 되살리지 않음
  await q('insert into public.app_news_marks(workspace_id,article_id,starred_at) values($1,$2,$3)',[WS_A,A(2),T]);
  await old(3,WS_A,{hide:T});await map(I(3),WS_A,A(3));                        // 숨김이 옮겨지지 않음
  await old(4,WS_A,{hide:T});await map(I(4),WS_A,A(4));                        // 공용에서 나중에 숨김을 푼 글 → 그대로
  await q('insert into public.app_news_marks(workspace_id,article_id,updated_at) values($1,$2,$3)',[WS_A,A(4),T2]);
  await old(5,WS_B);                                                          // 지도 없음(다른 작업공간)
  await old(6,WS_A);await map(I(6),WS_A,A(6));await old(7,WS_A);await map(I(7),WS_A,A(7)); // 7: 공용 제목 빈 줄
  await old(8,WS_A);                                                          // 공용 기사 자체가 없음
  await q(`insert into public.app_feed_bodies(workspace_id,news_item_id,blocks,state,chars) values ($1,$2,$4::jsonb,'ok',2),($1,$3,$4::jsonb,'ok',2)`,[WS_A,I(1),I(6),block]);
  await q('insert into public.app_feed_reads(workspace_id,news_item_id) values ($1,$2)',[WS_A,I(1)]);
  await q("insert into public.app_now_signals(workspace_id,news_item_id,action) values ($1,$2,'star')",[WS_A,I(1)]);
  await q("insert into public.app_now_details(workspace_id,news_item_id,summary) values ($1,$2,'합성 자세히')",[WS_A,I(6)]);
  await q(`insert into public.app_notes(workspace_id,raw_text,metadata) values ($1,'합성 메모',$2::jsonb)`,[WS_B,JSON.stringify({news_item_id:I(5)})]);
  const oart=n=>q("insert into public.app_outside_articles(id,source_key,kind,lang,title,url,has_body,fetched_at) values($1,'kctu','statement','ko','합성 성명',$2,true,$3)",[O(n),'https://union.example.org/s/'+n,T]);
  const opost=(n,ws)=>q("insert into public.app_outside_posts(id,workspace_id,source_key,kind,lang,title,url,has_body,fetched_at) values($1,$2,'kctu','statement','ko','합성 성명',$3,true,$4)",[P(n),ws,'https://union.example.org/s/'+n,T]);
  for(const n of [1,2,3])await oart(n);
  for(const n of [1,2,3,4])await opost(n,n===3?WS_B:WS_A);                      // 4: 공용 글 없음
  for(const n of [1,2])await q('insert into public.app_outside_id_map(old_id,workspace_id,article_id) values($1,$2,$3)',[P(n),WS_A,O(n)]);
  await q("insert into public.app_outside_article_sentences values($1,0,'합성 문장')",[O(1)]);
  await q("insert into public.app_outside_sentences(post_id,workspace_id,idx,text) values($1,$3,0,'합성 문장'),($2,$3,0,'없던 글 문장')",[P(1),P(4),WS_A]);
  await q('insert into public.app_outside_marks(post_id,workspace_id,starred_at,dismissed_at) values($1,$3,$4,null),($2,$3,null,$4)',[P(1),P(2),WS_A,T]);
  await q('insert into public.app_feed_reads(workspace_id,outside_post_id) values ($1,$2)',[WS_B,P(3)]);
  await q("insert into public.app_now_signals(workspace_id,outside_post_id,action) values ($1,$2,'dismiss')",[WS_A,P(2)]);
  await q("insert into public.app_now_details(workspace_id,outside_post_id,summary) values ($1,$2,'합성 자세히')",[WS_A,P(1)]);
  await q(`insert into public.app_feed_bodies(workspace_id,outside_post_id,blocks,state,rule,chars) values ($1,$2,$3::jsonb,'ok','kctu@1',2)`,[WS_A,P(1),block]);
  const HUMAN=['app_feed_reads','app_outside_marks','app_now_signals','app_now_details'];
  const dump=async list=>Object.fromEntries(await Promise.all(list.map(async n=>[n,(await q(`select to_jsonb(x) j from public.${n} x order by to_jsonb(x)::text`)).rows.map(r=>r.j)])));
  const OLD=['app_news_items','app_outside_posts','app_outside_sentences','app_feed_bodies'],ALL=[...OLD,...HUMAN,'app_news_articles','app_outside_articles','app_news_marks','app_outside_article_marks','app_reading_items','app_news_id_map','app_outside_id_map'];
  const before=await dump(ALL),fks=async()=>(await q("select conrelid::regclass::text||'.'||conname n,pg_get_constraintdef(oid) d from pg_constraint where contype='f' and confrelid in ('public.app_news_items'::regclass,'public.app_outside_posts'::regclass) order by 1")).rows;
  const fk0=await fks();assert.equal(fk0.length,10);
  const same=async()=>assert.deepEqual(await dump(ALL),before);

  await t.test('files: SQL Editor only, four truncated tables, nothing deleted from human tables, read-only checks',async()=>{
   for(const mode of ['apply','dry-run'])assert.throws(()=>prepareMigration({mode,version,runId:'1',root}),undefined,mode);
   const code=migration.replace(/--.*$/gm,'');
   assert.match(migration.trim(),/^begin;[\s\S]*commit;$/);
   assert.deepEqual(code.match(/^truncate .*$/gm),['truncate table public.app_news_items, public.app_outside_posts, public.app_outside_sentences, public.app_feed_bodies;']);
   assert.doesNotMatch(code,/\b(grant|revoke|create policy|drop policy|drop table|delete from|cascade|disable)\b|rtw_/i);
   assert.equal((code.match(/drop constraint/g)||[]).length,7);
   for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(sql.replace(/--.*$/gm,'').replace(/'[^']*'/g,"''"),/\b(insert|update|delete|create|drop|alter|truncate|begin|commit)\b/i);
   assert.doesNotMatch(snapshot,/from public\./i);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
  });

  let pre;
  await t.test('stops while a collector still writes to the old tables, and on an unknown reference — nothing changed',async()=>{
   pre=await kv(precheck);
   assert.equal(pre['news collector stopped writing'],'아니오');
   await assert.rejects(run(migration),/FEED_OLD_EMPTY_STILL_WRITTEN/);await same();
   // 새 글이 공용 표에만 하나씩 들어옴.
   await q(`insert into public.app_news_articles(id,origin,lane,url,url_key,title,state,created_at) values ($1,'site','media','https://news.example.org/new','news.example.org/new','새 기사','ok',$2)`,[A(90),T2]);
   await assert.rejects(run(migration),/FEED_OLD_EMPTY_STILL_WRITTEN/);
   await q("insert into public.app_outside_articles(id,source_key,kind,lang,title,url,fetched_at) values($1,'kctu','statement','ko','새 성명','https://union.example.org/s/new',$2)",[O(90),T2]);
   Object.assign(before,await dump(['app_news_articles','app_outside_articles']));
   await q('create table public.app_fake_ref(id uuid references public.app_news_items(id))');
   assert.equal((await kv(precheck))['no unknown reference'],'아니오');
   await assert.rejects(run(migration),/FEED_OLD_EMPTY_UNKNOWN_REFERENCE/);
   await q('drop table public.app_fake_ref');await same();
   pre=await kv(precheck);
   for(const [k,v] of Object.entries(pre))if(/^(예|아니오)$/.test(v))assert.equal(v,'예',k);
   assert.deepEqual(['news rows without shared article','outside rows without shared article','news stars not carried','news hides not carried','outside stars not carried','outside hides not carried','signals not carried'].map(k=>pre[k]),['2','2','1','1','1','1','2']);
  });

  await t.test('stops when something cannot be carried (each kind) — nothing changed',async()=>{
   const stop=async(breakIt,fix,re)=>{await q(...breakIt);const b=await dump(ALL);await assert.rejects(run(migration),re);assert.deepEqual(await dump(ALL),b);await q(...fix);};
   await stop(["update public.app_outside_article_sentences set text='다른 글자' where article_id=$1",[O(1)]],["update public.app_outside_article_sentences set text='합성 문장' where article_id=$1",[O(1)]],/NOT_CARRIED: sentences/);
   // 손 본문은 공용 쪽도 손 본문이어야 한다(공용 줄이 이미 있으면 덮지 않으므로 멈춤).
   await q(`insert into public.app_outside_article_bodies(article_id,blocks,state,rule,chars) values($1,$2::jsonb,'ok','kctu@1',2)`,[O(1),block]);
   await stop(["update public.app_feed_bodies set rule='manual@1' where outside_post_id=$1",[P(1)]],["update public.app_feed_bodies set rule='kctu@1' where outside_post_id=$1",[P(1)]],/NOT_CARRIED: hand bodies/);
   // 지도가 남의 작업공간으로 잘못 걸린 옛 줄: 그 사람 것으로 확인되지 않으면 멈춤.
   await stop(['update public.app_news_id_map set workspace_id=$1 where old_id=$2',[WS_B,I(1)]],['update public.app_news_id_map set workspace_id=$1 where old_id=$2',[WS_A,I(1)]],/NOT_CARRIED: news rows/);
   await same();
  });

  let post;
  await t.test('apply: carries only what was missing, empties four tables, keeps human rows, policies and privileges',async()=>{
   await run(migration);
   post=await kv(postcheck);
   for(const [k,v] of Object.entries(post))if(/^(예|아니오)$/.test(v))assert.equal(v,'예',k);
   for(const k of ['kept reads','kept outside marks','kept signals','kept details','policies and grants hash'])assert.equal(post[k],pre[k],k);
   assert.deepEqual(await dump(HUMAN),Object.fromEntries(HUMAN.map(n=>[n,before[n]])));
   const saved=(await q('select workspace_id::text w,coalesce(news_article_id,outside_article_id)::text a,saved_at from public.app_reading_items order by a')).rows;
   assert.deepEqual(saved.map(r=>[r.w,r.a,r.saved_at.toISOString()]),[[WS_A,A(1),'2026-12-01T00:00:00.000Z'],[WS_A,O(1),'2026-12-01T00:00:00.000Z']],'보관을 푼 A(2)는 되살리지 않음');
   assert.ok((await one('select hidden_at h from public.app_news_marks where article_id=$1 and workspace_id=$2',[A(3),WS_A])).h);
   assert.equal((await one('select hidden_at h from public.app_news_marks where article_id=$1',[A(4)])).h,null,'나중에 푼 숨김은 그대로');
   assert.ok((await one('select dismissed_at h from public.app_outside_article_marks where article_id=$1',[O(2)])).h);
   assert.equal((await one('select title t from public.app_news_articles where id=$1',[A(7)])).t,'합성 기사 7','공용에 비었던 제목');
   assert.equal((await one("select count(*)::int n from public.app_news_articles where url_key='news.example.org/t/8'")).n,1);
   assert.equal((await one("select count(*)::int n from public.app_outside_article_sentences s join public.app_outside_articles a on a.id=s.article_id where a.url like '%/4'")).n,1);
   assert.deepEqual((await q('select workspace_id::text w,article_id::text a from public.app_outside_reads')).rows,[{w:WS_B,a:O(3)}]);
   assert.equal((await one('select (select count(*) from public.app_news_now_signals)+(select count(*) from public.app_outside_now_signals) n')).n,'2');
   // 노트 메모의 옛 번호는 그 사람 지도로 여전히 공용 글에 닿는다.
   assert.equal((await one(`select m.article_id::text a from public.app_notes n join public.app_news_id_map m on m.old_id::text=n.metadata->>'news_item_id' and m.workspace_id=n.workspace_id`)).a,A(5));
   // 정리 함수·옛 찾기·계정 지우기가 부르는 자리는 빈 표로도 그대로 돈다. 보관한 글은 정리에서 남는다.
   const s=await pool.connect();
   try{await s.query('set role service_role');await s.query('select public.app_news_prune(now(),5000), public.app_outside_prune(now(),5000), public.app_news_refs_sync(1000)');}finally{await s.query('reset role');s.release();}
   assert.equal((await one('select count(*)::int n from public.app_news_articles where id=$1',[A(1)])).n,1);
   await assert.rejects(run(migration),/FEED_OLD_EMPTY_PREREQUISITE_CHANGED/);
  });

  await t.test('rollback: refills by old id from the shared tables, restores seven foreign keys; applies again',async()=>{
   const live=(await q('select old_id::text id from public.app_news_id_map order by 1')).rows.map(r=>r.id),liveP=(await q('select old_id::text id from public.app_outside_id_map order by 1')).rows.map(r=>r.id);
   await run(rollbackSQL);
   assert.deepEqual((await q('select id::text from public.app_news_items order by 1')).rows.map(r=>r.id),live);
   assert.deepEqual((await q('select id::text from public.app_outside_posts order by 1')).rows.map(r=>r.id),liveP);
   const row=await one('select title,url,workspace_id::text w,starred_at,body from public.app_news_items where id=$1',[I(1)]);
   assert.deepEqual([row.title,row.url,row.w,row.starred_at.toISOString(),row.body],['합성 기사 1','https://news.example.org/t/1',WS_A,'2026-12-01T00:00:00.000Z','합성 본문']);
   assert.deepEqual((await q('select post_id::text p,text from public.app_outside_sentences where post_id=$1',[P(1)])).rows,[{p:P(1),text:'합성 문장'}]);
   assert.equal((await one('select count(*)::int n from public.app_feed_bodies where news_item_id=$1 or outside_post_id=$2',[I(1),P(1)])).n,2);
   assert.deepEqual((await fks()).map(r=>[r.n,r.d.replace(' NOT VALID','')]),fk0.map(r=>[r.n,r.d]));
   // 다시 채운 줄은 공용 줄과 같은 시각이라, 새 글이 하나씩 들어온 뒤에만 다시 비울 수 있다.
   await assert.rejects(run(migration),/FEED_OLD_EMPTY_STILL_WRITTEN/);
   await q(`insert into public.app_news_articles(id,origin,lane,url,url_key,title,state) values ($1,'site','media','https://news.example.org/new2','news.example.org/new2','새 기사','ok')`,[A(91)]);
   await q("insert into public.app_outside_articles(id,source_key,kind,lang,title,url) values($1,'kctu','statement','ko','새 성명','https://union.example.org/s/new2')",[O(91)]);
   await run(migration);
   assert.equal((await kv(postcheck))['old tables empty'],'예');
   assert.deepEqual(await dump(HUMAN),Object.fromEntries(HUMAN.map(n=>[n,before[n]])));
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

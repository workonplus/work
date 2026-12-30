// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// NEWS-정한방기본모으기(이슈 #5430) DB(20270120000000_news_rooms, 설계 docs/design/news-rooms.md).
// - 승인형 workflow plan(확장 규칙)·dry-run(아무것도 안 바꿈)·apply·사후 확인·두 번째 apply 거절·되돌리기 뒤 다시 적용.
// - 1:1 방·종류 모름·가족 방·주소록 사람 번호는 화면·목록 SQL·수집기 어느 길로도 거절. 몸통 값으로 방을 켤 수 없다.
// - 뉴스방 글: 주인만 읽음(다른 가입자·비로그인 0줄), 공용 표에는 본문·보낸 사람이 없음(검사), 본문은 수집함 사본에만.
// - 겹침: 같은 메시지, 같은 제목·날짜, 홈페이지 글(주소·미리보기 주소·제목과 날짜). 홈페이지 글이 나중에 와도 하나로(읽음은 옮김, 보관한 글은 둠).
// - 하루 상한(글 30·기사 100), 사흘 지난 글 거절, 30일 지난 글 정리.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {setupSteps} from './reading-one-store-fixture.mjs';
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270120000000',name='news_rooms',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const famTag=(ws,room)=>createHash('sha256').update(`family-room|${ws}|${room}`).digest('hex').slice(0,16);
const between=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,a);return s.slice(i,j);};
// 합성 방 번호.
const UNION='1000000001',PRESS='1000000002',ONE='2000000003',NOKIND='1000000004',FAM='1000000005',PERSON='1000000006',GROUP='-4007',PLAIN='1000000008',PARTY='-1001000000009';

test('news rooms: plan, refusal, owner-only posts, dedupe, caps, tidy, keep, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'news-rooms-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  const q=(sql,p)=>pool.query(sql,p);
  for(const sql of await setupSteps(read))await q(sql);
  await q(await read('supabase/migrations/20261122230000_reading_one_store.sql'));
  // 이 시험과 무관한 앞 조건이 많은 migration은 쓰는 표·함수 부분만 원문에서 떼어 온다(기록 1행은 넣음).
  const ownerOnce=await read('supabase/migrations/20261219060000_rls_owner_once.sql');
  await q(between(ownerOnce,'create function private.app_my_owner_workspaces()','create function private.app_my_feature_workspaces')+
   'revoke all on function private.app_my_owner_workspaces() from public, anon, authenticated, service_role; grant execute on function private.app_my_owner_workspaces() to authenticated, service_role;');
  const archive=await read('supabase/migrations/20261201153000_tg_archive.sql');
  await q(between(archive,'create table public.app_tg_archive_messages (','create table public.app_tg_archive_files ('));
  await q(`alter table public.app_tg_archive_messages enable row level security;
   revoke all on table public.app_tg_archive_messages from public, anon, authenticated, service_role;
   grant select on table public.app_tg_archive_messages to authenticated;`);
  await q(between(archive,'create policy tg_archive_messages_owner_read','create policy tg_archive_files_owner_read'));
  const ratings=await read('supabase/migrations/20261128071000_read_ratings.sql'),edits=await read('supabase/migrations/20261126233000_feed_body_edits.sql');
  await q(between(ratings,'create table public.app_read_ratings (','create index app_read_ratings_recent_idx'));
  await q(between(edits,'create table public.app_feed_body_edits (','\n);')+'\n);');
  await q('create table public.app_tg_contacts(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, peer_kind text, peer_id bigint)');
  await q(`insert into supabase_migrations.schema_migrations(version,name) values ('20261201153000','tg_archive'),('20261128071000','read_ratings'),('20261126233000','feed_body_edits')`);

  await q(`insert into public.app_feed_rooms(workspace_id,room_key,room_label,chat_kind) values
   ($1,'${UNION}','합성 단체 방','channel'),($1,'${PRESS}','합성 기사 방','channel'),($1,'${ONE}','합성 1:1','user'),($1,'${NOKIND}','합성 모름',null),
   ($1,'${FAM}','합성 가족','group'),($1,'${PERSON}','합성 사람','channel'),($1,'${GROUP}','합성 그룹','group'),($1,'${PLAIN}','합성 업무방','channel'),($1,'${PARTY}','합성 정당 방','channel')`,[WS_A]);
  await q(`insert into public.app_family_notes(workspace_id,kind,body,origin,origin_day,source_ref) values($1,'remind','합성 메모','telegram','2026-11-01',$2)`,[WS_A,`fam:tg:${famTag(WS_A,FAM)}:x1`]);
  await q("insert into public.app_tg_contacts(workspace_id,peer_kind,peer_id) values ($1,'user',$2)",[WS_A,PERSON]);
  await q(`insert into public.app_outside_articles(source_key,kind,lang,title,url,published_at) values
   ('hq','statement','ko','[성명] 합성 임금 교섭에 나서라','https://www.union.example.org/s/1',now()),('hq','statement','ko','합성 주소로 겹치는 글','https://www.union.example.org/s/2/',now())`);

  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),server=fn=>as('service_role','',fn),anon=fn=>as('anon','',fn);
  const yes=rows=>{for(const r of rows)assert.equal(r.value,'예',r.item);};
  const before=(await q(snapshot)).rows;

  await t.test('files: expanded rules, summary, no anon/PUBLIC, no room list in the repo',async()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run']){const p=prepareMigration({mode,version,runId:'1',root});assert.equal(p.rules,'expanded');assert.equal(p.flow,'full');}
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');assert.equal(lines.length,3);
   ['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   const code=migration.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/\bto (anon|public)\b(?!\.)|disable row level|rtw_|grant [^;]* on table/i);
   for(const f of [migration,precheck,postcheck,snapshot,rollbackSQL,await read('docs/ops/news-rooms-enable.md'),await read('docs/design/news-rooms.md')])
    assert.doesNotMatch(f,/\b[1-9]\d{8,9}\b/,'방 번호처럼 보이는 숫자 없음');
  });
  await t.test('dry-run leaves everything unchanged; apply passes postcheck; second apply stops',async()=>{
   yes(await readOnly(precheck));
   const dry=await run('dry-run','1');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await q(snapshot)).rows,before);
   const real=await run('apply','2');assert.equal(real.ok,true,real.summary);yes(await readOnly(postcheck));
   assert.equal((await run('apply','3')).ok,false);
  });

  const set=(fn,room,mode)=>fn(c=>c.query('select public.app_feed_room_news_set($1,$2) r',[room,mode])).then(x=>x.rows[0].r);
  const posts=(room,items,ws=WS_A)=>server(c=>c.query('select public.app_news_room_posts($1,$2,$3::jsonb) r',[ws,room,JSON.stringify(items)])).then(x=>x.rows[0].r);
  const take=(room,items,ws=WS_A)=>server(c=>c.query('select public.app_news_room_take($1,$2,$3::jsonb) r',[ws,room,JSON.stringify(items)])).then(x=>x.rows[0].r);
  const now=(ms=0)=>new Date(Date.now()+ms).toISOString();
  const post=(id,title,extra={})=>({id:String(id),at:now(-60000),title,kind:'statement',links:[],...extra});
  const link=(u,extra={})=>({url:u,url_key:u.replace(/^https:\/\//,''),...extra});
  const mine=async()=>(await q('select title,tg_message_id::int m from public.app_outside_articles where tg_workspace_id is not null order by tg_message_id')).rows;

  await t.test('switch: owner with the telegram feature only; 1:1, unknown, family and address-book people refused; posts need a channel',async()=>{
   await assert.rejects(set(stranger,UNION,'posts'),/OPERATOR_FEATURE_REQUIRED/);
   await assert.rejects(set(anon,UNION,'posts'),{code:'42501'});await assert.rejects(set(server,UNION,'posts'),{code:'42501'});
   for(const [room,why] of [[ONE,/TGNEWS_KIND/],[NOKIND,/TGNEWS_KIND/],[PERSON,/TGNEWS_KIND/],[FAM,/TGNEWS_FAMILY/]])for(const mode of ['links','posts'])await assert.rejects(set(owner,room,mode),why);
   await assert.rejects(set(owner,GROUP,'posts'),/TGNEWS_POSTS/);assert.equal((await set(owner,GROUP,'links')).news_mode,'links');
   await assert.rejects(set(owner,'9999999999','links'),/TGDG_NOT_FOUND/);await assert.rejects(set(owner,UNION,'all'),/TGDG_ARGS/);
   const on=await set(owner,UNION,'posts');assert.equal(on.news_mode,'posts');assert.ok(on.news_at);
   assert.equal((await set(owner,UNION,'posts')).changed,false);
   const back=await set(owner,UNION,'links');assert.equal(back.news_at,on.news_at,'방식만 바꾸면 정한 시각은 그대로');await set(owner,UNION,'posts');
   assert.equal((await set(owner,GROUP,'off')).news_at,null);
   await assert.rejects(owner(c=>c.query("update public.app_feed_rooms set news_mode='posts'")),{code:'42501'});
  });

  await t.test('collector: a room that is not on the list, 1:1, family or person is refused whatever is sent, even if the row was forced on',async()=>{
   for(const room of [PLAIN,ONE,FAM,PERSON,NOKIND,'7777777777']){
    assert.deepEqual(await posts(room,[post(1,'합성 업무 이야기')]),{ok:true,news:false},room);
    assert.equal((await take(room,[link('https://good.example.org/x')])).news,false,room);
   }
   await q('update public.app_feed_rooms set news_at=now(),news_mode=$1 where room_key = any($2)',['posts',[ONE,FAM,PERSON,NOKIND]]);
   for(const room of [ONE,FAM,PERSON,NOKIND]){assert.deepEqual(await posts(room,[post(1,'합성 사적인 이야기')]),{ok:true,news:false},room);assert.equal((await take(room,[link('https://good.example.org/x')])).news,false,room);}
   await q('update public.app_feed_rooms set news_at=null,news_mode=null where room_key = any($1)',[[ONE,FAM,PERSON,NOKIND]]);
   assert.deepEqual(await posts(UNION,[post(1,'합성 글')],WS_B),{ok:true,news:false},'telegram 기능 없는 작업공간');
   assert.deepEqual(await posts(UNION,[post(1,'합성 글')].concat([])).then(r=>r.taken),1);
   assert.equal((await mine()).length,1);
   await assert.rejects(owner(c=>c.query("select public.app_news_room_posts($1,$2,'[]'::jsonb)",[WS_A,UNION])),{code:'42501'});
   await assert.rejects(posts(UNION,[]),/NEWSPOSTS_ARGS/);
  });

  await t.test('stored row: no body, no sender; the table check refuses a body on it',async()=>{
   const row=(await q('select * from public.app_outside_articles where tg_workspace_id is not null')).rows[0];
   assert.equal(row.source_key,'tg-'+UNION);assert.equal(row.url,`https://t.me/c/${UNION}/1`);assert.equal(row.has_body,false);assert.equal(row.author,null);assert.equal(row.summary_ko,null);
   await assert.rejects(q("update public.app_outside_articles set summary_ko='본문' where id=$1",[row.id]),/app_outside_articles_tg_check/);
   await assert.rejects(q("update public.app_outside_articles set tg_workspace_id=null,tg_room_key=null,tg_message_id=null,tg_links=null where id=$1",[row.id]),/app_outside_articles_tg_check/,'주인 표시를 떼면 거절');
  });

  await t.test('read: only the owner sees Telegram rows and only the owner can mark or keep them',async()=>{
   const n=fn=>fn(c=>c.query('select tg_workspace_id from public.app_outside_articles')).then(x=>[x.rows.length,x.rows.filter(r=>r.tg_workspace_id).length]);
   assert.deepEqual(await n(owner),[3,1]);assert.deepEqual(await n(stranger),[2,0]);await assert.rejects(n(anon),{code:'42501'});
   const id=(await q('select id from public.app_outside_articles where tg_workspace_id is not null')).rows[0].id;
   await assert.rejects(stranger(c=>c.query('insert into public.app_outside_reads(workspace_id,article_id) values($1,$2)',[WS_B,id])),{code:'42501'});
   await q("insert into public.app_operator_features(workspace_id,feature) values ($1,'outside'),($2,'outside') on conflict do nothing",[WS_A,WS_B]);
   await q("insert into public.app_tg_archive_messages(workspace_id,room_key,room_label,message_id,sent_at,day,body) values($1,$2,'합성',1,now(),current_date,'합성 글 첫 줄'||chr(10)||'<b>둘째</b> 줄')",[WS_A,UNION]);
   assert.equal((await owner(c=>c.query('select body from public.app_tg_archive_messages'))).rows.length,1);
   assert.equal((await stranger(c=>c.query('select body from public.app_tg_archive_messages'))).rows.length,0);
   const keep=(fn,ws)=>fn(c=>c.query("select public.app_reading_keep($1,'outside',$2,true,null) r",[ws,id])).then(x=>x.rows[0].r);
   await assert.rejects(keep(stranger,WS_B),/READINGKEEP_UNAVAILABLE/);
   assert.equal((await keep(owner,WS_A)).on,true);
   const kept=(await q('select workspace_id,body,body_state from public.app_reading_items where outside_article_id=$1',[id])).rows;
   assert.deepEqual(kept,[{workspace_id:WS_A,body:'합성 글 첫 줄\n<b>둘째</b> 줄',body_state:'ok'}]);
  });

  await t.test('dedupe: same message, same title and day, homepage by address, preview address, title and day',async()=>{
   await q("update public.app_feed_rooms set news_source='hq' where room_key=$1",[UNION]);
   await q("insert into public.app_outside_articles(source_key,kind,lang,title,url,published_at) values('hq','statement','ko','미리보기로 온 합성 글','https://t.me/synthetic_ch/40',now())");
   const r=await posts(UNION,[post(1,'번호가 같은 합성 글'),post(20,'새로 올린 합성 소식입니다'),post(21,'【안내】 새로 올린  합성 소식 입니다!'),
    post(30,'제목이 다른 합성 글',{links:['http://union.example.org/s/2?']}),post(31,'주소로 겹치는 다른 제목',{links:['http://m.union.example.org/s/2#top']}),
    post(40,'미리보기와 같은 메시지'),post(41,'합성 임금 교섭에 나서라')]);
   assert.deepEqual(r,{ok:true,news:true,mode:'posts',taken:2,dup:5,old:0,capped:0,refused:0});
   assert.deepEqual((await mine()).map(x=>x.m),[1,20,30]);
   assert.equal((await posts(UNION,[post(20,'새로 올린 합성 소식입니다')])).dup,1,'다시 보내도 한 편');
  });

  await t.test('shape: bad items are refused and old posts skipped without failing the batch',async()=>{
   const r=await posts(UNION,[post('x','합성 글'),post(50,''),post(51,'줄\n바꿈'),post(52,'합성',{kind:'memo'}),5,post(53,'오래된 합성 글입니다',{at:now(-4*86400000)})]);
   assert.deepEqual([r.taken,r.refused,r.old],[0,5,1]);
  });

  await t.test('homepage copy arriving later: merged into one, read state moved; kept posts stay',async()=>{
   await posts(UNION,[post(60,'나중에 홈페이지에 오르는 합성 글'),post(61,'보관해 둔 합성 글 하나')]);
   const id=async m=>(await q('select id from public.app_outside_articles where tg_message_id=$1',[m])).rows[0]?.id;
   await owner(async c=>c.query('insert into public.app_outside_reads(workspace_id,article_id) values($1,$2)',[WS_A,await id(60)]));
   const sixtyOne=await id(61);await owner(c=>c.query("select public.app_reading_keep($1,'outside',$2,true,null)",[WS_A,sixtyOne]));
   const home=(await q("insert into public.app_outside_articles(source_key,kind,lang,title,url,published_at) values('hq','statement','ko','나중에 홈페이지에 오르는 합성 글','https://union.example.org/s/60',now()),('hq','statement','ko','보관해 둔 합성 글 하나','https://union.example.org/s/61',now()) returning id")).rows;
   await posts(UNION,[post(62,'정리를 부르는 합성 글입니다')]);
   assert.equal(await id(60),undefined,'하나로 합침');assert.equal(await id(61),sixtyOne,'보관한 글은 둠');
   assert.equal((await q('select count(*)::int n from public.app_outside_reads where article_id=$1',[home[0].id])).rows[0].n,1);
  });

  await t.test('retention: posts older than 30 days go, kept ones stay, homepage rows untouched',async()=>{
   await q("update public.app_outside_articles set fetched_at=now()-interval '31 days'");
   const homes=(await q('select count(*)::int n from public.app_outside_articles where tg_workspace_id is null')).rows[0].n;
   await posts(UNION,[post(70,'정리 뒤에 남는 합성 글입니다')]);
   assert.deepEqual((await mine()).map(x=>x.m),[1,61,70]);
   assert.equal((await q('select count(*)::int n from public.app_outside_articles where tg_workspace_id is null')).rows[0].n,homes);
  });

  await t.test('daily caps: 30 posts and 100 new article links per room; a room with a -100 prefix links correctly',async()=>{
   await set(owner,PARTY,'posts');
   const r=await posts(PARTY,Array.from({length:35},(_,i)=>post(i+1,`합성 정당 소식 번호 ${i+1}번 글`)));
   assert.deepEqual([r.taken,r.capped],[30,5]);
   assert.equal((await q('select url from public.app_outside_articles where tg_room_key=$1 order by tg_message_id limit 1',[PARTY])).rows[0].url,'https://t.me/c/1000000009/1');
   await set(owner,PRESS,'links');
   assert.deepEqual(await posts(PRESS,[post(1,'기사 방의 합성 글')]),{ok:true,news:true,mode:'links'},'링크 방은 글을 넣지 않음');
   const L=(k,n)=>Array.from({length:n},(_,i)=>link(`https://news.example.org/${k}/${i}`));
   assert.equal((await take(PRESS,L('a',50))).taken,50);assert.equal((await take(PRESS,L('b',50))).taken,50);
   const over=await take(PRESS,[...L('a',3),...L('c',2)]);assert.deepEqual([over.taken,over.dup,over.capped],[0,3,2]);
   await q("update public.app_feed_rooms set news_day=news_day-1 where room_key=$1",[PRESS]);
   assert.equal((await take(PRESS,L('c',2))).taken,2,'다음 날은 다시 0부터');
  });

  await t.test('links inside a post are not stored as a second article in posts rooms; same address from the scrap path stays one row',async()=>{
   const r=await take(UNION,[link('https://news.example.org/p/1',{post:true}),link('https://news.example.org/p/2')]);assert.deepEqual([r.taken,r.skipped],[1,1]);
   assert.equal((await take(PRESS,[link('https://news.example.org/p/1',{post:true})])).taken,1,'링크 방은 그대로 넣음');
   await q("insert into public.app_news_articles(origin,lane,url,url_key,state) values('tg_scrap','channel','https://news.example.org/s/1','news.example.org/s/1','pending')");
   const w=await take(PRESS,[link('https://news.example.org/s/1')]);assert.deepEqual([w.taken,w.widened],[0,1]);
   assert.equal((await q("select count(*)::int n from public.app_news_articles where url_key='news.example.org/s/1'")).rows[0].n,1);
  });

  await t.test('enable list template: refuses rooms the server refuses and counts them; nothing else changes',async()=>{
   const doc=await read('docs/ops/news-rooms-enable.md');
   const sql=/```sql\n(-- ② 켜기[\s\S]*?)```/.exec(doc)[1],check=/```sql\n(-- ③ 확인[\s\S]*?)```/.exec(doc)[1];
   await q('update public.app_feed_rooms set news_at=null,news_mode=null,news_source=null');
   const rows=[[UNION,'posts','hq'],[PRESS,'links',null],[ONE,'links',null],[FAM,'posts',null],[PERSON,'links',null],[GROUP,'posts',null],['1234512345','posts',null]];
   const list=rows.map(([k,m,s])=>`('${k}','${m}',${s?`'${s}'`:'null'})`).join(',\n    ');
   const filled=s=>{assert.ok(s.includes("('방번호','links',null)"));return s.replace("('방번호','links',null)",list);};
   await q(filled(sql));
   assert.deepEqual((await q('select room_key,news_mode,news_source from public.app_feed_rooms where news_at is not null order by room_key')).rows,
    [{room_key:UNION,news_mode:'posts',news_source:'hq'},{room_key:PRESS,news_mode:'links',news_source:null}]);
   const c=Object.fromEntries((await q(filled(check))).rows.map(r=>[r.item,Number(r.value)]));
   assert.deepEqual(c,{'목록':7,'켜짐':2,'켜짐 · 글까지':1,'방 줄 없음':1,'거절 · 1:1이거나 종류 모름':1,'거절 · 가족 방':1,'거절 · 주소록 사람':1,'거절 · 글까지는 채널만':1,'목록 밖에서 켜진 방':0});
   await q(filled(sql));assert.equal((await q('select count(*)::int n from public.app_feed_rooms where news_at is not null')).rows[0].n,2,'두 번 돌려도 같음');
  });

  await t.test('rollback removes Telegram rows first and restores the earlier functions; re-apply works',async()=>{
   await q(rollbackSQL);assert.deepEqual((await q(snapshot)).rows,before);
   assert.equal((await q("select count(*)::int n from public.app_outside_articles where source_key like 'tg-%'")).rows[0].n,0);
   assert.ok((await q("select body from public.app_reading_items where url like 'https://t.me/c/%'")).rows.length>=1,'보관한 글은 남음');
   const again=await run('apply','4');assert.equal(again.ok,true,again.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

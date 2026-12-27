// Fresh local PostgreSQL only. No Supabase, Edge or production credentials. All data synthetic.
// 요청 4992(20261223160000_reading_share_link): 폰 공유로 저장한 글에 넣은 줄을 읽을 거리 기사에 잇기.
// plan(확장 규칙)·사전 확인·dry-run·apply·사후 확인·두 번째 apply 거절·되돌리기. 같은 주소·넘겨 간 주소·www 다른 기사 = 한 줄에 연결, 전부터 있던 줄은 그대로,
// 남의 작업공간 줄·휴지통 줄 거절, 두 번 불러도 같은 답, 빈 제목은 기사 제목으로, 화면 로그인·anon은 실행 못 함.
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
import {OWNER,WS_A,WS_B} from './basket4-fixture.mjs';
import {setupSteps} from './reading-one-store-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261223160000',name='reading_share_link',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const R=n=>'33000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0');

test('reading share link db: plan, dry-run, apply, link one row, owner boundary, repeat, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'share-link-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1'],onLog(){},onError(){}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  for(const sql of await setupSteps(read))await pool.query(sql);
  await pool.query(await read('supabase/migrations/20261122230000_reading_one_store.sql'));
  // 휴지통(20261213100000): 칸·숨김 정책·지우기 가로채기를 원문에서 잘라 올린다(다른 종류의 휴지통 함수는 이 시험과 무관).
  const trash=await read('supabase/migrations/20261213100000_reading_trash.sql');
  const cut=(a,b)=>{const i=trash.indexOf(a),j=trash.indexOf(b,i);if(i<0||j<0)throw new Error('trash part '+a);return trash.slice(i,j+b.length);};
  await pool.query('alter table public.app_reading_items add column deleted_at timestamptz');
  await pool.query(cut('create function private.app_trash_reading_before_delete()','$$;'));
  await pool.query(cut('create trigger app_reading_items_a_trash_before_delete',';'));
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20261213100000','reading_trash')");
  const q=(sql,p)=>pool.query(sql,p);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const as=async(role,fn)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const link=(row,url,page={state:'ok',title:'합성 기사',title_key:'k',lang:'ko',publisher:'합성매체'},ws=WS_A,role='service_role')=>as(role,async c=>(await c.query('select public.app_news_share_link($1,$2,$3,$4,$5) r',[ws,url,url.replace(/^https:\/\/(www\.)?/,''),page,row])).rows[0].r);
  const put=(id,url,{ws=WS_A,title=null,site='news.example.org'}={})=>q('insert into public.app_reading_items(id,workspace_id,url,title,site) values ($1,$2,$3,$4,$5)',[id,ws,url,title,site]);
  const row=async id=>(await q('select url,title,site,news_article_id::text news,origin,deleted_at from public.app_reading_items where id=$1',[id])).rows[0];
  const count=async()=>(await q('select count(*)::int n from public.app_reading_items')).rows[0].n;
  const before=(await q(snapshot)).rows;

  await t.test('plan 확장 규칙·사전 확인·dry-run은 아무것도 안 바꿈·apply·사후 확인·두 번째 거절',async()=>{
   for(const mode of ['dry-run','apply']){const p=prepareMigration({mode,version,runId:'1',root});assert.equal(p.rules,'expanded');assert.equal(p.flow,'full');}
   for(const r of await readOnly(precheck))if(/예|아니오/.test(r.value))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','2');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await q(snapshot)).rows,before);
   const done=await run('apply','3');assert.equal(done.ok,true,done.summary);
   for(const r of await readOnly(postcheck))if(/예|아니오/.test(r.value))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','4')).ok,false);
  });
  await t.test('같은 주소: 그 줄에 잇고 빈 제목·매체를 채움, 두 번 불러도 같은 기사',async()=>{
   await put(R(1),'https://news.example.org/a/1');
   const a=await link(R(1),'https://news.example.org/a/1');
   assert.equal(a.linked,true);assert.equal(a.reading_id,R(1));
   assert.deepEqual(await row(R(1)),{url:'https://news.example.org/a/1',title:'합성 기사',site:'합성매체',news:a.article_id,origin:'direct',deleted_at:null});
   const b=await link(R(1),'https://news.example.org/a/1');
   assert.equal(b.article_id,a.article_id);assert.equal(b.linked,true);assert.equal(await count(),1);
  });
  await t.test('넘겨 간 주소(기사 주소가 다름): 한 줄만, 사람이 단 제목은 그대로',async()=>{
   await put(R(2),'https://m.example.org/s/2',{title:'공유한 제목',site:'m.example.org'});
   assert.equal((await link(R(2),'https://m.example.org/s/2',null)).found,false,'모르는 주소는 찾지 못함만 답함');
   assert.equal((await row(R(2))).news,null);
   const a=await link(R(2),'https://news.example.org/a/2');
   assert.equal(a.linked,true);assert.equal(await count(),2,'새 줄이 남지 않음');
   const r=await row(R(2));assert.equal(r.news,a.article_id);assert.equal(r.title,'공유한 제목');assert.equal(r.url,'https://m.example.org/s/2');
   assert.equal((await q('select count(*)::int n from public.app_reading_items where deleted_at is not null')).rows[0].n,0,'휴지통에도 남지 않음');
  });
  await t.test('이미 모아 둔 기사(www): 원문 없이 찾아 잇는다',async()=>{
   await q("insert into public.app_news_articles(origin,lane,url,url_key,title,state) values ('site','media','https://www.news.example.org/a/3','news.example.org/a/3','모아 둔 기사','ok')");
   await put(R(3),'https://news.example.org/a/3');
   const a=await link(R(3),'https://news.example.org/a/3',null);
   assert.equal(a.linked,true);assert.equal((await row(R(3))).title,'모아 둔 기사');assert.equal(await count(),3);
  });
  await t.test('그 기사를 가리키는 줄이 전부터 있으면 두 줄 다 그대로, linked=false',async()=>{
   await put(R(4),'https://m.example.org/s/4');
   const a=await link(R(4),'https://news.example.org/a/1');
   assert.equal(a.linked,false);assert.equal(a.reading_id,R(1));
   assert.equal((await row(R(4))).news,null);assert.equal((await row(R(1))).news,a.article_id);assert.equal(await count(),4);
  });
  await t.test('남의 작업공간 줄·없는 줄·휴지통 줄은 거절하고 기사도 만들지 않음. 화면 로그인·anon은 실행 못 함',async()=>{
   const arts=async()=>(await q('select count(*)::int n from public.app_news_articles')).rows[0].n,n=await arts();
   await put(R(5),'https://news.example.org/a/5',{ws:WS_B});await put(R(6),'https://news.example.org/a/6');
   await q('update public.app_reading_items set deleted_at=now() where id=$1',[R(6)]);
   for(const id of [R(5),R(6),R(9)])await assert.rejects(link(id,'https://news.example.org/a/5'),/NEWSLINK_ROW/);
   for(const role of ['authenticated','anon'])await assert.rejects(link(R(4),'https://news.example.org/a/7',null,WS_A,role),/permission denied/);
   await assert.rejects(link(R(4),'https://t.me/x/1'),/NEWSSAVE_URL/);
   assert.equal(await arts(),n);assert.equal((await row(R(5))).news,null);
  });
  await t.test('되돌리기: 함수·기록만 없어지고 이은 줄은 남음, 다시 적용 가능',async()=>{
   const linked=(await row(R(1))).news;
   await pool.query(rollbackSQL);
   assert.deepEqual((await q(snapshot)).rows,before);assert.equal((await row(R(1))).news,linked);
   const again=await run('apply','5');assert.equal(again.ok,true,again.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

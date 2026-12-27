// Fresh local PostgreSQL only. No Supabase, AI or production credentials. All data synthetic.
// 옷장 스타일 DB(20261229170000_wardrobe_style, 설계 docs/design/wardrobe-style.md 5절): 하루 묶음 표의 style 칸 셋 + 공용 의견 표의 곳 이름 wardrobe.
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
import {prepareMigration,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20261229170000',name='wardrobe_style',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

// 앞 단계 표(now_detail·home_day_picks)가 가리키는 글 표는 칸(id·workspace_id)만 갖춘 합성 모양이다(운영과 같은 소유자 정책·서버 권한).
const prerequisites=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  create table public.app_outside_posts(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), title text not null default '합성 성명');
  create table public.app_news_items(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id), title text);
  alter table public.app_outside_posts enable row level security;
  alter table public.app_news_items enable row level security;
  revoke all on table public.app_outside_posts, public.app_news_items from public, anon, authenticated, service_role;
  grant select on table public.app_outside_posts, public.app_news_items to authenticated;
  create policy outside_posts_owner_select on public.app_outside_posts for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create policy news_items_owner_select on public.app_news_items for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  revoke usage on schema private from service_role;
  insert into supabase_migrations.schema_migrations(version,name) values ('20261031230000','outside_statements'),('20261101233000','news_clipping');`;

test('wardrobe style DB: plan, dry-run, apply, owner-only week bundle and ratings, guarded rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'wardrobe-style-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  await pool.query(await read('supabase/migrations/20261102140000_now_detail.sql'));
  await pool.query(await read('supabase/migrations/20261109180000_home_day_picks.sql'));
  await pool.query(await read('supabase/migrations/20261201170000_read_recs.sql'));
  // 기존 줄: 추천 묶음이 든 날과 읽기 의견. 적용 뒤에도 그대로여야 한다.
  await pool.query(`insert into public.app_home_day_picks(workspace_id,day,recs,recs_at) values ('${WS_A}','2026-12-21','[{"t":"n"}]',now()),('${WS_B}','2026-12-21','[]',null);
    insert into public.app_ai_feedback(workspace_id,place,kind,body) values ('${WS_A}','read','note','가상 의견');`);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const check=async sql=>Object.fromEntries((await readOnly(sql)).map(r=>[r.item,r.value]));
  const history=async()=>(await pool.query('select count(*)::int n from supabase_migrations.schema_migrations where version=$1 and name=$2',[version,name])).rows[0].n;
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const before=(await pool.query(snapshot)).rows;let pre;
  const rowsBefore=(await pool.query('select workspace_id,day,recs,recs_at from public.app_home_day_picks order by 1,2')).rows;

  await t.test('files: read-only checks, three-line summary, plan accepted; dry-run leaves nothing',async()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run']){const p=prepareMigration({mode,version,runId:'1',root});assert.equal(p.rules,'expanded');assert.equal(p.flow,'full');}
   assert.deepEqual((await read('docs/'+stem+'.summary.md')).trim().split('\n').map(l=>l.split(':')[0]),['무엇이 바뀌나','잘못되면','되돌리는 법']);
   pre=await check(precheck);
   for(const [k,v] of Object.entries(pre))if(/^(예|아니오)$/.test(v))assert.equal(v,'예',k);
   const dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual(await check(precheck),pre);assert.equal(await history(),0);
  });

  await t.test('apply passes postcheck, existing rows untouched, second apply stops',async()=>{
   const result=await run('apply','9982');assert.equal(result.ok,true,result.summary);assert.equal(await history(),1);
   const post=await check(postcheck);
   for(const [k,v] of Object.entries(post))if(/^(예|아니오)$/.test(v))assert.equal(v,'예',k);
   for(const k of Object.keys(pre).filter(k=>!/^(예|아니오)$/.test(pre[k])))assert.equal(post[k],pre[k],k);
   assert.deepEqual((await pool.query('select workspace_id,day,recs,recs_at from public.app_home_day_picks order by 1,2')).rows,rowsBefore);
   assert.deepEqual((await pool.query('select distinct style,style_at,style_run_at from public.app_home_day_picks')).rows,[{style:{},style_at:null,style_run_at:null}]);
   assert.equal((await run('apply','9983')).ok,false,'second apply stops');
   await assert.rejects(pool.query(migration),/WARDROBE_STYLE_PREREQUISITE_CHANGED/);await pool.query('rollback');
  });

  await t.test('week bundle: owner only, update only, object up to 24000 bytes; claim works once',async()=>{
   const set=(sub,val,ws=WS_A)=>as('authenticated',sub,c=>c.query("update public.app_home_day_picks set style=$1,style_at=now() where workspace_id=$2 and day='2026-12-21'",[JSON.stringify(val),ws]));
   const claim=()=>as('authenticated',OWNER,c=>c.query("update public.app_home_day_picks set style_run_at=now() where workspace_id=$1 and day='2026-12-21' and style_at is null and (style_run_at is null or style_run_at<now()-interval '12 hours') returning day",[WS_A]));
   assert.deepEqual([(await claim()).rowCount,(await claim()).rowCount],[1,0],'two devices, one run');
   assert.equal((await set(OWNER,{v:1,tips:[]})).rowCount,1);
   for(const bad of [[],'글',{x:'가'.repeat(9000)}])await assert.rejects(set(OWNER,bad),{code:'23514'});
   assert.equal((await set(STRANGER,{v:1})).rowCount,0,'stranger updates nothing');
   assert.equal((await set(OWNER,{v:1},WS_B)).rowCount,0,'owner cannot touch another workspace');
   assert.equal((await as('authenticated',STRANGER,c=>c.query('select style from public.app_home_day_picks where workspace_id=$1',[WS_A]))).rows.length,0);
   await assert.rejects(as('authenticated',OWNER,c=>c.query("insert into public.app_home_day_picks(workspace_id,day,style) values($1,'2026-12-28','{}')",[WS_A])),{code:'42501'},'style not insertable');
   for(const role of ['anon','service_role'])for(const sql of ['select style from public.app_home_day_picks',"update public.app_home_day_picks set style='{}'"])await assert.rejects(as(role,'',c=>c.query(sql)),{code:'42501'},role);
  });

  await t.test('ratings: place wardrobe accepted for the owner only, one per key, old places kept',async()=>{
   const rate=(sub,ws,key,n,place='wardrobe')=>as('authenticated',sub,c=>c.query("insert into public.app_ai_feedback(workspace_id,place,kind,target_key,rating) values($1,$2,'rate',$3,$4)",[ws,place,key,n]));
   for(const [k,n] of [['tip:2026-12-21:1',1],['buy:loafer:9',-1],['have:loafer:9',1],['skip:loafer',-1]])await rate(OWNER,WS_A,k,n);
   await assert.rejects(rate(OWNER,WS_A,'skip:loafer',1),{code:'23505'});
   await assert.rejects(rate(OWNER,WS_B,'skip:belt',-1),{code:'42501'});await assert.rejects(rate(STRANGER,WS_A,'skip:belt',-1),{code:'42501'});
   await assert.rejects(rate(OWNER,WS_A,'x',1,'news'),{code:'23514'},'unknown place');
   for(const place of ['read','weekly','brief','basket','note_related'])await rate(OWNER,WS_A,'k1',1,place);
   assert.equal((await as('authenticated',STRANGER,c=>c.query('select id from public.app_ai_feedback'))).rows.length,0);
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query('select id from public.app_ai_feedback')),{code:'42501'});
  });

  await t.test('rollback stops while wardrobe ratings exist, then restores the catalog; re-apply works',async()=>{
   const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/WARDROBE_STYLE_ROLLBACK_BLOCKED: wardrobe feedback saved/);await c.query('rollback');}finally{c.release();}
   await pool.query("delete from public.app_ai_feedback where place='wardrobe'");await pool.query(rollbackSQL);
   assert.equal(await history(),0);assert.deepEqual((await pool.query(snapshot)).rows,before,'catalog back to the snapshot');
   for(const [k,v] of Object.entries(await check(postcheck)))if(/^(예|아니오)$/.test(v))assert.equal(v,'예',k+' after rollback');
   const again=await run('apply','9984');assert.equal(again.ok,true,again.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

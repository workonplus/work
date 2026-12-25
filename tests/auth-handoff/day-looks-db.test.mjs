// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 요청 #5215 옷장 코디 달력의 데일리룩 후보(20261229120000_day_looks, 설계 docs/design/wardrobe-looks.md):
// - 승인형 workflow plan·dry-run·apply 통과, dry-run은 아무것도 남기지 않음, 되돌리기 = 앞 snapshot 그대로.
// - 어떤 낱말 묶음이 후보이고 무엇이 아닌가, 사람이 지운 말은 어느 쪽에서 지웠든 다시 안 나옴, 폰 사진과 원드라이브 사본은 한 장.
// - 권한: 생활 기능 없으면 거절, 남의 작업공간 줄은 안 셈, anon·service_role 실행 없음. 찾는 말 표를 통째로 읽지 않음.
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
const version='20261229120000',stem=version+'_day_looks';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;grant service_role to postgres;
  alter table public.app_workspace_members enable row level security;
  grant select on public.app_workspace_members to authenticated;
  create policy task12a_member_self_select on public.app_workspace_members for select to authenticated using (user_id = (select auth.uid()));
  create table public.app_photo_tags (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade, name text not null, unique (id, workspace_id));
  create table public.app_photo_tag_items (tag_id uuid not null, workspace_id uuid not null references public.app_workspaces(id) on delete cascade, source text not null, item_key text not null, taken_day date);
  create table public.app_operator_features(user_id uuid,feature text);revoke all on public.app_operator_features from anon,authenticated,service_role;
  create function public.app_my_features() returns text[] language sql stable security definer set search_path='' as $$
   select coalesce(array_agg(f.feature),'{}') from public.app_operator_features f where f.user_id=(select auth.uid()) $$;
  revoke all on function public.app_my_features() from public,anon,service_role;grant execute on function public.app_my_features() to authenticated;
  insert into public.app_operator_features values ('${OWNER}','life'),('${OWNER}','full_app');`;

test('dictionary: every word the function looks for is a word the phone really writes',async()=>{
 const words=new Set((await read('app/photo-labels/ko-dict.tsv')).split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>l.split('\t')[2])),sql=await read('supabase/migrations/'+stem+'.sql');
 const lists=[...sql.matchAll(/c_\w+ constant text\[\] := array\[([\s\S]*?)\];/g)].flatMap(m=>[...m[1].matchAll(/'([^']+)'/g)].map(x=>x[1]));
 assert.ok(lists.length>60);assert.deepEqual([...lists,'거울 셀카'].filter(w=>!words.has(w)),[]);assert.ok(!words.has('입은 옷'),'the mark is never written by the phone model');
});

test('day looks db: plan, dry-run, apply, what counts, refusals, copies, permissions, index only, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'day-looks-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261130150000_photo_words','20261130150100_photo_find','20261209010000_photo_find_fast','20261211081000_photo_word_fixes','20261211230000_photo_looks'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('select pg_stat_force_next_flush()');await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const looks=(from,to,photos=true,who=OWNER,role='authenticated')=>as(role,who,c=>c.query('select public.app_day_looks($1::date,$2::date,$3) r',[from,to,photos]).then(r=>r.rows[0].r));
  const put=(ws,source,key,day,words,o={})=>pool.query('insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,taken_day,hidden_at) select $1,$2,$3,w,$4,$5,$6,$7 from unnest($8::text[]) w',[ws,source,key,o.origin||'auto',o.label||'clip:1:x',day,o.hidden?new Date():null,words]);
  const allYes=(list,skip=[])=>{for(const r of list)if(!skip.includes(r.item))assert.equal(r.value,'예',r.item);};
  const refuse=(p,message,code)=>assert.rejects(p,e=>{if(message)assert.equal(e.message,message);assert.equal(e.code,code);return true;});

  allYes((await pool.query(precheck)).rows,['recent migrations']);
  const before=(await pool.query(snapshot)).rows,plan=prepareMigration({mode:'apply',version,runId:'9',root});
  assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,[]);
  assert.equal((await run('dry-run','1')).ok,true);assert.deepEqual((await pool.query(snapshot)).rows,before);
  const applied=await run('apply','2');assert.equal(applied.ok,true,applied.summary);allYes((await pool.query(postcheck)).rows);assert.equal((await run('apply','3')).ok,false);

  await t.test('which photos count',async()=>{
   const D='2026-10-01';
   await put(WS_A,'phone','ms:1',D,['거울 셀카','실내']);                 // 2
   await put(WS_A,'phone','ms:2',D,['전신 거울','코트']);                // 2
   await put(WS_A,'phone','ms:3',D,['거울','서 있는 사람']);             // 2
   await put(WS_A,'phone','ms:4',D,['셀카','니트','청바지']);            // 1
   await put(WS_A,'phone','ms:10',D,['셀카','니트']);                    // 얼굴만 나온 셀카일 수 있어 아님
   await put(WS_A,'phone','ms:11',D,['거울','창문']);                    // 거울만
   await put(WS_A,'phone','ms:12',D,['코트','니트','청바지']);           // 옷만 찍은 사진
   await put(WS_A,'phone','ms:13',D,['거울 셀카','단체 사진']);          // 여러 사람
   await put(WS_A,'phone','ms:14',D,['거울','코트','옷가게']);           // 가게
   await put(WS_A,'phone','ms:15',null,['거울 셀카']);                   // 찍은 날 모름
   await put(WS_B,'phone','ms:1',D,['거울 셀카']);                       // 남의 것
   const got=await looks(D,D);
   assert.deepEqual(got.days,{[D]:4});assert.deepEqual(got.photos.map(p=>[p.s,p.k,p.r,p.l]),[['phone','ms:1',2,false],['phone','ms:2',2,false],['phone','ms:3',2,false],['phone','ms:4',1,false]]);
   assert.deepEqual(Object.keys(got.photos[0]).sort(),['d','k','l','r','s']);
   assert.deepEqual(await looks(D,D,false),{days:{[D]:4}});assert.deepEqual(await looks('2026-11-01','2026-11-30'),{days:{},photos:[]});
  });
  await t.test('a copy on OneDrive is one photo; a word the person removed never comes back',async()=>{
   const D='2026-10-02';
   await put(WS_A,'phone','ms:21',D,['거울 셀카']);await put(WS_A,'onedrive','od:21',D,['입은 옷'],{label:'ms:21'});
   await put(WS_A,'onedrive','od:22',D,['입은 옷'],{origin:'me',label:null});
   let got=await looks(D,D);assert.deepEqual(got.days,{[D]:2});assert.deepEqual(got.photos.map(p=>[p.k,p.r,p.l]),[['od:21',3,false],['od:22',3,false],['ms:21',2,true]]);
   await pool.query(`update public.app_photo_words set hidden_at=now() where item_key='od:21'`);assert.deepEqual((await looks(D,D)).days,{[D]:1}); // 사본에서 지움 → 폰 사진도
   await put(WS_A,'phone','ms:23',D,['거울 셀카']);await put(WS_A,'phone','ms:23',D,['입은 옷'],{hidden:true,label:'ms:23'});assert.deepEqual((await looks(D,D)).days,{[D]:1});
  });
  await t.test('looks like an outfit photo picked before (look rows only, never face rows)',async()=>{
   const D='2026-10-03',alike=(key,other,score,kind='look')=>pool.query('insert into public.app_photo_alikes(workspace_id,source,item_key,kind,other_source,other_key,score,model_ver) values ($1,$2,$3,$4,$5,$6,$7,$8)',[WS_A,'phone',key,kind,'phone',other,score,'clip:1']);
   await put(WS_A,'phone','ms:30','2026-09-01',['입은 옷'],{label:'wear'});await put(WS_A,'onedrive','od:39','2026-09-02',['입은 옷'],{label:'ms:39'});
   for(const k of ['ms:31','ms:32','ms:33','ms:34'])await put(WS_A,'phone',k,D,['서 있는 사람']);await put(WS_A,'phone','ms:35',D,['나무']);
   await alike('ms:31','ms:30',.9);await alike('ms:32','ms:30',.7);await alike('ms:33','ms:30',.95,'face');await alike('ms:34','ms:39',.9);await alike('ms:35','ms:30',.95);
   const got=await looks(D,D);assert.deepEqual(got.photos.map(p=>[p.k,p.r]),[['ms:31',1],['ms:34',1]]);
  });
  await t.test('permissions and input',async()=>{
   await refuse(looks('2026-10-01','2026-10-31',true,STRANGER),'DAY_LOOKS_NOT_ALLOWED','42501');
   await refuse(looks('2026-10-01','2026-10-31',true,OWNER,'anon'),'','42501');await refuse(looks('2026-10-01','2026-10-31',true,OWNER,'service_role'),'','42501');
   for(const a of [['2026-10-02','2026-10-01'],[null,'2026-10-01'],['2025-01-01','2026-10-01']])await refuse(looks(...a),'DAY_LOOKS_INPUT_INVALID','22023');
   await pool.query(`insert into public.app_operator_features values ('${STRANGER}','life')`);assert.deepEqual((await looks('2026-10-01','2026-10-31',true,STRANGER)).photos.map(p=>p.k),['ms:1']); // 저마다 자기 것만
  });
  await t.test('a year of photos: word index only, never the whole words table',async()=>{
   await pool.query(`insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,taken_day)
    select '${WS_A}','phone','ms:'||(1000+g),w,'auto','clip:1:x',date '2026-01-01'+(g%271) from generate_series(1,20000) g cross join lateral (values ('채움'||(g%500)),('나무'),(case when g%40=0 then '거울 셀카' else '하늘' end)) v(w)`);
   await pool.query('analyze public.app_photo_words');
   const scans=async()=>{const c=await pool.connect();try{await c.query("set stats_fetch_consistency='none'");return (await c.query("select seq_scan::int s from pg_stat_user_tables where relid='public.app_photo_words'::regclass")).rows[0].s;}finally{c.release();}};
   const a=await scans(),t0=Date.now();const got=await looks('2026-01-01','2026-10-31',false);const ms=Date.now()-t0;
   assert.ok(Object.keys(got.days).length>50);assert.equal(await scans(),a);assert.ok(ms<3000,`${ms}ms`);console.log(`day looks over 60k words: ${ms}ms`);
  });
  await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);for(const r of (await pool.query(postcheck)).rows)assert.equal(r.value,'아니오',r.item);
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});

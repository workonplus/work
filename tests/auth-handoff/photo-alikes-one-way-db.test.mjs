// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// DBSIZE130(20270101011000_photo_alikes_one_way, 요청 #3646, SQL Editor 전용): 닮은 사진 짝을 한 줄만 저장.
// 지키는 것: 두 방향을 읽는 데일리룩 함수(20270101010000)가 먼저 없으면 거절, 화면 읽기(alikeTargets)·데일리룩 후보 결과가 적용 앞뒤로 같음, 옛 폰 앱의 지우고-넣기(양쪽 다 넣음)가 실패 없이 한 줄로 모임,
//   다른 종류·출처·작업공간은 섞지 않음, 남의 작업공간 쓰기 거절·권한·RLS 그대로, 다시 적용 거절, 되돌리기.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {alikeTargets} from '../../app/photo-words-model.mjs';
const version='20270101011000',stem=version+'_photo_alikes_one_way';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

test('photo alikes one way: same reads, old phone app keeps working, boundaries kept, rollback',{timeout:120000},async t=>{
 let cluster,pool;
 const {default:EmbeddedPostgres}=await import('embedded-postgres');
 const directory=await mkdtemp(join(tmpdir(),'alikes-one-way-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex');
 cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog(){},onError(){}});
 await cluster.initialise();await cluster.start();
 try{
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query(`insert into auth.users values ('${OWNER}'), ('${STRANGER}'); grant authenticated to postgres; grant service_role to postgres;
   alter table public.app_workspace_members enable row level security;grant select on public.app_workspace_members to authenticated;
   create policy task12a_member_self_select on public.app_workspace_members for select to authenticated using (user_id = (select auth.uid()));
   create table public.app_photo_tags (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade, name text not null, unique (id, workspace_id));
   create table public.app_photo_tag_items (tag_id uuid not null, workspace_id uuid not null references public.app_workspaces(id) on delete cascade, source text not null, item_key text not null, taken_day date);
   create function public.app_my_features() returns text[] language sql stable security definer set search_path='' as $$ select case when auth.uid()='${OWNER}' then array['life'] else '{}'::text[] end $$;
   revoke all on function public.app_my_features() from public,anon,service_role;grant execute on function public.app_my_features() to authenticated;`);
  for(const f of ['20261130150000_photo_words','20261130150100_photo_find','20261209010000_photo_find_fast','20261211081000_photo_word_fixes','20261211230000_photo_looks','20261229120000_day_looks'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary,vacuum]=await Promise.all([...['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)),read('docs/ops/photo-alikes-vacuum.sql')]);
  const run=async sql=>{const c=await pool.connect();try{return await c.query(sql);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const kv=async sql=>Object.fromEntries((await pool.query(sql)).rows.map(r=>[r.item,r.value]));
  const yes=(sql,got,n)=>{const keys=[...sql.matchAll(/^-- expect: (.+) = 예$/gm)].map(m=>m[1]);assert.equal(keys.length,n);for(const k of keys)assert.equal(got[k],'예',k);};
  const as=async(sub,fn)=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub]);await c.query('set local role authenticated');const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  // 폰 앱 한 묶음(WidgetAuth.sendPhotoAlikes): 그 사진들의 줄을 지우고 한 번에 넣는다. pairs = [사진, 닮은 사진, 점수].
  const phone=(ids,pairs,ws=WS_A,sub=OWNER)=>as(sub,async c=>{
   await c.query("delete from public.app_photo_alikes where workspace_id=$1 and source='phone' and kind='look' and item_key=any($2)",[ws,ids.map(i=>'ms:'+i)]);
   if(pairs.length)await c.query(`insert into public.app_photo_alikes(workspace_id,source,item_key,kind,other_source,other_key,score,model_ver) select $1,'phone',x->>0,'look','phone',x->>1,(x->>2)::real,'clip:3' from jsonb_array_elements($2::jsonb) x`,[ws,JSON.stringify(pairs.map(([a,b,s])=>['ms:'+a,'ms:'+b,s]))]);
  });
  const rows=async()=>(await pool.query('select workspace_id,source,item_key,kind,other_source,other_key,score from public.app_photo_alikes order by 1,2,3,4,5,6')).rows;
  // 화면이 보는 닮은 사진(app/photo-words.js readAlikes와 같은 조건, 점수 순).
  const seen=async id=>{const k='ms:'+id,r=(await as(OWNER,c=>c.query("select source,item_key,other_source,other_key,score from public.app_photo_alikes where workspace_id=$1 and ((source='phone' and item_key=$2) or (other_source='phone' and other_key=$2)) order by score desc limit 40",[WS_A,k]))).rows;
   return alikeTargets(r,{source:'phone',key:k}).map(x=>x.key);};

  // 데일리룩 후보: 1은 고른 사진, 2·3·4는 1과 닮은 사진(2-1·3-1은 두 줄, 4-1은 한 줄).
  const D='2026-10-03',looks=async()=>(await as(OWNER,c=>c.query('select public.app_day_looks($1::date,$1::date,true) r',[D]))).rows[0].r;
  await pool.query(`insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,taken_day) values ('${WS_A}','phone','ms:1','입은 옷','me','wear','2026-09-01'),
   ('${WS_A}','phone','ms:2','서 있는 사람','auto','clip:1:x','${D}'),('${WS_A}','phone','ms:3','서 있는 사람','auto','clip:1:x','${D}'),('${WS_A}','phone','ms:4','서 있는 사람','auto','clip:1:x','${D}')`);

  await t.test('files: SQL Editor only, one transaction, read-only checks, invoker trigger only',()=>{
   for(const mode of ['apply','dry-run'])assert.throws(()=>prepareMigration({mode,version,runId:'1',root}),undefined,mode);
   assert.match(migration.trim(),/^begin;[\s\S]*commit;$/);
   const code=migration.replace(/--.*$/gm,'').replace(/insert into supabase_migrations[\s\S]*?\]\);/,'');
   assert.doesNotMatch(code,/\bgrant\b|create policy|security definer|rtw_|\bcascade\b|\bdrop\b|\balter\b|\btruncate\b/i);
   for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(sql.replace(/--.*$/gm,'').replace(/'[^']*'/g,"''"),/\b(insert|update|delete|create|drop|alter|begin|commit)\b/i);
   assert.equal(vacuum.trim(),'vacuum (full, analyze) public.app_photo_alikes;');
   assert.equal(summary.trim().split('\n').length,3);
  });

  // 겹친 짝 1-2, 1-3 / 한쪽만 4-1 / 종류·출처가 다른 비슷한 줄 / 다른 작업공간의 거꾸로 줄.
  await phone([1,2,3],[[1,2,.9],[2,1,.9],[1,3,.88],[3,1,.88]]);await phone([4],[[4,1,.86]]);
  await pool.query(`insert into public.app_photo_alikes(workspace_id,source,item_key,kind,other_source,other_key,score,model_ver) values
   ('${WS_A}','phone','ms:2','face','phone','ms:1',.9,'clip:3'),('${WS_A}','gdrive','ms:1','look','phone','ms:4',.9,'clip:3'),('${WS_B}','phone','ms:1','look','phone','ms:4',.7,'clip:3')`);
  await t.test('order: refused until the day looks function reads both ways',async()=>{
   assert.equal((await kv(precheck))['day looks reads both ways'],'아니오');const was=await rows();
   await assert.rejects(run(migration),/PHOTO_ALIKES_PREREQUISITE_CHANGED/);assert.deepEqual(await rows(),was);
   await run(await read('supabase/migrations/20270101010000_day_looks_both_ways.sql'));
  });
  const picked=await looks();assert.deepEqual(picked.photos.map(p=>p.k),['ms:2','ms:3','ms:4']);
  const pre=await kv(precheck),before=await rows(),views=await Promise.all([1,2,3,4].map(seen));
  await t.test('precheck yes; a changed table stops and changes nothing',async()=>{
   yes(precheck,pre,6);assert.equal(pre['rows to delete'],'2');await pool.query(snapshot);
   await pool.query('alter table public.app_photo_alikes disable row level security');
   await assert.rejects(run(migration),/PHOTO_ALIKES_PREREQUISITE_CHANGED/);
   await pool.query('alter table public.app_photo_alikes enable row level security');
   assert.deepEqual(await rows(),before);
  });
  await t.test('apply: one row per pair, the screen sees the same photos, grants and policies same, second apply refused',async()=>{
   await run(migration);
   const post=await kv(postcheck);yes(postcheck,post,5);
   assert.equal(post['policy and grant hash'],pre['policy and grant hash']);
   assert.equal((await rows()).length,before.length-2);
   assert.deepEqual(await Promise.all([1,2,3,4].map(seen)),views);assert.deepEqual(await looks(),picked);
   await assert.rejects(run(migration),/PHOTO_ALIKES_PREREQUISITE_CHANGED/);
   await pool.query(vacuum);assert.equal((await rows()).length,before.length-2);
  });
  await t.test('old phone app: sends both ways in one batch and later batches, never fails, stays one row; recompute refreshes',async()=>{
   await phone([11,12],[[11,12,.95],[12,11,.95]]);
   assert.deepEqual([await seen(11),await seen(12)],[['ms:12'],['ms:11']]);
   await phone([13],[[13,11,.9],[13,12,.85]]);
   // 같은 묶음을 다시 보내도(실패 뒤 다시) 겹침 오류 없이 같은 결과.
   await phone([11,12],[[11,12,.95],[11,13,.9],[12,11,.95],[12,13,.85]]);
   assert.deepEqual(await Promise.all([11,12,13].map(seen)),[['ms:12','ms:13'],['ms:11','ms:13'],['ms:11','ms:12']]);
   // 모든 사진을 처음부터 다시 계산(큰 번호부터, 새 점수).
   await phone([13],[]);await phone([12],[[12,13,.6]]);await phone([11],[[11,12,.7],[11,13,.65]]);
   assert.deepEqual(await Promise.all([11,12,13].map(seen)),[['ms:12','ms:13'],['ms:11','ms:13'],['ms:11','ms:12']]);
   assert.equal((await kv(postcheck))['no pair twice'],'예');
   assert.equal((await rows()).filter(r=>/^ms:1[123]$/.test(r.item_key)).length,3);
   // 종류가 다르면 다른 줄.
   await as(OWNER,c=>c.query("insert into public.app_photo_alikes(workspace_id,source,item_key,kind,other_source,other_key,score,model_ver) values ($1,'phone','ms:12','face','phone','ms:11',.5,'clip:3')",[WS_A]));
  });
  await t.test('boundaries: another workspace, anon and service_role stay refused; same row twice is still an error',async()=>{
   await assert.rejects(phone([21],[[21,22,.9]],WS_A,STRANGER),{code:'42501'});
   // 남의 작업공간에 거꾸로 짝이 있어도 내 줄은 들어간다(서로 영향 없음).
   await phone([4],[[4,1,.7]]);assert.ok((await seen(4)).includes('ms:1'));
   for(const role of ['anon','service_role']){const c=await pool.connect();try{await c.query('begin; set local role '+role);await assert.rejects(c.query('select 1 from public.app_photo_alikes'),{code:'42501'});}finally{await c.query('rollback');c.release();}}
   const twice=()=>as(OWNER,c=>c.query("insert into public.app_photo_alikes(workspace_id,source,item_key,kind,other_source,other_key,score,model_ver) values ($1,'phone','ms:31','look','phone','ms:32',.5,'clip:3')",[WS_A]));
   await twice();await assert.rejects(twice(),{code:'23505'});
  });
  await t.test('rollback twice: both ways go in again, then can apply again',async()=>{
   await run(rollbackSQL);await run(rollbackSQL);
   await phone([41,42],[[41,42,.9],[42,41,.9]]);
   assert.equal((await kv(precheck))['rows to delete'],'1');
   await run(migration);yes(postcheck,await kv(postcheck),5);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

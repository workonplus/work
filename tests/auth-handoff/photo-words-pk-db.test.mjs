// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// DBSIZE130(20261220013000_photo_words_pk, 요청 #3646, SQL Editor 전용): 찾는 말 표의 기본 키를 (작업공간, 출처, 사진 열쇠, 낱말)로, id 칸·안 쓰는 낱말 색인 지움, 따로 한 줄 VACUUM FULL.
// 지키는 것: 찾기 답 같음·색인 탐, 옛·새 폰 앱과 새 화면의 요청 모양, 자동 말 트리거, 주인만(RLS)·칸 권한 그대로, 줄어듦, 모양이 다르면 멈춤, 되돌리기.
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
const version='20261220013000',stem=version+'_photo_words_pk';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

// 앨범 표(시험용 최소본) + 작업공간 소속 읽기(자기 줄만). 정책은 지금 저장소의 마지막 판(20261219060000 주인 확인 한 번)과 같은 모양.
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  alter table public.app_workspace_members enable row level security;
  grant select on public.app_workspace_members to authenticated;
  create policy task12a_member_self_select on public.app_workspace_members for select to authenticated using (user_id = (select auth.uid()));
  create table public.app_photo_tags (id uuid primary key default gen_random_uuid(), workspace_id uuid not null, name text not null);
  create table public.app_photo_tag_items (id uuid primary key default gen_random_uuid(), tag_id uuid not null, workspace_id uuid not null, source text not null, item_key text not null, taken_day date);
  create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path to '' as
    $$ select wm.workspace_id from public.app_workspace_members wm where wm.user_id = (select auth.uid()) and wm.role = 'owner' $$;
  revoke all on function private.app_my_owner_workspaces() from public;
  grant execute on function private.app_my_owner_workspaces() to authenticated;`;
const ownerOnce=`
  drop policy photo_words_owner_all on public.app_photo_words;
  create policy photo_words_owner_all on public.app_photo_words for all to authenticated
    using (workspace_id = any (array(select private.app_my_owner_workspaces())))
    with check (workspace_id = any (array(select private.app_my_owner_workspaces())));
  drop index public.app_photo_words_item_idx;`;
const seed=`
  insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,score,taken_day)
   select w,'phone','ms:'||(1000000000+g/9),'채움'||(g*37%997),'auto','clip:2:'||(g*37%997),0.31,date '2020-01-01'+(g/90%2000) from generate_series(1,18000) g, (values ('${WS_A}'::uuid),('${WS_B}'::uuid)) v(w);
  insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,taken_day) values
   ('${WS_A}','phone','ms:1','가짜개','auto','clip:1:1','2026-10-03'),('${WS_A}','phone','ms:1','가짜바다','me',null,'2026-10-03'),
   ('${WS_A}','gdrive','gd:f2','ABC가나','me',null,'2026-09-01'),('${WS_A}','onedrive','od:3','가짜개','auto','clip:1:1',null),
   ('${WS_B}','phone','ms:9','가짜개','me',null,'2026-10-05');
  update public.app_photo_words set hidden_at=now() where item_key='od:3';
  analyze public.app_photo_words;`;
const QUESTIONS=[[OWNER,['가짜개']],[OWNER,['가짜']],[OWNER,['가짜개','가짜바다']],[OWNER,['abc']],[OWNER,[],'2026-09-01','2026-12-31'],[OWNER,['채움1']],[OWNER,['채움'],null,null,7],[STRANGER,['가짜개']],[STRANGER,['채움1']]];

test('photo words natural key: same answers, app request shapes, owner boundary, smaller files, guards, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-words-pk-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','autovacuum=off'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const m of ['20261130150000_photo_words','20261130150100_photo_find','20261209010000_photo_find_fast','20261211081000_photo_word_fixes'])await pool.query(await read('supabase/migrations/'+m+'.sql'));
  await pool.query(ownerOnce);await pool.query(seed);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,vacuum,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','vacuum.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const run=async sql=>{const c=await pool.connect();try{return await c.query(sql);}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const kv=async sql=>Object.fromEntries((await readOnly(sql)).map(r=>[r.item,r.value]));
  const yes=(sql,got)=>{const all=[...sql.matchAll(/^-- expect: (.+) = (예|기록)$/gm)];assert.deepEqual(Object.keys(got).sort(),all.map(m=>m[1]).sort());for(const m of all)if(m[2]==='예')assert.equal(got[m[1]],'예',m[1]);};
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('select pg_stat_force_next_flush()');await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn);
  const answers=()=>Promise.all(QUESTIONS.map(([sub,w,from=null,to=null,n=null])=>as('authenticated',sub,c=>c.query('select public.app_photo_find($1::text[],$2::date,$3::date,$4::integer) r',[w,from,to,n]).then(r=>r.rows[0].r))));
  const size=async()=>(await pool.query("select pg_relation_size('public.app_photo_words')::int heap, pg_indexes_size('public.app_photo_words')::int idx")).rows[0];
  const snap=async()=>(await readOnly(snapshot));
  const data=async()=>(await pool.query('select md5(string_agg(concat_ws(chr(1),workspace_id,source,item_key,word,origin,label,score,hidden_at,taken_day,created_at,updated_at,word_key),chr(2) order by workspace_id,source,item_key,word collate "C")) h from public.app_photo_words')).rows[0].h;
  // 폰 앱(새 판·옛 판 같음)이 보내는 넣기: JSON 묶음 + on_conflict 네 칸 + 겹침 무시(PostgREST가 만드는 SQL 모양).
  const FIELDS='workspace_id,source,item_key,word,origin,label,score,taken_day';
  const phonePost=(sub,rows)=>as('authenticated',sub,c=>c.query(`with p as (select $1::json j) insert into public.app_photo_words(${FIELDS}) select ${FIELDS} from p, json_to_recordset(p.j) as _(workspace_id uuid,source text,item_key text,word text,origin text,label text,score real,taken_day date) on conflict(workspace_id,source,item_key,word) do nothing`,[JSON.stringify(rows)]).then(r=>r.rowCount));
  const auto=(key,word,ws=WS_A)=>({workspace_id:ws,source:'phone',item_key:key,word,origin:'auto',label:'clip:2:5',score:0.3,taken_day:'2026-10-03'});
  // 새 화면(app/photo-words.js): 네 칸으로 한 줄.
  const COLS='source,item_key,word,origin,hidden_at,created_at';
  const patch=(sub,key,word,set,ws=WS_A)=>as('authenticated',sub,c=>c.query(`update public.app_photo_words set ${set}, updated_at=now() where workspace_id=$1 and source='phone' and item_key=$2 and word=$3 returning ${COLS}`,[ws,key,word]).then(r=>r.rows));
  const words=key=>pool.query("select word,origin,(hidden_at is not null) h from public.app_photo_words where workspace_id=$1 and item_key=$2 order by word collate \"C\"",[WS_A,key]).then(r=>r.rows.map(x=>`${x.word}:${x.origin}${x.h?':h':''}`));
  const plan=async(sub,sql)=>as('authenticated',sub,async c=>{await c.query('set local enable_seqscan=off');return (await c.query('explain '+sql)).rows.map(r=>r['QUERY PLAN']).join('\n');});
  const flow=async tag=>{
   const k='ms:flow'+tag;
   assert.equal(await phonePost(OWNER,[auto(k,'가'),auto(k,'나'),auto(k,'가')]),2);
   assert.equal(await phonePost(OWNER,[auto(k,'가'),auto(k,'다')]),1);                          // 겹침 무시
   assert.equal((await patch(OWNER,k,'가','hidden_at=now()')).length,1);                        // 자동 말 숨김
   assert.equal(await phonePost(OWNER,[auto(k,'가')]),0);                                       // 숨긴 말은 다시 안 붙음
   assert.equal((await patch(OWNER,k,'가',"hidden_at=null, origin='me'"))[0].origin,'me');      // 되살리기
   assert.equal((await patch(OWNER,k,'가',"word='라'"))[0].word,'라');                          // 이름 바꾸기
   await assert.rejects(patch(OWNER,k,'라',"word='나'"),{code:'23505'});                         // 있는 말로는 못 바꿈(화면은 그전에 걸러 삭제로 바꿈)
   assert.equal(await owner(c=>c.query("delete from public.app_photo_words where workspace_id=$1 and source='phone' and item_key=$2 and word='나'",[WS_A,k]).then(r=>r.rowCount)),1);
   assert.deepEqual(await words(k),['다:auto','라:me']);
   // 남은 남: 읽기·고치기·삭제 0줄, 남의 작업공간에 넣기 거절.
   assert.equal((await patch(STRANGER,k,'다',"hidden_at=now()")).length,0);
   assert.equal(await stranger(c=>c.query('select 1 from public.app_photo_words where workspace_id=$1',[WS_A]).then(r=>r.rowCount)),0);
   assert.equal(await stranger(c=>c.query('delete from public.app_photo_words where workspace_id=$1',[WS_A]).then(r=>r.rowCount)),0);
   await assert.rejects(phonePost(STRANGER,[auto(k,'마')]),{code:'42501'});
   for(const role of ['anon','service_role'])await assert.rejects(as(role,null,c=>c.query('select 1 from public.app_photo_words limit 1')),{code:'42501'});
   await assert.rejects(patch(OWNER,k,'다',"item_key='ms:x'"),{code:'42501'});
   await pool.query('delete from public.app_photo_words where item_key=$1',[k]);await pool.query("delete from public.app_photo_word_fixes");
  };

  await t.test('files: SQL Editor only, one transaction, read-only checks, vacuum is one statement, three summary lines',()=>{
   for(const mode of ['apply','dry-run'])assert.throws(()=>prepareMigration({mode,version,runId:'1',root}),undefined,mode);
   for(const sql of [migration,rollbackSQL])assert.match(sql.trim(),/^begin;[\s\S]*commit;$/);
   const strip=s=>s.replace(/--.*$/gm,'').replace(/'[^']*'/g,"''");
   assert.doesNotMatch(strip(migration),/\bgrant\b|create policy|alter policy|drop policy|security definer|\brtw_|\bcascade\b/i);
   for(const sql of [precheck,postcheck,snapshot])assert.doesNotMatch(strip(sql),/\b(insert|update|delete|create|drop|alter|begin|commit|vacuum)\b/i);
   assert.equal(strip(vacuum).trim(),'vacuum (full, analyze) public.app_photo_words;');
   assert.equal(summary.trim().split('\n').filter(l=>/^(무엇이 바뀌나|잘못되면|되돌리는 법):/.test(l)).length,3);
  });

  const snapBefore=await snap(),pre=await kv(precheck),before=await answers(),dataBefore=await data(),sizeBefore=await size();
  await t.test('before: checks yes, request shapes work (new screen runs on the old table too)',async()=>{yes(precheck,pre);await flow('0');
   // 지울 낱말 색인은 찾기·자동 말 트리거·고치기 어디에서도 타지 않는다(찾기는 word_key 색인).
   const used=Object.fromEntries((await run("set stats_fetch_consistency='none'; select indexrelname n, idx_scan::int s from pg_stat_user_indexes where relname='app_photo_words'")).at(-1).rows.map(r=>[r.n,r.s]));
   assert.equal(used.app_photo_words_word_idx,0);assert.ok(used.app_photo_words_key_idx>0,JSON.stringify(used));assert.ok(used.app_photo_words_unique>0);});
  await t.test('guards: changed key, a foreign key or view on id, an unknown function stop everything',async()=>{
   const stop=async(make,undo)=>{await pool.query(make);await assert.rejects(run(migration),/PHOTO_WORDS_PK_PREREQUISITE_CHANGED/,make);await pool.query(undo);};
   await stop('create table public.zz_ref(w uuid references public.app_photo_words(id))','drop table public.zz_ref');
   await stop('create view public.zz_view as select id from public.app_photo_words','drop view public.zz_view');
   await stop("create function private.zz_fn() returns void language plpgsql as $f$ begin perform id from public.app_photo_words; end $f$",'drop function private.zz_fn()');
   await stop('alter index public.app_photo_words_word_idx rename to zz_idx','alter index public.zz_idx rename to app_photo_words_word_idx');
   assert.deepEqual(await snap(),snapBefore);
  });
  await t.test('cause: the unique index belongs to a constraint, so USING INDEX is refused',async()=>{
   await assert.rejects(run('begin; alter table public.app_photo_words drop constraint app_photo_words_pkey; alter table public.app_photo_words add constraint app_photo_words_pkey primary key using index app_photo_words_unique; commit;'),/already associated with a constraint/);
  });
  await t.test('apply: postcheck yes, same grants/policies/triggers, same rows and answers, request shapes work, second apply stops',async()=>{
   await run(migration);
   const post=await kv(postcheck);yes(postcheck,post);
   for(const k of ['photo words rows','photo words grants hash','photo words policies hash','photo words triggers hash'])assert.equal(post[k],pre[k],k);
   assert.equal(await data(),dataBefore);assert.deepEqual(await answers(),before);
   await flow('1');
   await assert.rejects(run(migration),/PHOTO_WORDS_PK_PREREQUISITE_CHANGED/);
   await assert.rejects(owner(c=>c.query('select id from public.app_photo_words limit 1')),{code:'42703'}); // 옛 화면 — 그래서 앞 PR 배포가 먼저다
  });
  await t.test('vacuum full: smaller heap and indexes, everything still the same',async()=>{
   await pool.query(vacuum);
   const after=await size();
   assert.ok(after.heap<sizeBefore.heap*0.95,`heap ${sizeBefore.heap} → ${after.heap}`);
   assert.ok(after.idx<sizeBefore.idx*0.7,`index ${sizeBefore.idx} → ${after.idx}`);
   yes(postcheck,await kv(postcheck));
   assert.equal(await data(),dataBefore);assert.deepEqual(await answers(),before);await flow('2');
  });
  await t.test('plans: one photo, several photos and one row use the new key; find uses word_key; nothing could use the dropped index',async()=>{
   const W=`workspace_id='${WS_A}' and source='phone'`;
   for(const q of [`select word from public.app_photo_words where ${W} and item_key='ms:1'`,`select word from public.app_photo_words where ${W} and item_key in ('ms:1','ms:2') and hidden_at is null`,`delete from public.app_photo_words where ${W} and item_key='ms:1' and word='가짜개'`])
    assert.match(await plan(OWNER,q),/app_photo_words_pkey/);
   assert.match(await plan(OWNER,`select item_key from public.app_photo_words where workspace_id=any(array(select private.app_my_owner_workspaces())) and hidden_at is null and word_key ~>=~ '가짜' and word_key ~<~ ('가짜'||chr(1114111))`),/app_photo_words_key_idx/);
   assert.deepEqual((await pool.query("select proname from pg_proc where prosrc ~ '\\mapp_photo_words\\M' and prosrc ~ 'lower\\((pw|x|p)\\.word\\)' and prosrc !~ 'p\\.item_key = new\\.item_key'")).rows,[]);
  });
  await t.test('rollback: old keys, index and id back, rows the same, second rollback stops, can apply again',async()=>{
   await run(rollbackSQL);
   const strip=rows=>rows.map(r=>JSON.stringify(r)).sort();
   assert.deepEqual(strip(await snap()),strip(snapBefore));
   assert.equal(await data(),dataBefore);
   assert.deepEqual((await pool.query('select count(*)::int n, count(distinct id)::int d from public.app_photo_words')).rows.map(r=>r.n===r.d),[true]);
   yes(precheck,await kv(precheck));await flow('3');
   await assert.rejects(run(rollbackSQL),/PHOTO_WORDS_PK_ROLLBACK_PREREQUISITE_CHANGED/);
   await run(migration);await pool.query(vacuum);yes(postcheck,await kv(postcheck));
   assert.equal(await data(),dataBefore);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

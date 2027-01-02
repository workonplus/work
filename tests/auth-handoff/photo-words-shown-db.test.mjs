// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic(가짜 열쇠, 사전 낱말).
// 이슈 5626번(20270217000000_photo_words_shown, 설계 docs/design/photo-clip-words.md 15절): 믿을 수 없는 자동 말은 찾기에 쓰지 않는다.
// 지킬 것: ① 고치기 전에는 옛 인식기·낮은 점수·빼는 낱말이 찾기에 걸린다(원인 재현). ② 적용 뒤 걸리지 않고, 내 말·높은 점수·글자 말·앨범 이름은 그대로 걸린다.
// ③ 새 모델이 옛 인식기와 같은 말을 내면 그 줄이 새 결과가 된다(지운 말·내 말은 그대로). ④ 줄은 하나도 지우지 않고, 권한·주인만·입력 검사 그대로, 되돌리면 전과 같다.
// ⑤ 24만 줄에서도 색인으로만 읽고 빠르다(규칙 함수가 질의 안으로 풀려 들어간다). ⑥ 빼는 낱말은 app/photo-labels/ko-dict-off.tsv와 같다.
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
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270217000000',name='photo_words_shown',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  create table if not exists public.app_operator_features(workspace_id uuid not null,feature text not null,primary key(workspace_id,feature));
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from public,anon,authenticated,service_role;
  create or replace function private.app_workspace_has_feature(p_workspace uuid,p_feature text) returns boolean language sql stable security definer set search_path='' as
   $$ select exists(select 1 from public.app_operator_features f where f.workspace_id=p_workspace and f.feature=p_feature) $$;
  create or replace function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as
   $$ select m.workspace_id from public.app_workspace_members m where m.user_id=(select auth.uid()) and m.role='owner' $$;
  grant execute on function private.app_workspace_has_feature(uuid,text),private.app_my_owner_workspaces() to authenticated;
  alter table public.app_workspace_members enable row level security;
  grant select on public.app_workspace_members to authenticated;
  create policy task12a_member_self_select on public.app_workspace_members for select to authenticated using (user_id = (select auth.uid()));
  create table public.app_photo_tags (id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    name text not null, cover_key text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (id, workspace_id));
  create table public.app_photo_tag_items (id uuid primary key default gen_random_uuid(), tag_id uuid not null, workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
    source text not null check (source in ('onedrive','upload','phone')), item_key text not null, taken_day date, created_at timestamptz not null default now(),
    foreign key (tag_id, workspace_id) references public.app_photo_tags(id, workspace_id) on delete cascade, unique (tag_id, source, item_key));
  alter table public.app_photo_tags enable row level security;
  alter table public.app_photo_tag_items enable row level security;
  revoke all on table public.app_photo_tags from public, anon, authenticated, service_role;
  revoke all on table public.app_photo_tag_items from public, anon, authenticated, service_role;
  grant select, delete on table public.app_photo_tags to authenticated;
  grant insert (workspace_id, name, cover_key) on table public.app_photo_tags to authenticated;
  grant select, delete on table public.app_photo_tag_items to authenticated;
  grant insert (tag_id, workspace_id, source, item_key, taken_day) on table public.app_photo_tag_items to authenticated;
  create policy photo_tags_owner_all on public.app_photo_tags for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  create policy photo_tag_items_owner_all on public.app_photo_tag_items for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));`;

test('photo words shown db: cause reproduced, one rule for find, new model takes over, owner only, quick, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-shown-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261130150000_photo_words','20261130150100_photo_find','20261209010000_photo_find_fast','20261211081000_photo_word_fixes'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  // 운영과 같은 정책(주인 확인은 질의마다 한 번, 20261219060000_rls_owner_once).
  await pool.query(`drop policy photo_words_owner_all on public.app_photo_words;
   create policy photo_words_owner_all on public.app_photo_words for all to authenticated using (workspace_id = any (array(select private.app_my_owner_workspaces()))) with check (workspace_id = any (array(select private.app_my_owner_workspaces())))`);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const off=(await read('app/photo-labels/ko-dict-off.tsv')).split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>l.split('\t'));
  const T=Number(/w\.score < ([0-9.]+) /.exec(migration)[1]);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn);
  const find=(words,{from=null,to=null,sub=OWNER,role='authenticated'}={})=>as(role,sub,c=>c.query('select public.app_photo_find($1::text[],$2::date,$3::date,null) r',[words,from,to])).then(r=>r.rows[0].r.items.map(i=>i.k).sort());
  const add=(key,word,origin,label,score,ws=WS_A)=>pool.query("insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,score,taken_day) values ($1,'phone',$2,$3,$4,$5,$6,'2026-10-03')",[ws,key,word,origin,label,score]);
  const phone=(key,word,label,score)=>owner(c=>c.query("insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,score,taken_day) values ($1,'phone',$2,$3,'auto',$4,$5,'2026-10-03') on conflict (workspace_id,source,item_key,word) do nothing",[WS_A,key,word,label,score]));
  const row=(key,word)=>pool.query('select word,origin,label,round(score::numeric,3)::float s,hidden_at is not null hidden from public.app_photo_words where item_key=$1 and lower(word)=lower($2)',[key,word]).then(r=>r.rows);
  const [offId,offWord]=off.find(r=>r[2]==='role');
  await add('ms:1','안경','auto','mlkit:41',0.9);
  await add('ms:2','안경','auto','clip:1:clothing-0139',T+0.01);
  await add('ms:3','안경','auto','clip:1:clothing-0139',T/2);
  await add('ms:4','안경','me',null,null);
  await add('ms:5','안경','auto','ocr:1',1);
  await add('ms:6',offWord,'auto','clip:1:'+offId,0.9);
  await add('ms:7',offWord,'me',null,null);
  await add('ms:8',offWord,'auto','ocr:1',1);
  await add('ms:9','안경','auto','clip:1:clothing-0139',0.9,WS_B);
  await add('ms:10','안경','auto','mlkit:41',0.9);await pool.query("update public.app_photo_words set hidden_at=now() where item_key='ms:10'");
  await add('ms:11','안경','auto','mlkit:41',0.9);await pool.query("update public.app_photo_words set origin='me' where item_key='ms:11'");
  await pool.query(`with t as (insert into public.app_photo_tags(workspace_id,name) values ('${WS_A}','안경 앨범') returning id) insert into public.app_photo_tag_items(tag_id,workspace_id,source,item_key,taken_day) select id,'${WS_A}'::uuid,'phone','ms:12','2026-10-03'::date from t`);
  // 24만 줄: 사진 3만 장 × 8줄(운영 크기쯤), 옛 인식기 1만 줄 섞음. '채움'은 한 낱말에 많이 걸리는 경우.
  await pool.query(`insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,score,taken_day)
   select '${WS_A}','phone','ms:'||(100000+g),case when k=0 then '채움' else '말'||((g*7+k)%4000) end,'auto',case when k=1 and g%3=0 then 'mlkit:1' else 'clip:1:food-'||lpad((1+(g+k)%999)::text,4,'0') end,power(random(),3)::real,date '2020-01-01'+(g%2000)
     from generate_series(1,30000) g,generate_series(0,7) k on conflict do nothing`);
  await pool.query('vacuum analyze public.app_photo_words');
  const count=async()=>(await pool.query('select count(*)::int n from public.app_photo_words')).rows[0].n;
  const rowsBefore=await count(),before=(await pool.query(snapshot)).rows;
  const all=['ms:1','ms:11','ms:12','ms:2','ms:3','ms:4','ms:5'],good=['ms:11','ms:12','ms:2','ms:4','ms:5'];

  await t.test('approval plan: expanded rules, full flow, only the known trigger function is definer',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,1);
   assert.match(toDryRun(migration),/rollback;\s*$/);
  });
  await t.test('cause: old words, tiny scores and unseeable words are found before',async()=>{
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   assert.deepEqual(await find(['안경']),all);
   assert.deepEqual(await find([offWord]),['ms:6','ms:7','ms:8']);
   await phone('ms:1','안경','clip:1:clothing-0139',0.8);
   assert.equal((await row('ms:1','안경'))[0].label,'mlkit:41','새 결과가 버려졌다');
  });
  await t.test('dry-run leaves everything; apply passes postcheck, second apply refused, no row changed',async()=>{
   assert.equal((await run('dry-run','9981')).ok,true);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9982');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9983')).ok,false);
   assert.equal(await count(),rowsBefore);
  });
  await t.test('find uses only words that can be trusted; mine, text in the photo and albums stay',async()=>{
   assert.deepEqual(await find(['안경']),good);
   assert.deepEqual(await find([offWord]),['ms:7','ms:8']);
   assert.deepEqual(await find([],{from:'2026-10-03',to:'2026-10-03'}),[...all,'ms:6','ms:7','ms:8'].sort(),'날짜로만 찾을 때는 사진이 빠지지 않는다');
   assert.deepEqual(await find(['안경'],{sub:STRANGER}),['ms:9']);
  });
  await t.test('the list of words left out equals ko-dict-off.tsv',async()=>{
   const body=(await pool.query("select prosrc from pg_proc where oid='public.app_photo_word_shown(public.app_photo_words)'::regprocedure")).rows[0].prosrc;
   assert.deepEqual([...body.matchAll(/'([a-z]+-\d{4})'/g)].map(m=>m[1]),off.map(r=>r[0]));
  });
  await t.test('the new model takes over an old row; removed words and my words stay as they are',async()=>{
   await phone('ms:1','안경','clip:2:clothing-0139',0.8);
   assert.deepEqual(await row('ms:1','안경'),[{word:'안경',origin:'auto',label:'clip:2:clothing-0139',s:0.8,hidden:false}]);
   await phone('ms:10','안경','clip:2:clothing-0139',0.8);
   assert.equal((await row('ms:10','안경'))[0].label,'mlkit:41');assert.equal((await row('ms:10','안경'))[0].hidden,true);
   await phone('ms:11','안경','clip:2:clothing-0139',0.8);
   assert.equal((await row('ms:11','안경'))[0].origin,'me');
   await phone('ms:13','안경','ocr:1',1);assert.equal((await row('ms:13','안경')).length,1);
   // 고친 말 짝·자주 지운 말은 전과 같다.
   await owner(c=>c.query('select public.app_photo_word_learn($1,$2,$3)',[WS_A,'헛것','가짜꽃']));
   await phone('ms:14','헛것','clip:2:food-0001',0.9);
   assert.equal((await row('ms:14','가짜꽃')).length,1);assert.equal((await row('ms:14','헛것')).length,0);
   await add('ms:15','가짜꽃','me',null,null);await phone('ms:15','헛것','clip:2:food-0001',0.9);
   assert.equal((await pool.query("select count(*)::int n from public.app_photo_words where item_key='ms:15'")).rows[0].n,1);
   await pool.query(`insert into public.app_photo_word_fixes(workspace_id,from_word,hides) values ('${WS_A}','자꾸지움',3)`);
   await phone('ms:16','자꾸지움','clip:2:food-0001',0.9);assert.equal((await row('ms:16','자꾸지움')).length,0);
  });
  await t.test('240k rows: the rule is inlined, the word index is used, each find is far under the 8 s limit',async()=>{
   const plan=(await owner(c=>c.query(`explain (analyze,format text) select x.item_key from public.app_photo_words x where x.workspace_id='${WS_A}' and x.hidden_at is null and x.word_key ~>=~ '채움' and x.word_key ~<~ ('채움'||chr(1114111)) and public.app_photo_word_shown(x)`))).rows.map(r=>r['QUERY PLAN']).join('\n');
   assert.match(plan,/app_photo_words_key_idx/);assert.doesNotMatch(plan,/app_photo_word_shown|Seq Scan on app_photo_words/);
   const ms=[];for(const w of ['채움','말1','말'])for(let i=0;i<3;i++){const a=performance.now();await find([w]);ms.push(Math.round(performance.now()-a));}
   t.diagnostic('ms 채움(3만 줄)·말1·말(21만 줄): '+ms.join(' '));
   assert.ok(Math.max(...ms)<4000,ms.join(' '));
  });
  await t.test('guards: anon and service_role refused everywhere, strangers cannot see the owner rows through the rule',async()=>{
   for(const role of ['anon','service_role']){
    await assert.rejects(find(['안경'],{role,sub:''}),{code:'42501'});
    await assert.rejects(as(role,'',c=>c.query('select public.app_photo_word_shown(null::public.app_photo_words)')),{code:'42501'});
   }
   const seen=await as('authenticated',STRANGER,c=>c.query('select x.item_key from public.app_photo_words x where public.app_photo_word_shown(x)'));
   assert.deepEqual(seen.rows.map(r=>r.item_key),['ms:9']);
   await assert.rejects(find([]),{code:'22023'});await assert.rejects(find(['가'.repeat(31)]),{code:'22023'});
  });
  await t.test('rollback returns to the snapshot and the old answers; rows stay',async()=>{
   const n=await count();await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.equal(await count(),n);
   assert.deepEqual(await find([offWord]),['ms:6','ms:7','ms:8']);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

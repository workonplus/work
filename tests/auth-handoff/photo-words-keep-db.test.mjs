// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic(가짜 열쇠, 사전 낱말).
// 이슈 5626번 고침(20270222000000_photo_words_keep, 설계 docs/design/photo-clip-words.md 15-5절).
// 지킬 것: ① 고치기 전에는 옛 인식기의 '하늘'이 안 걸리고 사진 전체로 붙인 '안경 쓴 사람'이 걸린다. ② 적용 뒤 반대. 뺀 옛 낱말·낮은 점수·내 말·지운 말은 그대로.
// ③ 점수 낮은 새 결과가 살린 옛 줄을 덮지 않고, 얼굴 자리 결과(판 2)는 판 1의 줄을 대신한다. ④ 권한·줄 그대로, 되돌리면 전과 같다. ⑤ 24만 줄에서 '하늘' 5천 줄 찾기가 빠르다.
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
const version='20270222000000',name='photo_words_keep',stem=version+'_'+name;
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

test('photo words keep db: big old words come back, whole-photo face words go, trigger keeps good rows, quick, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-keep-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261130150000_photo_words','20261130150100_photo_find','20261209010000_photo_find_fast','20261211081000_photo_word_fixes','20270217000000_photo_words_shown'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  // 운영과 같은 정책(주인 확인은 질의마다 한 번, 20261219060000_rls_owner_once).
  await pool.query(`drop policy photo_words_owner_all on public.app_photo_words;
   create policy photo_words_owner_all on public.app_photo_words for all to authenticated using (workspace_id = any (array(select private.app_my_owner_workspaces()))) with check (workspace_id = any (array(select private.app_my_owner_workspaces())))`);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn);
  const find=(words,{from=null,to=null,sub=OWNER,role='authenticated'}={})=>as(role,sub,c=>c.query('select public.app_photo_find($1::text[],$2::date,$3::date,null) r',[words,from,to])).then(r=>r.rows[0].r.items.map(i=>i.k).sort());
  const add=(key,word,origin,label,score,ws=WS_A)=>pool.query("insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,score,taken_day) values ($1,'phone',$2,$3,$4,$5,$6,'2026-10-03')",[ws,key,word,origin,label,score]);
  const phone=(key,word,label,score)=>owner(c=>c.query("insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,score,taken_day) values ($1,'phone',$2,$3,'auto',$4,$5,'2026-10-03') on conflict (workspace_id,source,item_key,word) do nothing",[WS_A,key,word,label,score]));
  const row=(key,word)=>pool.query('select word,origin,label,round(score::numeric,3)::float s,hidden_at is not null hidden from public.app_photo_words where item_key=$1 and lower(word)=lower($2)',[key,word]).then(r=>r.rows);
  const label=async(key,word)=>(await row(key,word)).map(r=>r.label);
  await add('ms:1','하늘','auto','mlkit:5',0.9);
  await add('ms:2','하늘','auto','clip:1:nature-0068',0.5);
  await add('ms:3','하늘','auto','clip:1:nature-0068',0.005);
  await add('ms:4','하늘','me',null,null);
  await add('ms:5','하늘','auto','mlkit:5',0.9);await pool.query("update public.app_photo_words set hidden_at=now() where item_key='ms:5'");
  await add('ms:6','재킷','auto','mlkit:7',0.9);
  await add('ms:7','안경 쓴 사람','auto','clip:1:person-0049',0.6);
  await add('ms:8','안경 쓴 사람','me',null,null);
  await add('ms:9','하늘','auto','mlkit:5',0.9,WS_B);
  // 24만 줄에 옛 인식기 '하늘' 5천 줄(운영과 같은 크기쯤).
  await pool.query(`insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,score,taken_day)
   select '${WS_A}','phone','ms:'||(100000+g),case when k=0 and g%6=0 then '하늘' else '말'||((g*7+k)%4000) end,'auto',case when k=0 then 'mlkit:1' else 'clip:1:food-'||lpad((1+(g+k)%999)::text,4,'0') end,power(random(),3)::real,date '2020-01-01'+(g%2000)
     from generate_series(1,30000) g,generate_series(0,7) k on conflict do nothing`);
  await pool.query('vacuum analyze public.app_photo_words');
  const sum=async()=>(await pool.query("select count(*)::int n,md5(string_agg(item_key||word||label||origin,',' order by item_key,word)) h from public.app_photo_words")).rows[0];
  const rows=await sum(),before=(await pool.query(snapshot)).rows,small=async w=>(await find([w])).filter(k=>/^ms:\d{1,2}$/.test(k));

  await t.test('approval plan: expanded rules, full flow, only the known trigger function is definer',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,1);assert.match(toDryRun(migration),/rollback;\s*$/);
  });
  await t.test('cause: the sky of the old recognizer is lost, whole-photo face words are found, a tiny new score hides an old row',async()=>{
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   assert.deepEqual(await small('하늘'),['ms:2','ms:4']);assert.deepEqual(await small('안경'),['ms:7','ms:8']);
   await add('ms:20','바다','auto','mlkit:9',0.9);await phone('ms:20','바다','clip:1:nature-0019',0.002);
   assert.deepEqual(await label('ms:20','바다'),['clip:1:nature-0019']);await pool.query("delete from public.app_photo_words where item_key='ms:20'");
  });
  await t.test('dry-run and apply pass; no row changed',async()=>{
   assert.equal((await run('dry-run','9981')).ok,true);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9982');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9983')).ok,false);assert.deepEqual(await sum(),rows);
  });
  await t.test('big old words are back; worn things, face words of the whole photo, tiny scores and removed words stay out',async()=>{
   assert.deepEqual(await small('하늘'),['ms:1','ms:2','ms:4']);assert.deepEqual(await small('재킷'),[]);assert.deepEqual(await small('안경'),['ms:8']);
   assert.deepEqual(await find(['하늘'],{sub:STRANGER}),['ms:9']);
  });
  await t.test('trigger: a good new result takes over, a tiny one does not; the face result replaces the whole-photo row',async()=>{
   await phone('ms:1','하늘','clip:1:nature-0068',0.002);assert.deepEqual(await label('ms:1','하늘'),['mlkit:5']);
   await phone('ms:7','안경 쓴 사람','clip:1:person-0049',0.9);assert.deepEqual(await label('ms:7','안경 쓴 사람'),['clip:1:person-0049']);assert.deepEqual(await small('안경'),['ms:8']);
   await phone('ms:7','안경 쓴 사람','clip:2:person-0049',0.995);assert.deepEqual(await label('ms:7','안경 쓴 사람'),['clip:2:person-0049']);assert.deepEqual(await small('안경'),['ms:7','ms:8']);
   await phone('ms:1','하늘','clip:2:nature-0068',0.4);assert.deepEqual(await label('ms:1','하늘'),['clip:2:nature-0068']);
   await phone('ms:5','하늘','clip:2:nature-0068',0.4);assert.equal((await row('ms:5','하늘'))[0].hidden,true);assert.deepEqual(await label('ms:5','하늘'),['mlkit:5']);
   await phone('ms:4','하늘','clip:2:nature-0068',0.4);assert.equal((await row('ms:4','하늘'))[0].origin,'me');
  });
  await t.test('240k rows: inlined, by index, the 5,000-row sky is quick; no whole-table read',async()=>{
   const plan=(await owner(c=>c.query(`explain (format text) select x.item_key from public.app_photo_words x where x.workspace_id='${WS_A}' and x.hidden_at is null and x.word_key ~>=~ '하늘' and x.word_key ~<~ ('하늘'||chr(1114111)) and public.app_photo_word_shown(x)`))).rows.map(r=>r['QUERY PLAN']).join('\n');
   assert.match(plan,/app_photo_words_key_idx/);assert.doesNotMatch(plan,/app_photo_word_shown|Seq Scan on app_photo_words/);
   const ms=[];let n=0;for(const w of ['하늘','말'])for(let i=0;i<3;i++){const a=performance.now();const r=await owner(c=>c.query('select public.app_photo_find($1::text[],null,null,null) r',[[w]]));ms.push(Math.round(performance.now()-a));if(w==='하늘')n=r.rows[0].r.items.length;}
   t.diagnostic('ms 하늘(5천 줄)·말(21만 줄): '+ms.join(' '));assert.equal(n,2000);assert.ok(Math.max(...ms)<4000,ms.join(' '));
  });
  await t.test('guards and rollback',async()=>{
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query('select public.app_photo_word_shown(null::public.app_photo_words)')),{code:'42501'});
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.ok(!(await small('하늘')).includes('ms:5'));
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

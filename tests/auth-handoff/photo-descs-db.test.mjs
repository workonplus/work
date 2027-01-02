// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic(가짜 열쇠·글).
// 이슈 5643번(20270221000000_photo_descs, 설계 docs/design/photo-desc-all.md): 원드라이브·폰 사진의 설명.
// 지킬 것: ① 적은 글의 가운데 글자로도 사진이 나온다(적용 전에는 표도 없다). ② 폰에서 쓴 글로 같은 파일인 원드라이브 사진도 나온다(이름·크기·날이 모두 같을 때만).
// ③ 같은 사진의 글은 저장하면 한 줄이 된다. 화면이 본 뒤 바뀌었으면 아무것도 쓰지 않는다. ④ 주인만 읽고, 쓰기는 full_app만. anon·service_role 거절.
// ⑤ 24만 줄의 찾는 말 찾기는 그대로 색인으로만 읽고 느려지지 않는다. ⑥ 쓴 글이 있으면 되돌리기가 멈추고, 없으면 전과 같아진다.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration,toDryRun} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270221000000',name='photo_descs',stem=version+'_'+name;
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
  create or replace function private.app_my_feature_workspaces(p_feature text) returns setof uuid language sql stable security definer set search_path='' as
   $$ select f.workspace_id from public.app_operator_features f join public.app_workspace_members m on m.workspace_id=f.workspace_id and m.role='owner' where m.user_id=(select auth.uid()) and f.feature=p_feature $$;
  grant execute on function private.app_my_feature_workspaces(text) to authenticated;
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
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  insert into public.app_operator_features values ('${WS_A}','full_app');
  create table public.app_onedrive_photos (workspace_id uuid not null, item_id text not null, name text not null, size_bytes bigint, taken_day date not null, trashed_at timestamptz, primary key (workspace_id, item_id));
  create index app_onedrive_photos_day_idx on public.app_onedrive_photos(workspace_id, taken_day);
  alter table public.app_onedrive_photos enable row level security;
  revoke all on public.app_onedrive_photos from public, anon, authenticated, service_role;`;
const sig=(ws,file,size)=>createHash('sha256').update(`${ws}|${file.toLowerCase()}|${size}`).digest('hex').slice(0,32);

test('photo descs db: save, find in the middle, same file on OneDrive, conflict, owner only, quick, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-descs-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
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
  const find=(words,{from=null,to=null,sub=OWNER,role='authenticated'}={})=>as(role,sub,c=>c.query('select public.app_photo_find($1::text[],$2::date,$3::date,null) r',[words,from,to])).then(r=>r.rows[0].r.items.map(i=>i.k+':'+i.w).sort());
  const save=(items,{sub=OWNER,role='authenticated'}={})=>as(role,sub,c=>c.query('select public.app_photo_desc_save($1::jsonb) r',[JSON.stringify(items)])).then(r=>r.rows[0].r);
  const rows=()=>pool.query("select source||'|'||item_key k,body,photo_sigs s,taken_day::text d from public.app_photo_descs order by 1").then(r=>r.rows);
  const one=(keys,text,o={})=>({keys,sigs:[],d:'2026-10-03',t:text,n:0,at:null,...o});
  await pool.query(`insert into public.app_onedrive_photos values ('${WS_A}','OD1','IMG_1.JPG',1000,'2026-10-03',null),('${WS_A}','OD2','IMG_2.JPG',2000,'2026-10-03',null),('${WS_A}','OD3','IMG_1.JPG',1000,'2026-10-04',null),
    ('${WS_A}','OD4','IMG_1.JPG',1000,'2026-10-03',now()),('${WS_B}','OD5','IMG_1.JPG',1000,'2026-10-03',null)`);
  await pool.query(`insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,score,taken_day)
   select '${WS_A}','phone','ms:'||(100000+g),case when k=0 then '채움' else '말'||((g*7+k)%4000) end,'auto','clip:1:food-'||lpad((1+(g+k)%999)::text,4,'0'),0.5+random()::real/3,date '2020-01-01'+(g%2000)
     from generate_series(1,30000) g,generate_series(0,7) k on conflict do nothing`);
  await pool.query('vacuum analyze public.app_photo_words');
  const quick=async()=>{const ms=[];for(const w of ['채움','말1','말'])for(let i=0;i<3;i++){const a=performance.now();await find([w]);ms.push(Math.round(performance.now()-a));}return ms;};
  const before=(await pool.query(snapshot)).rows,msBefore=await quick();

  await t.test('approval plan and dry-run leave everything; apply passes postcheck',async()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,['private.app_photo_desc_drive']);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   await assert.rejects(save([one(['phone|ms:1'],'가상')]),{code:'42883'});
   assert.equal((await run('dry-run','9981')).ok,true);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9982');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9983')).ok,false);
  });
  const s1=sig(WS_A,'IMG_1.JPG',1000);
  await t.test('a phone description is found by letters in the middle, and brings the same file on OneDrive',async()=>{
   const r=await save([one(['phone|ms:1'],'가상호수 둘레길\n가짜 모임 100%_끝',{sigs:[s1]})]);
   assert.deepEqual(r.items[0].sigs,[s1]);assert.ok(r.items[0].at);
   assert.deepEqual(await find(['둘레']),['OD1:desc','ms:1:desc'],'날이 다른 것·휴지통·남의 것은 아니다');
   assert.deepEqual(await find(['모임','호수']),['OD1:desc','ms:1:desc'],'두 낱말 모두');
   assert.deepEqual(await find(['모임','없는말']),[]);
   assert.deepEqual(await find(['0%_끝']),['OD1:desc','ms:1:desc']);assert.deepEqual(await find(['0_%']),[],'%·_는 글자 그대로');
   assert.deepEqual(await find([],{from:'2026-10-03',to:'2026-10-03'}),['ms:1:date']);
   assert.deepEqual(await find(['둘레'],{sub:STRANGER}),[]);
   // 찾는 말과 설명에 나뉘어 있어도, 낱말로도 걸리면 'word'.
   await pool.query(`insert into public.app_photo_words(workspace_id,source,item_key,word,origin,taken_day) values ('${WS_A}','phone','ms:1','안경','me','2026-10-03')`);
   assert.deepEqual(await find(['안경','둘레']),['ms:1:word']);
  });
  await t.test('editing from OneDrive rewrites the one shared row and keeps the phone mark; a moved phone photo still matches',async()=>{
   const [{updated_at:at}]=(await pool.query('select updated_at::text from public.app_photo_descs')).rows;
   assert.deepEqual(await save([one(['onedrive|OD1'],'가상 새 글',{sigs:[s1],n:0})]),{changed:true},'본 적 없는 글이 있으면 덮지 않는다');
   assert.match((await rows())[0].body,/둘레길/);
   const s9=sig(WS_A,'다른이름.jpg',5);
   await save([one(['onedrive|OD1'],'가상 새 글',{sigs:[s9,s1],n:1,at})]);
   const now=await rows();assert.deepEqual(now.map(r=>[r.k,r.body,r.d]),[['onedrive|OD1','가상 새 글','2026-10-03']]);assert.deepEqual(now[0].s.sort(),[s1,s9].sort());
   assert.deepEqual(await find(['새']),['OD1:desc']);
   const at2=(await pool.query('select updated_at::text a from public.app_photo_descs')).rows[0].a;
   await save([one(['phone|ms:77'],'',{sigs:[s1],n:1,at:at2})]);
   assert.deepEqual(await rows(),[],'번호가 바뀐 폰 사진에서 비우면 그 글이 지워진다');
  });
  await t.test('two separate descriptions become one; a batch with one stale photo writes nothing',async()=>{
   await save([one(['phone|ms:5'],'하나'),one(['onedrive|OD2'],'둘'),one(['phone|ms:6'],'셋',{d:null})]);
   const at=(await pool.query("select max(updated_at)::text a from public.app_photo_descs where item_key in ('ms:5','OD2')")).rows[0].a;
   assert.deepEqual(await save([one(['phone|ms:8'],'넷'),one(['phone|ms:6'],'바뀜')]),{changed:true});
   assert.deepEqual((await rows()).map(r=>r.k),['onedrive|OD2','phone|ms:5','phone|ms:6']);
   await save([one(['onedrive|OD2','phone|ms:5'],'하나\n둘',{n:2,at})]);
   assert.deepEqual((await rows()).map(r=>[r.k,r.body]),[['onedrive|OD2','하나\n둘'],['phone|ms:6','셋']]);
  });
  await t.test('bad input, strangers, slim workspace, anon and service_role',async()=>{
   for(const bad of [null,{},[],[one([],'가')],[one(['gdrive|gd:1'],'가')],[one(['phone|'],'가')],[one(['phone|ms:1'],'가'.repeat(501))],[one(['phone|ms:1'],'가',{sigs:['x']})],[{...one(['phone|ms:1'],'가'),n:'0'}],Array(51).fill(one(['phone|ms:1'],'가'))])
    await assert.rejects(save(bad),{code:'22023'});
   await assert.rejects(save([one(['phone|ms:1'],'가\u0007')]),{code:'23514'});
   await assert.rejects(save([one(['phone|ms:1'],'가')],{sub:STRANGER}),{code:'42501'},'full_app이 없는 작업공간은 쓰지 못한다');
   assert.equal((await as('authenticated',STRANGER,c=>c.query('select * from public.app_photo_descs'))).rows.length,0);
   await assert.rejects(as('authenticated',STRANGER,c=>c.query(`insert into public.app_photo_descs(workspace_id,source,item_key,body) values ('${WS_A}','phone','ms:1','가')`)),{code:'42501'});
   await assert.rejects(as('authenticated',STRANGER,c=>c.query(`insert into public.app_photo_descs(workspace_id,source,item_key,body) values ('${WS_B}','phone','ms:1','가')`)),{code:'42501'});
   await assert.rejects(as('authenticated',OWNER,c=>c.query("update public.app_photo_descs set body='가'")),{code:'42501'});
   for(const role of ['anon','service_role']){
    await assert.rejects(save([one(['phone|ms:1'],'가')],{role,sub:''}),{code:'42501'});
    await assert.rejects(as(role,'',c=>c.query('select * from public.app_photo_descs')),{code:'42501'});
    await assert.rejects(as(role,'',c=>c.query("select * from private.app_photo_desc_drive('{}','{}')")),{code:'42501'});
   }
   const other=await as('authenticated',STRANGER,c=>c.query('select * from private.app_photo_desc_drive($1,$2)',[[s1,sig(WS_B,'IMG_1.JPG',1000)],['2026-10-03']]));
   assert.deepEqual(other.rows.map(r=>r.item_key),['OD5'],'남의 색인은 보이지 않는다');
  });
  await t.test('240k words: word find still uses only the index; 3,000 descriptions add little',async()=>{
   await pool.query(`insert into public.app_photo_descs(workspace_id,source,item_key,body,photo_sigs,taken_day) select '${WS_A}','phone','ms:'||(100000+g),repeat('가짜 글 ',40)||g||'번째',array[md5(g::text)],date '2020-01-01'+(g%2000) from generate_series(1,3000) g`);
   await pool.query(`insert into public.app_onedrive_photos select '${WS_A}','B'||g,'F'||g||'.jpg',g,date '2020-01-01'+(g%2000),null from generate_series(1,40000) g`);
   await pool.query('analyze public.app_photo_descs');await pool.query('analyze public.app_onedrive_photos');
   const body=(await pool.query("select prosrc from pg_proc where oid='public.app_photo_find(text[],date,date,integer)'::regprocedure")).rows[0].prosrc;
   const query=body.slice(body.indexOf('  with q as ('),body.indexOf('    into v_out;')).replace(/v_words/g,"$1::text[]").replace(/v_ws/g,`'{${WS_A}}'::uuid[]`).replace(/v_n/g,'1').replace(/v_limit/g,'2000').replace(/p_from|p_to/g,'null::date');
   for(const mode of ['force_custom_plan','force_generic_plan']){
    const plan=(await owner(async c=>{await c.query(`set local plan_cache_mode=${mode}`);return c.query({name:mode,text:'explain (analyze,format text) '+query,values:[['말1']]});})).rows.map(r=>r['QUERY PLAN']).join('\n');
    assert.match(plan,/app_photo_words_key_idx/);assert.match(plan,/app_photo_descs/);
    assert.doesNotMatch(plan.split('\n').filter(l=>!/never executed/.test(l)).join('\n'),/Seq Scan on app_photo_words/);
    if(process.env.SHOW_PLAN)t.diagnostic(mode+'\n'+plan);
   }
   const ms=await quick();t.diagnostic('ms 적용 전 '+msBefore.join(' ')+' · 뒤(설명 3천 줄) '+ms.join(' '));
   const a=performance.now();const many=await find(['가짜']);t.diagnostic('설명 3천 줄이 모두 걸릴 때 ms '+Math.round(performance.now()-a)+' '+many.length);
   assert.ok(Math.max(...ms)<4000);
  });
  await t.test('rollback stops while descriptions exist, then returns to the snapshot',async()=>{
   await assert.rejects(pool.query(rollbackSQL),/descriptions saved/);await pool.query('rollback').catch(()=>{});
   await pool.query('delete from public.app_photo_descs');await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

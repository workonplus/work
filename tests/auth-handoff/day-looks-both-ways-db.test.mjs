// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 데일리룩 후보가 닮은 사진 짝을 두 방향 다 본다(20270101010000_day_looks_both_ways, 요청 #3646):
// - 짝이 두 줄(A→B, B→A)이든 어느 쪽 한 줄이든 답이 같고 겹쳐 세지 않는다. 앞 판은 반대 방향 한 줄을 놓친다(고치기 전 실패 확인).
// - 닮음 판정 말고는 앞 판 본문과 한 글자도 같다. 서명·INVOKER·search_path·권한 그대로, 남의 줄·얼굴 줄·낮은 점수는 안 센다.
// - 승인형 workflow plan·dry-run·apply 통과, 되돌리기 = 앞 snapshot 그대로, 짝을 한 줄로 줄인 뒤에는 되돌리기 거절.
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
const version='20270101010000',stem=version+'_day_looks_both_ways',oldFile='supabase/migrations/20261229120000_day_looks.sql';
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


const bodyOf=sql=>sql.match(/function public\.app_day_looks\([\s\S]*?as \$\$([\s\S]*?)\$\$;/)[1];
test('only the look-alike check changed; rollback carries the old text',async()=>{
 const [before,after,back]=(await Promise.all([oldFile,'supabase/migrations/'+stem+'.sql','docs/'+stem+'.rollback.sql'].map(read))).map(bodyOf);
 assert.equal(back,before);
 const cut=s=>s.replace(/  \), worn as \([\s\S]*?(?=  \), ranked as \()/,'').replace(/ {16}when j\.source = 'phone' and [\s\S]*?(?= {16}else 0 end as r)/,'');
 assert.notEqual(after,before);assert.equal(cut(after),cut(before));
});

test('day looks both ways db: plan, dry-run, apply, one row or two give the same answer, boundaries, speed, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'day-looks-both-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261130150000_photo_words','20261130150100_photo_find','20261209010000_photo_find_fast','20261211081000_photo_word_fixes','20261211230000_photo_looks','20261229120000_day_looks'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const query=async(sql,options={})=>{const c=await pool.connect();try{if(options.readOnly)await c.query('begin read only');const r=await c.query(sql);if(options.readOnly)await c.query('commit');return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,rid)=>runMigrationPlan(prepareMigration({mode,version,runId:rid,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const D='2026-10-03',looks=(who=OWNER,role='authenticated',day=D)=>as(role,who,c=>c.query('select public.app_day_looks($1::date,$1::date,true) r',[day]).then(r=>r.rows[0].r));
  const put=(ws,source,key,day,words,o={})=>pool.query('insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,taken_day,hidden_at) select $1,$2,$3,w,$4,$5,$6,$7 from unnest($8::text[]) w',[ws,source,key,'auto',o.label||'clip:1:x',day,o.hidden?new Date():null,words]);
  const alikes=async(pairs)=>{await pool.query('truncate public.app_photo_alikes');for(const [a,b,score=.9,kind='look',ws=WS_A,bs='phone'] of pairs)await pool.query("insert into public.app_photo_alikes(workspace_id,source,item_key,kind,other_source,other_key,score,model_ver) values ($1,$2,$3,$4,$5,$6,$7,'clip:1')",[ws,a.startsWith('od:')?'onedrive':'phone',a,kind,b.startsWith('od:')?'onedrive':bs,b,score]);};
  const allYes=list=>{for(const r of list)assert.equal(r.value,'예',r.item);};

  // 고른 사진: ms:30(폰에 직접), od:39 → ms:39(원드라이브 사본에 적음), od:50(원드라이브 사진), ms:38(사람이 그 말을 지움).
  await put(WS_A,'phone','ms:30','2026-09-01',['입은 옷'],{label:'wear'});await put(WS_A,'onedrive','od:39','2026-09-02',['입은 옷'],{label:'ms:39'});
  await put(WS_A,'onedrive','od:50','2026-09-03',['입은 옷']);await put(WS_A,'onedrive','od:38','2026-09-04',['입은 옷'],{label:'ms:38',hidden:true});
  for(const k of [31,32,33,34,35,36,37])await put(WS_A,'phone','ms:'+k,D,['서 있는 사람']);await put(WS_A,'phone','ms:40',D,['나무']);await put(WS_B,'phone','ms:31',D,['서 있는 사람']);
  // ms:31은 고른 사진 둘과 닮음(그래도 한 장), 34는 사본으로 고른 사진, 35는 원드라이브 사진과 닮음.
  const good=[['ms:31','ms:30'],['ms:31','ms:39'],['ms:34','ms:39'],['ms:35','od:50']],flip=l=>l.map(([a,b,...r])=>[b,a,...r]);
  // 아님: 낮은 점수, 얼굴 줄, 사람이 지운 사진과 닮음, 옷차림이 안 보이는 사진.
  const bad=[['ms:32','ms:30',.7],['ms:33','ms:30',.95,'face'],['ms:36','ms:38',.95],['ms:40','ms:30',.95]];
  const want={days:{[D]:3},photos:['ms:31','ms:34','ms:35'].map(k=>({s:'phone',k,d:D,r:1,l:false}))};
  const shapes={'two rows':[...good,...flip(good),...bad,...flip(bad)],'photo to picked':[...good,...bad],'picked to photo':[...flip(good),...flip(bad)],'mixed':[good[0],...flip(good.slice(1)),bad[0],...flip(bad.slice(1))]};

  await t.test('before: the old version misses a pair kept only the other way round',async()=>{
   await alikes(shapes['two rows']);assert.deepEqual(await looks(),want);
   await alikes(shapes['picked to photo']);assert.deepEqual(await looks(),{days:{},photos:[]});
  });
  allYes((await pool.query(precheck)).rows);
  const before=(await pool.query(snapshot)).rows,plan=prepareMigration({mode:'apply',version,runId:'9',root});assert.equal(plan.flow,'full');assert.deepEqual(plan.review.definer,[]);
  assert.equal((await run('dry-run','1')).ok,true);assert.deepEqual((await pool.query(snapshot)).rows,before);
  const applied=await run('apply','2');assert.equal(applied.ok,true,applied.summary);allYes((await pool.query(postcheck)).rows);assert.equal((await run('apply','3')).ok,false);
  const now=(await pool.query(snapshot)).rows.find(r=>r.kind==='function'),was=before.find(r=>r.kind==='function'),head=r=>r.definition.slice(0,r.definition.lastIndexOf(':'));
  assert.equal(now.name,was.name);assert.equal(head(now),head(was));assert.notEqual(now.definition,was.definition); // 보안·search_path·권한 같음, 본문만 다름

  for(const [name,pairs] of Object.entries(shapes))await t.test('same answer, each photo once: '+name,async()=>{await alikes(pairs);assert.deepEqual(await looks(),want);});
  await t.test('boundaries: another workspace, anon and service_role',async()=>{
   await alikes([['ms:30','ms:31',.9,'look',WS_B],['ms:31','ms:30',.9,'look',WS_B]]);assert.deepEqual(await looks(),{days:{},photos:[]});
   await pool.query(`insert into public.app_operator_features values ('${STRANGER}','life')`);assert.deepEqual(await looks(STRANGER),{days:{},photos:[]}); // 남이 고른 사진과 닮은 것은 안 셈
   for(const role of ['anon','service_role'])await assert.rejects(looks(OWNER,role),{code:'42501'});
  });
  await t.test('many pairs: one pass, not one scan per photo',async()=>{
   // 운영과 같은 모양의 정책(주인 작업공간을 한 번만 구함, 20261219060000).
   await pool.query(`drop policy photo_alikes_owner_all on public.app_photo_alikes;create policy photo_alikes_owner_all on public.app_photo_alikes for all to authenticated
    using (workspace_id = any (array(select m.workspace_id from public.app_workspace_members m where m.user_id=(select auth.uid()) and m.role='owner')))`);
   await pool.query(`truncate public.app_photo_alikes;
    insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,taken_day) select '${WS_A}','phone','ms:'||(100000+g),w,'auto','clip:1:x',date '2026-10-10' from generate_series(1,2000) g cross join unnest(array['서 있는 사람','나무']) w;
    insert into public.app_photo_words(workspace_id,source,item_key,word,origin,label,taken_day) select '${WS_A}','phone','ms:'||(200000+g),'입은 옷','me','wear',date '2026-08-01' from generate_series(1,200) g;
    insert into public.app_photo_alikes(workspace_id,source,item_key,kind,other_source,other_key,score,model_ver) select '${WS_A}','phone','ms:'||(300000+g),'look','phone','ms:'||(300001+g+n),.9,'clip:1' from generate_series(1,20000) g cross join generate_series(0,4) n;
    insert into public.app_photo_alikes(workspace_id,source,item_key,kind,other_source,other_key,score,model_ver) select '${WS_A}','phone','ms:'||(200000+g),'look','phone','ms:'||(100000+g),.9,'clip:1' from generate_series(1,200) g`);
   await pool.query('analyze public.app_photo_words');await pool.query('analyze public.app_photo_alikes');
   const t0=Date.now(),got=await looks(OWNER,'authenticated','2026-10-10'),ms=Date.now()-t0;
   assert.deepEqual(got.days,{'2026-10-10':200});assert.ok(ms<3000,`${ms}ms`);console.log(`day looks over 100k pairs: ${ms}ms`);
  });
  await t.test('rollback: refused once pairs are one way, otherwise back to the old version',async()=>{
   const back=async()=>{const c=await pool.connect();try{await c.query(rollbackSQL);}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
   await pool.query("insert into supabase_migrations.schema_migrations(version,name) values ('20270101011000','photo_alikes_one_way')");
   await assert.rejects(back(),/DAY_LOOKS_BOTH_WAYS_ROLLBACK_BLOCKED/);allYes((await pool.query(postcheck)).rows);
   await pool.query("delete from supabase_migrations.schema_migrations where version='20270101011000'");
   await back();assert.deepEqual((await pool.query(snapshot)).rows,before);for(const r of (await pool.query(postcheck)).rows)assert.equal(r.value,'아니오',r.item);
  });
 }finally{if(pool)await closePool(pool);await cluster.stop().catch(()=>{});}
});

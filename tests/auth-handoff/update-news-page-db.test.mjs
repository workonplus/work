// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 업데이트 화면 이어 받기·찾기·분류(20270122000000): 최근 200개에서 끊기던 업데이트 소식을 끝까지, 모든 소식에서 찾기, 분류로 거르기.
// - 승인형 DB workflow 규칙을 통과하고(dry-run은 아무것도 안 바꿈), apply 뒤 사후 확인이 모두 예. 저장된 묶음의 분류로 지난 소식을 한 번 채운다.
// - 이어 받기: 같은 때에 보낸 여럿·중간에 온 새 소식·거둔 소식이 있어도 빠지거나 겹치지 않는다. 시작 날짜 전·거둔 것은 안 보인다.
// - 찾기: %·_·\\는 글자 그대로, 띄어쓰기·대소문자 무시, 낱말이 모두 든 것만. 분류와 함께 쓸 수 있다.
// - 로그인 안 한 사람·server는 거절. 기록 이름·보낸 사람·작업공간 정보는 답에 없다. 옛 목록 함수는 그대로.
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
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270122000000',name='update_news_page',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const prerequisites=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;`;
const BEFORE=['20261024140000_call_tg_feed','20261024210000_feed_item_guard_public','20261025200000_call_personal_box',
 '20261025210000_feed_item_archive','20261026120000_call_user_edit','20261026190000_tg_sender_names','20261027010000_tg_room_day_group',
 '20261027030000_tg_sender_names_read','20261027200000_tg_summary_edit','20261028030000_tg_room_day_context','20261029090000_operator_features'];
const SHA='0123456789abcdef0123456789abcdef01234567';
// 가상 기록. file이 있으면 이 변경 뒤 빌드가 만든 묶음, 없으면 옛 빌드 묶음.
const note=(v,file,changes=[`${v} 바뀐 점`],checks=['확인할 것'])=>({v,...(file?{file}:{}),date:'2026-11-23',changes,checks});
const bundle=notes=>({schema:1,current:notes[0]?.v??null,notes});

test('update news page: keyset paging, literal search, areas, access, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'update-news-page-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  await pool.query('revoke usage on schema private from service_role');
  await pool.query('grant select on public.app_spaces to authenticated');
  await pool.query('alter table public.app_spaces enable row level security');
  await pool.query('create policy fake_owner_read on public.app_spaces for select to authenticated using (private.app_is_workspace_owner(workspace_id))');
  await pool.query(`create table public.app_documents(id uuid primary key, workspace_id uuid not null, file_id text, extraction_status text, extracted_text text);
   alter table public.app_documents enable row level security;
   create policy fake_docs_owner on public.app_documents for select to authenticated using (private.app_is_workspace_owner(workspace_id));
   grant select on public.app_documents to authenticated;`);
  await pool.query("update public.app_workspaces set slug='kptu-work' where id=$1",[WS_A]);
  await pool.query("update public.app_workspaces set slug='other-work' where id=$1",[WS_B]);
  for(const f of BEFORE.slice(0,-1))await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query("insert into public.app_feed_items(workspace_id,source,day,occurred_at,title,summary,source_ref) values($1,'call','2026-10-24','2026-10-24T03:00:00Z','가상 통화','가상 요약','call:una1')",[WS_A]);
  await pool.query(await read('supabase/migrations/'+BEFORE.at(-1)+'.sql'));
  for(const f of ['20261031120000_gdrive_photo_index','20261102160000_cloud_files_index','20261103100000_dev_inbox_feature','20261115190000_release_notes_store'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  for(const f of ['20261115200000_update_news','20261123150000_update_news_auto'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),server=fn=>as('service_role','',fn),anon=fn=>as('anon','',fn);
  const put=async notes=>(await server(c=>c.query('select public.app_release_notes_put($1::jsonb,$2) r',[JSON.stringify(bundle(notes)),SHA]))).rows[0].r;
  const page=async({q=null,area=null,at=null,id=null}={},who=stranger)=>(await who(c=>c.query('select public.app_update_news_page($1,$2,$3,$4) r',[q,area,at,id]))).rows[0].r;
  // 끝까지 이어 받는다. between(n)은 n번째 쪽을 받은 뒤 부른다.
  const all=async(opt={},between=()=>{})=>{const out=[];let last={},n=0;for(;;){const r=await page({...opt,...last});out.push(...r.items);await between(++n);if(!r.more)return out;const tail=r.items.at(-1);last={at:tail.sent_at,id:tail.id};assert.ok(n<100);}};
  const add=async(lines,at,{title=null,area=null,file=null,withdrawn=false}={})=>(await pool.query(`insert into public.app_update_news(title,lines,sent_by,sent_at,source_files${area?',area':''},withdrawn_at) values($1,$2,$3,$4,$5${area?",'"+area+"'":''},${withdrawn?'now()':'null'}) returning id`,[title,lines,OWNER,at,file?[file]:[]])).rows[0].id;

  // 적용 전: 운영 같은 상태 — 저장된 묶음에 분류가 이미 있고(새 웹이 먼저 배포됨), 그 기록에서 나간 소식과 손으로 보낸 소식이 있다.
  const areaNote=(v,file,area,changes)=>({...note(v,file,changes),...(area?{area}:{})});
  const BASE=[areaNote('12/1-2','20261201-1000-b','photos'),areaNote('12/1-1','20261201-0900-a','note')];
  await put(BASE.map(({area,...n})=>n));
  const fromA=await add(['가상 노트 줄'],'2026-12-01T00:00:00Z',{file:'20261201-0900-a'});
  const fromB=await add(['가상 사진 줄'],'2026-12-01T01:00:00Z',{file:'20261201-1000-b'});
  const manual=(await owner(c=>c.query("select public.app_update_news_save(null,null,array['손으로 보낸 소식'],array['12/1-2']) id"))).rows[0].id;
  const loose=(await owner(c=>c.query("select public.app_update_news_save(null,null,array['기록 없이 쓴 소식'],array[]::text[]) id"))).rows[0].id;
  await owner(c=>c.query("select public.app_update_news_set_start('2026-11-25')"));
  await put(BASE);
  const areas=async()=>Object.fromEntries((await pool.query('select id,area from public.app_update_news')).rows.map(r=>[r.id,r.area]));

  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const allYes=async sql=>{for(const r of await readOnly(sql))if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);};
  const before=(await pool.query(snapshot)).rows;

  await t.test('files: rules pass, summary 3 lines, privileges never widened, snapshot reads catalogs only',async()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run'])assert.equal(prepareMigration({mode,version,runId:'1',root}).flow,'full');
   assert.match(toDryRun(migration),/rollback;\s*$/);
   const lines=summary.trim().split('\n');
   assert.equal(lines.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(lines[i].startsWith(p)));
   assert.doesNotMatch(migration.replace(/--.*$/gm,''),/\bto (anon|public)\b(?!\.)|disable row level security|create policy|rtw_/i);
   assert.doesNotMatch(snapshot,/from public\./i);
  });

  await t.test('dry-run changes nothing; apply passes; past news are filled once from the stored bundle; second apply refused',async()=>{
   await allYes(precheck);
   const dry=await run('dry-run','9971');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','9972');assert.equal(apply.ok,true,apply.summary);
   await allYes(postcheck);
   assert.deepEqual(await areas(),{[fromA]:'note',[fromB]:'photos',[manual]:'photos',[loose]:null});
   assert.equal((await run('apply','9973')).ok,false);
  });

  await t.test('a deploy sends new notes with their area and corrects changed areas; bad area text is ignored',async()=>{
   const r=await put([areaNote('12/2-2','20261202-1000-d','not an area'),areaNote('12/2-1','20261202-0900-c','life'),{...BASE[0],area:'files'},BASE[1]]);
   assert.equal(r.auto,2);assert.equal(r.area,2,'c 새로 + b 바뀜');
   const rows=Object.fromEntries((await pool.query('select source_files[1] f,area from public.app_update_news where source_files<>array[]::text[]')).rows.map(x=>[x.f,x.area]));
   assert.deepEqual(rows,{'20261201-0900-a':'note','20261201-1000-b':'files','20261202-0900-c':'life','20261202-1000-d':null});
   assert.equal((await areas())[manual],'photos','손으로 보낸 것은 비어 있을 때만');
   assert.equal((await put([areaNote('12/2-2','20261202-1000-d'),areaNote('12/2-1','20261202-0900-c','life'),{...BASE[0],area:'files'},BASE[1]])).area,0);
  });

  await pool.query('delete from public.app_update_news where true');
  const T='2026-12-10T03:00:00.123456Z';
  for(let i=0;i<130;i++)await add([`같은 때 ${i}`],T,{area:i%2?'note':'photos'});
  for(let i=0;i<100;i++)await add([`다른 때 ${i}`],new Date(Date.UTC(2026,11,1)+i*60000).toISOString(),{area:i%4?'note':'life'});
  const gone=await add(['거둔 소식'],T,{withdrawn:true}),early=await add(['시작 전 소식'],'2026-11-24T14:59:59Z');
  await add(['시작 날 첫 소식'],'2026-11-24T15:00:00Z');

  await t.test('paging: more than 200, same instant, no gap and no repeat; start date and withdrawn respected',async()=>{
   const first=await page();
   assert.equal(first.items.length,40);assert.equal(first.more,true);
   assert.deepEqual(Object.keys(first.items[0]).sort(),['edited_at','id','lines','sent_at','title'],'기록 이름·보낸 사람·분류는 안 간다');
   const got=await all();
   assert.equal(got.length,231);assert.equal(new Set(got.map(x=>x.id)).size,231);
   assert.ok(!got.some(x=>x.id===gone||x.id===early));
   assert.deepEqual(got.at(-1).lines,['시작 날 첫 소식']);
   const old=(await stranger(c=>c.query('select public.app_update_news_list() l'))).rows[0].l;
   assert.equal(old.length,200,'옛 목록 함수는 그대로 200개');
   // 정확히 한 쪽인 때는 더 없음.
   assert.equal((await page({q:'없는낱말'})).more,false);
  });

  await t.test('paging while news arrive, are withdrawn and resent: the rest neither skips nor repeats',async()=>{
   const want=(await all()).map(x=>x.id);let pulled=null,cursor=null;
   const got=await all({},async n=>{
    if(n===1)await add(['중간에 온 소식'],'2026-12-20T00:00:00Z');
    if(n===2){pulled=want[100];cursor=want[79];await pool.query('update public.app_update_news set withdrawn_at=now() where id=any($1)',[[pulled,cursor]]);}
   });
   assert.deepEqual(got.map(x=>x.id),want.filter(id=>id!==pulled),'이미 받은 마지막 줄이 거둬져도 이어진다');
   assert.deepEqual((await page()).items[0].lines,['중간에 온 소식']);
   await pool.query('update public.app_update_news set withdrawn_at=null where id=any($1)',[[pulled,cursor]]);
  });

  await t.test('search: every word, literal % _ and backslash, spacing and case ignored, all news not only the first page',async()=>{
   await add(['할인 100% 표시','둘째 줄'],'2026-11-26T00:00:00Z',{title:'Photo_Zoom 이름',area:'photos'});
   await add(['경로 C:\\temp 안내'],'2026-11-26T00:01:00Z',{area:'files'});
   const lines=async opt=>(await all(opt)).map(x=>x.lines[0]);
   assert.deepEqual(await lines({q:'%'}),['할인 100% 표시']);
   assert.deepEqual(await lines({q:'_'}),['할인 100% 표시']);
   assert.deepEqual(await lines({q:'\\'}),['경로 C:\\temp 안내']);
   assert.deepEqual(await lines({q:'photo_zoom 둘째'}),['할인 100% 표시'],'제목과 줄에 나뉘어 있어도');
   assert.deepEqual(await lines({q:'둘째줄'}),['할인 100% 표시'],'띄어쓰기 무시');
   assert.deepEqual(await lines({q:'표시둘째'}),[],'다른 줄끼리 붙여 맞추지 않는다');
   assert.deepEqual(await lines({q:'photo 없는말'}),[]);
   assert.equal((await lines({q:'같은 때'})).length,130);
   assert.deepEqual(await lines({q:'시작 전'}),[]);assert.deepEqual(await lines({q:'거둔'}),[]);
   assert.equal((await lines({q:'   '})).length,(await lines({})).length);
   assert.deepEqual(await lines({q:'가'.repeat(5000)}),[]);
  });

  await t.test('areas alone and with search; empty area is the rest',async()=>{
   assert.equal((await all({area:'photos'})).length,66);
   assert.equal((await all({area:'note'})).length,65+75);
   assert.equal((await all({area:'note',q:'같은'})).length,65);
   assert.deepEqual((await all({area:'photos',q:'100%'})).length,1);
   assert.equal((await all({area:'files',q:'100%'})).length,0);
   assert.deepEqual((await all({area:'etc'})).map(x=>x.lines[0]).sort(),['시작 날 첫 소식','중간에 온 소식'].sort());
   for(const bad of [{area:"x' or true"},{area:'NOTE'},{at:T},{id:gone}])await assert.rejects(page(bad),{code:'22023'});
  });

  await t.test('access: signed-out and server refused; table and helper closed; two people see the same common list',async()=>{
   for(const fn of [anon,server])await assert.rejects(page({},fn),{code:'42501'});
   await assert.rejects(as('authenticated','',c=>c.query('select public.app_update_news_page()')),/AUTH_REQUIRED/);
   for(const fn of [owner,stranger,server,anon])await assert.rejects(fn(c=>c.query("select private.app_update_news_area_sync('{}'::jsonb)")),{code:'42501'});
   for(const fn of [owner,stranger,anon])await assert.rejects(fn(c=>c.query('select area from public.app_update_news')),{code:'42501'});
   assert.deepEqual(await page({},owner),await page({},stranger));
  });

  await t.test('rollback restores the store function and removes the new parts; news stay; the old list still answers',async()=>{
   const count=(await pool.query('select count(*)::int n from public.app_update_news')).rows[0].n;
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.equal((await pool.query('select count(*)::int n from public.app_update_news')).rows[0].n,count);
   assert.equal((await put(BASE)).area,undefined);
   assert.equal((await stranger(c=>c.query('select public.app_update_news_list() l'))).rows[0].l.length,200);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

// Fresh local PostgreSQL only. No Supabase, Google or production credentials. All data synthetic (made-up words).
// 하루 기록 해시태그 DB(20261229140000_diary_tags):
// - 파일: 확장 규칙 통과(DEFINER 없음), dry-run은 아무것도 안 바꿈, apply·사후 확인 예, 두 번째 apply 거절, rollback 뒤 앞 모양 그대로·다시 적용 가능.
// - 태그 낱말: '#'이 든 낱말만(글 통째로 오지 않음), 옛 글도 그대로 잡힘. 목록 줄은 앞 두 줄만.
// - 새지 않음: 남·비로그인·운영자 기능 없는 주인·휴지통·다른 종류(노트). 남의 날짜를 물어도 빈 목록.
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
const STEM='20261229140000_diary_tags';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const cut=(src,name)=>{const m=src.match(new RegExp('create (?:or replace )?function '+name.replace('.','\\.')+'\\([\\s\\S]*?\\n\\$\\$;\\n'));assert.ok(m,name);return m[0];};

test('하루 기록 해시태그 DB: 파일, 낱말만·두 줄만, 새지 않음, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'diary-tags-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query(`create role supabase_read_only_user login bypassrls;grant pg_read_all_data to supabase_read_only_user;
   create table public.app_notes(id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.app_workspaces(id),kind text not null default 'note',title text,
     journal_day date,raw_text text not null default '',doc jsonb,metadata jsonb not null default '{}'::jsonb,attachments jsonb not null default '[]'::jsonb,deleted_at timestamptz,updated_at timestamptz not null default now());
   alter table public.app_notes enable row level security;
   revoke all on public.app_notes from public,anon,authenticated,service_role;grant select,insert,update,delete on public.app_notes to authenticated;
   create policy notes_owner_all on public.app_notes for all to authenticated using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
   create table public.app_operator_features(workspace_id uuid not null,feature text not null,primary key(workspace_id,feature));
   alter table public.app_operator_features enable row level security;revoke all on public.app_operator_features from public,anon,authenticated,service_role;
   ${cut(await read('supabase/migrations/20261029090000_operator_features.sql'),'private.app_workspace_has_feature')}
   revoke all on function private.app_workspace_has_feature(uuid,text) from public,anon,authenticated,service_role;grant execute on function private.app_workspace_has_feature(uuid,text) to authenticated;
   insert into public.app_operator_features values ('${WS_A}','full_app');`);
  const docs=Object.fromEntries(await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(async k=>[k.split('.')[0],await read('docs/'+STEM+'.'+k)])));
  const mig=await read('supabase/migrations/'+STEM+'.sql');
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version:STEM.slice(0,14),runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const call=(role,sub,sql,args)=>as(role,sub,c=>c.query('select '+sql+' r',args)).then(r=>r.rows[0].r);
  const words=(ws=WS_A,sub=OWNER,role='authenticated')=>call(role,sub,'public.app_diary_tag_words($1)',[ws]);
  const short=(days,ws=WS_A,sub=OWNER,role='authenticated')=>call(role,sub,'public.app_diary_short_rows($1,$2::date[])',[ws,days]);
  const allYes=async sql=>{const rows=await readOnly(sql);for(const r of rows)if(/^(예|아니오)$/.test(r.value))assert.equal(r.value,'예',r.item);return Object.fromEntries(rows.map(r=>[r.item,r.value]));};
  const add=(day,text,o={})=>pool.query('insert into public.app_notes(workspace_id,kind,journal_day,raw_text,metadata,attachments,deleted_at) values($1,$2,$3,$4,$5,$6,$7)',[o.ws||WS_A,o.kind||'diary',day,text,JSON.stringify(o.meta||{}),JSON.stringify(o.files||[]),o.deleted?new Date():null]);

  await t.test('파일: 확장 규칙 통과, DEFINER 없음, 3줄 요약, 넓히는 권한 없음',()=>{
   for(const k of ['precheck','postcheck','snapshot'])assert.equal(checkSQL(docs[k]).baselineNull,false);
   for(const mode of ['apply','dry-run']){const plan=prepareMigration({mode,version:STEM.slice(0,14),runId:'1',root});assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.equal(plan.review.definer.length,0);}
   assert.match(toDryRun(mig),/rollback;\s*$/);
   const l=docs.summary.trim().split('\n');assert.equal(l.length,3);['무엇이 바뀌나:','잘못되면:','되돌리는 법:'].forEach((p,i)=>assert.ok(l[i].startsWith(p)));
   const code=mig.replace(/--.*$/gm,'');
   assert.doesNotMatch(code,/security definer|disable row level security|alter (?:policy|table)|drop |create (?:policy|table|index)|\bgrant [^;]*\bto (?:anon|public|service_role)\b|\bgrant [^;]*on table\b|rtw_/i);
   assert.doesNotMatch(docs.rollback,/cascade|truncate/i);
  });

  const snap=(await pool.query(docs.snapshot)).rows;
  await t.test('사전 확인 예, dry-run은 아무것도 안 바꿈, apply 뒤 사후 확인 예, 두 번째 apply 거절',async()=>{
   const pre=await allYes(docs.precheck),dry=await run('dry-run','9981');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(docs.snapshot)).rows,snap);
   const ap=await run('apply','9982');assert.equal(ap.ok,true,ap.summary);
   const post=await allYes(docs.postcheck);assert.equal(post['notes policies'],pre['notes policies']);
   assert.equal((await run('apply','9983')).ok,false);
  });

  const long='가나다 '.repeat(200)+'본문비밀';
  await add('2026-12-01','\n  가상 산책  \r\n\n #별빛 걷기 '+long+'\n셋째 줄 비밀 #달빛,#별빛',{meta:{pinned_at:'2026-12-02T00:00:00Z',photo_comments:{x:'코멘트비밀'},body_photos:['p1']},files:[{drive_file_id:'p1',mime_type:'image/jpeg'}]});
  await add('2026-12-03','# 제목 표시만\n태그 없음 1');
  await add('2026-12-04','태그가 없는 날');
  await add('2026-12-05','https://example.com/a#top '+'긴'.repeat(300)+'#끝');
  await add('2026-12-06','휴지통 #버린별',{deleted:true});
  await add(null,'노트 #노트별',{kind:'note'});
  await add('2026-12-01','남의 #남의별',{ws:WS_B});

  await t.test('태그 낱말: # 든 낱말만, 새 날 먼저, 200자까지. 글·휴지통·노트·남의 것은 오지 않는다',async()=>{
   const got=await words();
   assert.deepEqual(got.map(r=>r[0]),['2026-12-05','2026-12-01']);
   assert.deepEqual([...got[1][1]].sort(),['#달빛,#별빛','#별빛'].sort());
   assert.deepEqual(got[0][1],['https://example.com/a#top'],'200자 뒤에야 #이 나오는 긴 낱말은 오지 않는다');
  });

  await t.test('목록 줄: 앞 두 줄만 120자까지, 고정·글 안 사진 표시만, 없는 날은 빠짐',async()=>{
   const [row,...rest]=await short(['2026-12-01','2026-12-04','2026-12-06','2030-01-01']).then(r=>r.reverse());
   assert.equal(rest.length,1);assert.equal(rest[0].raw_text,'태그가 없는 날');
   const lines=row.raw_text.split('\n');assert.equal(lines.length,2);assert.equal(lines[0],'가상 산책');assert.ok(lines[1].startsWith('#별빛 걷기 가나다'));assert.equal([...lines[1]].length,120);
   assert.doesNotMatch(JSON.stringify(row),/비밀/);
   assert.deepEqual(row.metadata,{pinned_at:'2026-12-02T00:00:00Z',body_photos:['p1']});
   assert.equal(row.attachments[0].drive_file_id,'p1');assert.ok(row.id&&row.updated_at);
   assert.deepEqual(await short([]),[]);
   await assert.rejects(short(null),/DIARY_TAGS_BAD_INPUT/);
  });

  await t.test('권한: 남·비로그인·운영자 기능 없는 주인은 거절',async()=>{
   for(const f of [words,(ws,sub,role)=>short(['2026-12-01'],ws,sub,role)]){
    await assert.rejects(f(WS_A,STRANGER),/DIARY_TAGS_NOT_ALLOWED/);
    await assert.rejects(f(WS_B,STRANGER),/DIARY_TAGS_NOT_ALLOWED/,'기능 없는 주인');
    await assert.rejects(f(WS_B,OWNER),/DIARY_TAGS_NOT_ALLOWED/);
    await assert.rejects(f(null,OWNER),/DIARY_TAGS_NOT_ALLOWED/);
    await assert.rejects(f(WS_A,'','anon'),/permission denied/);
    await assert.rejects(f(WS_A,OWNER,'service_role'),/permission denied/);
   }
  });

  await t.test('rollback: 앞 모양 그대로, 자료 그대로, 다시 적용 가능',async()=>{
   const n=(await pool.query('select count(*)::int n from public.app_notes')).rows[0].n;
   await pool.query(docs.rollback);
   assert.deepEqual((await pool.query(docs.snapshot)).rows,snap);
   assert.equal((await pool.query('select count(*)::int n from public.app_notes')).rows[0].n,n);
   await assert.rejects(pool.query(docs.rollback),/ROLLBACK_BLOCKED/);await pool.query('rollback');
   const again=await run('apply','9984');assert.equal(again.ok,true,again.summary);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

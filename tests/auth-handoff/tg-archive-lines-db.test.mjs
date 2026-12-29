// Fresh local PostgreSQL only. No Supabase, Google, Telegram, OpenAI or production credentials. All data synthetic (made-up rooms and words).
// TG-원문화면(요청 #5420): 20270119000000_tg_archive_day_lines — 수집함의 방·날 한 줄 읽기(INVOKER, 주인만)와, 수집함에만 있는 방도 받는 방 함수 셋(이름·종류 / 폴더·보관 / 고정).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration,toDryRun,checkSQL} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270119000000',name='tg_archive_day_lines',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const BEFORE=['20261024140000_call_tg_feed','20261024210000_feed_item_guard_public','20261025200000_call_personal_box',
 '20261025210000_feed_item_archive','20261026120000_call_user_edit','20261026190000_tg_sender_names','20261027010000_tg_room_day_group',
 '20261027030000_tg_sender_names_read','20261027200000_tg_summary_edit','20261028030000_tg_room_day_context','20261029090000_operator_features',
 '20261029170000_tg_room_day_seen','20261030060000_tg_room_pin'];
// 표 하나의 원문(표·색인·RLS·권한·정책)만 그 migration에서 떼어 온다 — 같은 파일의 다른 도구(연결 문지기 등)는 이 시험과 상관없다.
const slice=(sql,from,to)=>{const a=sql.indexOf(from),b=sql.indexOf(to,a);assert.ok(a>=0&&b>a,from);return sql.slice(a,b);};
const KEY='a1a1a1a1a1a1a1a1',FAMILY='-9009';
const familyRef=room=>'fam:tg:'+createHash('sha256').update(`family-room|${WS_A}|${room}`).digest('hex').slice(0,16)+':1';

test('수집함 방·날 한 줄: 주인만·AI 정리한 날과 가족 방 빼기·7일까지, 새 방도 폴더·고정·이름, 되돌리면 앞 판',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'tg-lines-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();
  pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);
  await pool.query('create role supabase_read_only_user login bypassrls; grant pg_read_all_data to supabase_read_only_user; grant authenticated to postgres; revoke usage on schema private from service_role; grant select on public.app_spaces to authenticated; alter table public.app_spaces enable row level security; create policy fake_owner_read on public.app_spaces for select to authenticated using (private.app_is_workspace_owner(workspace_id));');
  // 운영자 기능 표는 소식이 있는 작업공간에 허용 행을 넣는다 — 소식 한 줄을 먼저 둔다.
  const opAt=BEFORE.indexOf('20261029090000_operator_features');
  const feed=(room,day,hidden=false)=>pool.query("insert into public.app_feed_items(workspace_id,source,day,occurred_at,room_key,room_label,title,summary,raw_count,source_ref,hidden_at) values($1,'telegram',$2::date,$2::date+interval '3 hours',$3,'가상 소식 방','가상 소식','가상 요약',1,$4,$5)",[WS_A,day,room,'tg:'+room+day,hidden?'2026-12-28T00:00:00Z':null]);
  for(const f of BEFORE.slice(0,opAt))await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await feed('-100','2026-12-27');await feed('-100','2026-12-26',true);
  for(const f of BEFORE.slice(opAt))await pool.query(await read('supabase/migrations/'+f+'.sql'));
  const arch=await read('supabase/migrations/20261201153000_tg_archive.sql'),fam=await read('supabase/migrations/20261105100000_family_notes.sql');
  await pool.query(slice(arch,'create table public.app_tg_archive_messages','create table public.app_tg_archive_files').replace(/-- 문서 첨부 글자[^\n]*\n$/,''));
  await pool.query(`alter table public.app_tg_archive_messages enable row level security;
   revoke all on table public.app_tg_archive_messages from public, anon, authenticated, service_role;
   grant select on table public.app_tg_archive_messages to authenticated;`);
  await pool.query(slice(arch,'create policy tg_archive_messages_owner_read','create policy tg_archive_files_owner_read'));
  await pool.query(slice(fam,'create table public.app_family_notes','create policy app_family_notes_owner_select'));
  await pool.query("grant select on public.app_family_notes to authenticated; create policy app_family_notes_owner_select on public.app_family_notes for select to authenticated using (private.app_is_workspace_owner(workspace_id));");
  await pool.query("insert into supabase_migrations.schema_migrations(version,name) values('20261201153000','tg_archive'),('20261115100000','news_for_all')");
  const say=(room,id,at,body,o={})=>pool.query("insert into public.app_tg_archive_messages(workspace_id,room_key,room_label,message_id,sent_at,day,sender_key,body,file_name,file_kind) values($1,$2,$3,$4,$5::timestamptz,($5::timestamptz at time zone 'Asia/Seoul')::date,$6,$7,$8,$9)",[o.ws||WS_A,room,o.label||'가상 원문 방',id,at,KEY,body,o.file||null,o.kind||null]);
  await say('-200',1,'2026-12-28T15:30:00Z','첫 글');                       // 한국 12/29 00:30
  await say('-200',2,'2026-12-29T02:00:00Z','둘째 줄\n이어지는   글 '+'가'.repeat(80));
  await say('-200',3,'2026-12-27T02:00:00Z','이틀 앞 글');
  await say('300',9,'2026-12-29T01:00:00Z',null,{file:'가상자료.hwp',kind:'doc',label:'가상 한 사람'});
  await say('-100',5,'2026-12-27T03:00:00Z','AI가 정리한 날의 글');
  await say('-100',4,'2026-12-26T03:00:00Z','지운 소식만 있는 날의 글');
  await say('-100',6,'2026-12-29T03:00:00Z','정리 끈 뒤의 글');
  await say(FAMILY,7,'2026-12-29T03:10:00Z','가족 방 글은 나오지 않는다');
  await say('-200',1,'2026-12-29T03:20:00Z','남의 작업공간 글',{ws:WS_B});
  await pool.query("insert into public.app_family_notes(workspace_id,kind,body,firmness,origin,origin_day,source_ref,status) values($1,'remind','가상 한 줄','unclear','telegram','2026-12-01',$2,'new')",[WS_A,familyRef(FAMILY)]);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),server=fn=>as('service_role','',fn);
  const values=rows=>Object.fromEntries(rows.map(r=>[r.item,r.value]));
  const lines=(who,from='2026-12-23',to='2026-12-29')=>who(c=>c.query('select public.app_tg_archive_day_lines($1,$2) r',[from,to])).then(r=>r.rows[0].r);
  const set=(who,room,arc=true)=>who(c=>c.query('select public.app_feed_room_set($1,null,$2) r',[room,arc])).then(r=>r.rows[0].r);
  const pin=(who,room)=>who(c=>c.query('select public.app_feed_room_pin($1,true) r',[room])).then(r=>r.rows[0].r);
  const touch=(who,room,label,kind)=>who(c=>c.query('select public.app_feed_room_touch($1,$2,$3,$4,null) r',[WS_A,room,label,kind])).then(r=>r.rows[0].r);
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);

  await t.test('파일: 확장 규칙 통과, 새 함수는 INVOKER, 정책·표·트리거 없음, 요약 3줄',()=>{
   for(const sql of [precheck,postcheck,snapshot])assert.equal(checkSQL(sql).baselineNull,false);
   for(const mode of ['apply','dry-run']){
    const plan=prepareMigration({mode,version,runId:'1',root});
    assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');assert.deepEqual(plan.createdTables,[]);
    assert.ok(![...plan.review.definer].includes('public.app_tg_archive_day_lines'));assert.equal(plan.review.policies,0);assert.equal(plan.review.triggers,0);
   }
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.equal(summary.trim().split('\n').length,3);
   const code=migration.replace(/--.*$/gm,'');
   assert.deepEqual([...code.matchAll(/^grant [^;]*;/gim)].map(m=>m[0].replace(/^grant execute on function public\./,'')),['app_tg_archive_day_lines(date, date) to authenticated;',
    'app_feed_room_touch(uuid, text, text, text, text) to service_role;','app_feed_room_set(text, uuid, boolean) to authenticated;','app_feed_room_pin(text, boolean) to authenticated;']);
   assert.doesNotMatch(code,/rtw_|create policy|create table|\bto (anon|public)\b/i);
  });
  await t.test('적용 앞: 수집함에만 있는 방은 폴더·고정·이름을 받지 않는다(고칠 까닭)',async()=>{
   await assert.rejects(set(owner,'-200'),/TGDG_NOT_FOUND/);await assert.rejects(pin(owner,'-200'),/TGDG_NOT_FOUND/);await assert.rejects(touch(server,'-200','가상 원문 방','group'),/TGDG_NO_ROOM/);
   const v=values(beforeCheck);for(const [k,x] of Object.entries(v))if(!/hash/.test(k))assert.equal(x,'예',k);
  });
  await t.test('시험 적용은 흔적 없음, 적용 뒤 확인 모두 예·표 권한과 정책 그대로',async()=>{
   await run('dry-run','1');assert.deepEqual((await pool.query(snapshot)).rows,before);
   await run('apply','2');
   const v=values(await readOnly(postcheck));for(const [k,x] of Object.entries(v))if(!/hash/.test(k))assert.equal(x,'예',k);
   assert.equal(v['tables, policies and grants hash'],values(beforeCheck)['tables, policies and grants hash']);
  });
  await t.test('한 줄: 메시지 수·마지막 글 60자 한 줄·첨부 종류, AI 정리한 날(지운 것 포함)·가족 방·남의 글 없음, 새 날 먼저',async()=>{
   const got=await lines(owner);
   assert.deepEqual(got.map(l=>[l.room_key,l.day,l.message_count]),[['-100','2026-12-29',1],['-200','2026-12-29',2],['300','2026-12-29',1],['-200','2026-12-27',1]]);
   const l=got[1];assert.equal(l.first_id,1);assert.equal(l.room_label,'가상 원문 방');assert.equal([...l.last_text].length,60);assert.ok(l.last_text.startsWith('둘째 줄 이어지는 글 가'));assert.equal(l.last_file,null);
   assert.deepEqual([got[2].last_text,got[2].last_file],['','doc']);
   assert.ok(!JSON.stringify(got).includes('가족')&&!JSON.stringify(got).includes('남의'));
  });
  await t.test('권한: 남에게는 빈 목록, 로그인 안 함·서버 키는 부를 수 없음, 기간 7일까지',async()=>{
   assert.deepEqual(await lines(stranger),[]);
   await assert.rejects(lines(fn=>as('anon','',fn)),/permission denied/);await assert.rejects(lines(server),/permission denied/);
   await assert.rejects(lines(owner,'2026-12-22','2026-12-29'),/TGDG_RANGE/);await assert.rejects(lines(owner,'2026-12-29','2026-12-28'),/TGDG_RANGE/);
   await pool.query("delete from public.app_operator_features where workspace_id=$1 and feature='telegram'",[WS_A]);
   assert.deepEqual(await lines(owner),[],'운영자 기능이 꺼지면 보이지 않는다');
   await pool.query("insert into public.app_operator_features(workspace_id,feature) values($1,'telegram')",[WS_A]);
  });
  await t.test('방 함수 셋: 수집함에만 있는 방도 이름·보관·고정이 되고, 아무 데도 없는 방·남은 전처럼 거절',async()=>{
   assert.equal((await touch(server,'-200','가상 새 이름','group')).ok,true);
   assert.equal((await pin(owner,'-200')).changed,true);
   assert.deepEqual((await lines(owner)).filter(l=>l.room_key==='-200').map(l=>[l.room_label,l.chat_kind])[0],['가상 새 이름','group']);
   assert.equal((await set(owner,'300')).archived,true);
   assert.equal((await pool.query("select room_label from public.app_feed_rooms where room_key='300'")).rows[0].room_label,'가상 한 사람');
   assert.equal((await pin(owner,'-100')).ok,true,'소식이 있던 방은 전과 같다');
   for(const f of [()=>set(owner,'-404'),()=>pin(owner,'-404')])await assert.rejects(f(),/TGDG_NOT_FOUND/);
   await assert.rejects(touch(server,'-404','없는 방','group'),/TGDG_NO_ROOM/);await assert.rejects(touch(owner,'-200','x','group'),/permission denied/);
   await assert.rejects(set(stranger,'300'));await assert.rejects(pin(stranger,'-200'));
  });
  await t.test('되돌리기: 함수가 앞 판과 같고 정한 고정·보관은 남는다',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.equal((await pool.query('select count(*)::int n from public.app_feed_rooms where pinned_at is not null')).rows[0].n,2);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

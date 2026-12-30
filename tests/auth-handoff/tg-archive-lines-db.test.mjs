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
  // 뉴스방 칸(20261115100000)과 '기다리는 것' 표·넣기 함수(운영자 기능 표가 있는 자리에서 원문 그대로).
  await pool.query('alter table public.app_feed_rooms add column news_at timestamptz');
  for(const f of ['20261216200000_waiting_items','20261222180000_waiting_same_promise'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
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
    'app_feed_room_touch(uuid, text, text, text, text) to service_role;','app_feed_room_set(text, uuid, boolean) to authenticated;','app_feed_room_pin(text, boolean) to authenticated;',
    'app_tg_promise_scope(uuid, text, date, text) to service_role;','app_tg_promise_save(uuid, text, text, jsonb) to service_role;','app_feed_room_ai(text, boolean) to authenticated;']);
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
  // ---- 약속 뽑기(2026-12-30 사용자 결정) -------------------------------------------------------------------------------------------
  const D='2026-12-29',BATCH=n=>String(n).repeat(32).slice(0,32);
  const scope=(who,room,b=BATCH('a'),day=D)=>who(c=>c.query('select public.app_tg_promise_scope($1,$2,$3,$4) r',[WS_A,room,day,b])).then(r=>r.rows[0].r);
  const save=(who,room,b,rows)=>who(c=>c.query('select public.app_tg_promise_save($1,$2,$3,$4) r',[WS_A,room,b,JSON.stringify(rows)])).then(r=>r.rows[0].r);
  const ai=(who,room,on)=>who(c=>c.query('select public.app_feed_room_ai($1,$2) r',[room,on])).then(r=>r.rows[0].r);
  const promise=(room,ref,what,o={})=>({origin:'telegram',who_key:o.key||'a1b2c3d4e5f6a7b8',who_name:'가상 위원장',what,due_day:null,said_day:D,said_at:o.at||'2026-12-29T03:00:00Z',source_ref:o.ref||`wait:tg:r:${room}:${D}:${ref}`});
  const waits=async()=>(await pool.query('select what,status from public.app_waiting_items order by what')).rows.map(r=>r.what+'='+r.status);
  const person=async(room,label,key,self=false)=>{const id=(await pool.query("insert into public.app_tg_senders(workspace_id,sender_key,is_self) values($1,$2,$3) on conflict (workspace_id,sender_key) where sender_key is not null do update set updated_at=now() returning id",[WS_A,key,self])).rows[0].id;
   await pool.query('insert into public.app_tg_day_senders(workspace_id,room_key,day,label,sender_id) values($1,$2,$3,$4,$5)',[WS_A,room,D,label,id]);};
  await t.test('약속 넣기: 같은 묶음은 두 번째에 done, 다시 넣어도 한 줄, 서버 키만 부른다',async()=>{
   assert.deepEqual(await scope(server,'-200'),{ok:true,skip:null,one_sender:false,bot_labels:[]});
   const first=await save(server,'-200',BATCH('a'),[promise('-200','11','자료 보내 주기')]);
   assert.equal(first.added,1);assert.equal(first.ok,true);
   assert.equal((await scope(server,'-200')).skip,'done');
   const again=await save(server,'-200',BATCH('a'),[promise('-200','12','다른 말로 적힌 같은 약속')]);
   assert.equal(again.late,true);assert.equal(again.added,0);
   assert.equal((await save(server,'-200',BATCH('b'),[promise('-200','11','글이 달라도 같은 메시지')])).skipped,1,'같은 메시지는 한 줄');
   assert.equal((await save(server,'-200',BATCH('c'),[])).added,0,'약속이 없는 묶음도 마침으로 적는다');
   assert.equal((await scope(server,'-200',BATCH('c'))).skip,'done');
   assert.deepEqual(await waits(),['자료 보내 주기=waiting']);
   for(const who of [owner,stranger,fn=>as('anon','',fn)]){await assert.rejects(scope(who,'-200'),/permission denied/);await assert.rejects(save(who,'-200',BATCH('d'),[]),/permission denied/);}
   // 넣기가 거절되면 마침으로 적지 않는다(다시 보내면 다시 뽑는다).
   await assert.rejects(save(server,'-200',BATCH('e'),[{...promise('-200','13','x'),said_at:null}]),/WAITING_BAD_INPUT/);
   assert.equal((await scope(server,'-200',BATCH('e'))).skip,null);
   for(let i=0;i<32;i++)await save(server,'-200',i.toString(16).padStart(32,'0'),[]);
   assert.equal((await pool.query("select cardinality(promise_batches) n from public.app_feed_rooms where room_key='-200'")).rows[0].n,30);
  });
  await t.test('뉴스방은 news, 방송 채널(쓴 사람 하나)은 one_sender, 여럿이 쓰는 큰 단체방은 아님',async()=>{
   await touch(server,'-100','가상 큰 방','channel');
   await person('-100','A','c0c0c0c0c0c0c0c0');
   assert.equal((await scope(server,'-100')).one_sender,true);
   await person('-100','B','d0d0d0d0d0d0d0d0');
   assert.equal((await scope(server,'-100')).one_sender,false);
   await pool.query("update public.app_feed_rooms set news_at=now() where room_key='-100'");
   assert.equal((await scope(server,'-100')).skip,'news');
   await pool.query("update public.app_feed_rooms set news_at=null where room_key='-100'");
  });
  await t.test('AI 방: 주인만 정하고, 그 방 줄(새 줄·옛 줄)만 치웠다가 빼면 돌아온다, 다른 방 줄과 이미 닫은 줄은 그대로',async()=>{
   await say('777',1,'2026-12-29T01:00:00Z','가상 AI 답',{label:'가상 AI'});
   await feed('777','2026-12-20');
   await save(server,'777',BATCH('a'),[promise('777','21','AI가 한 약속',{key:'b0b0b0b0b0b0b0b0'})]);
   await pool.query("insert into public.app_waiting_items(workspace_id,origin,who_name,what,said_day,source_ref) values($1,'telegram','가상 AI','옛 AI 약속','2026-12-20','wait:tg:7772026-12-20'),($1,'telegram','가상','비슷한 방 번호','2026-12-20','wait:tg:r:777:9:2026-12-20:1')",[WS_A]);
   await pool.query("insert into public.app_waiting_items(workspace_id,origin,who_name,what,said_day,source_ref,status,decided_at) values($1,'telegram','가상 AI','내가 닫은 줄','2026-12-20','wait:tg:r:777:2026-12-20:3','dropped','2026-12-21T00:00:00Z')",[WS_A]);
   await assert.rejects(ai(stranger,'777',true));await assert.rejects(ai(server,'777',true),/permission denied/);await assert.rejects(ai(owner,'-404',true),/TGDG_NOT_FOUND/);
   const on=await ai(owner,'777',true);assert.equal(on.changed,true);assert.equal(on.moved,2);
   assert.equal((await ai(owner,'777',true)).changed,false);
   assert.deepEqual(await waits(),['AI가 한 약속=dropped','내가 닫은 줄=dropped','비슷한 방 번호=waiting','옛 AI 약속=dropped','자료 보내 주기=waiting']);
   assert.equal((await scope(server,'777',BATCH('f'))).skip,'ai');
   const late=await save(server,'777',BATCH('f'),[promise('777','22','늦게 온 답')]);assert.equal(late.late,true);assert.equal(late.added,0);
   const off=await ai(owner,'777',false);assert.equal(off.moved,2);assert.equal(off.ai_at,null);
   assert.deepEqual(await waits(),['AI가 한 약속=waiting','내가 닫은 줄=dropped','비슷한 방 번호=waiting','옛 AI 약속=waiting','자료 보내 주기=waiting']);
   assert.equal((await lines(owner)).some(l=>l.room_key==='777'),true,'원문은 화면에 그대로');
   await assert.rejects(owner(c=>c.query("update public.app_feed_rooms set ai_at=now() where room_key='777'")),/permission denied/);
  });
  await t.test('단체방의 봇: AI 방으로 정한 1:1 방의 상대와 같은 사람의 라벨만, 나와 다른 사람은 아님',async()=>{
   await person('777','A','b0b0b0b0b0b0b0b0');                    // 1:1 방의 상대(AI)
   for(const [l,k] of [['A','b0b0b0b0b0b0b0b0'],['B','e0e0e0e0e0e0e0e0'],['C','f0f0f0f0f0f0f0f0']])await person('-200',l,k);
   assert.deepEqual((await scope(server,'-200',BATCH('9'))).bot_labels,[],'AI 방으로 정하기 전');
   await ai(owner,'777',true);
   assert.deepEqual((await scope(server,'-200',BATCH('9'))).bot_labels,[],"그 방에서 '나'를 모르면 아무도 봇으로 보지 않는다");
   await person('777','B','e0e0e0e0e0e0e0e0');await pool.query("update public.app_tg_senders set is_self=true where sender_key='e0e0e0e0e0e0e0e0'");
   assert.deepEqual((await scope(server,'-200',BATCH('9'))).bot_labels,['A']);
   // 단체방을 AI 방으로 정해도 그 방 사람들을 다른 방에서 빼지 않는다.
   await ai(owner,'777',false);await ai(owner,'-200',true);await person('-100','C','f0f0f0f0f0f0f0f0');
   assert.deepEqual((await scope(server,'-100',BATCH('9'))).bot_labels,[]);
   await ai(owner,'-200',false);
  });
  await t.test('되돌리기: 함수가 앞 판과 같고 정한 고정·보관은 남는다',async()=>{
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
   assert.equal((await pool.query('select count(*)::int n from public.app_feed_rooms where pinned_at is not null')).rows[0].n,2);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

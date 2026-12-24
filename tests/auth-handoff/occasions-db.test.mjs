// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// OCCASIONS DB(20261226160000_occasions): 생활 › 경조사 칸의 표 셋 — through the approved DB workflow runner.
// 지킬 것: 전체 기능('full_app') 작업공간의 주인만 읽고 씀(허용 없는 이용자는 서버가 거절, 남의 작업공간 0줄·anon·service_role 권한 없음·위임 열쇠 0줄),
//   계좌·전화 모양 숫자는 어느 글자 칸에도 남지 않음(서버가 지움), 다른 작업공간의 사람·경조사에 잇지 못함, 낸 돈·받은 돈 자리,
//   판 번호는 하나씩만, 삭제는 휴지통 표시이고 살아 있는 줄은 지워지지 않음, 휴지통 줄은 꺼내기만, 크기·줄 수 상한, 작업공간과 함께 사라짐,
//   DEFINER 없음, 되돌리기 = snapshot 그대로(줄이 있으면 멈춤).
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
const version='20261226160000',name='occasions',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

const LONER='20000000-0000-4000-8000-000000000009',WS_C='21000000-0000-4000-8000-000000000009';
const prerequisites=`
  insert into auth.users values ('${OWNER}'), ('${STRANGER}'), ('${LONER}');
  insert into public.app_workspaces values ('${WS_C}');
  insert into public.app_workspace_members values ('${WS_C}', '${LONER}', 'owner');
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
  create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$
    select wm.workspace_id from public.app_workspace_members wm where wm.user_id=(select auth.uid()) and wm.role='owner' $$;
  revoke all on function private.app_my_owner_workspaces() from public; grant execute on function private.app_my_owner_workspaces() to authenticated;
  create table public.app_operator_features(workspace_id uuid not null references public.app_workspaces(id) on delete cascade, feature text not null,
    primary key (workspace_id, feature), constraint app_operator_features_feature_check check (feature in ('calls', 'ai_on', 'full_app')));
  alter table public.app_operator_features enable row level security;
  revoke all on table public.app_operator_features from public, anon, authenticated, service_role;
  create function private.app_workspace_has_feature(p_workspace uuid, p_feature text) returns boolean language sql stable security definer set search_path='' as $$
    select p_workspace is not null and p_feature is not null and private.app_is_workspace_owner(p_workspace)
       and exists (select 1 from public.app_operator_features f where f.workspace_id=p_workspace and f.feature=p_feature) $$;
  create function private.app_my_feature_workspaces(p_feature text) returns setof uuid language sql stable security definer set search_path='' as $$
    select f.workspace_id from public.app_operator_features f where f.feature=p_feature and f.workspace_id in (select private.app_my_owner_workspaces()) $$;
  revoke all on function private.app_workspace_has_feature(uuid,text), private.app_my_feature_workspaces(text) from public;
  grant execute on function private.app_workspace_has_feature(uuid,text), private.app_my_feature_workspaces(text) to authenticated;
  -- 전체 기능 작업공간 둘(서로 못 보는지 보려고 둘), 줄인 이용자 하나(LONER).
  insert into public.app_operator_features values ('${WS_A}','full_app'), ('${WS_B}','full_app'), ('${WS_C}','calls');
  insert into supabase_migrations.schema_migrations(version,name) values ('20261225020000','slim_users_ai_off');
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;`;
const P='public.app_occasion_people',O='public.app_occasions',M='public.app_occasion_money',TABLES=[P,O,M];

test('occasions db: plan, dry-run, apply, owner only, account numbers, links, revision, trash, limits, rollback',{timeout:240000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'occasions-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL]=await Promise.all(['precheck','postcheck','snapshot','rollback'].map(k=>read('docs/'+stem+'.'+k+'.sql')));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn,claims){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query("select set_config('request.jwt.claims',$1,true)",[claims?JSON.stringify(claims):'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const owner=fn=>as('authenticated',OWNER,fn),stranger=fn=>as('authenticated',STRANGER,fn),loner=fn=>as('authenticated',LONER,fn);
  const delegated=fn=>as('authenticated',OWNER,fn,{sub:OWNER,client_id:'fake-outside-app'});
  const q=(who,sql,args)=>who(c=>c.query(sql,args));
  const person=(ws,name='한가람',relation='가짜 동기')=>[`insert into ${P}(workspace_id,name,relation) values ($1,$2,$3) returning id,rev,name,relation`,[ws,name,relation]];
  const occ=(ws,pid,o={})=>[`insert into ${O}(workspace_id,person_id,whose,kind,on_date,at_time,place,memo) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id,rev,place,memo`,[ws,pid,o.whose||(pid?'theirs':'mine'),o.kind||'wedding',o.date||'2027-03-13',o.time||null,o.place||'',o.memo||'']];
  const money=(ws,oid,pid,dir,amount)=>[`insert into ${M}(workspace_id,occasion_id,person_id,dir,amount) values ($1,$2,$3,$4,$5) returning id,rev`,[ws,oid,pid,dir,amount]];
  const before=(await pool.query(snapshot)).rows,beforeCheck=await readOnly(precheck);
  let pid,pid2,oid,mine,otherPid,otherOid;

  await t.test('approval plan: expanded rules, full flow, no definer function',()=>{
   const plan=prepareMigration({mode:'apply',version,runId:'1',root});
   assert.equal(plan.rules,'expanded');assert.equal(plan.flow,'full');
   assert.deepEqual(plan.review.definer,[]);
   assert.match(toDryRun(migration),/rollback;\s*$/);
   assert.doesNotMatch(migration.replace(/--.*$/gm,''),/security\s+definer/i);
  });
  await t.test('precheck: all yes before apply',()=>{for(const r of beforeCheck)if(r.item!=='recent migrations')assert.equal(r.value,'예',r.item);});
  await t.test('dry-run leaves schema and history unchanged',async()=>{
   const dry=await run('dry-run','9991');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
  await t.test('apply passes postcheck; second apply refused',async()=>{
   const apply=await run('apply','9992');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','9993')).ok,false);
  });
  await t.test('owner adds a person, an occasion and money; reads them back',async()=>{
   const p=(await q(owner,...person(WS_A))).rows[0];pid=p.id;assert.equal(p.rev,1);
   pid2=(await q(owner,...person(WS_A,'서다온',''))).rows[0].id;
   oid=(await q(owner,...occ(WS_A,pid,{time:'12:30',place:'가상웨딩홀 3층',memo:'가짜 메모'}))).rows[0].id;
   mine=(await q(owner,...occ(WS_A,null,{date:'2025-05-24',memo:'내 가짜 결혼식'}))).rows[0].id;
   assert.equal((await q(owner,...money(WS_A,oid,pid,'out',100000))).rows[0].rev,1);
   await q(owner,...money(WS_A,mine,pid,'in',50000));await q(owner,...money(WS_A,mine,pid2,'in',100000));
   assert.equal((await q(owner,`select 1 from ${O}`)).rowCount,2);
   assert.equal((await q(owner,`select sum(amount)::int s from ${M} where dir='in'`)).rows[0].s,150000);
   // 음력 생일: 날짜 없이 음력 월·일 + 해마다.
   assert.equal((await q(owner,`insert into ${O}(workspace_id,person_id,kind,yearly,lunar_month,lunar_day) values ($1,$2,'birthday',true,12,5)`,[WS_A,pid2])).rowCount,1);
  });
  await t.test('account-like and phone-like numbers never stay in any text column (server removes them)',async()=>{
   const dirty='가상은행 123-456-789012 예금주';
   const p=(await q(owner,...person(WS_A,'표나루 3333-01-1234567','동네 01000000000'))).rows[0];
   assert.equal(p.name,'표나루');assert.equal(p.relation,'동네');
   const o=(await q(owner,...occ(WS_A,pid,{date:'2027-04-01',place:'가상홀 2층 110-222-333444',memo:dirty+'\n연락처 010-0000-0000'}))).rows[0];
   assert.equal(o.place,'가상홀 2층');assert.doesNotMatch(o.memo,/\d{3}/);assert.match(o.memo,/가상은행/);
   // 고칠 때도 지운다. 날짜·시간·층수 같은 짧은 숫자는 남는다.
   const u=(await q(owner,`update ${O} set memo=$2,place='가상병원 장례식장 5호실',rev=2 where id=$1 and rev=1 returning memo,place`,[o.id,'발인 2027-03-13 06:30 · 조의금 987-65-432109'])).rows[0];
   assert.equal(u.memo,'발인 2027-03-13 06:30 · 조의금');assert.equal(u.place,'가상병원 장례식장 5호실');
   const pu=(await q(owner,`update ${P} set relation='직장 02-000-0000',rev=2 where id=$1 returning relation`,[p.id])).rows[0];
   assert.equal(pu.relation,'직장');
   // 표 전체에 긴 숫자 묶음이 한 군데도 없다.
   const left=(await pool.query(`select (select count(*) from ${P} where name ~ '[0-9]{7,}|[0-9]-[0-9]{3,}-' or relation ~ '[0-9]{7,}|[0-9]-[0-9]{3,}-')
     +(select count(*) from ${O} where place ~ '[0-9]{7,}|[0-9]{3}-[0-9]{2,}-[0-9]{4,}' or memo ~ '[0-9]{7,}|[0-9]{3}-[0-9]{2,}-[0-9]{4,}') n`)).rows[0].n;
   assert.equal(Number(left),0);
   // 화면 규칙과 같은 본보기 표(tests/occasion-clean-cases.json): 지워야 할 것·남겨야 할 것·알려진 한계.
   const cases=JSON.parse(await read('tests/occasion-clean-cases.json'));
   const cleaned=async raw=>(await q(owner,'select private.app_occasion_clean($1) v',[raw])).rows[0].v;
   assert.ok(cases.remove.length>=20&&cases.keep.length>=10);
   for(const [raw,want] of cases.remove)assert.equal(await cleaned(raw),want,raw);
   for(const raw of cases.keep)assert.equal(await cleaned(raw),raw,raw);
   for(const [raw,want] of cases.limits)assert.equal(await cleaned(raw),want,raw);
   // 표에 실제로 넣어도 같다: 빈칸·점으로 끊은 계좌가 메모·장소에 남지 않는다.
   const sp=(await q(owner,...occ(WS_A,pid,{date:'2027-05-01',place:'가상홀 · 가상은행 110 222 333444',memo:'마음 전하실 곳\n신랑 한가람 123.456.789012\n2027.11.16 14:00 예식'}))).rows[0];
   assert.equal(sp.place,'가상홀 · 가상은행');assert.equal(sp.memo,'마음 전하실 곳\n신랑 한가람\n2027.11.16 14:00 예식');
   // 이름이 숫자뿐이면 지우고 나서 빈 이름이라 거절.
   await assert.rejects(q(owner,...person(WS_A,'1234567890123','')),{code:'23514'});
   // 계좌·전화·주소·생년을 담을 칸이 없다.
   const cols=(await pool.query(`select column_name c from information_schema.columns where table_schema='public' and table_name like 'app_occasion%' order by 1`)).rows.map(r=>r.c);
   assert.deepEqual(cols.filter(c=>/account|bank|phone|tel|address|birth|email|url|link|raw/.test(c)),[]);
  });
  await t.test('revision must rise by exactly one on every table',async()=>{
   assert.equal((await q(owner,`update ${O} set place='가상컨벤션',rev=2 where id=$1 and rev=1`,[oid])).rowCount,1);
   assert.equal((await q(owner,`update ${O} set place='옛 기기',rev=2 where id=$1 and rev=1`,[oid])).rowCount,0);
   for(const [tb,set] of [[O,"memo='x'"],[P,"relation='x'"],[M,'amount=1']]){
    await assert.rejects(q(owner,`update ${tb} set ${set} where workspace_id=$1`,[WS_A]),{code:'40001',message:'OCCASION_STALE'},tb);
    await assert.rejects(q(owner,`update ${tb} set ${set},rev=rev+2 where workspace_id=$1`,[WS_A]),{code:'40001',message:'OCCASION_STALE'},tb);
   }
   assert.equal((await q(owner,`update ${M} set amount=200000,rev=2 where occasion_id=$1 and dir='out' and rev=1`,[oid])).rowCount,1);
  });
  await t.test('insert cannot set revision, trash mark or times; fixed columns cannot be updated',async()=>{
   for(const col of ['rev','deleted_at','created_at','updated_at'])await assert.rejects(q(owner,`insert into ${P}(workspace_id,name,${col}) values ($1,'x',${col==='rev'?'7':'now()'})`,[WS_A]),{code:'42501'},col);
   for(const set of [`workspace_id='${WS_B}'`,'id=gen_random_uuid()','person_id=null',"whose='mine'",'created_at=now()','updated_at=now()'])await assert.rejects(q(owner,`update ${O} set rev=rev+1,`+set),{code:'42501'},set);
   for(const set of [`workspace_id='${WS_B}'`,"dir='in'",'occasion_id=gen_random_uuid()','person_id=gen_random_uuid()'])await assert.rejects(q(owner,`update ${M} set rev=rev+1,`+set),{code:'42501'},set);
   for(const tb of TABLES)await assert.rejects(q(owner,'truncate '+tb),{code:'42501'},tb);
  });
  await t.test('other workspace sees and changes nothing; cannot write into it or link across workspaces',async()=>{
   otherPid=(await q(stranger,...person(WS_B,'남의 가짜 사람'))).rows[0].id;
   otherOid=(await q(stranger,...occ(WS_B,otherPid))).rows[0].id;
   for(const tb of TABLES){
    assert.equal((await q(loner,`select 1 from ${tb}`)).rowCount,0,tb);
    assert.equal((await q(stranger,`update ${tb} set rev=rev+1 where workspace_id=$1`,[WS_A])).rowCount,0,tb);
    assert.equal((await q(stranger,`delete from ${tb} where workspace_id=$1`,[WS_A])).rowCount,0,tb);
   }
   assert.equal((await q(stranger,`select 1 from ${P}`)).rowCount,1);
   await assert.rejects(q(stranger,...person(WS_A)),{code:'42501'});
   await assert.rejects(q(stranger,...occ(WS_A,pid)),{code:'42501'});
   // 내 작업공간 줄에 남의 사람·경조사를 잇지 못한다(두 칸 외래 키).
   await assert.rejects(q(owner,...occ(WS_A,otherPid)),{code:'23503'});
   await assert.rejects(q(owner,...money(WS_A,otherOid,pid,'out',1)),e=>['23503','23514'].includes(e.code));
   await assert.rejects(q(owner,...money(WS_A,mine,otherPid,'in',1)),{code:'23503'});
  });
  await t.test('money side: paid only on their occasion under that person, received only on mine',async()=>{
   await assert.rejects(q(owner,...money(WS_A,oid,pid2,'out',1)),{code:'23514',message:'OCCASION_MONEY_SIDE'});
   await assert.rejects(q(owner,...money(WS_A,oid,pid,'in',1)),{code:'23514',message:'OCCASION_MONEY_SIDE'});
   await assert.rejects(q(owner,...money(WS_A,mine,pid,'out',1)),{code:'23514',message:'OCCASION_MONEY_SIDE'});
   await assert.rejects(q(owner,...money(WS_A,oid,pid,'out',5)),{code:'23505'});
   await assert.rejects(q(owner,`update ${M} set amount=-1,rev=rev+1 where occasion_id=$1`,[oid]),{code:'23514'});
   await assert.rejects(q(owner,`update ${M} set amount=1000000001,rev=rev+1 where occasion_id=$1`,[oid]),{code:'23514'});
  });
  await t.test('a workspace without full_app is refused by the server',async()=>{
   await assert.rejects(q(loner,...person(WS_C)),{code:'42501'});
   await pool.query(`delete from public.app_operator_features where workspace_id='${WS_B}'`);
   for(const tb of [P,O])assert.equal((await q(stranger,`select 1 from ${tb}`)).rowCount,0,tb);
   assert.equal((await q(stranger,`update ${P} set relation='x',rev=rev+1`)).rowCount,0);
   await pool.query(`insert into public.app_operator_features values ('${WS_B}','full_app')`);
   assert.equal((await q(stranger,`select 1 from ${P}`)).rowCount,1);
  });
  await t.test('anon and service_role have no privilege; delegated client token gets nothing; guard is not callable',async()=>{
   for(const role of ['anon','service_role'])for(const tb of TABLES)for(const sql of [`select 1 from ${tb}`,`delete from ${tb} where true`,`update ${tb} set rev=rev+1`])
    await assert.rejects(as(role,'',c=>c.query(sql)),{code:'42501'},role+' '+sql);
   for(const tb of TABLES){
    assert.equal((await q(delegated,`select 1 from ${tb}`)).rowCount,0,tb);
    assert.equal((await q(delegated,`update ${tb} set rev=rev+1`)).rowCount,0,tb);
    assert.equal((await q(delegated,`delete from ${tb}`)).rowCount,0,tb);
   }
   await assert.rejects(q(delegated,...person(WS_A)),{code:'42501'});
   await assert.rejects(q(owner,'select private.app_occasion_guard()'),{code:'42501'});
   // 숫자 묶음 지우기는 글자만 다루는 순수 함수: 로그인한 사람만 부를 수 있고 anon·service_role은 못 부른다.
   assert.equal((await q(owner,`select private.app_occasion_clean('가상은행 123-456-789012 예금주') v`)).rows[0].v,'가상은행 예금주');
   for(const role of ['anon','service_role'])await assert.rejects(as(role,'',c=>c.query(`select private.app_occasion_clean('x')`)),{code:'42501'},role);
  });
  await t.test('delete is the trash: a live row is never removed, a trashed row can only be restored or purged',async()=>{
   assert.equal((await q(owner,`delete from ${O} where id=$1`,[oid])).rowCount,0);
   assert.equal((await q(owner,`delete from ${P} where id=$1`,[pid2])).rowCount,0);
   const trashed=(await q(owner,`update ${O} set deleted_at='2001-01-01',rev=3 where id=$1 and rev=2 returning deleted_at>now()-interval '1 minute' fresh`,[oid])).rows[0];
   assert.equal(trashed.fresh,true);
   await assert.rejects(q(owner,`update ${O} set memo='휴지통에서 고침',rev=4 where id=$1`,[oid]),{code:'55000',message:'OCCASION_IN_TRASH'});
   await assert.rejects(q(owner,`update ${O} set place='x',deleted_at=null,rev=4 where id=$1`,[oid]),{code:'55000',message:'OCCASION_IN_TRASH'});
   // 휴지통에 든 경조사의 돈 줄은 그대로 남아 있다가, 꺼내면 함께 돌아온다.
   assert.equal((await q(owner,`select amount from ${M} where occasion_id=$1`,[oid])).rows[0].amount,200000);
   assert.equal((await q(owner,`update ${O} set deleted_at=null,rev=4 where id=$1 and rev=3`,[oid])).rowCount,1);
   // 이어 둔 일정 번호는 휴지통에서도 비울 수 있다(일정을 함께 지웠을 때).
   await q(owner,`update ${O} set cal_id='primary',event_id='fakeevent1',rev=5 where id=$1`,[oid]);
   await q(owner,`update ${O} set deleted_at=now(),cal_id=null,event_id=null,rev=6 where id=$1`,[oid]);
   await q(owner,`update ${O} set deleted_at=null,rev=7 where id=$1`,[oid]);
   // 영구 삭제는 휴지통에 든 줄만. 경조사가 사라지면 돈 줄도 함께.
   const gone=(await q(owner,...occ(WS_A,pid,{date:'2027-09-09'}))).rows[0].id;
   await q(owner,...money(WS_A,gone,pid,'out',30000));
   await q(owner,`update ${O} set deleted_at=now(),rev=2 where id=$1`,[gone]);
   assert.equal((await q(stranger,`delete from ${O} where id=$1`,[gone])).rowCount,0);
   assert.equal((await q(owner,`delete from ${O} where id=$1`,[gone])).rowCount,1);
   assert.equal((await q(owner,`select 1 from ${M} where occasion_id=$1`,[gone])).rowCount,0);
   // 사람: 휴지통 → 꺼내기만.
   await q(owner,`update ${P} set deleted_at=now(),rev=rev+1 where id=$1`,[pid2]);
   await assert.rejects(q(owner,`update ${P} set name='x',rev=rev+1 where id=$1`,[pid2]),{code:'55000',message:'OCCASION_IN_TRASH'});
   assert.equal((await q(owner,`update ${P} set deleted_at=null,rev=rev+1 where id=$1`,[pid2])).rowCount,1);
   // 돈 줄은 값 하나라 바로 지운다(남의 것은 0줄).
   assert.equal((await q(stranger,`delete from ${M} where occasion_id=$1`,[mine])).rowCount,0);
   assert.equal((await q(owner,`delete from ${M} where occasion_id=$1 and person_id=$2`,[mine,pid2])).rowCount,1);
  });
  await t.test('pick, date, text, alert and event limits are refused by the server',async()=>{
   const ins=(cols,vals)=>`insert into ${O}(workspace_id,person_id,${cols}) values ($1,$2,${vals})`;
   const bad=[
    ins('kind,on_date',"'party','2027-01-01'"),
    ins('kind',"'wedding'"),
    ins('kind,on_date,whose',"'wedding','2027-01-01','mine'"),
    ins('kind,on_date,lunar_month',"'birthday','2027-01-01',3"),
    ins('kind,yearly,lunar_month,lunar_day',"'birthday',true,13,1"),
    ins('kind,yearly,lunar_month,lunar_day',"'birthday',true,1,31"),
    ins('kind,yearly,lunar_month,lunar_day',"'wedding',true,1,1"),
    ins('kind,lunar_month,lunar_day',"'birthday',1,1"),
    ins('kind,on_date',"'wedding','1800-01-01'"),
    ins('kind,on_date,place',"'wedding','2027-01-01',repeat('가',121)"),
    ins('kind,on_date,memo',"'wedding','2027-01-01',repeat('가',501)"),
    ins('kind,on_date,alerts',"'wedding','2027-01-01','{d9}'"),
    ins('kind,on_date,cal_id',"'wedding','2027-01-01','primary'"),
    ins('kind,on_date,cal_id,event_id',"'wedding','2027-01-01','primary',repeat('e',1025)"),
   ];
   for(const sql of bad)await assert.rejects(q(owner,sql,[WS_A,pid]),{code:'23514'},sql);
   await assert.rejects(q(owner,`insert into ${O}(workspace_id,kind,on_date,whose) values ($1,'wedding','2027-01-01','theirs')`,[WS_A]),{code:'23514'});
   assert.equal((await q(owner,...person(WS_A,'  앞뒤 빈칸  ',' 가짜 '))).rows[0].name,'앞뒤 빈칸');
   for(const [n,r] of [['',''],['   ',''],['가'.repeat(41),''],['x','가'.repeat(41)]])await assert.rejects(q(owner,...person(WS_A,n,r)),{code:'23514'},n);
   assert.equal((await q(owner,ins('kind,on_date,alerts',"'funeral','2027-01-01','{now,burial}'"),[WS_A,pid])).rowCount,1);
  });
  await t.test('row cap: the 2001st person is refused with a message that carries no content',async()=>{
   const n=Number((await q(owner,`select count(*) n from ${P}`)).rows[0].n);
   await q(owner,`insert into ${P}(workspace_id,name) select $1,'가짜 '||g from generate_series(1,$2::int) g`,[WS_A,2000-n]);
   await assert.rejects(q(owner,...person(WS_A,'넘침')),{code:'54000',message:'OCCASION_FULL'});
   assert.equal((await q(stranger,...person(WS_B,'남의 것'))).rowCount,1);
  });
  await t.test('gone with the workspace (account delete path), live rows included',async()=>{
   await pool.query(`insert into public.app_operator_features values ('${WS_C}','full_app')`);
   const p=(await q(loner,...person(WS_C))).rows[0].id,o=(await q(loner,...occ(WS_C,p))).rows[0].id;
   await q(loner,...money(WS_C,o,p,'out',10000));
   await pool.query(`delete from public.app_workspace_members where workspace_id='${WS_C}'; delete from public.app_workspaces where id='${WS_C}'`);
   for(const tb of TABLES)assert.equal((await pool.query(`select 1 from ${tb} where workspace_id='${WS_C}'`)).rowCount,0,tb);
  });
  await t.test('no other function reads the tables (sharing and other server paths stay closed)',async()=>{
   const rows=(await pool.query(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prosrc like '%app_occasion%' order by 1`)).rows.map(r=>r.proname);
   assert.deepEqual(rows,['app_occasion_guard']);
  });
  await t.test('rollback stops while rows exist (trashed ones too), then returns to the snapshot',async()=>{
   await assert.rejects(pool.query(rollbackSQL),/OCCASIONS_ROLLBACK_BLOCKED: rows exist/);await pool.query('rollback');
   await pool.query(`delete from ${M}; delete from ${O}; delete from ${P}`);
   await pool.query(rollbackSQL);
   assert.deepEqual((await pool.query(snapshot)).rows,before);
  });
 }finally{
  await closePool(pool);
  await cluster.stop().catch(()=>{});
 }
});

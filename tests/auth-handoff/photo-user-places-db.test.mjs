// Fresh local PostgreSQL only. No Supabase, OneDrive or production credentials. All data synthetic (가짜 좌표·가짜 번호).
// 위치 없는 사진에 내가 위치 넣기 1단계(20270218000000_photo_user_places, 이슈 5619, 설계 docs/design/photo-location.md 4·5·6절):
// - 주인이고 full_app이 켜진 작업공간만. 표에 직접 쓰는 길은 없고 읽기는 주인 줄만.
// - 넣기: 남의 번호·원본 위치가 있는 사진·1,001줄·(0,0)은 묶음 전부 거절. 넣기 → 답을 되넣기 = 처음 상태.
// - 할 일: 두 기기가 같은 줄을 못 받고, 옛 rev·다른 기기의 결과는 버린다.
// - 지도 읽기: 넣은 위치와 위치 없는 장수가 같은 기준이고, 지금 웹 화면(앞 열 칸만 읽음)의 결과가 그대로다. 사진 4만 장에서도 줄마다 표를 다시 훑지 않는다.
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
import {rowsItems,joinSources,groupPlaces} from '../../app/photo-places-model.mjs';
const version='20270218000000',stem=version+'_photo_user_places',MEMBER='20000000-0000-4000-8000-000000000003';
const PC1='30000000-0000-4000-8000-000000000001',PC2='30000000-0000-4000-8000-000000000002',NO_REV='30000000-0000-4000-8000-000000000009';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const prerequisites=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  create table public.app_operator_features(workspace_id uuid not null,feature text not null,primary key(workspace_id,feature));
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from public,anon,authenticated,service_role;
  create or replace function private.app_workspace_has_feature(p_workspace uuid,p_feature text) returns boolean language sql stable security definer set search_path='' as
   $$ select exists(select 1 from public.app_operator_features f where f.workspace_id=p_workspace and f.feature=p_feature) $$;
  create or replace function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as
   $$ select m.workspace_id from public.app_workspace_members m where m.user_id=(select auth.uid()) and m.role='owner' $$;
  grant execute on function private.app_workspace_has_feature(uuid,text),private.app_my_owner_workspaces() to authenticated;
  insert into public.app_workspace_members values ('${WS_A}','${MEMBER}','viewer');
  insert into public.app_operator_features values ('${WS_A}','full_app'),('${WS_B}','calls');`;

test('user photo places: put, undo, PC to-do, report, map read; owner with full_app only',{timeout:280000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'photo-user-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C','--locale-provider=icu','--icu-locale=en-US'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog(){},onError(){}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prerequisites);
  for(const f of ['20261026140000_diary_onedrive_db','20261028010000_onedrive_photo_index'])await pool.query(await read('supabase/migrations/'+f+'.sql'));
  for(const [v,n] of [['20261028220000','photo_menu_index'],['20261030150000','photo_sort']]){
   await pool.query((await read(`supabase/migrations/${v}_${n}.sql`)).match(/^(?:alter table public\.app_onedrive_|create (?:unique )?index app_onedrive_)[\s\S]*?;$/gm).join('\n'));
   await pool.query('insert into supabase_migrations.schema_migrations(version,name) values($1,$2)',[v,n]);
  }
  await pool.query(await read('supabase/migrations/20261223170000_onedrive_index_reads.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const as=async(role,sub,sql,args=[])=>{const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await c.query(sql,args);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const one=async(sql,args,sub=OWNER)=>(await as('authenticated',sub,sql,args)).rows[0].v;
  const points=(all=false,after=null,limit=5000)=>one('select public.app_photo_place_points($1,$2,$3) v',[all,after,limit]);
  const put=(rows,who)=>one('select public.app_photo_user_places_put($1::jsonb) v',[JSON.stringify(rows)],who);
  const todo=(pc=PC1,n=20)=>one('select public.app_photo_user_places_todo($1,$2) v',[pc,n]);
  const report=(rows,pc=PC1)=>one('select public.app_photo_user_places_report($1,$2::jsonb) v',[pc,JSON.stringify(rows)]);
  const rows=async()=>(await pool.query('select * from public.app_photo_user_places order by workspace_id,item_id')).rows;
  const row=async id=>(await rows()).find(r=>r.item_id===id);
  const at=async id=>{const r=(await points(true)).rows.find(x=>x[0]===id);return [r[4],r[5],r[10]];};
  const index=(id,lat,lon)=>pool.query('update public.app_onedrive_photos set lat=$2,lon=$3 where item_id=$1',[id,lat,lon]);
  const bad={code:'22023',message:'PHOTO_PLACES_BAD_INPUT'},no={code:'22023',message:'PHOTO_PLACES_NOT_ELIGIBLE'};
  const load=async(ws,list)=>{
   await pool.query("insert into public.app_onedrive_connections(workspace_id,refresh_token,scope,folder_id,folder_name,folder_path) values ($1,'synthetic-refresh-0001','files.readwrite user.read','TOP','가짜 맨 위','/drive/root:/가짜 맨 위')",[ws]);
   await pool.query("insert into public.app_onedrive_folders(workspace_id,item_id,parent_id,name,enabled) values ($1,'F1','TOP','첫 폴더',true),($1,'F2','F1','속 폴더',true),($1,'OFF','TOP','끈 폴더',false)",[ws]);
   for(const [id,parent,lat=null,lon=null,kind='photo',trashed=null,approx=false] of list)await pool.query("insert into public.app_onedrive_photos(workspace_id,item_id,parent_id,name,taken_at,approx,taken_day,kind,size_bytes,width,height,lat,lon,trashed_at,sha1) values ($1,$2,$3,$2||'.jpg','2026-12-01T15:00:00.123Z',$8,'2026-12-02',$6,1000,40,30,$4,$5,$7,repeat('a',40))",[ws,id,parent,lat,lon,kind,trashed,approx]);
  };
  let before10;

  await t.test('guard, plan, dry-run without change, apply, second apply refused, rollback leaves nothing',async()=>{
   const c=await pool.connect();try{await assert.rejects(c.query(migration),/PHOTO_USER_PLACES_PREREQUISITE_CHANGED/);await c.query('rollback');}finally{c.release();}
   await pool.query(await read('supabase/migrations/20270125000000_photo_place_names.sql'));
   await load(WS_A,[['a1','F2'],['a2','F2'],['a3','TOP'],['a4','F1',null,null,'photo',null,true],['zero','F1',0,0],['has','F1',10.1234567,20.5],['vid','F1',null,null,'video'],['gone','F1',null,null,'photo','2026-12-05T00:00:00Z'],['off','OFF']]);
   await load(WS_B,[['other','F1']]);
   before10=[await points(true),await points(false),await points(true,null,2)];
   assert.equal(prepareMigration({mode:'apply',version,runId:'1',root}).flow,'full');
   const before=(await pool.query(snapshot)).rows;
   for(const r of await readOnly(precheck))assert.equal(r.value,'예',r.item);
   const dry=await run('dry-run','2');assert.equal(dry.ok,true,dry.summary);assert.deepEqual((await pool.query(snapshot)).rows,before);
   const apply=await run('apply','3');assert.equal(apply.ok,true,apply.summary);
   for(const r of await readOnly(postcheck))assert.equal(r.value,'예',r.item);
   assert.equal((await run('apply','4')).ok,false);
   await pool.query(rollbackSQL);assert.deepEqual((await pool.query(snapshot)).rows,before,'rollback leaves nothing behind');
   assert.equal((await run('apply','5')).ok,true);
   assert.equal(summary.trim().split('\n').length,3);
  });
  await t.test('the current web screen is unchanged: same answer except one trailing column, which its reader ignores',async()=>{
   const now=[await points(true),await points(false),await points(true,null,2)];
   for(const [i,v] of now.entries()){
    assert.ok(v.rows.length);assert.ok(v.rows.every(r=>r.length===11&&r[10]===false));
    assert.deepEqual({...v,rows:v.rows.map(r=>r.slice(0,10))},before10[i]);
    assert.deepEqual(rowsItems(v.rows,'onedrive'),rowsItems(before10[i].rows,'onedrive'));
    assert.deepEqual(joinSources({od:rowsItems(v.rows,'onedrive'),odNone:v.none}),joinSources({od:rowsItems(before10[i].rows,'onedrive'),odNone:before10[i].none}));
   }
  });
  await t.test('only the owner of a full_app workspace; no direct writes; the owner reads only own rows',async()=>{
   const calls=[`public.app_photo_user_places_put('[["a1",1,2]]')`,`public.app_photo_user_places_todo('${PC1}',5)`,`public.app_photo_user_places_report('${PC1}','[["a1","${NO_REV}","done",null]]')`,'public.app_photo_place_points(false,null,10)'];
   for(const f of calls){
    for(const who of [STRANGER,MEMBER,''])await assert.rejects(as('authenticated',who,'select '+f),{code:'42501',message:'PHOTO_PLACES_OFF'},f);
    await assert.rejects(as('anon','','select '+f),{code:'42501'},f);await assert.rejects(as('service_role',OWNER,'select '+f),{code:'42501'},f);
   }
   await assert.rejects(as('authenticated',OWNER,'select private.app_photo_place_ours(1,2,1,2,1,2,1,2)'),{code:'42501'});
   for(const sql of [`insert into public.app_photo_user_places(workspace_id,item_id,lat,lon) values ('${WS_A}','a1',1,2)`,'update public.app_photo_user_places set lat=1','delete from public.app_photo_user_places'])
    await assert.rejects(as('authenticated',OWNER,sql),{code:'42501'},sql);
   for(const role of ['anon','service_role'])await assert.rejects(as(role,OWNER,'select * from public.app_photo_user_places'),{code:'42501'});
   assert.equal((await rows()).length,0);
  });
  await t.test('put refuses the whole batch: wrong shape, 1,001 rows, (0,0), other workspace, photo with its own place, video, trash',async()=>{
   for(const v of [[],{},[['a1',1]],[['a1',1,2,3]],[[1,1,2]],['a1'],[['a/1',1,2]],[['a1','1',2]],[['a1',null,2]],[['a1',1,null]],[['a1',91,2]],[['a1',1,-181]],[['a1',0,0]],[['a1',0.000001,-0.000001]],[['a1',1,2],['a1',1,2]],Array.from({length:1001},(_,i)=>['x'+i,1,2])])
    await assert.rejects(put(v),bad,JSON.stringify(v).slice(0,60));
   for(const id of ['other','nope','has','vid','gone'])for(const v of [[1,2],[null,null]])await assert.rejects(put([['a1',1,2],[id,...v]]),no,id);
   assert.equal((await rows()).length,0,'nothing from a refused batch stays');
  });
  await t.test('put shows on the map at once with the same count rule; putting the answer back restores the first state',async()=>{
   const first=[await points(true),await points(false)];
   assert.equal(first[0].none,5);
   const back=await put([['a2',33.1234567,-44.5],['a1',33.12346,-44.5],['zero',33,-44]]);
   assert.deepEqual(back,[['a2',null,null],['a1',null,null],['zero',null,null]],'same order, values before');
   const shown=await points(false);
   assert.equal(shown.none,2);assert.deepEqual(shown.rows.map(r=>[r[0],r[4],r[5],r[10]]),[['a1',33.12346,-44.5,true],['a2',33.12346,-44.5,true],['has',10.12346,20.5,false],['zero',33,-44,true]]);
   assert.equal((await points(true)).rows.filter(r=>r[4]===null).length,2,'count and rows agree');
   assert.equal(groupPlaces(joinSources({od:rowsItems(shown.rows,'onedrive')}).items).length,3,'the current screen shows them too');
   assert.equal(Number((await as('authenticated',OWNER,'select count(*) n from public.app_photo_user_places')).rows[0].n),3);
   for(const who of [STRANGER,MEMBER])assert.equal(Number((await as('authenticated',who,'select count(*) n from public.app_photo_user_places')).rows[0].n),0);
   const same=await row('a1');await put([['a1',33.12346,-44.5]]);assert.deepEqual(await row('a1'),same,'the same value changes nothing');
   const change=await put([['a1',5,6]]);assert.deepEqual(change,[['a1',33.12346,-44.5]]);assert.notEqual((await row('a1')).rev,same.rev);
   await put(change);await put(back);
   assert.deepEqual([await points(true),await points(false)],first);assert.equal((await rows()).length,0,'not yet given to a PC: the row is gone');
   const pages=[];let after=null;await put([['a2',1,2]]);for(let i=0;i<9;i++){const p=await points(false,after,1);pages.push(...p.rows.map(r=>r[0]));after=p.next;if(!after)break;}
   assert.deepEqual(pages,['a2','has']);await put([['a2',null,null]]);
  });
  await t.test('to-do: path parts, one PC at a time even when both ask together, lease ends after 10 minutes, no-time photos last',async()=>{
   await put([['a4',1,2],['a1',1,2],['a2',1,2],['a3',1,2]]);
   const got=await Promise.all([todo(PC1,2),todo(PC2,2)]),ids=got.map(g=>g.rows.map(r=>r[0]));
   assert.deepEqual([...ids[0],...ids[1]].sort(),['a1','a2','a3','a4'],'no row twice');
   assert.ok(ids.some(l=>l.at(-1)==='a4'));
   assert.deepEqual((await todo(PC1,2)).rows,got[0].rows,'the same PC gets its own rows again');
   const a1=got.flatMap(g=>g.rows).find(r=>r[0]==='a1'),a3=got.flatMap(g=>g.rows).find(r=>r[0]==='a3');
   assert.equal(got[0].root,'/가짜 맨 위');
   assert.deepEqual(a1,['a1',(await row('a1')).rev,1,2,['첫 폴더','속 폴더'],'a1.jpg',1000,'a'.repeat(40)]);assert.deepEqual(a3[4],[]);
   await pool.query("update public.app_photo_user_places set taken_until=now()-interval '1 second'");
   assert.equal((await todo(PC2,20)).rows.length,4);assert.deepEqual((await todo(PC1,20)).rows,[]);
   for(const v of [[null,5],[PC1,0],[PC1,21],[PC1,null]])await assert.rejects(todo(...v),bad);
  });
  await t.test('report: old rev and other PC are dropped; fail keeps the map; the same value again retries',async()=>{
   const rev=async id=>(await row(id)).rev;
   const old=await rev('a1');
   assert.equal(await report([['a1',old,'done',null]],PC1),0,'not the PC that holds it');
   await put([['a1',3,4]]);assert.equal(await report([['a1',old,'done',null]],PC2),0,'the value changed meanwhile');
   assert.equal((await row('a1')).file_state,'wait');
   await todo(PC2);
   assert.equal(await report([['a1',await rev('a1'),'done',null],['a2',await rev('a2'),'fail','no_file'],['nope',NO_REV,'done',null]],PC2),2);
   assert.deepEqual([(await row('a1')).file_state,(await row('a2')).file_state,(await row('a2')).file_why],['done','fail','no_file']);
   assert.deepEqual(await at('a2'),[1,2,true]);assert.ok(!(await todo(PC2)).rows.some(r=>r[0]==='a2'));
   await put([['a2',1,2]]);assert.ok((await todo(PC2)).rows.some(r=>r[0]==='a2'),'retry');
   const r=NO_REV;
   for(const v of [[],[['a1',r,'done']],[['a1','x','done',null]],[['a1',r,'wait',null]],[['a1',r,'done','no_file']],[['a1',r,'fail',null]],[['a1',r,'fail','C:\\가짜']],[['a1',r,'done',null],['a1',r,'done',null]],Array.from({length:101},(_,i)=>['x'+i,r,'done',null])])
    await assert.rejects(report(v),bad,JSON.stringify(v).slice(0,60));
  });
  await t.test('reading order: a change or removal shows at once while the file and index still have the old place; an outside edit wins',async()=>{
   await index('a1',3.00001,4); // 원본에 적은 값이 색인에 들어옴(약 1m 다르게 읽힘)
   assert.deepEqual(await at('a1'),[3,4,true]);
   assert.deepEqual(await put([['a1',7,8]]),[['a1',3,4]]);assert.deepEqual(await at('a1'),[7,8,true],'changed before the file is');
   await todo(PC2);await put([['a1',9,9]]);await index('a1',7,8);
   assert.deepEqual(await at('a1'),[9,9,true],'the index may still bring the value handed out before');
   await put([['a1',null,null]]);assert.deepEqual(await at('a1'),[null,null,false],'removal hides the old place at once');
   assert.equal((await points(false)).rows.some(r=>r[0]==='a1'),false);
   const clear=(await todo(PC2)).rows.find(r=>r[0]==='a1');assert.deepEqual(clear.slice(2,4),[null,null]);
   assert.equal(await report([['a1',clear[1],'done',null]],PC2),1);
   assert.deepEqual(await at('a1'),[null,null,false],'the index is still old');
   await index('a1',null,null);await todo(PC2);assert.equal(await row('a1'),undefined,'nothing left to do');
   await put([['a1',1,1]]);await index('a1',50,60);
   assert.deepEqual(await at('a1'),[50,60,false],'edited outside: the original wins');
   assert.ok(!(await todo(PC2)).rows.some(r=>r[0]==='a1'),'and the PC does not overwrite it');
   await assert.rejects(put([['a1',2,2]]),no);await index('a1',null,null);
  });
  await t.test('photos that left the index: entered places stay, only removal is allowed, no to-do',async()=>{
   await put([['a3',null,null]]);await put([['a3',1,2]]);
   await pool.query("delete from public.app_onedrive_photos where item_id in ('a1','a3')");
   assert.ok(await row('a3'));assert.ok(!(await todo(PC2)).rows.some(r=>['a1','a3'].includes(r[0])));
   await assert.rejects(put([['a3',5,6]]),no);assert.deepEqual(await put([['a1',null,null]]),[['a1',1,1]]);assert.equal(await row('a1'),undefined);
  });
  await t.test('40,000 photos with 15,000 entered places: the merged read scans each table once',async()=>{
   await pool.query(`insert into public.app_onedrive_photos(workspace_id,item_id,parent_id,name,taken_at,taken_day,kind,size_bytes,width,height,lat,lon)
     select '${WS_A}','P'||md5(i::text),'F2','IMG_'||i||'.jpg','2026-01-01'::timestamptz+i*interval '7 minutes','2026-01-01','photo',4000000,4000,3000,case when i>15000 then 10+i*0.0001 end,case when i>15000 then 20 end from generate_series(1,40000) i`);
   await pool.query('analyze public.app_onedrive_photos');
   const ids=(await pool.query("select item_id from public.app_onedrive_photos where name like 'IMG_%' and lat is null order by item_id")).rows.map(r=>r.item_id);
   // 견줄 앞 판(20270125000000)의 원문을 다른 이름으로 둔다.
   const old=await read('supabase/migrations/20270125000000_photo_place_names.sql'),from=old.indexOf('create function public.app_photo_place_points');
   await pool.query(old.slice(from,old.indexOf('\n$$;',from)+4).replace('app_photo_place_points','test_points_before')+';grant execute on function public.test_points_before(boolean,text,integer) to authenticated');
   const ms=async f=>{const s=performance.now();await f();return performance.now()-s;},note=[];
   const all=async(read=points)=>{let after=null,n=0;do{const p=await read(true,after);n+=p.rows.length;after=p.next;}while(after);return n;};
   const plain=(a,after)=>one('select public.test_points_before($1,$2,5000) v',[a,after]);
   await all(plain);note.push(['all rows, version before',await ms(()=>all(plain))]);
   await all();note.push(['all rows, none entered',await ms(()=>all())]);
   const puts=[];for(let i=0;i<ids.length;i+=1000)puts.push(await ms(()=>put(ids.slice(i,i+1000).map(id=>[id,1.5,2.5]))));
   note.push(['slowest put of 1,000',Math.max(...puts)]);
   note.push(['all rows before analyze',await ms(()=>all())]);await pool.query('analyze public.app_photo_user_places');
   note.push(['all rows after analyze',await ms(()=>all())],['first page with count',await ms(()=>points(false))],['to-do 20',await ms(()=>todo(PC1,20))]);
   for(const [what,v] of note)t.diagnostic(`${what}: ${Math.round(v)}ms`);
   const size=(await pool.query("select pg_total_relation_size('public.app_photo_user_places') s")).rows[0].s;t.diagnostic('table+index KB for 15,000: '+Math.round(size/1024));
   // 계획: 사진 표와 넣은 위치 표를 한 번씩만(합치거나 열쇠로 찾기). 줄마다 표를 통째로 다시 훑는 모양이면 실패.
   const src=(await pool.query("select prosrc from pg_proc where oid='public.app_photo_place_points(boolean,text,integer)'::regprocedure")).rows[0].prosrc;
   const page=src.slice(src.indexOf('with page as ('),src.indexOf('into v_out')).replaceAll('v_ws',`'${WS_A}'::uuid`).replaceAll('v_folders',"array['TOP','F1','F2']").replaceAll('p_after','null::text').replaceAll('p_all','false').replaceAll('p_limit','5000').replaceAll('v_none','0')+' from page g';
   const count=src.slice(src.indexOf('select pg_catalog.count(*)::integer into v_none'),src.indexOf('  end if;\n  with page')).replace('into v_none','').replaceAll('v_ws',`'${WS_A}'::uuid`).replaceAll('v_folders',"array['TOP','F1','F2']");
   for(const sql of [page,count]){
    const walk=(n,out=[])=>{out.push(n);for(const c of n.Plans||[])walk(c,out);return out;};
    const plan=(await pool.query('explain (analyze, format json) '+sql.trim().replace(/;$/,''))).rows[0]['QUERY PLAN'][0],nodes=walk(plan.Plan);
    t.diagnostic(nodes.map(n=>n['Node Type']+(n['Relation Name']?'('+n['Relation Name'].replace('app_','')+'×'+n['Actual Loops']+')':'')).join(' > ')+' '+Math.round(plan['Execution Time'])+'ms');
    for(const n of nodes)if(/^(Seq|Bitmap Heap) Scan$/.test(n['Node Type']))assert.equal(n['Actual Loops'],1,JSON.stringify(n).slice(0,200));
    assert.ok(!nodes.some(n=>n['Function Name']==='app_photo_place_ours'));
   }
  });
  await t.test('rollback stops while entered places are saved; the rows follow the workspace when it is deleted',async()=>{
   const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/entered places saved/);await c.query('rollback');}finally{c.release();}
   assert.deepEqual((await pool.query("select confrelid::regclass::text t,confdeltype d from pg_constraint where conrelid='public.app_photo_user_places'::regclass and contype='f'")).rows,[{t:'app_workspaces',d:'c'}]);
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

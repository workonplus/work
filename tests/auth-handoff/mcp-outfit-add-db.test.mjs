// Fresh local PostgreSQL only. No Supabase, pg_cron or production credentials. All data synthetic (가짜 클라이언트 id·가상 옷장·지어낸 그림 바이트).
// AI 연결로 입은 옷 사진 올리기(20270201001000_mcp_outfit_add, 설계 docs/design/mcp-claude-write.md 19절).
// 바탕은 식사·식물 올리기 시험과 같고(mcp-life-db-base.mjs), 그 위에 앞 migration 원문을 차례로 얹는다.
// 지킬 것: 승인형 workflow 흐름, 앱의 [+ 입은 옷]과 같은 노트 모양, 같은 사진은 한 건(잇달아·거의 함께·다른 날·일부만), 되돌리기 = 휴지통(입은 날도 함께), 사람이 고친 뒤에는 손대지 않음,
//   남의 것·다른 연결·스위치·기능·잠금 거절, 상한은 함께 셈, 식사·식물 길 그대로, 짝 rollback.
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
import {shotTitle,shotDay,isShot} from '../../app/wardrobe-shot-model.mjs';
import {CLAUDE,PHOTO,BOT,UNKNOWN,SESSION,SESSION_B,F,TREE,prereq,seed,last,cut,CATALOG} from './mcp-life-db-base.mjs';
const version='20270201001000',name='mcp_outfit_add',stem=version+'_'+name,FORMAT='20270201000000',formatStem=FORMAT+'_mcp_note_format',T='web2_outfit_add';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8'),mig=f=>read(`supabase/migrations/${f}`);
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const CLOSET=F(50),LOOKS=F(51),TOPS=F(52),THEIRCLOSET=F(53),THEIRLOOKS=F(54);
const cron=`create schema cron; create table cron.job(jobid bigserial primary key, schedule text not null, command text not null, active boolean default true, jobname text unique);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $f$ insert into cron.job(jobname,schedule,command) values(job_name,schedule,command) returning jobid $f$;`;
const TRASHF='20261026100000_trash_notes_db.sql';
const before=`
  alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
  ${cut('20270117000000_mcp_report_add.sql','alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check',';')}
  ${last('public.app_mcp_write','(text, jsonb)',FORMAT)} ${last('private.app_mcp_write_gate','(text)',version)}
  ${cut(TRASHF,'create function private.app_trash_note_before_delete()','for each row execute function private.app_trash_note_before_delete();')}
  create table public.app_suborganization_updates(id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.app_suborganizations(id), raw_text text not null, doc jsonb, updated_at timestamptz);
  alter table public.app_suborganization_updates enable row level security; grant select, insert, update on public.app_suborganization_updates to authenticated;
  insert into supabase_migrations.schema_migrations(version,name) values ('20270117000000','mcp_report_add');`;
const closets=`insert into public.app_note_folders(id, workspace_id, parent_id, name, sort_order, table_view) values ('${CLOSET}','${WS_A}',null,'가상 옷장',9,'{"life":"wardrobe"}'),('${TOPS}','${WS_A}','${CLOSET}','상의',2048,null),('${LOOKS}','${WS_A}','${CLOSET}','코디',4096,null),
  ('${THEIRCLOSET}','${WS_B}',null,'남의 옷장',1,'{"life":"wardrobe"}'),('${THEIRLOOKS}','${WS_B}','${THEIRCLOSET}','코디',1,null);`;

test('mcp outfit add db: the app note shape, one photo one record, undo to trash, gate, caps, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-outfit-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  for(const sql of [fixture,prereq,cron,await mig('20270115000000_mcp_life_add.sql'),before,await mig('20270121000000_mcp_photo_upload.sql'),await mig('20270129100000_mcp_life_no_photo.sql'),await mig('20270131006000_mcp_meal_edit.sql'),seed,closets])await pool.query(sql);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id,v=version)=>runMigrationPlan(prepareMigration({mode,version:v,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const catalog=async()=>(await pool.query(CATALOG)).rows;
  async function as(role,claims,sql,params=[],locks=''){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true), set_config('test.note_locks',$3,true)",[claims?.sub||'',claims?JSON.stringify(claims):'',locks]);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client=CLAUDE,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:sub===STRANGER?SESSION_B:SESSION});
  const all=async(sql,p=[])=>(await pool.query(sql,p)).rows,one=async(sql,p)=>(await all(sql,p))[0];
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 days'"); // 상한이 다른 시험을 막지 않게. 같은 사진 판정은 날짜와 상관없다
  const raw=async(tool,args,claims=key(),locks='')=>(await as('authenticated',claims,'select public.app_mcp_write($1,$2::jsonb) as r',[tool,JSON.stringify(args)],locks))[0].r;
  const call=async(...a)=>{await age();return raw(...a);};
  const hash=v=>createHash('sha256').update(v).digest('hex'),picture=(size=40)=>Buffer.concat([Buffer.from('ffd8ff','hex'),randomBytes(size-3)]);
  const args=(xs,x={})=>({source:'sha256:'+hash(JSON.stringify([xs.map(hash),x])),photos:xs.length,size_bytes:xs.reduce((n,b)=>n+b.length,0),sums:xs.map(hash),...x});
  const server=(fn,types,params,role='service_role')=>as(role,null,`select public.${fn}(${types.map((x,i)=>`$${i+1}::${x}`).join(',')}) as r`,params).then(r=>r[0].r);
  let n=0;const files=xs=>xs.map(b=>({drive_file_id:'made-in-drive_'+(++n),file_name:'입은옷.jpg',mime_type:'image/jpeg',size_bytes:b.length}));
  const save=(log,f,{user=OWNER,data={},role}={})=>server('app_mcp_life_commit',['uuid','uuid','jsonb','jsonb'],[log,user,JSON.stringify(f),JSON.stringify(data)],role);
  const put=async(xs,x={})=>{const c=await call(T,args(xs,x));assert.ok(c.log_id,JSON.stringify(c));const f=files(xs);return {log:c.log_id,f,row:await save(c.log_id,f)};};
  const undo=(id,claims=normal())=>as('authenticated',claims,'select public.app_mcp_write_undo_ext($1) as r',[id]).then(r=>r[0].r);
  const refuse=(p,msg)=>assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});
  const note=id=>one('select * from public.app_notes where id=$1',[id]),shots=async()=>Number((await one("select count(*) c from public.app_notes where metadata #> '{wardrobe,shot}'='true' and deleted_at is null")).c);
  const today=(await one("select (now() at time zone 'Asia/Seoul')::date::text d")).d;
  // 운영과 같은 차례: 노트 서식(20270201000000, 같은 쓰기 입구를 다시 만듦)을 실제로 적용한 위에 이 migration을 얹는다.
  const first=await catalog();
  await t.test('note format goes in first, with its own checks',async()=>{
   const ap=await run('apply','9900',FORMAT);assert.equal(ap.ok,true,ap.summary);assert.notDeepEqual(await catalog(),first);
   assert.deepEqual((await readOnly(await read(`docs/${formatStem}.postcheck.sql`))).filter(r=>r.value!=='예'&&r.item!=='function grants'),[]);
  });
  const start=await catalog();

  await t.test('pairs pass; dry-run changes nothing; apply once',async()=>{
   await refuse(call(T,args([picture()])),'NOT_ALLOWED');
   assert.deepEqual((await readOnly(await read(`docs/${stem}.precheck.sql`))).filter(r=>r.value!=='예'),[]);await readOnly(await read(`docs/${stem}.snapshot.sql`));
   const dry=await run('dry-run','9901');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await catalog(),start);
   const ap=await run('apply','9902');assert.equal(ap.ok,true,ap.summary);assert.equal((await run('apply','9903')).ok,false);
   assert.deepEqual((await readOnly(await read(`docs/${stem}.postcheck.sql`))).filter(r=>r.value!=='예'),[]);
  });

  await t.test('ticket, file, record: the same note the app makes, today by default, several photos are one record',async()=>{
   const xs=[picture(50),picture(60)],r=await call('web2_photo_upload',{use:'outfit',count:2}),ids=r.tickets.map(x=>x.photo_id);assert.equal(r.use,'outfit');
   for(const [i,x] of r.tickets.entries()){await server('app_mcp_photo_claim',['text'],[hash(x.ticket)]);await server('app_mcp_photo_store',['text','text','timestamptz'],[hash(x.ticket),xs[i].toString('base64'),null]);}
   assert.deepEqual((await call('web2_photo_upload',{use:'meal',ids})).photos.map(x=>x.state),['gone','gone']); // 용도가 다르면 못 쓴다
   assert.deepEqual((await call('web2_photo_upload',{use:'outfit',ids})).photos.map(x=>x.sum),xs.map(hash));
   const c=await call(T,args(xs));assert.deepEqual([c.again,c.day],[false,today]);
   assert.deepEqual((await server('app_mcp_photo_take',['uuid','uuid','uuid[]'],[c.log_id,OWNER,ids])).map(x=>x.data),xs.map(b=>b.toString('base64')));
   const f=files(xs),row=await server('app_mcp_life_commit_uploads',['uuid','uuid','jsonb','jsonb','uuid[]'],[c.log_id,OWNER,JSON.stringify(f),'{}',ids]);
   const e=await note(row.id);assert.deepEqual([row.again,row.action,row.day,row.photos],[false,'create',today,2]);
   assert.deepEqual([e.workspace_id,e.kind,e.title,e.raw_text,e.doc,e.props,e.parent_note_id,e.ai_export_allowed,e.attachments],[WS_A,'note',shotTitle(today),'',null,null,null,true,f]);
   assert.deepEqual(e.metadata,{folder_id:LOOKS,folder:'코디',wardrobe:{shot:true,worn:[today],outfit:[]}});assert.deepEqual([isShot(e),shotDay(e)],[true,today]);
   assert.ok((await all('select data,used_at from public.app_mcp_photo_uploads where id=any($1)',[ids])).every(x=>x.data===null&&x.used_at));
   // 기록에는 이름·내용 없이 종류·크기·해시만.
   const l=await one('select * from public.app_mcp_write_log where id=$1',[c.log_id]);assert.deepEqual([l.kind,l.action,l.target_id,l.files.map(x=>x.source)],['outfit','attach',row.id,xs.map(b=>'sha256:'+hash(b))]);assert.ok(!JSON.stringify(l).includes('입은'));
   const single=await put([picture()],{day:'2026-03-05'});assert.equal((await note(single.row.id)).title,'3월 5일 입은 옷');
  });

  await t.test('the same photo twice is one record: later, at once, another day, only some of them',async()=>{
   const a=picture(),b=picture(),c=picture(),first=await put([a,b],{day:'2026-03-06'}),count=await shots();
   for(const x of [{},{day:'2026-03-06'}]){const r=await call(T,args([a,b],x));assert.deepEqual([r.again,r.row.id,r.row.day],[true,first.row.id,'2026-03-06']);}
   assert.equal((await call(T,args([b]))).row.id,first.row.id);
   assert.deepEqual(await call(T,args([a],{day:'2026-03-07'})),{need:'SAME_PHOTO_OTHER_DAY',candidates:[{photo:1,id:first.row.id,day:'2026-03-06'}]});
   assert.deepEqual(await call(T,args([c,b],{day:'2026-03-06'})),{need:'SOME_ALREADY',candidates:[{photo:2,id:first.row.id,day:'2026-03-06'}]});
   // 확인은 둘 다 지났는데 거의 함께 저장: 하나만 생긴다.
   const d=picture(),two=[await call(T,args([d])),await raw(T,args([d]))],saved=await Promise.all(two.map(x=>save(x.log_id,files([d]))));
   assert.deepEqual(saved.map(x=>x.again).sort(),[false,true]);assert.equal(saved[0].id,saved[1].id);
   const e=picture(),g=picture(),mix=[await call(T,args([e])),await raw(T,args([e,g])),await raw(T,args([e],{day:'2026-03-08'}))];await save(mix[0].log_id,files([e]));for(const x of mix.slice(1))await refuse(save(x.log_id,files(x===mix[1]?[e,g]:[e])),'CHANGED');
   assert.equal(await shots(),count+2);
   // 앱에서 그 사진을 뺐거나 기록을 지웠으면 다시 올릴 수 있다.
   await pool.query('update public.app_notes set attachments=attachments-0 where id=$1',[first.row.id]);assert.ok((await call(T,args([a]))).log_id);assert.equal((await call(T,args([b]))).again,true);
   await pool.query('update public.app_notes set deleted_at=now() where id=$1',[first.row.id]);assert.ok((await call(T,args([b]))).log_id);
   // 남의 작업공간에 같은 사진이 있어도 모른다.
   assert.equal((await call(T,args([d]),key(CLAUDE,STRANGER))).again,false);
  });

  await t.test('undo: to trash with the worn day, then the photo can come back; edited records are left alone',async()=>{
   const x=picture(),{log,row}=await put([x],{day:'2026-03-10'});
   await refuse(undo(log,key()),'NOT_ALLOWED');await refuse(undo(log,normal(STRANGER)),'NOT_FOUND');
   await pool.query("update public.app_notes set updated_at=now()+interval '1 second' where id=$1",[row.id]); // 내용이 그대로인 저장은 막지 않는다
   assert.deepEqual(await undo(log),{ok:true,kind:'outfit',id:row.id});const gone=await note(row.id);assert.ok(gone.deleted_at);assert.equal(gone.attachments.length,1); // 완전 삭제가 아니라 휴지통
   assert.equal((await as('authenticated',normal(),"select id from public.app_notes where metadata #>> '{wardrobe,worn,0}'='2026-03-10'")).length,0);await refuse(undo(log),'NOT_FOUND');
   assert.notEqual((await put([x],{day:'2026-03-10'})).row.id,row.id);
   const edits={clothes:`metadata=jsonb_set(metadata,'{wardrobe,outfit}','[{"note_id":"${TREE}","layer":"knit"}]')`,day:`metadata=jsonb_set(metadata,'{wardrobe,worn}','["2026-03-12"]')`,photo:`attachments=attachments||'[{"drive_file_id":"mine"}]'`,text:`raw_text='사람이 쓴 글'`};
   for(const set of Object.values(edits)){const y=await put([picture()],{day:'2026-03-11'});await pool.query(`update public.app_notes set ${set} where id=$1`,[y.row.id]);const was=await note(y.row.id);await refuse(undo(y.log),'CHANGED');assert.deepEqual(await note(y.row.id),was);assert.equal((await one('select undone_at from public.app_mcp_write_log where id=$1',[y.log])).undone_at,null);}
   const z=await put([picture()]);await pool.query('update public.app_notes set deleted_at=now() where id=$1',[z.row.id]);await refuse(undo(z.log),'NOT_FOUND');
  });

  await t.test('folders: made once like the app, no closet asks, a lock refuses',async()=>{
   for(const id of [CLOSET,LOOKS])await refuse(call(T,args([picture()]),key(),JSON.stringify({folders:[id],covered:[id]})),'LOCKED');
   await pool.query("update public.app_note_folders set name='옛 코디' where id=$1",[LOOKS]);const a=await put([picture()]),b=await put([picture()]),made=await all("select * from public.app_note_folders where parent_id=$1 and name='코디'",[CLOSET]);
   assert.deepEqual(made.map(x=>[x.workspace_id,x.sort_order]),[[WS_A,4096+1024]]);for(const x of [a,b])assert.equal((await note(x.row.id)).metadata.folder_id,made[0].id);
   const late=await call(T,args([picture()]));await pool.query("update public.app_note_folders set table_view=null where id=$1",[CLOSET]);await refuse(save(late.log_id,files([picture()])),'NOT_FOUND');
   assert.deepEqual(await call(T,args([picture()])),{need:'NO_WARDROBE',candidates:[]});
   await pool.query(`update public.app_note_folders set table_view='{"life":"wardrobe"}' where id=$1`,[CLOSET]);
  });

  await t.test('gate: owner, connection, switches, features, inputs, caps',async()=>{
   const ok=args([picture()]),count=await shots();
   for(const claims of [normal(),key(UNKNOWN),key(BOT),key(PHOTO)])await refuse(call(T,ok,claims),'NOT_ALLOWED');
   for(const f of ['life','mcp_write']){await pool.query('delete from public.app_operator_features where workspace_id=$1 and feature=$2',[WS_A,f]);await refuse(call(T,ok),'NOT_ALLOWED');await pool.query('insert into public.app_operator_features values ($1,$2)',[WS_A,f]);}
   const held=await call(T,ok),f=files([picture()]);
   for(const [col,msg] of [['write_on','WRITE_OFF'],['enabled','DISCONNECTED']]){await pool.query(`update public.app_mcp_clients set ${col}=false where client_id=$1`,[CLAUDE]);await refuse(call(T,ok),msg);await pool.query("update public.app_mcp_write_log set called_at=now() where id=$1",[held.log_id]);await refuse(save(held.log_id,f),msg);await pool.query(`update public.app_mcp_clients set ${col}=true where client_id=$1`,[CLAUDE]);}
   await refuse(save(held.log_id,f,{user:STRANGER}),'NOT_ALLOWED');await refuse(save(held.log_id,f,{data:{memo:'x'}}),'BAD_INPUT');await refuse(save(held.log_id,[]),'BAD_INPUT');await refuse(save(held.log_id,files([picture(),picture()])),'BAD_INPUT');
   for(const role of ['anon','authenticated'])await assert.rejects(save(held.log_id,f,{role}),/permission denied/);
   for(const bad of [{day:'2099-01-01'},{day:'2026-02-30'},{sums:undefined},{sums:[]},{sums:['x']},{sums:'x'},{photos:0},{photos:5},{photos:2},{size_bytes:0},{memo:'x'},{outfit_id:LOOKS}])await refuse(call(T,{...ok,...bad}),'BAD_INPUT');
   await refuse(call(T,{...ok,photos:2,sums:[ok.sums[0],ok.sums[0]]}),'BAD_INPUT');await refuse(call(T,{...ok,size_bytes:8388609}),'TOO_LARGE');
   for(const fn of ["outfit_add('{}')",`outfit_same('${WS_A}','[]')`])for(const role of ['anon','service_role'])await assert.rejects(as(role,null,`select private.app_mcp_w_${fn}`),/permission denied/);
   assert.deepEqual((await as('authenticated',key(CLAUDE,STRANGER),"select private.app_mcp_w_outfit_same($1,$2::jsonb) as r",[WS_A,JSON.stringify((await one("select jsonb_agg(substr(f->>'source',8)) s from public.app_mcp_write_log, jsonb_array_elements(files) f where kind='outfit'")).s)]))[0].r,[]);
   assert.equal(await shots(),count);
   // 하루 30개는 식사·첨부와 함께 센다. 1분 10번도 그대로.
   await age();await pool.query('alter table public.app_mcp_write_log disable trigger app_mcp_write_log_client_key');await pool.query(`insert into public.app_mcp_write_log(workspace_id,tool,kind,action,client_key,files,file_bytes,called_at) select $1,'web2_attach_file','note','attach','claude','[{"drive_file_id":"x"}]',1,greatest(now()-interval '2 minutes',((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul') from generate_series(1,29)`,[WS_A]);await pool.query('alter table public.app_mcp_write_log enable trigger app_mcp_write_log_client_key');
   if((await one("select (now() at time zone 'Asia/Seoul')::time > '00:02' ok")).ok){await refuse(raw(T,args([picture(),picture()])),'RATE_LIMITED');assert.ok((await raw(T,args([picture()]))).log_id);}
   await age();const same=args([picture()]);for(let i=0;i<10;i++)await raw(T,same);await refuse(raw(T,same),'RATE_LIMITED');
  });

  await t.test('meal and plant records still save and undo as before',async()=>{
   const x=picture(),base={source:'sha256:'+hash(x),photos:1,size_bytes:x.length,day:'2026-03-15'};
   for(const [tool,more,data] of [['web2_meal_add',{slot:'lunch'},{items:[{name:'가상볶음',amount:'1인분',kcal:420,carb_g:50,protein_g:18,fat_g:15}],estimated:true}],['web2_plant_record_add',{plant:'가상 나무'},{memo:'가상 글'}]]){
    const c=await call(tool,{...base,...more}),f=files([x]),r=await save(c.log_id,f,{data});assert.deepEqual([r.again,r.photos],[false,1]);assert.equal((await one('select files from public.app_mcp_write_log where id=$1',[c.log_id])).files[0].source,base.source);
    assert.deepEqual((await undo(c.log_id)).photos,[f[0].drive_file_id]);
   }
  });

  await t.test('rollback restores the starting catalog and keeps saved records',async()=>{
   const rows=()=>all('select id,title,metadata,attachments,deleted_at from public.app_notes order by id'),was=await rows();
   await query(await read(`docs/${stem}.rollback.sql`));assert.deepEqual(await catalog(),start);assert.deepEqual(await rows(),was);await refuse(call(T,args([picture()])),'NOT_ALLOWED');
   await assert.rejects(query(await read(`docs/${stem}.rollback.sql`)),/ROLLBACK_BLOCKED/);assert.equal((await run('apply','9910')).ok,true);
   // 노트 서식의 사후 확인은 이 migration 뒤에도 맞고, 둘을 뒤 차례부터 되돌리면 맨 처음과 같다.
   assert.deepEqual((await readOnly(await read(`docs/${formatStem}.postcheck.sql`))).filter(r=>r.value!=='예'&&r.item!=='function grants'),[]);
   await query(await read(`docs/${stem}.rollback.sql`));await query(await read(`docs/${formatStem}.rollback.sql`));assert.deepEqual(await catalog(),first);
  });
 }finally{await closePool(pool);await cluster.stop();}
});

// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// AI 연결로 식사 기록 읽기·고치기·휴지통(20270131006000_mcp_meal_edit, 설계 docs/design/mcp-claude-write.md 18절).
// 바탕은 식사·식물 올리기 시험과 같고(mcp-life-db-base.mjs), 그 위에 20270115000000 원문과 20270121000000의 도구 목록·갈래를 얹는다.
// 지킬 것: 승인형 workflow 흐름, 읽은 판이 다르면 안 고침, 준 것만 바뀜, 휴지통은 앱과 같은 칸, 남의 것·다른 연결 거절, 되돌리기, 더할 때 있던 기록 알림, 짝 rollback.
import {fileURLToPath} from 'node:url';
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
import {cleanItems} from '../../app/repeat-meal-model.mjs';
import {CLAUDE,PHOTO,BOT,UNKNOWN,SESSION,SESSION_B,F,MEAL,THEIRMEAL,prereq,seed,last,cut,CATALOG} from './mcp-life-db-base.mjs';
const version='20270131006000',name='mcp_meal_edit',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// 20270121000000(사진 표·예약)은 이 기능과 상관없어 도구 목록·갈래·검사만 얹는다.
const photoPart=`
  alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
  ${cut('20270121000000_mcp_photo_upload.sql','alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check',';')}
  ${last('private.app_mcp_write_ext_tools','()',version)} ${last('private.app_mcp_write_ext','(text, jsonb)',version)}
  ${last('public.app_mcp_write','(text, jsonb)',version)} ${last('private.app_mcp_write_gate','(text)',version)}
  insert into supabase_migrations.schema_migrations(version,name) values ('20270121000000','mcp_photo_upload');`;

test('mcp meal edit db: read a day, edit one record, trash and restore, same-slot hint, gate, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-meal-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prereq);await pool.query(await read('supabase/migrations/20270115000000_mcp_life_add.sql'));await pool.query(photoPart);await pool.query(seed);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const catalog=async()=>(await pool.query(CATALOG)).rows;
  async function as(claims,sql,params=[]){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[claims.sub,JSON.stringify(claims)]);
   await c.query('set local role authenticated');const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client=CLAUDE,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:sub===STRANGER?SESSION_B:SESSION});
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 days'"); // 1분 10번이 다른 시험을 막지 않게
  const raw=async(tool,args,claims=key())=>(await as(claims,'select public.app_mcp_write($1,$2::jsonb) as r',[tool,JSON.stringify(args)]))[0].r;
  const call=async(...a)=>{await age();return raw(...a);};
  const G='web2_meals_get',E='web2_meal_edit',T='web2_meal_trash',M='web2_meal_add';
  const undo=(id,claims=normal())=>as(claims,'select public.app_mcp_write_undo_ext($1) as r',[id]);
  const refuse=(p,msg)=>assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});
  const one=async(sql,p=[])=>(await pool.query(sql,p)).rows[0];
  const food=(name='가상볶음 1접시',kcal=420,x={})=>({name,amount:'1인분',kcal,carb_g:50.5,protein_g:18,fat_g:15,...x});
  const put=async(day,slot,items,{ws=WS_A,track=MEAL,estimated=true,photo=null}={})=>(await one("insert into public.app_repeat_entries(workspace_id,track_id,day,kind,data,estimated,photo) values ($1,$2,$3,'meal',$4,$5,$6) returning id",[ws,track,day,JSON.stringify({slot,items}),estimated,photo&&JSON.stringify(photo)])).id;
  const entry=id=>one('select * from public.app_repeat_entries where id=$1',[id]);
  const get=async(day,x={})=>(await call(G,{day,...x})).records;
  const lastLog=()=>one('select * from public.app_mcp_write_log order by called_at desc limit 1');
  const seen=async(id,day)=>{const r=(await get(day)).find(x=>x.id===id);return {meal_id:id,base_version:r.version};};
  const start=await catalog();

  await t.test('pairs pass; dry-run changes nothing; apply once',async()=>{
   await refuse(call(G,{day:'2026-03-01'}),'NOT_ALLOWED');
   assert.deepEqual((await readOnly(await read(`docs/${stem}.precheck.sql`))).filter(r=>r.value!=='예'),[]);await readOnly(await read(`docs/${stem}.snapshot.sql`));
   const dry=await run('dry-run','9901');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await catalog(),start);
   const ap=await run('apply','9902');assert.equal(ap.ok,true,ap.summary);assert.equal((await run('apply','9903')).ok,false);
   assert.deepEqual((await readOnly(await read(`docs/${stem}.postcheck.sql`))).filter(r=>r.value!=='예'),[]);
  });

  await t.test('read: one day, numbered food lines, no trash and nobody else',async()=>{
   const d='2026-03-01',b=await put(d,'dinner',[food('가상국 1그릇',80,{ref:'D001'}),food()]),a=await put(d,'breakfast',[food()],{estimated:false,photo:[{src:'ph',id:'1'}]});
   const gone=await put(d,'lunch',[food()]);await pool.query('update public.app_repeat_entries set deleted_at=now() where id=$1',[gone]);await put(d,'lunch',[food('남의 밥')],{ws:WS_B,track:THEIRMEAL});await put('2026-03-02','lunch',[food()]);
   const rows=await get(d);assert.deepEqual(rows.map(r=>[r.id,r.slot,r.habit,r.estimated,r.photos,r.total_kcal]),[[a,'breakfast','식사',false,1,420],[b,'dinner','식사',true,0,500]]);
   assert.deepEqual(rows[1].items,[{n:1,...food('가상국 1그릇',80)},{n:2,...food()}]);
   assert.deepEqual((await get(d,{slot:'dinner'})).map(r=>r.id),[b]);assert.deepEqual(await get('2026-03-20'),[]);
   const l=await lastLog();assert.deepEqual([l.tool,l.kind,l.action,l.target_id],[G,'meal','read',null]);
   for(const x of [{},{day:'어제'},{day:d,slot:'점심'},{day:d,workspace_id:WS_B}])await refuse(call(G,x),'BAD_INPUT');
   assert.deepEqual((await call(G,{day:d},key(CLAUDE,STRANGER))).records.map(r=>r.items[0].name),['남의 밥']);
  });

  await t.test('edit: only what was given changes; the app reads the same shape; undo brings it back',async()=>{
   const d='2026-04-01',was=[food('가상국 1그릇',80,{ref:'D001'}),food(),food('가상밥 1공기',300,{ref:'D002'})],id=await put(d,'lunch',was,{photo:[{src:'ph',id:'1'}],estimated:false});
   const r=(await call(E,{...await seen(id,d),slot:'dinner',change_items:[{n:1,name:' 가상국  2그릇 ',kcal:160.4,carb_g:3.26}],remove_items:[2],add_items:[{name:'가상차 1잔',kcal:5,carb_g:0,protein_g:0,fat_g:0}]})).result;
   const e=await entry(id),want=[{...food('가상국 2그릇',160),carb_g:3.3},was[2],{name:'가상차 1잔',amount:'1인분',kcal:5,carb_g:0,protein_g:0,fat_g:0}];
   assert.deepEqual(e.data,{slot:'dinner',items:want});assert.deepEqual(cleanItems(e.data.items),want);assert.deepEqual([e.estimated,e.photo],[true,[{src:'ph',id:'1'}]]);
   assert.deepEqual([r.ok,r.saved,r.kind,r.action,r.id,r.slot,r.day,r.photos,r.items,r.total.kcal],[true,true,'meal','edit',id,'dinner',d,1,['가상국 2그릇','가상밥 1공기','가상차 1잔'],465]);
   const log=await lastLog();assert.deepEqual([log.tool,log.kind,log.action,log.target_id],[E,'meal','edit',id]);assert.doesNotMatch(JSON.stringify(log),/가상/);
   await refuse(undo(log.id,key()),'NOT_ALLOWED');await refuse(undo(log.id,normal(STRANGER)),'NOT_FOUND');await undo(log.id);
   const back=await entry(id);assert.deepEqual([back.data,back.estimated,back.deleted_at],[{slot:'lunch',items:was},false,null]);await refuse(undo(log.id),'NOT_FOUND');
   // 끼니만 옮기면 숫자·추정·참고 번호는 그대로. 사용자가 준 숫자면 추정이 아니다.
   await call(E,{...await seen(id,d),slot:'snack'});let now=await entry(id);assert.deepEqual([now.data,now.estimated],[{slot:'snack',items:was},false]);
   await call(E,{...await seen(id,d),change_items:[{n:3,kcal:310}],estimated:false});now=await entry(id);assert.equal(now.estimated,false);assert.deepEqual(now.data.items[2],food('가상밥 1공기',310));
   // 답이 준 판으로 이어서 고칠 수 있고, 같은 내용이면 쓰지 않는다.
   const n=(await call(E,{...await seen(id,d),slot:'snack'})).result;assert.equal(n.action,'none');assert.equal((await lastLog()).action,'read');
   assert.equal((await call(E,{meal_id:id,base_version:n.version,remove_items:[1]})).result.action,'edit');
  });

  await t.test('edit refuses: old version, wrong lines, emptying, clash with a full-day record',async()=>{
   const d='2026-04-02',id=await put(d,'lunch',[food(),food('가상국 1그릇',80)]),v=await seen(id,d);
   await pool.query("update public.app_repeat_entries set estimated=false where id=$1",[id]);const held=await entry(id);
   await refuse(call(E,{...v,slot:'dinner'}),'CHANGED');await refuse(call(T,v),'CHANGED');const ok=await seen(id,d);
   const add={name:'가상차',kcal:5,carb_g:0,protein_g:0,fat_g:0};
   for(const x of [{},{slot:'점심'},{slot:null},{estimated:'no'},{change_items:[{n:3,kcal:1}]},{change_items:[{n:0,kcal:1}]},{change_items:[{n:1}]},{change_items:[{kcal:1}]},{change_items:[{n:1,kcal:1},{n:1,kcal:2}]},{change_items:[{n:1,kcal:1}],remove_items:[1]},
     {change_items:[{n:1,ref:'x'}]},{change_items:[{n:1,name:' '}]},{change_items:[{n:1,name:'가'.repeat(41)}]},{change_items:[{n:1,kcal:5001}]},{change_items:[{n:1,kcal:'5'}]},{change_items:['x']},{change_items:{}},{remove_items:[1,1]},{remove_items:['1']},{remove_items:[1.5]},
     {add_items:[{name:'가상차'}]},{add_items:[{...add,fat_g:-1}]},{add_items:[null]},{slot:'dinner',day:d}])await refuse(call(E,{...ok,...x}),'BAD_INPUT');
   for(const x of [{meal_id:undefined},{base_version:undefined}])await refuse(call(E,{...ok,slot:'dinner',...x}),'BAD_INPUT');
   assert.equal((await call(E,{...ok,remove_items:[1,2]})).result.reason,'NO_ITEMS_LEFT');
   assert.equal((await call(E,{...ok,add_items:Array.from({length:14},()=>add)})).result.reason,'TOO_MANY_ITEMS');
   const full=await put(d,'day',[food()]);const c=(await call(E,{...await seen(full,d),slot:'snack'})).result;assert.equal(c.action,'edit'); // 이미 끼니가 있는 날로 합치는 것은 겹침이 아니다
   await pool.query("update public.app_repeat_entries set data=jsonb_set(data,'{slot}','\"day\"') where id=any($1)",[[full,id]]);
   assert.equal((await call(E,{...await seen(id,d),slot:'lunch'})).result.reason,'FULL_DAY_EXISTS');assert.equal((await call(E,{...await seen(id,d),slot:'lunch',add_to_full_day:true})).result.slot,'lunch');
   assert.deepEqual((await entry(id)).data.items,held.data.items);
  });

  await t.test('trash: the same column as the app, restored by undo; done mark and photos stay',async()=>{
   const d='2026-04-03',id=await put(d,'lunch',[food()],{photo:[{src:'ph',id:'1'}]}),r=(await call(T,await seen(id,d))).result;
   assert.deepEqual([r.ok,r.kind,r.id,r.day,r.action],[true,'meal',id,d,'trash']);assert.ok((await entry(id)).deleted_at);assert.deepEqual(await get(d),[]);
   assert.equal((await pool.query('select 1 from public.app_repeat_checks where track_id=$1 and day=$2',[MEAL,d])).rowCount,1);
   await refuse(call(T,{meal_id:id,base_version:r.version}),'NOT_FOUND');await refuse(call(E,{meal_id:id,base_version:r.version,slot:'dinner'}),'NOT_FOUND');
   const log=await one("select id from public.app_mcp_write_log where tool=$1",[T]);await undo(log.id);const e=await entry(id);assert.deepEqual([e.deleted_at,e.data.items,e.photo],[null,[food()],[{src:'ph',id:'1'}]]);
   // 앱에서 먼저 되살렸으면 손대지 않는다.
   await call(T,await seen(id,d));const l2=await one('select id from public.app_mcp_write_log where tool=$1 and undone_at is null',[T]);await pool.query('update public.app_repeat_entries set deleted_at=null where id=$1',[id]);await refuse(undo(l2.id),'CHANGED');
  });

  await t.test('add: the check answer lists what is already on that day and slot, and still lets it through',async()=>{
   const d='2026-04-04',args=(x={})=>({source:'sha256:'+randomBytes(32).toString('hex'),photos:0,size_bytes:0,day:d,slot:'lunch',...x});
   assert.deepEqual((await call(M,args())).same_slot,[]);const id=await put(d,'lunch',[food()]);await put(d,'dinner',[food()]);
   const c=await call(M,args());assert.ok(c.log_id);assert.deepEqual(c.same_slot,[{id,version:(await get(d))[0].version,items:['가상볶음 1접시'],kcal:420}]);
   const p=await call('web2_plant_record_add',{source:'sha256:'+randomBytes(32).toString('hex'),photos:0,size_bytes:0,day:d,plant:'가상 나무'});assert.equal('same_slot' in p,false);
   await age();for(let i=0;i<10;i++)await raw(M,args());await refuse(raw(M,args()),'RATE_LIMITED'); // 문지기를 두 번 지나도 1분 10번 그대로
  });

  await t.test('gate: delegated key, connections, switches, features, owner, minute cap',async()=>{
   const d='2026-04-05',id=await put(d,'lunch',[food()]),v=await seen(id,d),before=await entry(id),calls=[[G,{day:d}],[E,{...v,slot:'dinner'}],[T,v]];
   for(const [tool,args] of calls){
    for(const claims of [normal(),key(UNKNOWN),key(BOT),key(PHOTO)])await refuse(call(tool,args,claims),'NOT_ALLOWED');
    for(const f of ['life','mcp_write']){await pool.query('delete from public.app_operator_features where workspace_id=$1 and feature=$2',[WS_A,f]);await refuse(call(tool,args),'NOT_ALLOWED');await pool.query('insert into public.app_operator_features values ($1,$2)',[WS_A,f]);}
    for(const [col,msg] of [['write_on','WRITE_OFF'],['enabled','DISCONNECTED']]){await pool.query(`update public.app_mcp_clients set ${col}=false where client_id=$1`,[CLAUDE]);await refuse(call(tool,args),msg);await pool.query(`update public.app_mcp_clients set ${col}=true where client_id=$1`,[CLAUDE]);}
    if(tool!==G)await refuse(call(tool,args,key(CLAUDE,STRANGER)),'NOT_FOUND');
   }
   for(const fn of ['meals_get','meal_edit','meal_trash','meal_add'])await assert.rejects(pool.query(`set role anon; select private.app_mcp_w_${fn}('{}')`),/permission denied/).finally(()=>pool.query('reset role'));
   assert.deepEqual(await entry(id),before);await age();for(let i=0;i<10;i++)await raw(G,{day:d});await refuse(raw(E,{...v,slot:'dinner'}),'RATE_LIMITED');
  });

  await t.test('rollback restores the starting catalog and keeps meals',async()=>{
   const rows=async()=>(await pool.query('select id,data,deleted_at from public.app_repeat_entries order by id')).rows,before=await rows();
   await query(await read(`docs/${stem}.rollback.sql`));assert.deepEqual(await catalog(),start);assert.deepEqual(await rows(),before);await refuse(call(G,{day:'2026-03-01'}),'NOT_ALLOWED');
   await assert.rejects(query(await read(`docs/${stem}.rollback.sql`)),/ROLLBACK_BLOCKED/);assert.equal((await run('apply','9910')).ok,true);
  });
 }finally{await closePool(pool);await cluster.stop();}
});

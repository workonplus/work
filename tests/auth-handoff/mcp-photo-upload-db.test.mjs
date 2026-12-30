// Fresh local PostgreSQL only. No Supabase, pg_cron or production credentials. All data synthetic (가짜 클라이언트 id·가상 폴더·지어낸 그림 바이트).
// PC 봇이 식사·식물 사진 파일을 그대로 보내는 길(20270121000000_mcp_photo_upload, 설계 docs/design/mcp-claude-write.md 17절).
// 바탕은 식사·식물 올리기 시험과 같고(mcp-life-db-base.mjs), 그 위에 20270115000000 원문과 20270117000000의 입구·문지기·도구 이름 목록을 얹는다.
// 지킬 것: 승인형 workflow 흐름, 표는 해시만 저장·5분·한 번, 다른 연결·다른 사람·다른 용도·끊긴 연결·쓰기 꺼짐 거절(줄 때와 쓸 때 모두), 상한, 사진은 기록 하나에만,
//   저장이 취소되면 사진은 그대로, 저절로 치움, API 역할에 닫힌 표, 되돌리기, 짝 rollback.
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
import {CLAUDE,PHOTO,BOT,UNKNOWN,SESSION,SESSION_B,F,TREE,prereq,seed,last,cut,CATALOG} from './mcp-life-db-base.mjs';
const version='20270121000000',name='mcp_photo_upload',stem=version+'_'+name,OTHER='31000000-0000-4000-8000-0000000000c4';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// 시험 PostgreSQL에는 pg_cron이 없다 → 같은 이름·같은 모양의 가짜.
const cron=`create schema cron;
  create table cron.job(jobid bigserial primary key, schedule text not null, command text not null, active boolean default true, jobname text unique);
  grant usage on schema cron to supabase_read_only_user;
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $f$ insert into cron.job(jobname,schedule,command) values(job_name,schedule,command) returning jobid $f$;
  create function cron.unschedule(job_name text) returns boolean language plpgsql as $f$ begin delete from cron.job where jobname=job_name; if not found then raise exception 'no job'; end if; return true; end $f$;`;
const reportPart=`
  alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
  ${cut('20270117000000_mcp_report_add.sql','alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check',';')}
  ${last('public.app_mcp_write','(text, jsonb)',version)} ${last('private.app_mcp_write_gate','(text)',version)}
  insert into supabase_migrations.schema_migrations(version,name) values ('20270117000000','mcp_report_add');
  insert into public.app_mcp_clients(workspace_id, client_id, client_key, name, redirect_uri, kind, enabled, write_on) values ('${WS_A}', '${OTHER}', 'other_ai', 'Other', 'https://other.example.test/cb', 'general', true, true);`;

test('mcp photo upload db: single-use tickets, closed store, one photo one record, switches, caps, clean-up, undo, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-photo-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prereq);await pool.query(cron);await pool.query(await read('supabase/migrations/20270115000000_mcp_life_add.sql'));await pool.query(reportPart);await pool.query(seed);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const catalog=async()=>(await pool.query(CATALOG)).rows,jobs=async()=>(await pool.query('select jobname,schedule,command from cron.job')).rows;
  async function as(role,claims,sql,params=[]){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[claims?.sub||'',claims?JSON.stringify(claims):'']);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client=CLAUDE,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION});
  const normal={sub:OWNER,role:'authenticated',session_id:SESSION};
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 days'"); // 상한이 다른 시험을 막지 않게
  const raw=async(tool,args,claims=key())=>(await as('authenticated',claims,'select public.app_mcp_write($1,$2::jsonb) as r',[tool,JSON.stringify(args)]))[0].r;
  const T='web2_photo_upload',TOOL={meal:'web2_meal_add',plant:'web2_plant_record_add'};
  const start=async(args={use:'meal'},claims)=>{await age();return raw(T,args,claims);},look=async(ids,use='meal',claims)=>(await start({use,ids},claims)).photos;
  const hash=v=>createHash('sha256').update(v).digest('hex');
  const server=(fn,types,params,role='service_role')=>as(role,null,`select public.${fn}(${types.map((x,i)=>`$${i+1}::${x}`).join(',')}) as r`,params).then(r=>r[0].r);
  const claim=(ticket,role)=>server('app_mcp_photo_claim',['text'],[hash(ticket)],role);
  const store=(ticket,bytes,taken=null,role)=>server('app_mcp_photo_store',['text','text','timestamptz'],[hash(ticket),bytes.toString('base64'),taken],role);
  const take=(log,ids,user=OWNER,role)=>server('app_mcp_photo_take',['uuid','uuid','uuid[]'],[log,user,ids],role);
  const save=(log,files,data,ids,user=OWNER,role)=>server('app_mcp_life_commit_uploads',['uuid','uuid','jsonb','jsonb','uuid[]'],[log,user,JSON.stringify(files),JSON.stringify(data),ids],role);
  const picture=(size=40)=>Buffer.concat([Buffer.from('ffd8ff','hex'),randomBytes(size-3)]);
  const send=async(use='meal',bytes=picture(),claims)=>{const r=await start({use},claims),x=r.tickets[0];await claim(x.ticket);await store(x.ticket,bytes);return {id:x.photo_id,ticket:x.ticket,bytes};};
  const refuse=(p,msg)=>assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});
  const all=async(sql,p=[])=>(await pool.query(sql,p)).rows,one=async(sql,p)=>(await all(sql,p))[0];
  const photo=id=>one('select * from public.app_mcp_photo_uploads where id=$1',[id]);
  const sums=xs=>'sha256:'+hash(xs.map(x=>x.id).join());
  const data={meal:{items:[{name:'가상볶음 1접시',amount:'1인분',kcal:420,carb_g:50.5,protein_g:18,fat_g:15}],estimated:true},plant:{memo:'가상 글'}};
  const attempt=async(use,xs,x={},claims)=>raw(TOOL[use],{source:sums(xs),photos:xs.length,size_bytes:xs.reduce((n,p)=>n+p.bytes.length,0),day:'2026-03-01',...(use==='meal'?{slot:'lunch'}:{plant:'가상 나무'}),...x},claims);
  let n=0;const files=xs=>xs.map(p=>({drive_file_id:'made-in-drive_'+(++n),file_name:'가상.jpg',mime_type:'image/jpeg',size_bytes:p.bytes.length}));
  const set=(sql)=>pool.query(`update public.app_mcp_clients set ${sql} where workspace_id=$1 and client_id=$2`,[WS_A,CLAUDE]);
  const records=async()=>[Number((await one('select count(*) c from public.app_repeat_entries')).c),Number((await one('select count(*) c from public.app_note_timeline')).c),Number((await one('select count(*) c from public.app_notes')).c)];
  const begin=await catalog();

  await t.test('pairs pass; dry-run changes nothing; apply once',async()=>{
   await refuse(start(),'NOT_ALLOWED');
   assert.deepEqual((await readOnly(await read(`docs/${stem}.precheck.sql`))).filter(r=>r.value!=='예'),[]);
   await readOnly(await read(`docs/${stem}.snapshot.sql`));
   const dry=await run('dry-run','9901');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await catalog(),begin);assert.deepEqual(await jobs(),[]);
   const ap=await run('apply','9902');assert.equal(ap.ok,true,ap.summary);assert.equal((await run('apply','9903')).ok,false);
   assert.deepEqual((await readOnly(await read(`docs/${stem}.postcheck.sql`))).filter(r=>r.value!=='예'),[]);
  });

  await t.test('meal and plant: ticket, file, record; photo content is gone after saving; undo still works',async()=>{
   for(const use of ['meal','plant']){
    const r=await start({use,count:2});assert.deepEqual(Object.keys(r).sort(),['expires_at','tickets','use']);assert.equal(r.tickets.length,2);
    const left=Date.parse(r.expires_at)-Date.now();assert.ok(left>4*60000&&left<=5*60000+2000);
    for(const x of r.tickets)assert.match(x.ticket,/^[0-9a-f]{64}$/);assert.notEqual(r.tickets[0].ticket,r.tickets[1].ticket);
    // 표 원문은 어디에도 남지 않는다(해시만).
    const kept=JSON.stringify([await all('select * from public.app_mcp_photo_uploads'),await all('select * from public.app_mcp_write_log'),await all('select * from public.app_mcp_write_before')]);
    for(const x of r.tickets){assert.ok(!kept.includes(x.ticket));assert.ok(kept.includes(hash(x.ticket)));}
    assert.deepEqual((await look(r.tickets.map(x=>x.photo_id),use)).map(x=>x.state),['waiting','waiting']);
    const xs=[];for(const [i,x] of r.tickets.entries()){const bytes=picture(50+i);assert.deepEqual(await claim(x.ticket),{photo_id:x.photo_id});assert.deepEqual(await store(x.ticket,bytes,i?'2026-03-01T03:10:00Z':null),{photo_id:x.photo_id,size_bytes:50+i});xs.push({id:x.photo_id,bytes});}
    const ids=xs.map(x=>x.id);
    assert.deepEqual(await look(ids,use),xs.map((x,i)=>({id:x.id,state:'ready',sum:hash(x.bytes),size_bytes:50+i,taken_at:i?'2026-03-01T03:10:00.000Z':null})));
    const log=(await one("select chars_before,chars_after,action,client_key from public.app_mcp_write_log where tool=$1 and chars_before<=4 order by called_at desc limit 1",[T]));assert.deepEqual(log,{chars_before:2,chars_after:2,action:'read',client_key:'claude'});
    const c=await attempt(use,xs);assert.ok(c.log_id,JSON.stringify(c));
    assert.deepEqual((await take(c.log_id,[...ids].reverse())).map(x=>[x.id,x.data]),[...xs].reverse().map(x=>[x.id,x.bytes.toString('base64')]));
    const f=files(xs),row=await save(c.log_id,f,data[use],ids);assert.deepEqual([row.again,row.photos],[false,2]);
    for(const id of ids){const p=await photo(id);assert.equal(p.data,null);assert.ok(p.used_at);}
    const noteId=use==='plant'?TREE:(await one("select id from public.app_notes where kind='diary' and journal_day='2026-03-01'")).id;
    assert.deepEqual((await one('select attachments from public.app_notes where id=$1',[noteId])).attachments,f);
    // 똑같은 요청을 다시: 새로 저장하지 않고 그 기록을 답한다. 다른 요청에는 못 쓴다.
    const again=await attempt(use,xs);assert.deepEqual([again.again,again.row.id],[true,row.id]);
    const d=await attempt(use,xs,{source:sums([{id:'x'}])}),was=await records();await refuse(take(d.log_id,ids),'PHOTO_GONE');await refuse(save(d.log_id,files(xs),data[use],ids),'PHOTO_GONE');assert.deepEqual(await records(),was);
    assert.deepEqual((await look(ids,use)).map(x=>[x.state,x.sum]),xs.map(x=>['used',hash(x.bytes)]));
    // 되돌리기는 앞 길과 같은 함수로 그대로.
    const u=(await as('authenticated',normal,'select public.app_mcp_write_undo_ext($1) as r',[c.log_id]))[0].r;assert.deepEqual(u.photos,f.map(x=>x.drive_file_id));
    await refuse(as('authenticated',key(),'select public.app_mcp_write_undo_ext($1) as r',[c.log_id]),'NOT_ALLOWED');
   }
  });

  await t.test('the base64 way still saves without a ticket',async()=>{
   await age();const xs=[{id:'plain',bytes:picture()}],c=await attempt('meal',xs,{day:'2026-03-05'});
   assert.equal((await server('app_mcp_life_commit',['uuid','uuid','jsonb','jsonb'],[c.log_id,OWNER,JSON.stringify(files(xs)),JSON.stringify(data.meal)])).again,false);
  });

  await t.test('ticket: unknown, twice, at once, late, not a picture, cut off in the middle',async()=>{
   await refuse(claim('0'.repeat(64)),'TICKET_BAD');await refuse(store('0'.repeat(64),picture()),'TICKET_BAD');
   const a=(await start()).tickets[0];await refuse(store(a.ticket,picture()),'TICKET_USED'); // 표를 쓰는 걸음을 건너뛸 수 없다
   const both=await Promise.allSettled([claim(a.ticket),claim(a.ticket)]);assert.deepEqual(both.map(x=>x.status).sort(),['fulfilled','rejected']);assert.equal(both.find(x=>x.status==='rejected').reason.message,'TICKET_USED');
   // 받다가 끊김: 사진은 없고 표는 끝났다. 그 번호로는 저장도 못 한다.
   assert.equal((await look([a.photo_id]))[0].state,'gone');await refuse(claim(a.ticket),'TICKET_USED');
   for(const bytes of [Buffer.from('89504e470d0a1a0a','hex'),Buffer.from('<svg/>'),Buffer.from('ff','hex')])await refuse(store(a.ticket,bytes),'BAD_IMAGE');
   await store(a.ticket,picture());await refuse(store(a.ticket,picture()),'TICKET_USED');
   const b=(await start()).tickets[0];await pool.query("update public.app_mcp_photo_uploads set expires_at=now()-interval '1 second' where id=$1",[b.photo_id]);await refuse(claim(b.ticket),'TICKET_EXPIRED');assert.equal((await look([b.photo_id]))[0].state,'gone');
   const c=(await start()).tickets[0];await claim(c.ticket);await pool.query("update public.app_mcp_photo_uploads set claimed_at=now()-interval '6 minutes' where id=$1",[c.photo_id]);await refuse(store(c.ticket,picture()),'TICKET_EXPIRED');
  });

  await t.test('another connection, person or purpose cannot see or use a photo',async()=>{
   const x=await send(),ids=[x.id],gone=[{id:x.id,state:'gone'}];
   assert.deepEqual(await look(ids,'meal',key(OTHER)),gone);assert.deepEqual(await look(ids,'meal',key(CLAUDE,STRANGER)),gone);assert.deepEqual(await look(ids,'plant'),gone);assert.equal((await look(ids))[0].state,'ready');
   await age();const other=await attempt('meal',[x],{},key(OTHER)),plant=await attempt('plant',[x]);
   for(const c of [other,plant]){await refuse(take(c.log_id,ids),'PHOTO_GONE');const was=await records();await refuse(save(c.log_id,files([x]),c===plant?data.plant:data.meal,ids),'PHOTO_GONE');assert.deepEqual(await records(),was);}
   const mine=await attempt('meal',[x]);await refuse(take(mine.log_id,ids,STRANGER),'NOT_ALLOWED');await refuse(take(F(99),ids),'NOT_FOUND');await refuse(take(mine.log_id,[x.id,F(98)]),'PHOTO_GONE');await refuse(take(mine.log_id,[x.id,x.id]).then(()=>save(mine.log_id,files([x,x]),data.meal,[x.id,x.id])),'PHOTO_GONE');
   await refuse(save(mine.log_id,[{...files([x])[0],size_bytes:9}],data.meal,ids),'PHOTO_GONE');
   assert.equal((await save(mine.log_id,files([x]),data.meal,ids)).again,false);
  });

  await t.test('switch off, disconnect, feature off and not-writing connections: refused when giving and when using',async()=>{
   for(const claims of [normal,key(UNKNOWN),key(PHOTO),key(BOT)])await refuse(start({use:'meal'},claims),'NOT_ALLOWED');
   for(const [off,on,msg] of [['write_on=false','write_on=true','WRITE_OFF'],['enabled=false','enabled=true','DISCONNECTED'],["revoked_before=now()+interval '1 second'",'revoked_before=null','DISCONNECTED']]){
    const waiting=(await start()).tickets[0],half=(await start()).tickets[0];await claim(half.ticket);const x=await send();const c=await attempt('meal',[x],{day:'2026-03-07'});
    await set(off);await refuse(raw(T,{use:'meal'}),msg);await refuse(claim(waiting.ticket),msg);await refuse(store(half.ticket,picture()),msg);await refuse(take(c.log_id,[x.id]),msg);await refuse(save(c.log_id,files([x]),data.meal,[x.id]),msg);
    await set(on);await claim(waiting.ticket);await store(half.ticket,picture());
   }
   // 끊은 뒤 다시 이어도, 끊기 전에 받은 표와 사진은 못 쓴다.
   const old=(await start()).tickets[0],sent=await send();await pool.query("update public.app_mcp_photo_uploads set created_at=created_at-interval '2 minutes' where id=any($1)",[[old.photo_id,sent.id]]);
   await pool.query("update auth.sessions set created_at=now() where id=$1",[SESSION]);await set("revoked_before=now()-interval '1 minute'");
   await refuse(claim(old.ticket),'DISCONNECTED');assert.equal((await look([sent.id]))[0].state,'gone');const c=await attempt('meal',[sent],{day:'2026-03-08'});await refuse(take(c.log_id,[sent.id]),'PHOTO_GONE');await set('revoked_before=null');
   for(const feature of ['life','mcp_write']){const w=(await start()).tickets[0];await pool.query('delete from public.app_operator_features where workspace_id=$1 and feature=$2',[WS_A,feature]);await refuse(start(),'NOT_ALLOWED');await refuse(claim(w.ticket),'NOT_ALLOWED');await pool.query('insert into public.app_operator_features values ($1,$2)',[WS_A,feature]);}
  });

  await t.test('closed to API roles; input shape',async()=>{
   for(const role of ['anon','authenticated','service_role'])await assert.rejects(as(role,role==='service_role'?null:key(),'select id from public.app_mcp_photo_uploads'),/permission denied/);
   for(const role of ['anon','authenticated']){await assert.rejects(claim('0'.repeat(64),role),/permission denied/);await assert.rejects(store('0'.repeat(64),picture(),null,role),/permission denied/);await assert.rejects(take(F(99),[F(98)],OWNER,role),/permission denied/);await assert.rejects(save(F(99),[],{},[F(98)],OWNER,role),/permission denied/);}
   for(const x of [{},{use:'note'},{use:'meal',count:0},{use:'meal',count:5},{use:'meal',count:'2'},{use:'meal',ids:[]},{use:'meal',ids:'x'},{use:'meal',ids:['x']},{use:'meal',ids:Array.from({length:5},(_,i)=>F(i))},{use:'meal',ids:[F(1)],count:1},{use:'meal',workspace_id:WS_A},{use:'meal',url:'https://example.test/a.jpg'}])await refuse(start(x),'BAD_INPUT');
  });

  await t.test('size and caps',async()=>{
   await pool.query('delete from public.app_mcp_photo_uploads');
   const big=await send('meal',picture(8388608));assert.equal((await photo(big.id)).size_bytes,8388608);
   const c=await attempt('meal',[big],{day:'2026-03-09'});assert.equal((await take(c.log_id,[big.id]))[0].data.length,11184812);
   const over=(await start()).tickets[0];await claim(over.ticket);await refuse(store(over.ticket,picture(8388609)),'TOO_LARGE');
   // 저장 전 사진은 작업공간마다 64 MB까지.
   await pool.query("insert into public.app_mcp_photo_uploads(workspace_id,user_id,client_key,tool,log_id,ticket_hash,expires_at,claimed_at,stored_at,data,size_bytes,sum) select $1,$2,'other_ai','web2_meal_add',$3,repeat(g::text,64),now(),now(),now(),'x',8388608,'x' from generate_series(1,7) g",[WS_A,OWNER,F(97)]);
   await refuse(store(over.ticket,picture()),'RATE_LIMITED');await pool.query("delete from public.app_mcp_photo_uploads where sum='x'");await store(over.ticket,picture());
   // 하루 파일 상한은 첨부·업무 자료·식사·식물과 함께. 표를 줄 때와 쓸 때 모두.
   const w=(await start()).tickets[0];await claim(w.ticket);const l=await attempt('plant',[{id:'cap',bytes:picture()}]);
   // 한 줄은 5장까지(files 검사)라 여섯 줄로 30장
   await pool.query("update public.app_mcp_write_log set files=$2, file_bytes=5 where id=$1",[l.log_id,JSON.stringify(Array.from({length:5},()=>({})))]);
   await pool.query(`begin;set local session_replication_role=replica;insert into public.app_mcp_write_log(workspace_id,tool,kind,target_day,action,client_key,files,file_bytes,called_at) select workspace_id,tool,kind,target_day,action,client_key,files,file_bytes,called_at from public.app_mcp_write_log, generate_series(1,5) where id='${l.log_id}';commit`);
   await refuse(raw(T,{use:'meal'}),'RATE_LIMITED');await refuse(store(w.ticket,picture()),'RATE_LIMITED');await pool.query('delete from public.app_mcp_write_log where id=$1',[l.log_id]);
   // 한 시간 40개.
   await pool.query('delete from public.app_mcp_photo_uploads');for(let i=0;i<10;i++)await start({use:'plant',count:4});await refuse(start(),'RATE_LIMITED');assert.equal((await start({use:'meal'},key(OTHER))).tickets.length,1);
   // 1분 10번은 문지기 그대로.
   await age();await pool.query('delete from public.app_mcp_photo_uploads');for(let i=0;i<10;i++)await raw(T,{use:'meal'});await refuse(raw(T,{use:'meal'}),'RATE_LIMITED');
  });

  await t.test('unused photos are cleaned up after one hour',async()=>{
   await pool.query('delete from public.app_mcp_photo_uploads');const x=await send(),y=await send();
   await pool.query("update public.app_mcp_photo_uploads set created_at=now()-interval '61 minutes' where id=$1",[x.id]);assert.equal((await look([x.id]))[0].state,'gone');
   const [job]=await jobs();assert.equal(job.schedule,'*/10 * * * *');await pool.query(job.command);assert.deepEqual((await all('select id from public.app_mcp_photo_uploads')).map(r=>r.id),[y.id]);
  });

  await t.test('rollback restores the starting catalog and keeps records',async()=>{
   const before=await records();await query(await read(`docs/${stem}.rollback.sql`));
   assert.deepEqual(await catalog(),begin);assert.deepEqual(await jobs(),[]);assert.deepEqual(await records(),before);await refuse(start(),'NOT_ALLOWED');
   await assert.rejects(query(await read(`docs/${stem}.rollback.sql`)),/ROLLBACK_BLOCKED/);assert.equal((await run('apply','9910')).ok,true);
  });
 }finally{await closePool(pool);await cluster.stop();}
});

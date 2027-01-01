// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// AI 연결로 공부 글의 형광펜·댓글 읽기·정리(20270213000000_mcp_marks_study, 설계 docs/design/mcp-claude-write.md 21-1절).
// 지킬 것: 표시가 있는 글 목록, 글 원문 없이 되는 일만(칠하기·모양은 거절), 전체 기능 작업공간만, 다른 작업공간·다른 글 거절, 되돌리기, 짝 rollback. 노트의 동작은 그대로.
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
import {studyId} from '../../app/study-model.mjs';
import {CLAUDE,BOT,SESSION,SESSION_B,prereq,cut,CATALOG} from './mcp-life-db-base.mjs';
import {NOTE,THEIRS,before} from './mcp-marks-db-base.mjs';
const version='20270213000000',name='mcp_marks_study',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
// 종류 검사는 20270210000000 원문으로. 댓글 넣기 정책은 20261127030000의 원문이 study에 조건을 더하지 않는다(작업공간 주인만) — 여기 바탕의 정책과 같은 뜻이다.
const STUDYF='20270210000000_study_marks.sql',L1=studyId('history','lesson-1'),L2=studyId('history','q1.why'),L3=studyId('plant','tips'),NONE=studyId('ncs','s01-1');
const kinds=['app_news_highlights drop constraint app_news_highlights_type_check','app_news_highlights add constraint app_news_highlights_type_check','app_memos drop constraint app_memos_target_type_check','app_memos add constraint app_memos_target_type_check'].map(x=>cut(STUDYF,'alter table public.'+x,';')).join('\n')+`
  insert into supabase_migrations.schema_migrations(version,name) values ('20270210000000','study_marks'); insert into public.app_operator_features values ('${WS_A}','full_app'),('${WS_B}','full_app');`;

test('mcp marks study db: list, read, reply, recolor and erase without the text; full_app only; own workspace only; undo; rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-marks-study-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  for(const sql of [fixture,prereq,await read('supabase/migrations/20270115000000_mcp_life_add.sql'),before,await read('supabase/migrations/20270211000000_mcp_marks.sql'),kinds])await pool.query(sql);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const catalog=async()=>(await pool.query(CATALOG)).rows;
  async function as(role,claims,sql,params=[],locks=''){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true), set_config('test.note_locks',$3,true)",[claims?.sub||'',claims?JSON.stringify(claims):'',locks]);
   await c.query('set local role '+role);const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client=CLAUDE,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION});
  const normal=(sub=OWNER)=>({sub,role:'authenticated',session_id:sub===STRANGER?SESSION_B:SESSION});
  const rows=async(sql,p=[])=>(await pool.query(sql,p)).rows,one=async(sql,p)=>(await rows(sql,p))[0];
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 days'");
  const raw=async(tool,args,claims=key(),locks='')=>(await as('authenticated',claims,'select public.app_mcp_write($1,$2::jsonb) as r',[tool,JSON.stringify(args)],locks))[0].r;
  const call=async(...a)=>{await age();return raw(...a);};
  const G='web2_marks_get',E='web2_marks_edit';
  const list=async(x={},...a)=>(await call(G,{kind:'study',...x},...a)).records,get=async(id=L1,...a)=>list({id},...a);
  const edit=async(actions,{id=L1,v,claims}={})=>call(E,{kind:'study',id,base_version:v??(await get(id,claims))[0].version,actions},claims);
  const undo=(id,claims=normal())=>as('authenticated',claims,'select public.app_mcp_write_undo_ext($1) as r',[id]).then(r=>r[0].r);
  const lastLog=()=>one('select * from public.app_mcp_write_log order by called_at desc limit 1');
  const refuse=(p,msg)=>assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});
  let at=0;const when=()=>`2026-12-01T00:${String(Math.floor(at/60)).padStart(2,'0')}:${String(at++%60).padStart(2,'0')}Z`;
  const mark=async(quote,x={})=>{const r={ws:WS_A,id:L1,kind:'highlight',color:'yellow',title:'한국사 · 1일차 가상 이야기',type:'study',...x},d=when();return (await one("insert into public.app_news_highlights(workspace_id,source_type,source_id,quote,mark_kind,mark_color,source_title,source_media,created_at,updated_at) values($1,$2,$3,$4,$5,$6,$7,'공부',$8,$8) returning id",[r.ws,r.type,r.id,quote,r.kind,r.color,r.title,d])).id;};
  const memo=async(body,quote=null,x={})=>{const r={ws:WS_A,id:L1,kind:null,title:'한국사 · 1일차 가상 이야기',type:'study',...x},d=when();return (await one("insert into public.app_memos(workspace_id,target_type,target_id,target_title,body,quote,kind,created_at,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$8) returning id",[r.ws,r.type,r.id,r.title,body,quote,r.kind,d])).id;};
  const state=()=>Promise.all([rows('select * from public.app_news_highlights order by id'),rows('select * from public.app_memos order by id')]);
  const empty=()=>pool.query('delete from public.app_news_highlights; delete from public.app_memos; delete from public.app_record_ties');
  const start=await catalog();

  await t.test('pairs pass; dry-run changes nothing; apply once; only three functions change',async()=>{
   await refuse(list({id:L1}),'BAD_INPUT');
   assert.deepEqual((await readOnly(await read(`docs/${stem}.precheck.sql`))).filter(r=>r.value!=='예'),[]);await readOnly(await read(`docs/${stem}.snapshot.sql`));
   const dry=await run('dry-run','9901');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await catalog(),start);
   const ap=await run('apply','9902');assert.equal(ap.ok,true,ap.summary);assert.equal((await run('apply','9903')).ok,false);
   assert.deepEqual((await readOnly(await read(`docs/${stem}.postcheck.sql`))).filter(r=>r.value!=='예'),[]);
   const was=new Map(start.map(r=>[r.k+r.n,r.d]));assert.deepEqual((await catalog()).filter(r=>was.get(r.k+r.n)!==r.d).map(r=>r.n).sort(),['20270213000000','private.app_mcp_w_marks_edit(jsonb)','private.app_mcp_w_marks_get(jsonb)','private.app_mcp_w_marks_target(uuid,text,uuid,boolean)']);
  });

  await t.test('list: texts with marks or comments, last touched first, title copy when there is one, nobody else',async()=>{
   const [e]=await list();assert.deepEqual([e.type,e.kind,e.total,e.page,e.pages],['marks_list','study',0,1,1]);
   await mark('물을',{title:'한국사 · 옛 제목'});await mark('잎을');await memo('왜?','물을');await memo('제목 없음',null,{id:L3,title:null});const c=await mark('까닭',{id:L2,title:'한국사 · 가상 문제 해설'});
   await mark('남의 표시',{ws:WS_B,id:L2,title:'남의 제목'});await memo('남의 댓글',null,{ws:WS_B,id:NONE});await mark('노트 표시',{type:'note',id:NOTE,title:'노트 제목'});
   const [head,...r]=await list();assert.equal(head.total,3);assert.deepEqual(r.map(x=>[x.type,x.id,x.title,x.marks,x.comments]),[['study',L2,'한국사 · 가상 문제 해설',1,0],['study',L3,undefined,0,1],['study',L1,'한국사 · 1일차 가상 이야기',2,1]]);
   assert.equal(new Date(r[0].last_at).toISOString(),(await one('select updated_at from public.app_news_highlights where id=$1',[c])).updated_at.toISOString());assert.doesNotMatch(JSON.stringify(r),/남의|노트/);
   await pool.query('update public.app_memos set updated_at=now() where target_id=$1',[L3]);assert.equal((await list())[1].id,L3);
   const l=await lastLog();assert.deepEqual([l.tool,l.kind,l.action,l.target_id],[G,'marks','read',null]);
   assert.deepEqual((await list({},key(CLAUDE,STRANGER))).slice(1).map(x=>x.id).sort(),[L2,NONE].sort());
   for(const x of [{source:true},{source:false},{page:0},{id:null},{id:''},{id:'x'}])await refuse(list(x),'BAD_INPUT');await refuse(call(G,{kind:'note'}),'BAD_INPUT');
   await empty();for(let i=0;i<101;i++)await memo('가상 '+i,null,{id:studyId('history','n'+i)});const p1=await list(),p2=await list({page:2});assert.deepEqual([p1[0].total,p1[0].pages,p1.length,p2.length],[101,2,101,2]);assert.equal(new Set([...p1,...p2].slice(1).map(x=>x.id)).size,102);assert.ok(JSON.stringify(p1).length<50000);
  });

  await t.test('one text: marks with comments; reply, edit, recolor and erase; undo brings it back',async()=>{
   await empty();const a=await mark('물을 준다'),b=await mark('잎을 본다'),q=await memo('왜?','물을'),mine=await memo('옛 답',null,{kind:'ai'});await mark('다른 글',{id:L2});
   const [head,...r]=await get();assert.deepEqual([head.kind,head.id,head.title,head.marks,head.comments],['study',L1,'한국사 · 1일차 가상 이야기',2,2]);assert.deepEqual(r.map(x=>[x.id,x.by??x.style]),[[a,'fill'],[q,'user'],[b,'fill'],[mine,'ai']]);
   const was=await state(),res=(await edit([{do:'reply',comment_id:q,text:'뿌리가 빨아들여서'},{do:'reply',mark_id:b,text:'잎 설명'},{do:'comment',text:'전체 설명'},{do:'edit_reply',comment_id:mine,text:'고친 답'},{do:'restyle',mark_id:a,color:'green'}])).result;
   assert.deepEqual([res.ok,res.kind,res.done,res.added.length],[true,'study',5,3]);assert.equal((await get())[0].version,res.version);
   const m=(await state())[1].filter(x=>res.added.some(y=>y.comment_id===x.id));for(const x of m)assert.deepEqual([x.target_type,x.target_id,x.target_title,x.kind,x.workspace_id],['study',L1,'한국사 · 1일차 가상 이야기','ai',WS_A]);assert.deepEqual(m.map(x=>x.quote).sort(),['물을','잎을 본다',null].sort());
   const log=await one("select id from public.app_mcp_write_log where action='edit' order by called_at desc limit 1");await refuse(undo(log.id,key()),'NOT_ALLOWED');await undo(log.id);
   const strip=x=>x.map(l=>l.map(({updated_at,...y})=>y));assert.deepEqual(strip(await state()),strip(was));
   // 표시를 모두 지운 글은 목록에서 빠지고 번호로도 없는 글이지만, 되돌리기는 된다.
   await empty();const only=await mark('하나');await edit([{do:'erase',mark_id:only}]);assert.equal((await list())[0].total,0);await refuse(get(),'NOT_FOUND');
   await undo((await one("select id from public.app_mcp_write_log where action='edit' order by called_at desc limit 1")).id);const back=(await state())[0];assert.deepEqual([back.length,back[0].quote,back[0].source_type,back[0].source_id,back[0].source_title],[1,'하나','study',L1,'한국사 · 1일차 가상 이야기']);
  });

  await t.test('refuses: painting and style without the text, user comments, commented marks, other texts and workspaces, stale version',async()=>{
   await empty();const a=await mark('물을 준다'),b=await mark('잎을'),q=await memo('사용자 글','물을'),other=await mark('물을',{id:L2}),theirs=await mark('물을',{ws:WS_B}),theirAi=await memo('남의 AI',null,{ws:WS_B,kind:'ai'}),note=await mark('물을',{type:'note',id:NOTE}),fine={do:'comment',text:'가'},was=await state();
   const bad={NO_TEXT:[{do:'highlight',quote:'물을',color:'blue'},{do:'restyle',mark_id:b,style:'underline'},{do:'restyle',mark_id:b,color:'blue',style:'fill'}],USER_COMMENT:[{do:'edit_reply',comment_id:q,text:'바꿈'}],HAS_COMMENTS:[{do:'erase',mark_id:a}],
    NOT_FOUND:[...[other,theirs,note].flatMap(id=>[{do:'erase',mark_id:id},{do:'restyle',mark_id:id,color:'blue'},{do:'reply',mark_id:id,text:'가'}]),{do:'edit_reply',comment_id:theirAi,text:'가'}]};
   for(const [code,l] of Object.entries(bad))for(const x of l)await refuse(edit([fine,x]),`${code} item 2`);
   const v=(await get())[0].version;for(const id of [NONE,NOTE,THEIRS])await refuse(edit([fine],{id,v}),'NOT_FOUND');await refuse(get(NONE),'NOT_FOUND');await refuse(list({id:L1,source:true}),'BAD_INPUT');
   await refuse(edit([fine],{v:'0'.repeat(32)}),'CHANGED');assert.deepEqual(await state(),was);await memo('새 댓글');await refuse(edit([fine],{v}),'CHANGED');
   // 노트 번호로 공부 글을, 공부 글 번호로 노트를 열지 못한다.
   await refuse(call(G,{kind:'note',id:L1}),'NOT_FOUND');
  });

  await t.test('gate: full_app, write switch, other connections; notes still work as before',async()=>{
   const v=(await get())[0].version,one1=[{do:'comment',text:'가'}],both=async(msg,claims)=>{await refuse(list({},claims),msg);await refuse(list({id:L1},claims),msg);await refuse(edit(one1,{v,claims}),msg);};const was=await state();
   await pool.query("delete from public.app_operator_features where workspace_id=$1 and feature='full_app'",[WS_A]);await both('NOT_ALLOWED');assert.equal((await call(G,{kind:'note',id:NOTE})).records[0].type,'marks');await pool.query("insert into public.app_operator_features values($1,'full_app')",[WS_A]);
   await pool.query("update public.app_mcp_clients set write_on=false where client_key='claude'");await both('WRITE_OFF');await pool.query("update public.app_mcp_clients set write_on=true where client_key='claude'");for(const c of [key(BOT),normal()])await both('NOT_ALLOWED',c);assert.deepEqual(await state(),was);
   const n=(await call(G,{kind:'note',id:NOTE})).records[0];assert.equal((await call(E,{kind:'note',id:NOTE,base_version:n.version,actions:[{do:'highlight',quote:'잎을',color:'blue',style:'underline'}]})).result.done,1);
   await refuse(as('authenticated',key(),`select private.app_mcp_w_marks_target('${WS_B}','study','${L1}',false)`),'NOT_ALLOWED');
   await age();for(let i=0;i<10;i++)await raw(G,{kind:'study'});await refuse(raw(G,{kind:'study'}),'RATE_LIMITED');
  });

  await t.test('rollback: the same catalog as before, comments and marks stay',async()=>{
   const was=await state();await pool.query(await read(`docs/${stem}.rollback.sql`));assert.deepEqual(await catalog(),start);assert.deepEqual(await state(),was);await refuse(list({id:L1}),'BAD_INPUT');
   await assert.rejects(pool.query(await read(`docs/${stem}.rollback.sql`)),/MCP_MARKS_STUDY_ROLLBACK_BLOCKED/);await pool.query('rollback');
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

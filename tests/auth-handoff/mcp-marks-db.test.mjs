// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// AI 연결로 노트의 형광펜·댓글 읽기·쓰기(20270211000000_mcp_marks, 설계 docs/design/mcp-claude-write.md 21절).
// 지킬 것: 승인형 workflow 흐름, 다른 작업공간·다른 글·위조한 번호 거절, 끈 쓰기 스위치·다른 연결 거절, 읽은 판이 다르면 안 함, 하나라도 어긋나면 모두 안 함,
//   사용자 댓글은 그대로, 댓글이 붙은 형광펜은 안 지움, 되돌리기, 짝 rollback. 바탕은 식사·식물 시험과 같다(mcp-life-db-base.mjs).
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
import {memosOfRow} from '../../app/text-highlights-model.mjs';
import {CLAUDE,PHOTO,BOT,UNKNOWN,SESSION,SESSION_B,F,prereq,last,cut,part,CATALOG} from './mcp-life-db-base.mjs';
const version='20270211000000',name='mcp_marks',stem=version+'_'+name,OUTFIT='20270201001000_mcp_outfit_add.sql',HL='20261108070000_news_highlights.sql';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const NOTE=F(60),OTHER=F(61),THEIRS=F(62),LOCKED=F(63),GONE=F(64),FOLDER=F(65);
const add=(f,c)=>`alter table public.app_news_highlights drop constraint if exists ${c}; ${cut(f,`alter table public.app_news_highlights add constraint ${c}`,';')}`;
// 댓글·형광펜 표는 그 migration들의 원문(표·색인·RLS·칸 권한·정책)으로 세운다. 연결 표는 옮기기만 보는 작은 모양.
const before=`
  alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check; ${cut(OUTFIT,'alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check',';')}
  alter table public.app_mcp_write_log drop constraint app_mcp_write_log_kind_check; ${cut(OUTFIT,'alter table public.app_mcp_write_log add constraint app_mcp_write_log_kind_check',';')}
  ${[['private.app_mcp_write_ext_tools','()'],['private.app_mcp_write_ext','(text, jsonb)'],['public.app_mcp_write','(text, jsonb)'],['private.app_mcp_write_gate','(text)'],['public.app_mcp_write_undo_ext','(uuid)']].map(a=>last(...a,version)).join('\n')}
  ${part('20261125030000_memos.sql','create table public.app_memos (','-- 옛 노트 댓글을 새 표로')}
  ${part(HL,'create table public.app_news_highlights (','-- 사후 확인')}
  ${add('20261125010000_news_highlights_brief.sql','app_news_highlights_type_check')}
  alter table public.app_news_highlights add column mark_kind text, add column mark_color text, add column source_part text, add column mark_style text;
  ${add('20261208170000_news_highlights_eight_colors.sql','app_news_highlights_mark_check')} ${add('20270206000000_news_highlights_underline.sql','app_news_highlights_style_check')}
  grant insert (mark_kind, mark_color, source_part, mark_style), update (mark_color, mark_style) on table public.app_news_highlights to authenticated;
  create table public.app_record_ties(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, a_type text, a_ref text, b_type text, b_ref text);
  grant select on public.app_record_ties to authenticated;
  create function public.app_tie_move(p_type text, p_from uuid, p_to uuid) returns jsonb language plpgsql security definer set search_path = '' as $$ begin
    update public.app_record_ties t set a_ref = p_to::text where t.a_type = p_type and t.a_ref = p_from::text; return '{}'::jsonb; end $$;
  insert into supabase_migrations.schema_migrations(version,name) values ('20270201001000','mcp_outfit_add'),('20270206000000','news_highlights_underline');
  insert into public.app_note_folders(id, workspace_id, name) values ('${FOLDER}','${WS_A}','잠근 폴더');
  insert into public.app_notes(id, workspace_id, title, raw_text, metadata, deleted_at) values ('${NOTE}','${WS_A}','가상 공부','물을 준다. 잎을 본다. 뿌리를 본다.','{}',null),('${OTHER}','${WS_A}','다른 노트','물을 준다.','{}',null),
    ('${THEIRS}','${WS_B}','남의 노트','물을 준다.','{}',null),('${LOCKED}','${WS_A}','잠긴 노트','물','{"folder_id":"${FOLDER}"}',null),('${GONE}','${WS_A}','지운 노트','물','{}',now());`;

test('mcp marks db: read, one batch all or nothing, own workspace only, user comments untouched, undo, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-marks-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  for(const sql of [fixture,prereq,await read('supabase/migrations/20270115000000_mcp_life_add.sql'),before])await pool.query(sql);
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
  const get=async(id=NOTE,x={},...a)=>(await call(G,{kind:'note',id,...x},...a)).records;
  const edit=async(actions,{id=NOTE,v,claims,locks}={})=>call(E,{kind:'note',id,base_version:v??(await get(id,{},claims))[0].version,actions},claims,locks);
  const undo=(id,claims=normal())=>as('authenticated',claims,'select public.app_mcp_write_undo_ext($1) as r',[id]).then(r=>r[0].r);
  const lastLog=()=>one('select * from public.app_mcp_write_log order by called_at desc limit 1');
  const refuse=(p,msg)=>assert.rejects(p,e=>{assert.equal(e.message,msg);return true;});
  let at=0;const when=()=>`2026-12-01T00:${String(Math.floor(at/60)).padStart(2,'0')}:${String(at++%60).padStart(2,'0')}Z`;
  const mark=async(quote,x={})=>{const r={ws:WS_A,note:NOTE,kind:'highlight',color:'yellow',style:null,memo:null,...x},d=when();return (await one("insert into public.app_news_highlights(workspace_id,source_type,source_id,quote,quote_prefix,quote_suffix,mark_kind,mark_color,mark_style,memo,created_at,updated_at) values($1,'note',$2,$3,'앞글','뒷글',$4,$5,$6,$7,$8,$8) returning id",[r.ws,r.note,quote,r.kind,r.color,r.style,r.memo,d])).id;};
  const memo=async(body,quote=null,x={})=>{const r={ws:WS_A,note:NOTE,kind:null,...x},d=when();return (await one("insert into public.app_memos(workspace_id,target_type,target_id,body,quote,kind,created_at,updated_at) values($1,'note',$2,$3,$4,$5,$6,$6) returning id",[r.ws,r.note,body,quote,r.kind,d])).id;};
  const state=()=>Promise.all([rows('select * from public.app_news_highlights order by id'),rows('select * from public.app_memos order by id')]);
  const empty=()=>pool.query('delete from public.app_news_highlights; delete from public.app_memos; delete from public.app_record_ties');
  const start=await catalog();

  await t.test('pairs pass; dry-run changes nothing; apply once; tables and policies stay',async()=>{
   await refuse(call(G,{kind:'note',id:NOTE}),'NOT_ALLOWED');
   assert.deepEqual((await readOnly(await read(`docs/${stem}.precheck.sql`))).filter(r=>r.value!=='예'),[]);await readOnly(await read(`docs/${stem}.snapshot.sql`));
   const dry=await run('dry-run','9901');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await catalog(),start);
   const ap=await run('apply','9902');assert.equal(ap.ok,true,ap.summary);assert.equal((await run('apply','9903')).ok,false);
   assert.deepEqual((await readOnly(await read(`docs/${stem}.postcheck.sql`))).filter(r=>r.value!=='예'),[]);
   const now=await catalog(),only=k=>x=>x.k===k;assert.deepEqual(now.filter(only('t')),start.filter(only('t')));assert.deepEqual(now.filter(only('p')),start.filter(only('p')));
  });

  await t.test('read: marks with their comments in time order, who wrote each, nothing from other notes or workspaces',async()=>{
   const a=await mark('물을 준다.'),whole=await memo('전체 질문'),b=await mark('잎을 본다',{style:'underline',color:'blue'}),q=await memo('왜 물을?','물을 준다'),r=await memo('답',' 물을\n준다.',{kind:'ai'}),lost=await memo('없는 곳','사라진 글'),old=await mark('뿌리',{kind:null,color:null,memo:'옛 댓글'});
   await mark('남의 형광',{ws:WS_B,note:THEIRS});await memo('남의 댓글',null,{ws:WS_B,note:THEIRS});await mark('다른 노트 형광',{note:OTHER});await memo('다른 노트 댓글',null,{note:OTHER});
   const [head,...list]=await get();
   assert.deepEqual([head.type,head.kind,head.id,head.title,head.marks,head.comments,head.page,head.pages],['marks','note',NOTE,'가상 공부',3,4,1,1]);assert.match(head.version,/^[0-9a-f]{32}$/);assert.equal('source' in head,false);
   assert.deepEqual(list.map(x=>x.id),[a,q,r,whole,b,lost,old]);
   assert.deepEqual(list.map(x=>x.by??x.style),['fill','user','ai','user','underline','user','old']);
   assert.deepEqual([list[0].color,list[0].before,list[0].after,list[1].mark_ids,list[1].quote,list[5].quote,list[6].user_comment,list[4].color],['yellow','앞글','뒷글',[a],undefined,'사라진 글','옛 댓글','blue']);
   assert.doesNotMatch(JSON.stringify(list),/남의|다른 노트/);
   const l=await lastLog();assert.deepEqual([l.tool,l.kind,l.action,l.target_id],[G,'marks','read',NOTE]);
   // 입구가 자리 셈에 쓰는 원문은 청할 때만, 표시 줄은 이 글 것만.
   const src=(await get(NOTE,{source:true}))[0];assert.equal(src.version,head.version);assert.equal(src.source.raw_text,'물을 준다. 잎을 본다. 뿌리를 본다.');assert.deepEqual(src.source.marks.map(x=>x.id),[old,b,a]);
   assert.equal((await get(OTHER)).length,3);assert.deepEqual((await get(THEIRS,{},key(CLAUDE,STRANGER))).slice(1).map(x=>x.quote||x.text),['남의 형광','남의 댓글']);
   for(const x of [{kind:'study'},{kind:undefined},{id:'x'},{id:undefined},{page:0},{page:'1'},{source:'yes'},{doc:true},{workspace_id:WS_B}])await refuse(call(G,{kind:'note',id:NOTE,...x}),'BAD_INPUT');
   for(const id of [THEIRS,GONE,randomUUID(),FOLDER])await refuse(get(id),'NOT_FOUND');await refuse(get(NOTE,{},key(CLAUDE,STRANGER)),'NOT_FOUND');
   await refuse(get(LOCKED,{},key(),`{"covered":["${FOLDER}"]}`),'LOCKED');assert.equal((await get(LOCKED)).length,1);
  });

  await t.test('comment belongs to the same mark as in the app',async()=>{
   await empty();await mark('물을 준다. 잎을 본다.');await mark('물을 준다.');await mark('물을 준다.',{style:'underline'});await mark('준다. 잎');await mark('뿌리를 본다.');
   for(const x of ['물을','준다.','잎을 본다.','본다.','준다.잎','뿌리 를'])await memo(x,x);
   const [h,m]=await state(),list=(await get()).slice(1);
   for(const c of m){const want=h.filter(x=>memosOfRow(x,[c],h).length).map(x=>x.id).sort();assert.deepEqual([...(list.find(x=>x.id===c.id).mark_ids||[])].sort(),want,c.body);}
  });

  await t.test('pages split by size and never cut or drop a row',async()=>{
   await empty();const ids=[];for(let i=0;i<20;i++)ids.push(await memo('가'.repeat(3900)+i));
   const first=await get(),seen=[];assert.ok(first[0].pages>=4);
   for(let p=1;p<=first[0].pages;p++){const r=await get(NOTE,{page:p});assert.ok(JSON.stringify(r).length<50000);assert.equal(r[0].page,p);seen.push(...r.slice(1).map(x=>x.id));}
   assert.deepEqual(seen,ids);assert.equal((await get(NOTE,{page:99})).length,1);
  });

  await t.test('one call does many things; undo puts all of it back, erased mark keeps its links',async()=>{
   await empty();const a=await mark('물을 준다.'),b=await mark('잎을 본다.',{color:'pink'}),c=await mark('뿌리를'),q=await memo('왜?','물을 준다.'),w=await memo('전체'),mine=await memo('옛 답',null,{kind:'ai'});
   await pool.query("insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref) values($1,'highlight',$2,'note',$3)",[WS_A,c,OTHER]);
   const was=await state(),v=(await get())[0].version;
   const r=(await edit([{do:'reply',mark_id:b,text:'잎 설명\n둘째 줄'},{do:'reply',comment_id:q,text:'물 설명'},{do:'reply',comment_id:w,text:'전체 답'},{do:'comment',text:'아래 댓글'},{do:'edit_reply',comment_id:mine,text:'고친 답'},
     {do:'restyle',mark_id:a,color:'deep_green'},{do:'restyle',mark_id:b,style:'underline'},{do:'erase',mark_id:c},{do:'highlight',quote:'뿌리를 본다.',prefix:'본다. ',suffix:'',color:'orange',style:'underline'}],{v})).result;
   assert.deepEqual([r.ok,r.kind,r.id,r.action,r.done,r.added.map(x=>x.item)],[true,'note',NOTE,'edit',9,[1,2,3,4,9]]);
   const [h,m]=await state(),H=id=>h.find(x=>x.id===id),M=i=>m.find(x=>x.id===r.added.find(y=>y.item===i).comment_id);
   assert.deepEqual([1,2,3,4].map(i=>[M(i).body,M(i).quote,M(i).kind,M(i).target_title,M(i).workspace_id]),[['잎 설명\n둘째 줄','잎을 본다.'],['물 설명','물을 준다.'],['전체 답',null],['아래 댓글',null]].map(x=>[...x,'ai','가상 공부',WS_A]));
   assert.deepEqual([H(a).mark_color,H(a).mark_style,H(b).mark_color,H(b).mark_style,H(c)],['deep_green',null,'pink','underline',undefined]);
   const n=H(r.added[4].mark_id);assert.deepEqual([n.source_type,n.source_id,n.quote,n.quote_prefix,n.mark_kind,n.mark_color,n.mark_style,n.source_title,n.source_media],['note',NOTE,'뿌리를 본다.','본다. ','highlight','orange','underline','가상 공부','노트']);
   assert.equal(m.find(x=>x.id===mine).body,'고친 답');for(const id of [q,w])assert.deepEqual(m.find(x=>x.id===id),was[1].find(x=>x.id===id));
   assert.equal((await get())[0].version,r.version); // 답이 준 판으로 이어서 할 수 있다
   const l=await one("select * from public.app_mcp_write_log where action='edit' order by called_at desc limit 1");assert.deepEqual([l.tool,l.kind,l.target_id],[E,'marks',NOTE]);assert.doesNotMatch(JSON.stringify(l),/설명|뿌리/);
   await refuse(undo(l.id,key()),'NOT_ALLOWED');await refuse(undo(l.id,normal(STRANGER)),'NOT_FOUND');
   await pool.query("update public.app_memos set body='사람이 고침' where id=$1",[M(1).id]);const held=await state();await refuse(undo(l.id),'CHANGED');assert.deepEqual(await state(),held);
   await pool.query('update public.app_memos set body=$2 where id=$1',[M(1).id,'잎 설명\n둘째 줄']);assert.equal((await undo(l.id)).ok,true);await refuse(undo(l.id),'NOT_FOUND');
   const [h2,m2]=await state(),plain=x=>({quote:x.quote,color:x.mark_color,style:x.mark_style,p:x.quote_prefix,s:x.quote_suffix}),sort=x=>x.map(plain).sort((p,q)=>p.quote<q.quote?-1:1);
   assert.deepEqual(sort(h2),sort(was[0]));assert.deepEqual(m2.map(x=>[x.id,x.body,x.quote,x.kind]),was[1].map(x=>[x.id,x.body,x.quote,x.kind]));
   assert.equal((await one('select a_ref from public.app_record_ties')).a_ref,h2.find(x=>x.quote==='뿌리를').id);
  });

  await t.test('undo keeps a mark the user has since commented on or linked',async()=>{
   await empty();const early=await memo('칠하기 전 댓글','잎을 본다'),paint={do:'highlight',quote:'잎을 본다.',color:'green'};
   const made=async()=>{const r=(await edit([{do:'reply',comment_id:early,text:'같은 번에 단 답'},paint])).result;return {log:(await one("select id from public.app_mcp_write_log where action='edit' order by called_at desc limit 1")).id,id:r.added[1].mark_id};};
   const a=await made();await undo(a.log);let [h,m]=await state();assert.deepEqual([h.length,m.map(x=>x.id)],[0,[early]]); // 전부터 있던 댓글·같은 번에 단 답은 막지 않는다
   const hold=async id=>{const was=await state();await refuse(undo(id),'CHANGED');assert.deepEqual(await state(),was);};
   const b=await made();await as('authenticated',normal(),"insert into public.app_memos(workspace_id,target_type,target_id,body,quote) values($1,'note',$2,'뒤에 단 사용자 댓글','잎을')",[WS_A,NOTE]);await hold(b.log);
   await pool.query("delete from public.app_memos where body='뒤에 단 사용자 댓글'");
   for(const side of ['a','b']){await pool.query(`insert into public.app_record_ties(workspace_id,a_type,a_ref,b_type,b_ref) values($1,${side==='a'?"'highlight',$2,'note',$3":"'note',$3,'highlight',$2"})`,[WS_A,b.id,OTHER]);await hold(b.log);await pool.query('delete from public.app_record_ties');}
   await undo(b.log);[h,m]=await state();assert.deepEqual([h.length,m.map(x=>x.id)],[0,[early]]);
  });

  await t.test('all or nothing: one wrong thing and nothing is written, with its number',async()=>{
   await empty();const a=await mark('물을 준다.'),free=await mark('잎을 본다.'),old=await mark('뿌리를',{kind:null,color:null}),oldMemo=await mark('뿌리',{kind:null,color:null,memo:'옛 댓글'}),user=await memo('사용자 글','물을 준다'),fine={do:'comment',text:'좋은 댓글'};
   const other=await mark('물을',{note:OTHER}),theirs=await mark('물을',{ws:WS_B,note:THEIRS}),theirMemo=await memo('남의 글',null,{ws:WS_B,note:THEIRS}),otherMemo=await memo('AI 글',null,{note:OTHER,kind:'ai'}),theirAi=await memo('남의 AI 글',null,{ws:WS_B,note:THEIRS,kind:'ai'});
   const was=await state();
   const bad={NOT_FOUND:[...[other,theirs,randomUUID(),NOTE,user].flatMap(id=>[{do:'erase',mark_id:id},{do:'restyle',mark_id:id,color:'blue'},{do:'reply',mark_id:id,text:'가'}]),...[theirMemo,theirAi,otherMemo,randomUUID(),a].flatMap(id=>[{do:'reply',comment_id:id,text:'가'},{do:'edit_reply',comment_id:id,text:'가'}])],
    USER_COMMENT:[{do:'edit_reply',comment_id:user,text:'바꿈'}],HAS_COMMENTS:[{do:'erase',mark_id:a},{do:'erase',mark_id:oldMemo}],OLD_MARK:[{do:'restyle',mark_id:old,color:'blue'}],
    BAD_INPUT:['x',{},{do:'trash',comment_id:user},{do:'delete',comment_id:user},{do:'comment'},{do:'comment',text:' \n'},{do:'comment',text:'가',mark_id:a},{do:'comment',text:'가',kind:'user'},{do:'reply',text:'가'},{do:'reply',text:'가',mark_id:a,comment_id:user},{do:'restyle',mark_id:a},{do:'restyle',mark_id:a,color:'red'},{do:'restyle',mark_id:a,style:'wavy'},
     {do:'highlight',quote:'물'},{do:'highlight',color:'blue'},{do:'highlight',quote:' ',color:'blue'},{do:'highlight',quote:'물',color:'blue',prefix:'가'.repeat(61)},{do:'highlight',quote:'가'.repeat(4001),color:'blue'},{do:'highlight',quote:'물',color:'blue',source_id:THEIRS},{do:'erase',mark_id:a,workspace_id:WS_B},{do:'comment',text:1}]};
   for(const [code,list] of Object.entries(bad))for(const x of list)await refuse(edit([fine,x]),`${code} item 2`);
   for(const x of [{do:'erase',mark_id:'x'},{do:'comment',text:'가'.repeat(4001)}])await refuse(edit([fine,x]),'BAD_INPUT');
   await refuse(edit([{do:'restyle',mark_id:free,color:'blue'},{do:'erase',mark_id:free}]),'BAD_INPUT item 2');await refuse(edit([{do:'reply',mark_id:free,text:'이어서'},{do:'erase',mark_id:free}]),'HAS_COMMENTS item 2');
   for(const actions of [[],{},null,Array.from({length:51},()=>fine)])await refuse(edit(actions),'BAD_INPUT');
   for(const x of [{kind:'study'},{kind:'news'},{base_version:undefined},{base_version:'2026-12-29T01:00:00Z'},{workspace_id:WS_B}])await refuse(call(E,{kind:'note',id:NOTE,base_version:'0'.repeat(32),actions:[fine],...x}),'BAD_INPUT');
   assert.deepEqual(await state(),was);assert.equal((await rows("select 1 from public.app_mcp_write_log where action='edit' and called_at>now()-interval '1 minute'")).length,0);
   assert.equal((await edit(Array.from({length:50},(_,i)=>({do:'comment',text:'댓글 '+i})))).result.done,50);
  });

  await t.test('stale version: a new comment, a changed mark or a changed text stops it',async()=>{
   await empty();const a=await mark('물을 준다.');
   for(const change of [()=>memo('새 댓글'),()=>pool.query("update public.app_news_highlights set mark_color='green' where id=$1",[a]),()=>pool.query("update public.app_notes set raw_text=raw_text||' 끝.' where id=$1",[NOTE]),()=>pool.query('delete from public.app_memos')]){
    const v=(await get())[0].version;await change();const was=await state();await refuse(edit([{do:'restyle',mark_id:a,color:'blue'}],{v}),'CHANGED');assert.deepEqual(await state(),was);}
   await refuse(edit([{do:'comment',text:'가'}],{v:'0'.repeat(32)}),'CHANGED');
  });

  await t.test('gate: other workspace, switch off, other connections, normal login, rate limit, no direct doors',async()=>{
   await empty();const theirs=await mark('물을',{ws:WS_B,note:THEIRS}),v=(await get(THEIRS,{},key(CLAUDE,STRANGER)))[0].version,w=(await get())[0].version,one1=[{do:'comment',text:'가'}];
   const was=await state();
   await refuse(edit([{do:'restyle',mark_id:theirs,color:'blue'}],{id:THEIRS,v}),'NOT_FOUND');await refuse(edit(one1,{v:w,claims:key(CLAUDE,STRANGER)}),'NOT_FOUND');
   await refuse(edit(one1,{id:LOCKED,v:(await get(LOCKED))[0].version,locks:`{"covered":["${FOLDER}"]}`}),'LOCKED');await refuse(edit(one1,{id:GONE,v:w}),'NOT_FOUND');
   for(const claims of [key(UNKNOWN),key(PHOTO),key(BOT),normal()]){await refuse(call(G,{kind:'note',id:NOTE},claims),'NOT_ALLOWED');await refuse(edit(one1,{v:w,claims}),'NOT_ALLOWED');}
   const off=async(set,msg)=>{await pool.query(`update public.app_mcp_clients set ${set} where workspace_id=$1 and client_key='claude'`,[WS_A]);await refuse(call(G,{kind:'note',id:NOTE}),msg);await refuse(edit(one1,{v:w}),msg);};
   await off('write_on=false','WRITE_OFF');await off('write_on=true, enabled=false','DISCONNECTED');await pool.query("update public.app_mcp_clients set enabled=true where client_key='claude'");
   await pool.query("delete from public.app_operator_features where workspace_id=$1 and feature='mcp_write'",[WS_A]);await refuse(call(G,{kind:'note',id:NOTE}),'NOT_ALLOWED');await pool.query("insert into public.app_operator_features values($1,'mcp_write')",[WS_A]);
   assert.deepEqual(await state(),was);
   await age();for(let i=0;i<10;i++)await raw(G,{kind:'note',id:NOTE});await refuse(raw(G,{kind:'note',id:NOTE}),'RATE_LIMITED');await age();
   const fns=["marks_get('{}')","marks_edit('{}')",`marks_undo('${WS_A}','{}')`,`marks_target('${WS_A}','note','${NOTE}',false)`,`marks_version('${WS_A}','note','${NOTE}','')`,`marks_links('${WS_A}','note','${NOTE}')`,"marks_flat('')"];
   for(const fn of fns)for(const role of ['anon','service_role'])await assert.rejects(as(role,null,`select private.app_mcp_w_${fn}`),/permission denied/);
   // 속 함수를 남의 작업공간 번호로 바로 불러도 표의 주인 정책(RLS)이 막는다.
   await refuse(as('authenticated',key(),`select private.app_mcp_w_marks_target('${WS_B}','note','${THEIRS}',false)`),'NOT_FOUND');assert.deepEqual(await as('authenticated',key(),`select * from private.app_mcp_w_marks_links('${WS_B}','note','${THEIRS}')`),[]);
   await refuse(as('authenticated',key(),"select private.app_mcp_w_marks_undo($1,$2)",[WS_B,JSON.stringify({done:[{do:'highlight',id:theirs,color:'yellow'}]})]),'CHANGED');
   // 작성자 칸은 넣을 때만: 사용자 댓글을 AI 것으로 바꿔 놓고 고치는 길이 없다.
   await memo('사용자 글');await assert.rejects(as('authenticated',normal(),"update public.app_memos set kind='ai'"),/permission denied/);
  });

  await t.test('rollback: same catalog as before, comments and marks stay',async()=>{
   const was=await state();await pool.query(await read(`docs/${stem}.rollback.sql`));assert.deepEqual(await catalog(),start);assert.deepEqual(await state(),was);
   await refuse(call(G,{kind:'note',id:NOTE}),'NOT_ALLOWED');await assert.rejects(pool.query(await read(`docs/${stem}.rollback.sql`)),/MCP_MARKS_ROLLBACK_BLOCKED/);await pool.query('rollback');
  });
 }finally{await closePool(pool);await cluster.stop().catch(()=>{});}
});

// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// AI 연결로 저장한 노트의 서식(20270201000000_mcp_note_format, 설계 docs/design/mcp-claude-write.md 20절).
// 입구(mcp-read createHandler)를 진짜 DB 함수에 이어, 읽기 → 숫자 하나 고치기 → 저장된 행까지 한 번에 본다. 넣은 기록 지킴이 트리거와 본문 모양 검사도 저장소 원문.
// 지킬 것: 승인형 workflow 흐름, 표·굵게·색·사진·넣은 기록 그대로, 서식 없이 부르면 옛 동작(봇), 판·잠금·남의 것 거절, 되돌리기, 틀린 문서 거절, 짝 rollback.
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
import {fixture,OWNER,STRANGER,WS_A,WS_B,ORG_A} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
import {createHandler} from '../../supabase/functions/mcp-read/core.mjs';
import {CLAUDE,BOT,SESSION,SESSION_B,F,prereq,seed,last,cut,CATALOG} from './mcp-life-db-base.mjs';
const version='20270201000000',name='mcp_note_format',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];
const fn=async(file,from)=>{const s=await read('supabase/migrations/'+file),i=s.indexOf(from),j=s.indexOf('\n$$;',i);assert.ok(i>=0&&j>i,from);return s.slice(i,j+4);};
const trigger=file=>cut(file,'create trigger app_note_embed_keep',';');
const extra=async()=>`
  alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check;
  ${cut('20270131006000_mcp_meal_edit.sql','alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check',';')}
  ${last('private.app_mcp_write_ext_tools','()',version)} ${last('private.app_mcp_write_ext','(text, jsonb)',version)}
  ${last('public.app_mcp_write','(text, jsonb)',version)} ${last('private.app_mcp_write_gate','(text)',version)} ${last('public.app_mcp_write_undo','(uuid)',version)}
  alter table public.app_suborganizations add column if not exists deleted_at timestamptz;
  update public.app_suborganizations set name='가상지부' where id='${ORG_A}';
  create table public.app_suborganization_updates(id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.app_suborganizations(id), raw_text text not null, doc jsonb,
    one_line text, occurred_at timestamptz not null default now(), created_at timestamptz not null default now(), created_by uuid, updated_at timestamptz);
  alter table public.app_suborganization_updates enable row level security;
  create policy u_owner on public.app_suborganization_updates for all to authenticated using (exists (select 1 from public.app_suborganizations o where o.id = organization_id and private.app_is_workspace_owner(o.workspace_id)))
    with check (exists (select 1 from public.app_suborganizations o where o.id = organization_id and private.app_is_workspace_owner(o.workspace_id)));
  grant select, insert, update on public.app_suborganization_updates to authenticated;
  alter table public.app_notes add column record_kind text;
  alter table public.app_notes add constraint app_notes_doc_check check (doc is null or (jsonb_typeof(doc) = 'object' and doc ->> 'v' = 'ed1' and jsonb_typeof(doc #> '{doc,content}') = 'array' and octet_length(doc::text) <= 1048576));
  ${await fn('20261223182000_note_embed_keep.sql','create function private.app_note_embed_keep()')} ${trigger('20261223182000_note_embed_keep.sql')}
  ${await fn('20261227040000_note_embed_keep_text.sql','create function private.app_note_embed_keep_text()')} ${trigger('20261227040000_note_embed_keep_text.sql')}`;
const p=(text,marks,attrs={})=>({type:'paragraph',attrs:{style:'body2',...attrs},content:[{type:'text',text,...(marks?{marks}:{})}]});
const cell=(type,...content)=>({type,attrs:{colspan:1,rowspan:1,colwidth:[140]},content});
const B={type:'strong'},RED={type:'color',attrs:{color:'red'}},EMBED={type:'record_embed',attrs:{kind:'note',id:F(35)}};
const DOC={v:'ed1',g:2,doc:{type:'doc',content:[{type:'heading',attrs:{level:2},content:[{type:'text',text:'가상 예산'}]},p('합계(원)',[B],{align:'center'}),
  {type:'table',attrs:{wide:true},content:[{type:'table_row',content:[cell('table_header',p('항목')),cell('table_header',p('금액'))]},{type:'table_row',content:[cell('table_cell',p('인쇄',[B])),cell('table_cell',p('12,000',[RED],{align:'right'}))]}]},
  {type:'image',attrs:{src:'drive:photo1',alt:'가상 사진',width:320}},EMBED,p('끝 2*3*4',[{type:'highlight',attrs:{color:'yellow'}}])]}};

test('mcp note format db: read as markdown, change one number, keep the rest; letters-only callers, guards, undo, rollback',{timeout:300000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mcp-format-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(prereq);await pool.query(await extra());await pool.query(seed);
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const run=(mode,id)=>runMigrationPlan(prepareMigration({mode,version,runId:id,root}),query,{saveSnapshot:async()=>{}});
  const catalog=async()=>(await pool.query(CATALOG)).rows;
  let locks='';
  async function as(claims,sql,params=[]){const c=await pool.connect();try{await c.query('begin');
   await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true), set_config('test.note_locks',$3,true)",[claims.sub,JSON.stringify(claims),locks]);
   await c.query('set local role authenticated');const r=await c.query(sql,params);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
  const key=(client=CLAUDE,sub=OWNER)=>({sub,role:'authenticated',client_id:client,session_id:sub===STRANGER?SESSION_B:SESSION});
  const age=()=>pool.query("update public.app_mcp_write_log set called_at=called_at-interval '2 days'");
  const raw=async(tool,args,claims=key())=>{await age();return (await as(claims,'select public.app_mcp_write($1,$2::jsonb) as r',[tool,JSON.stringify(args)]))[0].r;};
  const one=async(sql,a=[])=>(await pool.query(sql,a)).rows[0];
  const refuse=(q,msg)=>assert.rejects(q,e=>{assert.equal(e.message,msg);return true;});
  // 입구: fetch를 DB 함수 호출로. 열쇠 글자에 든 사람으로 부른다.
  const env={supabaseUrl:'https://example.supabase.co',anonKey:'public-anon',resourceUrl:'https://example.supabase.co/functions/v1/mcp-read'};
  const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const tool=async(name,args,claims=key())=>{await age();const token=`${b64({alg:'none'})}.${b64(claims)}.signature-part-xx`,json=(s,b)=>new Response(JSON.stringify(b),{status:s});
   const handle=createHandler({env,fetchImpl:async(url,init={})=>{if(url.endsWith('/oauth/userinfo'))return json(200,{sub:claims.sub});const a=JSON.parse(init.body);
     try{return json(200,(await as(claims,'select public.app_mcp_write($1,$2::jsonb) as r',[a.p_tool,JSON.stringify(a.p_args)]))[0].r);}catch(e){return json(400,{message:e.message});}}});
   const res=await (await handle(new Request(env.resourceUrl,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}))).json();
   assert.ok(res.result,JSON.stringify(res));return res.result.isError?{error:res.result.content[0].text}:res.result.structuredContent;};
  const put=async(doc,raw_text='글자',x={})=>(await one('insert into public.app_notes(workspace_id,kind,title,raw_text,doc,metadata) values ($1,$2,$3,$4,$5,$6) returning id',[x.ws||WS_A,x.kind||'note',x.kind==='basket'?null:'가상 노트',raw_text,doc&&JSON.stringify(doc),JSON.stringify(x.meta||{markdown:false})])).id;
  const row=id=>one('select * from public.app_notes where id=$1',[id]);
  const swap=(doc,a,b)=>JSON.parse(JSON.stringify(doc).replace(a,b));
  const start=await catalog();

  await t.test('pairs pass; old function refuses a doc; dry-run changes nothing; apply once',async()=>{
   await refuse(raw('web2_note_create',{title:'x',body:'y',doc:DOC}),'BAD_INPUT');
   assert.deepEqual((await readOnly(await read(`docs/${stem}.precheck.sql`))).filter(r=>r.value==='아니오'),[]);await readOnly(await read(`docs/${stem}.snapshot.sql`));
   const dry=await run('dry-run','9901');assert.equal(dry.ok,true,dry.summary);assert.deepEqual(await catalog(),start);
   const ap=await run('apply','9902');assert.equal(ap.ok,true,ap.summary);assert.equal((await run('apply','9903')).ok,false);
   assert.deepEqual((await readOnly(await read(`docs/${stem}.postcheck.sql`))).filter(r=>r.value==='아니오'),[]);
  });

  await t.test('note: one number changed over the connection keeps table, bold, colour, widths, photo and embed; undo brings the old doc back',async()=>{
   const id=await put(DOC),got=(await tool('record_get',{kind:'note',id})).records[0];
   assert.equal(got.format,'markdown');assert.equal('source' in got,false);assert.match(got.body.text,/\| \*\*인쇄\*\* \| 12,000 \|/);assert.match(got.body.text,/^\*\*합계\(원\)\*\*$/m);
   const same=await tool('note_edit',{note_id:id,base_version:got.version,body:got.body.text});assert.deepEqual((await row(id)).doc,DOC);
   const done=await tool('note_edit',{note_id:id,base_version:same.result.version,body:got.body.text.replace('12,000','13,500')});
   assert.deepEqual([done.result.ok,done.result.saved_as,done.result.looks_dropped],[true,'format',undefined]);
   const now=await row(id);assert.deepEqual(now.doc,swap(DOC,'12,000','13,500'));assert.match(now.raw_text,/인쇄 \| 13,500/);assert.doesNotMatch(now.raw_text,/\*\*|\|---/);
   const log=await one("select * from public.app_mcp_write_log where target_id=$1 and action='edit' order by called_at desc limit 1",[id]);assert.doesNotMatch(JSON.stringify(log),/13,500/);
   await as({sub:OWNER,role:'authenticated',session_id:SESSION},'select public.app_mcp_write_undo($1)',[log.id]);assert.deepEqual((await row(id)).doc,DOC);
  });

  await t.test('stale version, lost photo, locked folder and another workspace save nothing',async()=>{
   const id=await put(DOC),before=await row(id),got=(await tool('record_get',{kind:'note',id})).records[0],body=got.body.text;
   assert.match((await tool('note_edit',{note_id:id,base_version:'2026-01-01T00:00:00Z',body})).error,/^CHANGED/);
   assert.match((await tool('note_edit',{note_id:id,base_version:got.version,body:body.replace(/^!\[.*$/m,'')})).error,/^LOST: 저장하지 않았습니다.*가상 사진/);
   assert.match((await tool('note_edit',{note_id:id,base_version:got.version,body},key(CLAUDE,STRANGER))).error,/^NOT_FOUND/);
   assert.deepEqual(await row(id),before);
   const cut=await tool('note_edit',{note_id:id,base_version:got.version,body:body.replace(/^!\[.*$/m,'').replace(/^\[\[넣은 기록.*$/m,''),remove_blocks:true});
   assert.equal(cut.result.ok,true);assert.doesNotMatch(JSON.stringify((await row(id)).doc),/photo1|record_embed/); // 아는 판(g 2)의 저장이라 지킴이가 되붙이지 않는다
   const shut=await put(DOC,'글자',{meta:{folder_id:F(20)}});locks=JSON.stringify({covered:[F(20)]});
   assert.match((await tool('record_get',{kind:'note',id:shut})).error,/^LOCKED/);assert.match((await tool('note_edit',{note_id:shut,base_version:got.version,body})).error,/^LOCKED/);locks='';
   assert.deepEqual((await row(shut)).doc,DOC);
  });

  await t.test('new note, update and organization record: marked text is saved as format, plain text as letters',async()=>{
   const body='| 항목 | 금액 |\n|---|--:|\n| **가** | 1,000 |';
   const note=await tool('note_create',{title:'새 노트',body});assert.equal(note.result.saved_as,'format');assert.equal((await row(note.result.id)).doc.doc.content[0].type,'table');
   const up=await tool('update_create',{body});assert.equal((await row(up.result.id)).doc.doc.content[0].type,'table');assert.equal((await row(up.result.id)).raw_text,'항목 | 금액\n가 | 1,000');
   const flat=await tool('update_create',{body:'보통 글 2*3*4\n- 줄'});assert.equal(flat.result.saved_as,'letters');assert.deepEqual([(await row(flat.result.id)).doc,(await row(flat.result.id)).raw_text],[null,'보통 글 2*3*4\n- 줄']);
   const org=await tool('org_record_add',{organization:'가상지부',text:body}),orow=()=>one('select * from public.app_suborganization_updates where id=$1',[org.result.id]);
   assert.equal((await orow()).doc.doc.content[0].type,'table');
   const got=(await tool('record_get',{kind:'org_record',id:org.result.id})).records[0];assert.equal(got.format,'markdown');
   const was=(await orow()).doc;assert.equal((await tool('org_record_edit',{record_id:org.result.id,base_version:got.version,text:got.text.text.replace('1,000','2,000')})).result.ok,true);
   assert.deepEqual((await orow()).doc,swap(was,'1,000','2,000'));
   const u=(await tool('record_get',{kind:'update',id:up.result.id})).records[0];assert.equal((await tool('update_edit',{item_id:up.result.id,base_version:u.version,body:u.body.text.replace('가','나')})).result.saved_as,'format');
   assert.match((await row(up.result.id)).raw_text,/나 \| 1,000/);
  });

  await t.test('without a doc the function does what it did (telegram bot); a wrong doc is refused; source only when asked',async()=>{
   const id=await put(null,'첫 줄'),v=(await raw('web2_record_get',{kind:'note',id},key(BOT))).records[0];assert.equal('source' in v,false);
   const r=(await raw('web2_note_edit',{note_id:id,base_version:v.version,body:'첫 줄\n**붙임**'},key(BOT))).result;assert.equal(r.ok,true);assert.deepEqual([(await row(id)).doc,(await row(id)).raw_text],[null,'첫 줄\n**붙임**']);
   const b=(await raw('web2_note_create',{title:'봇 노트',body:'글'},key(BOT))).result;assert.equal((await row(b.id)).doc,null);
   const ok={title:'x',body:'y',doc:DOC};
   for(const bad of [{...ok,doc:[]},{...ok,doc:{v:'ed2',doc:DOC.doc}},{...ok,doc:{...DOC,extra:1}},{...ok,doc:{v:'ed1',doc:{type:'doc',content:{}}}},{title:'x',doc:DOC},{...ok,doc:null},{...ok,remove_blocks:true}])await refuse(raw('web2_note_create',bad),'BAD_INPUT');
   const big={v:'ed1',doc:{type:'doc',content:[p('가'.repeat(360000))]}};await refuse(raw('web2_note_create',{...ok,doc:big}),'BAD_INPUT');
   for(const args of [{kind:'note',id,doc:'yes'},{kind:'work',day:'2026-01-01',doc:true}])await refuse(raw('web2_record_get',args),'BAD_INPUT');
   await refuse(raw('web2_business_record_edit',{record_id:F(1),base_version:'2026-01-01T00:00:00Z',body:'x',doc:DOC}),'BAD_INPUT');
   const c=(await raw('web2_record_get',{kind:'note',id,doc:true})).records[0].source;assert.deepEqual(c,{doc:null,raw_text:'첫 줄\n**붙임**',markdown:false});
   const other=await put(DOC,'남의 글',{ws:WS_B});await refuse(raw('web2_record_get',{kind:'note',id:other,doc:true}),'NOT_FOUND');
  });

  await t.test('rollback returns the exact catalog',async()=>{
   await pool.query(await read(`docs/${stem}.rollback.sql`));assert.deepEqual(await catalog(),start);
  });
 }finally{if(pool)await closePool(pool).catch(()=>{});await cluster.stop().catch(()=>{});}
});

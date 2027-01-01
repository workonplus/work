import test from 'node:test';
import {withAiMonth, AI_MONTH_UNDER} from './helpers/ai-month-fake.mjs';
import assert from 'node:assert/strict';

// NOTE-탐색기 ③: the real ai-assist handler, kind=note_title, with a synthetic Supabase (Auth + PostgREST with owner RLS) and a mocked
// OpenAI. No network, no real key, synthetic text only. The screen sends one note id; the server reads the note with the caller's token,
// makes a short title once (never over a title the owner wrote, never for archived notes; password- or key-looking parts are masked before sending), stores it only in
// metadata.ai_title of that row (title column untouched) and counts the call in the monthly AI usage.
const {createAiAssistHandler,DAILY_LIMITS}=await import('../../supabase/functions/ai-assist/handler.ts');
const nt=await import('../../supabase/functions/ai-assist/note-title.ts');

const SB='https://synthetic.supabase.test',FN=`${SB}/functions/v1/ai-assist`;
const WS='a0000000-0000-4000-8000-000000000001',OTHER_WS='a0000000-0000-4000-8000-000000000002';
const OWNER='b0000000-0000-4000-8000-000000000001',STRANGER='b0000000-0000-4000-8000-000000000002';
const id=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const NOW=Date.parse('2026-10-28T03:00:00Z'),AT='2026-10-28T01:00:00.000Z';
const respond=(body,status=200)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const answer=title=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({title})}]}],usage:{input_tokens:400,output_tokens:20}});
const note=(n,extra={})=>({id:id(n),workspace_id:WS,kind:'note',title:'임단투 교섭 준비 메모 정리',raw_text:'임단투 교섭 준비 메모 정리\n3차 교섭 일정과 요구안 초안, 위원 구성 연락처 010-1234-5678',updated_at:AT,metadata:{folder_id:'f1',folder:'회의'},archived_at:null,ai_export_allowed:true,...extra});

function harness({onPatch=null,openai=null,usage=[],notes=null,aiMonth=AI_MONTH_UNDER}={}){
  const calls={openai:[],rest:[],logs:[]};
  const db={
    app_workspace_members:[{workspace_id:WS,user_id:OWNER,role:'owner'},{workspace_id:OTHER_WS,user_id:STRANGER,role:'owner'}],
    app_notes:notes||[note(1)],
    app_ai_daily_usage:structuredClone(usage),
  };
  const users={'owner-token':OWNER,'stranger-token':STRANGER},wsOwner={[WS]:OWNER,[OTHER_WS]:STRANGER};
  const visible=(table,row,uid)=>table==='app_workspace_members'?row.user_id===uid:wsOwner[row.workspace_id]===uid;
  const cell=(row,k)=>k.includes('->>')?(row[k.split('->>')[0]]||{})[k.split('->>')[1]]:row[k];
  const cmp=(v,op,val)=>op==='eq'?String(v)===val:op==='gte'?v!=null&&String(v)>=val:op==='lt'?v!=null&&String(v)<val:op==='is'?(val==='null'?v==null:String(v)===val):(()=>{throw new Error('op '+op)})();
  const jsonb=v=>v&&typeof v==='object'?(Array.isArray(v)?v.map(jsonb):Object.fromEntries(Object.keys(v).sort().map(k=>[k,jsonb(v[k])]))):v; // jsonb 비교: 열쇠 순서와 상관없음
  const matches=(row,url)=>{for(const [k,v] of url.searchParams){if(['select','limit','order','on_conflict'].includes(k))continue;const i=v.indexOf('.');if(k==='metadata'&&v.startsWith('eq.')){if(JSON.stringify(jsonb(row.metadata))!==JSON.stringify(jsonb(JSON.parse(v.slice(3)))))return false;continue;}if(!cmp(cell(row,k),v.slice(0,i),v.slice(i+1)))return false;}return true;};
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input)),method=init.method||'GET',headers=new Headers(init.headers);
    if(url.origin==='https://api.openai.com'){calls.openai.push(JSON.parse(init.body));return openai?openai(calls.openai.at(-1)):respond(answer('임단투 3차 교섭 준비'));}
    assert.equal(url.origin,SB,'unexpected outbound host');
    const uid=users[(headers.get('Authorization')||'').replace(/^Bearer /,'')];
    if(url.pathname==='/auth/v1/user')return uid?respond({id:uid}):respond({msg:'bad'},401);
    assert.ok(uid,'REST only with the caller token');
    const table=url.pathname.replace('/rest/v1/','');calls.rest.push({table,method,query:decodeURIComponent(url.search),body:init.body?JSON.parse(init.body):null});
    const rows=db[table];assert.ok(rows,'unexpected table '+table);
    if(method==='GET')return respond(rows.filter(r=>visible(table,r,uid)&&matches(r,url)));
    if(method==='POST'&&table==='app_ai_daily_usage'){const b=JSON.parse(init.body);const i=rows.findIndex(r=>r.user_id===b.user_id&&r.day===b.day);if(i>=0)rows[i]={...rows[i],...b};else rows.push(b);return respond('',201);}
    if(method==='PATCH'&&table==='app_notes'){onPatch?.();const b=JSON.parse(init.body);assert.deepEqual(Object.keys(b),['metadata'],'only metadata is written');const hit=rows.filter(r=>visible(table,r,uid)&&matches(r,url));hit.forEach(r=>Object.assign(r,b));return new Response(null,{status:204});}
    throw new Error('unexpected write '+method+' '+table);
  };
  const handler=createAiAssistHandler(withAiMonth({env:n=>({SUPABASE_URL:SB,SUPABASE_ANON_KEY:'synthetic-anon-key',WEB2_OPENAI_API_KEY:'synthetic-web2-openai-key'})[n],
    fetch:doFetch,now:()=>NOW,sleep:async()=>{},log:(code,detail)=>calls.logs.push({code,detail})},aiMonth));
  return {handler,calls,db};
}
const post=(handler,body,token='owner-token')=>handler(new Request(FN,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)}));

test('owner: one AI call, the short title stored only in metadata.ai_title (other metadata kept, title column untouched), usage counted',async()=>{
  const {handler,calls,db}=harness();
  const res=await post(handler,{kind:'note_title',id:id(1)});
  assert.equal(res.status,200);
  const got=await res.json();
  assert.deepEqual(got,{ok:true,kind:'note_title',id:id(1),title:'임단투 3차 교섭 준비'});
  assert.equal(calls.openai.length,1);
  const o=calls.openai[0];
  assert.equal(o.store,false);assert.equal(o.text.format.name,'note_title');assert.equal(o.text.format.strict,true);
  assert.ok(!o.input[1].content.includes('010-1234-5678'),'phone numbers are not sent');
  const n=db.app_notes[0];
  assert.equal(n.title,'임단투 교섭 준비 메모 정리');
  assert.deepEqual(n.metadata,{folder_id:'f1',folder:'회의',ai_title:'임단투 3차 교섭 준비',ai_title_at:new Date(NOW).toISOString()});
  const patch=calls.rest.find(c=>c.method==='PATCH');
  assert.match(patch.query,/updated_at=eq\.2026-10-28T01:00:00\.000Z/);assert.match(patch.query,/metadata->>ai_title=is\.null/);assert.match(patch.query,/metadata=eq\.\{/);assert.match(patch.query,/kind=eq\.note/);
  assert.equal(db.app_ai_daily_usage[0].requests,1);assert.equal(db.app_ai_daily_usage[0].input_tokens,400);
  assert.ok(!/임단투|교섭/.test(JSON.stringify(calls.logs)),'no note text or title in logs');
  assert.equal(DAILY_LIMITS.note_title,60);
});

for(const [name,extra,reason] of [
  ['an own title (different from the first line)',{title:'내가 쓴 제목'},'own_title'],
  ['an AI title already made',{metadata:{ai_title:'이미 만든 제목'}},'done'],
  ['an archived note',{archived_at:AT},'not_allowed'],
  ['a very short note',{title:'',raw_text:'짧음'},'short'],
])test(`skipped without AI and without usage: ${name}`,async()=>{
  const {handler,calls,db}=harness({notes:[note(1,extra)]});
  const res=await post(handler,{kind:'note_title',id:id(1)});
  assert.equal(res.status,200);
  assert.deepEqual(await res.json(),{ok:true,kind:'note_title',id:id(1),skipped:reason});
  assert.equal(calls.openai.length,0);
  assert.ok(calls.rest.every(c=>c.method==='GET'),'nothing written');
  assert.equal(db.app_ai_daily_usage.length,0);
});

test('a note with ai_export_allowed=false gets a title like any own note (user decision 2026-12-12)',async()=>{
  const {handler,calls}=harness({notes:[note(1,{ai_export_allowed:false})]});
  const out=await (await post(handler,{kind:'note_title',id:id(1)})).json();
  assert.equal(out.skipped,undefined);assert.equal(calls.openai.length,1);
});

test('a note changed after it was read is not overwritten; another owner\'s note is not found; bad requests are refused',async()=>{
  const {handler,calls,db}=harness({openai:()=>{db.app_notes[0].updated_at='2026-10-28T02:00:00.000Z';return respond(answer('임단투 3차 교섭 준비'));}});
  const res=await post(handler,{kind:'note_title',id:id(1)});
  assert.deepEqual(await res.json(),{ok:true,kind:'note_title',id:id(1),skipped:'changed'});
  assert.equal(db.app_notes[0].metadata.ai_title,undefined);
  assert.equal(db.app_ai_daily_usage[0].requests,1,'the AI call still counts');
  const other=harness();
  const r2=await post(other.handler,{kind:'note_title',id:id(1)},'stranger-token');
  assert.equal(r2.status,404);assert.equal(other.calls.openai.length,0);
  for(const body of [{kind:'note_title'},{kind:'note_title',id:'not-a-uuid'},{kind:'note_title',id:id(1),title:'x'}]){
    const r=await post(other.handler,body);assert.equal(r.status,400);
  }
});

// 제목 없는 노트를 저장한 직후: 고정·즐겨찾기·폴더는 metadata만 바꾸고 updated_at은 그대로다. AI 답을 기다리는 사이 누른 것이 제목 쓰기에 덮이지 않는다.
test('pin, favorite and folder set while the AI is answering are kept when the title is written',async()=>{
  const press={pinned_at:'2026-10-28T02:59:58.000Z',favorite_at:'2026-10-28T02:59:59.000Z',folder_id:'f2',folder:'가상 폴더'};
  const {handler,calls,db}=harness({openai:()=>{Object.assign(db.app_notes[0],{metadata:{...db.app_notes[0].metadata,...press}});return respond(answer('임단투 3차 교섭 준비'));}});
  assert.equal((await (await post(handler,{kind:'note_title',id:id(1)})).json()).title,'임단투 3차 교섭 준비');
  assert.deepEqual(db.app_notes[0].metadata,{...press,ai_title:'임단투 3차 교섭 준비',ai_title_at:new Date(NOW).toISOString()});
  assert.equal(calls.openai.length,1);
});
test('a pin removed or set between the last read and the write is not undone: the write misses, is read again and written once more; it gives up after three',async()=>{
  const race=times=>{
    let left=times;
    const h=harness({onPatch:()=>{if(left-->0)h.db.app_notes[0].metadata={...h.db.app_notes[0].metadata,favorite_at:`2026-10-28T02:59:5${left}.000Z`};}});
    return h;
  };
  const once=race(1);
  assert.equal((await (await post(once.handler,{kind:'note_title',id:id(1)})).json()).title,'임단투 3차 교섭 준비');
  assert.equal(once.db.app_notes[0].metadata.favorite_at,'2026-10-28T02:59:50.000Z');
  assert.equal(once.calls.rest.filter(c=>c.method==='PATCH').length,2);assert.equal(once.calls.openai.length,1,'AI is asked once');
  const always=race(9);
  assert.equal((await (await post(always.handler,{kind:'note_title',id:id(1)})).json()).skipped,'changed');
  assert.equal(always.calls.rest.filter(c=>c.method==='PATCH').length,3);
  assert.equal(always.db.app_notes[0].metadata.ai_title,undefined);assert.equal(always.db.app_notes[0].metadata.favorite_at,'2026-10-28T02:59:56.000Z');
});

test('the monthly AI limit applies before any call',async()=>{
  const {handler,calls}=harness({usage:[{workspace_id:WS,user_id:OWNER,day:'2026-10-27',requests:1,input_tokens:9e9,output_tokens:9e9}]});
  const res=await post(handler,{kind:'note_title',id:id(1)});
  assert.equal(res.status,429);assert.equal((await res.json()).error,'monthly_limit');
  assert.equal(calls.openai.length,0);
});

test('AI answers are checked: multi-line, HTML, too long, phone or secret-looking titles are not stored',async()=>{
  for(const bad of ['가\n나','<b>제목</b>','가'.repeat(31),'연락 010-1234-5678','비밀번호: 가상']){
    assert.equal(nt.parseNoteTitle(JSON.stringify({title:bad})),null,bad);
  }
  assert.equal(nt.parseNoteTitle(JSON.stringify({title:' "Web2 노트 개편." '})),'Web2 노트 개편');
  assert.equal(nt.parseNoteTitle('not json'),null);
  assert.equal(nt.hasOwnTitle('# 가 제목'.replace('# ',''),'# 가 제목\n본문'),false,'a title filled from the first line is not an own title');
  assert.equal(nt.hasOwnTitle('',''),false);
  assert.equal(nt.hasOwnTitle('다른 제목','첫 줄\n본문'),true);
  assert.equal(nt.looksSecret('회의 메모 https://example.test/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),false);
  assert.equal(nt.looksSecret('일정 정리 3차 교섭'),false);
});

// NOTE-AI제외정리(11/10 결정 A): 비밀 모양 글이 든 노트도 AI 제목을 만든다. 비밀번호·키 글자는 AI 요청에 들어가지 않고 나머지 글은 들어간다.
// 옛 [AI에 보내지 않기] 표시(metadata.ai_off)는 읽지 않는다(지우지도 않음).
for(const [name,raw,secret] of [
  ['a password line',`와이파이 비밀번호: hunter2-가상\n공유기 설정 순서 KEEP_TEXT`,'hunter2'],
  ['a key-looking chunk',`서버 설정 메모 Zx9fK2mQ7pL4vR8tW1yB6nC3dE5gH0jA\n접속 순서 KEEP_TEXT`,'Zx9fK2mQ7pL4vR8tW1yB6nC3dE5gH0jA'],
])test(`NOTE-AI제외정리: ${name} — the title is made, the secret part is masked before it leaves the server`,async()=>{
  const {handler,calls,db}=harness({notes:[note(1,{title:'',raw_text:raw,metadata:{ai_off:true}})]});
  const res=await post(handler,{kind:'note_title',id:id(1)});
  assert.equal(res.status,200);
  assert.equal((await res.json()).title,'임단투 3차 교섭 준비');
  assert.equal(calls.openai.length,1);
  const sent=JSON.stringify(calls.openai[0].input);
  assert.ok(!sent.includes(secret),'비밀 글자는 AI로 가지 않음');
  assert.ok(sent.includes('KEEP_TEXT')&&sent.includes('[가림]'),'나머지 글은 보내고 그 부분만 가림');
  assert.equal(db.app_notes[0].raw_text,raw,'저장된 본문은 그대로');
  assert.equal(db.app_notes[0].metadata.ai_off,true,'옛 표시는 지우지 않음');
  assert.ok(!JSON.stringify(calls.logs).includes(secret),'기록에 글 없음');
});

// AI-사람별한도: 작업공간 이번 달 합계가 한도 이상이면 AI를 부르지 않고 429 ai_monthly_cap + 한 줄. 운영자(exempt)는 빠진다.
test('AI-사람별한도: over the monthly per-workspace cap → 429 ai_monthly_cap, no AI call, nothing written; operator exempt; server-decided workspace',async()=>{
  const seen=[];
  const over=(b)=>{seen.push(b);return {...AI_MONTH_UNDER,openai_input_tokens:20_000_000,openai_output_tokens:500_000};}; // 20M×140 + 0.5M×700 = 3,150원
  {
    const {handler,calls,db}=harness({aiMonth:over});
    const res=await post(handler,{kind:'note_title',id:id(1)});
    assert.equal(res.status,429);
    assert.deepEqual(await res.json(),{ok:false,error:'ai_monthly_cap',message:'이번 달 AI 사용 한도(3,000원)를 다 썼어요. 다음 달 1일에 다시 쓸 수 있어요.'});
    assert.equal(calls.openai.length,0);
    assert.equal(db.app_ai_daily_usage.length,0,'no usage row written');
    assert.equal(db.app_notes[0].metadata?.ai_title,undefined);
    assert.deepEqual(seen,[{p_workspace:WS}],'the workspace comes from the server, not the request; the front gate answer is reused (one read)');
  }
  {
    const {handler,calls}=harness({aiMonth:{...over({}),cap_krw:5000}});
    assert.equal((await post(handler,{kind:'note_title',id:id(1)})).status,200,'a higher cap set by SQL lets it run');
    assert.equal(calls.openai.length,1);
  }
  {
    const {handler,calls}=harness({aiMonth:{...over({}),exempt:true}});
    assert.equal((await post(handler,{kind:'note_title',id:id(1)})).status,200,'operator workspace is not capped');
    assert.equal(calls.openai.length,1);
  }
  {
    const {handler,calls}=harness({aiMonth:()=>new Response('{"code":"PGRST202"}',{status:404})});
    const res=await post(handler,{kind:'note_title',id:id(1)});
    assert.equal(res.status,503,'DB function missing → closed (이슈 #5071: a workspace with AI off must not open because the function is gone)');
    assert.equal((await res.json()).error,'usage_unavailable');assert.equal(calls.openai.length,0);
  }
  for(const bad of [()=>new Response('{}',{status:500}),()=>new Response('{"code":"42501"}',{status:403}),{month:'bad'},null]){
    const {handler,calls}=harness({aiMonth:bad});
    const res=await post(handler,{kind:'note_title',id:id(1)});
    assert.equal(res.status,503);assert.equal((await res.json()).error,'usage_unavailable');
    assert.equal(calls.openai.length,0,'unknown usage stays closed');
  }
});

test('AI-사람별한도: kind=ai_month gives only my own month line (no AI call, nothing written); extra keys refused',async()=>{
  const seen=[];
  const {handler,calls,db}=harness({aiMonth:b=>{seen.push(b);return {...AI_MONTH_UNDER,openai_input_tokens:10_000_000};}});
  const res=await post(handler,{kind:'ai_month'});
  assert.equal(res.status,200);
  assert.deepEqual(await res.json(),{ok:true,kind:'ai_month',month:'2026-11',used_krw:1400,cap_krw:3000,exempt:false,capped:false,ai_off:false});
  assert.deepEqual(seen,[{p_workspace:WS}]);
  assert.equal(calls.openai.length,0);assert.equal(db.app_ai_daily_usage.length,0);
  assert.equal((await post(handler,{kind:'ai_month',workspace_id:OTHER_WS})).status,400,'the screen cannot choose a workspace');
  const s=harness({aiMonth:b=>{seen.push(b);return AI_MONTH_UNDER;}});
  await post(s.handler,{kind:'ai_month'},'stranger-token');
  assert.deepEqual(seen.at(-1),{p_workspace:OTHER_WS},'the stranger reads only the stranger workspace');
});

// 이용자 기능 줄이기(이슈 #5071): DB가 한도 0원 + ai_off를 주면(이번 달 사용 0이어도) 지금 서버 코드가 첫 요청부터 거절한다. 0을 3,000원으로 읽지 않는다.
test('AI off (ai_off from the DB): 403 ai_off at the front gate, nothing read, no AI call, no usage written; the operator answer still works',async()=>{
  const off={...AI_MONTH_UNDER,cap_krw:0,ai_off:true};
  const {handler,calls,db}=harness({aiMonth:off});
  const res=await post(handler,{kind:'note_title',id:id(1)});
  assert.equal(res.status,403);assert.deepEqual(await res.json(),{ok:false,error:'ai_off',message:'이 계정에서는 AI 기능을 쓰지 않아요.'});
  assert.equal(calls.openai.length,0);assert.deepEqual(db.app_ai_daily_usage,[]);assert.equal(calls.rest.filter(c=>c.method!=='GET').length,0);
  assert.equal(calls.rest.filter(c=>/app_notes|app_ai_daily_usage/.test(c.path??c.table??JSON.stringify(c))).length,0,'the gate answers before any record is read');
  const month=await (await post(handler,{kind:'ai_month'})).json();
  assert.deepEqual([month.cap_krw,month.capped,month.exempt,month.ai_off],[0,true,false,true],'ai_month itself is not gated (the profile line reads it)');
  // 옛 DB 답(ai_off 칸 없음, 한도 0원)은 전처럼 429로 닫힌다.
  const old=harness({aiMonth:{...AI_MONTH_UNDER,cap_krw:0}});
  const r2=await post(old.handler,{kind:'note_title',id:id(1)});
  assert.equal(r2.status,429);assert.equal((await r2.json()).error,'ai_monthly_cap');assert.equal(old.calls.openai.length,0);
  const op=harness({aiMonth:{...AI_MONTH_UNDER,exempt:true,ai_off:false}});
  assert.equal((await post(op.handler,{kind:'note_title',id:id(1)})).status,200);assert.equal(op.calls.openai.length,1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';

// 요청 #5420: 업무 텔레그램 AI 요약을 끈다(docs/design/tg-ai-off.md). ?action=telegram은 앱 스크립트가 지금처럼 부르지만 소식·그날 요약·요청 정리를 만들지 않는다.
// 이 파일은 요약이 되살아나지 않는지와, 약속 뽑기 DB 함수가 없을 때(적용 전) 이름표·방 이름·뉴스방만 남기고 200인지를 본다. 약속 뽑기는 collector-feed-tg-promise.test.mjs.
// 지어낸 Supabase로 실제 handler를 돌린다. AI 열쇠가 있어도 바깥을 부르면 실패한다. 네트워크 없음. 이름·글은 지어낸 것이다.
const {createCollectorFeedHandler,SENDERS_FN,NEWS_ROOM_FN,ROOM_TOUCH_FN,PROMISE_SCOPE_FN,FAMILY_TABLE,DAILY_LIMITS}=await import('../../supabase/functions/collector-feed/handler.ts');
const SB='https://synthetic.supabase.test',WS='a0000000-0000-4000-8000-000000000001',SECRET='synthetic-collector-feed-secret-0123456789';
const NOW=Date.parse('2026-12-29T09:00:00Z'),TODAY='2026-12-29',RAW='가상원문표식';
const respond=(body,status=200)=>new Response(body===null?null:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
function harness({batches=0,touch=()=>respond({ok:true,changed:false})}={}){
  const seen=[],logs=[];
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input)),method=init.method||'GET';
    assert.equal(url.origin,SB,'바깥(AI 포함)을 부르지 않는다');
    const path=url.pathname.replace('/rest/v1/','');
    seen.push({key:`${method} ${path}`,body:init.body?JSON.parse(init.body):null});
    if(path==='rpc/app_operator_feature_workspace')return respond(WS);
    if(path===`rpc/${NEWS_ROOM_FN}`)return respond({ok:true,news:false});
    if(path===`rpc/${SENDERS_FN}`)return respond({ok:true,people:1,linked:1,conflicts:0});
    if(path===`rpc/${ROOM_TOUCH_FN}`)return touch();
    if(path===`rpc/${PROMISE_SCOPE_FN}`)return respond({code:'PGRST202'},404);
    if(path===FAMILY_TABLE&&method==='GET')return respond([]);
    if(path==='app_feed_days')return method==='GET'?respond(batches?[{workspace_id:WS,day:TODAY,source:'telegram',batch_count:batches}]:[]):respond(null,201);
    throw new Error('부르면 안 되는 곳: '+method+' '+path);
  };
  const handler=createCollectorFeedHandler({resolve:async()=>['93.184.216.34'],env:n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-role-key',COLLECTOR_FEED_SECRET:SECRET,WEB2_OPENAI_API_KEY:'synthetic-openai-key'})[n],
    fetch:doFetch,now:()=>NOW,sleep:async()=>{},log:(code,detail)=>logs.push(JSON.stringify({code,...(detail||{})}))});
  const send=body=>handler(new Request(`${SB}/functions/v1/collector-feed?action=telegram`,{method:'POST',headers:{'Content-Type':'application/json','x-collector-feed-secret':SECRET},body:JSON.stringify(body)}));
  return {send,seen,logs};
}
// 앱 스크립트(docs/ops/collector-feed.gs)가 지금 보내는 칸 모두.
const body=(o={})=>({day:TODAY,room_key:'-1001234',room_label:'가상 업무방',total:2,part:2,attempt:3,cont:true,chat_kind:'group',chat_username:'fakeroom',open_ref:'-1001234:1001',
  senders:[{label:'A',key:'0123456789abcdef',name:'가상 위원장'}],
  messages:[{ref:'1001',at:'2026-12-29T00:10:00Z',sender:'A',text:`금요일까지 자료 보내 주세요 https://news.example.com/a/1 ${RAW}`},{ref:'1002',at:'2026-12-29T00:12:00Z',sender:'A',text:'교섭은 다음 주로 미뤄졌습니다',reply_to:'1001'}],...o});

test('약속 함수가 아직 없으면: AI·소식·요약 없이 이름표·방 이름·뉴스방 판정만, 응답은 성공(앱 스크립트가 다시 보내거나 멈춤으로 알리지 않게)',async()=>{
  const h=harness(),r=await h.send(body());
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{ok:true,kept:0,personal:0,unsure:0,failed:0,duplicate:false,boxed:0});
  assert.deepEqual(h.seen.map(x=>x.key),['POST rpc/app_operator_feature_workspace',`GET ${FAMILY_TABLE}`,'GET app_feed_days','GET app_feed_days','POST app_feed_days',`POST rpc/${SENDERS_FN}`,`POST rpc/${ROOM_TOUCH_FN}`,`POST rpc/${NEWS_ROOM_FN}`,`POST rpc/${PROMISE_SCOPE_FN}`]);
  assert.deepEqual(h.seen.find(x=>x.key===`POST rpc/${ROOM_TOUCH_FN}`).body,{p_workspace:WS,p_room_key:'-1001234',p_room_label:'가상 업무방',p_chat_kind:'group',p_chat_username:'fakeroom'});
  const sent=JSON.stringify(h.seen.map(x=>x.body));
  assert.ok(!sent.includes(RAW)&&!sent.includes('미뤄졌습니다'),'메시지 글은 어디에도 넘기지 않는다');
  assert.ok(!h.logs.join('\n').includes(RAW)&&!h.logs.join('\n').includes('가상 업무방'));
  const day=h.seen.find(x=>x.key==='POST app_feed_days').body;
  assert.equal(day.batch_count,1);assert.ok(!day.ai_requests&&!day.kept_count,'AI 사용량·소식 수를 세지 않는다');
});

test('방 표 함수가 실패해도(새 방이 수집함보다 먼저 옴 등) 요청은 성공하고 뉴스방 판정까지 간다 · 틀린 방 아이디는 그 칸만 버린다',async()=>{
  const h=harness({touch:()=>respond({code:'P0002',message:'TGDG_NO_ROOM'},404)}),r=await h.send(body({chat_username:'x'}));
  assert.equal(r.status,200);
  assert.ok(h.seen.some(x=>x.key===`POST rpc/${NEWS_ROOM_FN}`));
  assert.equal(h.seen.find(x=>x.key===`POST rpc/${ROOM_TOUCH_FN}`).body.p_chat_username,null);
  assert.ok(h.logs.some(l=>l.includes('telegram_room_touch_failed')));
});

test('글 없는 묶음도 성공, 하루 묶음 상한은 그대로 429',async()=>{
  assert.equal((await harness().send(body({messages:[],senders:[]}))).status,200);
  assert.equal((await harness({batches:DAILY_LIMITS.telegram}).send(body())).status,429);
});

test('소스: 요약·요청 정리 지시문과 그 DB 함수·소식 표 쓰기가 없다. AI 호출은 약속 뽑기와 가족 잊지 말기 둘',async()=>{
  const dir=new URL('../../supabase/functions/collector-feed/',import.meta.url);
  assert.equal(existsSync(new URL('replied.ts',dir)),false);
  const code=readFileSync(new URL('handler.ts',dir),'utf8').replace(/^\s*\/\/.*$/gm,'');
  assert.doesNotMatch(code,/app_feed_room_day|app_todo_|source: "telegram"/);
  assert.equal([...code.matchAll(/await callOpenAi\(/g)].length,2);
  const {TELEGRAM_INSTRUCTIONS,TELEGRAM_SCHEMA,TELEGRAM_SCHEMA_BARGAIN}=await import('../../supabase/functions/collector-feed/telegram.ts');
  assert.deepEqual(Object.keys(TELEGRAM_SCHEMA_BARGAIN.properties),['promises','kept_promises','bargain_dates']);
  assert.doesNotMatch(JSON.stringify(TELEGRAM_SCHEMA_BARGAIN),/summary|headline|title|ask/,'요약·제목·요청 칸이 없다');
  assert.match(TELEGRAM_INSTRUCTIONS,/요약하거나 설명하는 글은 쓰지 않는다/);
  assert.ok(TELEGRAM_SCHEMA.additionalProperties===false);
});

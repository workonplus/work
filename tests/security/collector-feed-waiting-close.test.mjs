import test from 'node:test';
import assert from 'node:assert/strict';

// FORGETWORK ①-b2(요청 4411, 설계 docs/design/forget-work-repurpose.md 2-2절): '기다리는 것' 저절로 닫힘.
// 같은 수집 AI 호출에 '상대가 전에 약속한 것'(w1…)을 재료로 붙이고, AI가 '이번 메시지에서 해 줬다'고 한 줄만 '받음(저절로)'으로 옮긴다. 추가 AI 호출 0.
// 지어낸 Supabase·OpenAI로 실제 handler를 돌린다. 네트워크 없음. 이름·글은 지어낸 것이다.
const {createCollectorFeedHandler,NAMES_FN,ROOM_DAY_CONTEXT_FN,WAITING_TABLE}=await import('../../supabase/functions/collector-feed/handler.ts');
const {parseTelegram,telegramMaterial,TELEGRAM_INSTRUCTIONS,TELEGRAM_SCHEMA}=await import('../../supabase/functions/collector-feed/telegram.ts');

const SB='https://synthetic.supabase.test',FN=`${SB}/functions/v1/collector-feed`;
const WS='a0000000-0000-4000-8000-000000000001',NOW=Date.parse('2026-10-24T03:00:00Z'),TODAY='2026-10-24';
const SECRET='synthetic-collector-feed-secret-0123456789',SERVICE='synthetic-service-role-key';
const KEY_A='a0b1c2d3e4f5a6b7c8d9',KEY_B='b0b1c2d3e4f5a6b7c8d9';
const ID1='11111111-1111-4111-8111-111111111111',ID2='22222222-2222-4222-8222-222222222222';
const respond=(body,status=200)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const NO_ASK={ask:false,to:'me',request:'',quote:'',due:''};
const NO_PROMISE={promise:false,what:'',quote:'',due:''};
const item=()=>({title:'자료 받음',summary:'가상 위원장이 자료를 보냄.',refs:['m1'],organization:'',project:'',ask_me:NO_ASK,promise_to_me:NO_PROMISE});
const aiOk=(kept,aiBody)=>respond({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({day:{headline:'',lines:[]},items:[item()],kept_promises:kept})}]}],usage:{input_tokens:100,output_tokens:50}});

function harness({kept=['w1'],open=[{id:ID1,who_key:KEY_A,what:'요구안 초안 보내 주기',due_day:'2026-10-23'},{id:ID2,who_key:KEY_A,what:'회의록 정리',due_day:null}],patchFail=false}={}){
  const calls={ai:[],read:[],patch:[],logs:[]};
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input)),method=init.method||'GET';
    if(url.origin==='https://api.openai.com'){calls.ai.push(JSON.parse(init.body));return aiOk(kept);}
    assert.equal(url.origin,SB);
    const path=url.pathname.replace('/rest/v1/','');
    if(path==='rpc/app_operator_feature_workspace')return respond(JSON.stringify(WS));
    if(path.startsWith('rpc/')){const fn=path.slice(4);if(fn===NAMES_FN)return respond([{label:'A',name:'가상 위원장'},{label:'B',name:'나',is_self:true}]);if(fn===ROOM_DAY_CONTEXT_FN)return respond([]);return respond({code:'PGRST202'},404);}
    if(path==='app_workspaces')return respond([{id:WS}]);
    if(path==='app_suborganizations'||path==='app_spaces')return respond([]);
    if(path==='app_feed_items'){if(method==='GET')return respond([]);return new Response(null,{status:201});}
    if(path==='app_feed_days'){if(method==='GET')return respond([]);return new Response(null,{status:201});}
    if(path===WAITING_TABLE){
      if(method==='GET'){calls.read.push(url.search);return respond(open);}
      if(method==='PATCH'){if(patchFail)return respond({code:'XX'},500);calls.patch.push({q:url.search,body:JSON.parse(init.body)});return respond([{id:ID1}]);}
      return respond([],201);
    }
    throw new Error('unexpected '+method+' '+path);
  };
  const handler=createCollectorFeedHandler({resolve: async () => ['93.184.216.34'], 
    env:n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:SERVICE,COLLECTOR_FEED_SECRET:SECRET,WEB2_OPENAI_API_KEY:'synthetic-openai-key'})[n],
    fetch:doFetch,now:()=>NOW,sleep:async()=>{},log:(code,detail)=>calls.logs.push(JSON.stringify({code,...(detail||{})})),
  });
  const send=(o={})=>handler(new Request(`${FN}?action=telegram`,{method:'POST',headers:{'Content-Type':'application/json','x-collector-feed-secret':SECRET},body:JSON.stringify({day:TODAY,room_key:'-1001234',room_label:'가상 방',total:2,
    senders:[{label:'A',key:KEY_A},{label:'B',key:KEY_B,self:true}],chat_kind:'user',messages:[
    {ref:'1001',at:'2026-10-24T00:10:00Z',sender:'A',text:'요구안 초안 보냈습니다'},
    {ref:'1002',at:'2026-10-24T00:12:00Z',sender:'B',text:'네 받았습니다'}],...o})}));
  return {send,calls};
}

test('답 형식: kept_promises 필수 배열, 지시문에 \'해 줬다고 분명할 때만\'', ()=>{
  assert.ok(TELEGRAM_SCHEMA.required.includes('kept_promises'));
  assert.equal(TELEGRAM_SCHEMA.properties.kept_promises.type,'array');
  assert.match(TELEGRAM_INSTRUCTIONS,/상대가 전에 약속한 것/);
  assert.match(TELEGRAM_INSTRUCTIONS,/다시 하는 약속·불분명한 것은 넣지 않는다/);
});

test('재료: 열려 있는 약속이 w1… 줄로 붙고 없으면 줄이 없다', ()=>{
  const msgs=[{ref:'1',at:Date.parse('2026-10-24T00:10:00Z'),sender:'A',text:'보냈습니다',reply_to:null,forwarded:false}];
  const withOpen=telegramMaterial(TODAY,'가상 방',msgs,[],[],false,new Map([['A','가상 위원장']]),[],new Set(),'user',[],[{ref:'w1',sender:'A',what:'요구안 초안 보내 주기',due:'2026-10-23'}]);
  assert.match(withOpen,/상대가 전에 약속한 것:\n- w1 가상 위원장: 요구안 초안 보내 주기 \(기한 2026-10-23\)/);
  assert.doesNotMatch(telegramMaterial(TODAY,'가상 방',msgs,[],[]),/상대가 전에 약속한 것/);
});

test('parseTelegram: 재료로 준 w참조만 인정, 모르는 것·중복·열린 약속 없음은 버린다', ()=>{
  const body=k=>JSON.stringify({day:{headline:'',lines:[]},items:[item()],kept_promises:k});
  assert.deepEqual(parseTelegram(body(['w2','w1','w2','w9','x1',3]),2,[],[],()=>false,2).kept,[1,0]);
  assert.deepEqual(parseTelegram(body(['w1']),2,[],[],()=>false,0).kept,[]);
  assert.deepEqual(parseTelegram(JSON.stringify({day:{headline:'',lines:[]},items:[item()]}),2,[],[],()=>false,2).kept,[]);
});

test('AI가 왔다고 한 줄만 받음(저절로)로: 같은 상대 열쇠·기다리는 줄만 읽고 AI는 한 번', async ()=>{
  const {send,calls}=harness();
  const r=await send();
  assert.equal(r.status,200);
  assert.equal(calls.ai.length,1);
  assert.match(calls.read[0],/who_key=in\.\(a0b1c2d3e4f5a6b7c8d9\)/); // 나(B)의 열쇠는 읽지 않는다
  assert.match(calls.read[0],/status=eq\.waiting/);
  assert.match(calls.ai[0].input[1].content,/- w1 가상 위원장: 요구안 초안 보내 주기/);
  assert.equal(calls.patch.length,1);
  assert.match(calls.patch[0].q,new RegExp(`id=in\\.\\(${ID1}\\)`));
  assert.match(calls.patch[0].q,/status=eq\.waiting/);
  assert.equal(calls.patch[0].body.status,'received');
  assert.equal(calls.patch[0].body.auto_closed,true);
  assert.ok(calls.patch[0].body.decided_at);
  assert.deepEqual(Object.keys(calls.patch[0].body).sort(),['auto_closed','decided_at','status','updated_at']);
  assert.ok(calls.logs.some(l=>l.includes('telegram_waiting_auto_closed')));
});

test('AI가 아무것도 안 고르면 고치지 않는다, 쓰기 실패해도 소식 저장은 성공', async ()=>{
  const none=harness({kept:[]});
  assert.equal((await none.send()).status,200);
  assert.equal(none.calls.patch.length,0);
  const fail=harness({patchFail:true});
  assert.equal((await fail.send()).status,200);
  assert.ok(fail.calls.logs.some(l=>l.includes('telegram_waiting_auto_close_failed')));
});

test('열쇠가 없거나 상대 메시지가 없으면 기다리는 것을 읽지 않는다(재료 0)', async ()=>{
  const noKey=harness();
  await noKey.send({senders:[{label:'A'},{label:'B',key:KEY_B,self:true}]});
  assert.equal(noKey.calls.read.length,0);
  assert.doesNotMatch(noKey.calls.ai[0].input[1].content,/상대가 전에 약속한 것/);
  const onlyMe=harness();
  await onlyMe.send({messages:[{ref:'1002',at:'2026-10-24T00:12:00Z',sender:'B',text:'확인 부탁드립니다'}],total:1});
  assert.equal(onlyMe.calls.read.length,0);
});

test('받은 줄 목록의 id가 UUID 모양이 아니면 재료에서 뺀다(주소에 넣지 않는다)', async ()=>{
  const {send,calls}=harness({open:[{id:'1) or (1=1',who_key:KEY_A,what:'가짜',due_day:null}],kept:['w1']});
  await send();
  assert.equal(calls.patch.length,0);
});

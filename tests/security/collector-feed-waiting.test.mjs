import test from 'node:test';
import assert from 'node:assert/strict';

// FORGETWORK ①-b(요청 4411, 설계 docs/design/forget-work-repurpose.md 2절): 텔레그램 소식을 고르는 같은 AI 호출의 promise_to_me 칸 —
// 상대가 '나'에게 한 약속을 '기다리는 것'(app_waiting_items) 한 줄로 넣는다. 추가 AI 호출 없음. 원문·이름표 번호 원문은 넣지 않는다.
// 지어낸 Supabase·OpenAI로 실제 handler를 돌린다. 네트워크 없음. 이름·글은 지어낸 것이다.
const {createCollectorFeedHandler,NAMES_FN,ROOM_DAY_CONTEXT_FN,WAITING_TABLE,WAITING_SAVE_FN}=await import('../../supabase/functions/collector-feed/handler.ts');
const {parseTelegram,TELEGRAM_INSTRUCTIONS,TELEGRAM_SCHEMA}=await import('../../supabase/functions/collector-feed/telegram.ts');

const SB='https://synthetic.supabase.test',FN=`${SB}/functions/v1/collector-feed`;
const WS='a0000000-0000-4000-8000-000000000001',NOW=Date.parse('2026-10-24T03:00:00Z'),TODAY='2026-10-24';
const SECRET='synthetic-collector-feed-secret-0123456789',SERVICE='synthetic-service-role-key';
const respond=(body,status=200)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const NO_ASK={ask:false,to:'me',request:'',quote:'',due:''};
const NO_PROMISE={promise:false,what:'',quote:'',due:''};
const item=(promise_to_me=NO_PROMISE,o={})=>({title:'자료 약속',summary:'가상 위원장이 자료를 보내 주기로 함.',refs:['m1','m2'],organization:'',project:'',ask_me:NO_ASK,promise_to_me,...o});
const aiOk=(items,kept=[])=>respond({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({day:{headline:'',lines:[]},items,kept_promises:kept})}]}],usage:{input_tokens:100,output_tokens:50}});

function harness({items=[item()],names=[{label:'A',name:'가상 위원장'},{label:'B',name:'나',is_self:true}],waiting='ok',saved=null,open=[],kept=[]}={}){
  const calls={items:[],waiting:[],logs:[],order:[]};
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input)),method=init.method||'GET';
    if(url.origin==='https://api.openai.com')return aiOk(items,kept);
    assert.equal(url.origin,SB);
    const path=url.pathname.replace('/rest/v1/','');
    if(path==='rpc/app_operator_feature_workspace')return respond(JSON.stringify(WS));
    if(path.startsWith('rpc/')){const fn=path.slice(4);if(fn===NAMES_FN)return respond(names);if(fn===ROOM_DAY_CONTEXT_FN)return respond([]);
      if(fn===WAITING_SAVE_FN){if(waiting==='missing')return respond({code:'PGRST202'},404);const b=JSON.parse(init.body);assert.equal(b.p_workspace,WS);calls.waiting.push(...b.p_rows);calls.order.push('save');return respond(saved||{added:b.p_rows.length,renewed:0,skipped:0});}
      return respond({code:'PGRST202'},404);}
    if(path==='app_workspaces')return respond([{id:WS}]);
    if(path==='app_suborganizations'||path==='app_spaces')return respond([]);
    if(path==='app_feed_items'){if(method==='GET')return respond([]);calls.items.push(JSON.parse(init.body));return new Response(null,{status:201});}
    if(path==='app_feed_days'){if(method==='GET')return respond([]);return new Response(null,{status:201});}
    if(path===WAITING_TABLE){
      if(method==='GET')return respond(open);
      assert.equal(method,'PATCH','표에 직접 넣지 않는다(요청 #4960: 넣는 길은 서버 함수 하나)');
      calls.order.push('close');return respond([{id:open[0].id}]);
    }
    throw new Error('unexpected '+method+' '+path);
  };
  const handler=createCollectorFeedHandler({resolve: async () => ['93.184.216.34'], 
    env:n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:SERVICE,COLLECTOR_FEED_SECRET:SECRET,WEB2_OPENAI_API_KEY:'synthetic-openai-key'})[n],
    fetch:doFetch,now:()=>NOW,sleep:async()=>{},log:(code,detail)=>calls.logs.push(JSON.stringify({code,...(detail||{})})),
  });
  const send=(o={})=>handler(new Request(`${FN}?action=telegram`,{method:'POST',headers:{'Content-Type':'application/json','x-collector-feed-secret':SECRET},body:JSON.stringify({day:TODAY,room_key:'-1001234',room_label:'가상 방',total:2,
    senders:[{label:'A',key:'a0b1c2d3e4f5a6b7c8d9'},{label:'B',key:'b0b1c2d3e4f5a6b7c8d9',self:true}],chat_kind:'user',messages:[
    {ref:'1001',at:'2026-10-24T00:10:00Z',sender:'A',text:'요구안 초안은 금요일까지 보내 드릴게요'},
    {ref:'1002',at:'2026-10-24T00:12:00Z',sender:'B',text:'네 감사합니다'}],...o})}));
  return {send,calls};
}

test('답 형식: 소식마다 promise_to_me(promise·what·quote·due) 필수, 지시문에 넣는 것·넣지 않는 것', ()=>{
  const it=TELEGRAM_SCHEMA.properties.items.items;
  assert.ok(it.required.includes('promise_to_me'));
  assert.deepEqual(it.properties.promise_to_me.required,['promise','what','quote','due']);
  assert.equal(it.properties.promise_to_me.additionalProperties,false);
  assert.match(TELEGRAM_INSTRUCTIONS,/상대가 '나'에게 해 주기로 약속한 것/);
  assert.match(TELEGRAM_INSTRUCTIONS,/promise_to_me에 넣지 않는 것: '나'가 한 약속/);
  assert.match(TELEGRAM_INSTRUCTIONS,/기한을 지어내지 않는다\. promise가 false면/);
});

test('상대 약속 → 기다리는 것 한 줄: 누가(이름표 열쇠·표시 이름)·무엇·기한·말한 날·출처 소식, 원문 없음', async ()=>{
  const h=harness({items:[item({promise:true,what:'요구안 초안 보내 주기',quote:'m1',due:'2026-10-30'})]});
  const r=await h.send();assert.equal(r.status,200);
  assert.equal(h.calls.items.length,1);
  assert.equal(h.calls.waiting.length,1);
  const w=h.calls.waiting[0];
  assert.deepEqual(Object.keys(w).sort(),['due_day','origin','said_at','said_day','source_ref','what','who_key','who_name']);
  assert.deepEqual({...w,source_ref:undefined},{origin:'telegram',who_key:'a0b1c2d3e4f5a6b7c8d9',who_name:'가상 위원장',what:'요구안 초안 보내 주기',due_day:'2026-10-30',said_day:TODAY,said_at:'2026-10-24T00:10:00.000Z',source_ref:undefined});
  assert.equal(w.source_ref,'wait:'+h.calls.items[0].source_ref,'출처 소식과 이어짐');
  assert.doesNotMatch(JSON.stringify(h.calls.waiting),/보내 드릴게요|감사합니다/,'원문 없음');
  assert.ok(h.calls.logs.some(l=>l.includes('"telegram_waiting_saved","count":1')));
  assert.doesNotMatch(h.calls.logs.join('\n'),/가상 위원장|요구안|a0b1c2d3e4f5/,'로그에는 개수만');
});

test('내가 한 약속(quote가 나)·없는 참조·빈 글은 버리고 소식은 살린다, 날짜가 아닌 기한은 비움', async ()=>{
  const h=harness({items:[
    item({promise:true,what:'내가 보내기',quote:'m2',due:''}),
    item({promise:true,what:'없는 참조',quote:'m9',due:''},{refs:['m1']}),
    item({promise:true,what:'기한 이상',quote:'m1',due:'2026-02-30'},{refs:['m1']}),
  ]});
  await h.send();
  assert.equal(h.calls.items.length,3);
  assert.deepEqual(h.calls.waiting.map(w=>[w.what,w.due_day]),[['기한 이상',null]]);
  assert.ok(h.calls.logs.some(l=>l.includes('"telegram_promise_dropped","count":2')));
});

test('서버 함수가 아직 없으면(DB 적용 전) 소식 저장은 그대로, 개수만 로그', async ()=>{
  const h=harness({items:[item({promise:true,what:'자료 보내 주기',quote:'m1',due:''})],waiting:'missing'});
  const r=await h.send();assert.equal(r.status,200);
  assert.equal(h.calls.items.length,1);
  assert.ok(h.calls.logs.some(l=>l.includes('"telegram_waiting_failed","count":1')));
});

test('요청 #4960: 약속을 말한 메시지 시각을 함께 보내고, 새로 고친 수는 개수만 로그에', async ()=>{
  const h=harness({items:[item({promise:true,what:'요구안 초안 보내 주기',quote:'m1',due:'2026-10-30'})],saved:{added:0,renewed:1,skipped:0}});
  await h.send();
  assert.equal(h.calls.waiting[0].said_at,'2026-10-24T00:10:00.000Z');
  assert.ok(h.calls.logs.some(l=>l.includes('"telegram_waiting_saved","count":0,"renewed":1,"skipped":0')));
});

test('요청 #4960: 받은 옛 약속을 먼저 닫고 새 약속을 넣는다(같은 글의 새 약속이 함께 닫히지 않게)', async ()=>{
  const h=harness({items:[item({promise:true,what:'요구안 초안 보내 주기',quote:'m1',due:''})],kept:['w1'],
    open:[{id:'11111111-1111-4111-8111-111111111111',who_key:'a0b1c2d3e4f5a6b7c8d9',what:'요구안 초안 보내 주기',due_day:null}]});
  await h.send();
  assert.deepEqual(h.calls.order,['close','save']);
});

test('약속이 없으면 표에 쓰지 않는다, 이름표 열쇠 모양이 다르면 열쇠 없이', async ()=>{
  const none=harness();await none.send();assert.equal(none.calls.waiting.length,0);
  const odd=harness({items:[item({promise:true,what:'회신 주기',quote:'m1',due:''})]});
  await odd.send({senders:[{label:'A',key:'bad key!'},{label:'B',self:true}]});
  assert.equal(odd.calls.waiting[0]?.who_key ?? null,null);
  assert.equal(odd.calls.waiting[0]?.who_name,'가상 위원장');
});

test('parseTelegram: promise_to_me가 없던 옛 답 형식도 소식은 살린다(약속 없음)', ()=>{
  const p=parseTelegram(JSON.stringify({items:[{title:'t',summary:'s',refs:['m1'],organization:'',project:'',ask_me:NO_ASK}]}),1,[],[]);
  assert.equal(p.items.length,1);assert.equal(p.items[0].promise,null);assert.equal(p.promiseDropped,0);
});

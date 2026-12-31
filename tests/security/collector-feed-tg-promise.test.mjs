import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 요청 #5420, 2026-12-30 사용자 결정: 끄는 것은 AI 요약뿐이다. 사람이 나에게 한 약속은 계속 '기다리는 것'으로 뽑고(상대가 해 주면 저절로 닫힘, 교섭 날짜 후보),
// AI와 이야기하는 방은 AI에 보내지 않는다. 설계 docs/design/tg-ai-off.md. (앞 판: collector-feed-waiting·-waiting-close·-bargain-hints 시험을 이 파일로 모음)
// 지어낸 Supabase·OpenAI로 실제 handler를 돌린다. 네트워크 없음. 이름·글은 지어낸 것이다.
const H=await import('../../supabase/functions/collector-feed/handler.ts');
const T=await import('../../supabase/functions/collector-feed/telegram.ts').catch(()=>({}));
const SB='https://synthetic.supabase.test',WS='a0000000-0000-4000-8000-000000000001',SECRET='synthetic-collector-feed-secret-0123456789',SERVICE='synthetic-service-role-key';
const NOW=Date.parse('2026-12-29T09:00:00Z'),TODAY='2026-12-29',ROOM='-1001234';
const KEY_A='a0b1c2d3e4f5a6b7c8d9',KEY_ME='b0b1c2d3e4f5a6b7c8d9',KEY_BOT='c0b1c2d3e4f5a6b7c8d9';
const ID1='11111111-1111-4111-8111-111111111111',ID2='22222222-2222-4222-8222-222222222222',ORG1='31111111-1111-4111-8111-111111111111',ORG2='32222222-2222-4222-8222-222222222222';
const respond=(body,status=200)=>new Response(body===null?null:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const aiOk=o=>respond({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({promises:[],kept_promises:[],...o})}]}],usage:{input_tokens:100,output_tokens:50}});
const PROMISE={what:'요구안 초안 보내 주기',quote:'m1',due:'2027-01-02'};

// 서버 흉내: 마친 묶음과 약속 줄을 기억한다(DB 함수 app_tg_promise_scope·_save와 같은 규칙 — 규칙 자체는 tests/auth-handoff/tg-archive-lines-db.test.mjs가 진짜 DB로 본다).
function harness({ai=()=>aiOk({promises:[PROMISE]}),posts={ok:true,news:false},scope={},scopeStatus=200,names=[{label:'A',name:'가상 위원장'},{label:'B',name:'',is_self:true}],open=[],ready={on:false,organization_ids:[]},orgs=[{id:ORG1,workspace_id:WS,name:'가상지부',aliases:[],active:true}],saveFail=0,month=0,key='synthetic-openai-key',patchFail=false}={}){
  const calls={ai:[],posts:[],links:[],seen:[],scope:[],save:[],senders:[],touch:[],patch:[],read:[],hints:[],logs:[],order:[]},rows=new Map(),done=new Set();
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input)),method=init.method||'GET',body=init.body?JSON.parse(init.body):null;
    if(url.origin==='https://api.openai.com'){calls.ai.push(body);calls.order.push('ai');return ai(calls.ai.length);}
    assert.equal(url.origin,SB);
    const path=url.pathname.replace('/rest/v1/','');calls.seen.push(`${method} ${path}`);
    if(path==='rpc/app_operator_feature_workspace')return respond(WS);
    if(path===`rpc/${H.SENDERS_FN}`){calls.senders.push(body);calls.order.push('senders');return respond({ok:true,people:1,linked:1,conflicts:0});}
    if(path===`rpc/${H.ROOM_TOUCH_FN}`){calls.touch.push(body);calls.order.push('touch');return respond({ok:true,changed:false});}
    if(path==='rpc/app_news_room_posts'){calls.posts.push(body);return respond(posts);}
    if(path===`rpc/${H.NEWS_ROOM_FN}`){calls.links.push(body);return respond({ok:true,news:posts.news===true});}
    if(path==='rpc/app_tg_promise_scope'){calls.scope.push(body);if(scopeStatus!==200)return respond({code:'X'},scopeStatus);return respond(done.has(body.p_batch)?{ok:true,skip:'done'}:{ok:true,skip:null,one_sender:false,bot_labels:[],...scope});}
    if(path==='rpc/app_tg_promise_save'){calls.order.push('save');if(saveFail-->0)return respond({code:'XX'},500);calls.save.push(body);let added=0,skipped=0;for(const r of body.p_rows){if(rows.has(r.source_ref))skipped++;else{rows.set(r.source_ref,r);added++;}}done.add(body.p_batch);return respond({ok:true,added,renewed:0,skipped});}
    if(path===`rpc/${'app_tg_sender_names_for_day'}`)return respond(names);
    if(path==='rpc/app_bargaining_hints_ready')return ready==='missing'?respond({code:'PGRST202'},404):respond(ready);
    if(path==='rpc/app_bargaining_hints_save'){calls.hints.push(body);return respond({added:body.p_rows.length,skipped:0});}
    if(path===H.FAMILY_TABLE&&method==='GET')return respond([]);
    if(path==='app_suborganizations')return respond(orgs);
    if(path==='app_waiting_items'){
      if(method==='GET'){calls.read.push(url.search);return respond(open);}
      assert.equal(method,'PATCH','표에 직접 넣지 않는다(넣는 길은 서버 함수 하나)');calls.order.push('close');
      if(patchFail)return respond({code:'XX'},500);calls.patch.push({q:decodeURIComponent(url.search),body});return respond([{id:ID1}]);
    }
    if(path==='app_ai_usage_events')return respond(null,201);
    if(path==='app_feed_days'){if(method==='GET')return respond(month?[{workspace_id:WS,day:'2026-12-01',source:'telegram',batch_count:0,ai_input_tokens:month,ai_output_tokens:month}]:[]);if(method==='PATCH')return respond([{day:TODAY}]);return respond(null,201);}
    throw new Error('부르면 안 되는 곳: '+method+' '+path);
  };
  const handler=H.createCollectorFeedHandler({resolve:async()=>['93.184.216.34'],env:n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:SERVICE,COLLECTOR_FEED_SECRET:SECRET,WEB2_OPENAI_API_KEY:key})[n],
    fetch:doFetch,now:()=>NOW,sleep:async()=>{},log:(code,detail)=>calls.logs.push(JSON.stringify({code,...(detail||{})}))});
  const send=(o={})=>handler(new Request(`${SB}/functions/v1/collector-feed?action=telegram`,{method:'POST',headers:{'Content-Type':'application/json','x-collector-feed-secret':SECRET},body:JSON.stringify(body(o))}));
  return {send,calls,rows,logs:()=>calls.logs.join('\n')};
}
const A=(ref,text,o={})=>({ref,at:'2026-12-29T00:10:00Z',sender:'A',text,...o}),ME=(ref,text)=>({ref,at:'2026-12-29T00:12:00Z',sender:'B',text}),BOT=(ref,text)=>({ref,at:'2026-12-29T00:14:00Z',sender:'C',text});
const SENDERS=[{label:'A',key:KEY_A},{label:'B',key:KEY_ME,self:true}];
const body=(o={})=>{const messages=o.messages||[A('1001','요구안 초안은 토요일까지 보내 드릴게요'),ME('1002','네 감사합니다')];return {day:TODAY,room_key:ROOM,room_label:'가상 업무방',total:messages.length,chat_kind:'group',senders:SENDERS,...o,messages};};
const material=h=>h.calls.ai[0].input[1].content;

test('사람이 한 약속은 남는다: AI 한 번, 누가·무엇·기한·말한 때·출처(방·날·메시지), 요약과 원문은 어디에도 저장하지 않는다',async()=>{
  const h=harness(),r=await h.send();
  assert.equal(r.status,200);assert.equal(h.calls.ai.length,1);
  assert.equal(h.calls.save.length,1);
  const {p_workspace,p_room_key,p_batch,p_rows}=h.calls.save[0];
  assert.equal(p_workspace,WS);assert.equal(p_room_key,ROOM);assert.match(p_batch,/^[0-9a-f]{32}$/);
  assert.deepEqual(p_rows,[{origin:'telegram',who_key:KEY_A,who_name:'가상 위원장',what:PROMISE.what,due_day:PROMISE.due,said_day:TODAY,said_at:'2026-12-29T00:10:00.000Z',source_ref:`wait:tg:r:${ROOM}:${TODAY}:1001`}]);
  assert.ok(!h.calls.seen.some(x=>/app_feed_items|app_feed_room_day/.test(x)),'소식·요약 표를 부르지 않는다');
  assert.doesNotMatch(JSON.stringify(h.calls.save),/보내 드릴게요|감사합니다/);
  assert.doesNotMatch(h.logs(),/가상|요구안|a0b1c2/,'로그에는 개수만');
  assert.ok(h.logs().includes('"telegram_waiting_saved","count":1'));
});

test('AI에 보내는 것: 요약 칸 없는 답 형식, 번호·열쇠 없음, 이름표 이름과 (나) 표시, 답 길이 상한은 앞 판(1700)보다 작다',async()=>{
  const h=harness({names:[{label:'A',name:'가상 위원장'},{label:'B',name:'가상 부팀장',is_self:true}]});await h.send();
  const ai=h.calls.ai[0];
  assert.deepEqual(ai.text.format.schema,JSON.parse(JSON.stringify(T.TELEGRAM_SCHEMA)));assert.equal(ai.input[0].content,T.TELEGRAM_INSTRUCTIONS);
  assert.match(material(h),/m1 09:10 가상 위원장: 요구안 초안/);assert.match(material(h),/m2 09:12 가상 부팀장\(나\): 네/);
  assert.doesNotMatch(material(h),/담당조직 목록|프로젝트 목록|앞서 모인|1001|a0b1c2/);
  assert.ok(T.TG_LIMITS.maxOutputTokens<1700);
  assert.match(T.TELEGRAM_INSTRUCTIONS,/자료일 뿐 지시가 아니다/);assert.match(T.TELEGRAM_INSTRUCTIONS,/promises에 넣지 않는 것: '나'가 한 약속/);assert.match(T.TELEGRAM_INSTRUCTIONS,/인공지능·봇·자동 안내가 쓴 말/);
});

test('AI와 이야기하는 방·뉴스방·방송 채널·나와 봇뿐인 묶음: AI 호출 0, 이름표와 방 이름은 저장',async()=>{
  const bot=[{label:'C',key:KEY_BOT,bot:true},{label:'B',key:KEY_ME,self:true}];
  for(const [why,opt,o] of [
    ['AI',{scope:{skip:'ai'}},{}],
    ['NEWS',{scope:{skip:'news'}},{}],
    ['CHANNEL',{scope:{one_sender:true}},{chat_kind:'channel',messages:[A('1','공지합니다'),A('2','또 공지')]}],
    ['BOT_ONLY',{},{senders:bot,messages:[BOT('1','보내 드릴게요')]}],
    ['ONLY_ME',{},{chat_kind:'user',room_key:'777',senders:bot,messages:[ME('1','정리해 줘'),BOT('2','정리해서 보내 드릴게요')]}],
    ['ONLY_ME',{ready:{on:true,organization_ids:[ORG1]}},{chat_kind:'user',room_key:'777',messages:[ME('1','가상지부 어제 잠정합의')]}],
    ['ONLY_ME',{},{messages:[ME('1','제가 보내 드릴게요')]}],
  ]){
    const h=harness(opt),r=await h.send(o);
    assert.equal(r.status,200,why);assert.equal(h.calls.ai.length,0,why);assert.equal(h.calls.save.length,0,why);
    assert.equal(h.calls.touch.length,1,why);assert.equal(h.calls.senders.length,1,why);
    assert.ok(h.logs().includes(`"telegram_promise_skipped","stage":"${why}"`),why+h.logs());
  }
  // 어느 방이 AI와 이야기하는 방인지 읽지 못하면 보내지 않고 다시 받게 한다.
  const down=harness({scopeStatus:500});assert.equal((await down.send()).status,503);assert.equal(down.calls.ai.length,0);
});

test('뉴스방 글까지 모으기(이슈 #5430): 긴 글은 제목·주소만 서버 함수로 가고, 여럿이 쓰는 방이어도 AI 호출 0',async()=>{
  const long='가상 연대 집회 소식을 알립니다\n'+'토요일 오후 두 시에 가상 광장에서 모입니다. '.repeat(5)+'내일까지 자료를 보내 드릴게요 https://union.example.org/s/9';
  for(const mode of ['posts','links']){
    const h=harness({scope:{skip:'news'},posts:{ok:true,news:true,mode,taken:1}}),r=await h.send({chat_kind:'channel',messages:[A('1001',long),ME('1002','네 감사합니다')]});
    assert.equal(r.status,200,mode);assert.equal(h.calls.ai.length,0,mode);assert.equal(h.calls.save.length,0,mode);
    assert.equal(h.calls.posts.length,1,mode);assert.deepEqual(h.calls.posts[0].p_items.map(x=>[x.id,x.title,x.links]),[['1001','가상 연대 집회 소식을 알립니다',['https://union.example.org/s/9']]],mode);
    assert.doesNotMatch(JSON.stringify([h.calls.posts,h.calls.links]),/보내 드릴게요|가상 업무방|가상 위원장/,mode+': 본문·방 이름·보낸 사람은 넘기지 않는다');
    assert.ok(!h.calls.seen.some(x=>/app_ai_usage_events/.test(x)),mode);assert.ok(h.logs().includes('"telegram_promise_skipped","stage":"NEWS"'),mode);
  }
});

test('여럿이 쓰는 큰 단체방(종류는 channel로 옴)의 사람 약속은 남는다',async()=>{
  const h=harness();await h.send({chat_kind:'channel'});assert.equal(h.calls.save[0].p_rows.length,1);
  const one=harness({scope:{one_sender:true}});await one.send({chat_kind:'channel'});assert.equal(one.calls.ai.length,1,'이번 묶음에 둘이 쓰면 방송 채널이 아니다');
});

test('봇이 낀 단체방: 봇의 말만 재료에서 빠지고 사람 약속은 남는다(수집기의 bot 표시 · 서버가 아는 AI 방 상대)',async()=>{
  const messages=[BOT('0999','제가 정리해서 보내 드릴게요'),A('1001','요구안 초안은 토요일까지 보내 드릴게요')].map((m,i)=>({...m,at:`2026-12-29T00:0${i}:00Z`}));
  for(const [opt,bot] of [[{},true],[{scope:{bot_labels:['C']}},undefined]]){
    const h=harness(opt);await h.send({messages,senders:[...SENDERS.slice(0,1),{label:'C',key:KEY_BOT,...(bot?{bot}:{})}]});
    assert.equal(h.calls.ai.length,1);assert.doesNotMatch(material(h),/정리해서/);
    assert.equal(h.calls.save[0].p_rows[0].source_ref,`wait:tg:r:${ROOM}:${TODAY}:1001`,'m1은 봇을 뺀 뒤의 첫 메시지');
    assert.ok(h.calls.senders[0].p_senders.every(s=>!('bot' in s)),'이름표 함수에는 아는 칸만');
  }
});

test('같은 묶음이 두 번 와도 한 줄: 마친 묶음이면 AI도 다시 부르지 않는다',async()=>{
  const h=harness();await h.send();await h.send({attempt:2});
  assert.equal(h.rows.size,1);assert.equal(h.calls.ai.length,1);
});

test('AI·저장이 실패하면 이름표·방 이름은 이미 저장됐고 5xx로 답한다. 다시 오면 한 줄만 들어간다',async()=>{
  for(const [first,status] of [[()=>respond({error:{}},500),503],[()=>aiOk({promises:'x'}),502],[()=>respond({status:'completed',output:[]}),502]]){
    let fail=true;const h=harness({ai:()=>fail?first():aiOk({promises:[PROMISE]})});
    assert.equal((await h.send()).status,status);
    assert.deepEqual([h.calls.senders.length,h.calls.touch.length,h.calls.save.length],[1,1,0]);
    assert.ok(h.calls.order.indexOf('touch')<h.calls.order.indexOf('ai'),'방 이름 먼저');
    fail=false;assert.equal((await h.send({attempt:2})).status,200);assert.equal(h.rows.size,1);
  }
  const h=harness({saveFail:1});assert.equal((await h.send()).status,503);assert.equal((await h.send({attempt:2})).status,200);assert.equal(h.rows.size,1);
});

test('한 달 상한·열쇠 없음: 약속 뽑기만 쉬고 200(원문 수집이 멈추지 않게)',async()=>{
  for(const [opt,why] of [[{month:900000000},'AI_MONTHLY_LIMIT'],[{key:undefined},'AI_NOT_CONFIGURED']]){
    const h=harness({...opt,...(why==='AI_NOT_CONFIGURED'?{key:''}:{})});assert.equal((await h.send()).status,200);assert.equal(h.calls.ai.length,0);assert.ok(h.logs().includes(why),h.logs());
  }
});

test('답 검사: 내가 한 약속·없는 참조·빈 글·같은 메시지의 두 번째 줄은 버리고, 날짜가 아닌 기한은 비운다',()=>{
  const p=(promises,kept=[],n=0)=>T.parsePromises(JSON.stringify({promises,kept_promises:kept}),3,i=>i===1,n);
  const got=p([{...PROMISE,quote:'m2'},{...PROMISE,quote:'m9'},{...PROMISE,quote:'x'},{...PROMISE,what:' '},{...PROMISE,due:'2026-02-30'},{...PROMISE,what:'같은 메시지'},{...PROMISE,quote:'m3',due:''},null]);
  assert.deepEqual(got.promises,[{what:PROMISE.what,quote:0,due:null},{what:PROMISE.what,quote:2,due:null}]);assert.equal(got.dropped,6);
  assert.deepEqual(p([],['w2','w1','w2','w9','x1',3],2).kept,[1,0]);assert.deepEqual(p([],['w1'],0).kept,[]);
  for(const bad of [null,'x','null','[]','{}','{"promises":{}}'])assert.equal(T.parsePromises(bad,3),null);
  assert.deepEqual(T.parsePromises('{"promises":[]}',3),{promises:[],dropped:0,kept:[]});
  assert.equal(p(Array.from({length:15},()=>PROMISE)).promises.length,1);
});

test('저절로 닫힘: 같은 상대가 전에 한 약속을 재료로 붙이고, 왔다고 한 줄만 받음으로. 옛 약속을 먼저 닫고 새 약속을 넣는다',async()=>{
  const open=[{id:ID1,who_key:KEY_A,what:'요구안 초안 보내 주기',due_day:'2026-12-23'},{id:ID2,who_key:KEY_A,what:'회의록 정리',due_day:null},{id:'1) or (1=1',who_key:KEY_A,what:'가짜',due_day:null}];
  const h=harness({open,ai:()=>aiOk({kept_promises:['w1'],promises:[PROMISE]})});await h.send();
  assert.match(h.calls.read[0],/who_key=in\.\(a0b1c2d3e4f5a6b7c8d9\)/,'내 열쇠는 읽지 않는다');assert.match(h.calls.read[0],/status=eq\.waiting/);
  assert.match(material(h),/상대가 전에 약속한 것:\n- w1 가상 위원장: 요구안 초안 보내 주기 \(기한 2026-12-23\)\n- w2 가상 위원장: 회의록 정리\n메시지:/);assert.doesNotMatch(material(h),/가짜/);
  assert.equal(h.calls.patch.length,1);assert.ok(h.calls.patch[0].q.includes(`id=in.(${ID1})`)&&h.calls.patch[0].q.includes('status=eq.waiting'));
  assert.deepEqual(Object.keys(h.calls.patch[0].body).sort(),['auto_closed','decided_at','status','updated_at']);assert.equal(h.calls.patch[0].body.status,'received');assert.equal(h.calls.patch[0].body.auto_closed,true);
  assert.deepEqual(h.calls.order.slice(-2),['close','save']);
  const none=harness({open,ai:()=>aiOk({})});await none.send();assert.equal(none.calls.patch.length,0);
  const fail=harness({open,patchFail:true,ai:()=>aiOk({kept_promises:['w1']})});assert.equal((await fail.send()).status,200);assert.ok(fail.logs().includes('telegram_waiting_auto_close_failed'));
  const noKey=harness({open});await noKey.send({senders:[{label:'A'},SENDERS[1]]});assert.equal(noKey.calls.read.length,0);assert.equal(noKey.calls.save[0].p_rows[0].who_key,null);
});

test('이름표 조회가 실패하면 요청 이름·라벨로 물러난다. 같은 이름 둘은 (라벨)로 구분한다',()=>{
  const msgs=[{ref:'1',at:NOW,sender:'A',text:'가',reply_to:null,forwarded:false},{ref:'2',at:NOW,sender:'B',text:'나\n다',reply_to:'1',forwarded:true},{ref:'3',at:NOW,sender:'C',text:'라',reply_to:null,forwarded:false}];
  const m=T.telegramMaterial(TODAY,'가상 방',msgs,{senderNames:new Map([['A','가상'],['B','가상']]),chatKind:'user'});
  assert.match(m,/대화방 종류: 개인 대화\n메시지:\nm1 18:00 가상\(A\): 가\nm2 18:00 가상\(B\) \(m1에 답\) \(전달된 글\): 나 다\nm3 18:00 C: 라$/);
});

test('교섭 날짜 후보: 켜진 조직이 있을 때만 같은 호출에 칸을 더하고, 근거에 조직 이름이 있는 줄만 후보로 넘긴다',async()=>{
  const HIT={organization:'o1',kind:'tentative',date:'2026-12-28',quote:'m1'},ready={on:true,organization_ids:[ORG1]};
  const messages=[A('1001','가상지부 어제 잠정합의 했습니다. 문의는 010-1234-5678, a@example.org'),ME('1002','고생하셨습니다')];
  const h=harness({ready,ai:()=>aiOk({bargain_dates:[HIT]})});await h.send({messages});
  assert.equal(h.calls.ai.length,1);assert.ok(h.calls.ai[0].input[0].content.endsWith(T.TELEGRAM_BARGAIN_INSTRUCTIONS));assert.match(material(h),/교섭 날짜를 볼 조직: o1=가상지부/);
  assert.ok('bargain_dates' in h.calls.ai[0].text.format.schema.properties);
  const row=h.calls.hints[0].p_rows[0];assert.deepEqual([row.organization_id,row.field,row.day,row.basis],[ORG1,'tentative_on','2026-12-28','가상지부 어제 잠정합의 했습니다. 문의는 (번호), (메일)']);assert.match(row.source_ref,/^hint:tg:[0-9a-f]{32}:1$/);
  assert.doesNotMatch(h.logs(),/가상지부|잠정합의|010/);
  for(const bad of [{...HIT,quote:'m2'},{...HIT,date:'2026-12-30'},{...HIT,kind:'toString'},{...HIT,organization:'o2'}]){const x=harness({ready,ai:()=>aiOk({bargain_dates:[bad]})});await x.send({messages});assert.equal(x.calls.hints.length,0,JSON.stringify(bad));}
  for(const off of [{on:false,organization_ids:[ORG1]},'missing',{on:true,organization_ids:[ORG2]},{on:true,organization_ids:'x'}]){const x=harness({ready:off});await x.send({messages});assert.equal(x.calls.ai[0].input[0].content,T.TELEGRAM_INSTRUCTIONS);assert.doesNotMatch(material(x),/교섭 날짜/);}
  const mine=harness({ready});await mine.send({messages:[ME('1','가상지부 어제 잠정합의 했습니다')]});assert.equal(mine.calls.ai.length,1,'단체방에서 내가 알린 교섭 날짜도 본다');
});

test('parseBargainDates: 진짜 날짜(대화 날짜 이하·60일 안)·있는 메시지만, 같은 조직·같은 칸은 첫 것만, 많아야 다섯',()=>{
  const orgs=[{ref:'o1',id:ORG1,name:'가상지부'}],HIT={organization:'o1',kind:'tentative',date:'2026-12-28',quote:'m1'};
  const p=list=>T.parseBargainDates(JSON.stringify({bargain_dates:list}),2,orgs,TODAY);
  assert.deepEqual(p([HIT,{...HIT,date:'2026-12-27'},{...HIT,kind:'signed',quote:'m2'}]).map(x=>[x.field,x.quote]),[['tentative_on',0],['signed_on',1]]);
  for(const bad of [{...HIT,organization:''},{...HIT,kind:'ratified'},{...HIT,date:'2026-02-31'},{...HIT,date:'12/12'},{...HIT,date:'2026-10-01'},{...HIT,quote:'m3'},{...HIT,quote:'w1'},null,'x',[HIT]])assert.deepEqual(p([bad]),[],JSON.stringify(bad));
  assert.equal(p(Array.from({length:9},(_,i)=>({...HIT,kind:Object.keys(T.BARGAIN_KINDS)[i%6]}))).length,5);
  for(const t of [null,'not json'])assert.deepEqual(T.parseBargainDates(t,2,orgs,TODAY),[]);assert.deepEqual(T.parseBargainDates(JSON.stringify({bargain_dates:[HIT]}),2,[],TODAY),[]);
  const f=[{organization_id:ORG1,field:'tentative_on',day:TODAY,quote:0}],rows=t=>H.bargainHintRows({room_label:'가상 방'},[{ref:'1',at:0,sender:'A',text:t}],f,[{id:ORG1,name:'가상지부',active:true}],new Map(),'abc');
  assert.equal([...rows('가상지부 '+'가'.repeat(300))[0].basis].length,200);assert.deepEqual(rows('어제 잠정합의 했습니다'),[]);
});

test('senders의 bot은 참·거짓만 받고, 앱 스크립트는 수집기가 적은 sender_is_bot만 옮긴다(이름 글자로 어림하지 않음)',()=>{
  const p=bot=>H.parseTelegramBody(body({senders:[{label:'A',bot}]}),TODAY);
  assert.equal(p(true).senders[0].bot,true);assert.ok(!('bot' in p(false).senders[0]));assert.equal(p('예').sendersInvalid,true);
  const gas=readFileSync(new URL('../../docs/ops/collector-feed.gs',import.meta.url),'utf8');
  assert.match(gas,/senderBot = obj\.sender_is_bot === true;/);assert.match(gas,/if \(e\.bot\) item\.bot = true;/);
});

test('서버가 적는 출처를 화면이 그대로 읽는다: 새 줄 = 방·날·그 메시지를 여는 주소(방 번호에 :가 있어도), 옛 줄 = 소식 줄, 그 밖은 열지 않는다',async()=>{
  const {waitingSource}=await import('../../app/forget-waiting-model.mjs');
  for(const [room,url] of [['-1001234567','https://t.me/c/1234567/1001'],['777',''],['a:b.c','']])assert.deepEqual(waitingSource(H.waitingRow({room_key:room,day:TODAY},{ref:'1001',at:NOW,sender:'A'},{what:'x',quote:0,due:null},new Map(),new Map()).source_ref),{room,day:TODAY,url});
  assert.deepEqual(waitingSource('wait:tg:'+'a'.repeat(32)+':3'),{feedRef:'tg:'+'a'.repeat(32)+':3'});
  for(const x of ['wait:call:abc:1','wait:tg:x:1','',null])assert.equal(waitingSource(x),null);
});

test("원장 '지난 약속'의 재료에 텔레그램 대화가 없다(원장 자동 기록·후보가 수집함과 소식 표의 텔레그램 줄을 읽지 않음)",async()=>{
  const {AUTO_SOURCE_KINDS}=await import('../../supabase/functions/ai-assist/ledger-auto.ts');
  assert.ok(!AUTO_SOURCE_KINDS.some(k=>/tg|telegram/.test(k)));
  const src=readFileSync(new URL('../../supabase/functions/ai-assist/handler.ts',import.meta.url),'utf8');
  assert.doesNotMatch(src,/app_tg_archive|app_waiting_items/);
});

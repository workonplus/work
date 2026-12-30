import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// TG-발언자이름 2단계: collector-feed telegram 입구의 선택 칸 `senders`.
// 요청 #5420: 업무 방 AI 정리를 없앤 뒤에도 이름표는 계속 채운다(통화 상대 이름 보조·텔레그램 찾기가 읽음).
// 지어낸 Supabase(PostgREST)로 실제 handler를 돌린다. 네트워크 없음. 이름·키·방은 모두 지어낸 값이다.
const {createCollectorFeedHandler,parseTelegramBody,SENDERS_FN}=await import('../../supabase/functions/collector-feed/handler.ts');

const SB='https://synthetic.supabase.test';
const FN=`${SB}/functions/v1/collector-feed`;
const WS='a0000000-0000-4000-8000-000000000001';
const NOW=Date.parse('2026-10-24T03:00:00Z');
const TODAY='2026-10-24';
const SECRET='synthetic-collector-feed-secret-0123456789';
const SERVICE='synthetic-service-role-key';
const KEY_A='0123456789abcdef0123456789abcdef',KEY_B='fedcba9876543210fedcba9876543210';
const NAME_A='가상김철수',NAME_B='가상이영희';
const DAY_COLS=['total_count','kept_count','room_count','personal_count','unsure_count','failed_count','batch_count','ai_requests','ai_input_tokens','ai_output_tokens'];

const respond=(body,status=200)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});

function harness({rpc=()=>respond({ok:true,people:2,linked:2,conflicts:0})}={}){
  const calls={openai:[],rpc:[],items:[],logs:[],tables:[]};
  const days=[];
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input)),method=init.method||'GET';
    if(url.origin==='https://api.openai.com'){calls.openai.push(init.body);return respond({},500);}
    assert.equal(url.origin,SB);
    const path=url.pathname.replace('/rest/v1/','');
    if(path==='rpc/app_operator_feature_workspace')return respond(JSON.stringify(WS));
    if(path.startsWith('rpc/')){
      const fn=path.slice(4);
      if(fn==='app_tg_promise_scope')return respond({code:'PGRST202'},404); // 요청 #5420 약속 뽑기 판정 함수가 아직 없는 서버: 이 파일은 다른 것을 본다(약속 뽑기는 collector-feed-tg-promise.test.mjs)
      assert.equal(fn,SENDERS_FN,'다른 DB 함수는 부르지 않는다');
      const args=JSON.parse(init.body);calls.rpc.push(args);return rpc(args);
    }
    calls.tables.push(`${method} ${path}`);
    if(path==='app_workspaces')return respond([{id:WS}]);
    if(path==='app_suborganizations'||path==='app_spaces')return respond([]);
    if(path==='app_feed_items'){
      if(method==='GET')return respond(dup?[{source_ref:'tg:x:1'}]:[]);
      const row=JSON.parse(init.body);calls.items.push(row);return new Response(null,{status:201});
    }
    if(path==='app_feed_days'){
      if(method==='GET')return respond(days.filter(()=>true));
      if(method==='POST'){days.push(JSON.parse(init.body));return new Response(null,{status:201});}
      return respond([{day:TODAY}]);
    }
    throw new Error('unexpected '+method+' '+path);
  };
  const handler=createCollectorFeedHandler({resolve: async () => ['93.184.216.34'], 
    env:n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:SERVICE,COLLECTOR_FEED_SECRET:SECRET,WEB2_OPENAI_API_KEY:'synthetic-openai-key'})[n],
    fetch:doFetch,now:()=>NOW,sleep:async()=>{},log:(code,detail)=>calls.logs.push(JSON.stringify({code,...(detail||{})})),
  });
  const send=(body)=>handler(new Request(`${FN}?action=telegram`,{method:'POST',headers:{'Content-Type':'application/json','x-collector-feed-secret':SECRET},body:JSON.stringify(body)}));
  return {send,calls};
}
const body=(o={})=>({day:TODAY,room_key:'room-fake-1',room_label:'가상 업무방',total:3,messages:[
  {ref:'1001',at:'2026-10-24T00:10:00Z',sender:'A',text:'가상지부 교섭이 다음 주 화요일로 미뤄졌습니다'},
  {ref:'1002',at:'2026-10-24T00:12:00Z',sender:'B',text:'장소는 그대로인가요?',reply_to:'1001'},
  {ref:'1003',at:'2026-10-24T00:20:00Z',sender:'A',text:'네 그대로입니다'}],...o});
const senders2=()=>[{label:'A',key:KEY_A,name:NAME_A,self:true},{label:'B',key:KEY_B,name:NAME_B,self:false}];
// 서버는 self:true만 DB에 넘긴다(TODO-내일만 3: false가 화면에서 붙인 '나' 표시를 지우지 않게).
const sent2=()=>[{label:'A',key:KEY_A,name:NAME_A,self:true},{label:'B',key:KEY_B,name:NAME_B}];

test('senders가 없으면 DB 함수를 부르지 않는다. 메시지는 저장하지 않고 AI도 부르지 않는다',async()=>{
  const h=harness();const r=await h.send(body());
  assert.equal(r.status,200);assert.equal(h.calls.rpc.length,0);assert.equal(h.calls.items.length,0);assert.equal(h.calls.openai.length,0);
  assert.ok(!h.calls.logs.some(l=>/senders/.test(l)));
});

test('senders가 있으면 형식 검사 뒤 app_tg_senders_upsert를 한 번 부른다(작업공간은 서버가 정함)',async()=>{
  const h=harness();const r=await h.send(body({senders:senders2()}));
  assert.equal(r.status,200);
  assert.equal(h.calls.rpc.length,1);
  assert.deepEqual(h.calls.rpc[0],{p_workspace:WS,p_room_key:'room-fake-1',p_day:TODAY,p_senders:sent2()});
  assert.match(h.calls.logs.join('\n'),/telegram_senders_saved/);
  assert.match(h.calls.logs.find(l=>/telegram_senders_saved/.test(l)),/"people":2,"linked":2,"conflicts":0/);
});

test('이름·key는 응답·로그 어디에도 없다',async()=>{
  const h=harness();const r=await h.send(body({senders:senders2()})),text=await r.text();
  for(const secret of [NAME_A,NAME_B,KEY_A,KEY_B]){assert.ok(!text.includes(secret),'응답');assert.ok(!h.calls.logs.join('\n').includes(secret),'로그');}
});

test('DB 함수가 실패(오류 코드·없음·네트워크·깨진 응답)해도 요청은 성공이고 로그에는 단계 코드만 남는다',async()=>{
  const cases=[
    [()=>respond({code:'P0001',message:`TG_SENDER_NAME ${NAME_A}`,details:KEY_A},400),'TG_SENDER_NAME'],
    [()=>respond({message:'not found'},404),'FN_MISSING'],
    [()=>respond('boom',500),'DB_STATUS_500'],
    [()=>respond([1,2]),'DB_BAD_RESPONSE'],
    [()=>{throw new Error('net '+NAME_A);},'DB_UNAVAILABLE'],
  ];
  for(const [rpc,code] of cases){
    const h=harness({rpc});const r=await h.send(body({senders:senders2()}));
    assert.equal(r.status,200,code);
    const logs=h.calls.logs.join('\n');
    assert.match(logs,new RegExp(`telegram_senders_failed.*${code}`));
    for(const secret of [NAME_A,NAME_B,KEY_A,KEY_B])assert.ok(!logs.includes(secret),code);
  }
});

test('형식이 틀린 senders는 통째로 버리고(DB 함수 호출 없음) 요청은 성공, 로그는 코드 하나',async()=>{
  const bad=[
    'A',{},
    Array.from({length:41},(_,i)=>({label:String.fromCharCode(65+i%26)+(i>=26?'A':'')})),
    [{label:'a',key:KEY_A}],[{label:'AAAA'}],[{label:'A',key:'XYZ'}],[{label:'A',key:'0123456789ABCDEF0123456789ABCDEF'}],
    [{label:'A',key:'0123456789abcde'}],[{label:'A',key:KEY_A+'0'}],
    [{label:'A',name:'가'.repeat(41)}],[{label:'A',name:'줄\n바꿈'}],[{label:'A',name:'탭\t'}],[{label:'A',name:'   '}],[{label:'A',name:7}],
    [{label:'A',self:'yes'}],[{label:'A',extra:1}],[{label:'A'},{label:'A'}],[null],['A'],
    [{label:'A',key:KEY_A,workspace_id:WS}],
  ];
  for(const senders of bad){
    const h=harness();const r=await h.send(body({senders}));
    assert.equal(r.status,200,JSON.stringify(senders).slice(0,60));
    assert.equal(h.calls.rpc.length,0);
    assert.match(h.calls.logs.join('\n'),/telegram_senders_dropped.*INVALID/);
    assert.ok(!h.calls.logs.join('\n').includes('가'.repeat(41)));
  }
  // 경계값은 통과: 이름 40자, 키 16자, 40명
  const h=harness();
  await h.send(body({senders:[{label:'A',key:'0123456789abcdef',name:'가'.repeat(40)}]}));
  assert.equal(h.calls.rpc.length,1);
});

test('전화번호·@아이디 모양의 이름은 이름만 버리고 키는 보낸다',async()=>{
  for(const name of ['@gildong','+82 10-1234-5678','010-1234-5678']){
    const h=harness();const r=await h.send(body({senders:[{label:'A',key:KEY_A,name}]}));
    assert.equal(r.status,200);
    assert.deepEqual(h.calls.rpc[0].p_senders,[{label:'A',key:KEY_A}]);
    assert.ok(!h.calls.logs.join('\n').includes(name));
    assert.match(h.calls.logs.join('\n'),/telegram_senders_name_dropped/);
  }
  const h=harness();await h.send(body({senders:[{label:'A',name:'김 대리 (가상)'}]}));
  assert.deepEqual(h.calls.rpc[0].p_senders,[{label:'A',name:'김 대리 (가상)'}]);
});

test('이 묶음 메시지에 없는 라벨은 건너뛴다(묶음이 나뉘어도 같은 목록을 보냄). 남는 라벨이 없으면 DB 함수를 부르지 않는다',async()=>{
  let h=harness();await h.send(body({senders:[...senders2(),{label:'C',key:'aaaaaaaaaaaaaaaa'}]}));
  assert.deepEqual(h.calls.rpc[0].p_senders.map(s=>s.label),['A','B']);
  assert.match(h.calls.logs.join('\n'),/"skipped":1/);
  h=harness();await h.send(body({senders:[{label:'C',key:'aaaaaaaaaaaaaaaa'}]}));
  assert.equal(h.calls.rpc.length,0);
  h=harness();const r=await h.send(body({messages:[],total:2,senders:senders2()}));
  assert.equal(r.status,200);assert.equal(h.calls.rpc.length,0);
});

test('같은 묶음이 다시 와도 이름표는 다시 보낸다(DB가 같은 값이면 그대로 둠)',async()=>{
  const h=harness();
  for(let n=0;n<2;n++)assert.equal((await h.send(body({senders:senders2()}))).status,200);
  assert.equal(h.calls.rpc.length,2);
});

test('안전한 입구 규칙은 그대로: senders 칸이 있어도 알 수 없는 칸·workspace 칸은 400',async()=>{
  for(const extra of [{workspace_id:WS},{sender_names:{}},{owner:'x'}]){
    const h=harness();const r=await h.send(body({senders:senders2(),...extra}));
    assert.equal(r.status,400);assert.equal(h.calls.rpc.length,0);assert.equal(h.calls.items.length,0);
  }
});

test('parseTelegramBody: senders 결과 모양',()=>{
  const ok=parseTelegramBody(body({senders:senders2()}),TODAY);
  assert.equal(ok.sendersInvalid,false);assert.deepEqual(ok.senders,sent2());
  assert.equal(parseTelegramBody(body({senders:[{label:'A',self:'no'}]}),TODAY).sendersInvalid,true,'self는 true/false만');
  const none=parseTelegramBody(body(),TODAY);
  assert.deepEqual(none.senders,[]);assert.equal(none.sendersInvalid,false);
  assert.equal(parseTelegramBody(body({senders:[{label:'A',key:'zz'}]}),TODAY).sendersInvalid,true);
});

test('소스: 번호 원문 칸·로그에 이름을 쓰는 코드·DB 표 직접 쓰기가 없다(함수 한 개만 부른다)',()=>{
  const src=readFileSync('supabase/functions/collector-feed/handler.ts','utf8');
  assert.equal([...src.matchAll(/rpcObject\((\w+),/g)].map(m=>m[1]).filter(n=>n!=='fn').sort().join(),'BARGAIN_READY_FN,BARGAIN_SAVE_FN,NEWS_ROOM_FN,PROMISE_SAVE_FN,PROMISE_SCOPE_FN,ROOM_TOUCH_FN,SENDERS_FN,SENDERS_FN,WAITING_SAVE_FN','쓰는 DB 함수는 뉴스방 기사 주소·방 이름과 종류·이름표(보내기·소급)·약속 뽑기(판정·넣기)·교섭 날짜 후보(판정·넣기)·통화 약속뿐');
  const code=src.replace(/\/\/.*$/gm,'');
  assert.ok(!/app_tg_senders['"`?]|app_tg_day_senders/.test(code),'표를 직접 읽거나 쓰지 않는다');
  assert.ok(!/sender_id|phone|telegram_user/.test(src.replace(/\/\/.*$/gm,'')),'번호 원문 칸 없음');
});

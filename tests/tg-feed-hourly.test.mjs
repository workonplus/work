import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// TG-1시간수집: docs/ops/collector-feed.gs 텔레그램 보내기를 1시간마다 새 메시지만 보내는 순수 함수와,
// 만든 몸통(cont 칸)이 서버 collector-feed parseTelegramBody에서 그대로 읽히는지 본다. 네트워크·Drive 없음. 사람·글은 지어낸 것이다.
const source=readFileSync(new URL('../docs/ops/collector-feed.gs',import.meta.url),'utf8');
const sandbox={module:{exports:{}}};
vm.createContext(sandbox);
vm.runInContext(source,sandbox,{filename:'collector-feed.gs'});
const G=sandbox.module.exports;
const {parseTelegramBody}=await import('../supabase/functions/collector-feed/handler.ts');
const plain=o=>JSON.parse(JSON.stringify(o));
const DAY='2026-10-28';
const m=(id,hh,sender,text='가상 안건')=>G.tgFeedParseMessage({message_id:id,date_utc:`2026-10-28T${hh}:00:00Z`,sender_id:sender,text});

test('쉬는 시각: 한국 0~7시는 쉬고 7시부터 다시 돈다. 트리거는 매시',()=>{
  const at=h=>Date.parse(`${DAY}T${String(h).padStart(2,'0')}:20:00+09:00`);
  for(const h of [0,1,3,6])assert.equal(G.tgFeedQuiet(at(h)),true,`${h}시`);
  for(const h of [7,8,12,23])assert.equal(G.tgFeedQuiet(at(h)),false,`${h}시`);
  assert.match(source,/newTrigger\('tgFeed_run'\)\.timeBased\(\)\.everyHours\(1\)/);
  assert.ok(!/atHour\(8\)\.nearMinute\(10\)/.test(source),'매일 08:10 트리거는 없다');
});

test('메시지 번호 비교: 자리수가 다른 큰 번호, 빈 기록, 숫자 아닌 번호',()=>{
  assert.equal(G.tgFeedIdAfter('10','9'),true);
  assert.equal(G.tgFeedIdAfter('9','10'),false);
  assert.equal(G.tgFeedIdAfter('12345678901234567890','12345678901234567889'),true);
  assert.equal(G.tgFeedIdAfter('5','5'),false);
  assert.equal(G.tgFeedIdAfter('5',''),true);
  assert.equal(G.tgFeedIdAfter('abc','5'),true,'숫자가 아니면 새 것으로 본다');
  assert.equal(G.tgFeedMaxId(['3','12','9']),'12');
  assert.equal(G.tgFeedMaxId([]),'');
});

test('새 메시지만: 라벨은 그날 전체 순서라 시간이 달라도 같은 사람은 같은 라벨, 글 없는 메시지는 개수에만',()=>{
  // 오전에 A(9001)·B(9002)가 말했고, 오후에 B와 새 사람 C(9003)가 말했다.
  const morning=[m('101','00','9001'),m('102','01','9002')];
  const afternoon=[m('103','05','9002','가상 답'),m('104','05','9003'),G.tgFeedParseMessage({message_id:105,date_utc:"2026-10-28T05:30:00Z",sender_id:'9003',media_type:'photo'})];
  const g1=G.tgFeedGroupDay(morning,DAY);
  const f1=G.tgFeedFresh(g1,'');
  assert.deepEqual(plain(f1.messages).map(x=>[x.ref,x.sender]),[['101','A'],['102','B']]);
  assert.equal(f1.maxId,'102');
  const g2=G.tgFeedGroupDay([...morning,...afternoon],DAY);
  const f2=G.tgFeedFresh(g2,f1.maxId);
  assert.deepEqual(plain(f2.messages).map(x=>[x.ref,x.sender]),[['103','B'],['104','C']],'오전과 같은 라벨');
  assert.equal(f2.total,3,'첨부만 있는 105도 새 메시지 수에 든다');
  assert.equal(f2.maxId,'105');
  const f3=G.tgFeedFresh(g2,f2.maxId);
  assert.equal(f3.total,0);assert.equal(f3.messages.length,0);assert.equal(f3.maxId,'');
  // 이름표는 이번에 보내는 라벨만
  assert.deepEqual(plain(G.tgFeedSendersFor([{label:'A',key:'k'},{label:'B'},{label:'C'}],f2.messages)).map(s=>s.label),['B','C']);
});

test('보낸 뒤 상태: 오늘은 번호만 옮기고 끝낸 날로 적지 않는다. 끝난 날은 마지막 묶음 뒤 끝낸 날. 보충 구간은 번호를 건드리지 않는다',()=>{
  const rs={doneDay:'2026-10-27',backDay:'',partDay:'',partsDone:0,lastId:'',lastDay:''};
  let s=G.tgFeedAfterSend(rs,DAY,false,true,'102','102');
  assert.deepEqual(plain(s),{doneDay:'2026-10-27',backDay:'',partDay:'',partsDone:0,lastId:'102',lastDay:DAY});
  // 다음 날 첫 실행: 어제(DAY)의 남은 새 메시지를 두 묶음으로 보냄
  s=G.tgFeedAfterSend(s,DAY,false,false,'150','');
  assert.equal(s.doneDay,'2026-10-27','첫 묶음 뒤에는 아직 끝내지 않음');assert.equal(s.lastId,'150');
  s=G.tgFeedAfterSend(s,DAY,false,false,'180','181');
  assert.equal(s.doneDay,DAY);assert.equal(s.lastId,'181');
  // 새 메시지가 없는 끝난 날은 바로 끝낸 날
  assert.equal(G.tgFeedAfterSend(s,'2026-10-29',false,false,'','').doneDay,'2026-10-29');
  // 새 메시지가 없는 오늘은 그대로
  assert.deepEqual(plain(G.tgFeedAfterSend(s,'2026-10-29',false,true,'','')),plain(s));
  // 보충 구간
  const b=G.tgFeedAfterSend({...rs,backDay:'2026-10-20',lastId:'90'},'2026-10-21',true,false,'5','5');
  assert.equal(b.backDay,'2026-10-21');assert.equal(b.lastId,'90');assert.equal(b.doneDay,'2026-10-27');
});

test('보낼 날: 오늘을 넣을 때만 오늘까지(평소 계산·남은 날 표시는 어제까지)',()=>{
  assert.deepEqual(plain(G.tgFeedPendingDays('2026-10-26','2026-10-20',DAY,true)),['2026-10-27',DAY]);
  assert.deepEqual(plain(G.tgFeedPendingDays('2026-10-26','2026-10-20',DAY)),['2026-10-27']);
  const st={startDay:'2026-10-20',backFrom:'',rooms:{r:{d:'2026-10-27',m:'102',l:DAY}}};
  const rs=plain(G.tgFeedRoomState(st,'r'));
  assert.equal(rs.lastId,'102');assert.equal(rs.lastDay,DAY);
  assert.deepEqual(plain(G.tgFeedPlanDays(rs,st,DAY,true)),[{day:DAY,back:false}]);
  assert.deepEqual(plain(G.tgFeedCompactRoom(rs,st)),{d:'2026-10-27',m:'102',l:DAY});
});

test('되돌리기: 그 날 이후 보낸 번호 기록도 지워 그 날부터 다시 보낸다',()=>{
  const st={startDay:'2026-10-20',backFrom:'',rooms:{r:{d:'2026-10-27',m:'200',l:'2026-10-27'},q:{d:'2026-10-24',m:'50',l:'2026-10-24'}},attempts:{}};
  const res=G.tgFeedRewind(st,'2026-10-26','2026-10-28');
  assert.equal(res.changed,1);
  const r=plain(G.tgFeedRoomState(res.state,'r'));
  assert.equal(r.doneDay,'2026-10-25');assert.equal(r.lastId,'');
  assert.equal(plain(G.tgFeedRoomState(res.state,'q')).lastId,'50','더 앞선 방은 그대로');
});

test('몸통: 앞서 보낸 방·날이면 cont를 넣고 서버 parseTelegramBody가 읽는다. 없으면 넣지 않는다',()=>{
  const msgs=G.tgFeedFresh(G.tgFeedGroupDay([m('103','05','9002')],DAY),'').messages;
  const today='2026-10-28';
  const b1=plain(G.tgFeedBuildBody({day:DAY,roomKey:'-1001',roomLabel:'가상 방',total:1,part:1,attempt:1,messages:msgs,cont:true}));
  assert.equal(b1.cont,true);
  assert.equal(parseTelegramBody(b1,today).messages.length,b1.messages.length);
  const b2=plain(G.tgFeedBuildBody({day:DAY,roomKey:'-1001',roomLabel:'가상 방',total:1,part:1,attempt:1,messages:msgs}));
  assert.ok(!('cont' in b2));
  parseTelegramBody(b2,today);
  assert.throws(()=>parseTelegramBody({...b2,cont:'yes'},today),/INVALID_BODY/);
});

test('스크립트 문구: 매일 08:10·하루 상한 80개 같은 옛 안내가 남지 않는다',()=>{
  const tg=source.slice(source.indexOf('텔레그램 보내기 (TG-소식메뉴 3-나)'),source.indexOf('// node 시험에서만'));
  const code=tg.replace(/\/\*\*?[\s\S]*?\*\//g,'');
  assert.ok(!/내일 08:10/.test(code));
  assert.ok(!/묶음 80개/.test(code));
});

// TODO-내일만 3: 수집기가 메시지 json·room.json에 적은 방 종류(chat_kind)를 몸통에 넣는다. 정해진 세 값만, 그 밖은 넣지 않는다.
test('방 종류: 메시지 json의 chat_kind를 읽어 몸통에 넣고, 잘못된 값·없음은 넣지 않는다',()=>{
  const mk=(id,kind)=>G.tgFeedParseMessage({message_id:id,date_utc:`${DAY}T01:00:00Z`,sender_id:'9001',text:'가상',...(kind===undefined?{}:{chat_kind:kind})});
  for(const k of ['user','group','channel'])assert.equal(mk('1',k).chatKind,k);
  for(const k of [undefined,null,'',' user','User','supergroup','private',1,true,{}])assert.equal(mk('1',k).chatKind,null,String(k));
  assert.equal(G.tgFeedGroupDay([mk('1'),mk('2','group')],DAY).chatKind,'group','글 있는 메시지 중 하나라도 있으면 그 값');
  assert.equal(G.tgFeedGroupDay([mk('1')],DAY).chatKind,null);
  // 메시지 값이 없으면 room.json 값, 둘 다 있으면 메시지 값
  assert.equal(G.tgFeedRoomChatKind([],{chat_kind:'channel'}),'channel');
  assert.equal(G.tgFeedRoomChatKind([],{chat_kind:'bot'}),null);
  assert.equal(G.tgFeedRoomChatKind([],null),null);
  assert.equal(G.tgFeedRoomChatKind([mk('1','user')],{chat_kind:'group'}),'user');
  const msgs=G.tgFeedFresh(G.tgFeedGroupDay([mk('1')],DAY),'').messages;
  const base={day:DAY,roomKey:'-4567',roomLabel:'가상 방',total:1,part:1,attempt:1,messages:msgs};
  for(const k of ['user','group','channel']){
    const b=plain(G.tgFeedBuildBody({...base,chatKind:k}));
    assert.equal(b.chat_kind,k);
    assert.equal(parseTelegramBody(b,DAY).chat_kind,k,'서버가 그대로 읽는다');
  }
  for(const k of [undefined,null,'','supergroup','USER',0]){
    const b=plain(G.tgFeedBuildBody({...base,chatKind:k}));
    assert.ok(!('chat_kind' in b),String(k));
  }
  // 몸통에 없으면 서버가 방 번호 모양으로 채운다(-4567: 짧은 음수 = 단체방)
  assert.equal(parseTelegramBody(plain(G.tgFeedBuildBody(base)),DAY).chat_kind,'group');
  // 실제 값이 방 번호 추측보다 이긴다
  assert.equal(parseTelegramBody(plain(G.tgFeedBuildBody({...base,roomKey:'123456',chatKind:'channel'})),DAY).chat_kind,'channel');
});

test('방 종류 소스: 보내기·빈 묶음 모두 chatKind를 넘기고, room.json은 메시지 값이 없을 때만 읽는다',()=>{
  const fn=source.slice(source.indexOf('function tgFeed_sendDay_('),source.indexOf('function tgFeed_testMode_('));
  assert.equal((fn.match(/chatKind: chatKind/g)||[]).length,2);
  assert.match(fn,/grouped\.chatKind \|\| \(test \? null : tgFeed_roomJsonKind_\(run, room\)\)/);
  const rj=source.slice(source.indexOf('function tgFeed_roomJsonKind_('),source.indexOf('/** 그 방의 messages 폴더 ID와,'));
  assert.ok(!/Logger\.log/.test(rj),'방 정보는 로그에 남기지 않는다');
  assert.ok(!/setContent|createFile|setTrashed/.test(rj),'Drive 파일을 고치지 않는다');
});

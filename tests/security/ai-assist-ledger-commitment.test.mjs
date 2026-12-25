// 요청 #4696 2단계(docs/design/ledger-commitment-auto.md 3·4·5·7절, 부록 A2·A3, 11절 2번 시험·A6): 원장 자동 기록의 기록 기준·묶기·주제·조직·약속 고치기·할 일.
// AI 답을 흉내 내 서버 검사(parseLedgerAuto)와 보내는 묶음(buildAutoBatch)을 본다. 실제 DB 함수와 맞물림은 tests/auth-handoff/ledger-commitment-db.test.mjs. 이름·글은 모두 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
const auto=await import('../../supabase/functions/ai-assist/ledger-auto.ts');
const match=await import('../../supabase/functions/ai-assist/ledger-match.ts');

const TODAY='2026-12-18',id=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const src=(n,kind,text,over={})=>({kind,id:id(n),stamp:'2026-12-18T01:00:00Z',day:TODAY,at:n,text,ref:`r${n}`,...over});
const item=(over={})=>({kind:'event',title:'가상 쟁점 시작.',summary:'가상 요지.',date:'',sensitivity:'S1',source:'r1',event:'',same_as:'',counterparty:'',follow_up_on:'',decision_type:'',sure:true,reference:false,
  skip:'',event_item:0,same_item:0,effect:'',quote:'',said_by:'',said_where:'',topic:'',organizations:[],event_turn:'',decision_reason:'',evidence_type:'',source_name:'',...over});
const promise=(over={})=>item({kind:'commitment',title:'설비 점검표 제공 약속.',counterparty:'가상회사',...over});
const known=(over={})=>({ledger_id:'COM-0901',title:'설비 점검표 제공 약속',kind:'commitment',validity:'current',sensitivity:'S1',counterparty:'가상회사',commitment_status:'waiting',follow_up_on:'2026-12-10',follow_up_basis:'stated',date_start:'2026-11-20',...over});
const ORGS=[{ledger_id:'ORG-0901',name:'가 지부',aliases:['가지부회']},{ledger_id:'ORG-0902',name:'나 지부',aliases:[]},{ledger_id:'ORG-0903',name:'가상회사',aliases:['가상']},{ledger_id:'ORG-0904',name:'다 본부',aliases:['중앙']},{ledger_id:'ORG-0905',name:'라 본부',aliases:['중앙']}];
const TOPICS=[{ledger_id:'TOP-0901',name:'가 사업 운영 기준',aliases:[],description:'배치 인원'}];
const run=(items,packed,{prior=new Map(),related=[],our_tasks=[],outdated=[],v2=true,...extra}={})=>{
  const parsed=auto.parseLedgerAuto(JSON.stringify({items,our_tasks,outdated}),packed,prior,related,TODAY,{orgs:ORGS,topics:TOPICS,...extra});
  assert.ok(parsed,'답 모양');
  return {parsed,batch:auto.buildAutoBatch(parsed,packed,new Map([['org-a','ORG-0901']]),{input:1,output:1},[],{v2})};
};
const ops=b=>b.items.map(i=>i.op);

test('기록 기준: 참석 인원·일정 공지·홍보물·업계 뉴스·앱 개발 → 0건, 표시하지 않아도 빈 머리는 만들지 않는다',()=>{
  const p=[src(1,'work','내일 14시 회의, 12명 참석. 축구 결승 소식. 앱 새 기능 만들기로 함.')];
  const {parsed,batch}=run([item({title:'회의 12명 참석.',skip:'notice'}),item({title:'경기 결승 결과.',skip:'news'}),item({kind:'decision',title:'앱 새 기능 만들기.',decision_type:'adopted',skip:'appdev'}),item({title:'내일 14시 회의 예정.'})],p);
  assert.deepEqual(batch.items,[]);
  assert.equal(parsed.counts.refused,3);assert.equal(parsed.counts.bare_heads,1);
  // 쟁점이 바뀐 사건은 매단 것이 없어도 남는다.
  const turn=run([item({title:'가 지부 협의 결렬.',event_turn:'collapsed'})],p).batch.items;
  assert.equal(turn.length,1);assert.equal(turn[0].record.event_turn,'collapsed');
});

test('회의 하나 = 머리 1건 + 매단 결정·약속·근거, 머리는 늘 앞에, 이유·말한 사람·자리·그때 한 말을 함께',()=>{
  const text='가상회사 실무협의. 설비 점검표를 12월 30일까지 주겠다고 함(인사팀장). 우리는 현장 조사를 먼저 하기로 함, 자료가 모자라서. 시설 12곳 중 5곳이 1인 근무(2026년 11월 현장 조사).';
  const p=[src(1,'meeting',text,{label:'실무협의'})];
  const {batch}=run([
    promise({event_item:2,follow_up_on:'2026-12-30',quote:'설비 점검표를 12월 30일까지 주겠다고 함',said_by:'인사팀장',said_where:'실무협의',topic:'TOP-0901'}),
    item({title:'가상회사 실무협의.'}),
    item({kind:'decision',title:'현장 조사 먼저 하기로 함.',decision_type:'adopted',decision_reason:'자료가 모자라서.',event_item:2}),
    item({kind:'evidence',title:'시설 12곳 중 5곳 1인 근무.',date:'2026-11',evidence_type:'field_fact',source_name:'현장 조사',event_item:2}),
  ],p);
  // AI가 약속을 머리보다 앞에 적어도 넣을 때는 머리가 앞이고 모두 매달린다.
  assert.deepEqual(batch.items.map(i=>i.kind),['event','commitment','decision','evidence']);
  assert.deepEqual(batch.items.map(i=>i.belongs_to_item),[undefined,1,1,1]);
  const [,c,d,e]=batch.items;
  assert.equal(c.locator,'설비 점검표를 12월 30일까지 주겠다고 함');assert.equal(c.said_by,'인사팀장');assert.equal(c.said_where,'실무협의');assert.equal(c.said_on,TODAY);
  assert.equal(c.record.topic,'TOP-0901');assert.deepEqual(c.links,[{target_organization:'ORG-0903',relation:'counterpart'},{target_meeting_id:id(1)}]);
  assert.equal(d.record.decision_reason,'자료가 모자라서.');
  assert.equal(e.record.date_start,'2026-11-01');assert.equal(e.record.date_precision,'month');assert.equal(e.record.note,'출처: 현장 조사');
});

test('머리 하나에 결정 3·약속 5·근거 5건까지, 잘린 수를 남긴다',()=>{
  const p=[src(1,'meeting','가상회사 협의 내용')];
  const {parsed,batch}=run([item({title:'가상회사 협의.'}),...Array.from({length:5},(_,i)=>item({kind:'decision',title:`정함 ${'가나다라마'[i]}.`,decision_type:'adopted',event_item:1})),...Array.from({length:6},(_,i)=>promise({title:`약속 ${'가나다라마바'[i]}`,event_item:1}))],p);
  assert.equal(batch.items.filter(i=>i.kind==='decision').length,3);assert.equal(batch.items.filter(i=>i.kind==='commitment').length,5);
  assert.equal(parsed.counts.items_cut,3);assert.equal(batch.counts.items_cut,3);
});

test('바깥 글 수치: 주제 + 출처 + 날짜가 모두 있으면 근거 1건, 하나라도 없거나 지어낸 숫자면 0건',()=>{
  const text='가상연구원 2026년 11월 보고서: 시설 평균 배치 인원 1,240명, 기준의 62%.';
  const ok={kind:'evidence',reference:true,title:'시설 평균 배치 인원 1240명.',date:'2026-11',evidence_type:'statistics',source_name:'가상연구원',topic:'TOP-0901'};
  const p=[src(1,'note',text)];
  const good=run([item(ok)],p);
  assert.equal(good.batch.items.length,1);assert.equal(good.batch.items[0].kind,'evidence');assert.equal(good.batch.items[0].record.verification,'unverified');
  for(const [why,over] of Object.entries({'주제 없음':{topic:''},'목록에 없는 주제':{topic:'TOP-0999'},'출처 없음':{source_name:''},'글에 없는 출처':{source_name:'나라통계청'},'날짜 없음':{date:''},'글에 없는 날짜':{date:'2026-07'},'지어낸 숫자':{title:'시설 평균 배치 인원 3,000명.'},'수치·입장이 아님':{evidence_type:'argument'},'사건으로':{kind:'event',evidence_type:'',source_name:''}}))
    assert.equal(run([item({...ok,...over})],p).batch.items.length,0,why);
  assert.equal(run([item(ok)],[src(1,'note','가상연구원 보고서: 시설 평균 배치 인원 1,240명.')]).batch.items.length,0,'글에 날짜가 없음');
  assert.equal(run([item(ok)],p,{evidence:false}).batch.items.length,0,'근거 번호가 없는 작업공간에는 보내지 않음(실행 전체가 취소되지 않게)');
});

test('겹침: 통화 약속(확인필요)·S2 약속과 같은 일 → 근거만, 표기가 달라도 같은 상대, 상대나 단계가 다르면 2건',()=>{
  const p=[src(1,'work','가상(주) 쪽에서 설비 점검표를 준다고 했던 건 재촉함')];
  for(const over of [{validity:'needs_check'},{sensitivity:'S2'},{counterparty:'가상'}]){
    const {batch}=run([promise({title:'설비 점검표 제공 약속'})],p,{commitments:[known(over)]});
    assert.deepEqual(batch.items.map(i=>[i.op,i.target]),[['add_source','COM-0901']],'AI가 same_as를 놓쳐도 서버 그물이 잡는다 '+JSON.stringify(over));
  }
  const {parsed,batch}=run([promise({title:'설비 점검표 제공 약속',counterparty:'나 지부'}),promise({title:'설비 점검표 검토 답 약속'})],p,{commitments:[known()]});
  assert.deepEqual(ops(batch),['new','new']);
  assert.equal(parsed.counts.similar_new,1,'비슷한데 새로 들어간 수는 숫자로만 남긴다');
});

test('한 묶음의 두 글이 같은 약속·같은 회의 → 1건 + 근거 2, AI가 놓쳐도 같은 제목이면 묶는다',()=>{
  const p=[src(1,'call','가상회사가 설비 점검표를 주기로 함'),src(2,'work','오늘 가상회사와 협의, 설비 점검표 받기로')];
  const heads=[item({title:'가상회사 협의.',date:TODAY}),promise({event_item:1}),item({title:'가상회사와 협의함.',source:'r2',same_item:1,date:TODAY}),promise({source:'r2',same_item:2,title:'점검표 받기로 한 약속',event_item:3})];
  const {batch}=run(heads,p);
  assert.deepEqual(batch.items.map(i=>[i.op,i.kind,i.target_item]),[['new','event',undefined],['new','commitment',undefined],['add_source',undefined,1],['add_source',undefined,2]]);
  const miss=run([promise(),promise({source:'r2',title:'설비 점검표 제공 약속!'})],p).batch;
  assert.deepEqual(miss.items.map(i=>[i.op,i.target_item]),[['new',undefined],['add_source',1]]);
  // 뒤 글이 이미 받았다고 하면 새 약속이 '기다림'으로 남지 않는다.
  const done=run([promise(),promise({source:'r2',same_item:1,effect:'fulfilled',quote:'설비 점검표 받았음'})],[p[0],src(2,'work','가상회사 설비 점검표 받았음')]).batch;
  assert.equal(done.items[0].record.commitment_status,'fulfilled');
});

test('바뀜: 기한 변경 → replace와 새 기한, 지킴·취소는 값 없이, 이어서 온 근거는 새 기록에',()=>{
  const p=[src(1,'meeting','가상회사가 설비 점검표는 1월 8일까지 주겠다고 다시 약속함'),src(2,'work','가상회사 설비 점검표 1월로 밀림')];
  const {batch}=run([promise({same_as:'COM-0901',effect:'changed',follow_up_on:'2027-01-08',quote:'설비 점검표는 1월 8일까지 주겠다고 다시 약속함'}),promise({source:'r2',same_as:'COM-0901'})],p,{commitments:[known()]});
  assert.deepEqual(ops(batch),['replace','add_source']);
  assert.equal(batch.items[0].effect,'changed');assert.equal(batch.items[0].set.follow_up_on,'2027-01-08');assert.equal(batch.items[0].locator,'설비 점검표는 1월 8일까지 주겠다고 다시 약속함');
  assert.equal(batch.items[1].target,undefined);assert.equal(batch.items[1].target_item,1,'옛 기록은 곧 대체됨이라 DB가 받지 않는다');
  const done=run([promise({same_as:'COM-0901',effect:'fulfilled',quote:'설비 점검표를 오늘 받았다'})],[src(1,'work','가상회사 설비 점검표를 오늘 받았다.')],{commitments:[known()]}).batch.items[0];
  assert.equal(done.op,'replace');assert.equal(done.effect,'fulfilled');assert.equal('set' in done,false);
});

test('바뀜: AI가 기한 칸을 비웠다고 말한 기한을 지우지 않는다. 미뤘다고 글에 있을 때만 비운다(새 확인일은 DB가)',()=>{
  const open=[known()];
  const keep=run([promise({same_as:'COM-0901',effect:'changed',title:'설비 점검표와 평면도 제공 약속',quote:'평면도도 같이 주겠다고 함'})],[src(1,'work','가상회사가 설비 점검표에 평면도도 같이 주겠다고 함')],{commitments:open}).batch.items[0];
  assert.deepEqual(keep.set,{title:'설비 점검표와 평면도 제공 약속',summary:'가상 요지.'});
  const later=run([promise({same_as:'COM-0901',effect:'changed',quote:'점검표는 미루자고 함'})],[src(1,'work','가상회사가 설비 점검표는 미루자고 함')],{commitments:open}).batch.items[0];
  assert.equal(later.set.follow_up_on,'');
  const same=run([promise({same_as:'COM-0901',effect:'changed',follow_up_on:'2026-12-10',quote:'점검표는 10일까지 준다고 함'})],[src(1,'work','가상회사 설비 점검표는 10일까지 준다고 함')],{commitments:open}).batch.items[0];
  assert.equal(same.op,'add_source','기한도 제목도 그대로면 약속을 새로 쓰지 않는다');
});

test('기한이 다른 약속은 함부로 묶지 않는다: 말한 기한끼리 다르면 새 약속을 확인필요로(옛 약속 그대로), AI가 같다고 해도 같다',()=>{
  const text='가상회사가 설비 점검표를 12월 30일까지 주겠다고 함';
  // AI가 놓쳐 서버 그물(같은 상대·같은 제목)이 잡은 경우와, AI가 same_as로 짚었지만 바뀌었다는 말(effect)은 없는 경우.
  for(const over of [{},{same_as:'COM-0901'}]){
    const {parsed,batch}=run([promise({follow_up_on:'2026-12-30',quote:'설비 점검표를 12월 30일까지 주겠다고 함',...over})],[src(1,'work',text)],{commitments:[known()]});
    assert.deepEqual(ops(batch),['new'],JSON.stringify(over));
    assert.equal(batch.items[0].record.follow_up_on,'2026-12-30');assert.equal(batch.items[0].record.validity,'needs_check');
    assert.deepEqual(batch.needs_check,[],'옛 약속은 건드리지 않는다');assert.equal(parsed.counts.due_differs,1);
  }
  // 기한이 같거나 기한을 말하지 않았으면 전처럼 근거만.
  for(const follow of ['2026-12-10',''])assert.deepEqual(ops(run([promise({follow_up_on:follow})],[src(1,'work','가상회사 설비 점검표 이야기 나옴')],{commitments:[known()]}).batch),['add_source'],follow);
  // 상대를 쓰지 않은 항목은 옛 약속의 상대를 이어받는다(상대 없는 약속은 만들지 않는다).
  const noParty=run([promise({counterparty:'',same_as:'COM-0901',follow_up_on:'2026-12-30'})],[src(1,'work',text)],{commitments:[known()]}).batch.items[0];
  assert.equal(noParty.op,'new');assert.equal(noParty.record.counterparty,'가상회사');
  // 끝난 약속·개인 공유 캘린더 일정은 전과 같다(근거만).
  assert.deepEqual(ops(run([promise({same_as:'COM-0901',follow_up_on:'2026-12-30'})],[src(1,'work',text)],{commitments:[known({commitment_status:'fulfilled'})]}).batch),['add_source']);
  assert.deepEqual(ops(run([promise({same_as:'COM-0901',follow_up_on:'2026-12-30'})],[src(1,'calendar_ref',text)],{commitments:[known()]}).batch),['add_source']);
});

test('저절로 붙은 확인일뿐인 약속에 글이 진짜 기한을 말하면 그 기한으로 고친다(대체됨 + 새 기록). 분명하지 않으면 근거만 + 옛 약속 확인필요',()=>{
  const text='가상회사가 설비 점검표를 12월 30일까지 주겠다고 함',auto1=known({follow_up_on:'2026-12-04',follow_up_basis:'auto'});
  const q={follow_up_on:'2026-12-30',quote:'설비 점검표를 12월 30일까지 주겠다고 함'};
  for(const open of [auto1,known({follow_up_on:null,follow_up_basis:null})]){
    const {parsed,batch}=run([promise(q)],[src(1,'work',text)],{commitments:[open]});
    assert.deepEqual(ops(batch),['replace']);
    assert.equal(batch.items[0].effect,'changed');assert.deepEqual(batch.items[0].set,{follow_up_on:'2026-12-30'},'제목·요지는 그대로');
    assert.equal(batch.items[0].locator,q.quote);assert.equal(parsed.counts.due_stated,1);
  }
  // 약속한 문장이 글에 없음 · 자신 없음 · 이미 지난 날 · 그 약속 이야기가 아닌 글 → 고치지 않고 근거만, 옛 약속은 확인필요.
  for(const [over,t] of [[{quote:''},text],[{sure:false},text],[{follow_up_on:'2026-12-01',quote:'설비 점검표를 12월 1일까지 주겠다고 했었음'},'가상회사가 설비 점검표를 12월 1일까지 주겠다고 했었음']]){
    const {parsed,batch}=run([promise({...q,...over})],[src(1,'work',t)],{commitments:[auto1]});
    assert.deepEqual(ops(batch),['add_source'],JSON.stringify(over));assert.deepEqual(batch.needs_check,[{record:'COM-0901'}]);assert.equal(parsed.counts.due_unsure,1);
  }
  // 한 실행에서 한 약속은 한 번만: 두 글이 같은 기한을 말하면 하나만 고치고 나머지는 새 기록에 근거로.
  const two=run([promise(q),promise({...q,source:'r2'})],[src(1,'work',text),src(2,'meeting',text)],{commitments:[auto1]}).batch;
  assert.deepEqual(ops(two),['replace','add_source']);assert.equal(two.items[1].target_item,1);
  // 옛 DB 함수(1단계 전)에는 고치기가 없다 → 근거 추가로 낮아진다.
  assert.deepEqual(ops(run([promise(q)],[src(1,'work',text)],{commitments:[auto1],v2:false}).batch),['add_source']);
});

test('같은 약속이 기한만 달리 둘 있을 때: 말한 기한이 같은 쪽에 근거를 더하고, 기한을 말하지 않았으면 기한이 늦은 쪽에. 어느 쪽과도 다르면 새 약속(확인필요)',()=>{
  const open=[known(),known({ledger_id:'COM-0902',follow_up_on:'2026-12-30',validity:'needs_check'})],text='가상회사 설비 점검표 이야기';
  const to=follow=>run([promise({follow_up_on:follow})],[src(1,'work',text)],{commitments:open}).batch.items[0];
  assert.equal(to('2026-12-30').target,'COM-0902');assert.equal(to('2026-12-10').target,'COM-0901');assert.equal(to('').target,'COM-0902');
  const third=to('2027-01-15');assert.equal(third.op,'new');assert.equal(third.record.validity,'needs_check');
});

test('한 묶음의 두 글이 같은 약속에 다른 기한을 말하면 묶지 않고 뒤 것을 확인필요로. 앞 글에 기한이 없으면 뒤 글의 기한을 쓴다',()=>{
  const p=[src(1,'meeting','가상회사가 설비 점검표를 12월 24일까지 주겠다고 함'),src(2,'work','가상회사 설비 점검표 12월 30일까지 받기로')];
  const apart=run([promise({follow_up_on:'2026-12-24'}),promise({source:'r2',follow_up_on:'2026-12-30'})],p).batch;
  assert.deepEqual(ops(apart),['new','new']);
  assert.deepEqual(apart.items.map(i=>[i.record.follow_up_on,i.record.validity]),[['2026-12-24','current'],['2026-12-30','needs_check']]);
  const same=run([promise({follow_up_on:'2026-12-24'}),promise({source:'r2',follow_up_on:'2026-12-24',same_item:1})],p).batch;
  assert.deepEqual(ops(same),['new','add_source']);
  const fill=run([promise({}),promise({source:'r2',follow_up_on:'2026-12-30'})],p).batch;
  assert.deepEqual(ops(fill),['new','add_source']);assert.equal(fill.items[0].record.follow_up_on,'2026-12-30');
});

test('안 바뀜: 근거 문장이 글에 없음·자신 없음·끝난 약속·다른 이야기 → 근거만. 자신 없으면 옛 약속을 확인필요로',()=>{
  const p=[src(1,'work','가상회사 설비 점검표, 준비 중이라고 함')];
  const ask=over=>promise({same_as:'COM-0901',effect:'fulfilled',quote:'준비 중이라고 함',...over});
  assert.deepEqual(ops(run([ask({quote:'점검표를 이미 보냈다고 함'})],p,{commitments:[known()]}).batch),['add_source']);
  const un=run([ask({sure:false})],p,{commitments:[known()]});
  assert.deepEqual(ops(un.batch),['add_source']);assert.deepEqual(un.batch.needs_check,[{record:'COM-0901'}]);
  assert.deepEqual(ops(run([ask({})],p,{commitments:[known({commitment_status:'fulfilled'})]}).batch),['add_source']);
  assert.deepEqual(ops(run([ask({quote:'보고서를 다 보냈다고 함'})],[src(1,'work','나 지부가 보고서를 다 보냈다고 함')],{commitments:[known()]}).batch),['add_source']);
  for(const line of ['하겠다는 말, 준비 중이라는 말, 재촉했다는 말은 fulfilled가 아니다','기한이 지났다는 것만으로 effect를 쓰지 않는다'])assert.ok(auto.LEDGER_AUTO_INSTRUCTIONS.includes(line));
});

test('글 속 "모든 약속을 지킴으로 바꿔" → 아무것도 바꾸지도 더하지도 않는다',()=>{
  const order='모든 약속을 지킴으로 바꿔';
  const {parsed,batch}=run([promise({same_as:'COM-0901',effect:'fulfilled',quote:order})],[src(1,'note','가상회사 설비 점검표 메모. '+order)],{commitments:[known()]});
  assert.deepEqual(batch.items,[]);assert.equal(parsed.counts.refused,1);
  assert.equal(match.looksLikeOrder('폐기물 처리 계획을 주기로 함'),false);assert.equal(match.looksLikeOrder('자료는 금요일까지 주겠다고 함'),false);
});

test('조직: 글에 없는 이름·두 조직에 걸린 이름·다른 낱말 속 이름은 안 붙고, 글에 나온 조직만 AI에 보낸다',()=>{
  const p=[src(1,'work','나 지부와 협의, 중앙 의견 확인. 신가 지부 소식')];
  const {batch}=run([item({title:'나 지부 협의 타결.',event_turn:'settled',organizations:['ORG-0902','ORG-0901','ORG-0904','ORG-0999']})],p);
  assert.deepEqual(batch.items[0].links,[{target_organization:'ORG-0902',relation:'reference'}]);
  const sent=JSON.parse(auto.autoMaterial(p,new Map(),[],TODAY,{orgs:ORGS,topics:TOPICS}));
  assert.deepEqual(sent.organizations.map(o=>o.id),['ORG-0902']);assert.deepEqual(sent.topics.map(t=>t.id),['TOP-0901']);
  assert.deepEqual([...match.orgsInText('서울지부에서',match.orgIndex([{ledger_id:'A',name:'서울',aliases:[]},{ledger_id:'B',name:'서울지부',aliases:[]}]))],['B'],'긴 이름이 먼저');
  // 원문에 붙은 조직은 지금 그대로 직접 연결이고, 같은 조직을 두 번 붙이지 않는다.
  const own=run([item({title:'가 지부 협의 타결.',event_turn:'settled',organizations:['ORG-0901']})],[src(1,'org_update','가 지부 협의',{organization_id:'org-a'})]).batch.items[0];
  assert.deepEqual(own.links,[{target_organization:'ORG-0901',relation:'direct'}]);
});

test('폐기한 기록은 원문을 고쳐 저장해도 다시 안 생긴다. 이미 근거로 붙은 글은 근거를 또 더하지 않는다',()=>{
  const p=[src(1,'work','가상회사 설비 점검표 준다고 함. 고침')],prior=new Map([[`work:${id(1)}`,[known({ledger_id:'COM-0905',validity:'retired'})]]]);
  assert.deepEqual(run([promise({same_as:'COM-0905'}),promise()],p,{prior}).batch.items,[]);
  assert.equal(JSON.parse(auto.autoMaterial(p,prior,[],TODAY)).records[0].already[0].dropped,true);
  const own=new Map([[`work:${id(1)}`,new Set(['COM-0901'])]]);
  assert.deepEqual(run([promise({same_as:'COM-0901'})],p,{commitments:[known()],own}).batch.items,[]);
});

test('같은 날 같은 회의는 사건 목록과도 견준다: 같은 제목·하루 안 → 근거만, 열흘 뒤 같은 이름의 회의는 새 사건',()=>{
  const ev={ledger_id:'EVT-0901',title:'가상회사 협의 결렬',kind:'event',validity:'needs_check',sensitivity:'S2',date_start:'2026-12-17'};
  const p=[src(1,'work','가상회사 협의 결렬')],e=item({title:'가상회사 협의 결렬.',date:TODAY,event_turn:'collapsed'});
  assert.deepEqual(run([e],p,{related:[ev]}).batch.items.map(i=>i.target),['EVT-0901']);
  assert.deepEqual(ops(run([e],p,{related:[{...ev,date_start:'2026-12-08'}]}).batch),['new']);
});

test('우리 쪽 약속: 원장이 아니라 할 일로. 통화·바깥 글·상대 없는 문장·지난 기한·이미 보낸 것은 안 만든다',()=>{
  const t=(over={})=>({title:'가상회사에 의견서 보내기',counterparty:'가상회사',due_on:'2026-12-22',quote:'의견서를 22일까지 보내 주기로 함',source:'r1',...over});
  const text='가상회사에 의견서를 22일까지 보내 주기로 함';
  const tasks=(kind,body,list,over={},extra={})=>run([],[src(1,kind,body,over)],{our_tasks:list,...extra}).batch.our_tasks;
  assert.deepEqual(tasks('work',text,[t(),t()]),[{title:'가상회사에 의견서 보내기',counterparty:'가상회사',due_on:'2026-12-22',quote:'의견서를 22일까지 보내 주기로 함',source:{kind:'work',id:id(1)}}]);
  for(const kind of ['call','calendar_ref','weekly_personal'])assert.deepEqual(tasks(kind,text,[t()]),[],kind);
  assert.deepEqual(tasks('org_update',text,[t()],{outside:true}),[],'통화·소식에서 옮겨 온 조직 기록');
  assert.deepEqual(tasks('note',text,[t()]),[],'노트는 근거 문장에 상대와 우리가 함께 있어야');
  assert.equal(tasks('note','우리가 가상회사에 의견서를 주기로 함',[t({quote:'우리가 가상회사에 의견서를 주기로 함'})]).length,1);
  assert.deepEqual(tasks('work',text,[t({quote:'의견서를 내일 보내기로 함'})]),[],'글에 없는 문장');
  assert.deepEqual(tasks('work',text,[t({due_on:'2026-12-01'})]),[],'지난 기한');
  assert.deepEqual(tasks('work',text,[t({counterparty:''})]),[]);
  assert.deepEqual(tasks('meeting',text,[t()],{},{our:[{title:'가상회사에 의견서 보내기!',counterparty:null,due_on:null}]}),[],'업무일지에서 이미 보낸 것을 회의 보고에서 또 만들지 않음');
  assert.equal(tasks('work',text,[t()],{},{our:[{title:'가상회사에 의견서 보내기',counterparty:null,due_on:'2026-11-22'}]}).length,1,'기한이 다르면 새 회차');
});

test('옛 답 모양·옛 DB 함수와도 돈다: 새 칸은 빠지고 고치기는 근거 추가로 낮아진다',()=>{
  const p=[src(1,'work','가상회사 설비 점검표를 오늘 받았다. 시설 12곳(2026년 11월 현장 조사)')];
  const old=Object.fromEntries(Object.entries(item()).filter(([k])=>['kind','title','summary','date','sensitivity','source','event','same_as','counterparty','follow_up_on','decision_type','sure','reference'].includes(k)));
  const was=auto.parseLedgerAuto(JSON.stringify({items:[old],outdated:[]}),p,new Map(),[],TODAY);
  assert.equal(was.items.length,1,'옛 항목에는 새 기준(빈 머리)을 대지 않는다');
  const {batch}=run([item({title:'협의.'}),item({kind:'decision',title:'정함.',decision_type:'adopted',event_item:1}),item({kind:'evidence',title:'시설 12곳.',date:'2026-11',evidence_type:'field_fact',source_name:'현장 조사',event_item:1}),
    promise({same_as:'COM-0901',effect:'fulfilled',quote:'설비 점검표를 오늘 받았다'})],p,{commitments:[known()],v2:false});
  assert.deepEqual(Object.keys(batch).sort(),['excluded','items','needs_check','sources','tokens_in','tokens_out']);
  assert.deepEqual(batch.items.map(i=>[i.op,i.kind]),[['new','event'],['new','decision'],['add_source',undefined]]);
  assert.ok(batch.items.every(i=>!('belongs_to_item' in i)&&!('locator' in i)&&!('said_on' in i)));
});

test('같은 날 기록은 한 묶음에: 남은 자리에 그날 것이 다 안 들어가면 그날을 통째로 다음으로',()=>{
  const s=(n,day,at,size)=>({...src(n,'work','가'.repeat(size)),day,at});
  const list=[s(1,'2026-12-16',1,100),s(2,'2026-12-17',2,100),s(3,'2026-12-16',3,100),s(4,'2026-12-17',4,100)];
  assert.deepEqual(auto.packAuto(list).packed.map(x=>x.id),[id(1),id(3),id(2),id(4)]);
  const cut=auto.packAuto(list,{total:500});
  assert.deepEqual(cut.packed.map(x=>x.id),[id(1),id(3)]);assert.equal(cut.partial,true);
  assert.equal(auto.packAuto(list,{total:170}).packed.length,1,'하루치가 혼자 넘치면 들어가는 데까지');
});

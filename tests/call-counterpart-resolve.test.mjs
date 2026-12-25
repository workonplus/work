import test from 'node:test';
import assert from 'node:assert/strict';

// CALLNAME(요청 #4503): 통화 상대 이름 확정 규칙. 사람·조직 이름은 모두 지어낸 것이다.
const mod=await import('../supabase/functions/_shared/call-counterpart.mjs');
const {resolveCallCounterpart,parseContact,personPart,counterpartText,isPersonName,COUNTERPART_BASES,COUNTERPART_BASIS_LABEL}=mod;

const ORG={id:'d0000000-0000-4000-8000-000000000001',name:'가상노동조합',aliases:['가상노조']};
const ORG2={id:'d0000000-0000-4000-8000-000000000002',name:'예시지부',aliases:[]};
const ORGS=[ORG,ORG2];
const AT=Date.parse('2026-12-15T05:00:00Z');
const iso=ms=>new Date(ms).toISOString();

test('연락처 이름이 사람 이름이면 확정(확신 높음, 근거 연락처 이름)',()=>{
  const r=resolveCallCounterpart({contact:'홍길동',analysis:null,orgs:ORGS,atMs:AT});
  assert.equal(r.name,'홍길동');assert.equal(r.basis,'contact');assert.equal(r.confidence,'high');assert.equal(r.conflict,false);
  assert.equal(counterpartText(r),'홍길동');
});

test('소속 접두사: 가상노조 홍길동 → 소속 가상노조(담당조직 정식 이름)·이름 홍길동',()=>{
  const c=parseContact('가상노조 홍길동',ORGS);
  assert.equal(c.name,'홍길동');assert.equal(c.orgText,'가상노조');assert.equal(c.org?.id,ORG.id);
  const r=resolveCallCounterpart({contact:'가상노조 홍길동 위원장',orgs:ORGS,atMs:AT});
  assert.equal(r.name,'홍길동');assert.equal(r.role,'위원장');assert.equal(r.org?.id,ORG.id);
  assert.equal(counterpartText(r),'가상노동조합 홍길동 위원장');
  // 담당조직 목록에 없는 소속은 사용자가 붙인 글 그대로(조직 연결은 없음).
  const r2=resolveCallCounterpart({contact:'가상상사 김가상',orgs:ORGS,atMs:AT});
  assert.equal(r2.org,null);assert.equal(counterpartText(r2),'가상상사 김가상');
  // 직책이 붙어 있는 연락처
  assert.deepEqual(personPart('이가상위원장'),{name:'이가상',role:'위원장'});
});

// 2026-12-16 사용자 결정(요청 #4503): 통화 무렵 캘린더 일정은 상대 이름 재료가 아니다(틀릴 확률이 높다).
test('번호만인 연락처: 통화 무렵 일정을 줘도 상대를 정하지 않는다(일정은 재료가 아님)',()=>{
  const cal=[{start:iso(AT-30*60000),end:iso(AT+30*60000),title:'교섭 일정 협의',people:['박가상']}];
  const r=resolveCallCounterpart({contact:'010-0000-0000',analysis:{name:'',role:'',unsure:true},calendar:cal,orgs:ORGS,atMs:AT});
  assert.equal(r.name,'');assert.equal(r.basis,null);assert.equal(counterpartText(r),null);
  // 분석 본문 이름이 일정 제목에 나와도 일정 때문에 확정하지 않는다(확인필요면 모름 그대로, 아니면 분석 본문·확신 낮음)
  const many=[{start:iso(AT),end:iso(AT+3600000),title:'최가상 면담',people:['박가상','정가상']}];
  assert.equal(resolveCallCounterpart({contact:'01000000000',analysis:{name:'최가상',role:'국장',unsure:true},calendar:many,orgs:ORGS,atMs:AT}).basis,null);
  const low=resolveCallCounterpart({contact:'01000000000',analysis:{name:'최가상',role:'국장',unsure:false},calendar:many,orgs:ORGS,atMs:AT});
  assert.equal(low.basis,'analysis');assert.equal(low.confidence,'low');
  assert.equal(mod.calendarNear,undefined,'일정 맞추기 함수는 없다');
});

test('번호만 + 분석 이름이 최근 텔레그램 보낸 이 하나와 맞으면 확정(근거 텔레그램 대화)',()=>{
  const r=resolveCallCounterpart({contact:'01000000000',analysis:{name:'한가상',role:'',unsure:true},telegram:['한가상 지부장','오가상'],orgs:ORGS,atMs:AT});
  assert.equal(r.name,'한가상');assert.equal(r.basis,'telegram');
  // 맞는 사람이 없으면, 분석이 확인필요라 모름
  const r2=resolveCallCounterpart({contact:'01000000000',analysis:{name:'한가상',unsure:true},telegram:['오가상'],atMs:AT});
  assert.equal(r2.basis,null);assert.equal(r2.confidence,'none');
});

test('분석 본문과 어긋나면 연락처 이름이 이기고 어긋남 표시',()=>{
  const r=resolveCallCounterpart({contact:'예시지부 홍길동',analysis:{name:'홍길순',role:'부장',unsure:false},orgs:ORGS,atMs:AT});
  assert.equal(r.name,'홍길동');assert.equal(r.basis,'contact');assert.equal(r.conflict,true);
  assert.equal(r.role,'','분석의 직책은 다른 사람 것이라 붙이지 않는다');
  assert.equal(counterpartText(r),'예시지부 홍길동');
  // 같은 사람이면 분석의 직책을 붙인다
  const same=resolveCallCounterpart({contact:'홍길동',analysis:{name:'홍길동',role:'부장'},atMs:AT});
  assert.equal(counterpartText(same),'홍길동 부장');assert.equal(same.conflict,false);
});

test('모름: 번호만, 일정·텔레그램 없음, 분석 확인필요 → 확인필요(null). 분석만 있으면 근거 분석 본문(확신 낮음)',()=>{
  const r=resolveCallCounterpart({contact:'01000000000',analysis:{name:'',unsure:true},atMs:AT});
  assert.equal(r.basis,null);assert.equal(counterpartText(r),null);
  const none=resolveCallCounterpart({});
  assert.equal(none.basis,null);
  const a=resolveCallCounterpart({contact:'01000000000',analysis:{name:'서가상',role:'기자',unsure:false},atMs:AT});
  assert.equal(a.basis,'analysis');assert.equal(a.confidence,'low');assert.equal(counterpartText(a),'서가상 기자');
});

test('호칭·관계·소속만 있는 연락처는 사람 이름으로 확정하지 않는다',()=>{
  for(const w of ['엄마','친구','가상의원실','고객센터'])assert.equal(parseContact(w,ORGS).name,'',w);
  assert.equal(isPersonName('위원장'),false);
  const r=resolveCallCounterpart({contact:'가상의원실',analysis:{name:'윤가상',role:'보좌관'},atMs:AT});
  assert.equal(r.basis,'analysis');assert.equal(counterpartText(r),'가상의원실 윤가상 보좌관');
});

test('근거 낱말 표는 DB 허용 값과 같다',()=>{
  assert.deepEqual([...COUNTERPART_BASES],['contact','calendar','telegram','analysis']);
  for(const b of COUNTERPART_BASES)assert.ok(COUNTERPART_BASIS_LABEL[b]);
});

test('화면 근거 글: 서버 근거 낱말 → "근거: …", 사용자가 고친 상대·상대 없음·모르는 낱말은 빈 글. 낱말 표는 서버와 같다',async()=>{
  const {counterpartBasisText,COUNTERPART_BASIS_LABEL:APP}=await import('../app/feed-model.mjs');
  assert.deepEqual({...APP},{...COUNTERPART_BASIS_LABEL});
  assert.equal(counterpartBasisText({counterpart:'홍길동',counterpart_basis:'contact'}),'근거: 연락처 이름');
  assert.equal(counterpartBasisText({counterpart:'홍길동',counterpart_basis:'calendar'}),'근거: 일정');
  assert.equal(counterpartBasisText({counterpart:'홍길동',counterpart_basis:'telegram'}),'근거: 텔레그램 대화');
  assert.equal(counterpartBasisText({counterpart:'홍길동',counterpart_basis:'analysis'}),'근거: 분석 본문');
  assert.equal(counterpartBasisText({counterpart:'홍길동',counterpart_basis:'contact',edited:{counterpart:true}}),'');
  assert.equal(counterpartBasisText({counterpart:null,counterpart_basis:'contact'}),'');
  assert.equal(counterpartBasisText({counterpart:'홍길동',counterpart_basis:'guess'}),'');
  assert.equal(counterpartBasisText({counterpart:'홍길동'}),'');
});

test('제목의 사람은 상대 칸과 같은 사람(요청 #4723): 틀린 이름·직함을 바꾸고 조직·주제·맞는 제목은 그대로',async()=>{
  const {callTitlePerson:t}=await import('../supabase/functions/_shared/call-counterpart.mjs');
  const who={name:'홍길동',role:'부장',wrong:''};
  assert.equal(t('예시지부 · 김가상 국장 · 자료 요청',who),'예시지부 · 홍길동 부장 · 자료 요청');
  assert.equal(t('예시지부 · 김가상국장 · 자료 요청',who),'예시지부 · 홍길동 부장 · 자료 요청');
  assert.equal(t('예시지부 · 김가상 · 자료 요청',{name:'홍길동'}),'예시지부 · 홍길동 · 자료 요청');
  assert.equal(t('예시지부 김가상 · 자료 요청',{...who,wrong:'김가상'}),'예시지부 홍길동 부장 · 자료 요청');
  for(const same of ['예시지부 · 홍길동 국장 · 김가상 국장 건','홍길동부장 · 자료 요청','예시지부 · 자료 요청','서울시 · 자료 요청','김가상 국장 자료 요청'])assert.equal(t(same,who),same,same);
  assert.equal(t('예시지부 · 김가상 국장 · 자료 요청',null),'예시지부 · 김가상 국장 · 자료 요청');
});

test('제목의 직책·부서·일감 낱말은 사람이 아니다: 혼자 선 직책을 이름+직책으로 가르지 않고, 확실한 이름만 바꾼다',async()=>{
  const {callTitlePerson:t,personPart,sureName}=await import('../supabase/functions/_shared/call-counterpart.mjs');
  const who={name:'홍길동',role:'부장',wrong:''};
  for(const same of ['가상노조 · 부위원장 · 회의','가상노조 · 수석부위원장 · 회의','가상노조 · 사무처장 · 회의','가상노조 · 정책국장 · 일정','가상노조 · 조직부장 · 일정',
    '가상노조 · 교섭 · 일정 협의','가상노조 · 정책 국장 · 일정','가상노조 · 성과급 · 협의','가상노조 · 교섭위원 · 일정','가상노조 · 유가족 대표 · 면담','가상노조 · 이용자 · 상담',
    '가상노조 · 예시지부장 · 회의','가상노조 · 상임부위원장 · 회의'])assert.equal(t(same,who),same,same);
  // 확실한 이름은 전처럼 바꾼다(붙은 직책·뒤 직책·혼자 선 이름·두 글자 성).
  assert.equal(t('가상노조 · 김가상 수석부위원장 · 회의',who),'가상노조 · 홍길동 부장 · 회의');
  assert.equal(t('가상노조 · 김가상부위원장 · 회의',who),'가상노조 · 홍길동 부장 · 회의');
  assert.equal(t('가상노조 · 남궁가상 · 회의',who),'가상노조 · 홍길동 부장 · 회의');
  // 분석이 상대로 본 이름(wrong)은 두 글자여도 그 이름 그대로 바꾼다.
  assert.equal(t('가상노조 · 가상 국장 · 회의',{...who,wrong:'가상'}),'가상노조 · 홍길동 부장 · 회의');
  assert.equal(t('가상노조 · 부위원장 · 회의',{...who,wrong:'부위'}),'가상노조 · 부위원장 · 회의');
  for(const w of ['부위원장','수석부위원장','사무처장','위원장'])assert.deepEqual(personPart(w),{name:'',role:''},w);
  assert.deepEqual(personPart('김가상부위원장'),{name:'김가상',role:'부위원장'});
  assert.deepEqual(['김가상','김가상국장','남궁가상','교섭','성과','정책','부위원장','예시지부장','가상','조직부'].map(sureName),['김가상','김가상','남궁가상','','','','','','','']);
});

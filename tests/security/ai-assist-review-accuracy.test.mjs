import test from 'node:test';
import assert from 'node:assert/strict';

// 돌아보기 정확도(요청 4878, 사용자 지적 2026-12-21): 같은 일은 주·달·그림·이야기에서 같은 날짜로, 오늘·앞날 일을 한 일로 쓰지 않기,
// 같은 때의 그림 줄을 이야기가 빠뜨리지 않기, 같은 조직은 한 줄. 이름·글은 모두 가짜.
const rr = await import('../../supabase/functions/ai-assist/review-report.ts');

const TODAY = '2026-12-21', MONTH = rr.reviewPeriodOf('month', '2026-12-01'), WEEK = rr.reviewPeriodOf('week', '2026-12-20');
const org = (day, lane, text) => ({kind:'org', day, name:lane, lane, text});
const rows = (period, records, events = [], stages = [], orgs = []) => rr.reviewLanes(period, records, events, TODAY, orgs, stages).lanes
  .map(l => `${l.name} | ${l.marks.map(m => `${m.kind}${m.plan ? '?' : ''}${m.from.slice(5)}${m.to > m.from ? '~' + m.to.slice(8) : ''}`).join(' ')}`);

test('같은 투표: 나중에 날짜 하나(결과 공고 날)로 다시 적어도 앞서 적은 기간 그대로, 주와 달이 같다', () => {
  const recs = [org('2026-12-03', '가상 노조', '12.25~27 임단협 찬반투표 예정'), org('2026-12-19', '가상 노조', '27일 투표 결과 공고 예정')];
  assert.deepEqual(rows(WEEK, recs), ['가상 노조 | vote?12-25~27']);
  assert.deepEqual(rows(MONTH, recs), ['가상 노조 | vote?12-25~27']);
  // 기간 밖 날짜로 다시 적은 것은 미뤄진 것(가장 늦게 적은 것)
  assert.deepEqual(rows(WEEK, [...recs, org('2026-12-20', '가상 노조', '투표 일정 12/29~30로 바뀜, 투표 예정')]), ['가상 노조 | vote?12-29~30']);
});

test('같은 투표: 주와 달이 같은 기록을 읽는다(주도 그 달 1일의 두 주 앞부터)', () => {
  assert.equal(rr.laneReadFrom(WEEK.from), rr.laneReadFrom(MONTH.from));
  assert.equal(rr.laneReadFrom('2026-12-20'), '2026-11-17');
});

test('같은 투표: 조직 단계·일정의 날이 기록 글과 다르면 기록 글대로 그리고 묻는다', () => {
  const recs = [org('2026-12-03', '가상 노조', '12.25~27 임단협 찬반투표 예정')];
  const stage = [{lane:'가상 노조', name:'임단협 찬반투표', day:'2026-12-27', to:'2026-12-30', ending:false}];
  const ev = [{day:'2026-12-27', to:'2026-12-30', time:'', title:'가상 노조 찬반투표', skip:false}];
  for (const period of [WEEK, MONTH]) {
    assert.deepEqual(rows(period, recs, [], stage), ['가상 노조 | vote?12-25~27']);
    assert.deepEqual(rows(period, recs, ev), ['가상 노조 | vote?12-25~27']);
  }
  // 겹치지도 않으면 묻는다
  const apart = [{...stage[0], day:'2026-12-28'}], l = rr.reviewLanes(WEEK, recs, [], TODAY, [], apart);
  assert.deepEqual(rows(WEEK, recs, [], apart), ['가상 노조 | vote?12-25~27']);
  assert.match(l.asks[0]?.why ?? '', /기록에는 25~27일, 조직 단계에는 28~30일/);
  // 기록 글이 없으면 단계 날짜로
  assert.deepEqual(rows(WEEK, [], [], stage), ['가상 노조 | vote?12-27~30']);
});

test('같은 조직: 다른 이름·짧은 이름으로 적힌 줄도 한 줄', () => {
  const orgs = [{name:'가상교통노동조합', short:'가상교통', names:['가상교통', '가상지하철']}];
  const recs = [org('2026-12-11', '가상교통노동조합', '잠정합의함'), org('2026-12-15', '가상지하철 임단협', '12.25~27 찬반투표 예정')];
  const l = rr.reviewLanes(MONTH, recs, [], TODAY, orgs, []);
  assert.deepEqual(l.lanes.map(x => x.name), ['가상교통']);
  assert.deepEqual(l.lanes[0].marks.map(m => m.kind), ['ok', 'vote']);
});

test('오늘 일: 결과가 적히지 않은 오늘의 투표를 한 일로 쓰지 않는다, 결과가 있으면 쓴다, 예정 말은 된다', () => {
  const c = text => ({period:MONTH, today:TODAY, lanes:{lanes:[], told:[]}, material:{days:new Map([[TODAY, text]]), diary:new Map()}});
  const plain = c('[조직 기록] 가상 노조: 21일 찬반투표'), done = c('[조직 기록] 가상 노조: 21일 찬반투표 가결');
  assert.equal(rr.sentenceOk('12월 21일에는 가상 노조가 찬반투표를 했다.', plain, [TODAY]), false);
  assert.equal(rr.sentenceOk('가상 노조가 찬반투표를 했다.', plain, [TODAY]), false);
  assert.equal(rr.sentenceOk('12월 21일에는 가상 노조가 찬반투표를 앞두고 있다.', plain, [TODAY]), true);
  assert.equal(rr.sentenceOk('12월 21일에는 가상 노조가 찬반투표를 했다.', done, [TODAY]), true);
  // 지난날 일은 그대로
  assert.equal(rr.sentenceOk('12월 20일 가상 노조가 찬반투표를 했다.', {...plain, material:{days:new Map([['2026-12-20', '찬반투표']]), diary:new Map()}}, ['2026-12-20']), true);
});

const LANES = {lanes:[
  {name:'가상 노조', status:'투표', marks:[{kind:'vote', from:'2026-12-20', to:'2026-12-20', plan:false}]},
  {name:'나상 노조', status:'21~22일 투표', marks:[{kind:'vote', from:'2026-12-21', to:'2026-12-22', plan:true}]},
  {name:'다상 노조', status:'21~23일 투표', marks:[{kind:'vote', from:'2026-12-21', to:'2026-12-23', plan:true}]},
  {name:'라상 노조', status:'합의', marks:[{kind:'ok', from:'2026-12-08', to:'2026-12-08', plan:false}]},
]};
test('같은 때 그림 줄: 이야기가 빠뜨린 줄을 한 문장으로 묶어 더한다, 이미 쓴 줄은 다시 쓰지 않는다', () => {
  const slot = {from:'2026-12-20', to:'2026-12-21'};
  assert.equal(rr.laneCover(slot, LANES, '20일 가상 노조가 찬반투표를 했다.'), '나상 노조(21~22일)·다상 노조(21~23일)는 투표를 앞두고 있다.');
  assert.equal(rr.laneCover(slot, LANES, ''), '가상 노조는 20일에 투표했다. 나상 노조(21~22일)·다상 노조(21~23일)는 투표를 앞두고 있다.');
  assert.equal(rr.laneCover(slot, LANES, '가상 노조, 나상 노조, 다상 노조 모두'), '');
  const same = {lanes:[LANES.lanes[1], {...LANES.lanes[2], marks:[{kind:'vote', from:'2026-12-21', to:'2026-12-22', plan:true}]}]};
  assert.equal(rr.laneCover(slot, same, ''), '나상 노조·다상 노조는 21~22일 투표를 앞두고 있다.');
  assert.equal(rr.laneCover({from:'2026-12-13', to:'2026-12-19'}, LANES, ''), '', '그 기간에 없는 줄은 쓰지 않는다');
});

test('같은 때 그림 줄: 서버는 이야기 글을 그대로 두고(채우기는 화면이 그릴 때, 뺀 줄이 바로 빠지게), 그림 줄은 돌려준다', () => {
  const diary = (day, text) => ({kind:'diary', day, name:'', text});
  const records = [diary('2026-12-20', '빨래를 했다.'), org('2026-12-20', '가상 노조', '20일 찬반투표 진행')];
  const material = rr.reviewMaterial(MONTH, records, [], TODAY);
  const ctx = {period:MONTH, today:TODAY, lanes:{...LANES, told:[], asks:[], together:null, votes:[], headline:'', from:MONTH.laneFrom, to:MONTH.to, now:TODAY}, material};
  const facts = [{id:1, day:'2026-12-20', text:'20일 가상 노조가 찬반투표를 했다.', who:'other', kind:'work', big:2, plan:false}, {id:2, day:'2026-12-20', text:'빨래를 했다.', who:'me', kind:'life', big:1, plan:false}];
  const raw = JSON.stringify({titles:[], lead:[], weeks:[{from:'2026-12-20', title:'', p1:[{text:'20일 가상 노조가 찬반투표를 했다.', facts:[1]}], p2:[{text:'빨래를 했다.', facts:[2]}]}], asks:[]});
  const r = rr.parseReviewReport(raw, {...ctx, facts, week:[], source:new Map(), fill:new Map(), asks:[]});
  const w = r.weeks.find(x => x.from === '2026-12-20');
  assert.equal(w.text[0], '20일 가상 노조가 찬반투표를 했다.');
  assert.equal(rr.laneCover(w, LANES, w.text.join(' ')), '나상 노조(21~22일)·다상 노조(21~23일)는 투표를 앞두고 있다.');
});

test('합의 낱말(이슈 4879): 합의안을 도출·잠정합의안 도출·잠정합의안을 마련은 합의, 합의안 검토·제시 요구는 아니다', () => {
  for (const text of ['합의안을 도출함', '잠정합의안 도출', '잠정합의안을 도출', '잠정 합의안을 마련했다', '합의안이 확정됨'])
    assert.deepEqual(rows(MONTH, [org('2026-12-10', '가상 노조', text)]), ['가상 노조 | ok12-10'], text);
  for (const text of ['합의안 검토', '합의안 제시 요구', '합의안 타결 시도', '합의안을 작성하여 제출'])
    assert.deepEqual(rows(MONTH, [org('2026-12-10', '가상 노조', text)]), [], text);
});

// ---- 2차(사용자 지적 2026-12-21: 실제 27~30일 투표가 주간에 '27일'로, 그 주 찬반투표가 그림에서 빠짐) ----
test('날짜 하나로 적은 기록이 조직 단계·일정의 기간 안이면 기간을 쓴다(주·달 같다)', () => {
  const recs = [org('2026-12-18', '가상 노조', '27일 찬반투표 예정')];
  const stage = [{lane:'가상 노조', name:'임단협 찬반투표', day:'2026-12-27', to:'2026-12-30', ending:false}];
  const ev = [{day:'2026-12-27', to:'2026-12-30', time:'', title:'가상 노조 찬반투표', skip:false}];
  for (const period of [WEEK, MONTH]) {
    assert.deepEqual(rows(period, recs, [], stage), ['가상 노조 | vote?12-27~30']);
    assert.deepEqual(rows(period, recs, ev), ['가상 노조 | vote?12-27~30']);
  }
  assert.equal(rr.reviewLanes(WEEK, recs, ev, TODAY).to, '2026-12-30', '주 밖으로 뻗는 기간은 자르지 않고 그림을 넓힌다');
});

test('오늘 적은 날짜 없는 찬반투표(결과 말 없음)는 그날 투표로 그린다, 오늘 적은 합의는 그대로', () => {
  assert.deepEqual(rows(WEEK, [org(TODAY, '나상 노조', '임단협 잠정합의안 찬반투표')]), ['나상 노조 | vote?12-21']);
  assert.deepEqual(rows(WEEK, [org(TODAY, '나상 노조', '찬반투표 진행')]), ['나상 노조 | vote12-21']);
  assert.deepEqual(rows(WEEK, [org(TODAY, '나상 노조', '잠정합의함')]), ['나상 노조 | ok12-21']);
});

test('뺀 줄·표시: 그림·글 재료(told)·찬성률에서 모두 빠진다', () => {
  const recs = [org('2026-12-11', '가상 노조', '잠정합의함. 12/23~24 찬반투표 예정'), org('2026-12-11', '나상 노조', '잠정합의함')];
  const all = rr.reviewLanes(MONTH, recs, [], TODAY);
  assert.deepEqual(all.together, {day:'2026-12-11', n:2});
  const lane = rr.reviewLanes(MONTH, recs, [], TODAY, [], [], ['나상 노조']);
  assert.deepEqual(lane.lanes.map(l => l.name), ['가상 노조']); assert.equal(lane.together, null); assert.ok(!lane.told.some(t => t.text.includes('나상')));
  const mark = rr.reviewLanes(MONTH, recs, [], TODAY, [], [], ['가상 노조|vote|2026-12-23|2026-12-24']);
  assert.deepEqual(mark.lanes.find(l => l.name === '가상 노조').marks.map(m => m.kind), ['ok']); assert.ok(!mark.told.some(t => /투표/.test(t.text)));
  const ok = rr.parseReviewReportRequest({kind:'review_report', unit:'week', from:'2026-12-20', diary:true, events:[], hide:['가상 노조']});
  assert.deepEqual(ok.hide, ['가상 노조']);
  assert.deepEqual(rr.parseReviewReportRequest({kind:'review_report', unit:'week', from:'2026-12-20', diary:true, events:[]}).hide, []);
});

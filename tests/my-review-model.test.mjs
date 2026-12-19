// MY-주간월간정리 1단계(요청 #4182, docs/design/my-week-month.md): 한 주 돌아보기 노트의 규칙(주 계산·타임라인·사람 글 지키기·제안·표시 모양). 가짜 자료만.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../app/my-review-model.mjs';

const text = c => c.map(M.nodeText);
const mat = () => ({
  events:[
    {id:'e1', calendarId:'c1', title:'A사업 협의', start:'2026-12-08T05:00:00Z', end:'2026-12-08T06:00:00Z', location:'본사 회의실'},
    {id:'e2', calendarId:'c1', title:'A사업 현장 방문', start:'2026-12-11T02:00:00Z', end:'2026-12-11T03:00:00Z', location:'본사 회의실'},
    {id:'e3', calendarId:'c1', title:'주간 회의', start:'2026-12-07T01:00:00Z', end:'2026-12-07T01:30:00Z'},
  ],
  meetings:[{id:'m1', name:'A사업 현장 방문', at:'2026-12-11T02:00:00Z'}, {id:'m2', name:'B행사 준비 모임', at:'2026-12-09T06:00:00Z'}],
  orgs:[{id:'o1', org:'가상지부', at:'2026-12-07T05:00:00Z', text:'상반기 계획 공유'}],
  projects:[{id:'p1', project:'A사업', day:'2026-12-09', text:'진행 점검'}, {id:'p2', project:'A사업', day:'2026-12-11', text:'현장 확인'}],
  work:[{day:'2026-12-07', lines:['자료 정리, 보고 양식 수정']}],
  diary:[{day:'2026-12-06', text:'산책하고 장 봄. 오후엔 책 정리'}, {day:'2026-12-09', text:null}],
  photos:{'2026-12-06':23, '2026-12-08':6},
  forget:2,
  calls:[{day:'2026-12-08', title:'가상 통화'}], telegram:[{day:'2026-12-08', text:'가상 메시지'}],
});

test('주: 일요일 시작 · 이름은 토요일이 든 달의 몇째 주 · 연·월 폴더도 토요일', () => {
  const w = M.reviewWeek('2026-12-12');
  assert.deepEqual([w.from, w.to, w.title, w.yearFolder, w.monthFolder], ['2026-12-06', '2026-12-12', '12월 2주 (12/6–12/12)', '2026년', '12월']);
  assert.equal(M.reviewWeek('2026-12-06').from, '2026-12-06');
  assert.equal(M.reviewWeek('2026-12-01').title, '12월 1주 (11/29–12/5)', '달을 걸친 주는 토요일 달');
  assert.equal(M.reviewWeek('2026-11-02').title, '11월 1주 (11/1–11/7)');
  const y = M.reviewWeek('2026-12-31');
  assert.deepEqual([y.title, y.yearFolder, y.monthFolder], ['1월 1주 (12/27–1/2)', '2027년', '1월'], '해를 걸친 주');
  assert.equal(M.lastWeekOf('2026-12-13').from, '2026-12-06');
  assert.equal(M.lastWeekOf('2026-12-14').from, '2026-12-06');
  assert.equal(M.weekOver(w, '2026-12-12'), false);
  assert.equal(M.weekOver(w, '2026-12-13'), true);
  assert.deepEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-19'].map(M.homeLineDay), [true, true, false, false], '홈 한 줄은 일·월요일만');
  assert.throws(() => M.reviewWeek('2026-02-30'));
});

test('타임라인: 날짜순·시각순, 같은 날 같은 제목 사업 보고는 일정 아래 한 줄, 잠근 하루 기록은 글 없이, 통화·텔레그램은 넣지 않음', () => {
  const tl = M.buildTimeline(mat(), '2026-12-06');
  assert.equal(tl.days.length, 7);
  assert.deepEqual(tl.days.map(d => d.label), ['12/6 일', '12/7 월', '12/8 화', '12/9 수', '12/10 목', '12/11 금', '12/12 토']);
  const mon = tl.days[1].items.map(i => [i.k, i.time, i.text]);
  assert.deepEqual(mon[0], ['event', '10:00', '주간 회의']);
  assert.ok(mon.some(([k, , t]) => k === 'org' && t === '가상지부 · 상반기 계획 공유'));
  const fri = tl.days[5].items;
  assert.equal(fri.filter(i => i.k === 'event').length, 1);
  assert.equal(fri.filter(i => i.k === 'meeting').length, 0, '일정과 겹친 사업 보고는 따로 줄을 만들지 않음');
  assert.equal(fri[0].report, true);
  assert.equal(tl.days[3].items.find(i => i.k === 'diary').text, '하루 기록', '잠근 하루 기록은 글 없이');
  const all = JSON.stringify(tl);
  assert.ok(!all.includes('가상 통화') && !all.includes('가상 메시지'));
  assert.deepEqual(tl.counts, {events:3, records:6, diaryDays:2, photos:29}, '사업 보고 1 + 일정 아래 사업 보고 1 + 조직 1 + 사업 2 + 업무 1');
  assert.deepEqual(tl.top, [['본사 회의실', 2], ['A사업', 2]], '두 번 이상 나온 것만(같은 수는 한글 이름 차례)');
  assert.equal(M.countsLine(tl.counts), '일정 3 · 기록 6 · 하루 기록 2일 · 사진 29');
});

test('본문: 날마다 굵은 머리 한 줄 + 줄, 빈 날은 \'12/10 목 · 기록 없음\' 한 줄, 끝에 \'내가 덧붙인 것\' 자리', () => {
  const r = M.rebuildWeek({week:M.reviewWeek('2026-12-06'), materials:mat(), today:'2026-12-13', now:new Date('2026-12-13T00:12:00Z')});
  const c = r.doc.doc.content, t = text(c);
  assert.equal(r.doc.v, 'ed1');
  assert.equal(c[0].type, 'paragraph'); assert.equal(c[0].content[0].marks[0].type, 'strong'); assert.equal(t[0], M.FLOW_HEAD, '줄기가 있으면 본문 맨 위에 흐름');
  assert.equal(t[2], '12/6 일', '흐름 줄 아래에 날짜별 타임라인 그대로');
  assert.ok(t.includes('◷ 14:00 A사업 협의'));
  assert.ok(t.includes('▣ ↳ 사업 보고 있음'));
  assert.ok(t.includes(`12/10 목 · ${M.REVIEW_EMPTY_DAY}`), '빈 날은 머리 한 줄');
  assert.deepEqual(t.slice(-2), [M.REVIEW_MINE, '']);
  assert.equal(r.meta.final, true, '주가 끝난 뒤 처음 만들면 굳힘');
  assert.equal(r.meta.blocks.length, c.length);
  assert.equal(r.meta.made_at, '2026-12-13T00:12:00.000Z');
  assert.equal(M.rebuildWeek({week:M.reviewWeek('2026-12-06'), materials:mat(), today:'2026-12-10'}).meta.final, false, '이번 주는 굳히지 않음');
});

test('다시 만들기: 안 고친 만든 줄만 바뀌고, 사람이 넣은 글·고친 줄은 그 자리에, 지운 만든 줄은 되살리지 않음', () => {
  const week = M.reviewWeek('2026-12-06');
  const first = M.rebuildWeek({week, materials:mat(), today:'2026-12-10'});
  const c = first.doc.doc.content.slice();
  const at = s => c.findIndex(n => M.nodeText(n) === s);
  c.unshift({type:'paragraph', content:[{type:'text', text:'맨 앞 메모'}]});
  c.splice(at('◷ 14:00 A사업 협의') + 1, 0, {type:'paragraph', content:[{type:'text', text:'날짜 사이에 쓴 글'}]});
  c[at('· 자료 정리, 보고 양식 수정')] = {type:'paragraph', content:[{type:'text', text:'· 자료 정리 (내가 고침)'}]};
  c.splice(at('◆ 가상지부 · 상반기 계획 공유 · 조직 기록'), 1); // 사람이 지움
  c[c.length - 1] = {type:'paragraph', content:[{type:'text', text:'다음 주엔 목요일 비워 두기'}]};
  const old = {doc:{v:'ed1', doc:{type:'doc', content:c}}, metadata:{review:first.meta}};
  const more = {...mat(), work:[{day:'2026-12-07', lines:['자료 정리, 보고 양식 수정', '새로 쓴 업무 한 줄']}], events:[...mat().events, {id:'e9', title:'새 일정', start:'2026-12-10T01:00:00Z', end:'2026-12-10T02:00:00Z'}]};
  const again = M.rebuildWeek({week, materials:more, old, today:'2026-12-13'});
  const t = text(again.doc.doc.content);
  assert.equal(t[0], '맨 앞 메모');
  assert.equal(t.indexOf('날짜 사이에 쓴 글'), t.indexOf('◷ 14:00 A사업 협의') + 1, '날짜 사이 글은 그 날 아래');
  assert.ok(t.includes('· 자료 정리 (내가 고침)'));
  assert.ok(!t.includes('· 자료 정리, 보고 양식 수정'), '고친 줄의 원래 글을 다시 넣지 않음');
  assert.ok(t.includes('· 새로 쓴 업무 한 줄'), '새 기록은 들어옴');
  assert.ok(!t.some(s => s.startsWith('◆ 가상지부')), '지운 만든 줄은 되살리지 않음');
  assert.ok(t.includes('◷ 10:00 새 일정'));
  assert.equal(t[t.indexOf('12/10 목') + 1], '◷ 10:00 새 일정', '빈 날 머리(안 고친 것)는 새 내용으로 바뀜');
  assert.ok(!t.includes(`12/10 목 · ${M.REVIEW_EMPTY_DAY}`));
  assert.equal(t.filter(s => s === '12/10 목').length, 1);
  assert.equal(t.at(-1), '다음 주엔 목요일 비워 두기');
  assert.ok(t.indexOf(M.REVIEW_MINE) < t.indexOf('다음 주엔 목요일 비워 두기'));
  // 한 번 더 만들어도 같은 모양(사람 글 두 번 들어가지 않음)
  const third = M.rebuildWeek({week, materials:more, old:{doc:again.doc, metadata:{review:again.meta}}, today:'2026-12-13'});
  assert.deepEqual(text(third.doc.doc.content), t);
});

test('제안: 지난 2주 안의 지난 날만(오늘 뺌) · 결과 없는 회의 → 사진 많은데 기록 없음 → 평일 빈 날 → 잊지 말기 · 5개까지 · 그만 보기 뺌', () => {
  const tl = M.buildTimeline({...mat(), photos:{'2026-12-06':23, '2026-12-12':9}, diary:[]}, '2026-12-06');
  const s = M.reviewSuggests(tl, {today:'2026-12-13', forget:2});
  assert.deepEqual(s.map(x => x.key), ['ev:e3', 'ev:e1', 'ph:2026-12-06', 'ph:2026-12-12', 'em:2026-12-10'], '5개에서 자름(잊지 말기는 넘침)');
  assert.equal(s[1].text, '12/8 화 A사업 협의 — 결과를 남길까요?');
  assert.deepEqual(s[1].ev, {id:'e1', cal:'c1'});
  assert.equal(M.reviewSuggests(tl, {today:'2026-12-13', forget:2, dismissed:['ev:e3']}).at(-1).key, 'fg');
  assert.ok(!s.some(x => x.key === 'em:2026-12-12'), '주말 빈 날은 권하지 않음');
  assert.ok(!s.some(x => x.key === 'ev:e2'), '사업 보고가 있는 일정은 권하지 않음');
  const said = M.buildTimeline({...mat(), work:[{day:'2026-12-07', lines:['주간 회의 결과 정리']}]}, '2026-12-06');
  assert.ok(!M.reviewSuggests(said, {today:'2026-12-13'}).some(x => x.key === 'ev:e3'), '같은 날 기록에 일정 제목이 있으면 권하지 않음');
  assert.deepEqual(M.reviewSuggests(tl, {today:'2026-12-10', forget:0}).map(x => x.key), ['ev:e3', 'ev:e1', 'ph:2026-12-06'], '오늘(12/10)과 그 뒤 날은 빼고');
  assert.deepEqual(M.reviewSuggests(tl, {today:'2026-12-30', forget:0}), [], '14일 지난 주는 권하지 않음');
  assert.equal(M.reviewSuggests(tl, {today:'2026-12-13', forget:2, dismissed:['ev:e3', 'ev:e1']})[0].key, 'ph:2026-12-06');
  const many = M.buildTimeline({}, '2026-12-06');
  assert.equal(M.reviewSuggests(many, {today:'2026-12-13', forget:3}).length, M.SUGGEST_MAX);
});

test('노트 표시 metadata.review: 일요일 시작 주만, 모르는 칸·틀린 키 버림, 화면은 그만 본 제안을 뺀다', () => {
  assert.equal(M.buildReviewMeta({kind:'week', from:'2026-12-07', to:'2026-12-13'}), null, '월요일 시작은 거절');
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-12-06', to:'2026-12-12'}), null);
  const meta = M.buildReviewMeta({kind:'week', from:'2026-12-06', to:'2026-12-12', final:'yes', blocks:[['d:2026-12-06', 'abcdef01234567'], ['x', 'abcdef01234567'], ['mine', 'zz']], extra:1,
    photos:{'2026-12-06':3, '2026-12-20':5, 'x':1}, suggest:[{key:'fg', kind:'forget', text:'잊지 말기 1개 남음', act:'보기'}, {key:'bad', text:'x'}], dismissed:['fg', 'nope', 'fg']});
  assert.deepEqual(Object.keys(meta), ['v', 'kind', 'from', 'to', 'final', 'blocks', 'gone', 'counts', 'top', 'photos', 'suggest', 'dismissed']);
  assert.equal(meta.final, false);
  assert.deepEqual(meta.blocks, [['d:2026-12-06', 'abcdef01234567']]);
  assert.deepEqual(meta.photos, {'2026-12-06':3});
  assert.deepEqual(meta.suggest.map(s => s.key), ['fg']);
  assert.deepEqual(meta.dismissed, ['fg']);
  assert.deepEqual(M.shownSuggests(meta), []);
  assert.equal(M.isReviewNote({metadata:{review:meta}}), true);
  assert.equal(M.isReviewNote({metadata:{}}), false);
});

test('화면 연결: 노트 화면이 돌아보기 칸 자리를 두고, 홈 칸 끄기 목록에 \'지난주 돌아보기\', 재료 읽기에 통화·텔레그램·원장 없음', () => {
  const notes = readFileSync(new URL('../app/basket-notes.js', import.meta.url), 'utf8');
  assert.match(notes, /data-note-review aria-label="돌아보기" hidden><\/section><div class="basket-read-text/);
  assert.match(notes, /data-note-review-end aria-label="더 쓸 거리" hidden/);
  const data = readFileSync(new URL('../app/my-review-data.js', import.meta.url), 'utf8');
  assert.doesNotMatch(data, /readWeekCalls|app_feed_items|telegram|app_ledger|family/);
  const journal = readFileSync(new URL('../app/journal.js', import.meta.url), 'utf8');
  assert.match(journal, /homeCardOff\('review'\)/);
});

// ---------------------------------------------------------------------------------------------------------------- 2단계: 달·줄기·지금까지
const text2 = r => text(r.doc.doc.content);
const monthMat = () => ({
  events:[
    {id:'w1', calendarId:'c1', title:'주간 회의', start:'2026-12-07T01:00:00Z', end:'2026-12-07T01:30:00Z'},
    {id:'w2', calendarId:'c1', title:'주간 회의', start:'2026-12-14T01:00:00Z', end:'2026-12-14T01:30:00Z'},
    {id:'w3', calendarId:'c1', title:'주간 회의', start:'2026-12-21T01:00:00Z', end:'2026-12-21T01:30:00Z'},
    {id:'s1', calendarId:'c1', title:'외부 협의', start:'2026-12-09T05:00:00Z', end:'2026-12-09T07:00:00Z'},
  ],
  meetings:[],
  orgs:[{id:'o1', org:'가상지부', at:'2026-12-01T05:00:00Z', text:'상반기 계획 공유'}, {id:'o2', org:'가상지부', at:'2026-12-22T05:00:00Z', text:'계획 확정'}],
  projects:[{id:'p1', project:'A사업', day:'2026-12-02', text:'착수'}, {id:'p2', project:'A사업', day:'2026-12-10', text:'중간 점검'}, {id:'p3', project:'A사업', day:'2026-12-23', text:'마무리'}, {id:'p4', project:'B사업', day:'2026-12-10', text:'하루에 두 번'}, {id:'p5', project:'B사업', day:'2026-12-10', text:'같은 날'}, {id:'p6', project:'A 사업 비슷', day:'2026-12-12', text:'비슷한 이름'}],
  work:[], diary:[{day:'2026-12-05', text:'쉬는 날'}], photos:{'2026-12-05':8}, forget:1,
});

test('달: 달력 그대로 1일~말일 · 주 묶음은 달 경계에서 자른 날짜 · 해·2월·1일이 일/토요일인 달 · 이동 · 홈 한 줄은 달 첫 사흘', () => {
  const m = M.reviewMonth('2026-12-19');
  assert.deepEqual([m.kind, m.from, m.to, m.name, m.title, m.yearFolder, m.monthFolder, m.days], ['month', '2026-12-01', '2026-12-31', '12월 한 달', '12월 한 달', '2026년', '12월', 31]);
  assert.deepEqual(m.weeks.map(w => w.range), ['12/1–12/5', '12/6–12/12', '12/13–12/19', '12/20–12/26', '12/27–12/31'], '첫·끝 주는 달 경계에서 자름(12/27~31 포함, 11/29~30 제외)');
  assert.deepEqual(m.weeks.map(w => w.week), ['2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27'], '칩은 그 날짜가 든 실제 주 노트(일요일 시작)로 간다');
  assert.equal(M.reviewMonth('2026-12-01').from, '2026-12-01'); assert.equal(M.reviewMonth('2026-12-31').to, '2026-12-31');
  assert.equal(M.reviewMonth('2026-12-31').title, '12월 한 달'); assert.equal(M.reviewMonth('2027-01-01').title, '1월 한 달');
  assert.equal(M.reviewMonth('2027-01-01').from, '2027-01-01', '12/31과 1/1은 다른 달');
  assert.equal(M.reviewMonth('2027-01-01').yearFolder, '2027년');
  // 2월(28일·29일), 1일이 일요일(2026-02-01)·토요일(2026-08-01)인 달
  const feb = M.reviewMonth('2026-02-10'); assert.deepEqual([feb.to, feb.days, feb.weeks.length, feb.weeks[0].range, feb.weeks.at(-1).range], ['2026-02-28', 28, 4, '2/1–2/7', '2/22–2/28'], '1일이 일요일이면 첫 주가 온전');
  assert.equal(M.reviewMonth('2028-02-10').days, 29);
  const aug = M.reviewMonth('2026-08-15'); assert.deepEqual([aug.weeks[0].range, aug.weeks[0].week, aug.weeks.at(-1).range], ['8/1', '2026-07-26', '8/30–8/31'], '1일이 토요일이면 첫 주는 하루(날짜 하나)');
  const mar = M.reviewMonth('2027-05-31'); assert.equal(mar.weeks.at(-1).range, '5/30–5/31');
  // 모든 날은 정확히 한 달 · 주 묶음이 달을 빈틈·겹침 없이 덮는다
  for (let d = '2026-01-01', n = 0; n < 400; n++, d = new Date(Date.parse(`${d}T00:00:00+09:00`) + 86400000).toLocaleDateString('sv-SE', {timeZone:'Asia/Seoul'})) {
    const mm = M.reviewMonth(d); assert.ok(d >= mm.from && d <= mm.to && d.slice(0, 7) === mm.from.slice(0, 7), `${d}는 자기 달 안`);
    if (d.slice(8) === '01') { assert.equal(mm.weeks[0].from, d); assert.ok(mm.weeks.every((w, i) => i === 0 || mm.weeks[i - 1].to < w.from)); assert.equal(mm.weeks.at(-1).to, mm.to); }
  }
  assert.equal(M.shiftReviewMonth(m.from, 1).title, '1월 한 달'); assert.equal(M.shiftReviewMonth(m.from, 1).from, '2027-01-01');
  assert.equal(M.shiftReviewMonth(m.from, -1).range, '11/1–11/30');
  assert.equal(M.shiftReviewMonth(M.shiftReviewMonth(m.from, 1).from, -1).from, m.from, '갔다 오면 제자리');
  assert.equal(M.lastMonthOf('2026-12-02').range, '11/1–11/30'); assert.equal(M.lastMonthOf('2027-01-02').range, '12/1–12/31');
  assert.deepEqual(['2026-12-01', '2026-12-03', '2026-12-04', '2027-01-31'].map(M.homeMonthLineDay), [true, true, false, false], '달 첫 사흘만');
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2027-01-01', '2027-05-01']) assert.ok(M.periodOver(M.lastMonthOf(d), d), `${d}: 지난달은 이미 끝남`);
  assert.equal(M.periodOver(M.reviewMonth('2026-12-10'), '2026-12-31'), false, '말일까지는 지금까지'); assert.equal(M.periodOver(M.reviewMonth('2026-12-10'), '2027-01-01'), true, '다음 달 1일부터 굳힘');
  assert.equal(M.weekForMonth(m, '2026-12-19').from, '2026-12-13', '오늘이 든 주');
  assert.equal(M.weekForMonth(m, '2027-03-01').from, '2026-12-27', '지난 달이면 마지막 날이 든 주');
  assert.equal(M.weekForMonth(m, '2026-11-01').from, '2026-11-29', '앞날이면 첫 날이 든 주');
  assert.equal(M.reviewPeriod('week', '2026-12-19').kind, 'week'); assert.equal(M.shiftReviewPeriod('month', m.from, 1).kind, 'month');
});

test('줄기: 같은 사업·조직·회의 이름이 서로 다른 두 날 이상 → \'처음 → … → 마지막\' 한 줄, 하루에 여러 번·비슷한 이름은 묶지 않음, 주 5줄기까지', () => {
  // 한 주 안으로 옮긴 같은 자료: 12/6(일)~12/12(토)
  const mat = {...monthMat(), events:[{id:'m1', calendarId:'c', title:'주간 회의', start:'2026-12-07T05:00:00Z', end:'2026-12-07T06:00:00Z'}, {id:'m2', calendarId:'c', title:'주간 회의', start:'2026-12-11T05:00:00Z', end:'2026-12-11T06:00:00Z'}, {id:'m3', calendarId:'c', title:'외부 협의', start:'2026-12-08T05:00:00Z', end:'2026-12-08T06:00:00Z'}], meetings:[],
    orgs:[{id:'o1', org:'가상지부', at:'2026-12-08T05:00:00Z', text:'상반기 계획 공유'}, {id:'o2', org:'가상지부', at:'2026-12-12T05:00:00Z', text:'계획 확정'}],
    projects:monthMat().projects.map(x => ({...x, day:{p1:'2026-12-06', p3:'2026-12-12'}[x.id] || x.day}))};
  const tl = M.buildTimeline(mat, '2026-12-06');
  const by = Object.fromEntries(tl.flows.map(f => [f.name, f]));
  assert.deepEqual(tl.flows.map(f => f.name), ['A사업', '주간 회의', '가상지부'], '많이 나온 것 먼저(같은 수는 먼저 나온 날 순)');
  assert.equal(by['A사업'].n, 3);
  assert.equal(by['A사업'].text, '12/6 착수 → … → 12/12 마무리', '셋 이상이면 가운데는 …');
  assert.equal(by['주간 회의'].text, '12/7 → 12/11', '이름이 같은 일정은 날짜만');
  assert.equal(by['가상지부'].text, '12/8 상반기 계획 공유 → 12/12 계획 확정', '둘이면 …없이');
  assert.ok(!by['B사업'], '같은 날 두 번은 한 줄기가 아님');
  assert.ok(!by['외부 협의'] && !by['A 사업 비슷'], '한 번 나온 것·비슷한 이름은 묶지 않음');
  // 5줄기 상한
  const many = n => ({projects:Array.from({length:n * 2}, (_, i) => ({id:`x${i}`, project:`사업${Math.floor(i / 2)}`, day:i % 2 ? '2026-12-08' : '2026-12-07', text:'가'}))});
  assert.equal(M.buildTimeline(many(9), '2026-12-06').flows.length, M.FLOW_MAX_WEEK);
  assert.deepEqual(M.buildTimeline({}, '2026-12-06').flows, []);
  assert.equal(M.FLOW_MAX_WEEK, 5);
});

test('달 표시 검사: 달은 1일~말일만(보고서 화면이 같은 칸에 저장)', () => {
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-12-06', to:'2026-12-31'}), null);
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-11-29', to:'2026-12-26'}), null, '옛 토요일 기준은 거절');
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-19'}), null);
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31'}).kind, 'month');
  assert.equal(M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:[['flow', 'abcdef01234567'], ['w:2026-12-06', 'abcdef01234567'], ['rep', 'abcdef01234567'], ['w:x', 'abcdef01234567']]}).blocks.length, 3, '옛 나열 노트의 지문도 읽는다');
});

test('지금까지: 안 끝난 주는 굳히지 않고, 끝난 뒤 다시 만들 때 굳히며 사람이 쓴 글은 그대로', () => {
  for (const kind of ['week']) {
    const period = M.reviewPeriod(kind, '2026-12-09');
    const live = M.rebuildReview({period, materials:monthMat(), today:'2026-12-09', now:new Date('2026-12-09T03:00:00Z')});
    assert.equal(live.meta.final, false, `${kind}: 끝나기 전엔 굳히지 않음`);
    assert.equal(M.periodOver(period, period.to), false);
    const c = live.doc.doc.content.slice();
    c[c.length - 1] = {type:'paragraph', content:[{type:'text', text:'내가 쓴 글'}]};
    c.splice(2, 0, {type:'paragraph', content:[{type:'text', text:'맨 위쪽에 끼운 글'}]});
    const old = {doc:{v:'ed1', doc:{type:'doc', content:c}}, metadata:{review:live.meta}};
    const day = new Date(Date.parse(`${period.to}T00:00:00+09:00`) + 86400000).toLocaleDateString('sv-SE', {timeZone:'Asia/Seoul'});
    assert.equal(M.periodOver(period, day), true);
    const sealed = M.rebuildReview({period, materials:{...monthMat(), work:[{day:'2026-12-09', lines:['늦게 쓴 기록']}]}, old, today:day});
    assert.equal(sealed.meta.final, true, `${kind}: 끝난 뒤 다시 만들면 굳힘`);
    const t = text2(sealed);
    assert.ok(t.includes('내가 쓴 글') && t.includes('맨 위쪽에 끼운 글'), `${kind}: 사람이 쓴 글 지킴`);
    assert.ok(t.includes('· 늦게 쓴 기록'), `${kind}: 새 기록은 들어옴`);
    assert.equal(t.filter(s => s === '내가 쓴 글').length, 1);
    // 한 번 더 만들어도 그대로
    const again = M.rebuildReview({period, materials:{...monthMat(), work:[{day:'2026-12-09', lines:['늦게 쓴 기록']}]}, old:{doc:sealed.doc, metadata:{review:sealed.meta}}, today:day});
    assert.deepEqual(text2(again), t);
  }
});

test('화면 연결(2단계): [주|달] 전환, 지금까지 칸, 하루 기록 화면 [돌아보기], 달은 노트가 아니라 보고서 화면', () => {
  const read = f => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
  const panel = read('my-review-panel.js');
  assert.match(panel, /data-mr-unit="week"/); assert.match(panel, /data-mr-unit="month"/); assert.match(panel, /data-mr-live/); assert.match(panel, /굳히는 중/);
  assert.match(panel, /openReview\('month'/);
  const data = read('my-review-data.js');
  assert.doesNotMatch(data, /readWeekCalls|app_feed_items|telegram|app_ledger|family/); assert.doesNotMatch(data, /ensureMonthNote/);
  const diary = read('diary.js');
  assert.match(diary, /data-diary-review/); assert.match(diary, /ensureWeekNote\(day, rt\)/);
  const journal = read('journal.js');
  assert.match(journal, /reviewMonthLineDay\(today\)/); assert.match(journal, /openReview\('month', period\.from, rt\)/);
  assert.match(read('basket-notes.js'), /if \(openReportOf\(id\)\) return;/);
});

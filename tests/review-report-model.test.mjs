import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 돌아보기 보고서(요청 #4182) 화면 쪽 계산: 사진 고르기·저장 모양·진행 그림 자리·달력 칸·덧붙인 글 지키기. 이름·글은 모두 가짜.
const R = await import('../app/review-report-model.mjs');
const M = await import('../app/my-review-model.mjs');
const period = M.reviewPeriod('month', '2026-12-05');
const att = n => `att:d4000000-0000-4000-8000-000000000001:${n}`;
const ph = (d, n, o = {}) => ({day:`2026-12-${d}`, ref:att(n), starred:false, cap:'', shot:false, words:0, ...o});

test('사진 고르기: 글자 사진·화면 갈무리·영수증은 어느 자리에도 쓰지 않는다', () => {
  const got = R.pickPhotos({items:[ph('02', 'receipt', {paper:true}), ph('03', 'words', {words:120}), ph('04', 'shot', {shot:true}), ph('05', 'ok')], weeks:period.weeks});
  assert.deepEqual(got.cover, {'2026-12-05':att('ok')});
  assert.equal(got.hero.ref, att('ok'));
});
test('사진 고르기: 하루 기록 사진이 먼저, 그날 쓸 사진이 없을 때만 별표한 사진', () => {
  const star = (d, id) => ({...ph(d, 'x'), ref:`od:${id}`, starred:true, extra:true});
  const got = R.pickPhotos({items:[ph('06', 'mine'), star('06', 'S1'), ph('07', 'paper', {paper:true}), star('07', 'S2')], weeks:period.weeks});
  assert.deepEqual(got.cover, {'2026-12-06':att('mine'), '2026-12-07':'od:S2'});
});
test('사진 고르기: 맨 위는 별표·설명·좋은 날 먼저, 주별은 서로 다른 날 둘까지 맨 위와 겹치지 않게, 식사 사진은 뒤로', () => {
  const items = [ph('01', 'meal', {meal:true, starred:true}), ph('06', 'a'), ph('07', 'b', {cap:'꽃집 앞'}), ph('08', 'c'), ph('09', 'd'), ph('11', 'e', {starred:true})];
  const got = R.pickPhotos({items, weeks:period.weeks, moods:{'2026-12-11':'good'}});
  assert.equal(got.hero.ref, att('e'));
  assert.deepEqual(got.weeks['2026-12-06'].map(p => p.ref), [att('a'), att('b')]);
  assert.equal(got.weeks['2026-12-01'], undefined, '식사 사진뿐인 주는 사진 없이');
  assert.deepEqual(R.pickPhotos({items:[ph('13', 'only')], weeks:period.weeks}).weeks['2026-12-13'].map(p => p.ref), [att('only')], '그 주에 하나뿐이면 맨 위 사진을 다시 쓴다');
  assert.deepEqual(R.pickPhotos({items:[], weeks:period.weeks}), {hero:null, weeks:{}, cover:{}});
});
test('종이 알아보기: 흰 바탕에 글줄은 종이, 색 있는 풍경·눈밭은 아니다, 폰 화면 갈무리는 길쭉함과 평평함으로', () => {
  const draw = (w, h, at) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...at(x, y), 255], (y * w + x) * 4); return R.pixelStats(d, w, h); };
  assert.equal(R.looksPaper(draw(60, 80, (x, y) => (y % 6 < 2 && x > 6 && x < 50 && (x * 7 + y) % 5 ? [30, 30, 30] : [250, 250, 248]))), true);
  assert.equal(R.looksPaper(draw(60, 80, (x, y) => [90 + x, 130, 60 + y])), false);
  assert.equal(R.looksPaper(draw(60, 80, (x, y) => (y > 70 && x > 20 && x < 30 ? [40, 40, 40] : [245, 247, 250]))), false, '눈밭에 나무 한 그루');
  assert.equal(R.looksPaper(draw(40, 86, (x, y) => (y < 8 ? [60, 110, 240] : [235, 240, 255]))), true);
});
test('먹은 것: 다른 날·다른 음식 넷까지 날짜 차례, 앞날·사진 없는 줄은 뺀다', () => {
  const m = (d, n, name) => ({day:`2026-12-${d}`, ref:att(n), name});
  const got = R.pickFoods([m('01', 'a', '국수'), m('01', 'b', '죽'), m('03', 'c', '국수'), m('05', 'd', '김밥'), m('08', 'e', '우동'), m('25', 'f', '떡'), {day:'2026-12-06', ref:'', name:'빵'}], {from:period.from, to:period.to, today:'2026-12-19'});
  assert.deepEqual(got.map(f => f.name), ['국수', '죽', '김밥', '우동']);
});
test('경기: 우리 점수 먼저, 그 달 끝난 경기만, 제목은 센 것만', () => {
  const g = (date, home, away, homeScore, awayScore, o = {}) => ({date, home, away, homeScore, awayScore, ...o});
  const got = R.pickGames([g('2026-12-13', '아스날', '가상 타운', 3, 2), g('2026-12-07', '가상 유나이티드', '아스날', 2, 0), g('2026-11-30', '아스날', '지난달', 1, 0), g('2026-12-21', '아스날', '앞날', 0, 0), g('2026-12-15', '아스날', '예정', 0, 0, {upcoming:true})], {from:period.from, to:period.to, today:'2026-12-19'});
  assert.deepEqual(got.map(x => `${x.day.slice(8)} ${x.score} ${x.res}`), ['07 0:2 loss', '13 3:2 win']);
  assert.equal(R.gamesTitle(got), '아스날 1승 1패');
});

const lanes = {from:'2026-11-22', to:'2026-12-31', headline:'한 곳은 합의했다', together:{day:'2026-12-11', n:3}, votes:[], lanes:[{name:'가상 거래처', status:'합의', marks:[{kind:'ok', from:'2026-12-11', to:'2026-12-11', plan:false}, {kind:'vote', from:'2026-12-24', to:'2026-12-26', plan:true}]}]};
const answer = {today:'2026-12-19', lanes, asks:[{title:'다 나았나요?', why:'뒤 기록이 없습니다.'}], report:{title:'쉬고 합의한 달', lead:'쉬었습니다.', weeks:[{from:'2026-12-06', title:'합의한 주', text:['합의했습니다.']}],
  days:[{day:'2026-12-03', word:'앓음', text:'누워 있었습니다.', mood:'hard'}, {day:'2026-12-11', word:'합의', text:'소식이 왔습니다.', mood:'good'}, {day:'2026-12-22', word:'투표', text:'투표할 예정입니다.', mood:'none'}], quotes:[{day:'2026-12-03', text:'겨우 일어났다.', note:'앓은 날'}]}};
const report = R.buildReport({period, answer, photos:[ph('05', 'p')], now:new Date('2026-12-19T03:00:00Z')});

test('저장 모양: 만든 것은 다시 읽어도 같고, 모르는 칸·틀린 값은 버린다', () => {
  assert.deepEqual(R.cleanReport(JSON.parse(JSON.stringify(report)), period), report);
  const bad = R.cleanReport({...report, evil:1, hero:{day:'2026-12-05', ref:'javascript:1'}, cover:{'2026-12-05':'http://x', '2027-01-01':att('p')}, games:[{day:'2026-12-05', score:'x', res:'win'}], lanes:{...lanes, lanes:[{name:'x', marks:[{kind:'boom', from:'2026-12-01', to:'2026-12-01'}]}]}}, period);
  assert.equal(bad.evil, undefined); assert.equal(bad.hero, null); assert.deepEqual(bad.cover, {}); assert.deepEqual(bad.games, []); assert.equal(bad.lanes, null);
  for (const v of [null, {}, {v:9}, 'x']) assert.equal(R.cleanReport(v, period), null);
});
test('재료 없는 칸은 만들지 않는다: 글도 사진도 없는 주는 빠지고, AI를 못 쓰면 글 대신 까닭만 남는다', () => {
  assert.deepEqual(report.weeks.map(w => [w.from.slice(8), w.text.length, w.photos.length]), [['01', 0, 1], ['06', 1, 0]]);
  const none = R.buildReport({period, answer:{today:'2026-12-19', report:null, reason:'monthly_limit', message:'이번 달 AI 한도에 닿았어요.', lanes, asks:[]}, photos:[ph('05', 'p')]});
  assert.equal(none.lead, ''); assert.equal(none.message, '이번 달 AI 한도에 닿았어요.'); assert.ok(none.lanes); assert.equal(none.cover['2026-12-05'], att('p'));
});
test('진행 그림 자리: 날짜 순서대로 0~100% 안, 범위는 날 수만큼 넓다', () => {
  const l = report.lanes, [ok, plan] = l.lanes[0].marks;
  assert.ok(Math.abs(R.markBox(ok, l).left - 19.5 / 40 * 100) < 1e-9); assert.equal(R.markBox(plan, l).width, 7.5);
  assert.ok(R.xOf('2026-11-22', l) > 0 && R.xOf('2026-12-31', l) < 100);
  assert.equal(R.markLabel(plan, 12), '24–26'); assert.equal(R.markLabel({from:'2026-11-28', to:'2026-11-28'}, 12), '11/28'); assert.equal(R.markLabel({from:'2026-12-30', to:'2027-01-02'}, 12), '30–1/2');
  assert.equal(R.lanesNote(l, '2026-12-19'), '11월 22일부터 12월 31일까지입니다. 초록 세로줄이 세 곳이 합의한 날, 점선이 오늘입니다.');
});
test('달력: 1일 요일만큼 비우고, 앞날은 사진·기분 없이 흐리게, 처음 고른 날은 함께 합의한 날', () => {
  const c = R.calendarCells(period, report, report.today);
  assert.equal(c.lead, 2); assert.equal(c.days.length, 31);
  assert.deepEqual(c.days[2], {day:'2026-12-03', n:3, word:'앓음', ref:'', mood:'hard', future:false}); assert.equal(c.days[21].future, true); assert.equal(c.days[21].mood, '');
  assert.equal(R.firstPick(report), '2026-12-11'); assert.equal(R.firstPick({...report, lanes:null, days:{'2026-12-03':report.days['2026-12-03'], '2026-12-22':report.days['2026-12-22']}}), '2026-12-03');
  assert.equal(R.heroLabel(period, '2026-12-19'), '2026년 12월 · 19일까지'); assert.equal(R.heroLabel(period, '2027-01-03'), '2026년 12월');
});

const p = text => ({type:'paragraph', attrs:{style:'body2'}, ...(text ? {content:[{type:'text', text}]} : {})});
test('덧붙인 글 지키기: 옛 나열 노트에서도, 새로 만든 뒤에도, 사람이 쓴 마디만 남는다', () => {
  const made = [p('12/1 화'), p('◷ 10:00 가상 회의'), p(M.REVIEW_MINE), p('')], note = {doc:{v:'ed1', doc:{type:'doc', content:[p('맨 앞에 쓴 글'), ...made.slice(0, 3), p('덧붙인 메모')]}},
    metadata:{review:{v:1, kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:made.map((n, i) => [i < 2 ? 'd:2026-12-01' : 'mine', M.nodeSig(n)])}}};
  const human = R.humanNodes(note);
  assert.deepEqual(human.map(M.nodeText), ['맨 앞에 쓴 글', '덧붙인 메모']);
  const out = R.reportDoc(report, human), next = {doc:out.doc, metadata:{review:M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:out.blocks})}};
  assert.deepEqual(R.humanNodes(next).map(M.nodeText), ['맨 앞에 쓴 글', '덧붙인 메모'], '다시 만들어도 그대로');
  assert.ok(M.docContent(out.doc).some(n => M.nodeText(n) === '쉬고 합의한 달'), '보고서 글이 노트 본문에도 있어 찾기에 걸린다');
  const empty = R.reportDoc(null); assert.deepEqual(R.humanNodes({doc:empty.doc, metadata:{review:M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:empty.blocks})}}), []);
  assert.deepEqual(R.humanNodes({raw_text:'글자만 남은 노트', metadata:{}}).map(M.nodeText), ['글자만 남은 노트']);
});
test('하루 횟수: 오늘 것만 하나씩 더한다(서버가 이 값을 센다)', () => {
  assert.deepEqual(R.nextRuns({day:'2026-12-19', n:2}, '2026-12-19'), {day:'2026-12-19', n:3});
  for (const v of [null, {day:'2026-12-18', n:9}, {day:'2026-12-19', n:'9'}]) assert.deepEqual(R.nextRuns(v, '2026-12-19'), {day:'2026-12-19', n:1});
});
test('기기 저장 없음, 달 노트만 보고서로 열린다', () => {
  for (const f of ['review-report.js', 'review-report-data.js', 'review-open.js', 'review-report-model.mjs']) assert.doesNotMatch(readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8'), /localStorage|sessionStorage|indexedDB/, f);
  const note = kind => ({metadata:{review:{kind, from:kind === 'month' ? '2026-12-01' : '2026-12-06', to:kind === 'month' ? '2026-12-31' : '2026-12-12'}}});
  assert.equal(M.isReviewReport(note('month')), true); assert.equal(M.isReviewReport(note('week')), false); assert.equal(M.isReviewReport({metadata:{}}), false);
});

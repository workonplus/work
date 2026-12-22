import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// 돌아보기 보고서(요청 #4182) 화면 쪽 계산: 사진 고르기·저장 모양·진행 그림 자리·달력 칸·덧붙인 글 지키기. 이름·글은 모두 가짜.
const R = await import('../app/review-report-model.mjs');
const M = await import('../app/my-review-model.mjs');
const period = M.reviewPeriod('month', '2026-12-05');
const att = n => `att:d4000000-0000-4000-8000-000000000001:${n}`;
const ph = (d, n, o = {}) => ({day:`2026-12-${d}`, ref:att(n), starred:false, cap:'', shot:false, words:0, ...o});

test('사진 고르기: 글자 사진·화면 갈무리·영수증은 어느 자리에도 쓰지 않는다', () => {
  const got = R.pickPhotos({items:[ph('02', 'receipt', {paper:true}), ph('03', 'words', {words:120}), ph('04', 'shot', {shot:true}), ph('05', 'ok')]});
  assert.deepEqual(got.cover, {'2026-12-05':att('ok')});
  assert.equal(got.hero.ref, att('ok'));
});
test('사진 고르기: 하루 기록 사진이 먼저, 그날 쓸 사진이 없을 때만 별표한 사진', () => {
  const star = (d, id) => ({...ph(d, 'x'), ref:`od:${id}`, starred:true, extra:true});
  const got = R.pickPhotos({items:[ph('06', 'mine'), star('06', 'S1'), ph('07', 'paper', {paper:true}), star('07', 'S2')]});
  assert.deepEqual(got.cover, {'2026-12-06':att('mine'), '2026-12-07':'od:S2'});
});
test('사진 고르기: 표지는 별표·설명·좋은 날 먼저, 음식은 다른 것이 없을 때, 달력 칸은 그날 가장 나은 것', () => {
  const items = [ph('01', 'meal', {meal:true, starred:true}), ph('06', 'a'), ph('07', 'b', {cap:'꽃집 앞'}), ph('11', 'e', {starred:true})];
  const got = R.pickPhotos({items, moods:{'2026-12-11':'good'}});
  assert.equal(got.hero.ref, att('e')); assert.equal(got.cover['2026-12-01'], att('meal'));
  assert.deepEqual(R.pickPhotos({items:[]}), {hero:null, cover:{}});
});
test('종이 알아보기: 흰 바탕에 글줄은 종이, 색 있는 풍경·눈밭은 아니다, 폰 화면 갈무리는 길쭉함과 평평함으로', () => {
  const draw = (w, h, at) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...at(x, y), 255], (y * w + x) * 4); return R.pixelStats(d, w, h); };
  assert.equal(R.looksPaper(draw(60, 80, (x, y) => (y % 6 < 2 && x > 6 && x < 50 && (x * 7 + y) % 5 ? [30, 30, 30] : [250, 250, 248]))), true);
  assert.equal(R.looksPaper(draw(60, 80, (x, y) => [90 + x, 130, 60 + y])), false);
  assert.equal(R.looksPaper(draw(60, 80, (x, y) => (y > 70 && x > 20 && x < 30 ? [40, 40, 40] : [245, 247, 250]))), false, '눈밭에 나무 한 그루');
  assert.equal(R.looksPaper(draw(40, 86, (x, y) => (y < 8 ? [60, 110, 240] : [235, 240, 255]))), true);
});
// 가짜 그림(요청 4844번): 달력 화면 = 한 바탕색에 가는 격자선과 색 띠, 사진 = 빛이 번지고 잡티가 있다.
const paint = (w, h, at) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...at(x, y), 255], (y * w + x) * 4); return d; };
const grit = (x, y) => ((x * 7919 + y * 104729) % 7) - 3; // 늘 같은 잡티
const seeAs = (w, h, at) => R.looksPaper({...R.pixelStats(paint(128, 128, (x, y) => at(Math.floor(x * w / 128), Math.floor(y * h / 128))), 128, 128, {w, h}), ...R.lineStats(paint(w, h, at), w, h)});
test('종이 알아보기(요청 4844번): 잘라 낸 달력 화면은 길쭉하지 않아도·글자가 적어도 안다 — 밝은 화면, 어두운 화면, 일정이 많은 화면', () => {
  const bar = [[121, 134, 203], [51, 182, 121], [246, 191, 38]];
  const cal = (bg, line, every) => (x, y) => { const c = Math.floor(x / 46), r = Math.floor(y / 80); if (x % 46 === 0 || y % 80 === 0) return line; return y % 80 > 24 && y % 80 < 38 && (c + r * 3) % every === 0 ? bar[(c + r) % 3] : bg; };
  for (const [w, h] of [[320, 430], [320, 560], [320, 280]]) assert.equal(seeAs(w, h, cal([255, 255, 255], [224, 224, 224], 3)), true, `${w}x${h}`);
  assert.equal(seeAs(320, 430, cal([24, 25, 28], [60, 62, 66], 3)), true, '어두운 화면'); assert.equal(seeAs(320, 430, cal([255, 255, 255], [224, 224, 224], 1)), true, '날마다 일정');
});
test('종이 알아보기 반대쪽(요청 4844번): 흰 타일 벽·흰 접시 음식·흐린 하늘·흰 벽 앞 사람은 그대로 쓴다', () => {
  const lit = (v, x, y, w, h) => { const k = 1 - 0.2 * Math.hypot(x / w - .3, y / h - .3), n = grit(x, y); return v.map(c => c * k + n); }, W = 320, H = 430;
  const shots = {
    '타일 벽':(x, y) => lit((x + Math.round(y * .01)) % 40 < 2 || y % 40 < 2 ? [190, 188, 182] : [240, 238, 232], x, y, W, H),
    '흰 접시 음식':(x, y) => { const r = Math.hypot(x - 160, y - 215); return lit(r < 80 ? [190, 110, 50] : r < 140 ? [250, 250, 249] : [228, 224, 216], x, y, W, H); },
    '흐린 하늘':(x, y) => (y > 340 ? [60, 80, 60] : [250, 251, 253]).map(c => c + grit(x, y) / 3),
    '흰 벽 앞 사람':(x, y) => lit(Math.hypot(x - 160, y - 130) < 50 ? [214, 170, 140] : y > 190 && Math.abs(x - 160) < 90 ? [60, 80, 130] : [244, 243, 240], x, y, W, H),
  };
  for (const [name, at] of Object.entries(shots)) assert.equal(seeAs(W, H, at), false, name);
});
test('사진 고르기(요청 4844번): 아직 읽지 않은 사진은 같은 종류의 읽은 사진 뒤로, 모자라면 쓴다', () => {
  const got = R.pickPhotos({items:[ph('06', 'seen', {kind:'view'}), ph('08', 'guess', {kind:'life', cap:'짐작', starred:true, unsure:true})]});
  assert.equal(got.hero.ref, att('seen')); assert.equal(got.cover['2026-12-08'], att('guess'));
  assert.equal(R.pickPhotos({items:[ph('06', 'beer', {kind:'food'}), ph('08', 'guess', {unsure:true})]}).hero.ref, att('guess'), '음식보다는 앞');
});
test('먹은 것: 다른 날·다른 음식 넷까지 날짜 차례, 앞날·사진 없는 줄은 뺀다', () => {
  const m = (d, n, name) => ({day:`2026-12-${d}`, ref:att(n), name});
  const got = R.pickFoods([m('01', 'a', '국수'), m('01', 'b', '죽'), m('03', 'c', '국수'), m('05', 'd', '김밥'), m('08', 'e', '우동'), m('25', 'f', '떡'), {day:'2026-12-06', ref:'', name:'빵'}], {from:period.from, to:period.to, today:'2026-12-19'});
  assert.deepEqual(got.map(f => f.name), ['국수', '죽', '김밥', '우동']);
});
test('경기: 우리 점수 먼저, 그 달 끝난 경기만, 제목은 센 것만', () => {
  const g = (date, home, away, homeScore, awayScore, o = {}) => ({date, home, away, homeScore, awayScore, ...o});
  const got = R.pickGames([g('2026-12-13', '아스날', '가상 타운', 3, 2), g('2026-12-06', '가상 유나이티드', '아스날', 2, 0, {nextWatch:['12월 14일 새벽(한국 시간) 가상 타운 홈 경기']}), g('2026-11-28', '아스날', '지난달', 1, 0), g('2026-12-21', '아스날', '앞날', 0, 0), g('2026-12-15', '아스날', '예정', 0, 0, {upcoming:true})], {from:period.from, to:period.to, today:'2026-12-19'});
  assert.deepEqual(got.map(x => `${x.day.slice(8)} ${x.score} ${x.res}`), ['06 0:2 loss', '14 3:2 win']);
  assert.equal(R.gamesTitle(got), '아스날 1승 1패');
});

test('경기 21: 새벽 경기는 한국 날짜로(자료에 적힌 한국 시간 → 평일 저녁은 이튿날), 예정 줄은 그대로', () => {
  const g = (date, home, o = {}) => ({date, home, away:'아스날', homeScore:0, awayScore:1, ...o}), all = [g('2026-11-29', '나상', {nextWatch:['12월 7일 새벽(한국 시간) 가상 유나이티드 원정에서 이기는지.', '12월 13일 밤(한국 시간) 다상 홈 경기']})];
  assert.equal(R.kstDay(g('2026-12-06', '가상 유나이티드'), all), '2026-12-07'); assert.equal(R.kstDay(g('2026-12-13', '다상 시티'), all), '2026-12-13');
  assert.equal(R.kstDay(g('2026-12-09', '라상')), '2026-12-10', '수요일 저녁'); assert.equal(R.kstDay(g('2026-12-12', '라상')), '2026-12-12', '토요일은 모르면 그대로');
  assert.equal(R.kstDay({...g('2026-12-21', '라상'), upcoming:true}), '2026-12-21');
  assert.deepEqual(R.pickGames([g('2026-12-31', '라상'), g('2026-11-30', '마상')], {from:period.from, to:period.to, today:'2026-12-31'}).map(x => x.day), ['2026-12-01']);
});

// ---- 글 안 사진·무엇을 찍은 사진인지·설명(요청 #4182 고치기 1~4·22) ----
const P = await import('../app/review-photo-model.mjs');
const img = id => ({type:'image', attrs:{src:`drive:${id}`}}), txt = t => ({type:'paragraph', content:[{type:'text', text:t}]});
const file = (id, o = {}) => ({drive_file_id:id, file_name:`${id}.jpg`, mime_type:'image/jpeg', ...o});
test('사진 1: 글 안에 넣은 사진도 첨부와 똑같이 모으고, 두 곳에 있는 같은 사진은 한 번만', () => {
  const row = {id:'n', journal_day:'2026-12-18', doc:{v:'ed1', doc:{type:'doc', content:[txt('걸었다.'), img('b1'), img('b2'), {type:'table', content:[{type:'cell', content:[img('b3')]}]}]}},
    attachments:[file('b1', {file_name:'a.jpg', size_bytes:10}), file('b2'), file('b3'), file('b4', {taken_at:'2026-12-01T00:00:00Z'}), file('a1', {file_name:'a.jpg', size_bytes:10}), file('a2'), file('a3', {taken_at:'2026-12-01T00:00:00Z'})],
    metadata:{body_photos:['b1', 'b2', 'b4'], photo_comments:{a1:'공원에서'}, photo_origins:{a2:'phone:ms:7'}}};
  const got = P.diaryPhotoItems(row);
  assert.deepEqual(got.map(p => [p.id, p.body]), [['b1', true], ['b2', true], ['b3', true], ['b4', true], ['a2', false]], '다른 날 찍은 첨부(a3)만 빠진다');
  assert.equal(got[0].note, '공원에서', '빠진 쪽의 코멘트는 남긴 사진으로'); assert.deepEqual(got.at(-1).targets, [{source:'gdrive', key:'a2'}, {source:'phone', key:'ms:7'}]);
  assert.deepEqual(P.diaryPhotoItems({...row, doc:null}).map(p => p.id), ['b1', 'b2', 'b4', 'b3', 'a2'], '글 모양을 못 읽어도 글 안 사진 표로 안다');
});
const word = (w, cat, score = .8) => ({word:w, origin:'auto', label:cat ? `clip:5:${cat}-0001` : 'ocr:5', score});
test('사진 2: 사람·반려동물·풍경 먼저, 음식은 다른 것이 없을 때만, 포스터·글자 그림은 큰 자리에 안 쓴다', () => {
  assert.equal(P.subjectOf([word('맥주잔', 'object')]), 'food'); assert.equal(P.subjectOf([word('파스타', 'food'), word('접시', 'object')]), 'food'); assert.equal(P.subjectOf([word('고양이', 'animal'), word('커피', 'food')]), 'life');
  assert.equal(P.subjectOf([word('노을', 'nature')]), 'view'); assert.equal(P.subjectOf([word('포스터', 'text'), word('얼굴', 'person')]), 'paper'); assert.equal(P.subjectOf([]), '');
  assert.equal(P.subjectOf([], '맥주 한잔 마셨다'), 'food'); assert.equal(P.subjectOf([], '공원 산책길'), 'view');
  const got = R.pickPhotos({items:[ph('06', 'beer', {kind:'food', starred:true, cap:'한잔'}), ph('07', 'plain'), ph('08', 'sea', {kind:'view'}), ph('09', 'poster', {kind:'paper'})], moods:{'2026-12-06':'good'}});
  assert.equal(got.hero.ref, att('sea')); assert.equal(got.cover['2026-12-09'], undefined);
  assert.equal(R.pickPhotos({items:[ph('06', 'beer', {kind:'food'})]}).hero.ref, att('beer'), '음식뿐이면 음식');
});
test('사진 3: 설명은 바로 앞뒤 문단에서(사진과 맞는 쪽 먼저), 없으면 빈 값 — 그날의 짧은 말을 붙이지 않고, 옮기지 않는 이야기는 쓰지 않는다', () => {
  const near = P.nearTexts({doc:{content:[txt('공원을 한참 걸었다.'), img('a'), img('b'), txt('점심은 파스타. 맛있었다.'), img('c')]}});
  assert.deepEqual(near.b, {before:'공원을 한참 걸었다.', after:'점심은 파스타. 맛있었다.'}); assert.equal(near.c.before, '점심은 파스타. 맛있었다.');
  assert.equal(P.captionOf(near.a, [word('파스타', 'food')], 'food'), '점심은 파스타'); assert.equal(P.captionOf(near.a), '공원을 한참 걸었다');
  assert.equal(P.captionOf({before:'어머니 병원 검사 날.', after:''}), ''); assert.equal(P.captionOf(null), ''); assert.ok([...P.captionOf({before:'아주 긴 문장을 '.repeat(8), after:''})].length <= P.CAP_MAX + 1);
  const r = R.buildReport({period, answer, photos:[ph('11', 'x', {kind:'view'})]}); assert.equal(r.hero.cap, '');
});
test('사진 4: 하루 기록의 음식 사진도 먹은 것에 — 이름은 찾는 말·앞뒤 글, 모르면 날짜만', () => {
  assert.equal(P.foodLabel([word('맥주잔', 'object')]), '맥주'); assert.equal(P.foodLabel([word('음식', 'food')], '점심은 파스타'), '파스타'); assert.equal(P.foodLabel([word('음식', 'food')], '맛있었다'), '');
  const r = R.buildReport({period, answer, photos:[ph('05', 'sea', {kind:'view'}), ph('08', 'pasta', {kind:'food', food:'파스타'}), ph('09', 'some', {kind:'food'}), ph('10', 'meal', {kind:'food'})], meals:[{day:'2026-12-10', ref:att('meal'), name:'죽'}]});
  assert.deepEqual(r.foods.map(f => [f.day.slice(8), f.name]), [['08', '파스타'], ['09', ''], ['10', '죽']]);
});
test('사진 22: [다른 사진] 목록은 영수증·갈무리를 뒤로, 차례는 그대로', () => {
  const r = R.buildReport({period, answer, photos:[ph('05', 'r', {paper:true}), ph('06', 'a'), ph('07', 's', {shot:true}), ph('08', 'b')]});
  assert.deepEqual(r.low, [att('r'), att('s')]);
  assert.deepEqual(R.sortPick([ph('05', 'r'), ph('06', 'a'), ph('07', 's', {shot:true}), ph('08', 'b')], r.low).map(p => p.ref), [att('a'), att('b'), att('r'), att('s')]);
});
test('그림 12: 같은 날 둘은 옆으로 비켜 둘 다 보이고, 떨어진 날은 제자리', () => {
  const m = (a, b = a) => ({from:`2026-12-${a}`, to:`2026-12-${b}`});
  assert.deepEqual(R.markShift([m('14'), m('14')]), [-8, 8]); assert.deepEqual(R.markShift([m('11'), m('12')]), [-4, 4]); assert.deepEqual(R.markShift([m('01'), m('11'), m('24', '26')]), [0, 0, 0]);
});
test('달력 19: 이어지는 날 표시는 글이 없어도 남고, 글을 못 받은 때도 규칙으로 채운 칸은 보인다', () => {
  const fill = [{day:'2026-12-25', word:'겨울 여행', text:'겨울 여행 예정입니다.', mood:'none', cont:false}, {day:'2026-12-26', word:'', text:'', mood:'none', cont:true}];
  const r = R.buildReport({period, answer:{today:'2026-12-19', report:null, fill, lanes, asks:[]}}), c = R.calendarCells(period, R.applyEdits(r, period), r.today).days;
  assert.deepEqual([c[24].word, c[24].cont, c[25].word, c[25].cont], ['겨울 여행', false, '', true]); assert.deepEqual(R.cleanReport(JSON.parse(JSON.stringify(r)), period), r);
});
test('옮기지 않는 이야기 거르기: 화면과 서버가 같은 글자의 파일을 쓴다', async () => {
  const {readFileSync} = await import('node:fs'), read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.equal(read('../app/review-private.mjs'), read('../supabase/functions/_shared/review-private.mjs'));
});

const lanes = {from:'2026-11-22', to:'2026-12-31', headline:'한 곳은 합의했다', together:{day:'2026-12-11', n:3}, votes:[], lanes:[{name:'가상 거래처', status:'합의', marks:[{kind:'ok', from:'2026-12-11', to:'2026-12-11', plan:false}, {kind:'vote', from:'2026-12-24', to:'2026-12-26', plan:true}]}]};
const answer = {today:'2026-12-19', lanes, asks:[{title:'다 나았나요?', why:'뒤 기록이 없습니다.'}], report:{titles:['쉬고 합의한 달', '합의의 달'],
  themes:[{id:'t-a', title:'합의한 주', body:[{t:'text', text:'합의했습니다.'}, {t:'photo', photo:{ref:att('p'), day:'2026-12-05'}}]}, {id:'t-b', title:'쉰 날', body:[{t:'text', text:'쉬었습니다.'}]}],
  days:{'2026-12-03':'앓음', '2026-12-11':'합의', '2026-12-22':'투표'}, moods:{'2026-12-03':'hard', '2026-12-11':'good'}, cont:[]}};
const report = R.buildReport({period, answer, photos:[ph('05', 'p', {cap:'꽃집 앞'})], now:new Date('2026-12-19T03:00:00Z')});
// 옛 보고서(lead·weeks): 저장된 것을 읽는 길
const old = R.cleanReport({v:1, made_at:'2026-12-19T03:00:00Z', today:'2026-12-19', title:'AI가 지은 제목', lead:'쉬었습니다.', lanes,
  weeks:[{from:'2026-12-01', to:'2026-12-05', title:'', text:[], photos:[{day:'2026-12-05', ref:att('p'), cap:''}]}, {from:'2026-12-06', to:'2026-12-12', title:'합의한 주', text:['합의했습니다.', '둘'], photos:[]}],
  days:{'2026-12-03':{w:'앓음', t:'누워 있었습니다.', m:'hard'}}}, period);

test('저장 모양: 만든 것은 다시 읽어도 같고, 모르는 칸·틀린 값은 버린다', () => {
  assert.deepEqual(R.cleanReport(JSON.parse(JSON.stringify(report)), period), report);
  assert.deepEqual(report.titles, ['쉬고 합의한 달', '합의의 달']); assert.equal(report.themes[0].body[1].photo.cap, '꽃집 앞', '사진 설명은 그 사진에 붙은 말');
  const bad = R.cleanReport({...report, evil:1, themes:[{id:'a b', body:[{t:'text', text:'x'}]}, {id:'t-c', title:'x', body:[{t:'photo', photo:{ref:'http://x', day:'2026-12-05'}}]}], hero:{day:'2026-12-05', ref:'javascript:1'}, cover:{'2026-12-05':'http://x', '2027-01-01':att('p')}, games:[{day:'2026-12-05', score:'x', res:'win'}], lanes:{...lanes, lanes:[{name:'x', marks:[{kind:'boom', from:'2026-12-01', to:'2026-12-01'}]}]}}, period);
  assert.equal(bad.evil, undefined); assert.deepEqual(bad.themes, []); assert.equal(bad.hero, null); assert.deepEqual(bad.cover, {}); assert.deepEqual(bad.games, []); assert.equal(bad.lanes, null);
  for (const v of [null, {}, {v:9}, 'x']) assert.equal(R.cleanReport(v, period), null);
});
test('AI를 못 쓰면 덩어리 대신 까닭만 남고, 규칙으로 채운 달력 칸·진행 그림·사진은 그대로', () => {
  const none = R.buildReport({period, answer:{today:'2026-12-19', report:null, reason:'monthly_limit', message:'이번 달 AI 한도에 닿았어요.', lanes, asks:[], fill:[{day:'2026-12-22', word:'투표', text:'', mood:'none', cont:true}]}, photos:[ph('05', 'p')]});
  assert.deepEqual(none.themes, []); assert.equal(none.message, '이번 달 AI 한도에 닿았어요.'); assert.ok(none.lanes); assert.equal(none.cover['2026-12-05'], att('p')); assert.equal(none.days['2026-12-22'].c, 1);
});
test('진행 그림 자리: 날짜 순서대로 0~100% 안, 범위는 날 수만큼 넓다', () => {
  const l = report.lanes, [ok, plan] = l.lanes[0].marks;
  assert.ok(Math.abs(R.markBox(ok, l).left - 19.5 / 40 * 100) < 1e-9); assert.equal(R.markBox(plan, l).width, 7.5);
  assert.ok(R.xOf('2026-11-22', l) > 0 && R.xOf('2026-12-31', l) < 100);
  assert.equal(R.markLabel(plan, 12), '24–26'); assert.equal(R.markLabel({from:'2026-11-28', to:'2026-11-28'}, 12), '11/28'); assert.equal(R.markLabel({from:'2026-12-30', to:'2027-01-02'}, 12), '30–1/2');
  assert.equal(R.lanesNote(l, '2026-12-19'), '11월 22일부터 12월 31일까지 · 초록 세로줄이 세 곳이 합의한 날, 세로 점선이 오늘');
});
test('달력: 1일 요일만큼 비우고, 앞날은 사진·기분 없이 흐리게', () => {
  const c = R.calendarCells(period, report, report.today);
  assert.equal(c.lead, 2); assert.equal(c.days.length, 31);
  assert.deepEqual(c.days[2], {day:'2026-12-03', n:3, word:'앓음', ref:'', mood:'hard', future:false, cont:false}); assert.equal(c.days[21].future, true); assert.equal(c.days[21].mood, '');
  assert.equal(R.heroLabel(period, '2026-12-19'), '2026년 12월 · 19일까지'); assert.equal(R.heroLabel(period, '2027-01-03'), '2026년 12월');
});

const p = text => ({type:'paragraph', attrs:{style:'body2'}, ...(text ? {content:[{type:'text', text}]} : {})});
test('덧붙인 글 지키기: 옛 나열 노트에서도, 새로 만든 뒤에도, 사람이 쓴 마디만 남는다', () => {
  const made = [p('12/1 화'), p('◷ 10:00 가상 회의'), p(M.REVIEW_MINE), p('')], note = {doc:{v:'ed1', doc:{type:'doc', content:[p('맨 앞에 쓴 글'), ...made.slice(0, 3), p('덧붙인 메모')]}},
    metadata:{review:{v:1, kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:made.map((n, i) => [i < 2 ? 'd:2026-12-01' : 'mine', M.nodeSig(n)])}}};
  const human = R.humanNodes(note);
  assert.deepEqual(human.map(M.nodeText), ['맨 앞에 쓴 글', '덧붙인 메모']);
  const out = R.reportDoc(report, human, period), next = {doc:out.doc, metadata:{review:M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:out.blocks})}};
  assert.deepEqual(R.humanNodes(next).map(M.nodeText), ['맨 앞에 쓴 글', '덧붙인 메모'], '다시 만들어도 그대로');
  assert.ok(M.docContent(out.doc).some(n => M.nodeText(n) === '합의한 주'), '보고서 글이 노트 본문에도 있어 찾기에 걸린다');
  const empty = R.reportDoc(null); assert.deepEqual(R.humanNodes({doc:empty.doc, metadata:{review:M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:empty.blocks})}}), []);
  assert.deepEqual(R.humanNodes({raw_text:'글자만 남은 노트', metadata:{}}).map(M.nodeText), ['글자만 남은 노트']);
});
test('하루 횟수: 오늘 것만 하나씩 더한다(서버가 이 값을 센다)', () => {
  assert.deepEqual(R.nextRuns({day:'2026-12-19', n:2}, '2026-12-19'), {day:'2026-12-19', n:3});
  for (const v of [null, {day:'2026-12-18', n:9}, {day:'2026-12-19', n:'9'}]) assert.deepEqual(R.nextRuns(v, '2026-12-19'), {day:'2026-12-19', n:1});
});
test('돌아보기 노트는 주·달 모두 보고서로 열린다', () => {
  const note = kind => ({metadata:{review:{kind, from:kind === 'month' ? '2026-12-01' : '2026-12-06', to:kind === 'month' ? '2026-12-31' : '2026-12-12'}}});
  assert.equal(M.isReviewReport(note('month')), true); assert.equal(M.isReviewReport(note('week')), true); assert.equal(M.isReviewReport({metadata:{}}), false);
});

// ---- 고치기 ----
const put = (r, k, v) => R.withEdit(r, k, v, period);
const show = r => R.applyEdits(r, period);
test('표지: 제목은 사람만 짓는다(AI 제목은 후보), 부제도 사람만. 옛 보고서의 AI 제목도 후보로', () => {
  assert.equal(show(report).head, ''); assert.deepEqual(show(report).titles, ['쉬고 합의한 달', '합의의 달']);
  const r = put(put(report, 'title', '내 제목'), 'sub', '부제 한 줄');
  assert.deepEqual([show(r).head, show(r).sub], ['내 제목', '부제 한 줄']);
  assert.equal(show(old).head, ''); assert.deepEqual(show(old).titles, ['AI가 지은 제목']);
  assert.equal(show(put(old, 'title', 'AI가 지은 제목')).head, 'AI가 지은 제목', '후보와 같은 글을 골라도 남는다');
  assert.deepEqual(put(r, 'title', '').edits, {sub:'부제 한 줄'});
});
test('테마: 고친 덩어리는 마무리, 차례·빼기, 사람이 더한 덩어리, 저장했다 읽어도 같다', () => {
  assert.deepEqual(show(report).themes.map(t => [t.id, t.done]), [['t-a', false], ['t-b', false]]);
  let r = put(report, 't:t-b', {title:'고친 제목', body:[{t:'text', text:'  내가  쓴 글\n둘째 줄 '}, {t:'text', text:''}]});
  assert.deepEqual(show(r).themes[1], {id:'t-b', title:'고친 제목', body:[{t:'text', text:'내가 쓴 글\n둘째 줄'}], done:true, more:''});
  r = put(r, 't:u-new', {title:'', body:[]});
  r = put(r, 't-order', {order:['u-new', 't-b', 't-a'], drop:['t-a']});
  assert.deepEqual(show(r).themes.map(t => t.id), ['u-new', 't-b']);
  assert.deepEqual(R.cleanReport(JSON.parse(JSON.stringify(r)), period), r);
  assert.deepEqual(R.cleanEdits({'t:a b':{title:'x', body:[]}, 't:ok':'x', 't-order':'x'}, period), {});
});
test('다시 만들기: 마무리한 덩어리는 앞에 그대로, 서버에는 keep으로, 손 안 댄 것은 새 초안으로. 제목·부제·달력 글도 그대로', () => {
  let r = put(put(report, 't:t-b', {title:'내 덩어리', body:[{t:'text', text:'내 글'}, {t:'photo', photo:{ref:att('p'), day:'2026-12-05', cap:''}}]}), 'd:2026-12-03:w', '내 낱말');
  r = put(put(r, 'title', '내 제목'), 't-order', {order:['t-a', 't-b'], drop:['t-a']});
  const kept = R.keepThemes(r, period);
  assert.deepEqual(kept.keep, [{id:'t-b', title:'내 덩어리'}]); assert.deepEqual([...kept.refs], [att('p')]);
  const next = R.buildReport({period, answer:{...answer, report:{...answer.report, themes:[{id:'t-n', title:'새 초안', body:[{t:'text', text:'새 글'}]}]}}, edits:kept.edits}), shown = show(next);
  assert.deepEqual(shown.themes.map(t => [t.id, t.done]), [['t-b', true], ['t-n', false]]);
  assert.deepEqual([shown.head, shown.days['2026-12-03'].w], ['내 제목', '내 낱말']);
  assert.deepEqual(R.keepThemes(null, period), {edits:{}, keep:[], refs:new Set()});
});
test('옛 보고서(lead·weeks): 덩어리 하나씩으로 보이고, 전에 고친 글은 마무리로 남아 다시 만들 때 지킨다', () => {
  assert.deepEqual(show(old).themes.map(t => [t.id, t.title, t.body.map(x => x.t), t.done]), [['old-lead', '', ['text'], false], ['w-2026-12-01', '', ['photo'], false], ['w-2026-12-06', '합의한 주', ['text', 'text'], false]]);
  // 앞 문단을 빼도 다음 문단의 고친 글은 제자리
  const r = put(put(old, 'w:2026-12-06:0', ''), 'w:2026-12-06:1', '둘을 고침');
  assert.deepEqual(show(r).themes[2].body, [{t:'text', text:'둘을 고침'}]); assert.equal(show(r).themes[2].done, true);
  const kept = R.keepThemes(r, period);
  assert.deepEqual(kept.keep, [{id:'w-2026-12-06', title:'합의한 주'}]);
  assert.deepEqual(show(R.buildReport({period, answer, edits:kept.edits})).themes.map(t => t.id), ['w-2026-12-06', 't-a', 't-b']);
  assert.deepEqual(put(put(old, 'lead', '다른 글'), 'lead', '쉬었습니다.').edits, {}, '만든 글과 같게 쓰면 고친 것이 없어진다');
});
test('서버에 보낼 사진: 첨부·원드라이브만, 영수증·갈무리는 빼고, 80장까지 날마다 돌아가며', () => {
  const many = Array.from({length:200}, (_, i) => ph(String(i % 19 + 1).padStart(2, '0'), `n${i}`, {kind:'view'}));
  const got = R.aiPhotos([...many, ph('05', 'paper', {paper:true}), {...ph('05', 'x'), ref:'ph:12'}], {skip:new Set([att('n0')])});
  assert.equal(got.length, 80); assert.ok(!got.some(p => p.ref === att('paper') || p.ref === 'ph:12' || p.ref === att('n0')));
  assert.equal(new Set(got.slice(0, 19).map(p => p.day)).size, 19); assert.equal(got[0].about, '풍경'); assert.deepEqual(Object.keys(got[0]), ['ref', 'day', 'about']);
});
test('덩어리 다시 쓰기: 보낸 문단·사진, 답을 덩어리에 — 서버에 안 보낸 사진은 그대로, 문단 하나만도', () => {
  const theme = {id:'t-a', title:'제목', body:[{t:'text', text:'하나'}, {t:'photo', photo:{ref:att('p'), day:'2026-12-05', cap:'설명'}}, {t:'photo', photo:{ref:'ph:1', day:'2026-12-05', cap:''}}, {t:'text', text:'둘'}]};
  const asked = R.rewriteAsk(theme, {ask:' 더  짧게 '}, [{ref:att('p')}]);
  assert.deepEqual(asked, {id:'t-a', ask:'더 짧게', title:'제목', text:['하나', '둘'], refs:[att('p')]});
  const whole = R.applyRewrite(theme, {id:'t-a', title:'새 제목', body:[{t:'text', text:'짧게'}, {t:'photo', photo:{ref:att('p'), day:'2026-12-05'}}]}, asked);
  assert.deepEqual(whole, {title:'새 제목', body:[{t:'text', text:'짧게'}, theme.body[1], theme.body[2]]});
  assert.equal(R.rewriteAsk(theme, {ask:'x', part:1}, []).part, 1);
  assert.deepEqual(R.applyRewrite(theme, {id:'t-a', part:1, text:'둘을 새로'}, asked).body.map(x => x.text || x.t), ['하나', 'photo', 'photo', '둘을 새로']);
});
test('문단 하나 다시 쓰기: 받은 순간의 덩어리에서 그 문단만 — 자리가 밀렸으면 그 글을 찾고, 그 글이 바뀌었으면 덮지 않는다(요청 4878)', () => {
  const theme = {id:'t-a', title:'제목', body:[{t:'text', text:'하나'}, {t:'text', text:'둘'}]};
  const asked = R.rewriteAsk(theme, {ask:'x', part:1}, []), got = {id:'t-a', part:1, text:'둘을 새로'};
  const moved = {title:'고친 제목', body:[{t:'text', text:'새 문단'}, {t:'text', text:'하나 고침'}, {t:'text', text:'둘'}]};
  assert.deepEqual(R.applyRewrite(moved, got, asked), {title:'고친 제목', body:[moved.body[0], moved.body[1], {t:'text', text:'둘을 새로'}]});
  assert.throws(() => R.applyRewrite({title:'제목', body:[theme.body[0], {t:'text', text:'사람이 고친 둘'}]}, got, asked), /바뀌어/);
});
test('고친 글의 줄바꿈(요청 4844번): 넣은 줄은 살리고 빈칸·빈 줄만 다듬는다, 제목은 네 줄까지, 낱말은 한 줄', () => {
  assert.equal(R.cleanText('lead', '\n\n  첫  줄 \r\n둘째\t줄  \n\n\n\n 셋째 \n\n'), '첫 줄\n둘째 줄\n\n셋째');
  for (const k of ['title', 't:title']) assert.equal(R.cleanText(k, '하나\n\n둘 \n셋\n넷\n다섯'), '하나\n둘\n셋\n넷 다섯');
  assert.equal(R.cleanText('d:2026-12-11:w', '쉰\n날'), '쉰 날'); assert.equal(R.cleanText('title', ' \n '), ''); assert.equal(R.cleanText('title', null), '');
  assert.equal(R.cleanText('title', `${'가'.repeat(79)}\n나`), '가'.repeat(79), '상한에서 잘려도 끝에 빈 줄이 남지 않는다');
  assert.equal([...put(report, 'title', '가'.repeat(200)).edits.title].length, R.textMax('title'));
});
test('고친 글의 줄바꿈(요청 4844번): 노트 본문에는 줄바꿈 마디로 담겨 찾기 글·목록에서 이어 붙지 않고, 덧붙인 글로 세지 않는다', async () => {
  const {toPlain} = await import('../app/ed-text.mjs'), {cleanDoc} = await import('../app/ed-schema.mjs'), {previewText} = await import('../app/note-preview.mjs');
  const out = R.reportDoc(put(put(report, 'title', '쉬고\n합의한 달'), 't:t-b', {title:'쉰 날', body:[{t:'text', text:'하나\n\n둘'}]}), [], period), doc = cleanDoc(out.doc) || out.doc, text = toPlain(doc);
  assert.ok(text.startsWith('쉬고\n합의한 달\n')); assert.ok(text.includes('하나\n\n둘'));
  const meta = {review:M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:out.blocks})};
  assert.deepEqual(R.humanNodes({doc, metadata:meta}), []);
  assert.ok(previewText(text).startsWith('쉬고 합의한 달'), previewText(text)); // 한 줄로 보이는 목록·찾기는 빈칸으로 잇는다
});
test('고친 사진: 바꾼 사진·뺀 자리를 지킨다, 모르는 자리·틀린 값·기간 밖은 받지 않는다', () => {
  const pic = {ref:att('mine'), day:'2026-12-09', cap:'내가 고른 사진'};
  const r = put(put(report, 'p:hero', pic), 'p:d:2026-12-05', ''), shown = show(R.buildReport({period, answer, photos:[ph('05', 'p')], edits:r.edits}));
  assert.deepEqual(shown.hero, pic); assert.equal(shown.cover['2026-12-05'], undefined);
  assert.deepEqual(R.cleanEdits({'p:hero':{ref:'http://x', day:'2026-12-09'}, 'p:d:2027-01-05':'', 'd:2026-11-01:t':'밖', 'w:2026-12-06:7':'x', __proto__x:'y', title:3, 'a:':'z'}, period), {});
});
test('물음의 답: 보고서에 남고, 노트 본문에도 들어가며, 사람이 덧붙인 글로 세지 않는다', () => {
  const r = put(report, 'a:다 나았나요?', '다 나았다.'), shown = R.applyEdits(r, period);
  assert.equal(shown.asks[0].answer, '다 나았다.');
  const out = R.reportDoc(r, [], period), note = {doc:out.doc, metadata:{review:M.buildReviewMeta({kind:'month', from:'2026-12-01', to:'2026-12-31', blocks:out.blocks})}};
  assert.ok(M.docContent(out.doc).some(n => M.nodeText(n) === '다 나았나요? 다 나았다.')); assert.deepEqual(R.humanNodes(note), []);
});
test('주: 이레 달력, 먹은 것·경기는 넣지 않는다', () => {
  const week = M.reviewPeriod('week', '2026-12-09');
  const r = R.buildReport({period:week, answer:{...answer, lanes:null}, photos:[ph('09', 'a')], meals:[{day:'2026-12-09', ref:att('m'), name:'국수'}], matches:[{date:'2026-12-09', home:'아스날', away:'가상 시티', homeScore:1, awayScore:0}]});
  assert.deepEqual([r.foods.length, r.games.length], [0, 0]); assert.equal(R.calendarCells(week, r, r.today).days.length, 7);
  assert.equal(R.heroLabel(week, '2026-12-10'), '12월 2주 · 12/6–12/12');
});

test('진행 그림: 다음 주 투표까지 늘어난 한 주와, 늘리지 않은 옛 보고서', () => {
  const week = {kind:'week', from:'2026-12-13', to:'2026-12-19'}, row = (name, to) => ({name, status:'투표', marks:[{kind:'vote', from:'2026-12-21', to, plan:true}]});
  const lanes = {from:'2026-12-13', to:'2026-12-23', now:'2026-12-20', headline:'두 곳 모두 투표를 앞두고 있다', together:null, votes:[], lanes:[row('가상 노조', '2026-12-21'), row('다상 노조', '2026-12-23')]};
  const l = R.buildReport({period:week, answer:{today:'2026-12-20', lanes}}).lanes;
  assert.deepEqual(l, lanes); assert.equal(R.lanesNote(l, '2026-12-19'), '12월 13일부터 12월 23일까지 · 세로 점선이 오늘');
  // 요청 4878: 기간은 그 주 그대로(8일처럼 읽히지 않게), 늘어난 그림은 괄호로
  assert.equal(R.lanesNote(l, '2026-12-19', week), '12월 13일부터 12월 19일까지(그림은 12월 13일~12월 23일) · 세로 점선이 오늘');
  const box = R.markBox(l.lanes[1].marks[0], l); assert.ok(box.left + box.width / 2 <= 100 + 1e-9); assert.equal(R.markLabel(l.lanes[1].marks[0], 12), '21–23');
  assert.equal(R.laneNow({...l, now:''}, '2026-12-19'), '', '다 지난 뒤 만든 것에는 오늘이 없다');
  const {now:_now, ...old} = {...lanes, to:week.to, lanes:[{...row('가상 노조', '2026-12-18'), marks:[{kind:'vote', from:'2026-12-18', to:'2026-12-18', plan:false}]}]};
  const kept = R.cleanLanes(old, week); assert.deepEqual(kept, old); assert.equal(R.lanesNote(kept, week.to), '12월 13일부터 12월 19일까지'); assert.equal(R.lanesNote(kept, week.to, week), '12월 13일부터 12월 19일까지'); assert.equal(R.laneNow(kept, '2026-12-16'), '2026-12-16');
});

test('진행 그림 빼기(요청 4878 "틀린거 삭제도"): 뺀 줄·표시는 그림·찬성률·함께 합의한 날·이야기 채우기 문장에서 빠지고, 거두면 돌아온다', () => {
  const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.equal(read('../app/review-cover.mjs'), read('../supabase/functions/_shared/review-cover.mjs'));
  const week = {kind:'week', from:'2026-12-20', to:'2026-12-26'}, m = (kind, from, to = from, plan = false) => ({kind, from, to, plan});
  const lanes = {from:'2026-12-20', to:'2026-12-30', now:'2026-12-21', headline:'', together:{day:'2026-12-20', n:2}, votes:[{name:'가상 노조', rate:82}],
    lanes:[{name:'가상 노조', status:'투표', marks:[m('ok', '2026-12-20'), m('vote', '2026-12-20')]}, {name:'나상 노조', status:'27~30일 투표', marks:[m('ok', '2026-12-20'), m('vote', '2026-12-27', '2026-12-30', true)]}]};
  const made = R.buildReport({period:week, answer:{today:'2026-12-21', lanes, report:null}});
  made.themes = undefined; made.weeks = [{from:'2026-12-20', to:'2026-12-26', title:'', text:['가상 노조가 20일 투표했다.'], photos:[]}]; // 옛 보고서 모양
  const shown = R.applyEdits(made, week);
  assert.equal(shown.themes[0].more, shown.weeks[0].more);
  assert.equal(shown.weeks[0].more, '나상 노조는 20일에 합의했다.', '같은 때 그림 줄을 이야기가 빠뜨리면 한 문장');
  const key = R.laneKey('나상 노조', m('ok', '2026-12-20')); assert.equal(key, 'x:나상 노조|ok|2026-12-20|2026-12-20');
  const one = R.withEdit(made, key, '', week), a = R.applyEdits(one, week);
  assert.deepEqual(a.lanes.lanes.find(l => l.name === '나상 노조').marks.map(x => x.kind), ['vote']); assert.equal(a.lanes.together, null); assert.equal(a.weeks[0].more, '');
  const gone = R.applyEdits(R.withEdit(made, R.laneKey('가상 노조'), '', week), week);
  assert.deepEqual(gone.lanes.lanes.map(l => l.name), ['나상 노조']); assert.deepEqual(gone.lanes.votes, []);
  assert.deepEqual(R.hiddenOf(one.edits), ['나상 노조|ok|2026-12-20|2026-12-20']);
  const back = R.applyEdits(R.withEdit(one, key, null, week), week); assert.equal(back.lanes.lanes.length, 2); assert.equal(back.weeks[0].more, '나상 노조는 20일에 합의했다.');
  // 저장된 보고서를 다시 읽어도 뺀 것이 남는다(값은 늘 빈 글, 이상한 열쇠는 버림)
  assert.deepEqual(R.cleanEdits({[key]:'', 'x:가|vote|2026-12-20':'', 'x:나상 노조':'x'}, week), {[key]:''});
});

test('그림을 살펴볼 차례: 날마다 첫 장을 먼저 — 한도가 모자라도 뒤쪽 날이 빠지지 않는다', () => {
  const photos = ['01', '01', '01', '02', '02', '03'].map((d, i) => ({day:`2026-12-${d}`, ref:`att:${i}`}));
  assert.deepEqual(R.lookOrder(photos, {perDay:2, max:4}).map(p => p.ref), ['att:0', 'att:3', 'att:5', 'att:1']);
});

test('표지가 그날 자동 대표 그대로면 그날 대표를 바꿀 때 따라간다(따로 고른 표지는 그대로)', () => {
  const period = M.reviewPeriod('month', '2026-12-01'), ref = n => `od:${n}`, day = '2026-12-13';
  const base = R.cleanReport({v:1, today:day, weeks:[], days:{}, hero:{day, ref:ref('a'), cap:''}, cover:{[day]:ref('a')}}, period);
  const withRep = R.withEdit(base, `p:d:${day}`, {ref:ref('b'), day, cap:''}, period);
  assert.equal(R.applyEdits(withRep, period).hero.ref, ref('b'));
  assert.equal(R.applyEdits(R.withEdit(withRep, 'p:hero', {ref:ref('c'), day, cap:''}, period), period).hero.ref, ref('c'));
  assert.equal(R.applyEdits(R.withEdit(base, `p:d:${day}`, '', period), period).hero.ref, ref('a'));
  const moved = R.withEdit(withRep, 'p:hero', {ref:ref('b'), pos:{x:0.2, y:0.3, s:1.2}}, period);
  assert.deepEqual([R.applyEdits(moved, period).hero.ref, !!R.applyEdits(moved, period).hero.pos], [ref('b'), true]);
});

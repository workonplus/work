import test from 'node:test';
import assert from 'node:assert/strict';
import {habitKind, habitData, habitView, cardHtml, calHtml, detailHtml, drinkLevelOf, nextDrinkLevel, perOf, isEmpty, DRINK_DEFAULT_LEVEL} from '../app/habit-view.mjs';
// HABITAPPLY(확정 시안 docs/design/approved/habit-view.html): 습관 시트 글을 만드는 순수 함수. 가짜 이름·값만.
const T = (id, extra = {}) => ({id, name: '가상', shape: 'check', cadence: 'daily', per_week: null, weekdays: null, fields: {}, ...extra});
const TODAY = '2026-12-15'; // 화요일
const data = ({done = [], checks = {}, entries = []} = {}) => ({done: new Set(done), checks: new Map(Object.entries(checks)), entries});
const count = (s, re) => (s.match(re) || []).length;

test('모양 고르기: 서버 모양 → 시안 모양(숫자 목표 체크 = check, 그 밖의 체크 = read)', () => {
  assert.equal(habitKind(T('a', {shape: 'meal'})), 'meal');
  assert.equal(habitKind(T('a', {shape: 'drink'})), 'drink');
  assert.equal(habitKind(T('a', {shape: 'distance'})), 'distance');
  assert.equal(habitKind(T('a', {shape: 'sets'})), 'sets');
  assert.equal(habitKind(T('a', {fields: {number_unit: '보', goal: {num: 10000}}})), 'check');
  assert.equal(habitKind(T('a', {fields: {number_unit: '보'}})), 'read'); // 목표 없는 숫자 칸 = 칠하기 그림
  assert.equal(habitKind(T('a')), 'read');
});

test('음주 단계: 했음 줄 num 1~3, 단계 없는 옛 기록은 적당히(2)로 보이고, 누를 때마다 조금 → 적당히 → 많이 → 안 마심', () => {
  assert.equal(DRINK_DEFAULT_LEVEL, 2);
  assert.equal(drinkLevelOf({num: null}), 2);
  assert.equal(drinkLevelOf({num: 7}), 2); // 옛 잔 수 같은 범위 밖 숫자도 그대로 두고 적당히로 보임
  assert.equal(drinkLevelOf({num: 1}), 1);
  assert.equal(drinkLevelOf({num: 3}), 3);
  assert.deepEqual([0, 1, 2, 3].map(nextDrinkLevel), [1, 2, 3, 0]);
  const H = habitData(T('d', {shape: 'drink', cadence: 'log'}), data({done: ['2026-12-14', '2026-12-10'], checks: {'2026-12-14': {num: 3}, '2026-12-10': {num: null}}}));
  assert.deepEqual(H.DRINK, {'2026-12-14': 3, '2026-12-10': 2});
});

test('음주 카드: 최근 5주 달력(일요일 시작 35칸, 요청 4599), 지난 날·오늘은 누르는 칸, 앞날은 빈 칸, 단계 색', () => {
  const t = T('d', {shape: 'drink', cadence: 'log'});
  const html = cardHtml(t, habitData(t, data({done: ['2026-12-14'], checks: {'2026-12-14': {num: 3}}})), TODAY);
  assert.equal(count(html, /data-hv-drink="/g), 31); // 11/15(일) ~ 12/15(화)
  assert.equal(count(html, /hv-dc hv-future/g), 4); // 12/16 ~ 12/19(토)
  assert.match(html, /data-hv-drink="2026-11-15"/);
  assert.match(html, /<div class="hv-dcal"><span class="hv-h">일<\/span><span class="hv-h">월<\/span><span class="hv-h">화<\/span><span class="hv-h">수<\/span><span class="hv-h">목<\/span><span class="hv-h">금<\/span><span class="hv-h">토<\/span>/); // 요일 머리 일~토
  assert.match(html, /class="hv-dc hv-on hv-lv3" data-hv-drink="2026-12-14"[^>]*aria-label="12\/14 많이"/);
  assert.match(html, /class="hv-dc\s+hv-today" data-hv-drink="2026-12-15"[^>]*aria-label="12\/15 안 마심"/);
  assert.match(html, />12\/1<\/button>/); // 달 첫날은 '월/1'
  assert.ok(!isEmpty(habitData(t, data()))); // 기록이 없어도 달력(적는 칸)은 보인다
});

test('근력: 한 날 칠하기 달력 + 오른쪽 그 주 횟수, 주 n회를 채운 주만 강조', () => {
  const t = T('g', {shape: 'sets', cadence: 'weekly_n', per_week: 2});
  const html = cardHtml(t, habitData(t, data({done: ['2026-12-08', '2026-12-11', '2026-12-15']})), TODAY);
  assert.equal(perOf(t), 2);
  assert.equal(count(html, /data-hv-paint="/g), 31);
  assert.match(html, /<span class="hv-wn hv-hit">2회<\/span>/); // 12/6(일) 주
  assert.match(html, /<div class="hv-dcal hv-wc"><span class="hv-h">일<\/span><span class="hv-h">월<\/span>/); // 요일 머리 첫 칸 일
  assert.match(html, /<span class="hv-wn">1회<\/span><\/div><div class="hv-notes" data-hv-notes>/); // 이번 주(오늘 1번), 그 아래 그날 내용 줄
  assert.doesNotMatch(html, /kg|세트/); // 무게·횟수는 보이지 않는다
});

test('식사: 오늘 4칸(목표 대비 막대) + 7일 × 목표가 있는 줄, 단백질은 이상(모자라면 노랑), 오늘은 평균·판단에서 뺌', () => {
  const t = T('m', {shape: 'meal', cadence: 'log', fields: {goal: {kcal: 2000, carb_g: 200, protein_g: 100, fat_g: 50}}});
  const meal = (day, kcal, p) => ({track_id: 'm', day, kind: 'meal', data: {items: [{kcal, carb_g: 200, protein_g: p, fat_g: 50}]}});
  const H = habitData(t, data({entries: [meal('2026-12-15', 1000, 40), meal('2026-12-14', 2000, 95), meal('2026-12-13', 2500, 80)]}));
  const v = habitView(t, H, TODAY);
  assert.match(v.verdict, /<span class="hv-td-l">단백질<\/span><span class="hv-td-v "><b>40<\/b><i>\/100<\/i>/);
  assert.equal(count(v.full, /<span class="hv-rl">/g), 4);
  assert.match(v.full, /<span class="hv-rl">열량<\/span>.*?<span class="hv-cnt">1\/2<i [^>]*>112%<\/i><\/span>/); // 12/14 알맞음, 12/13 넘침, 평균 112%
  assert.match(v.full, /<span class="hv-rl">단백질<\/span>.*?<span class="hv-cnt">1\/2<i [^>]*>87%<\/i><\/span>/); // 95 ok, 80 모자람(노랑)
  assert.match(v.full, /class="hv-tb hv-over" title="12\/13 단백질/);
  assert.match(v.full, /class="hv-tb hv-today" title="12\/15 열량/);
  // 오늘 기록이 없으면 '오늘 기록 없음'
  const H2 = habitData(t, data({entries: [meal('2026-12-14', 2000, 95)]}));
  assert.match(habitView(t, H2, TODAY).verdict, /오늘 기록 없음/);
});

test('달리기: 이번 주·지난주 동그라미(주 n회)와 km, 8주 막대·횟수 채운 주 진하게', () => {
  const t = T('r', {shape: 'distance', cadence: 'weekly_n', per_week: 2});
  const run = (day, m) => ({track_id: 'r', day, kind: 'distance', data: {meters: m, seconds: 1800}});
  const v = habitView(t, habitData(t, data({entries: [run('2026-12-15', 5400), run('2026-12-08', 5000), run('2026-12-10', 6050)]})), TODAY);
  assert.match(v.verdict, /이번 주<\/span><span class="hv-dots" aria-label="1\/2">.*?5\.4km/);
  assert.match(v.verdict, /지난주<\/span><span class="hv-dots" aria-label="2\/2">.*?11\.1km/);
  assert.equal(count(v.full, /class="hv-bar[ "]/g), 8);
  assert.match(v.full, /<b>2회<\/b>/);
});

test('걸음(숫자 목표): 지난 7일 하루 평균 막대 눈금, 7일 막대(목표 점선), 5주 하루 평균', () => {
  const t = T('w', {fields: {number_unit: '보', goal: {num: 10000}}});
  const checks = {'2026-12-14': {num: 12000}, '2026-12-13': {num: 8000}, '2026-12-15': {num: 3000}};
  const v = habitView(t, habitData(t, data({done: Object.keys(checks), checks})), TODAY);
  assert.match(v.verdict, /하루 1만보/); // 12/8~12/14 기록 2날 평균 10,000(오늘 뺌)
  assert.match(v.verdict, /hv-gg-v hv-ok/);
  assert.equal(count(v.full, /class="hv-goal"/g), 2); // 목표 점선은 7일·5주 막대에 하나씩
  assert.doesNotMatch(v.full, /<span>목표/); // 눈에 보이는 '목표' 글자는 없다(막대 위 숫자와 겹침) — 값은 aria-label로만
  assert.equal(count(v.full, /aria-label="목표 1만"/g), 2);
  assert.equal(count(v.full, /class="hv-bar[ "]/g), 12); // 7일 + 5주
});

test('칠하기 체크(독서): 최근 7일·그 전 7일 동그라미 + 연속, 4주 격자(매일이면 안 한 날 테두리), 기록 없으면 빈 카드', () => {
  const t = T('b');
  const H = habitData(t, data({done: ['2026-12-15', '2026-12-14', '2026-12-12', '2026-12-05']}));
  const v = habitView(t, H, TODAY);
  assert.match(v.verdict, /최근 7일<\/span><span class="hv-dots" aria-label="3\/7">.*?연속 2일/);
  assert.match(v.verdict, /그 전 7일<\/span><span class="hv-dots" aria-label="1\/7">/);
  assert.match(v.full, /class="hv-dc hv-due" title="12\/13 안 함"/);
  const weekly = T('b2', {cadence: 'weekly_n', per_week: 3});
  assert.doesNotMatch(habitView(weekly, habitData(weekly, data({done: ['2026-12-15']})), TODAY).full, /hv-due/); // 주 몇 번은 '해야 했던 날'이 없다
  assert.match(cardHtml(t, habitData(t, data()), TODAY), /<p class="wait-empty" data-wait-empty data-hv-empty>아직 기록 없음<\/p>/);
});

test('세부: 달력만 쓰는 모양(음주·근력·독서)은 그림 없이 판단 + 달력, 칸을 눌러 바로 바꿈 / 식사·거리·걸음은 칸 = 그날 기록 칸', () => {
  const opt = {month: '2026-12', today: TODAY, monthLabel: '2026년 12월', canNext: false};
  const d = T('d', {shape: 'drink', cadence: 'log'});
  const dh = detailHtml(d, habitData(d, data()), opt);
  assert.match(dh, /data-repeat-detail-back/); assert.match(dh, /data-repeat-edit="d"/);
  assert.doesNotMatch(dh, /누르면/); // 사용법 안내 글 없음
  assert.equal(count(dh, /data-hv-drink="2026-12-/g), 15); // 12/1~12/15만 누르는 칸
  assert.doesNotMatch(dh, /hv-dcal/); // 카드의 5주 달력은 세부에 없다
  const b = T('b');
  assert.equal(count(detailHtml(b, habitData(b, data({done: ['2026-12-03']})), opt), /data-hv-paint="2026-12-/g), 15);
  const w = T('w', {fields: {number_unit: '보', goal: {num: 10000}}});
  const wh = detailHtml(w, habitData(w, data({done: ['2026-12-03'], checks: {'2026-12-03': {num: 12345}}})), opt);
  assert.match(wh, /data-repeat-day="2026-12-03"[^>]*><span>3<\/span><b>1.2만<\/b>/);
  assert.doesNotMatch(wh, /누르면/);
  assert.match(wh, /data-repeat-month="1" aria-label="다음 달" disabled/);
});

test('달력 칸 글은 이름·값을 글자로만(태그 끼워 넣기 없음)', () => {
  const t = T('x"><img>', {name: '<b>가상</b>'});
  const html = cardHtml(t, habitData(t, data({done: ['2026-12-15']})), TODAY) + calHtml(t, habitData(t, data()), '2026-12', TODAY);
  assert.doesNotMatch(html, /<img>|<b>가상/);
});

test('목표 대비 %: 버림·초과·0으로 나눔·목표 없음', async () => {
  const {goalPct} = await import('../app/habit-view.mjs');
  assert.equal(goalPct(9900, 10000), 99);
  assert.equal(goalPct(9999, 10000), 99);
  assert.equal(goalPct(10000, 10000), 100);
  assert.equal(goalPct(12000, 10000), 120);
  assert.equal(goalPct(0, 10000), 0);
  for (const g of [0, null, undefined, NaN, -5]) assert.equal(goalPct(100, g), null);
  assert.equal(goalPct(null, 10000), null);
});

test('목표 대비 %: 걷기 막대·지난 7일 글, 목표 없는 습관에는 없음', () => {
  const today = '2026-12-15';
  const walk = {id: 'w', name: '걷기', shape: 'check', cadence: 'daily', fields: {number_unit: '보', goal: {num: 10000}}};
  const checks = new Map([['2026-12-13', {num: 9999}], ['2026-12-14', {num: 12000}]]);
  const html = cardHtml(walk, habitData(walk, {done: new Set(checks.keys()), checks}), today);
  assert.match(html, /하루 1\.1만보 · 109%/);
  assert.match(html, /data-hv-goal-pct[^>]*>(<span><\/span>){4}<span>99%<\/span><span><b>120%<\/b><\/span><span><\/span><\/div>/);
  const read = {id: 'r', name: '독서', shape: 'check', cadence: 'daily', fields: {}};
  assert.doesNotMatch(cardHtml(read, habitData(read, {done: new Set(['2026-12-14'])}), today), /%<|data-hv-goal-pct/);
  const meal = {id: 'm', name: '식사', shape: 'meal', cadence: 'log', fields: {}};
  const entries = [{track_id: 'm', day: '2026-12-14', data: {items: [{kcal: 2000}]}}];
  assert.doesNotMatch(cardHtml(meal, habitData(meal, {entries}), today), /<i title=/);
  const withGoal = {...meal, fields: {goal: {kcal: 1600}}};
  assert.match(cardHtml(withGoal, habitData(withGoal, {entries}), today), /0\/1<i title="열량 지난 날 평균 · 목표 대비">125%<\/i>/);
});

test('등산(HAB-등산): 한 날로 세고 횟수·합친 시간으로 보이며 거리 합·막대에 섞이지 않는다', () => {
  const t = T('r', {shape: 'distance', cadence: 'weekly_n', per_week: 2}), today = '2026-10-06'; // 이번 주 = 10/4~
  const run = (day, m) => ({track_id: 'r', day, kind: 'distance', data: {sport: 'run', meters: m, seconds: 1800}});
  const hike = (day, s) => ({track_id: 'r', day, kind: 'distance', data: {sport: 'hike', mountain: '가상산', seconds: s}});
  const both = habitView(t, habitData(t, {entries: [run('2026-10-05', 5000), run('2026-10-06', 3000), hike('2026-10-04', 12000), hike('2026-10-06', 3600), hike('2026-09-29', 7200)]}), today);
  assert.match(both.verdict, /aria-label="3\/2".*8km · 등산 2회 4시간 20분/); // 사흘(같은 날 달리기+등산은 하루)
  assert.match(both.verdict, /aria-label="1\/2".*0km · 등산 1회 2시간/);
  assert.match(both.full, /10\/4 주 8km · 3회/); assert.doesNotMatch(both.full + both.verdict, /NaN|undefined/);
  // 등산만 적은 습관: 거리 글자 없음, 막대 = 등산 시간.
  const H = habitData(t, {entries: [hike('2026-10-05', 12000)]}), only = habitView(t, H, today);
  assert.match(only.verdict, /등산 1회 3시간 20분/); assert.match(only.full, /10\/4 주 3:20 · 1회/); assert.doesNotMatch(only.verdict + only.full, /km|NaN/);
  assert.doesNotMatch(habitView(t, habitData(t, {entries: [hike('2026-10-05', 12000), run('2026-06-01', 5000)]}), today).verdict, /km/); // 여덟 주보다 옛 달리기는 상관없음
  assert.match(calHtml(t, H, '2026-10', today), /<b>3:20<\/b>/);
  assert.match(calHtml(t, habitData(t, {entries: [run('2026-10-05', 5000), hike('2026-10-05', 12000)]}), '2026-10', today), /<b>5km\+<\/b>/);
});

test('근력 내용: 내용 있는 날만 점, 카드 줄은 누른 날(처음엔 오늘), 목록은 이 달 한 날·내용 최신 먼저 + 앞 달 내용', async () => {
  const {noteListHtml, noteLines, isBlank, firstLine, habitNoteId} = await import('../app/habit-note.js');
  const t = T('g', {shape: 'sets', cadence: 'weekly_n', per_week: 2}), notes = [{id: 'n1', day: '2026-12-11', line: '<b>첫 줄'}, {id: 'n2', day: '2025-11-02', line: '지난해'}];
  const old = [{track_id: 'g', day: '2026-12-08', kind: 'sets', data: {exercise: '스쿼트', sets: [{kg: 0, reps: 9}, {kg: 0, reps: 9}]}}];
  const H = habitData(t, {...data({done: ['2026-12-08', '2026-12-11']}), entries: old, notes, noteDay: '2026-12-11'});
  const card = cardHtml(t, H, TODAY);
  assert.equal(count(card, / data-noted/g), 1);
  assert.match(card, /data-hv-note="2026-12-11" data-hv-note-id="n1"/);
  assert.match(card, /&lt;b&gt;첫 줄/);
  assert.deepEqual(noteLines(H, '2026-12', TODAY).map(n => n.day), [TODAY, '2026-12-11', '2026-12-08', '2025-11-02']);
  assert.deepEqual(noteLines(H, '2025-11', TODAY).map(n => n.day), ['2025-11-02']);
  const list = noteListHtml(H, '2026-12', TODAY, 'g');
  assert.match(list, /스쿼트 9회 × 2세트/); // 옛 기록은 내용이 없는 날의 흐린 글로
  assert.match(list, /25\.11\/2/);
  // 아직 모르면 '내용 적기'라고 하지 않는다
  assert.doesNotMatch(cardHtml(t, habitData(t, data({done: []})), TODAY), /내용 적기/);
  const p = (...c) => ({v: 'ed1', doc: {type: 'doc', content: c}});
  assert.equal(isBlank(p({type: 'paragraph'}), ' \n'), true);
  assert.equal(isBlank(p({type: 'image', attrs: {src: 'drive:x'}}), ''), false); // 사진만 있는 글은 빈 글이 아니다
  assert.equal(firstLine('\n  둘째 '), '둘째');
  const id = await habitNoteId('w', 'g', TODAY), again = await habitNoteId('w', 'g', TODAY);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(id, again); assert.notEqual(id, await habitNoteId('w', 'g', TODAY, 1)); assert.notEqual(id, await habitNoteId('w2', 'g', TODAY));
});

test('운동 넣기: 폼 읽기(맨몸·더한 무게·틀린 칸), 글 한 줄, 지난번, 찾기 글자', async () => {
  const {readForm, workoutLine, lastTime, workoutText, workoutIds} = await import('../app/habit-sets.js');
  const r = (kg, reps, body = false) => ({kg, reps, body});
  assert.deepEqual(readForm('  벤치  프레스 ', [r('60', '8'), r('62,5', '6')]).data, {exercise: '벤치 프레스', sets: [{kg: 60, reps: 8}, {kg: 62.5, reps: 6}]});
  assert.deepEqual(readForm('턱걸이', [r('', '8', true), r('10', '5', true)]).data.sets, [{kg: 0, reps: 8}, {kg: 10, reps: 5, body: true}]);
  for (const [name, rows, at] of [['', [r('60', '8')], 'name'], ['가', [r('', '8')], 'kg0'], ['가', [r('0', '8')], 'kg0'], ['가', [r('60', '8'), r('60', '')], 'reps1'], ['가', [r('60', '101')], 'reps0'], ['가', [r('501', '1')], 'kg0'], ['가', [r('육', '1')], 'kg0'], ['가', [r('60', '1.5')], 'reps0']]) assert.equal(readForm(name, rows).at, at);
  const L = (...sets) => workoutLine({exercise: '가', sets});
  assert.equal(L({kg: 60, reps: 8}, {kg: 60, reps: 8}), '가 60kg × 8회 × 2세트');
  assert.equal(L({kg: 0, reps: 8}), '가 맨몸 × 8회 × 1세트');
  assert.equal(L({kg: 10, reps: 8, body: true}), '가 맨몸+10kg × 8회 × 1세트');
  assert.equal(L({kg: 10, reps: 8, body: true}, {kg: 10, reps: 8}), '가 맨몸+10kg×8 · 10kg×8'); // 맨몸+10kg과 10kg은 다른 것
  const e = (day, exercise, kg) => ({day, data: {exercise, sets: [{kg, reps: 5}]}});
  assert.deepEqual(lastTime([e('2026-12-01', '가', 1), e('2026-12-05', ' 가', 2), e('2026-12-09', '가', 3)], '가', '2026-12-09'), [{kg: 2, reps: 5}]);
  assert.equal(lastTime([e('2026-12-09', '가', 3)], '가', '2026-12-09'), null);
  const A = '00000000-0000-4000-8000-000000000001', B = '00000000-0000-4000-8000-000000000002', em = (kind, id) => ({type: 'record_embed', attrs: {kind, id}});
  const v = {v: 'ed1', doc: {type: 'doc', content: [em('workout', A), {type: 'paragraph', content: [{type: 'text', text: '글'}]}, em('workout', B)]}};
  assert.deepEqual(workoutIds(v), [A, B]);
  assert.equal(workoutText(v, '[넣은 기록]\n\n글\n\n[넣은 기록]', id => (id === A ? {exercise: '가', sets: [{kg: 60, reps: 8}]} : null)), '가 60kg × 8회 × 1세트\n\n글\n\n[넣은 기록]'); // 휴지통에 간 줄은 고정 낱말
});

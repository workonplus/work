// HAB-식사음주(요청 4184): 식사·음주 숫자 계산(app/repeat-meal-model.mjs) 단위 시험. 가짜 음식 이름·값만.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/repeat-meal-model.mjs';

const E = (day, kind, data, extra = {}) => ({id: day + kind + Math.random(), track_id: 't', day, kind, data, created_at: `${day}T01:00:00Z`, ...extra});

test('끼니는 시각으로 미리 고른다: 11시 전 아침 · 16시 전 점심 · 21시 전 저녁 · 그 밖 간식', () => {
  assert.deepEqual([6, 10, 11, 15, 16, 20, 21, 23, 2].map(m.slotByHour), ['breakfast', 'breakfast', 'lunch', 'lunch', 'dinner', 'dinner', 'snack', 'snack', 'snack']);
});

test('하루 합계 한 줄, 참고 표 한 줄 → 1인분 숫자', () => {
  const day = [E('2026-10-06', 'meal', {slot: 'lunch', items: [{name: '가상 볶음밥', amount: '1인분', kcal: 540, carb_g: 84, protein_g: 15, fat_g: 15}]}),
    E('2026-10-06', 'meal', {slot: 'dinner', items: [{name: '가상 국', kcal: 60, carb_g: 5, protein_g: 4, fat_g: 2}, {name: '가상 물'}]})];
  assert.equal(m.totalText(m.mealTotals(day)), '600kcal · 탄 89 · 단 19 · 지 17g');
  assert.deepEqual(m.itemFromRef({code: 'D001', name: '가상 볶음밥', base_g: 100, serving_g: 300, kcal: 180, carb_g: 28, protein_g: 5, fat_g: 5}),
    {name: '가상 볶음밥', amount: '1인분', kcal: 540, carb_g: 84, protein_g: 15, fat_g: 15, ref: 'D001'});
});

test('칸 고치기: 숫자는 범위 안으로, 빈칸 = 0, 이름 비우면 그대로, 서버 AI 줄도 기록 모양으로 한 번 더 거름', () => {
  const it = {name: '가', amount: '1인분', kcal: 100, carb_g: 10, protein_g: 1, fat_g: 1};
  assert.equal(m.editItem(it, 'kcal', '9999').kcal, 5000);
  assert.equal(m.editItem(it, 'carb_g', '').carb_g, 0);
  assert.equal(m.editItem(it, 'fat_g', '-3').fat_g, 0);
  assert.equal(m.editItem(it, 'name', '  ').name, '가');
  assert.deepEqual(m.editItem({...it, amount: '2병'}, 'kcal', '50'), {...it, name: '가 2병', kcal: 50}, '고친 줄은 옛 양을 이름으로 합친다');
  assert.deepEqual(m.editItem({...it, amount: '2병'}, 'name', '가 3병'), {...it, name: '가 3병'});
  assert.deepEqual(m.cleanItems([{name: '나', amount: '1개', kcal: 90.4, carb_g: 20, protein_g: 1, fat_g: 0, ref: 'D 1'}, {name: '', kcal: 1, carb_g: 0, protein_g: 0, fat_g: 0}, {name: '다', kcal: 9000, carb_g: 0, protein_g: 0, fat_g: 0}]),
    [{name: '나 1개', amount: '1인분', kcal: 90, carb_g: 20, protein_g: 1, fat_g: 0}]);
});

test('최근 먹은 음식 계산은 없다(요청 MEALCHIP) — 칩 줄을 없애며 recentFoods·RECENT_FOODS도 지웠다', () => {
  assert.equal(m.recentFoods, undefined);
  assert.equal(m.RECENT_FOODS, undefined);
});

test('음주: 1잔 더하기는 같은 종류·단위에 합치고 맨 뒤로(= 지난번), 빼면 0이 되면 줄이 빠짐, 6종류·50 넘으면 null', () => {
  let items = m.drinkAdd([], 'beer', 'glass', 1);
  items = m.drinkAdd(items, 'soju', 'bottle', 0.5);
  items = m.drinkAdd(items, 'beer', 'glass', 1);
  assert.deepEqual(items, [{type: 'soju', unit: 'bottle', n: 0.5}, {type: 'beer', unit: 'glass', n: 2}]);
  assert.equal(m.drinkText(items), '소주 ½병 · 맥주 2잔');
  assert.deepEqual(m.drinkAdd(items, 'soju', 'bottle', -1), [{type: 'beer', unit: 'glass', n: 2}]);
  assert.equal(m.drinkAdd([{type: 'beer', unit: 'can', n: 50}], 'beer', 'can', 1), null);
  const six = ['beer', 'soju', 'wine', 'makgeolli', 'other'].flatMap(t => [{type: t, unit: 'glass', n: 1}]).concat({type: 'beer', unit: 'can', n: 1});
  assert.equal(m.drinkAdd(six, 'wine', 'can', 1), null);
  assert.deepEqual(m.lastDrink([E('2026-10-05', 'drink', {items: [{type: 'wine', unit: 'glass', n: 1}, {type: 'soju', unit: 'bottle', n: 1}]}, {updated_at: '2026-10-05T12:00:00Z'})]), {type: 'soju', unit: 'bottle'});
  assert.equal(m.lastDrink([]), null);
  assert.equal(m.unitFor([], 'soju'), 'bottle');
  assert.equal(m.fmtCount(1.5), '1½');
});

test('음주 주간 합계(마신 날 수 포함, 목표·경고 없음)·칩 글자', () => {
  const list = [E('2026-10-05', 'drink', {items: [{type: 'beer', unit: 'glass', n: 2}]}), E('2026-10-06', 'drink', {items: [{type: 'beer', unit: 'glass', n: 2}, {type: 'soju', unit: 'bottle', n: 1}]}), E('2026-10-03', 'drink', {items: [{type: 'wine', unit: 'glass', n: 9}]})]; // 10-03 = 토요일(지난 주), 10-04 = 일요일(이번 주 첫날)
  assert.equal(m.weekDrinkText(m.weekDrink(list, '2026-10-06')), '이번 주 맥주 4잔 · 소주 1병 · 2일');
  assert.equal(m.weekDrinkText(m.weekDrink([], '2026-10-06')), '이번 주 없음');
  assert.equal(m.weekDrinkText(m.weekDrink([E('2026-10-04', 'drink', {items: [{type: 'wine', unit: 'glass', n: 1}]}), list[2]], '2026-10-06')), '이번 주 와인 1잔 · 1일'); // 일요일부터 이번 주, 토요일은 지난 주
  assert.equal(m.chipExtraMd('drink', [list[0]]), '맥주 2잔');
  assert.equal(m.chipExtraMd('drink', [list[1]]), '소주 1병 외');
  assert.equal(m.chipExtraMd('meal', [E('2026-10-06', 'meal', {slot: 'lunch', items: [{name: '가', kcal: 1850}]})]), '1,850kcal');
  assert.deepEqual(m.weekMeal([E('2026-10-05', 'meal', {items: [{kcal: 1000}]}), E('2026-10-06', 'meal', {items: [{kcal: 2000}]})], '2026-10-06'), {days: 2, avg: 1500});
});

// 요청 #4344: 음주 단위 바꾸기, 끼니별 합계, 같은 음식 한 줄.
test('음주 줄 단위 바꾸기: 그 줄만 바뀌고, 같은 종류·단위 줄이 있으면 합치고, 50을 넘으면 null', () => {
  assert.deepEqual(m.drinkRetag([{type: 'beer', unit: 'glass', n: 2}], 0, 'bottle'), [{type: 'beer', unit: 'bottle', n: 2}]);
  assert.deepEqual(m.drinkRetag([{type: 'soju', unit: 'glass', n: 1}, {type: 'beer', unit: 'glass', n: 2}], 1, 'can'), [{type: 'soju', unit: 'glass', n: 1}, {type: 'beer', unit: 'can', n: 2}], '바꾼 줄이 맨 뒤(지난번)로');
  assert.deepEqual(m.drinkRetag([{type: 'beer', unit: 'bottle', n: 1}, {type: 'beer', unit: 'glass', n: 2}], 1, 'bottle'), [{type: 'beer', unit: 'bottle', n: 3}]);
  assert.equal(m.drinkRetag([{type: 'beer', unit: 'bottle', n: 49}, {type: 'beer', unit: 'glass', n: 2}], 1, 'bottle'), null);
  assert.deepEqual(m.drinkRetag([{type: 'beer', unit: 'glass', n: 2}], 0, 'glass'), [{type: 'beer', unit: 'glass', n: 2}]);
  assert.deepEqual(['glass', 'bottle', 'can'].map(m.nextDrinkUnit), ['bottle', 'can', 'glass']);
  // 단위가 바뀌면 이번 주 합계 글자도 바뀐 단위
  const entries = [{day: '2026-10-06', data: {items: m.drinkRetag([{type: 'beer', unit: 'glass', n: 2}], 0, 'bottle')}}];
  assert.equal(m.weekDrinkText(m.weekDrink(entries, '2026-10-06')), '이번 주 맥주 2병 · 1일');
});
test('끼니별 합계 한 줄은 그 끼니 줄만 더하고 숫자 꼴은 오늘 줄과 같다, 같은 음식 이름은 한 줄', () => {
  const lunch = E('2026-10-06', 'meal', {slot: 'lunch', items: [{name: '가', kcal: 600, carb_g: 89, protein_g: 19, fat_g: 17}]});
  const dinner = E('2026-10-06', 'meal', {slot: 'dinner', items: [{name: '나', kcal: 300, carb_g: 40.5, protein_g: 10, fat_g: 5}]});
  assert.equal(m.slotTotalText('lunch', [lunch, dinner]), '점심 600kcal · 탄 89 · 단 19 · 지 17g');
  assert.equal(m.slotTotalText('breakfast', [lunch, dinner]), '아침 0kcal · 탄 0 · 단 0 · 지 0g');
  assert.equal(m.totalText(m.mealTotals([lunch, dinner])), '900kcal · 탄 129.5 · 단 29 · 지 22g');
  assert.deepEqual(m.dedupeItems([{name: '가상 밥'}, {name: '가상밥'}, {name: '국'}]).map(i => i.name), ['가상 밥', '국']);
  assert.equal(m.MEAL_PHOTOS_MAX, 4);
});

// ---- MEALPHOTO(요청 #4344): 하루 목표 대비 · 사진 가리키기 ----
test('목표 대비: 칸마다 현재/목표·%·넘김, 목표 없는 칸은 숫자만, 목표가 없으면 지금 모양 그대로', () => {
  const tot = {kcal: 1799, carb_g: 199, protein_g: 68, fat_g: 78};
  const goal = {kcal: 2000, carb_g: 250, protein_g: 90, fat_g: 60};
  assert.equal(m.dayGoalText(tot, goal), '오늘 kcal 1,799 / 2,000 · 탄 199/250 · 단 68/90 · 지 78/60');
  const p = m.goalProgress(tot, goal);
  assert.deepEqual(p.map(x => [x.key, x.pct, x.over]), [['kcal', 90, false], ['carb_g', 80, false], ['protein_g', 76, false], ['fat_g', 130, true]]);
  assert.equal(m.goalBar(130), 100); assert.equal(m.goalBar(-5), 0); assert.equal(m.goalBar(null), 0);
  assert.equal(m.dayGoalText(tot, {kcal: 2000}), '오늘 kcal 1,799 / 2,000 · 탄 199g · 단 68g · 지 78g');
  assert.equal(m.dayGoalText(tot, null), `오늘 ${m.totalText(tot)}`);
  assert.equal(m.dayGoalText(tot, {}), `오늘 ${m.totalText(tot)}`);
});

test('시트 주간 줄: kcal 목표가 있으면 하루 평균의 목표 대비 %, 없으면 지금 글 그대로', () => {
  assert.equal(m.weekMealText({days: 3, avg: 1850}, {kcal: 2000}), '이번 주 3일 기록 · 하루 평균 1,850kcal · 목표 대비 93%');
  assert.equal(m.weekMealText({days: 3, avg: 1850}, {carb_g: 250}), '이번 주 3일 기록 · 하루 평균 1,850kcal');
  assert.equal(m.weekMealText({days: 0, avg: 0}, {kcal: 2000}), '이번 주 없음');
});

test('사진 가리키기: ph(숫자)·att·gd만, 4개까지, 앞 판 한 장 모양도 읽음, 이상한 값은 버림', () => {
  const NOTE = '00000000-0000-4000-8000-0000000000aa';
  assert.deepEqual(m.photoRefs({src: 'gd', id: 'g1'}), [{src: 'gd', id: 'g1'}]);
  assert.deepEqual(m.photoRefs([{src: 'ph', id: '12'}, {src: 'ph', id: 'x1'}, {src: 'url', id: 'a'}, {src: 'att', id: `${NOTE}:f_1`, extra: 1}]),
    [{src: 'ph', id: '12'}, {src: 'att', id: `${NOTE}:f_1`}]);
  assert.equal(m.photoRefs(Array.from({length: 6}, (_, i) => ({src: 'ph', id: String(i + 1)}))).length, 4);
  assert.deepEqual(m.photoRefs(null), []);
  assert.equal(m.photoValue([]), null);
  assert.deepEqual(m.attRef(m.attId(NOTE, 'f_1')), {note: NOTE, file: 'f_1'});
  assert.equal(m.attRef('nope'), null);
});

// ---- MEALDAY(요청 #4184): 끼니 '하루' · 이름에 쓴 양 · 합계 줄 머리 ----
const FOOD = {name: '가상 밥', amount: '1인분', kcal: 100};
const at = (id, slot, time, items = [FOOD]) => ({id, day: '2026-10-05', data: {slot, items}, created_at: `2026-10-06T${time}:00Z`});
test("끼니 다섯 칸: 하루가 맨 끝, 지난 날은 '하루'가 미리 — 이미 적은 끼니가 있으면 가장 나중 것, 오늘은 시각 그대로(자정 근처 포함)", () => {
  assert.deepEqual(m.SLOTS.map(s => s.name), ['아침', '점심', '저녁', '간식', '하루']);
  assert.equal(m.slotName('day'), '하루');
  assert.equal(m.firstSlot('2026-10-05', '2026-10-06', 10), 'day');
  assert.equal(m.firstSlot('2026-10-05', '2026-10-06', 0), 'day', '자정을 막 넘긴 때의 어제도 지난 날');
  assert.equal(m.firstSlot('2026-10-06', '2026-10-06', 0), 'snack');
  assert.equal(m.firstSlot('2026-10-06', '2026-10-06', 23), 'snack');
  assert.equal(m.firstSlot('2026-10-06', '2026-10-06', 12, [at('a', 'day', '01:00')]), 'lunch');
  assert.equal(m.firstSlot('2026-10-05', '2026-10-06', 10, [at('b', 'lunch', '05:00'), at('a', 'breakfast', '01:00')]), 'lunch');
});
test("'하루'와 끼니가 겹칠 때만 묻는다: 처음 넣을 때 반대쪽 줄들, 이미 둘 다 있으면(더하기로 정한 날) 안 묻고, 사진만 남긴 줄은 세지 않는다", () => {
  const b = at('b', 'breakfast', '01:00'), l = at('l', 'lunch', '03:00'), d = at('d', 'day', '05:00'), photo = at('p', 'dinner', '04:00', []);
  const ids = (list, slot, skip) => m.slotClash(list, slot, skip).map(e => e.id);
  assert.deepEqual(ids([b, l, photo], 'day'), ['b', 'l']);
  assert.equal(m.slotNames(m.slotClash([l, b], 'day')), '아침·점심');
  assert.deepEqual(ids([d], 'lunch'), ['d']);
  assert.deepEqual(ids([b, d], 'day'), []);
  assert.deepEqual(ids([b, d], 'lunch'), []);
  assert.deepEqual(ids([b], 'lunch'), []);
  assert.deepEqual(ids([photo], 'day'), []);
  assert.deepEqual(ids([l], 'day', 'l'), [], '그 줄을 하루로 옮기는 것은 겹침이 아니다');
  assert.deepEqual(ids([b, l], 'day', 'l'), ['b']);
});
test("하루 합계·주간: '하루'만 있는 날도 기록한 날이고, 함께 있으면 모두 더한다", () => {
  const list = [E('2026-10-05', 'meal', {slot: 'day', items: [{name: '가', kcal: 1800}]}), E('2026-10-06', 'meal', {slot: 'lunch', items: [{name: '나', kcal: 600}]}), E('2026-10-06', 'meal', {slot: 'day', items: [{name: '다', kcal: 600}]})];
  assert.deepEqual(m.weekMeal(list, '2026-10-06'), {days: 2, avg: 1500});
  assert.equal(m.slotTotalText('day', list.slice(1)), '하루 600kcal · 탄 0 · 단 0 · 지 0g');
});
test('이름 끝의 양을 읽는다: 숫자·½·한글 수·반, 무게, 괄호 — 음식 이름의 글자는 양으로 잘못 읽지 않는다', () => {
  const q = n => { const r = m.nameQty(n); return r && [r.base, r.n, r.unit]; };
  assert.deepEqual(q('맥주 2병'), ['맥주', 2, '병']);
  assert.deepEqual(q('맥주2병'), ['맥주', 2, '병']);
  assert.deepEqual(q('김밥 한 줄 반'), ['김밥', 1.5, '줄']);
  assert.deepEqual(q('밥 반 공기'), ['밥', 0.5, '공기']);
  assert.deepEqual(q('파스타 1½인분'), ['파스타', 1.5, '인분']);
  assert.deepEqual(q('우유 1,000ml'), ['우유', 1000, 'ml']);
  assert.deepEqual(q('맥주 (2병)'), ['맥주', 2, '병']);
  for (const n of ['비빔밥', '왕만두개', '반반치킨', '가상 세트', '비타500', '맥주 1병 소주 2병', '2병', '']) assert.equal(q(n), null, n);
  assert.deepEqual(m.mealAsk('맥주 1병'), {name: '맥주', amount: '1병'});
  assert.deepEqual(m.mealAsk('맥주 2병'), {name: '맥주', amount: '2병'});
  assert.deepEqual(m.mealAsk('비빔밥'), {name: '비빔밥', amount: '1인분'});
  assert.deepEqual(m.mealAsk('맥주 1병 소주 2병'), {name: '맥주 1병 소주 2병', amount: '이름에 적힌 만큼'}, '못 나눈 양을 1인분이라고 하지 않는다');
});
test('참고 표 숫자는 이름 속 인분·무게만큼, 병·줄 같은 단위는 표로 세지 않는다', () => {
  const ref = {code: 'D1', name: '가상 볶음밥', base_g: 100, serving_g: 300, kcal: 180, carb_g: 28, protein_g: 5, fat_g: 5};
  const of = n => m.itemFromRef(ref, n, m.nameQty(n));
  assert.deepEqual(of('가상 볶음밥 2인분'), {name: '가상 볶음밥 2인분', amount: '1인분', kcal: 1080, carb_g: 168, protein_g: 30, fat_g: 30, ref: 'D1'});
  assert.equal(of('가상 볶음밥 ½인분').kcal, 270);
  assert.equal(of('가상 볶음밥 200g').kcal, 360);
  assert.deepEqual(['밥', '밥 2인분', '밥 200g', '맥주 2병', '김밥 한 줄'].map(n => m.tableQty(m.nameQty(n))), [true, true, true, false, false]);
});
test("옛 줄의 양은 이름 뒤에 붙여 보인다: 2병·½인분은 남고 1인분은 안 보이고, 이름이 이미 그 양이면 두 번 쓰지 않는다", () => {
  const L = (name, amount) => m.foodLabel({name, amount});
  assert.equal(L('맥주', '2병'), '맥주 2병');
  assert.equal(L('밥', '½인분'), '밥 ½인분');
  for (const a of ['1인분', '1 인분', '', undefined]) assert.equal(L('밥', a), '밥');
  assert.equal(L('맥주 2병', '2병'), '맥주 2병');
  assert.equal([...L('가'.repeat(40), '2병')].length, 40);
  assert.ok(L('가'.repeat(40), '2병').endsWith(' 2병'));
  assert.deepEqual(m.mergeAmount({name: '맥주', amount: '2병', kcal: 300}), {name: '맥주 2병', amount: '1인분', kcal: 300}, '숫자는 이미 그 양의 숫자라 그대로');
});
test("합계 줄 머리는 보고 있는 날: 오늘만 '오늘', 지난 날은 '12월 19일'", () => {
  assert.equal(m.dayHead('2026-12-20', '2026-12-20'), '오늘');
  assert.equal(m.dayHead('2026-12-19', '2026-12-20'), '12월 19일');
  assert.equal(m.dayGoalText({kcal: 100}, {kcal: 2000}, m.dayHead('2026-12-19', '2026-12-20')), '12월 19일 kcal 100 / 2,000 · 탄 0g · 단 0g · 지 0g');
});

// MEALPASTE(요청 #4483·#4323): 붙여 넣은 영양 표 읽기(app/repeat-meal-paste.mjs) 단위 시험. 지어낸 메뉴·값만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMealPaste, pasteNumber, pasteTotalDiff, userValues} from '../app/repeat-meal-paste.mjs';

const TAB = [
  '메뉴\t섭취 분량\t칼로리 (kcal)\t탄수화물 (g)\t단백질 (g)\t지방 (g)',
  '가상 잡곡밥\t1/2개 (약 105g)\t~152\t~33.3\t~3.0\t~0.9',
  '가상 김치찌개\t약 85~90%\t~480\t~15.8\t~28.0\t~33.3',
  '가상 나물\t1접시\t~190\t~20\t~6.2\t~9.8',
  '합계\t\t~822\t~69.1\t~37.2\t~44.0',
].join('\n');
const MD = [
  '사진 속 식사를 보고 대략 계산해 봤어요.',
  '',
  '| 메뉴 | 섭취 분량 | 칼로리 (kcal) | 탄수화물 (g) | 단백질 (g) | 지방 (g) |',
  '|---|---|---|---|---|---|',
  '| 가상 잡곡밥 | 1/2개 (약 105g) | ~152 | ~33.3 | ~3.0 | ~0.9 |',
  '| 가상 김치찌개 | 약 85~90% | ~480 | ~15.8 | ~28.0 | ~33.3 |',
  '| 가상 나물 | 1접시 | ~190 | ~20 | ~6.2 | ~9.8 |',
  '| **합계** |  | ~822 | ~69.1 | ~37.2 | ~44.0 |',
  '',
  '참고로 국물을 남기면 열량이 줄어요.',
].join('\n');
const WANT = [
  {name: '가상 잡곡밥 1/2개 (약 105g)', amount: '1인분', kcal: 152, carb_g: 33.3, protein_g: 3, fat_g: 0.9},
  {name: '가상 김치찌개 약 85~90%', amount: '1인분', kcal: 480, carb_g: 15.8, protein_g: 28, fat_g: 33.3},
  {name: '가상 나물 1접시', amount: '1인분', kcal: 190, carb_g: 20, protein_g: 6.2, fat_g: 9.8},
];

test('① 탭 표: 머리줄로 칸을 찾고 ~·약을 떼고 숫자만, 합계 줄은 줄로 넣지 않고 따로', () => {
  const r = parseMealPaste(TAB);
  assert.deepEqual(r.rows.map(x => x.item), WANT);
  assert.ok(r.rows.every(x => !x.bad));
  assert.deepEqual(r.total, {kcal: 822, carb_g: 69.1, protein_g: 37.2, fat_g: 44});
  assert.equal(r.over, 0);
});

test('② 설명 글 + 마크다운 표: 표 앞뒤 글은 버리고, 구분 줄(|---|)은 건너뛰고, 굵은 합계(**합계**)도 합계로', () => {
  const r = parseMealPaste(MD);
  assert.deepEqual(r.rows.map(x => x.item), WANT);
  assert.deepEqual(r.total, {kcal: 822, carb_g: 69.1, protein_g: 37.2, fat_g: 44});
  assert.deepEqual(parseMealPaste(MD), r, '같은 입력 → 같은 결과');
});

test('머리줄 변형: 열량·kcal 괄호 없음·칸 순서 바뀜·양 칸 없음도 머리줄 이름으로 칸을 찾는다', () => {
  const r = parseMealPaste(['| 지방(g) | 음식 | 열량 | 단백질 | 탄수화물 |', '|:--|:--:|--:|---|---|', '| 2 | 가상 떡 | 1,234 | 4.5 | 50 |'].join('\n'));
  assert.deepEqual(r.rows[0].item, {name: '가상 떡', amount: '1인분', kcal: 1234, carb_g: 50, protein_g: 4.5, fat_g: 2});
  const t = parseMealPaste('품목\t칼로리\t탄수화물\t단백질\t지방\t포화지방\n가상 빵\t300 kcal\t40g\t8g\t12g\t5g');
  assert.deepEqual(t.rows[0].item, {name: '가상 빵', amount: '1인분', kcal: 300, carb_g: 40, protein_g: 8, fat_g: 12}, '포화지방 칸은 지방으로 고르지 않는다');
});

test('범위는 가운데 값, 숫자 읽기 규칙', () => {
  assert.equal(pasteNumber('480~520'), 500);
  assert.equal(pasteNumber('약 480-520kcal'), 500);
  assert.equal(pasteNumber('~1,050'), 1050);
  assert.equal(pasteNumber('≈ 20.5 g'), 20.5);
  assert.equal(pasteNumber(''), null);
  assert.equal(pasteNumber('-'), null);
  assert.ok(Number.isNaN(pasteNumber('많음')));
  const r = parseMealPaste('| 메뉴 | 칼로리 | 탄수화물 | 단백질 | 지방 |\n|---|---|---|---|---|\n| 가상 면 | 480~520 | 60~70 | 10 | 5~6 |');
  assert.deepEqual(r.rows[0].item, {name: '가상 면', amount: '1인분', kcal: 500, carb_g: 65, protein_g: 10, fat_g: 5.5});
});

test('못 읽는 줄: 읽은 숫자만 채우고 그 줄만 bad 표시, 다른 줄은 그대로', () => {
  const r = parseMealPaste(['| 메뉴 | 칼로리 | 탄수화물 | 단백질 | 지방 |', '|---|---|---|---|---|', '| 가상 죽 | 많음 | 30 | 5 | 2 |', '| 가상 과일 | 80 |  | 1 | 0 |', '| 가상 차 | 5 | 1 | 0 | 0 |'].join('\n'));
  assert.deepEqual(r.rows.map(x => x.bad), [true, true, false]);
  assert.deepEqual(r.rows[0].item, {name: '가상 죽', amount: '1인분', kcal: 0, carb_g: 30, protein_g: 5, fat_g: 2});
  assert.deepEqual(r.rows[1].item, {name: '가상 과일', amount: '1인분', kcal: 80, carb_g: 0, protein_g: 1, fat_g: 0});
  assert.equal(parseMealPaste('| 메뉴 | 칼로리 |\n|---|---|\n| 가상 술 | 99999 |').rows[0].bad, true, '범위 밖 숫자도 못 읽은 줄');
});

test('표가 아니면 null(지금처럼 글로 들어감)', () => {
  assert.equal(parseMealPaste('가상 볶음밥'), null);
  assert.equal(parseMealPaste('점심에 가상 국수 먹음\n맛있었다'), null);
  assert.equal(parseMealPaste('a\tb\tc\n1\t2\t3'), null, '머리줄에 메뉴·숫자 칸이 없으면 표가 아님');
  assert.equal(parseMealPaste('| 메뉴 | 칼로리 |\n|---|---|'), null, '줄이 없으면 표가 아님');
  assert.equal(parseMealPaste(''), null);
});

test('15줄 넘으면 앞 15줄만, 넘친 수를 알려 준다', () => {
  const body = Array.from({length: 17}, (_, i) => `가상 음식${i}\t${i + 1}`).join('\n');
  const r = parseMealPaste(`메뉴\t칼로리\n${body}`);
  assert.equal(r.rows.length, 15);
  assert.equal(r.over, 2);
});

test('합계 비교: 붙여 넣은 합계와 10% 넘게 다른 칸만', () => {
  assert.deepEqual(pasteTotalDiff(WANT, {kcal: 822, carb_g: 69.1, protein_g: 37.2, fat_g: 44}), []);
  assert.deepEqual(pasteTotalDiff(WANT, {kcal: 1000, carb_g: 69.1, protein_g: 0, fat_g: 44}), [{key: 'kcal', pasted: 1000, sum: 822}]);
  assert.deepEqual(pasteTotalDiff(WANT, null), []);
});

test('사람이 준 값인 칸: 참고 표 코드 없이 숫자가 있는 칸만(이름·양을 바꿔도 추정으로 덮지 않음)', () => {
  assert.equal(userValues(WANT[0]), true);
  assert.equal(userValues({name: '가', amount: '1인분', kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0}), false, '숫자가 없으면 추측해서 채움');
  assert.equal(userValues({name: '가', amount: '1인분', kcal: 540, ref: 'D001'}), false, '참고 표 줄은 이름을 바꾸면 다시 찾음');
});

// MEALPASTE3(요청 #4483, 12/16): 표가 아닌 '항목: 값' 줄 글도 앱이 읽는다(사용자가 붙여 넣은 원문 그대로).
test("'항목: 값' 줄 글 — 사용자 원문(이름 줄 + 칼로리·탄·단·지 줄)", () => {
  const r = parseMealPaste('홍소육덮밥\n칼로리: 960 kcal\n탄수화물: 86 g\n단백질: 43 g\n지방: 48 g');
  assert.deepEqual(r.rows, [{item: {name: '홍소육덮밥', amount: '1인분', kcal: 960, carb_g: 86, protein_g: 43, fat_g: 48}, bad: false}]);
  assert.equal(r.total, null);
});
test("'항목: 값' 줄 글 — 여러 음식·목록 기호·범위·합계·설명 글 섞임·음식/양 줄·순서 바뀜", () => {
  const r = parseMealPaste('아래는 계산 결과입니다:\n- **가상 김밥**\n  - 칼로리: 약 480~520 kcal\n  - 탄수화물: 70g\n  - 단백질: 12g\n  - 지방: 14g\n\n음식: 가상 라면\n양: 1그릇\n지방: 16 g\n열량: 500kcal\n탄수화물: 80g\n단백질: 10g\n\n합계 칼로리: 1000 kcal\n참고: 추정치예요');
  assert.deepEqual(r.rows.map(x => x.item), [
    {name: '가상 김밥', amount: '1인분', kcal: 500, carb_g: 70, protein_g: 12, fat_g: 14},
    {name: '가상 라면 1그릇', amount: '1인분', kcal: 500, carb_g: 80, protein_g: 10, fat_g: 16},
  ]);
  assert.deepEqual(r.rows.map(x => x.bad), [false, false]);
  assert.equal(r.total.kcal, 1000);
});
test("'항목: 값' 줄 글 — 숫자 일부가 없으면 그 줄만 bad, 숫자 없는 글·한 줄 음식 이름은 null(AI·찾기로)", () => {
  const r = parseMealPaste('가상 국\n칼로리: 60 kcal\n단백질: 4 g');
  assert.equal(r.rows[0].bad, true);
  assert.equal(r.rows[0].item.kcal, 60);
  assert.equal(parseMealPaste('점심은 가볍게 먹었어요.\n그리고 커피도 마셨어요.'), null);
  assert.equal(parseMealPaste('닭가슴살 200g'), null);
  assert.equal(parseMealPaste(''), null);
});

test("총합만 있는 글(2026-12-27): 줄 앞 보이지 않는 글자와 숫자 뒤 괄호 설명이 있어도 숫자를 모두 읽는다", () => {
  const z = '\u200b', sum = `총합 (다 드셨을 때 예상치)\n${z}칼로리: 약 980 kcal (국물 반 정도 남길 시 약 900 kcal)\n${z}탄수화물: 약 144 g\n${z}단백질: 약 29 g\n${z}지방: 약 32 g`;
  const got = parseMealPaste(sum);
  assert.equal(got.rows.length, 1); assert.equal(got.rows[0].bad, false);
  const {kcal, carb_g, protein_g, fat_g} = got.rows[0].item;
  assert.deepEqual([kcal, carb_g, protein_g, fat_g], [980, 144, 29, 32]);
  // 음식 줄이 따로 있으면 총합은 합계로만(두 번 더하지 않는다)
  const both = parseMealPaste(`가상 라면\n칼로리: 500 kcal\n탄수화물: 80 g\n단백질: 10 g\n지방: 16 g\n\n${sum}`);
  assert.deepEqual(both.rows.map(r => r.item.kcal), [500]); assert.equal(both.total.kcal, 980);
  assert.equal(pasteNumber('1,234 (대략)'), 1234); assert.equal(pasteNumber('480~520 kcal (한 그릇)'), 500); assert.ok(Number.isNaN(pasteNumber('모름 (480)')));
});

// MEALPASTE4(2026-12-28): 모양을 맞추지 않고 숫자를 찾는다. 사용자가 두 번 넘게 겪은 '못 읽음'은 늘 새 모양에서 났다.
test('정해진 모양이 없는 채팅 글: 이름 없이 합계 숫자만 있어도 네 숫자를 모두 읽는다', () => {
  const same = ['총 약 825 kcal야.\n탄 105g / 단 30g / 지 31g', '총 약 825 kcal야. 탄 105g / 단 30g / 지 31g', '탄단지 105/30/31, 825kcal', '825 kcal\n105g 탄수화물\n30g 단백질\n31g 지방',
    '**칼로리**: 825kcal (탄 105g · 단 30g · 지 31g)', '칼로리 825\n탄수화물 105\n단백질 30\n지방 31', '예상 칼로리는 약 825kcal입니다!\n- 탄수화물 약 105g\n- 단백질 약 30g\n- 지방 약 31g',
    '총 칼로리: 825 kcal\n탄: 105 g\n단: 30 g\n지: 31 g', '1인분 기준 약 800~850 kcal 정도예요.\n탄수화물 105g, 단백질 30g, 지방 31g (포화지방 9g)'];
  for (const text of same) {
    const r = parseMealPaste(text);
    assert.deepEqual(r?.rows, [{item: {name: '한 끼', amount: '1인분', kcal: 825, carb_g: 105, protein_g: 30, fat_g: 31}, bad: false}], text);
    assert.equal(r.nameless, true, text); assert.equal(r.prose, false, text);
  }
});
test('정해진 모양이 없는 채팅 글: 이름이 있으면 음식마다, 합계는 합계로만', () => {
  assert.deepEqual(parseMealPaste('가상 볶음에 주먹밥 1인분\n총 약 825 kcal야.\n탄 105g / 단 30g / 지 31g').rows.map(r => [r.item.name, r.item.kcal, r.item.fat_g]), [['가상 볶음에 주먹밥 1인분', 825, 31]]);
  const two = parseMealPaste('가상 김밥 450kcal (탄 70, 단 12, 지 14)\n가상 라면 1그릇 500kcal (탄 80 / 단 10 / 지 16)\n총 950kcal');
  assert.deepEqual(two.rows.map(r => [r.item.name, r.item.kcal, r.bad]), [['가상 김밥', 450, false], ['가상 라면 1그릇', 500, false]]);
  assert.equal(two.total.kcal, 950); assert.equal(two.nameless, undefined);
  assert.equal(parseMealPaste('이 사진은 가상 볶음으로 보여요.\n약 825 kcal, 탄 105 단 30 지 31').prose, true, '이름이 문장 속에 있으면 AI에 먼저 묻는다');
});

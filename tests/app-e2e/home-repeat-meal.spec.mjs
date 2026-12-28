import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY as TODAY } from './helpers/repeat-server.mjs';
// HAB-식사음주(요청 4184, 설계 docs/design/repeat-tracks.md 5-3·5-4·12·13·15-2 E·F절, 사용자 결정 12/12 18:31 "앱에 사진 올리면 알아서"):
// 꾸준히 줄 아래 식사(MEALPASTE 요청 #4483: 영양 표 붙여 넣기 → 줄마다 채움, 사진은 기록만 — AI 계산 없음, 음식 찾기, 하루 합계)·음주.
// 가짜 서버(helpers/repeat-server.mjs)·가짜 AI 답·가짜 음식 이름만. 시계 2026-10-06(화) 10:00 KST = 아침.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, name) => line(page).locator('[data-repeat-chip]', { hasText: name });
const meal = page => line(page).locator('.hrp-meal');
const drink = page => line(page).locator('.hrp-drink');
// MEALPHOTO(요청 #4344): 사진 가리키기 한 번 저장(photo 칸만 고치는 PATCH)은 home-repeat-meal-photo.spec.mjs가 본다 — 여기 쓰기 수에서는 뺀다.
const photoOnly = c => c.method === 'PATCH' && c.body && Object.keys(c.body).join() === 'photo';
const writes = (s, path) => s.calls.filter(c => c.method !== 'GET' && !photoOnly(c) && (!path || c.path.endsWith(path)));
const TRACKS = [T('m', '식사', { shape: 'meal', cadence: 'log' }), T('d', '음주', { shape: 'drink', cadence: 'log', sort: 1 })];
const PAST = [
  E('p1', 'm', '2026-10-05', 'meal', { slot: 'dinner', items: [{ name: '가상 국수', amount: '1인분', kcal: 480, carb_g: 88, protein_g: 16, fat_g: 4 }] }),
  E('p2', 'd', '2026-10-05', 'drink', { items: [{ type: 'beer', unit: 'glass', n: 2 }] }),
];
const FOODS = [{ code: 'D001', name: '가상 볶음밥', base_g: 100, serving_g: 300, kcal: 180, carb_g: 28, protein_g: 5, fat_g: 5 }];
const AI_ITEMS = [
  { name: '가상 볶음밥', amount: '1인분', kcal: 540, carb_g: 84, protein_g: 15, fat_g: 15, ref: 'D001' },
  { name: '가상 국', amount: '1그릇', kcal: 60, carb_g: 5, protein_g: 4, fat_g: 2 },
];
// 1×1 PNG(가짜 사진).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const photo = { name: 'meal.png', mimeType: 'image/png', buffer: PNG };

async function boot(page, width, height, opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, entries: PAST, foods: FOODS, ai: async () => ({ body: { ok: true, kind: 'meal_photo', food: true, items: AI_ITEMS } }), ...opts });
  const home = await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(2);
  return { ...srv, home, errors };
}
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1);

// MEALPASTE(요청 #4483): 다른 AI 채팅에서 받은 영양 표(② 설명 글 + 마크다운 표). 지어낸 메뉴·값만, 세 줄 합 822kcal.
const MD_TABLE = [
  '사진 속 식사를 보고 대략 계산해 봤어요.',
  '',
  '| 메뉴 | 섭취 분량 | 칼로리 (kcal) | 탄수화물 (g) | 단백질 (g) | 지방 (g) |',
  '|---|---|---|---|---|---|',
  '| 가상 잡곡밥 | 1/2개 (약 105g) | ~152 | ~33.3 | ~3.0 | ~0.9 |',
  '| 가상 김치찌개 | 약 85~90% | ~480 | ~15.8 | ~28.0 | ~33.3 |',
  '| 가상 나물 | 1접시 | ~190 | ~20 | ~6.2 | ~9.8 |',
  '| 합계 |  | ~822 | ~69.1 | ~37.2 | ~44.0 |',
  '',
  '국물을 남기면 열량이 줄어요.',
].join('\n');
const PASTED = [
  { name: '가상 잡곡밥 1/2개 (약 105g)', amount: '1인분', kcal: 152, carb_g: 33.3, protein_g: 3, fat_g: 0.9 },
  { name: '가상 김치찌개 약 85~90%', amount: '1인분', kcal: 480, carb_g: 15.8, protein_g: 28, fat_g: 33.3 },
  { name: '가상 나물 1접시', amount: '1인분', kcal: 190, carb_g: 20, protein_g: 6.2, fat_g: 9.8 },
];
// 붙여 넣기(클립보드 글) 흉내(MEALPASTE3): 그 칸에 글을 줄바꿈 그대로 넣는다(저절로 읽지 않는다). pasteGo = 붙여 넣고 [입력].
async function pasteInto(locator, text) {
  await locator.focus();
  await locator.evaluate((el, t) => {
    const dt = new DataTransfer(); dt.setData('text/plain', t);
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    if (el.dispatchEvent(ev)) { el.value += t; el.dispatchEvent(new Event('input', { bubbles: true })); }
  }, text);
}
async function pasteGo(page, text) {
  await pasteInto(meal(page).locator('[data-meal-q]'), text);
  await meal(page).locator('[data-meal-go]').click();
}

for (const [width, height] of [[412, 915], [884, 1104], [1280, 900]]) {
  test(`${width}: 식사 — 칩 = 칸, 끼니 미리 고름, 영양 표 붙여 넣기 = 3줄 채움·합계 822 → [저장] → 새로 불러와도 남음, AI 호출 없음`, async ({ page }) => {
    const f = await boot(page, width, height);
    await chip(page, '식사').click();
    await expect(meal(page)).toBeVisible();
    await expect(chip(page, '식사')).not.toHaveAttribute('aria-pressed', 'true'); // 칸만 열림, 했음은 기록 줄이 생길 때
    await expect(meal(page).locator('[data-meal-slot="breakfast"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 0kcal · 탄 0 · 단 0 · 지 0g');
    await expect(meal(page).locator('[data-meal-q]')).toHaveAttribute('placeholder', '음식 찾기·표 붙여 넣기');
    await pasteGo(page, MD_TABLE);
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(3);
    await expect(meal(page).locator('[data-meal-q]')).toHaveValue(''); // 표 글은 찾기 칸에 들어가지 않는다
    await expect(meal(page).locator('[data-meal-item="0"] [data-meal-k="name"]')).toHaveValue('가상 잡곡밥 1/2개 (약 105g)'); // 분량 글은 이름 뒤에(요청 #4184)
    await expect(meal(page).locator('[data-meal-item="1"] [data-meal-k="kcal"]')).toHaveValue('480');
    await expect(meal(page).locator('[data-meal-est]')).toHaveCount(0);
    await expect(meal(page).locator('[data-meal-bad]')).toHaveCount(0);
    await expect(meal(page).locator('[data-meal-paste-diff]')).toHaveCount(0); // 붙여 넣은 합계와 같음
    await expect(meal(page).locator('[data-meal-slot-total]')).toHaveText('아침 822kcal · 탄 69.1 · 단 37.2 · 지 44g');
    await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 822kcal · 탄 69.1 · 단 37.2 · 지 44g');
    await expect(chip(page, '식사')).toHaveAttribute('aria-pressed', 'true');
    await expect(meal(page).locator('[data-meal-save]')).toHaveAttribute('data-save-state', 'saved'); // SAVE1: 저절로 저장이 끝나면 꺼짐(✓)
    await expect.poll(() => f.state.entries.filter(e => e.day === TODAY && e.kind === 'meal').map(e => ({ est: !!e.estimated, data: e.data }))).toEqual([{ est: false, data: { slot: 'breakfast', items: PASTED } }]);
    expect(f.state.aiCalls).toEqual([]); // 앱 안에서 읽는다(AI 호출 없음)
    // 이름을 바꿔도 붙여 넣은 숫자는 추정으로 덮지 않는다(#4323).
    const name1 = meal(page).locator('[data-meal-item="1"] [data-meal-k="name"]');
    await name1.fill('가상 찌개'); await name1.press('Enter');
    await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data.items[1]).toMatchObject({ name: '가상 찌개', kcal: 480 });
    await expect(meal(page).locator('[data-meal-item="1"] [data-meal-k="kcal"]')).toHaveValue('480');
    expect(f.state.aiCalls).toEqual([]);
    // 칸이 폰 하단바에 가리지 않고, 가로 넘침이 없다.
    if (width < 1000) {
      const box = await meal(page).boundingBox(), tabs = await page.locator('.mobile-tabs').boundingBox();
      if (tabs) expect(box.y + box.height).toBeLessThanOrEqual(tabs.y + 1);
    }
    expect(await noOverflow(page)).toBe(true);
    // 새로 불러와도 남는다(서버 기록 줄에서 다시 그림). 다시 불러온 뒤에도 이름을 바꾸면 숫자는 그대로(AI 호출 없음).
    await page.reload();
    await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(2);
    await chip(page, '식사').click();
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(3);
    await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 822kcal · 탄 69.1 · 단 37.2 · 지 44g');
    const name0 = meal(page).locator('[data-meal-item="0"] [data-meal-k="name"]');
    await name0.fill('가상 현미밥'); await name0.press('Enter');
    await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data.items[0]).toMatchObject({ name: '가상 현미밥', kcal: 152, carb_g: 33.3 });
    expect(f.state.aiCalls).toEqual([]);
    expect(f.errors).toEqual([]);
  });
}

// MEALPASTE2: 폰 키보드 클립보드(삼성 키보드 등)는 paste 사건 없이 글을 바로 넣는다 — 찾기 칸이 한 줄·20자 칸이면 줄바꿈이 지워지고 잘려 표가 사라졌다.
// keyboard.insertText = 사건 없이 글자 넣기(브라우저가 칸 규칙대로 받음). 붙여 넣는 길이 무엇이든 표 글 전체가 한 곳(parseMealPaste)으로 가야 한다.
for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 식사 붙여 넣기(MEALPASTE2) — paste 사건 없는 키보드식 넣기도 설명 글 + 마크다운 표·탭 표를 줄마다 채움, 짧은 글은 찾기`, async ({ page }) => {
    const f = await boot(page, width, height);
    await chip(page, '식사').click();
    await meal(page).locator('[data-meal-slot="lunch"]').click();
    const q = meal(page).locator('[data-meal-q]');
    await q.focus();
    await page.keyboard.insertText(MD_TABLE);
    await expect(q).toHaveValue(MD_TABLE); // 줄바꿈 그대로 칸에 보인다(저절로 읽지 않음)
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(0);
    await expect(meal(page).locator('[data-meal-own]')).toHaveCount(0);
    await meal(page).locator('[data-meal-go]').click(); // [입력]
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(3);
    await expect(q).toHaveValue('');
    await expect(meal(page).locator('[data-meal-item="1"] [data-meal-k="name"]')).toHaveValue('가상 김치찌개 약 85~90%');
    await expect(meal(page).locator('[data-meal-own]')).toHaveCount(0); // '직접 넣기' 후보가 뜨지 않는다
    await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data).toEqual({ slot: 'lunch', items: PASTED });
    // 탭 표(화면 표 복사)도 키보드식으로.
    await meal(page).locator('[data-meal-slot="dinner"]').click();
    await q.focus();
    await page.keyboard.insertText(['메뉴\t섭취 분량\t열량\t탄수화물\t단백질\t지방', '가상 국수\t1그릇\t480\t90\t15\t5', '가상 만두\t3개\t300\t30\t10\t8'].join('\n'));
    await meal(page).locator('[data-meal-go]').click();
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
    await expect(meal(page).locator('[data-meal-item="1"] [data-meal-k="kcal"]')).toHaveValue('300');
    await expect(q).toHaveValue('');
    // 표가 아닌 짧은 글은 지금처럼 찾기 칸에 글로.
    await q.focus();
    await page.keyboard.insertText('가상 볶음');
    await expect(q).toHaveValue('가상 볶음');
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
    // 여러 줄 글은 지우지 않고 그대로 두고(찾기 결과 없음), 칸이 줄 수만큼 늘어난다.
    await q.fill('');
    await q.focus();
    const h1 = (await q.boundingBox()).height;
    await page.keyboard.insertText('가상볶음밥한그릇먹었어요오늘점심에맛있게먹음\n둘째 줄\n셋째 줄');
    await expect(q).toHaveValue('가상볶음밥한그릇먹었어요오늘점심에맛있게먹음\n둘째 줄\n셋째 줄');
    await expect.poll(async () => (await q.boundingBox()).height).toBeGreaterThan(h1 + 10);
    await q.fill('');
    expect(f.state.aiCalls).toEqual([]); // 붙여 넣은 표는 AI 없이
    // 폰 키보드 줄바꿈 키(keydown Enter 없이 줄바꿈 넣기) = Enter: 줄바꿈은 안 들어가고 직접 넣기 한 줄.
    await q.fill('가상 샐러드');
    await q.evaluate(el => el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true })));
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(3);
    await expect(meal(page).locator('[data-meal-item="2"] [data-meal-k="name"]')).toHaveValue('가상 샐러드');
    await expect(q).toHaveValue('');
    expect(await noOverflow(page)).toBe(true);
    expect(f.errors).toEqual([]);
  });
}

test('412: 식사 붙여 넣기 — 탭 표도 같은 줄, 못 읽은 줄만 "숫자 확인", 합계가 10% 넘게 다르면 끼니 합계 옆에 작게, 표가 아니면 글 그대로', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await chip(page, '식사').click();
  await meal(page).locator('[data-meal-slot="lunch"]').click();
  const tab = ['메뉴\t섭취 분량\t열량\t탄수화물\t단백질\t지방', '가상 국수\t1그릇\t480~520\t90\t15\t5', '가상 만두\t3개\t많음\t30\t10\t8', '합계\t\t1,000\t120\t25\t13'].join('\n');
  await pasteGo(page, tab);
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
  await expect(meal(page).locator('[data-meal-item="0"] [data-meal-k="kcal"]')).toHaveValue('500'); // 범위 = 가운데 값
  await expect(meal(page).locator('[data-meal-item="0"] [data-meal-bad]')).toHaveCount(0);
  await expect(meal(page).locator('[data-meal-item="1"] [data-meal-bad]')).toHaveText('숫자 확인');
  await expect(meal(page).locator('[data-meal-item="1"] [data-meal-k="kcal"]')).toHaveValue('0');
  await expect(meal(page).locator('[data-meal-paste-diff]')).toHaveText('붙여 넣은 합계 1,000kcal');
  await expect(meal(page).locator('[data-meal-slot-total]')).toContainText('점심 500kcal');
  // 못 읽은 칸을 손으로 고치면 '숫자 확인'이 사라진다.
  const k1 = meal(page).locator('[data-meal-item="1"] [data-meal-k="kcal"]');
  await k1.fill('300'); await k1.press('Enter');
  await expect(meal(page).locator('[data-meal-bad]')).toHaveCount(0);
  await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data).toEqual({ slot: 'lunch', items: [
    { name: '가상 국수 1그릇', amount: '1인분', kcal: 500, carb_g: 90, protein_g: 15, fat_g: 5 }, { name: '가상 만두 3개', amount: '1인분', kcal: 300, carb_g: 30, protein_g: 10, fat_g: 8 }] });
  // 표가 아닌 글은 지금처럼 찾기 칸에 글로 들어간다.
  await pasteInto(meal(page).locator('[data-meal-q]'), '가상 볶음');
  await expect(meal(page).locator('[data-meal-q]')).toHaveValue('가상 볶음');
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
  expect(f.state.aiCalls).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('412: 식사 — 음식 찾기(참고 표) = 1인분 숫자 그대로 한 줄(추정 아님), 표에 없는 이름은 Enter로 직접 넣기, 최근 음식 칩, 끼니 바꾸기', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await chip(page, '식사').click();
  await meal(page).locator('[data-meal-slot="lunch"]').click();
  const q = meal(page).locator('[data-meal-q]');
  await q.fill('볶음');
  await expect(meal(page).locator('[data-meal-ref]')).toHaveText(/가상 볶음밥/);
  await meal(page).locator('[data-meal-ref="0"]').click();
  await expect.poll(() => writes(f.state, 'app_repeat_entries').at(-1)?.body).toMatchObject({ kind: 'meal', data: { slot: 'lunch', items: [{ name: '가상 볶음밥', amount: '1인분', kcal: 540, carb_g: 84, protein_g: 15, fat_g: 15, ref: 'D001' }] } });
  expect(writes(f.state, 'app_repeat_entries').at(-1).body.estimated).toBeUndefined();
  await expect(meal(page).locator('[data-meal-est]')).toHaveCount(0);
  // 표에 없는 이름: Enter = 직접 넣기(숫자 0, 사람이 채움). 같은 끼니 같은 줄에 더해진다.
  await meal(page).locator('[data-meal-q]').fill('가상 샐러드');
  await meal(page).locator('[data-meal-q]').press('Enter');
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
  await expect.poll(() => f.state.entries.filter(e => e.day === TODAY && e.kind === 'meal').map(e => e.data.items.map(i => i.name))).toEqual([['가상 볶음밥', '가상 샐러드']]);
  // 최근 음식 칩 줄은 없다(요청 MEALCHIP: 사용자 결정 '없애자'). 지난 기록이 있어도 끼니 단추 아래에 칩이 뜨지 않는다.
  await meal(page).locator('[data-meal-slot="snack"]').click();
  await expect(meal(page).locator('[data-meal-recent]')).toHaveCount(0);
  await expect(meal(page).locator('[aria-label="최근 먹은 음식"]')).toHaveCount(0);
  await meal(page).locator('[data-meal-q]').fill('가상 간식');
  await meal(page).locator('[data-meal-q]').press('Enter');
  await expect.poll(() => f.state.entries.filter(e => e.day === TODAY && e.data.slot === 'snack').map(e => e.data.items[0].name)).toEqual(['가상 간식']);
  // 마지막 줄 ✕ = 줄과 묶음이 함께 휴지통(지우기 요청 없음) + [되돌리기]. [삭제] 글 단추는 없다.
  await expect(meal(page).locator('[data-meal-trash]')).toHaveCount(0);
  await meal(page).locator('[data-meal-item="0"] [data-meal-del]').click();
  await expect.poll(() => f.state.entries.find(e => e.data.slot === 'snack')?.deleted_at).toBeTruthy();
  expect(f.state.calls.filter(c => c.method === 'DELETE' && c.path.endsWith('app_repeat_entries'))).toEqual([]);
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => f.state.entries.find(e => e.data.slot === 'snack')?.deleted_at).toBeNull();
  expect(f.errors).toEqual([]);
});

// 요청 #4323: 식사 칸 [저장] 단추 + 표에 없는 음식(이름+양)은 서버 AI 추정(같은 meal_photo 길, 글 입력). 가짜 서버·가짜 AI 답·가짜 이름만.
const textAi = (kcal = 320) => async body => ({ body: { ok: true, kind: 'meal_photo', food: true, items: [{ name: body.name, amount: body.amount, kcal, carb_g: 50, protein_g: 10, fat_g: 8 }] } });
const num = (page, i, k) => meal(page).locator(`[data-meal-item="${i}"] [data-meal-k="${k}"]`);

test('412: 식사 [저장] — 저절로 저장되면 꺼지고(SAVE1), 고쳐서 누르면 알림 한 번, 서버 오류면 켜진 채 오류 알림 + [다시 시도]로 저장됨', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await chip(page, '식사').click();
  await meal(page).locator('[data-meal-q]').fill('볶음');
  await meal(page).locator('[data-meal-ref="0"]').click();
  await expect.poll(() => writes(f.state, 'app_repeat_entries').length).toBe(1); // 자동 저장은 그대로
  const save = meal(page).locator('[data-meal-save]');
  await expect(save).toHaveText('저장');
  await expect(save).toBeDisabled();
  await num(page, 0, 'kcal').fill('550'); await save.click();
  await expect(page.locator('.kptu-notice').filter({ hasText: '저장했어요.' })).toBeVisible();
  // 서버가 저장을 거절하는 동안: 숫자를 고치면 자동 저장이 실패하고 [저장]도 실패 알림만(성공 알림 없음).
  f.state.entryFail = true;
  await num(page, 0, 'kcal').fill('600'); await num(page, 0, 'kcal').press('Enter');
  await expect(page.getByRole('button', { name: '다시 시도' }).first()).toBeVisible();
  await expect(page.locator('.kptu-notice').filter({ hasText: '저장했어요.' })).toHaveCount(0);
  await save.click();
  await expect(page.getByRole('button', { name: '다시 시도' }).first()).toBeVisible();
  await expect(page.locator('.kptu-notice').filter({ hasText: '저장했어요.' })).toHaveCount(0);
  // 서버가 돌아온 뒤 [다시 시도] = 저장됨(저장 호출이 나가고 서버 값이 바뀜).
  f.state.entryFail = false;
  await page.getByRole('button', { name: '다시 시도' }).first().click();
  await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data.items[0].kcal).toBe(600);
  expect(f.errors).toEqual([]);
});

test('412: 식사 이름+양 → 표에 없으면 서버 AI 추정(채움·추정 꼬리표·하루 합계), 표에 있으면 AI 안 부름, 숫자 고치면 꼬리표 사라짐', async ({ page }) => {
  let release;
  const gate = new Promise(r => { release = r; });
  const f = await boot(page, 412, 915, { ai: async body => { await gate; return textAi(320)(body); } });
  await chip(page, '식사').click();
  // 표에 있는 음식(음식 찾기): AI 호출 없음.
  await meal(page).locator('[data-meal-q]').fill('볶음');
  await meal(page).locator('[data-meal-ref="0"]').click();
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(1);
  expect(f.state.aiCalls).toHaveLength(0);
  // 표에 없는 이름(Enter): 숫자 칸·안내 자리가 바로 잡히고('추정 중…'), 답이 오면 같은 자리에 값이 채워진다.
  await meal(page).locator('[data-meal-q]').fill('가상 샐러드');
  await meal(page).locator('[data-meal-q]').press('Enter');
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
  await expect(meal(page).locator('[data-meal-item="1"] [data-meal-busy]')).toHaveText('추정 중…');
  await expect(num(page, 1, 'kcal')).toBeVisible();
  const boxBefore = await meal(page).locator('[data-meal-item="1"]').boundingBox();
  release();
  await expect(num(page, 1, 'kcal')).toHaveValue('320');
  await expect(num(page, 1, 'carb_g')).toHaveValue('50');
  await expect(num(page, 1, 'protein_g')).toHaveValue('10');
  await expect(num(page, 1, 'fat_g')).toHaveValue('8');
  await expect(meal(page).locator('[data-meal-busy]')).toHaveCount(0);
  const boxAfter = await meal(page).locator('[data-meal-item="1"]').boundingBox();
  expect(Math.abs(boxAfter.height - boxBefore.height)).toBeLessThanOrEqual(1); // 자리 미리 잡음 — 높이가 변하지 않는다
  await expect(meal(page).locator('[data-meal-est]')).toHaveText('추정');
  await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 860kcal · 탄 134 · 단 25 · 지 23g'); // 540 + 320
  expect(f.state.aiCalls).toEqual([{ kind: 'meal_photo', name: '가상 샐러드', amount: '1인분' }]);
  await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')).toMatchObject({ estimated: true, data: { items: [{ name: '가상 볶음밥' }, { name: '가상 샐러드', kcal: 320, carb_g: 50, protein_g: 10, fat_g: 8 }] } });
  // 숫자를 고치면 꼬리표가 사라진다.
  await num(page, 1, 'kcal').fill('300'); await num(page, 1, 'kcal').press('Enter');
  await expect(meal(page).locator('[data-meal-est]')).toHaveCount(0);
  await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.estimated).toBe(false);
  expect(f.errors).toEqual([]);
});

test('412: 식사 이름 바꾸기 — 표에 없는 이름 = AI 추정, 표에 있는 이름 = 표 값(AI 안 부름)', async ({ page }) => {
  const f = await boot(page, 412, 915, { ai: textAi(210) });
  await chip(page, '식사').click();
  await meal(page).locator('[data-meal-q]').fill('볶음');
  await meal(page).locator('[data-meal-ref="0"]').click();
  await expect(num(page, 0, 'kcal')).toHaveValue('540');
  const name0 = meal(page).locator('[data-meal-item="0"] [data-meal-k="name"]');
  await name0.fill('가상 떡볶이'); await name0.press('Enter');
  await expect(num(page, 0, 'kcal')).toHaveValue('210');
  await expect(meal(page).locator('[data-meal-est]')).toHaveText('추정');
  expect(f.state.aiCalls).toEqual([{ kind: 'meal_photo', name: '가상 떡볶이', amount: '1인분' }]);
  await name0.fill('가상 볶음밥'); await name0.press('Enter'); // 표에 있는 이름 = 표 값, AI 안 부름
  await expect(num(page, 0, 'kcal')).toHaveValue('540');
  await expect(meal(page).locator('[data-meal-est]')).toHaveCount(0);
  expect(f.state.aiCalls).toHaveLength(1);
});

test('412: 식사 AI 추정 실패(서버 오류·음식 아님) → 숫자 비움 + "직접 넣기" 안내, 손으로 넣을 수 있음', async ({ page }) => {
  const answers = [{ status: 502, body: { ok: false, error: 'ai_invalid_response', message: 'AI 답을 읽지 못했어요.' } }, { body: { ok: true, kind: 'meal_photo', food: false, items: [] } }];
  const f = await boot(page, 412, 915, { ai: async () => answers.shift() });
  await chip(page, '식사').click();
  for (const [i, food] of ['가상 소스', '가상 돌'].entries()) {
    await meal(page).locator('[data-meal-q]').fill(food);
    await meal(page).locator('[data-meal-q]').press('Enter');
    await expect(meal(page).locator(`[data-meal-item="${i}"] [data-meal-manual]`)).toHaveText('직접 넣기');
    await expect(num(page, i, 'kcal')).toHaveValue('0');
  }
  expect(f.state.aiCalls).toHaveLength(2);
  await expect(meal(page).locator('[data-meal-est]')).toHaveCount(0);
  await num(page, 0, 'kcal').fill('90'); await num(page, 0, 'kcal').press('Enter');
  await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data.items[0].kcal).toBe(90);
  expect(f.errors).toEqual([]);
});

// ---- 요청 #4344: 사진 여러 장 · 음주 단위 · 끼니별 합계 · 양 고르기(병) — 가짜 서버·가짜 AI 답·가짜 이름만 ----
const BEER = { name: '가상 맥주', amount: '1병', kcal: 150, carb_g: 12, protein_g: 1, fat_g: 0 };
// 앞서 남긴(옛 AI 추정) 오늘 아침 기록 줄 — 양 고르기 시험의 출발점.
const today = items => E('t0', 'm', TODAY, 'meal', { slot: 'breakfast', items }, { estimated: true });

// ---- 요청 #4184(MEALDAY ②): 양 고르기 칸은 없다 — 이름에 양까지 쓴다 ----
const perBottle = async body => { const n = parseFloat(body.amount) || 1; return { body: { ok: true, kind: 'meal_photo', food: true, items: [{ name: body.name, amount: body.amount, kcal: 150 * n, carb_g: 12 * n, protein_g: n, fat_g: 0 }] } }; };
test("412: 식사 이름에 쓴 양 — '가상 맥주 1병' [입력]과 '2병'으로 이름 바꾸기의 숫자가 다르고(AI에 양을 따로 보냄), 새로 저장하는 양 칸은 한 값", async ({ page }) => {
  const f = await boot(page, 412, 915, { ai: perBottle });
  await chip(page, '식사').click();
  await meal(page).locator('[data-meal-q]').fill('가상 맥주 1병');
  await meal(page).locator('[data-meal-go]').click();
  await expect(num(page, 0, 'kcal')).toHaveValue('150');
  await expect(num(page, 0, 'name')).toHaveValue('가상 맥주 1병');
  await expect(meal(page).locator('[data-meal-k="amount"]')).toHaveCount(0);
  await num(page, 0, 'name').fill('가상 맥주 2병');
  await meal(page).locator('[data-meal-save]').click(); // 이름을 쓰고 바로 [저장]
  await expect(num(page, 0, 'kcal')).toHaveValue('300');
  await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 300kcal · 탄 24 · 단 2 · 지 0g');
  expect(f.state.aiCalls).toEqual([{ kind: 'meal_photo', name: '가상 맥주', amount: '1병' }, { kind: 'meal_photo', name: '가상 맥주', amount: '2병' }]);
  await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data.items[0]).toMatchObject({ name: '가상 맥주 2병', amount: '1인분', kcal: 300 });
  // 사람이 고친 숫자는 이름 속 양을 바꿔도 덮지 않는다.
  await num(page, 0, 'kcal').fill('280'); await num(page, 0, 'kcal').press('Enter');
  await num(page, 0, 'name').fill('가상 맥주 3병'); await num(page, 0, 'name').press('Enter');
  await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data.items[0]).toMatchObject({ name: '가상 맥주 3병', kcal: 280 });
  await page.waitForTimeout(400); // 참고 표 찾기·AI 답이 올 시간
  await expect(num(page, 0, 'kcal')).toHaveValue('280');
  expect(f.state.aiCalls).toHaveLength(2);
  // [+ 항목] 빈 줄에 이름을 써도 같은 길로 채운다(참고 표에 있으면 이름 속 인분만큼, AI 없음).
  await meal(page).locator('[data-meal-add]').click();
  await num(page, 1, 'name').fill('가상 볶음밥 2인분'); await num(page, 1, 'name').press('Enter');
  await expect(num(page, 1, 'kcal')).toHaveValue('1080');
  expect(f.state.aiCalls).toHaveLength(2);
  expect(f.errors).toEqual([]);
});
for (const [width, height] of [[412, 915], [884, 1104], [1280, 900]]) {
  test(`${width}: 식사 옛 줄의 양(2병·½인분)은 이름 뒤에 보이고 '1인분'은 어디에도 없다, 고쳐 저장한 줄만 이름으로 합친다, 이름·kcal·✕ 한 줄`, async ({ page }) => {
    const f = await boot(page, width, height, { entries: [...PAST, today([{ ...BEER, amount: '2병' }, { name: '가상 밥', amount: '½인분', kcal: 150, carb_g: 33, protein_g: 3, fat_g: 0 }, { name: '가상 국', amount: '1인분', kcal: 60, carb_g: 5, protein_g: 4, fat_g: 2 }])] });
    await chip(page, '식사').click();
    for (const [i, v] of ['가상 맥주 2병', '가상 밥 ½인분', '가상 국'].entries()) await expect(num(page, i, 'name')).toHaveValue(v);
    await meal(page).locator('[data-meal-q]').fill('볶음');
    await expect(meal(page).locator('[data-meal-ref]')).toHaveText('가상 볶음밥540kcal');
    expect(await meal(page).evaluate(el => [el.textContent, ...[...el.querySelectorAll('input')].map(x => x.value)].join('|'))).not.toMatch(/(^|[^\d½])1인분/);
    expect(writes(f.state, 'app_repeat_entries')).toEqual([]); // 보기만 해서는 고치지 않는다
    await num(page, 0, 'kcal').fill('310'); await num(page, 0, 'kcal').press('Enter');
    await expect.poll(() => f.state.entries.find(e => e.id === 't0')?.data.items.map(i => [i.name, i.amount, i.kcal])).toEqual([['가상 맥주 2병', '1인분', 310], ['가상 밥', '½인분', 150], ['가상 국', '1인분', 60]]);
    const l1 = await meal(page).locator('[data-meal-item="0"] .hrp-meal-l1').evaluate(el => { const b = el.getBoundingClientRect(), k = [...el.children].map(c => c.getBoundingClientRect()); return { one: Math.max(...k.map(r => r.top + r.height / 2)) - Math.min(...k.map(r => r.top + r.height / 2)), over: Math.max(...k.map(r => r.right)) - b.right, name: k[0].width / b.width }; });
    expect(l1.one).toBeLessThanOrEqual(2); expect(l1.over).toBeLessThanOrEqual(1);
    expect(l1.name).toBeGreaterThan(0.55); // 없앤 양 칸만큼 이름 칸이 넓다
    expect(await noOverflow(page)).toBe(true);
    expect(f.errors).toEqual([]);
  });
}

test('412: 식사 — 고른 끼니 합계 한 줄(그 끼니 줄 바로 아래) + 그 아래 오늘 합계 한 줄, 같은 숫자 꼴, 끼니를 바꾸면 그 끼니 합계로, 고치면 바로 바뀜', async ({ page }) => {
  const lunch = E('t1', 'm', TODAY, 'meal', { slot: 'lunch', items: [{ name: '가상 점심', amount: '1인분', kcal: 500, carb_g: 60, protein_g: 20, fat_g: 10 }] });
  const f = await boot(page, 412, 915, { entries: [...PAST, lunch] });
  await chip(page, '식사').click();
  await expect(meal(page).locator('[data-meal-slot="breakfast"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(meal(page).locator('[data-meal-slot-total]')).toHaveText('아침 0kcal · 탄 0 · 단 0 · 지 0g');
  await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 500kcal · 탄 60 · 단 20 · 지 10g');
  await pasteGo(page, '| 메뉴 | 섭취 분량 | 칼로리 | 탄수화물 | 단백질 | 지방 |\n|---|---|---|---|---|---|\n| 가상 볶음밥 | 1인분 | 540 | 84 | 15 | 15 |\n| 가상 국 | 1그릇 | 60 | 5 | 4 | 2 |');
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
  await expect(meal(page).locator('[data-meal-slot-total]')).toHaveText('아침 600kcal · 탄 89 · 단 19 · 지 17g');
  await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 1,100kcal · 탄 149 · 단 39 · 지 27g');
  // 줄 아래 순서: 끼니 합계 → 오늘 합계.
  const slotBox = await meal(page).locator('[data-meal-slot-total]').boundingBox(), dayBox = await meal(page).locator('[data-meal-total]').boundingBox(), lastItem = await meal(page).locator('[data-meal-item="1"]').boundingBox();
  expect(slotBox.y).toBeGreaterThan(lastItem.y);
  expect(dayBox.y).toBeGreaterThan(slotBox.y);
  // 줄을 고치면 두 줄이 같이 바뀐다.
  await num(page, 1, 'kcal').fill('100');
  await num(page, 1, 'kcal').press('Tab');
  await expect(meal(page).locator('[data-meal-slot-total]')).toHaveText('아침 640kcal · 탄 89 · 단 19 · 지 17g');
  await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 1,140kcal · 탄 149 · 단 39 · 지 27g');
  // 점심 탭: 점심 합계만, 오늘 합계는 그대로.
  await meal(page).locator('[data-meal-slot="lunch"]').click();
  await expect(meal(page).locator('[data-meal-slot-total]')).toHaveText('점심 500kcal · 탄 60 · 단 20 · 지 10g');
  await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 1,140kcal · 탄 149 · 단 39 · 지 27g');
  await meal(page).locator('[data-meal-slot="dinner"]').click();
  await expect(meal(page).locator('[data-meal-slot-total]')).toHaveText('저녁 0kcal · 탄 0 · 단 0 · 지 0g');
  expect(await noOverflow(page)).toBe(true);
  expect(f.errors).toEqual([]);
});

test('412: 식사 사진 여러 장 — 고르기 칸이 여러 장 허용, 기록용으로 그 끼니에 남기기만(AI 계산 없음·음식 줄 없음), 표를 붙여 넣으면 같은 기록 줄에', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await chip(page, '식사').click();
  await expect(meal(page).locator('[data-meal-file]')).toHaveAttribute('multiple', '');
  await meal(page).locator('[data-meal-file]').setInputFiles([photo, photo, photo]);
  await expect(meal(page).locator('.hrp-meal-pic-cell')).toHaveCount(3); // 고르자마자 그 자리에 사진 칸
  await expect(meal(page).locator('[data-meal-wait]')).toHaveCount(0); // '계산 중' 자리 없음
  await expect(meal(page).locator('[data-meal-photo]')).toBeEnabled();
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(0);
  await expect.poll(() => f.state.entries.filter(e => e.day === TODAY && e.kind === 'meal').map(e => ({ est: !!e.estimated, data: e.data }))).toEqual([{ est: false, data: { slot: 'breakfast', items: [] } }]);
  await expect(chip(page, '식사')).toHaveAttribute('aria-pressed', 'true');
  await pasteGo(page, MD_TABLE);
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(3);
  await expect.poll(() => f.state.entries.filter(e => e.day === TODAY && e.kind === 'meal').map(e => e.data.items.length)).toEqual([3]); // 사진을 남긴 그 줄에
  expect(f.state.aiCalls).toEqual([]);
  expect(await noOverflow(page)).toBe(true);
  expect(f.errors).toEqual([]);
});

test('412: 식사 사진 — 4장을 넘기면 앞의 4장만 남기고 알려 준다(AI 호출 없음)', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await chip(page, '식사').click();
  await meal(page).locator('[data-meal-file]').setInputFiles([photo, photo, photo, photo, photo, photo]);
  await expect(meal(page).locator('.hrp-meal-pic-cell')).toHaveCount(4);
  await expect(page.locator('.kptu-notice').filter({ hasText: '사진은 한 번에 4장까지 남겨요' })).toBeVisible();
  expect(f.state.aiCalls).toEqual([]);
  expect(f.errors).toEqual([]);
});

// 요청 #4344 E·F: 줄 ✕ 하나만(글 [삭제] 없음, 마지막 줄 ✕ = 묶음 휴지통 + 되돌리기) · [+ 항목] 빈 줄 손 입력(AI 없음·'추정' 꼬리표 없음) · 음식 찾기 [직접 넣기] = 같은 빈 줄.
for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 식사 — [+ 항목] 빈 줄에 손으로 kcal·탄단지·이름 → 저장·끼니 합계, [직접 넣기]도 같은 빈 줄, ✕ 하나만(마지막 줄 ✕ = 묶음 되돌리기)`, async ({ page }) => {
    const f = await boot(page, width, height);
    await chip(page, '식사').click();
    await meal(page).locator('[data-meal-slot="lunch"]').click();
    await expect(meal(page).locator('[data-meal-add]')).toHaveText('+ 항목');
    await meal(page).locator('[data-meal-add]').click();
    const it0 = meal(page).locator('[data-meal-item="0"]');
    await expect(it0.locator('[data-meal-k="name"]')).toBeFocused();
    await expect(it0.locator('[data-meal-k="kcal"]')).toHaveValue('0');
    await expect(meal(page).locator('[data-meal-est]')).toHaveCount(0);
    await it0.locator('[data-meal-k="kcal"]').fill('700');
    await it0.locator('[data-meal-k="kcal"]').press('Enter');
    await it0.locator('[data-meal-k="carb_g"]').fill('90');
    await it0.locator('[data-meal-k="carb_g"]').press('Enter');
    await it0.locator('[data-meal-k="protein_g"]').fill('30');
    await it0.locator('[data-meal-k="protein_g"]').press('Enter');
    await it0.locator('[data-meal-k="fat_g"]').fill('20');
    await it0.locator('[data-meal-k="fat_g"]').press('Enter');
    await it0.locator('[data-meal-k="name"]').fill('가상 도시락');
    await it0.locator('[data-meal-k="name"]').press('Enter');
    await expect(meal(page).locator('[data-meal-save]')).toBeDisabled(); // SAVE1: 칸을 떠나며 저장이 끝남
    await expect.poll(() => f.state.entries.filter(e => e.day === TODAY && e.kind === 'meal').map(e => ({ est: !!e.estimated, items: e.data.items }))).toEqual([{ est: false, items: [{ name: '가상 도시락', amount: '1인분', kcal: 700, carb_g: 90, protein_g: 30, fat_g: 20 }] }]);
    await expect(meal(page).locator('[data-meal-slot-total]')).toHaveText(/700kcal · 탄 90 · 단 30 · 지 20g/);
    await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 700kcal · 탄 90 · 단 30 · 지 20g');
    // 음식 찾기에 표에 없는 이름 → [직접 넣기] = 같은 빈 줄(AI 호출 없음).
    await meal(page).locator('[data-meal-q]').fill('가상 반찬');
    await meal(page).locator('[data-meal-own]').click();
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
    await expect(meal(page).locator('[data-meal-item="1"] [data-meal-k="name"]')).toHaveValue('가상 반찬');
    await expect(meal(page).locator('[data-meal-item="1"] [data-meal-k="kcal"]')).toHaveValue('0');
    await expect(meal(page).locator('[data-meal-item="1"] [data-meal-hint]')).toHaveCount(0);
    expect(f.state.aiCalls).toHaveLength(0);
    await num(page, 1, 'kcal').fill('70'); await num(page, 1, 'kcal').press('Enter'); // 사람 값 — 이름을 바꿔도 채우지 않는다
    await meal(page).locator('[data-meal-item="1"] [data-meal-k="name"]').fill('가상 반찬 둘');
    await meal(page).locator('[data-meal-item="1"] [data-meal-k="name"]').press('Enter');
    await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal').data.items.map(i => i.name)).toEqual(['가상 도시락', '가상 반찬 둘']);
    expect(f.state.aiCalls).toHaveLength(0);
    // ✕ 하나만: 글 [삭제] 없음. 마지막 줄 ✕ = 묶음도 휴지통 + [되돌리기].
    await expect(meal(page).locator('[data-meal-trash]')).toHaveCount(0);
    await meal(page).locator('[data-meal-item="1"] [data-meal-del]').click();
    await meal(page).locator('[data-meal-item="0"] [data-meal-del]').click();
    await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.deleted_at).toBeTruthy();
    expect(f.state.calls.filter(c => c.method === 'DELETE' && c.path.endsWith('app_repeat_entries'))).toEqual([]);
    await page.getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.deleted_at).toBeNull();
    expect(await noOverflow(page)).toBe(true);
    expect(f.errors).toEqual([]);
  });
}

// ---- MEALPASTE3(요청 #4483, 사용자 결정 12/16): 입력칸 하나가 처음부터 여러 줄 → [입력]으로 읽음(앱 안 읽기 → 못 읽으면 AI), 양은 이름에 ----
const ORIGINAL = '홍소육덮밥\n칼로리: 960 kcal\n탄수화물: 86 g\n단백질: 43 g\n지방: 48 g';
for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 식사 [입력] — 여러 줄 글이 칸에 그대로 보임(칸이 늘어남) → [입력] → 홍소육덮밥 960·86·43·48, AI 없이 앱이 읽음`, async ({ page }) => {
    const f = await boot(page, width, height);
    await chip(page, '식사').click();
    await meal(page).locator('[data-meal-slot="lunch"]').click();
    const q = meal(page).locator('[data-meal-q]');
    const go = meal(page).locator('[data-meal-go]');
    await expect(go).toHaveText('입력');
    const h1 = (await q.boundingBox()).height;
    await pasteInto(q, ORIGINAL);
    await expect(q).toHaveValue(ORIGINAL); // 줄바꿈 그대로, 새 칸 없음
    await expect(meal(page).locator('[data-meal-q]')).toHaveCount(1);
    await expect.poll(async () => (await q.boundingBox()).height).toBeGreaterThan(h1 + 20);
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(0); // 붙여 넣어도 저절로 읽지 않는다
    expect(await noOverflow(page)).toBe(true);
    await go.click();
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(1);
    await expect(meal(page).locator('[data-meal-item="0"] [data-meal-k="name"]')).toHaveValue('홍소육덮밥');
    for (const [k, v] of [['kcal', '960'], ['carb_g', '86'], ['protein_g', '43'], ['fat_g', '48']]) await expect(num(page, 0, k)).toHaveValue(v);
    await expect(meal(page).locator('[data-meal-bad]')).toHaveCount(0);
    await expect(q).toHaveValue('');
    await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data).toEqual({ slot: 'lunch', items: [{ name: '홍소육덮밥', amount: '1인분', kcal: 960, carb_g: 86, protein_g: 43, fat_g: 48 }] });
    expect(f.state.aiCalls).toEqual([]);
    expect(f.errors).toEqual([]);
  });
}

// MEALPASTE4(2026-12-28): 음식 이름 없이 합계 숫자만 있는 채팅 글(사용자가 붙여 넣은 원문 그대로).
for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 식사 [입력] — 이름 없이 '총 약 825 kcal야. / 탄·단·지'만 있는 글도 AI 없이 네 숫자를 채움`, async ({ page }) => {
    const f = await boot(page, width, height);
    await chip(page, '식사').click();
    await meal(page).locator('[data-meal-slot="lunch"]').click();
    await pasteInto(meal(page).locator('[data-meal-q]'), '총 약 825 kcal야.\n탄 105g / 단 30g / 지 31g');
    await meal(page).locator('[data-meal-go]').click();
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(1);
    for (const [k, v] of [['kcal', '825'], ['carb_g', '105'], ['protein_g', '30'], ['fat_g', '31']]) await expect(num(page, 0, k)).toHaveValue(v);
    await expect(meal(page).locator('[data-meal-bad]')).toHaveCount(0);
    await expect.poll(() => f.state.entries.find(e => e.day === TODAY && e.kind === 'meal')?.data?.items).toEqual([{ name: '한 끼', amount: '1인분', kcal: 825, carb_g: 105, protein_g: 30, fat_g: 31 }]);
    expect(f.state.aiCalls).toEqual([]);
    expect(f.errors).toEqual([]);
  });
}

test('412: 식사 [입력] — 앱이 못 읽는 글은 AI(meal_parse)가 읽어 채움(읽는 중… → 줄), 못 읽은 숫자만 숫자 확인, 실패하면 글 그대로', async ({ page }) => {
  const FREE = '점심으로 가상 비빔밥 한 그릇 먹었어요.\n가상 미역국도 한 그릇 마셨고 칼로리는 모르겠어요.'; // 숫자가 하나도 없는 글
  const answers = [
    { status: 502, body: { ok: false, error: 'ai_invalid_response', message: 'AI 답을 읽지 못했어요.' } },
    { body: { ok: true, kind: 'meal_parse', food: true, items: [{ name: '가상 비빔밥', amount: '1그릇', kcal: 700, carb_g: 110, protein_g: 25, fat_g: 18 }, { name: '가상 미역국', amount: '', kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0 }] } },
  ];
  let release; const gate = new Promise(r => { release = r; });
  const f = await boot(page, 412, 915, { ai: async body => { if (body.kind !== 'meal_parse') return { body: { ok: true, kind: 'meal_photo', food: false, items: [] } }; const a = answers.shift(); if (a.status === undefined) await gate; return a; } });
  await chip(page, '식사').click();
  await meal(page).locator('[data-meal-slot="lunch"]').click();
  const q = meal(page).locator('[data-meal-q]'), go = meal(page).locator('[data-meal-go]');
  await pasteInto(q, FREE);
  await go.click();
  await expect(page.locator('.kptu-notice, [role="status"], [role="alert"]').filter({ hasText: '읽지 못했어요 — 직접 넣어 주세요' }).first()).toBeVisible();
  await expect(q).toHaveValue(FREE); // 실패하면 칸 글 그대로
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(0);
  await go.click();
  await expect(go).toHaveText('읽는 중…');
  await expect(go).toBeDisabled();
  release();
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
  await expect(go).toHaveText('입력');
  await expect(q).toHaveValue('');
  await expect(num(page, 0, 'kcal')).toHaveValue('700');
  await expect(meal(page).locator('[data-meal-item="0"] [data-meal-bad]')).toHaveCount(0);
  await expect(num(page, 0, 'name')).toHaveValue('가상 비빔밥 1그릇'); // AI가 읽은 양은 이름 뒤에
  await expect(meal(page).locator('[data-meal-item="1"] [data-meal-bad]')).toHaveText('숫자 확인');
  expect(f.state.aiCalls.map(b => b.kind)).toEqual(['meal_parse', 'meal_parse']);
  expect(f.state.aiCalls[0]).toEqual({ kind: 'meal_parse', text: FREE });
  expect(await noOverflow(page)).toBe(true);
  expect(f.errors).toEqual([]);
});

test('412: 식사 [입력] — 설명이 섞인 글은 AI가 실패해도 찾은 숫자를 한 줄로 넣음', async ({ page }) => {
  const f = await boot(page, 412, 915, { ai: async () => ({ status: 502, body: { ok: false, error: 'ai_invalid_response', message: 'AI 답을 읽지 못했어요.' } }) });
  await chip(page, '식사').click();
  await meal(page).locator('[data-meal-slot="lunch"]').click();
  await pasteInto(meal(page).locator('[data-meal-q]'), '점심으로 가상 비빔밥 한 그릇 먹었어요. 대략 700 kcal 정도, 탄수화물 110 g, 단백질 25 g, 지방 18 g 래요.');
  await meal(page).locator('[data-meal-go]').click();
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(1);
  for (const [k, v] of [['kcal', '700'], ['carb_g', '110'], ['protein_g', '25'], ['fat_g', '18']]) await expect(num(page, 0, k)).toHaveValue(v);
  await expect(meal(page).locator('[data-meal-q]')).toHaveValue('');
  expect(f.state.aiCalls.map(b => b.kind)).toEqual(['meal_parse']);
  expect(f.errors).toEqual([]);
});

// 앱 점검 03: 같은 끼니를 다른 기기에서 고친 뒤 이 화면에서 고치면 덮지 않고 묻는다.
test('412: 다른 기기에서 바뀐 식사 기록은 묻고, 아니오면 그 기록을 보인다', async ({ page }) => {
  const item = kcal => ({ name: '가상 국수', amount: '1인분', kcal, carb_g: 88, protein_g: 16, fat_g: 4 });
  const f = await boot(page, 412, 915, { entries: [E('b1', 'm', TODAY, 'meal', { slot: 'breakfast', items: [item(480)] })] }), row = f.state.entries[0];
  await chip(page, '식사').click(); const kcal = meal(page).locator('[data-meal-item="0"] [data-meal-k="kcal"]'), set = async v => { await kcal.fill(v); await kcal.blur(); };
  await expect(kcal).toHaveValue('480'); await set('500'); await expect.poll(() => row.data.items[0].kcal).toBe(500); await set('510'); await expect.poll(() => row.data.items[0].kcal).toBe(510);
  Object.assign(row, { data: { slot: 'breakfast', items: [item(700)] }, updated_at: '2026-10-06T05:00:00Z' }); await set('520'); await answerAsk(page, false);
  await expect(kcal).toHaveValue('700'); expect(row.data.items[0].kcal).toBe(700);
  const line = page.locator('#noticeBar [data-notice="kept-mine"]'); await expect(line).toContainText('식사 기록'); expect(await line.evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })).toBe(true);
  await line.getByRole('button', { name: '내 글로 저장' }).click(); await expect.poll(() => row.data.items[0].kcal).toBe(520); await expect(line).toHaveCount(0); await expect(kcal).toHaveValue('520'); expect(f.errors).toEqual([]);
});

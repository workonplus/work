import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY as TODAY, DIARY_NOTE, gotoRepeatDetail } from './helpers/repeat-server.mjs';
import { ANDROID } from './helpers/phone-photos-fixture.mjs';
// MEALPHOTO(요청 #4344, 설계 docs/design/repeat-tracks.md 18절):
// A. 사진으로 만든 식사 기록에 그 사진을 남기고(작은 칸 → 누르면 공용 크게 보기). 폰 앱에서 고른 폰 사진은 다시 올리지 않고 폰 사진 번호만 가리킨다.
//    폰 밖(PC 파일)은 기존 하루 기록 사진 길(basket-files)로 올리고 그 첨부를 가리킨다. 서버가 사진 가리키기를 거절해도 식사 기록은 남는다.
// B. 식사 습관 하루 목표(kcal·탄·단·지) → '오늘' 줄이 목표 대비(글 + 작은 막대, 넘김 표시). 목표가 없으면 지금 모양.
// 가짜 서버(helpers/repeat-server.mjs)·가짜 AI·가짜 폰 사진첩·가짜 이름만. 시계 2026-10-06(화) 10:00 KST = 아침.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, name) => line(page).locator('[data-repeat-chip]', { hasText: name });
const meal = page => line(page).locator('.hrp-meal');
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const photoPatches = s => s.calls.filter(c => c.method === 'PATCH' && c.path.endsWith('/app_repeat_entries') && c.body && 'photo' in c.body);
const AI_ITEMS = [{ name: '가상 볶음밥', amount: '1인분', kcal: 540, carb_g: 84, protein_g: 15, fat_g: 15 }, { name: '가상 국', amount: '1그릇', kcal: 60, carb_g: 5, protein_g: 4, fat_g: 2 }];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const photo = { name: 'IMG_MEAL_1.png', mimeType: 'image/png', buffer: PNG };
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1);

async function boot(page, width, height, { tracks = [T('m', '식사', { shape: 'meal', cadence: 'log' })], entries = [], phone = null, ...opts } = {}) {
  await page.setViewportSize({ width, height });
  const errors = [], phoneReads = [];
  page.on('pageerror', e => errors.push(e.message));
  if (phone) {
    // 폰 앱 다리 흉내(phone-photos-fixture.mjs와 같은 꼴): photos:hello → 전체 허용 + 열쇠. 사진첩은 WebView 안에서 답한다(서버로 안 나감).
    await page.addInitScript(key => {
      const listeners = [];
      window.KPTUAppShell = {
        postMessage(m) { if (m === 'photos:hello' || m === 'photos:ask') setTimeout(() => listeners.forEach(fn => fn({ data: `photos:state:{"access":"full","key":"${key}","trash":true}` })), 0); },
        addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
      };
    }, phone.key);
  }
  const srv = repeatServer(page, { tracks, entries, ai: async () => ({ body: { ok: true, kind: 'meal_photo', food: true, items: AI_ITEMS } }), ...opts });
  const phoneRoute = () => page.route('**/__phone/**', r => {
    const u = new URL(r.request().url());
    phoneReads.push(u.pathname.replace(/^.*__phone\/[^/]+\//, '') + u.search);
    if (u.pathname.endsWith('/page')) return r.fulfill({ json: { items: phone.items, next: null } });
    if (u.pathname.includes('/thumb/')) return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    return r.fulfill({ status: 404, body: '' });
  });
  const home = await openHome(page, { repeatLine: true, beforeLoad: async () => { await srv.install(); if (phone) await phoneRoute(); } });
  await expect(line(page).locator('[data-repeat-chip]').first()).toBeVisible();
  return { ...srv, home, errors, phoneReads };
}

for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 폰 밖 — 사진으로 만든 식사 기록에 그 사진이 남는다(하루 기록 사진 길로 한 번 올림), 작은 칸을 누르면 크게 보기`, async ({ page }) => {
    const f = await boot(page, width, height);
    await chip(page, '식사').click();
    await meal(page).locator('[data-meal-file]').setInputFiles(photo);
    await expect(meal(page).locator('[data-meal-item]')).toHaveCount(0); // MEALPASTE(요청 #4483): 사진은 기록만(AI 계산·음식 줄 없음)
    // 기록 줄 아래 사진 칸(처음 그릴 때부터) — 하루 기록 첨부를 가리킨다.
    const pic = meal(page).locator('[data-meal-pic]');
    await expect(pic).toHaveCount(1);
    await expect(pic.locator('img')).toHaveAttribute('src', /^blob:/);
    expect(f.state.uploads).toBe(1);
    expect(f.state.diaries).toHaveLength(1);
    await expect.poll(() => photoPatches(f.state).length).toBe(1);
    expect(photoPatches(f.state)[0].body).toEqual({ photo: [{ src: 'att', id: `${DIARY_NOTE}:drv_1` }] });
    expect(f.state.entries.find(e => e.day === TODAY).photo).toEqual([{ src: 'att', id: `${DIARY_NOTE}:drv_1` }]);
    // 사진 칸을 누르면 공용 크게 보기, Esc로 닫힘.
    await pic.click();
    const view = page.locator('[data-basket-photo-view]');
    await expect(view).toBeVisible();
    await expect(view.locator('.diary-photo img:not(.img-slot-preview)')).toHaveAttribute('src', /^blob:/);
    expect(f.state.photoReads.some(k => k === `${DIARY_NOTE}:drv_1:large`)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(view).toHaveCount(0);
    expect(f.phoneReads).toEqual([]);
    expect(f.state.aiCalls).toEqual([]);
    expect(await noOverflow(page)).toBe(true);
    expect(f.errors).toEqual([]);
  });
}

test.describe('폰 앱', () => {
  test.use({ userAgent: ANDROID });
  test('412: 폰 앱에서 고른 폰 사진 — 올리기 요청 없이 그 폰 사진 번호만 가리키고, 칸·크게 보기는 폰 사진첩 그림', async ({ page }) => {
    const items = [
      { id: '777', name: 'IMG_OTHER.jpg', day: TODAY, taken_at: '2026-10-06T00:40:00.000Z', size_bytes: 5, kind: 'photo', approx: false, width: 1, height: 1 },
      { id: '501', name: photo.name, day: TODAY, taken_at: '2026-10-06T00:30:00.000Z', size_bytes: PNG.length, kind: 'photo', approx: false, width: 1, height: 1 },
    ];
    const f = await boot(page, 412, 915, { phone: { key: 'PhoneKeyForTest_0123456789', items } });
    await chip(page, '식사').click();
    await meal(page).locator('[data-meal-file]').setInputFiles(photo);
    const pic = meal(page).locator('[data-meal-pic]');
    await expect(pic).toHaveCount(1);
    // PHOTOSPEED(요청 #4379 ①): 이번 화면에서는 고른 파일 미리보기 그대로(바꿔 그리지 않음). 새로 열면 폰 사진첩 그림(아래 '폰 밖' 시험과 같은 칸 길).
    await expect(pic.locator('img')).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => photoPatches(f.state).length).toBe(1);
    expect(photoPatches(f.state)[0].body).toEqual({ photo: [{ src: 'ph', id: '501' }] });
    // 다시 올리지 않는다: 하루 기록 길(업로드·하루 기록 만들기) 없음.
    expect(f.state.uploads).toBe(0);
    expect(f.state.diaries).toEqual([]);
    expect(f.phoneReads.some(r => r.startsWith('page?'))).toBe(true);
    await pic.click();
    const view = page.locator('[data-basket-photo-view]');
    await expect(view).toBeVisible();
    await expect(view.locator('.diary-photo img:not(.img-slot-preview)')).toHaveAttribute('src', /__phone\/PhoneKeyForTest_0123456789\/thumb\/501\?s=large/);
    await page.keyboard.press('Escape');
    await expect(view).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
  test('412: 폰 사진첩에 없는 사진(새로 찍음 등)은 폰 밖과 같은 하루 기록 길', async ({ page }) => {
    const f = await boot(page, 412, 915, { phone: { key: 'PhoneKeyForTest_0123456789', items: [] } });
    await chip(page, '식사').click();
    await meal(page).locator('[data-meal-file]').setInputFiles(photo);
    await expect.poll(() => photoPatches(f.state).length).toBe(1);
    expect(photoPatches(f.state)[0].body.photo[0].src).toBe('att');
    expect(f.state.uploads).toBe(1);
    expect(f.errors).toEqual([]);
  });
});

test('412: 폰 사진을 폰 밖에서 보면 그림 대신 "폰" 칸, 누르면 안내(폰 사진은 폰 앱에서만)', async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: [E('x1', 'm', TODAY, 'meal', { slot: 'breakfast', items: AI_ITEMS }, { photo: [{ src: 'ph', id: '501' }] })] });
  await chip(page, '식사').click();
  const pic = meal(page).locator('[data-meal-pic]');
  await expect(pic).toHaveCount(1);
  await expect(pic).toHaveAttribute('data-ext', '폰');
  await expect(pic.locator('img')).toHaveCount(0);
  await pic.click();
  await expect(page.locator('[data-basket-photo-view]')).toContainText('폰 앱에서 볼 수 있어요');
  await page.keyboard.press('Escape');
  expect(f.phoneReads).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('412: 서버가 사진 가리키기를 거절하면 — 음식 줄이 있는 기록은 남고 사진 칸만 빠짐, 사진만 남기던 기록은 휴지통으로(알림 한 줄)', async ({ page }) => {
  const f = await boot(page, 412, 915, { photoFail: true, entries: [E('x1', 'm', TODAY, 'meal', { slot: 'breakfast', items: AI_ITEMS })] });
  await chip(page, '식사').click();
  // 음식 줄이 있는 기록에 사진 더하기는 없다 — 사진은 새 기록 줄(음식 줄 없음)로 남는다. 가리키기가 거절되면 그 빈 줄은 남기지 않는다.
  await meal(page).locator('[data-meal-file]').setInputFiles(photo);
  await expect(page.locator('.kptu-notice').filter({ hasText: '사진을 남기지 못했어요.' })).toBeVisible();
  await expect(meal(page).locator('[data-meal-pic]')).toHaveCount(0);
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
  await expect.poll(() => f.state.entries.filter(e => e.day === TODAY && e.kind === 'meal' && !e.deleted_at).map(e => e.id)).toEqual(['x1']);
  expect(f.errors).toEqual([]);
});

const GOAL = { kcal: 2000, carb_g: 250, fat_g: 10 };
for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 하루 목표 — '오늘' 줄 = 현재/목표 + 막대(목표 대비 %), 넘은 값은 넘김 표시, 목표 없는 칸은 숫자만, 고치면 바로`, async ({ page }) => {
    const f = await boot(page, width, height, { tracks: [T('m', '식사', { shape: 'meal', cadence: 'log', fields: { goal: GOAL } })], entries: [E('x1', 'm', TODAY, 'meal', { slot: 'breakfast', items: AI_ITEMS })] });
    await chip(page, '식사').click();
    const total = meal(page).locator('[data-meal-total]');
    await expect(total).toHaveText('오늘 kcal 600 / 2,000 · 탄 89/250 · 단 19g · 지 17/10');
    // FIX112: 합계 줄 칸은 차트 목표선(.hrp-goal) 규칙을 받지 않는다 — 칸마다 따로 자리(겹침 0), 점선 없음, 줄 안에 들어감.
    const parts=await total.locator('[data-goal-k]').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return {x:r.x,y:r.y,w:r.width,h:r.height,pos:cs.position,bt:cs.borderTopStyle}}));
    expect(parts.length).toBeGreaterThan(1);
    for(const p of parts){expect(p.pos).not.toBe('absolute');expect(p.bt).toBe('none');expect(p.w).toBeGreaterThan(8)}
    for(let i=1;i<parts.length;i++){const a=parts[i-1],b=parts[i];expect(a.y+a.h<=b.y+1||a.x+a.w<=b.x+1).toBe(true)}
    await expect(total.locator('[data-goal-k="kcal"] .hrp-meal-goal-bar')).toHaveAttribute('style', '--hrp-goal:30%');
    await expect(total.locator('[data-goal-k="fat_g"]')).toHaveAttribute('data-over', '');
    await expect(total.locator('[data-goal-k="fat_g"] .hrp-meal-goal-bar')).toHaveAttribute('style', '--hrp-goal:100%');
    await expect(total.locator('[data-goal-k="protein_g"] .hrp-meal-goal-bar')).toHaveCount(0); // 목표 없는 칸은 숫자만
    await expect(total.locator('[data-goal-k="kcal"]')).not.toHaveAttribute('data-over', '');
    const over = await total.locator('[data-goal-k="fat_g"]').evaluate(el => getComputedStyle(el).color), plain = await total.locator('[data-goal-k="kcal"]').evaluate(el => getComputedStyle(el).color);
    expect(over).not.toBe(plain); // 넘김은 다른 색(톤다운 경고색)
    // 숫자를 고치면 목표 대비도 바로.
    const kcal = meal(page).locator('[data-meal-item="1"] [data-meal-k="kcal"]');
    await kcal.fill('1500'); await kcal.press('Enter');
    await expect(total).toHaveText('오늘 kcal 2,040 / 2,000 · 탄 89/250 · 단 19g · 지 17/10');
    await expect(total.locator('[data-goal-k="kcal"]')).toHaveAttribute('data-over', '');
    expect(await noOverflow(page)).toBe(true);
    expect(f.errors).toEqual([]);
  });
  test(`${width}: 하루 목표 — [수정] 창 식사 '하루 목표' 줄에 넣고 저장(서버 fields.goal), 시트 세부 오늘 칸 목표 대비`, async ({ page }) => {
    const f = await boot(page, width, height, { entries: [E('x1', 'm', TODAY, 'meal', { slot: 'breakfast', items: AI_ITEMS })] });
    await chip(page, '식사').click();
    // 목표가 없을 때는 지금 모양 그대로.
    await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 600kcal · 탄 89 · 단 19 · 지 17g');
    await expect(meal(page).locator('[data-meal-total] [data-goal-k]')).toHaveCount(0);
    await line(page).locator('[data-repeat-open]').click();
    await gotoRepeatDetail(sheetBox(page), 'm');
    await sheetBox(page).locator('[data-repeat-edit=\"m\"]').click();
    const form = sheetBox(page).locator('[data-repeat-edit-box="m"]'); // HABITAPPLY: 확정 시안 설정 화면 — 하루 목표 4칸(열량·탄수·단백질 이상·지방)
    await expect(form.locator('[data-hv-f^="g"]')).toHaveCount(4);
    await expect(form.locator('.hv-ed-g i')).toHaveText(['kcal', 'g', 'g 이상', 'g']);
    await form.locator('[data-hv-f="g0"]').fill('2000');
    await form.locator('[data-hv-f="g1"]').fill('250');
    await form.locator('[data-hv-f="g3"]').fill('10');
    expect(await noOverflow(page)).toBe(true);
    await form.locator('[data-hv-ed-save]').click();
    await expect(sheetBox(page).locator('[data-repeat-edit-box]')).toHaveCount(0);
    const patch = f.state.calls.filter(c => c.method === 'PATCH' && c.path.endsWith('/app_repeat_tracks')).at(-1);
    expect(patch.body.fields).toEqual({ goal: GOAL });
    await expect(sheetBox(page).locator('[data-repeat-item="m"] .hv-td-v')).toHaveText(['600/2,000', '89/250', '19', '17/10']); // 세부 판단 줄(오늘 4칸)이 새 목표로(HABITAPPLY)
    // 홈 칸(시트 뒤)도 같은 목표 대비 줄로 다시 그려진다.
    await expect(meal(page).locator('[data-meal-total]')).toHaveText('오늘 kcal 600 / 2,000 · 탄 89/250 · 단 19g · 지 17/10');
    expect(f.errors).toEqual([]);
  });
}

test('412: 하루 목표 — 범위 밖 값은 저장하지 않고 창 안에 한 줄, 다 비우면 목표 없음으로 저장', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: [T('m', '식사', { shape: 'meal', cadence: 'log', fields: { goal: { kcal: 1800 } } })] });
  await line(page).locator('[data-repeat-open]').click();
  await gotoRepeatDetail(sheetBox(page), 'm');
  await sheetBox(page).locator('[data-repeat-edit=\"m\"]').click();
  const form = sheetBox(page).locator('[data-repeat-edit-box="m"]');
  await expect(form.locator('[data-hv-f="g0"]')).toHaveValue('1800');
  await form.locator('[data-hv-f="g0"]').fill('0');
  await form.locator('[data-hv-ed-save]').click();
  await expect(form.locator('[data-repeat-form-err]')).toContainText('하루 목표 kcal');
  await expect(form.locator('[data-hv-f="g0"]')).toHaveValue('0'); // 고친 값은 그대로(다시 그려도 칸 값 유지)
  expect(f.state.calls.filter(c => c.method === 'PATCH' && c.path.endsWith('/app_repeat_tracks'))).toEqual([]);
  await form.locator('[data-hv-f="g0"]').fill('');
  await form.locator('[data-hv-ed-save]').click();
  await expect(sheetBox(page).locator('[data-repeat-edit-box]')).toHaveCount(0);
  expect(f.state.calls.filter(c => c.method === 'PATCH' && c.path.endsWith('/app_repeat_tracks')).at(-1).body.fields).toEqual({});
  expect(f.errors).toEqual([]);
});

// ---- MEALFIX4 ----
const TWO = [{ src: 'ph', id: '501' }, { src: 'ph', id: '502' }];
test('412: 저장된 식사 기록의 사진 ✕ — 한 장씩 빼면 서버 photo 칸에서 빠지고(번호만, 이름·양 그대로·다시 계산 없음), 마지막 장은 칸이 사라지며 null', async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: [E('x1', 'm', TODAY, 'meal', { slot: 'breakfast', items: AI_ITEMS }, { photo: TWO })] });
  await chip(page, '식사').click();
  await expect(meal(page).locator('[data-meal-pic]')).toHaveCount(2);
  await meal(page).locator('[data-meal-pic-x][data-pic-i="0"]').click();
  await expect(meal(page).locator('[data-meal-pic]')).toHaveCount(1);
  await expect.poll(() => photoPatches(f.state).length).toBe(1);
  expect(photoPatches(f.state)[0].body).toEqual({ photo: [{ src: 'ph', id: '502' }] });
  await meal(page).locator('[data-meal-pic-x]').click();
  await expect(meal(page).locator('[data-meal-pic]')).toHaveCount(0);
  await expect.poll(() => photoPatches(f.state).length).toBe(2);
  expect(photoPatches(f.state)[1].body).toEqual({ photo: null });
  expect(f.state.entries.find(e => e.id === 'x1').photo).toBeNull();
  expect(f.state.aiCalls).toHaveLength(0); // 다시 계산하지 않음
  await expect(meal(page).locator('[data-meal-item]')).toHaveCount(2);
  expect(f.state.uploads).toBe(0);
  expect(await noOverflow(page)).toBe(true);
  expect(f.errors).toEqual([]);
});

test('412: 사진 ✕ — 서버가 거절하면 사진 칸을 되돌리고 알림 한 줄', async ({ page }) => {
  const f = await boot(page, 412, 915, { photoFail: true, entries: [E('x1', 'm', TODAY, 'meal', { slot: 'breakfast', items: AI_ITEMS }, { photo: TWO })] });
  await chip(page, '식사').click();
  await meal(page).locator('[data-meal-pic-x][data-pic-i="0"]').click();
  await expect(page.locator('.kptu-notice').filter({ hasText: '사진을 빼지 못했어요' })).toBeVisible();
  await expect(meal(page).locator('[data-meal-pic]')).toHaveCount(2);
  expect(f.errors).toEqual([]);
});

test('412: 폰 밖 사진을 남겨도 하단 "n개 올림" 업로드 알림은 뜨지 않고, 두 번째 사진에도 쌓이지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await chip(page, '식사').click();
  for (let n = 1; n <= 2; n++) {
    await meal(page).locator('[data-meal-file]').setInputFiles(photo);
    await expect.poll(() => f.state.uploads).toBe(n);
    await expect.poll(() => photoPatches(f.state).length).toBe(n);
  }
  await expect(page.locator('#uploadDock:not([hidden])')).toHaveCount(0);
  await expect(page.locator('#uploadDock')).not.toContainText('올림');
  expect(f.errors).toEqual([]);
});

for (const [width, height] of [[360, 800], [412, 915], [1280, 900]]) {
  test(`${width}: 설정 화면 하루 목표 칸 — 네 자리 숫자가 잘리지 않고, 이름표(열량·탄수·단백질·지방, kcal·g·g 이상)가 칸과 같은 줄·같은 순서`, async ({ page }) => {
    await boot(page, width, height, { tracks: [T('m', '식사', { shape: 'meal', cadence: 'log', fields: { goal: { kcal: 2000, carb_g: 250, protein_g: 120, fat_g: 70 } } })] });
    await line(page).locator('[data-repeat-open]').click();
    await gotoRepeatDetail(sheetBox(page), 'm');
    await sheetBox(page).locator('[data-repeat-edit=\"m\"]').click();
    const form = sheetBox(page).locator('[data-repeat-edit-box="m"]'); // HABITAPPLY: 확정 시안 설정 화면
    for (const k of ['g0', 'g1', 'g2', 'g3']) {
      const input = form.locator(`[data-hv-f="${k}"]`);
      await input.fill('9999');
      // 글자 폭(칸 글꼴로 잰 값)이 칸 안쪽 폭(테두리·안쪽 여백 뺀)보다 좁다 = 잘리지 않음. 오른쪽 맞춤 칸은 scrollWidth가 반 픽셀 반올림으로 1 커질 수 있어 글자 폭을 직접 잰다.
      const fit = await input.evaluate(el => { const cs = getComputedStyle(el), c = document.createElement('canvas').getContext('2d'); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); return { text: c.measureText(el.value).width, inner }; });
      expect(fit.text).toBeLessThan(fit.inner); // 글자가 칸 밖으로 넘쳐 잘리지 않음
      const row = await input.evaluate(el => { const lab = el.closest('label'); const r = el.getBoundingClientRect(); return [...lab.children].map(c => { const b = c.getBoundingClientRect(); return { tag: c.tagName, text: c.textContent, mid: Math.round(b.top + b.height / 2), left: Math.round(b.left) }; }).concat([{ tag: 'self', mid: Math.round(r.top + r.height / 2) }]); });
      const mids = new Set(row.map(x => x.mid)); // 이름표·칸·단위가 한 줄(가운데 높이 같음)
      expect(Math.max(...mids) - Math.min(...mids)).toBeLessThanOrEqual(1);
    }
    const order = await form.locator('label.hv-ed-g').evaluateAll(ls => ls.map(l => [...l.children].map(c => (c.tagName === 'INPUT' ? '칸' : c.textContent)).join('|')));
    expect(order).toEqual(['열량|칸|kcal', '탄수|칸|g', '단백질|칸|g 이상', '지방|칸|g']);
    expect(await noOverflow(page)).toBe(true);
  });
}

// 요청 #4424: 숫자 칸·이름 칸이 내용을 자르지 않고(PC 숫자 화살표 포함), 최근 음식 칩에 오늘 다른 끼니 것도 뜬다.
for (const [width, height] of [[360, 800], [412, 915], [1280, 900]]) {
  test(`${width}: 식사 줄 — 탄·단·지·kcal 칸에 소수 한 자리·네 자리, 이름 칸에 옛 양 '작은 접시'까지 잘리지 않고 한 줄에 들어간다`, async ({ page }) => {
    const items = [{ name: '가상 볶음밥', amount: '작은 접시', kcal: 1234, carb_g: 7.5, protein_g: 12.5, fat_g: 99.9 }];
    await boot(page, width, height, { entries: [E('e1', 'm', TODAY, 'meal', { slot: 'lunch', items })] });
    await chip(page, '식사').click();
    await meal(page).locator('[data-meal-slot="lunch"]').click();
    const row = meal(page).locator('[data-meal-item]').first();
    await expect(row).toBeVisible();
    for (const k of ['kcal', 'carb_g', 'protein_g', 'fat_g']) {
      const fit = await row.locator(`[data-meal-k="${k}"]`).evaluate(el => {
        const cs = getComputedStyle(el), probe = document.createElement('span');
        probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${cs.font}`; probe.textContent = el.value; document.body.append(probe);
        const text = probe.getBoundingClientRect().width; probe.remove();
        return { room: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - text, spin: cs.appearance };
      });
      expect(fit.room, `${k} 칸 안쪽 여유`).toBeGreaterThanOrEqual(0);
    }
    const nm = await row.locator('[data-meal-k="name"]').evaluate(el => ({ value: el.value, room: el.clientWidth - el.scrollWidth }));
    expect(nm).toEqual({ value: '가상 볶음밥 작은 접시', room: 0 });
    // 첫 줄 칸들이 줄 밖으로 밀려 나가지 않는다(누르는 범위용 ::after는 세지 않으려고 칸 자체의 오른쪽 끝만 본다).
    const l1 = await row.locator('.hrp-meal-l1').evaluate(el => { const box = el.getBoundingClientRect(); return Math.max(...[...el.children].map(c => c.getBoundingClientRect().right - box.right)); });
    expect(l1).toBeLessThanOrEqual(1);
    expect(await noOverflow(page)).toBe(true);
  });
}

test('412: 최근 음식 칩 줄은 없다 — 지난 기록·오늘 다른 끼니 기록이 있어도 끼니 단추 아래에 칩이 뜨지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: [
    E('e1', 'm', TODAY, 'meal', { slot: 'breakfast', items: [{ name: '가상 토스트', amount: '1인분', kcal: 300, carb_g: 40, protein_g: 8, fat_g: 9 }] }),
    E('e2', 'm', '2026-10-05', 'meal', { slot: 'dinner', items: [{ name: '가상 국수', amount: '1인분', kcal: 480, carb_g: 80, protein_g: 12, fat_g: 6 }] }),
  ] });
  await chip(page, '식사').click();
  for (const slot of ['lunch', 'breakfast']) {
    await meal(page).locator(`[data-meal-slot="${slot}"]`).click();
    await expect(meal(page).locator('[data-meal-recent]')).toHaveCount(0);
    await expect(meal(page).locator('[aria-label="최근 먹은 음식"]')).toHaveCount(0);
  }
  await expect(meal(page).locator('[data-meal-find], .hrp-meal-find')).toHaveCount(1); // 음식 찾기는 그대로
  await expect(meal(page).locator('[data-meal-add]')).toHaveCount(1); // + 항목도 그대로
  expect(f.errors).toEqual([]);
});

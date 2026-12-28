import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer, garden } from './helpers/plants-server.mjs';
import { note, U } from './helpers/wardrobe-server.mjs';

// 식물 정보 카드(요청 4910번, 설계 docs/design/plant-info.md, 확정 시안 docs/design/approved/plant-info.html).
// 이름 아래 카드 6줄 + 자세히 + 이야기 2줄 [더 보기]/[접기] · 정보가 빈 식물을 열면 저절로 한 번 채움 · 빈 식물 차례 채우기 · 줄 수정은 서버 저장, 다시 채우기에서 덮지 않음 · AI 글은 글자로만. 가짜 서버·가짜 식물.
const SIZES = [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]];
const INFO = { sci: 'Olea europaea', family: '물푸레나무과', origin: '지중해 연안', life: '늘푸른 큰키나무', size: '화분 1–2m', winter: '베란다', tmin: -5, tmax: 38, year: '꽃 5–6월 연노랑', grow: '꺾꽂이 · 접붙이기', story: '가상 이야기 첫째 문장이에요. 둘째 문장이에요. 셋째 문장이에요. 넷째 문장이에요. <img src=x onerror="window.__pwned=1"> 다섯째예요.' };
const view = page => page.locator('#plantsView');
const card = page => view(page).locator('[data-lp-info] .lp-info-card');
const row = (page, key) => card(page).locator(`[data-pi-row="${key}"]`);
const plantOf = w => w.body?.metadata?.plant;
const metaPatches = s => s.writes.filter(w => w.m === 'PATCH' && plantOf(w)?.at); // 채운 값·사람의 수정
const marks = s => s.tries; // 묻기 직전에 적는 '시도한 때'

async function open(page, width, height, server = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = plantsServer(page, server);
  await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
  await expect(view(page).locator('[data-lw-new]')).toBeVisible();
  return { ...srv, errors };
}
const openPlant = async (page, n) => { await view(page).locator(`[data-lw-open="${U(n)}"]`).click(); await expect(view(page).locator('[data-lw-detail] [data-lw-title]')).toBeVisible(); };

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('빈 식물을 열면 이름으로 한 번 채워 카드에 보이고, 글은 글자로만 · 이야기 더 보기/접기', async ({ page }) => {
    const { errors, s, t } = await open(page, width, height, { plantInfo: { '가상 몬스테라': INFO } });
    await openPlant(page, 201);
    await expect(row(page, 'name')).toContainText('Olea europaea · 물푸레나무과');
    await expect(row(page, 'name').locator('i')).toHaveText('Olea europaea');
    await expect(row(page, 'winter')).toContainText('서울 베란다 (−5℃ ~ 38℃)');
    await expect(row(page, 'origin')).toContainText('지중해 연안 · 늘푸른 큰키나무');
    await expect(card(page).locator('.lp-info-links a')).toHaveText(['위키백과', 'Wikipedia', '국가생물종지식정보']);
    await expect(card(page).locator('.lp-info-ai')).toHaveText('AI');
    await expect(card(page).locator('[data-pi-refill]')).toHaveText('다시 채우기');
    expect(await card(page).locator('img').count()).toBe(0); expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
    const more = card(page).locator('[data-pi-more]'); await expect(more).toHaveText('더 보기'); await more.click(); await expect(more).toHaveText('접기'); await more.click(); await expect(more).toHaveText('더 보기');
    await expect.poll(() => metaPatches(s).filter(w => w.id === U(201)).length).toBe(1);
    expect(metaPatches(s)[0].body.metadata).toMatchObject({ plant: { sci: 'Olea europaea', q: '가상 몬스테라', mine: [] } });
    expect(t.asks.filter(a => a.name === '가상 몬스테라').length).toBe(1);
    // 6줄 + 자세히 + 이야기 + 맨 아래 한 줄 — 화면을 덮지 않는 작은 카드(폰에서도 높이 300px 안)
    expect((await card(page).boundingBox()).height).toBeLessThan(300);
    expect(errors).toEqual([]);
  });

  test('줄 수정은 서버에 저장되고 [다시 채우기]가 덮지 않는다 · Esc는 취소', async ({ page }) => {
    const answers = { '가상 몬스테라': INFO }, { errors, s } = await open(page, width, height, { plantInfo: answers });
    await openPlant(page, 201); await expect(row(page, 'size')).toContainText('화분 1–2m');
    await row(page, 'size').locator('[data-pi-edit]').click();
    const input = row(page, 'size').locator('[data-pi-f="size"]'); await expect(input).toBeFocused();
    await input.fill('가상 키 80cm'); await input.press('Enter');
    await expect(row(page, 'size')).toContainText('가상 키 80cm');
    await expect.poll(() => metaPatches(s).at(-1)?.body.metadata.plant.mine).toEqual(['size']);
    await row(page, 'year').locator('[data-pi-edit]').click(); await row(page, 'year').locator('input').fill('바뀌면 안 됨'); await row(page, 'year').locator('input').press('Escape');
    await expect(row(page, 'year')).toContainText('꽃 5–6월 연노랑');
    const before = metaPatches(s).length; answers['가상 몬스테라'] = { ...INFO, size: '덮으면 안 됨', grow: '가상 새 번식' };
    await card(page).locator('[data-pi-refill]').click();
    await expect.poll(() => metaPatches(s).length).toBe(before + 1);
    expect(metaPatches(s).at(-1).body.metadata.plant.size).toBe('가상 키 80cm');
    await expect(row(page, 'size')).toContainText('가상 키 80cm'); await expect(row(page, 'grow')).toContainText('가상 새 번식');
    expect(errors).toEqual([]);
  });

  test('서버가 답하지 못하면(배포 전) 조용히 빈 카드 · 시도한 때만 적고, 다시 열거나 새로고침해도 그날은 다시 묻지 않음', async ({ page }) => {
    const { errors, s, t } = await open(page, width, height);
    await openPlant(page, 202);
    await expect(row(page, 'size')).toContainText('비어 있음');
    await expect.poll(() => t.asks.length).toBeGreaterThan(0);
    await expect.poll(() => t.asks.length).toBe(3); await expect(card(page).locator('[data-pi-refill]')).toBeEnabled();
    expect(s.writes).toEqual([]); expect(marks(s).map(w => w.id).sort()).toEqual([U(201), U(202), U(203)]); expect(await page.locator('.kptu-notice-text').count()).toBe(0);
    await page.reload(); await page.waitForFunction(() => document.querySelector('#appView')?.classList.contains('kptu-ui-ready')); await expect(view(page).locator('[data-lw-detail] [data-lw-title]')).toBeVisible(); // 새로고침해도 보던 식물 그대로(주소에 적힘)
    await expect(row(page, 'size')).toContainText('비어 있음'); // 카드까지 되살아난 뒤
    if (touch) { await page.goBack(); await expect(view(page).locator('[data-lw-detail]')).toBeHidden(); } // 폰은 한 그루가 화면을 덮는다: 뒤로가기 한 번 = 목록(시작 마무리 전에 눌러도), 거기서 다시 연다
    await openPlant(page, 202); await expect(row(page, 'size')).toContainText('비어 있음'); await page.waitForLoadState('networkidle');
    expect(t.asks.length).toBe(3); // 새로고침 뒤 다시 연 식물도, 빈 식물 차례도 다시 묻지 않는다
    expect(errors).toEqual([]);
  });
});

test('줄을 열어 보기만 하면 저장하지 않는다', async ({ page }) => {
  const { errors, s } = await open(page, 1280, 900, { plantInfo: { '가상 몬스테라': INFO } });
  await openPlant(page, 201); await expect(row(page, 'size')).toContainText('화분 1–2m'); await page.waitForLoadState('networkidle');
  const before = s.writes.length;
  for (const key of ['name', 'winter', 'size']) { await row(page, key).locator('[data-pi-edit]').click(); await expect(row(page, key).locator('[data-pi-f]').first()).toBeFocused(); await view(page).locator('[data-lw-facts]').click(); await expect(row(page, key).locator('[data-pi-editor]')).toHaveCount(0); }
  await row(page, 'name').locator('[data-pi-edit]').click(); await row(page, 'name').locator('[data-pi-f="family"]').press('Enter');
  await page.waitForLoadState('networkidle'); expect(s.writes.length).toBe(before); await expect(row(page, 'name')).toContainText('Olea europaea · 물푸레나무과');
  // 한 칸만 바꾸면 그 칸만 사람이 고친 칸
  await row(page, 'name').locator('[data-pi-edit]').click(); await row(page, 'name').locator('[data-pi-f="family"]').fill('가상과'); await row(page, 'name').locator('[data-pi-f="family"]').press('Enter');
  await expect.poll(() => metaPatches(s).at(-1).body.metadata.plant.mine).toEqual(['family']); expect(metaPatches(s).at(-1).body.metadata.plant.sci).toBe('Olea europaea');
  expect(errors).toEqual([]);
});

for (const edit of [false, true]) test(`채우는 중에 연 줄: ${edit ? '학명만 바꾸면 학명만 내 값, 방금 채운 과는 그대로' : '안 고치고 나가면 방금 채운 값이 그대로'}`, async ({ page }) => {
  const { errors, s, t, row: noteRow } = await open(page, 1280, 900, { plantInfo: { '가상 몬스테라': INFO }, notes: [note(U(201), '가상 몬스테라', U(1), { metadata: { folder_id: U(1), plant: { sci: '', q: '', mine: [], at: '2026-10-06T00:30:00.000Z' } } })] });
  let go; t.askHold = new Promise(ok => { go = ok; });
  await openPlant(page, 201); await expect.poll(() => t.asks.length).toBe(1);
  await row(page, 'name').locator('[data-pi-edit]').click(); const sci = row(page, 'name').locator('[data-pi-f="sci"]'); await expect(sci).toHaveValue('');
  go(); await expect.poll(() => noteRow(U(201)).metadata.plant.family).toBe('물푸레나무과'); await expect(sci).toBeVisible();
  if (edit) { await sci.fill('Virtualis nova'); await sci.press('Enter'); } else await view(page).locator('[data-lw-facts]').click();
  await expect(row(page, 'name')).toContainText(edit ? 'Virtualis nova · 물푸레나무과' : 'Olea europaea · 물푸레나무과'); await page.waitForLoadState('networkidle');
  expect(noteRow(U(201)).metadata.plant).toMatchObject({ sci: edit ? 'Virtualis nova' : 'Olea europaea', family: '물푸레나무과', mine: edit ? ['sci'] : [] });
  expect(errors).toEqual([]);
});

for (const ok of [true, false]) test(`빈 식물 35그루: 채우는 중에 두 번 새로고침해도 하루 10그루까지만 묻는다(${ok ? '채워질 때' : '모두 실패할 때'})`, async ({ page }) => {
  const names = Array.from({ length: 35 }, (_, i) => `가상 식물 ${i + 1}`), tries = s => new Set(marks(s).map(w => w.id)).size;
  // 하루 상한 확인 조회(요청 4989번 ④): 한 그루마다 다시 묻지 않는다 — 화면을 한 번 열 때 한 번, 남은 자리가 적을 때만 다시.
  let capReads = 0; page.on('request', r => { if (/app_notes\?/.test(r.url()) && decodeURIComponent(r.url()).includes('tried:metadata')) capReads++; });
  const { errors, s, t } = await open(page, 1280, 900, { folders: garden(), rows: [], notes: names.map((name, i) => note(U(300 + i), name, U(1))), plantInfo: ok ? Object.fromEntries(names.map(n => [n, INFO])) : null });
  for (const n of [3, 6]) { await expect.poll(() => t.asks.length).toBeGreaterThanOrEqual(n); await page.reload(); await expect(view(page).locator('[data-lw-card]')).toHaveCount(35); }
  await expect.poll(() => tries(s)).toBe(10); await page.waitForLoadState('networkidle');
  await page.reload(); await expect(view(page).locator('[data-lw-card]')).toHaveCount(35); await page.waitForLoadState('networkidle');
  expect(tries(s)).toBe(10); expect(t.asks.length).toBeLessThanOrEqual(10); expect(new Set(t.asks.map(a => a.name)).size).toBe(t.asks.length); expect(errors).toEqual([]);
  // 화면을 네 번 열었다: 열 때마다 한 번 + 남은 자리가 적을 때(2 이하) 다시 확인 몇 번. 예전에는 한 그루마다 읽어 14번을 넘었다.
  console.log('CAPREADS', capReads); expect(capReads).toBeLessThanOrEqual(9);
});

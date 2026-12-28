import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY as TODAY, gotoRepeatDetail } from './helpers/repeat-server.mjs';
// HLTH-걷기 ③(요청 4321번, 설계 docs/design/health-steps.md 3-1·5절): 폰 앱의 걷기 다리('health:' 글)를 흉내 내어 자동 가져오기·고친 칸 지킴·
// 손 기록 이어 쓰기·상황 안내 한 줄을 본다. 걷기는 걸음 수만(2026-12-26 사용자 결정): 옛 앱이 거리·운동 시간(m·min)을 보내도
// 받지도 보이지도 않고, 이미 저장된 거리·운동 시간은 지우지 않는다. 숫자·앱 이름은 모두 지어낸 값. 시계 2026-10-06(화).
const APP = '가상 건강';
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, name) => line(page).locator('[data-repeat-chip]', { hasText: name });
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const entryWrites = f => f.state.calls.filter(c => c.method !== 'GET' && c.path.endsWith('/app_repeat_entries'));
const live = (f, day) => f.state.entries.filter(e => e.day === day && !e.deleted_at);
const WALK = T('w', '걷기', { shape: 'steps', fields: { goal: { num: 7000 } } });
const HAND = T('w', '걷기', { fields: { number_unit: '보', goal: { num: 9000 } } });
// 옛 앱(표시 1·2)은 거리·운동 시간도 함께 보낸다. 새 앱(표시 3)은 걸음만 — phone()이 뺀다.
const DAYS = [['2026-09-30', 5000, 3200, 0], ['2026-10-01', 8000, 5100, 30], ['2026-10-02', 0, 0, 0], ['2026-10-03', 7500, 4800, 12], ['2026-10-04', 3000, 1900, 0], ['2026-10-05', 9100, 6000, 41], [TODAY, 4200, 2700, 15]]
  .map(([d, steps, m, min]) => ({ d, steps, m, min }));

// 가짜 앱 다리. ua: 'new' = 걷기 다리가 있는 앱(v = 다리 표시, 3 = 삼성 헬스 것만 넘기는 앱), 'old' = 옛 앱, '' = 브라우저. window.__health로 상태·숫자를 바꾼다.
async function phone(page, { ua = 'new', state = 'ready', fields = 'steps,m,min', days = DAYS, afterAsk = 'ready', v = 1 } = {}) {
  await page.addInitScript(o => {
    if (!o.ua) return;
    const base = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', { get: () => `${base} KPTUAndroid/0.5.61${o.ua === 'new' ? ` KPTUHealth/${o.v}` : ''}` });
    const subs = [], H = window.__health = { ...o, sent: [], say: data => { for (const fn of subs) fn({ data }); }, tell: () => H.say('health:state:' + H.state + (H.state === 'ready' ? ':' + H.fields : '')) };
    window.KPTUAppShell = {
      addEventListener: (_, fn) => subs.push(fn), removeEventListener() {},
      postMessage: text => {
        if (typeof text !== 'string' || !text.startsWith('health:')) return;
        H.sent.push(text);
        if (o.ua !== 'new') return;
        setTimeout(() => {
          if (text === 'health:state') H.tell();
          else if (text === 'health:ask') { H.state = H.afterAsk; H.tell(); }
          else if (text.startsWith('health:get:')) {
            const [from, to] = text.slice(11).split(':');
            H.say('health:days:' + JSON.stringify({ app: '가상 건강', days: H.days.filter(d => d.d >= from && d.d <= to) }));
          }
        }, 5);
      },
    };
  }, { ua, state, fields, days: v < 3 ? days : days.map(({ d, steps, was }) => ({ d, steps, ...(was ? { was } : {}) })), afterAsk, v });
}
async function boot(page, width, height, { app = {}, server = {}, ...opts } = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await phone(page, app);
  const srv = repeatServer(page, { tracks: [WALK], ...opts });
  Object.assign(srv.state, server); // 처음 읽기부터 켜 둘 가짜 서버 흉내(저장 실패 등)
  await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount((opts.tracks || [WALK]).length);
  return { ...srv, errors };
}
const sent = page => page.evaluate(() => window.__health.sent);
// 걷기 칸·글에 거리·운동 시간과 빈 '–' 자리가 없다.
async function stepsOnly(box) {
  await expect(box.locator('input')).toHaveCount(1);
  expect(await box.evaluate(el => el.textContent)).not.toMatch(/km|분|–|운동/);
}
const gets = async page => (await sent(page)).filter(x => x.startsWith('health:get:'));
async function openList(page) { await line(page).locator('[data-repeat-open]').click(); return sheetBox(page); }

for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 앱을 열면 최근 7일을 한 요청으로 저장하고 카드에 걸음 수만, 다시 열면 바뀐 날만`, async ({ page }) => {
    const f = await boot(page, width, height);
    await expect.poll(() => entryWrites(f).length).toBe(1);
    expect(entryWrites(f)[0].body.map(b => b.day)).toEqual(DAYS.filter(d => d.steps).map(d => d.d)); // 0인 날은 만들지 않는다
    expect(entryWrites(f)[0].body[0].data).toEqual({ steps: 5000, app: APP }); // 거리·운동 시간은 저장하지 않는다
    expect(await gets(page)).toEqual(['health:get:2026-09-30:2026-10-06']);
    const sheet = await openList(page), card = sheet.locator('[data-repeat-card-item="w"]');
    await expect(card.locator('[data-walk-today]')).toHaveText('4,200걸음');
    await expect(card.locator('.hv-c-src')).toHaveText(APP);
    await expect(card.locator('.hv-bars').first().locator('.hv-bar:not(.hv-none)')).toHaveCount(6);
    await expect(card.locator('[data-walk-note]')).toBeHidden(); // 잘 들어오면 안내 없음
    expect(await card.evaluate(el => el.textContent)).not.toMatch(/km|분|–|운동/);
    const h = (await card.boundingBox()).height;
    // 앱으로 돌아옴: 10분 안이면 묻지 않고, 지나면 다시 물어 바뀐 날(오늘)만 고친다.
    await page.evaluate(() => { window.__health.days.at(-1).steps = 7300; window.__health.tell(); });
    await page.waitForTimeout(400);
    expect((await gets(page)).length).toBe(1);
    await page.clock.setFixedTime(new Date('2026-10-06T01:11:00Z'));
    await page.evaluate(() => window.__health.tell());
    await expect(card.locator('[data-walk-today]')).toContainText('7,300걸음');
    expect(entryWrites(f).length).toBe(2);
    expect(entryWrites(f)[1]).toMatchObject({ method: 'PATCH', body: { data: { steps: 7300, app: APP } } });
    expect((await card.boundingBox()).height).toBeCloseTo(h, 0); // 숫자가 바뀌어도 카드 높이는 그대로
    await expect(chip(page, '걷기')).toHaveAttribute('data-rec', 'true'); // 목표 7,000을 넘긴 날 = 했음
    expect(f.errors).toEqual([]);
  });

  test(`${width}: 손으로 고친 칸은 다음 가져오기가 지키고, [다시 가져오기]로 폰 숫자로`, async ({ page }) => {
    const f = await boot(page, width, height);
    await expect.poll(() => entryWrites(f).length).toBe(1);
    const sheet = await openList(page), item = await gotoRepeatDetail(sheet, 'w');
    await item.locator('[data-repeat-day="2026-10-05"]').click();
    const pick = item.locator('[data-repeat-pick-panel]'), steps = pick.locator('[data-walk-in]');
    await expect(steps).toHaveValue('9100');
    await stepsOnly(pick.locator('.hrp-walk'));
    await steps.fill('9500');
    await pick.locator('[data-walk-save]').click();
    await expect.poll(() => live(f, '2026-10-05')[0].data).toEqual({ steps: 9500, edited: ['steps'], app: APP });
    expect(entryWrites(f).length).toBe(2); // 칸을 떠나며 저장 + [저장] = 한 번만
    await expect(pick.locator('[data-walk-src]')).toContainText('수정함');
    await expect(item.locator('[data-repeat-day="2026-10-05"] b')).toHaveText('9,500');
    // 다음 가져오기: 고친 날은 그대로, 다른 날은 새 숫자.
    await page.clock.setFixedTime(new Date('2026-10-06T01:11:00Z'));
    await page.evaluate(() => { for (const [day, n] of [['2026-10-05', 9200], ['2026-10-04', 3100]]) window.__health.days.find(x => x.d === day).steps = n; window.__health.tell(); });
    await expect.poll(() => live(f, '2026-10-04')[0].data.steps).toBe(3100);
    expect(live(f, '2026-10-05')[0].data).toEqual({ steps: 9500, edited: ['steps'], app: APP });
    await pick.locator('[data-walk-again]').click();
    await expect.poll(() => live(f, '2026-10-05')[0].data).toEqual({ steps: 9200, app: APP });
    await expect(steps).toHaveValue('9200');
    await expect(pick.locator('[data-walk-again]')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test(`${width}: 손으로 적던 걸음 수 습관 — [허용] 한 번이면 같은 습관 그대로 이어지고 적어 둔 숫자·목표가 남는다`, async ({ page }) => {
    const checks = [{ track_id: 'w', day: '2026-10-05', num: 8800 }, { track_id: 'w', day: '2026-08-20', num: 6100 }];
    const f = await boot(page, width, height, { tracks: [HAND], checks, app: { state: 'ask' } });
    const sheet = await openList(page), note = sheet.locator('[data-walk-note="w"]');
    await expect(note).toHaveText('걸음을 폰에서 읽어요허용');
    expect((await sent(page)).filter(x => x === 'health:ask')).toEqual([]); // 저절로 묻지 않는다
    expect(entryWrites(f)).toEqual([]);
    await note.locator('[data-walk-act="ask"]').click();
    await expect.poll(() => f.state.tracks[0]).toMatchObject({ id: 'w', name: '걷기', shape: 'steps', fields: { goal: { num: 9000 } } });
    await expect.poll(() => live(f, TODAY)[0]?.data).toEqual({ steps: 4200, app: APP });
    expect(live(f, '2026-10-05')).toEqual([]); // 손으로 적은 날에는 줄을 만들지 않는다(적어 둔 숫자가 그대로 보인다)
    expect(f.state.checks.find(c => c.day === '2026-10-05').num).toBe(8800); // 옛 기록은 지우지 않는다
    await expect(sheet.locator('[data-walk-today]')).toContainText('4,200걸음');
    const item = await gotoRepeatDetail(sheet, 'w');
    await item.locator('[data-repeat-month="-1"]').click();
    await item.locator('[data-repeat-month="-1"]').click();
    await expect(item.locator('[data-repeat-day="2026-08-20"] b')).toHaveText('6,100');
    expect(f.state.calls.filter(c => c.method === 'DELETE')).toEqual([]);
    expect(f.errors).toEqual([]);
  });

  test(`${width}: 브라우저 — 저장된 숫자를 보고 손으로도 적고, 비우면 삭제·되돌리기`, async ({ page }) => {
    const f = await boot(page, width, height, { app: { ua: '' }, entries: [E('old', 'w', '2026-10-05', 'steps', { steps: 7700, m: 5000, min: 20, app: APP })] });
    await chip(page, '걷기').click();
    const field = line(page).locator('[data-repeat-field="w"]');
    await stepsOnly(field.locator('.hrp-walk'));
    await field.locator('[data-walk-in]').fill('7200');
    await field.locator('[data-walk-save]').click();
    await expect.poll(() => live(f, TODAY)[0]?.data).toEqual({ steps: 7200, edited: ['steps'] });
    expect(live(f, TODAY).length).toBe(1);
    expect(entryWrites(f).length).toBe(1); // 칸을 떠나며 저장 + [저장] = 한 번만
    await expect(chip(page, '걷기')).toHaveAttribute('data-rec', 'true');
    await expect(line(page).locator('[data-walk-note]')).toBeHidden();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    await field.locator('[data-walk-in]').fill('');
    await field.locator('[data-walk-save]').click();
    await expect.poll(() => live(f, TODAY).length).toBe(0);
    await page.getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => live(f, TODAY)[0]?.data.steps).toBe(7200);
    await expect(field.locator('[data-walk-in]')).toHaveValue('7200');
    const sheet = await openList(page);
    await expect(sheet.locator('.hv-c-src')).toHaveText(APP);
    expect(f.errors).toEqual([]);
  });
}

// 전에 저장된 거리·운동 시간(m·min)은 보이지 않지만 가져오기·고치기·비우기·되돌리기 어느 길에서도 지워지지 않는다.
for (const width of [344, 360, 412, 1280]) test(`${width}: 옛 거리·운동 시간은 안 보이고 지워지지 않는다`, async ({ page }) => {
  const f = await boot(page, width, 900, { entries: [E('o1', 'w', '2026-10-05', 'steps', { steps: 9000, m: 5900, min: 40, app: APP }), E('o2', 'w', TODAY, 'steps', { steps: 4000, m: 2600, min: 10, app: APP }), E('o3', 'w', '2026-10-02', 'steps', { m: 800, min: 9 })] });
  await expect.poll(() => live(f, TODAY)[0].data).toEqual({ steps: 4200, m: 2600, min: 10, app: APP }); // 옛 앱이 새 거리를 보내도 옛 값 그대로
  expect(live(f, '2026-10-05')[0].data).toEqual({ steps: 9100, m: 5900, min: 40, app: APP });
  expect(live(f, '2026-10-02')[0].data).toEqual({ m: 800, min: 9 });
  await chip(page, '걷기').click();
  const field = line(page).locator('[data-repeat-field="w"]'), input = field.locator('[data-walk-in]');
  await stepsOnly(field.locator('.hrp-walk'));
  await input.fill('4500');
  await field.locator('[data-walk-save]').click();
  await expect.poll(() => live(f, TODAY)[0].data).toEqual({ steps: 4500, m: 2600, min: 10, edited: ['steps'], app: APP });
  await input.fill('');
  await field.locator('[data-walk-save]').click();
  await expect.poll(() => live(f, TODAY)[0]?.data).toEqual({ m: 2600, min: 10, app: APP });
  await expect(page.getByText('기록을 삭제했어요.')).toBeVisible();
  await expect(input).toHaveValue('');
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => live(f, TODAY)[0].data).toEqual({ steps: 4500, m: 2600, min: 10, edited: ['steps'], app: APP });
  await expect(input).toHaveValue('4500');
  const sheet = await openList(page), item = await gotoRepeatDetail(sheet, 'w');
  expect(await item.evaluate(el => el.textContent)).not.toMatch(/km|운동|–/);
  await expect(item.locator('[data-repeat-day="2026-10-02"] b')).toHaveCount(0); // 걸음이 없는 날은 빈 날
  await item.locator('[data-repeat-day="2026-10-02"]').click();
  await stepsOnly(item.locator('[data-repeat-pick-panel] .hrp-walk'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(f.errors).toEqual([]);
});

// 2026-12-26 사용자 결정: 걷기는 삼성 헬스 걸음 수만. 새 앱(표시 3)은 삼성 걸음과, 0인 날의 옛 기준 걸음(was)을 넘긴다.
const zeroWas = (d, steps) => ({ d, steps: 0, was: { steps } });
const OLD_ROWS = () => [
  E('g1', 'w', '2026-09-10', 'steps', { steps: 4000 }), // 다른 앱 걸음뿐이던 옛날
  E('g2', 'w', '2026-09-12', 'steps', { steps: 9500, m: 7000, min: 90, app: APP }), // 섞여 있던 옛날
  E('g4', 'w', '2026-09-13', 'steps', { steps: 3000, m: 2000, min: 15 }), // 다른 앱뿐, 거리·운동 시간도 저장된 날
  E('h1', 'w', '2026-09-14', 'steps', { steps: 5000, m: 3000, edited: ['steps'] }), // 걸음을 손으로 고친 날
  E('h2', 'w', '2026-09-16', 'steps', { steps: 5100, edited: ['steps'] }), // 손으로만 적은 날
  E('n1', 'w', '2026-09-18', 'steps', { steps: 8800, m: 6000, min: 20, app: APP }), // 폰 자료가 덜 찬 날(저장된 것이 더 큼)
  E('g3', 'w', '2026-10-02', 'steps', { steps: 2000, m: 0, min: 0 }), // 최근 7일 안, 다른 앱뿐
  E('x1', 'w', '2026-09-01', 'steps', { steps: 7000, m: 4000 }), // 30일보다 옛날
];
const NEW_DAYS = [zeroWas('2026-09-10', 4000), { d: '2026-09-12', steps: 8000 }, zeroWas('2026-09-13', 3000), zeroWas('2026-09-14', 4000),
  { d: '2026-09-16', steps: 4000 }, zeroWas('2026-09-18', 500), { d: '2026-09-20', steps: 6000 }, ...DAYS.map(x => (x.d === '2026-10-02' ? zeroWas(x.d, 2000) : x))];
for (const [width, height] of [[412, 915], [1280, 900]]) test(`${width}: 새 앱 — 지난 30일을 한 번 새 기준으로, 고친 숫자·더 옛날은 그대로`, async ({ page }) => {
  const entries = OLD_ROWS(), checks = ['2026-09-10', '2026-09-13', '2026-10-02'].map(day => ({ track_id: 'w', day, num: null, minutes: null, memo: day === '2026-10-02' ? '가짜 메모' : null }));
  const f = await boot(page, width, height, { entries, checks, app: { v: 3, days: NEW_DAYS } });
  const data = day => live(f, day)[0]?.data;
  await expect.poll(() => live(f, '2026-10-02').length).toBe(0); // 다른 앱 숫자뿐이던 날은 휴지통으로(지우지 않음)
  expect(await gets(page)).toEqual(['health:get:2026-09-07:2026-10-06']);
  expect(live(f, '2026-09-10')).toEqual([]);
  expect(f.state.entries.find(e => e.id === 'g1').data.steps).toBe(4000);
  expect(f.state.calls.filter(c => c.method === 'DELETE' && c.path.endsWith('/app_repeat_entries'))).toEqual([]);
  await expect.poll(() => f.state.checks.filter(c => ['2026-09-10', '2026-09-13', '2026-10-02'].includes(c.day)).map(c => c.day)).toEqual(['2026-10-02']); // 메모가 있는 날은 둔다
  expect(data('2026-09-12')).toEqual({ steps: 8000, m: 7000, min: 90, app: APP }); // 걸음만 삼성 것으로, 옛 거리·운동 시간은 그대로
  expect(data('2026-09-13')).toEqual({ m: 2000, min: 15 }); // 걸음만 비운다
  expect(data('2026-09-14')).toEqual({ steps: 5000, m: 3000, edited: ['steps'] });
  expect(data('2026-09-16')).toEqual({ steps: 5100, edited: ['steps'] });
  expect(data('2026-09-18')).toEqual({ steps: 8800, m: 6000, min: 20, app: APP });
  expect(live(f, '2026-09-20')).toEqual([]); // 옛날에 없던 날은 새로 넣지 않는다
  expect(data('2026-09-01')).toEqual({ steps: 7000, m: 4000 });
  expect(data('2026-10-05')).toMatchObject({ steps: 9100, app: APP });
  // 다 맞추면 습관에 표시를 남기고, 다음부터는 최근 7일만 묻고, 바뀐 것이 없으면 쓰지 않는다.
  await expect.poll(() => f.state.tracks[0].fields).toEqual({ goal: { num: 7000 }, walk_basis: 3 });
  const n = entryWrites(f).length;
  await page.clock.setFixedTime(new Date('2026-10-06T01:11:00Z'));
  await page.evaluate(() => window.__health.tell());
  await expect.poll(() => gets(page)).toEqual(['health:get:2026-09-07:2026-10-06', 'health:get:2026-09-30:2026-10-06']);
  await page.waitForTimeout(300);
  expect(entryWrites(f).length).toBe(n);
  expect(f.errors).toEqual([]);
});

// 설계 14절: '지난 30일 맞춤'은 한 번만. 끝냈다는 표시는 서버(fields.walk_basis = 3)에만 있다.
const WIDE = 'health:get:2026-09-07:2026-10-06', WEEK = 'health:get:2026-09-30:2026-10-06';
const basisWrites = f => f.state.calls.filter(c => c.method === 'PATCH' && c.path.endsWith('/app_repeat_tracks'));
const again = async page => { await page.reload(); await expect(chip(page, '걷기')).toBeVisible(); }; // 앱을 새로 연 것과 같다(화면 메모리가 사라짐)
const later = async page => { await page.clock.setFixedTime(new Date('2026-10-06T01:11:00Z')); await page.evaluate(() => window.__health.tell()); };
const WIDE_DAYS = [{ d: '2026-09-12', steps: 8000 }, { d: '2026-09-16', steps: 4000 }, ...DAYS];
const wideRows = () => [E('a1', 'w', '2026-09-12', 'steps', { steps: 9500, app: APP }), E('a2', 'w', '2026-09-16', 'steps', { steps: 5500, app: APP })];

test('412: 새 앱 — 30일을 맞춘 뒤 앱을 새로 열면 다시 묻지 않고, 설정을 저장해도 표시가 남는다', async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: wideRows(), app: { v: 3, days: WIDE_DAYS } });
  await expect.poll(() => f.state.tracks[0].fields.walk_basis).toBe(3);
  expect(await gets(page)).toEqual([WIDE]);
  expect(basisWrites(f).map(c => c.body)).toMatchObject([{ fields: { goal: { num: 7000 }, walk_basis: 3 } }]);
  await again(page);
  await expect.poll(() => gets(page)).toEqual([WEEK]);
  const item = await gotoRepeatDetail(await openList(page), 'w');
  await item.locator('[data-repeat-edit="w"]').click();
  await sheetBox(page).locator('[data-hv-ed-save]').click();
  await expect(sheetBox(page).locator('[data-hv-ed-save]')).toHaveCount(0);
  expect(f.state.tracks[0].fields).toEqual({ goal: { num: 7000 }, walk_basis: 3 });
  expect(f.errors).toEqual([]);
});

test('412: 새 앱 — 맞추는 도중 저장이 실패하면 표시하지 않고, 다음에 30일을 다시 물어 남은 날만 저장', async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: wideRows(), app: { v: 3, days: WIDE_DAYS }, server: { entryHook: (m, id) => (m === 'PATCH' && id === 'a2' ? 'fail' : '') } });
  await expect.poll(() => live(f, '2026-09-12')[0].data.steps).toBe(8000);
  await expect((await openList(page)).locator('[data-walk-note="w"]')).toHaveText('걸음을 가져오지 못했어요다시'); // 가져오기가 끝남
  expect(basisWrites(f)).toEqual([]);
  expect(live(f, '2026-09-16')[0].data.steps).toBe(5500);
  f.state.entryHook = null;
  const n = entryWrites(f).length;
  await again(page);
  await expect.poll(() => f.state.tracks[0].fields.walk_basis).toBe(3);
  expect(await gets(page)).toEqual([WIDE]);
  expect(entryWrites(f).slice(n).map(c => c.body)).toEqual([{ data: { steps: 4000, app: APP } }]); // 이미 맞춘 날은 다시 쓰지 않는다
  expect(f.errors).toEqual([]);
});

// 표시 저장만 안 됨: refuseBasis = 화면이 DB보다 먼저 나감(서버 검사가 거절), basisFail = 서버 오류. 걸음은 전처럼 들어오고 알림·안내가 없다.
for (const why of ['refuseBasis', 'basisFail']) test(`412: 새 앱 — 표시 저장만 실패(${why})해도 걸음은 그대로 들어오고 다음에 다시 한다`, async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: wideRows(), app: { v: 3, days: WIDE_DAYS }, server: { [why]: true } });
  await expect.poll(() => basisWrites(f).length).toBeGreaterThan(0);
  const sheet = await openList(page);
  await expect(sheet.locator('[data-walk-today]')).toHaveText('4,200걸음');
  await expect(sheet.locator('[data-walk-note="w"]')).toBeHidden();
  await expect(page.getByText('저장하지 못했어요')).toHaveCount(0);
  expect(live(f, '2026-09-12')[0].data.steps).toBe(8000);
  expect(f.state.tracks[0].fields).toEqual({ goal: { num: 7000 } });
  const n = entryWrites(f).length;
  f.state[why] = false; // DB 적용·연결 회복
  await later(page);
  await expect.poll(() => f.state.tracks[0].fields.walk_basis).toBe(3);
  expect(await gets(page)).toEqual([WIDE, WIDE]);
  expect(entryWrites(f).length).toBe(n); // 이미 맞춘 날은 다시 쓰지 않는다
  expect(f.errors).toEqual([]);
});

test('412: 새 앱 — 그사이 다른 기기가 목표를 바꿨으면 표시가 그 목표를 덮지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915, { app: { v: 3 }, server: { entryHook(m) { if (m === 'POST') Object.assign(this.tracks[0], { fields: { goal: { num: 9000 } }, updated_at: '2026-10-06T01:00:30Z' }); } } }); // 걸음을 저장하는 사이 PC에서 목표를 바꿈
  await expect.poll(() => basisWrites(f).length).toBe(1);
  expect(f.state.tracks[0].fields).toEqual({ goal: { num: 9000 } });
  await again(page);
  await expect.poll(() => f.state.tracks[0].fields).toEqual({ goal: { num: 9000 }, walk_basis: 3 });
});

test('412: 저장된 기록 줄을 못 읽었거나 폰에 걸음이 하나도 없으면 맞췄다고 표시하지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: wideRows(), app: { v: 3, days: DAYS.map(d => zeroWas(d.d, 0)) } });
  await expect((await openList(page)).locator('[data-walk-note="w"]')).toContainText('연결을 켜 주세요'); // 가져오기가 끝남
  expect(await gets(page)).toEqual([WIDE]);
  expect(basisWrites(f)).toEqual([]);
  f.state.entryHook = m => (m === 'GET' ? 'fail' : '');
  await page.addInitScript(days => { window.__health.days = days; }, WIDE_DAYS);
  await again(page);
  await page.evaluate(() => window.__health.tell());
  await expect.poll(() => live(f, TODAY).length).toBe(1); // 최근 날은 들어왔지만
  await later(page);
  await expect.poll(() => gets(page)).toEqual([WIDE, WIDE]); // 맞췄다고 보지 않아 30일을 다시 묻는다
  expect(basisWrites(f)).toEqual([]);
  f.state.entryHook = null;
  await again(page);
  await expect.poll(() => f.state.tracks[0].fields.walk_basis).toBe(3);
  expect(live(f, '2026-09-12')[0].data.steps).toBe(8000);
});

test('412: 옛 앱(표시 2까지)은 7일만 묻고 표시하지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915, { entries: wideRows(), app: { v: 2, days: WIDE_DAYS } });
  await expect.poll(() => entryWrites(f).length).toBe(1);
  await later(page);
  await expect.poll(() => gets(page)).toEqual([WEEK, WEEK]);
  expect(basisWrites(f)).toEqual([]);
  expect(live(f, '2026-09-12')[0].data.steps).toBe(9500);
  expect(f.errors).toEqual([]);
});

test('412: 새 앱 — 삼성 헬스 걸음이 없으면 채우지 않고 연결 안내', async ({ page }) => {
  const f = await boot(page, 412, 915, { app: { v: 3, days: [{ d: '2026-09-20', steps: 6000 }, ...DAYS.map(d => zeroWas(d.d, 4000))] } });
  const sheet = await openList(page), note = sheet.locator('[data-walk-note="w"]');
  await expect(note).toContainText('삼성 헬스에서 Health Connect 연결을 켜 주세요');
  expect(entryWrites(f)).toEqual([]);
  expect(f.errors).toEqual([]);
});

// 상황마다 한 줄(설계 5-3절).
for (const [name, app, text, extra] of [
  ['브라우저·숫자 없음', { ua: '' }, '폰 앱에서 가져와요'],
  ['옛 앱', { ua: 'old' }, '폰 앱을 새 판으로 바꾸면 걸음이 저절로 들어와요'],
  ['Health Connect 없음', { state: 'no-app' }, 'Health Connect 앱이 있어야 해요설치'],
  ['걸음은 꺼짐', { fields: 'm,min' }, '걸음 읽기는 꺼져 있어요설정 열기'],
  ['7일 내내 0', { days: DAYS.map(d => ({ ...d, steps: 0, m: 0, min: 0 })) }, '삼성 헬스에서 Health Connect 연결을 켜 주세요순서 보기'],
  ['허용했다가 끔', { state: 'ask' }, '폰 건강 자료 읽기가 꺼져 있어요설정 열기', { entries: [E('old', 'w', '2026-10-05', 'steps', { steps: 7700, app: APP })] }],
]) test(`412: 안내 — ${name}`, async ({ page }) => {
  const f = await boot(page, 412, 915, { app, ...extra });
  const sheet = await openList(page), note = sheet.locator('[data-walk-note="w"]');
  await expect(note).toContainText(text.slice(0, 12));
  expect((await note.textContent()).replace(/삼성 헬스 앱 열기.*/, '')).toBe(text);
  expect(entryWrites(f)).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('412: 거리·운동을 꺼도 걸음은 들어오고 안내는 없다', async ({ page }) => {
  const f = await boot(page, 412, 915, { app: { v: 3, fields: 'steps' } });
  const sheet = await openList(page);
  await expect(sheet.locator('[data-walk-today]')).toHaveText('4,200걸음');
  await expect(sheet.locator('[data-walk-note="w"]')).toBeHidden();
  expect(f.errors).toEqual([]);
});

test('412: 권한을 거절하면 [설정 열기]로 바뀌고 저절로 되묻지 않는다', async ({ page }) => {
  const f = await boot(page, 412, 915, { app: { state: 'ask', afterAsk: 'ask' } });
  const sheet = await openList(page);
  await sheet.locator('[data-walk-act="ask"]').click();
  await expect(sheet.locator('[data-walk-note]')).toHaveText('폰 건강 자료 읽기가 꺼져 있어요설정 열기');
  await page.evaluate(() => window.__health.tell()); // 앱으로 돌아옴
  await expect(sheet.locator('[data-walk-note]')).toContainText('설정 열기');
  expect((await sent(page)).filter(x => x === 'health:ask').length).toBe(1);
  expect(entryWrites(f)).toEqual([]);
});

test('412: 저장이 실패하면 안내 한 줄과 [다시], 누르면 들어온다', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await phone(page);
  const f = repeatServer(page, { tracks: [WALK] });
  f.state.entryFail = true;
  await openHome(page, { repeatLine: true, beforeLoad: f.install });
  const sheet = await openList(page);
  await expect(sheet.locator('[data-walk-note]')).toHaveText('걸음을 가져오지 못했어요다시');
  f.state.entryFail = false;
  await sheet.locator('[data-walk-act="again"]').click();
  await expect(sheet.locator('[data-walk-today]')).toContainText('4,200걸음');
  await expect(sheet.locator('[data-walk-note]')).toBeHidden();
});

test('412: 다른 기기가 먼저 고친 날은 덮지 않고 다시 읽어 맞춘다, 입력 중인 칸은 그대로', async ({ page }) => {
  const f = await boot(page, 412, 915);
  await expect.poll(() => entryWrites(f).length).toBe(1);
  await chip(page, '걷기').click();
  const input = line(page).locator('[data-repeat-field="w"] [data-walk-in]');
  await expect(input).toHaveValue('4200');
  await input.fill('2'); // 치는 중(아직 안 떠남)
  const reads = f.state.calls.filter(c => c.method === 'GET' && c.path.endsWith('/app_repeat_entries')).length;
  Object.assign(live(f, TODAY)[0], { data: { steps: 9999, edited: ['steps'] }, updated_at: '2026-10-06T01:05:00Z' }); // PC에서 고침
  await page.clock.setFixedTime(new Date('2026-10-06T01:11:00Z'));
  await page.evaluate(() => { window.__health.days.at(-1).steps = 4300; window.__health.tell(); });
  await expect.poll(() => f.state.calls.filter(c => c.method === 'GET' && c.path.endsWith('/app_repeat_entries')).length).toBeGreaterThan(reads); // 다시 읽음
  expect(live(f, TODAY)[0].data).toEqual({ steps: 9999, edited: ['steps'] });
  await expect(input).toHaveValue('2');
  await expect(input).toBeFocused();
  expect(f.errors).toEqual([]);
});

test('412: 범위를 벗어난 숫자는 저장하지 않고 남긴다', async ({ page }) => {
  const f = await boot(page, 412, 915, { app: { ua: '' } });
  await chip(page, '걷기').click();
  const field = line(page).locator('[data-repeat-field="w"]'), input = field.locator('[data-walk-in]');
  await input.fill('300000');
  await field.locator('[data-walk-save]').click();
  await expect(page.getByText('0~200,000')).toBeVisible();
  expect(entryWrites(f)).toEqual([]);
  await expect(input).toHaveValue('300000');
  await input.fill('5000');
  await field.locator('[data-walk-save]').click();
  await expect.poll(() => live(f, TODAY)[0]?.data).toEqual({ steps: 5000, edited: ['steps'] });
  await expect(input).toHaveValue('5000');
  expect(f.errors).toEqual([]);
});

test('1280: 저장을 보내는 사이 목록을 다시 읽어도(저장 전 값이 와도) 방금 넣은 숫자가 남는다', async ({ page }) => {
  const f = await boot(page, 1280, 900, { app: { ua: '' }, entries: [E('old', 'w', TODAY, 'steps', { steps: 1000, edited: ['steps'] })] });
  let go, held = 0;
  const gate = new Promise(r => { go = r; });
  await page.route(u => u.pathname.endsWith('/rest/v1/app_repeat_entries'), async route => {
    if (route.request().method() === 'PATCH') { held++; await gate; }
    return route.fallback();
  });
  await chip(page, '걷기').click();
  const steps = line(page).locator('[data-repeat-field="w"] [data-walk-in]');
  await steps.fill('8000');
  await line(page).locator('[data-walk-save]').click();
  await expect.poll(() => held).toBe(1);
  const reads = () => f.state.calls.filter(c => c.method === 'GET' && c.path.endsWith('/app_repeat_entries')).length, before = reads();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:repeat-stale'))); // 생활 화면을 떠날 때와 같은 알림
  await page.locator('.app-nav [data-view="calendar"]').click();
  await expect(page.locator('#calendarView')).toBeVisible();
  await page.goBack();
  // 저장이 가는 중이면 다시 읽기는 그 저장이 끝난 뒤에 한다(quick-act-core.mjs freshRead의 on, 12/28) — 저장 전 값을 아예 받지 않으므로 넣은 숫자를 덮을 답이 없다.
  // (그 전에는 보내는 사이에도 읽었고, 받은 옛 값 위에 넣은 숫자를 덧씌워 보였다. 지금은 저장이 끝날 때까지 줄이 다시 읽기를 기다린다.)
  await expect(page.locator('#homeView')).toBeVisible();
  expect(reads()).toBe(before);
  go();
  await expect.poll(reads).toBeGreaterThan(before);
  await expect(line(page).locator('[data-repeat-line]')).toHaveAttribute('aria-busy', 'false');
  await expect.poll(() => live(f, TODAY)[0].data.steps).toBe(8000);
  await expect(chip(page, '걷기')).toHaveAttribute('data-rec', 'true');
  if (!await steps.count()) await chip(page, '걷기').click();
  await expect(steps).toHaveValue('8000');
  expect(f.errors).toEqual([]);
});

import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, REPEAT_TODAY as TODAY, gotoRepeatDetail } from './helpers/repeat-server.mjs';
// HABITFIELD(요청 #4732): ① 시간·메모 칸만 있는 체크도 걸음 수(#4707)처럼 누르면 바로 입력 칸, 저장 = 그날 기록됨, 비우면 풀림. 적을 것이 없으면 빈 채 [저장] 한 번 = 했음만.
// ② 홈의 한 줄 칸은 누른 칩 바로 아래에 열린다(첫·가운데·끝 칩, 줄을 옆으로 넘긴 상태, 화면 밖으로 안 나감, 열린 뒤 안 움직임). 가짜 서버·가짜 이름만. 시계 2026-10-06(화).
const PAST = '2026-10-02', NEXT = '2026-10-03';
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, id) => line(page).locator(`[data-repeat-chip="${id}"]`);
const sheetBox = page => page.locator('#repeatSheet[open], #repeatPanel');
const on = (f, id, day) => f.state.checks.filter(c => c.track_id === id && c.day === day);
const writes = f => f.state.calls.filter(c => c.method !== 'GET');
const TRACKS = [
  T('t', '명상', { fields: { minutes: true } }),
  T('o', '감사 한 줄', { fields: { memo: true }, sort: 1 }),
  T('b', '영어 공부', { fields: { minutes: true, memo: true }, sort: 2 }),
  T('n', '영양제', { sort: 3 }),
];
const CASES = [
  { id: 't', what: '시간만', fill: { minutes: '20' }, row: { minutes: 20, memo: null } },
  { id: 'o', what: '메모만', fill: { memo: '가짜 메모' }, row: { minutes: null, memo: '가짜 메모' } },
  { id: 'b', what: '둘 다', fill: { minutes: '30', memo: '가짜 단원' }, row: { minutes: 30, memo: '가짜 단원' }, back: { minutes: null, memo: '가짜 단원' } }, // 칸마다 떠날 때 저장되므로 되돌리기 = 풀리기 바로 앞 값
];
async function boot(page, width, height, opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, ...opts });
  await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount((opts.tracks || TRACKS).length);
  return { ...srv, errors };
}
async function fillAll(box, values) { for (const [k, v] of Object.entries(values)) await box.locator(`[data-repeat-input="${k}"]`).fill(v); }
async function values(box, want) { for (const [k, v] of Object.entries(want)) await expect(box.locator(`[data-repeat-input="${k}"]`)).toHaveValue(v); }
const blank = o => Object.fromEntries(Object.keys(o).map(k => [k, '']));

for (const [width, height] of [[412, 915], [1280, 900]]) {
  for (const c of CASES) {
    test(`${width}: ${c.what} — 달력 날짜 = 바로 입력 칸, 저장·다른 날짜로 옮기기·지우기·되돌리기, 새로 열어도 유지`, async ({ page }) => {
      const f = await boot(page, width, height);
      const open = async () => { await line(page).locator('[data-repeat-open]').click(); const s = sheetBox(page); await gotoRepeatDetail(s, c.id); return s; };
      let sheet = await open();
      const pick = sheet.locator(`[data-repeat-pick-panel="${c.id}"]`), cell = d => sheet.locator(`[data-repeat-track="${c.id}"][data-repeat-day="${d}"]`);
      await cell(PAST).click();
      await values(pick, blank(c.fill));
      await expect(pick).not.toContainText('했음으로 하기');
      expect(writes(f)).toEqual([]); // 날짜를 누른 것만으로 기록되지 않는다
      await fillAll(pick, c.fill);
      await pick.locator('[data-repeat-save]').click();
      await expect.poll(() => on(f, c.id, PAST)).toMatchObject([c.row]);
      await expect(cell(PAST).locator('b')).toHaveText('✓');
      await expect(pick.locator('[data-repeat-undo]')).toBeHidden(); // 적은 값이 있으면 비워서 푼다(걸음 수와 같음)

      // 적고 [저장] 없이 바로 다른 날짜 = 저장되고 그 누름도 먹는다.
      await cell(NEXT).click();
      await values(pick, blank(c.fill));
      await fillAll(pick, c.fill);
      await cell(PAST).click();
      await values(pick, c.fill);
      await expect.poll(() => on(f, c.id, NEXT)).toMatchObject([c.row]);

      // 새로 열어도 그대로.
      await page.reload();
      await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(TRACKS.length);
      sheet = await open();
      await cell(PAST).click();
      await values(pick, c.fill);

      // 비우고 [저장] = 풀림(그 [저장] 누름이 했음을 다시 넣지 않는다), [되돌리기] = 풀리기 바로 앞 값.
      await fillAll(pick, blank(c.fill));
      await pick.locator('[data-repeat-save]').click();
      await expect.poll(() => on(f, c.id, PAST)).toEqual([]);
      await expect(cell(PAST).locator('b')).toHaveCount(0);
      await page.waitForTimeout(150);
      expect(on(f, c.id, PAST)).toEqual([]);
      await page.getByRole('button', { name: '되돌리기' }).click();
      await expect.poll(() => on(f, c.id, PAST)).toMatchObject([c.back || c.row]);
      await expect(pick.locator('[data-repeat-input]').last()).toHaveValue(Object.values(c.fill).at(-1));
      expect(f.errors).toEqual([]);
    });

    test(`${width}: ${c.what} — 홈 칩 = 바로 입력 칸(누른 것만으로 했음 아님), 빈 채 [저장] 한 번 = 했음만, [했음 풀기], 적으면 값까지`, async ({ page }) => {
      const f = await boot(page, width, height);
      const box = line(page).locator(`[data-repeat-field="${c.id}"]`), save = box.locator('[data-repeat-save]'), undo = box.locator('[data-repeat-undo]');
      await chip(page, c.id).click();
      await expect(box).toBeVisible();
      await expect(chip(page, c.id)).toHaveAttribute('aria-pressed', 'false');
      await chip(page, c.id).click(); // 다시 누르면 닫힘
      await expect(box).toHaveCount(0);
      expect(writes(f)).toEqual([]);

      await chip(page, c.id).click();
      await expect(undo).toBeHidden();
      await save.click();
      await expect.poll(() => on(f, c.id, TODAY)).toMatchObject([{ num: null, minutes: null, memo: null }]);
      await expect(chip(page, c.id)).toHaveAttribute('aria-pressed', 'true');
      await expect(save).toBeDisabled(); await save.click({ force: true }); // SAVE1: 저장되면 꺼짐 — 한 번 더 눌러도 풀리지 않는다
      expect(on(f, c.id, TODAY).length).toBe(1);
      await undo.click();
      await expect.poll(() => on(f, c.id, TODAY)).toEqual([]);
      await expect(chip(page, c.id)).toHaveAttribute('aria-pressed', 'false');
      await expect(undo).toBeHidden();

      await fillAll(box, c.fill);
      await save.click();
      await expect.poll(() => on(f, c.id, TODAY)).toMatchObject([c.row]);
      await page.reload();
      await expect(chip(page, c.id)).toHaveAttribute('aria-pressed', 'true');
      await chip(page, c.id).click();
      await values(box, c.fill);
      await fillAll(box, blank(c.fill));
      await chip(page, c.id).click(); // 비우고 칩으로 닫아도 풀린다
      await expect(box).toHaveCount(0);
      await expect.poll(() => on(f, c.id, TODAY)).toEqual([]);
      expect(f.errors).toEqual([]);
    });
  }

  test(`${width}: 칸 없음 — 홈 칩·달력 날짜 한 번 = 했음, 한 번 더 = 풀림, 입력 칸 없음`, async ({ page }) => {
    const f = await boot(page, width, height);
    await chip(page, 'n').click();
    await expect.poll(() => on(f, 'n', TODAY).length).toBe(1);
    await expect(line(page).locator('[data-repeat-field]')).toHaveCount(0);
    await chip(page, 'n').click();
    await expect.poll(() => on(f, 'n', TODAY).length).toBe(0);
    await line(page).locator('[data-repeat-open]').click();
    const sheet = sheetBox(page);
    await gotoRepeatDetail(sheet, 'n');
    await sheet.locator(`[data-repeat-track="n"][data-hv-paint="${PAST}"]`).click();
    await expect.poll(() => on(f, 'n', PAST).length).toBe(1);
    await expect(sheet.locator('[data-repeat-pick-panel]')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
}

test('412: 비우고 칸 밖을 눌러 풀린 뒤 [저장]을 새로 누르면 했음만 남는다(막히지 않음)', async ({ page }) => {
  const f = await boot(page, 412, 915, { checks: [{ track_id: 't', day: TODAY, minutes: 15 }] });
  await chip(page, 't').click();
  const box = line(page).locator('[data-repeat-field="t"]');
  await box.locator('[data-repeat-input="minutes"]').fill('');
  await line(page).locator('.hrp-head').click();
  await expect.poll(() => on(f, 't', TODAY)).toEqual([]);
  await expect(page.getByText("10/6 '명상' 기록을 삭제했어요.")).toBeVisible();
  await box.locator('[data-repeat-save]').click();
  await expect.poll(() => on(f, 't', TODAY).length).toBe(1);
  expect(f.errors).toEqual([]);
});

test('412: 범위 밖 시간은 저장도 지우기도 하지 않고, 저장이 실패하면 기록 안 됨으로 돌아간다', async ({ page }) => {
  const f = await boot(page, 412, 915, { checks: [{ track_id: 't', day: TODAY, minutes: 15 }] });
  await chip(page, 't').click();
  const min = line(page).locator('[data-repeat-field="t"] [data-repeat-input="minutes"]');
  await min.fill('2000'); await min.press('Enter');
  await expect(page.getByText('0~1,440 사이 숫자로 넣어 주세요.')).toBeVisible();
  expect(on(f, 't', TODAY)[0].minutes).toBe(15);
  await page.route('**/rest/v1/app_repeat_checks**', route => (route.request().method() === 'POST' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"fail"}' }) : route.fallback()));
  await chip(page, 'o').click();
  await line(page).locator('[data-repeat-field="o"] [data-repeat-save]').click();
  await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible();
  await expect(chip(page, 'o')).toHaveAttribute('aria-pressed', 'false');
  expect(f.errors).toEqual([]);
});

// ② 자리: 누른 이름의 가로 가운데가 [입력 칸 … 저장] 범위 안, 칸 전체는 습관 줄 안.
const ROW = [
  T('s', '걷기', { fields: { number_unit: '보' } }), T('r', '달리기', { shape: 'distance', cadence: 'weekly_n', per_week: 3, sort: 1 }), T('t', '명상', { fields: { minutes: true }, sort: 2 }),
  T('m', '식사', { shape: 'meal', cadence: 'log', sort: 3 }), T('b', '영어 공부', { fields: { minutes: true, memo: true }, sort: 4 }), T('o', '감사 한 줄', { fields: { memo: true }, sort: 5 }), T('w', '물 마시기', { fields: { number_unit: '잔' }, sort: 6 }),
];
const place = (page, id) => page.evaluate(id => {
  const R = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
  const host = document.querySelector('#journalRoot [data-journal-repeat]'), c = R(host.querySelector(`[data-repeat-chip="${id}"]`)), line = R(host.querySelector('[data-repeat-chips]')), box = host.querySelector(`[data-repeat-field="${id}"]`);
  const inputs = [...box.querySelectorAll('input')].map(R), save = box.querySelector('[data-repeat-save]'), parts = [...box.querySelectorAll('input,button,span')].map(R);
  // 요청 4890번: 그림만 보이는 칩(host data-icons)은 폭이 좁아 줄 왼쪽 끝 가까이에서는 입력 칸을 가운데에 맞출 수 없다(입력 앞 글자가 왼쪽 끝부터 시작) — 그때는 칩 가운데가 칸 상자 안(boxL~boxR)인지를 본다.
  const bx = R(box);
  // 거리 칸(HV4-3)은 입력 앞에 종류 고르기 셋([달리기 | 수영 | 등산])이 있다: 왼쪽 끝 가까운 이름이면 고르기가 이름 바로 아래에 온다 — 같은 이유로 칸 상자 안인지를 본다.
  return { icons: host.hasAttribute('data-icons') || !!box.querySelector('[data-ex-sport]'), boxL: bx.l, boxR: bx.r, mid: (Math.max(c.l, line.l) + Math.min(c.r, line.r)) / 2, chipB: c.b, l: inputs[0].l, r: save ? R(save).r : inputs.at(-1).r, t: inputs[0].t, minL: Math.min(...parts.map(p => p.l)), maxR: Math.max(...parts.map(p => p.r)), host: R(host), first: inputs[0],
    oneRow: new Set(inputs.concat(save ? [R(save)] : []).map(p => Math.round((p.t + p.b) / 2 / 6))).size === 1 };
}, id);
for (const [width, height] of [[344, 882], [412, 915], [884, 1104], [1280, 900]]) {
  test(`${width}: 한 줄 칸은 누른 이름 바로 아래 — 첫·가운데·끝, 줄을 넘긴 상태, 화면 밖 안 나감, 저장 뒤에도 그 자리`, async ({ page }) => {
    const f = await boot(page, width, height, { tracks: ROW });
    for (const id of ['s', 'r', 't', 'b', 'o', 'w']) {
      await chip(page, id).click(); // 화면 밖 칩은 줄이 옆으로 넘어간 뒤 눌린다
      await expect(line(page).locator(`[data-repeat-field="${id}"]`)).toBeVisible();
      const p = await place(page, id);
      expect(p.mid, `${id} 이름 가운데 ≥ 칸 왼쪽`).toBeGreaterThanOrEqual((p.icons ? p.boxL : p.l) - 1);
      expect(p.mid, `${id} 이름 가운데 ≤ 칸 오른쪽`).toBeLessThanOrEqual((p.icons ? p.boxR : p.r) + 1);
      expect(p.t - p.chipB, `${id} 이름 바로 아래`).toBeLessThan(16);
      expect(p.minL, `${id} 왼쪽 안`).toBeGreaterThanOrEqual(p.host.l - 1);
      expect(p.maxR, `${id} 오른쪽 안`).toBeLessThanOrEqual(p.host.r + 1);
      if (width >= 412 && id !== 'r') expect(p.oneRow, `${id} 입력과 [저장]이 한 줄`).toBe(true);
      if (id === 'r') continue;
      await line(page).locator(`[data-repeat-field="${id}"] input`).first().fill('7');
      await line(page).locator(`[data-repeat-field="${id}"] [data-repeat-save]`).click();
      await expect.poll(() => on(f, id, TODAY).length).toBe(1);
      expect((await place(page, id)).first, `${id} 저장 뒤 자리 그대로`).toEqual(p.first);
      await expect(line(page).locator(`[data-repeat-field="${id}"]`)).not.toContainText(ROW.find(t => t.id === id).name); // 이름은 바로 위 칩에 있다
    }
    // 식사처럼 여러 줄인 칸은 전체 폭 그대로.
    await chip(page, 'm').click();
    const w = await line(page).locator('[data-repeat-field="m"]').evaluate(el => ({ w: el.clientWidth, all: el.parentElement.querySelector('[data-repeat-line]').clientWidth, pad: getComputedStyle(el).paddingLeft }));
    expect(w.w).toBe(w.all); expect(w.pad).toBe('0px');
    expect(f.errors).toEqual([]);
  });
}

test('지난 날 칸도 그 이름 아래 — 날짜 글자는 남고, 폴드를 펼치면 자리를 다시 잡는다', async ({ page }) => {
  const f = await boot(page, 412, 915, { tracks: ROW });
  await page.locator('#journalRoot [data-journal-date="2026-10-05"]').click();
  await chip(page, 't').click();
  const box = line(page).locator('[data-repeat-field="t"]');
  await expect(box).toContainText('10월 5일');
  await expect(box).toHaveAttribute('aria-label', '명상 10월 5일');
  for (const width of [412, 884]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(async () => { const p = await place(page, 't'); return p.mid >= p.l - 1 && p.mid <= p.r + 1 && p.maxR <= p.host.r + 1; }).toBe(true);
  }
  expect(f.errors).toEqual([]);
});

test('1280: 창은 그대로인데 칸 폭만 바뀌어도 입력 칸이 이름 바로 아래로 따라온다', async ({ page }) => {
  const f = await boot(page, 1280, 900, { tracks: ROW });
  const host = page.locator('#journalRoot [data-journal-repeat]');
  await host.evaluate(el => { el.style.maxWidth = '360px'; });
  await chip(page, 'w').click();
  await expect(line(page).locator('[data-repeat-field="w"]')).toBeVisible();
  await host.evaluate(el => { el.style.maxWidth = ''; });
  await expect.poll(async () => { const p = await place(page, 'w'); return p.mid >= p.l - 1 && p.mid <= p.r + 1; }).toBe(true);
  expect(f.errors).toEqual([]);
});

test('1280: 칸 폭이 소수여도 오른쪽 끝 이름의 입력과 [저장]이 한 줄이고 이름 바로 아래', async ({ page }) => {
  const f = await boot(page, 1280, 900, { tracks: ROW });
  const host = page.locator('#journalRoot [data-journal-repeat]');
  for (const [box, save] of [[480.5, 40], [480.6, 40.2], [480.7, 40.4], [480.8, 40.6], [480.9, 40.8], [480.5, 40.9], [480.6, 40.7]]) {
    await page.evaluate(([box, save]) => {
      let st = document.querySelector('#zzFrac'); if (!st) { st = document.createElement('style'); st.id = 'zzFrac'; document.head.append(st); }
      st.textContent = `#journalRoot [data-journal-repeat]{max-width:${box}px!important} #journalRoot [data-repeat-field] [data-repeat-save]{box-sizing:border-box!important;width:${save}px!important;min-width:0!important}`;
    }, [box, save]);
    await chip(page, 'w').click(); await expect(host.locator('[data-repeat-field="w"]')).toBeVisible();
    const p = await place(page, 'w');
    expect(p.oneRow, `${box}·${save} 한 줄`).toBe(true); expect(p.mid, `${box}·${save} 이름 아래`).toBeLessThanOrEqual(p.r + 1);
    await chip(page, 'w').click(); await expect(host.locator('[data-repeat-field="w"]')).toHaveCount(0);
  }
  expect(f.errors).toEqual([]);
});

// HOME-오늘한장: '그날 일정' 칸을 다시 그려도(일정·할 일 값이 늦게 와서) 습관 줄은 떼었다 붙이지 않는다 — 떼면 넘친 칩 줄의 옆 밀림이 0으로 돌아가
// 입력 칸만 예전 자리에 남는다(CI 글꼴처럼 칩 줄이 많이 넘칠 때 1280 끝 칩에서 칸이 이름 왼쪽에 남던 원인).
// 요청 4890번: 그림만으로 줄에 들어가는 폭(300)에서는 밀 일이 없어 200으로 줄여, 그림만으로도 넘쳐 옛 좌우 밀기가 남는 경우를 지킨다.
test('1280: 일정 칸을 다시 그려도 습관 줄 밀림·입력 칸 자리 그대로', async ({ page }) => {
  const f = await boot(page, 1280, 900, { tracks: ROW });
  const host = page.locator('#journalRoot [data-journal-repeat]');
  await host.evaluate(el => { el.style.maxWidth = '200px'; });
  await chip(page, 'w').click();
  await expect(line(page).locator('[data-repeat-field="w"]')).toBeVisible();
  const before = await line(page).locator('[data-repeat-chips]').evaluate(el => el.scrollLeft);
  expect(before).toBeGreaterThan(0);
  const same = await host.evaluate(el => { window.__repeatHost = el; return true; });
  expect(same).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('kptu:calendar-changed')));
  await page.waitForLoadState('networkidle');
  expect(await host.evaluate(el => el === window.__repeatHost && el.isConnected)).toBe(true);
  expect(await line(page).locator('[data-repeat-chips]').evaluate(el => el.scrollLeft)).toBe(before);
  const p = await place(page, 'w');
  expect(p.mid).toBeGreaterThanOrEqual(p.l - 1); expect(p.mid).toBeLessThanOrEqual(p.r + 1);
  expect(f.errors).toEqual([]);
});

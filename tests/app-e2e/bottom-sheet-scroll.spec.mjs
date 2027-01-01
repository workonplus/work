import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { fingerScroll } from './helpers/finger-scroll.mjs';
// NPSHEET-1(요청 #4327, 설계 docs/design/note-props-sheet.md 4·9절 S1~S3): 공용 아래 판(bottom-sheet.js) — 판 안은 손가락 세로 밀기 = 스크롤,
// 아래로 밀어 닫기는 넘치는 판에서는 손잡이에서만, 안 넘치는 짧은 판은 판 어디서든(STAB-흔들림 3654), 뒤로가기는 판만 닫는다.
// 쓰는 화면 5곳(노트 속성 칸·꾸준히·의견·기한 바꾸기·말로 쓰기)이 모두 같은 공용 부품이라, 여기서는 그 부품을 가짜 내용(긴 목록·짧은 목록)으로 직접 연다.
// 각 화면 판은 home-repeat-day-pick(⑤ 꾸준히 손가락 스크롤)·task-due-pick·feedback 시험이 같은 공용 판에서 계속 본다.
// 표준 동작 ID: 아래 판 — 안은 손가락 스크롤, 밀어 닫기는 손잡이(짧은 판은 판 전체).
const WIDTHS = [412, 884];
const rows = n => Array.from({ length: n }, (_, i) => `<button type="button" class="row-act" data-r="${i}" style="display:block;width:100%;height:44px">가상 줄 ${i}</button>`).join('');
async function openFake(page, n, id = 'npTestSheet') {
  await page.evaluate(async ({ n, id, html }) => {
    const m = await import('/app/bottom-sheet.js');
    window.__sheetClosed = 0;
    m.openBottomSheet({ id, label: '시험 판', html, onClose: () => { window.__sheetClosed++; } });
  }, { n, id, html: rows(n) });
  const sheet = page.locator('#' + id);
  await expect(sheet).toBeVisible();
  await sheet.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  return sheet;
}
const metrics = sheet => sheet.evaluate(el => ({ top: el.scrollTop, max: el.scrollHeight - el.clientHeight, scroll: el.classList.contains('is-scroll') }));
async function drag(page, x, y, dy) { // 마우스 대신 실제 손가락 이벤트로 아래로 끌기
  const cdp = await page.context().newCDPSession(page);
  const tp = py => [{ x: Math.round(x), y: Math.round(py), id: 0 }];
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(y) });
    for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(y + dy * i / 12) }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}

for (const width of WIDTHS) {
  test(`${width}: 넘치는 판 — 안을 손가락으로 밀면 스크롤되고 닫히지 않는다(S1)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await openHome(page);
    const sheet = await openFake(page, 20);
    const before = await metrics(sheet);
    expect(before.max, '판보다 내용이 길다').toBeGreaterThan(100);
    expect(before.scroll).toBe(true);
    const box = await sheet.boundingBox();
    for (let i = 0; i < 3; i++) await fingerScroll(page, { x: box.x + box.width / 2, y: box.y + box.height * 0.7, dy: box.height * 0.5 });
    const after = await metrics(sheet);
    expect(after.top, '손가락으로 밀면 판 안이 움직인다').toBeGreaterThan(50);
    await expect(sheet).toBeVisible(); // 스크롤 중에는 닫히지 않음
    expect(await page.evaluate(() => window.__sheetClosed)).toBe(0);
    expect(errors).toEqual([]);
  });

  test(`${width}: 넘치는 판 — 손잡이를 아래로 밀면 닫히고, 판 안 내용을 아래로 끌면 닫히지 않는다(S3)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await openHome(page);
    let sheet = await openFake(page, 20);
    let box = await sheet.boundingBox();
    // 판 안(스크롤을 맨 아래로 내려 둔 뒤) 위로 끌기 = 스크롤 되돌림만, 닫힘 없음
    await sheet.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await drag(page, box.x + box.width / 2, box.y + 120, 140);
    await expect(sheet).toBeVisible();
    expect(await page.evaluate(() => window.__sheetClosed)).toBe(0);
    expect((await metrics(sheet)).top, '내용을 끌면 스크롤이 움직임').toBeLessThan((await metrics(sheet)).max);
    // 손잡이에서 아래로 80px
    await sheet.evaluate(el => { el.scrollTop = 0; });
    const h = await sheet.locator('.bottom-sheet-handle').boundingBox();
    expect(h.height, '손잡이 누르는 칸이 넓다').toBeGreaterThanOrEqual(18);
    await drag(page, h.x + h.width / 2, h.y + h.height / 2, 90);
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => window.__sheetClosed)).toBe(1);
  });

  test(`${width}: 짧은 판 — 판 안 여백에서 밀어도 닫힌다(STAB-흔들림 3654 유지, S3)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await openHome(page);
    const sheet = await openFake(page, 2);
    expect((await metrics(sheet)).scroll).toBe(false);
    const box = await sheet.boundingBox();
    await drag(page, box.x + box.width / 2, box.y + box.height / 2, 120);
    await expect(sheet).toHaveCount(0);
  });

  test(`${width}: 뒤로가기는 판만 닫고 화면은 그대로`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await openHome(page);
    const url = page.url();
    const sheet = await openFake(page, 20);
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => window.__sheetClosed)).toBe(1);
  });
}

// BS5(SHEETPULL, 사용자 결정 2026-12-15 08:12): 넘치는 판도 안쪽 스크롤이 맨 위일 때 아래로 당기면 판이 따라 내려가고, 놓으면 닫힌다.
// ① 맨 위에서 새로 손대 아래로 당김 ② 한 번 손댄 채 위로 스크롤해 맨 위에 닿은 뒤 계속 당김. 맨 위가 아니면 스크롤만, 가로 밀기는 판을 움직이지 않는다.
async function pull(page, x, y, dy, dx = 0, steps = 16) { // 손가락을 아래(dy>0)·옆(dx)으로 천천히 끌었다 뗀다
  const cdp = await page.context().newCDPSession(page);
  const tp = (px, py) => [{ x: Math.round(px), y: Math.round(py), id: 0 }];
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(x, y) });
    for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(x + dx * i / steps, y + dy * i / steps) }); await page.waitForTimeout(16); }
    await page.waitForTimeout(60);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}
for (const width of WIDTHS) {
  test(`${width}: 넘치는 판 — 맨 위에서 판 안을 아래로 당기면 판이 내려가 닫힌다(BS5 ①)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await openHome(page);
    const sheet = await openFake(page, 20);
    expect((await metrics(sheet)).scroll).toBe(true);
    const box = await sheet.boundingBox();
    // 조금만 당기면 제자리로 돌아간다
    await pull(page, box.x + box.width / 2, box.y + box.height * 0.4, 30);
    await expect(sheet).toBeVisible();
    expect(await sheet.evaluate(el => el.style.transform)).toBe('');
    // 충분히 당기면 닫힌다
    await pull(page, box.x + box.width / 2, box.y + box.height * 0.4, 140);
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => window.__sheetClosed)).toBe(1);
  });

  test(`${width}: 넘치는 판 — 한 번 손댄 채 위로 스크롤해 맨 위에 닿고 계속 당기면 판이 내려가 닫힌다(BS5 ②)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await openHome(page);
    const sheet = await openFake(page, 20);
    await sheet.evaluate(el => { el.scrollTop = 60; });
    const box = await sheet.boundingBox();
    await pull(page, box.x + box.width / 2, box.y + 100, 260, 0, 26);
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => window.__sheetClosed)).toBe(1);
  });

  test(`${width}: 넘치는 판 — 중간에서 아래로 당기면 스크롤만 되고 판은 그대로(BS5)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await openHome(page);
    const sheet = await openFake(page, 30);
    const max = (await metrics(sheet)).max;
    await sheet.evaluate(el => { el.scrollTop = el.scrollHeight; });
    const box = await sheet.boundingBox();
    await pull(page, box.x + box.width / 2, box.y + 100, 120);
    await expect(sheet).toBeVisible();
    const after = await metrics(sheet);
    expect(after.top, '스크롤이 위로 움직였다').toBeLessThan(max - 40);
    expect(after.top, '맨 위까지는 안 감').toBeGreaterThan(0);
    expect(await sheet.evaluate(el => el.style.transform)).toBe('');
    expect(await page.evaluate(() => window.__sheetClosed)).toBe(0);
  });

  test(`${width}: 넘치는 판 — 맨 위에서 옆으로 밀면 판은 내려가지 않는다(BS5 방향 판정)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await openHome(page);
    const sheet = await openFake(page, 20);
    const box = await sheet.boundingBox();
    await pull(page, box.x + box.width * 0.8, box.y + box.height * 0.4, 30, -200);
    await expect(sheet).toBeVisible();
    expect(await page.evaluate(() => window.__sheetClosed)).toBe(0);
  });
}

// 요청 #4696 검증(2026-12-25): 공용 머리 줄(.bottom-sheet-head)은 판 위 여백까지 가린다 — 붙은 머리 줄 위 틈으로 지나가는 글이 비치지 않는다(칠해진 점을 센다).
for (const width of WIDTHS) {
  test(`${width}: 넘긴 판의 머리 줄 위 틈으로 지나가는 내용이 비치지 않는다(BS6)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await openHome(page);
    await page.evaluate(async () => {
      const m = await import('/app/bottom-sheet.js');
      m.openBottomSheet({ id: 'npHeadSheet', label: '시험 판', html: '<div class="bottom-sheet-head"><b>가상 머리</b></div><div style="height:2000px;background:rgb(255,0,255)"></div>' });
    });
    const sheet = page.locator('#npHeadSheet');
    await sheet.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    await sheet.evaluate(el => { el.scrollTop = 400; });
    const box = await sheet.boundingBox(), head = await sheet.locator('.bottom-sheet-head').boundingBox();
    const clip = { x: Math.round(box.x + box.width / 2 - 40), y: Math.ceil(box.y), width: 80, height: Math.floor(head.y + head.height - box.y) };
    const png = (await page.screenshot({ clip })).toString('base64');
    const seen = await page.evaluate(async b64 => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 80 && d[i + 2] > 200) n++;
      return n;
    }, png);
    expect(seen, '머리 줄 아래 끝까지 비친 점 수').toBe(0);
  });
}

test('412: 하단바가 보이면 그 위에서, 큰 창이 하단바를 덮고 있으면 화면 아래 끝에 붙는다(BS7)', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 600 });
  await openHome(page);
  const bar = await page.locator('.mobile-tabs').boundingBox();
  let sheet = await openFake(page, 20), box = await sheet.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y + .5);
  await page.goBack(); await expect(sheet).toHaveCount(0);
  await page.evaluate(() => { const w = document.createElement('div'); w.className = 'modal'; w.id = 'npCover'; document.querySelector('#appView').append(w); });
  for (const n of [20, 2]) {
    sheet = await openFake(page, n); box = await sheet.boundingBox();
    expect(Math.abs(box.y + box.height - 600), `${n}줄 판의 아래 끝`).toBeLessThan(.5);
    expect(box.y).toBeGreaterThanOrEqual(15);
    await page.goBack(); await expect(sheet).toHaveCount(0);
  }
  await page.evaluate(() => document.querySelector('#npCover').remove());
  sheet = await openFake(page, 20); box = await sheet.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y + .5);
});

// 판을 연 채 새로고침하면 판은 사라지는데 판의 기록 칸이 남아, 그 뒤 뒤로가기 한 번이 아무 일 없이 지나갔다.
// 판 위에 메뉴까지 펴 두었던 때(칸 둘)도 같다. 판에서 다른 주소로 옮긴 칸은 그 화면 그대로 두고 판 표시만 뺀다.
const place = page => page.evaluate(() => ({ view: window.KPTURouter?.current, at: navigation.currentEntry.index, sheet: !!history.state?.kptuBottomSheet }));
for (const width of WIDTHS) for (const menu of [false, true]) {
  test(`${width}: 판${menu ? '과 그 위 메뉴를' : '을'} 연 채 새로고침해도 뒤로가기 한 번 = 앞 화면`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await openHome(page);
    await page.evaluate(() => window.KPTURouter.go('calendar', { source: 'delegated' }));
    await expect.poll(async () => (await place(page)).view).toBe('calendar');
    await expect.poll(() => page.url()).toContain('view=calendar');
    const was = await place(page);
    await openFake(page, 20);
    if (menu) await page.evaluate(() => history.pushState({ ...history.state, kptuTestMenu: 1 }, '', location.href));
    expect((await place(page)).at).toBe(was.at + (menu ? 2 : 1));
    await page.reload();
    await expect.poll(() => place(page)).toEqual({ ...was, sheet: false });
    await expect(page.locator('#calendarView')).toBeVisible();
    await page.goBack();
    await expect.poll(async () => (await place(page)).view).toBe('home');
    expect((await place(page)).at).toBe(was.at - 1);
  });
}
test('412: 판에서 옮겨 간 다른 화면의 칸은 새로고침해도 그 화면 그대로(판 표시만 뺌)', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 600 });
  await openHome(page);
  await openFake(page, 20);
  await page.evaluate(() => window.KPTURouter.go('calendar', { source: 'delegated' }));
  await expect.poll(() => page.url()).toContain('view=calendar');
  const was = await place(page);
  await page.reload();
  await expect.poll(() => place(page)).toEqual({ view: 'calendar', at: was.at, sheet: false });
  await expect(page.locator('#calendarView')).toBeVisible();
});

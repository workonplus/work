import { expect } from '@playwright/test';
// 옷장 펼친 코디(요청 #4756) 시험 도우미: 겹치고 기울어진 그림에서 그 옷이 실제로 보이는 자리 찾기, 손가락 하나·둘.
// 자리는 화면에 그려진 값(요소의 위치·기울기·그림 알파)에서만 잰다.
export const spotOf = (flat, id) => flat.evaluate((el, id) => {
  const laid = el.querySelector('.lo-laid'); if (!laid) { const g = el.querySelector(`[data-lo-g="${id}"]`), r = g.getBoundingClientRect(), b = g.loBox; return { x: r.x + (b.x + b.w / 2) * r.width, y: r.y + (b.y + b.h / 2) * r.height }; }
  const f = laid.getBoundingClientRect(), all = [...laid.children].map(g => { const s = getComputedStyle(g), [ox, oy] = s.transformOrigin.split(' ').map(parseFloat), m = new DOMMatrix(s.transform).inverse(); return { id: g.dataset.loG, left: g.offsetLeft, top: g.offsetTop, w: g.offsetWidth, h: g.offsetHeight, ox, oy, m, b: g.loBox, p: g.loPic }; }).reverse();
  const at = (x, y) => all.find(g => { const q = new DOMPoint(x - g.left - g.ox, y - g.top - g.oy).matrixTransform(g.m), u = (q.x + g.ox) / g.w, v = (q.y + g.oy) / g.h, b = g.b; return u >= b.x && v >= b.y && u <= b.x + b.w && v <= b.y + b.h && (!g.p || g.p.alpha[Math.floor(v * g.p.rows) * g.p.cols + Math.floor(u * g.p.cols)] > 24); })?.id;
  let best = null; const step = f.width / 50;
  for (let y = step; y < f.height; y += step) for (let x = step; x < f.width; x += step) if (at(x, y) === id) { let n = 0; while (n < 8 && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([i, j]) => at(x + i * step * (n + 1), y + j * step * (n + 1)) === id)) n++; if (!best || n > best.n) best = { x: f.x + x, y: f.y + y, n }; }
  return best;
}, id);
// 옷마다 놓인 자리(그림 칸 가로 = 100): 가운데 x·y, 기울기(도), 옷이 있는 자리의 폭·높이.
export const laidIn = flat => flat.evaluate(el => { const laid = el.querySelector('.lo-laid'), k = 100 / laid.getBoundingClientRect().width; return [...laid.children].map(g => { const b = g.loBox, s = getComputedStyle(g), m = new DOMMatrix(s.transform), [w, h, l, t] = [g.offsetWidth, g.offsetHeight, parseFloat(s.left), parseFloat(s.top)]; return { id: g.dataset.loG, x: (l + (b.x + b.w / 2) * w) * k, y: (t + (b.y + b.h / 2) * h) * k, r: Math.atan2(m.b, m.a) * 180 / Math.PI, w: b.w * w * k, h: b.h * h * k }; }); });
// 손가락 여러 개: put('touchStart', [[x, y], …]).
export async function fingers(page) { const cdp = await page.context().newCDPSession(page); return (type, list = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([x, y], id) => ({ x, y, id })) }); }
// 손가락 톡 n번(누른 시간 30ms, 톡 사이 150ms). 누르고 떼기를 닿은 시각과 함께 한꺼번에 보낸다 — 답을 기다리며 보내면 느린 기계에서 톡이 꾹 누르기가 되거나 두 번 톡이 따로따로가 된다.
export async function tapAt(page, { x, y }, n = 1) {
  const cdp = await page.context().newCDPSession(page), t0 = Date.now() / 1000, send = (type, at, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints, timestamp: at });
  for (let i = 0; i < n; i++) { if (i) await page.waitForTimeout(150); const at = t0 + i * .15; await Promise.all([send('touchStart', at, [{ x, y, id: 0 }]), send('touchEnd', at + .03, [])]); }
  await cdp.detach();
}
// 새로고침한 뒤 앱이 다 켜질 때까지(openQuickBox와 같은 신호). page.reload()는 앱 파일을 받기 전에 끝나, 켜지는 시간까지 그림 확인의 제한 시간에 들어갔다(느린 기계에서 켜지는 데만 2~3초).
export async function reload(page) { await page.reload(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 }); }
// 그림은 화면 가까이 올 때 받는다: 칸마다 한 번씩 보이게 굴려 다 그려지길 기다리고, 보던 벌과 스크롤로 돌아온다.
export async function seeAll(box) {
  const page = box.page(), y = await page.evaluate(() => scrollY), at = await box.locator('[data-lo-look].is-on').evaluateAll(els => els.map(e => e.dataset.loLook)[0]);
  for (const f of await box.locator('.lo-flat').all()) { if (await f.getAttribute('data-state') !== 'ready') await f.evaluate(el => { const r = el.getBoundingClientRect(); if (r.left >= innerWidth || r.right <= 0 || r.top >= innerHeight || r.bottom <= 0) el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' }); }); await expect(f).toHaveAttribute('data-state', 'ready'); }
  if (at === undefined) return;
  const home = box.locator(`[data-lo-look="${at}"]`); await home.evaluate(el => el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' })); // 표시(is-on)는 굴린 알림이 온 뒤에 바뀐다 — 표시를 보고 건너뛰지 않는다
  await expect(home).toHaveClass(/is-on/); await page.evaluate(top => scrollTo(0, top), y);
}
// 코디 그림 전체 화면(app/life-wardrobe-full.js): 그림 틀을 눌러 열고, ✕로 닫는다. 여는 누름의 둘째 톡을 버리는 동안(DOUBLE_TAP_MS)은 기다린다.
export const full = page => page.locator('[data-lo-full]'), bigPic = page => full(page).locator('.lo-flat');
export async function enlarge(page, area) { await expect(area.locator('.lo-flat')).toHaveAttribute('data-state', 'ready'); await area.click(); await expect(bigPic(page)).toHaveAttribute('data-state', 'ready'); await page.waitForTimeout(350); }
export async function shrink(page) { await full(page).getByRole('button', { name: '닫기', exact: true }).click(); await expect(full(page)).toHaveCount(0); await page.waitForTimeout(100); }

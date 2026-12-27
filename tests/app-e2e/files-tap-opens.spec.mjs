import { test, expect } from '@playwright/test';
import { start, openFiles, treeGo } from './helpers/files-server.mjs';
// S73-121 FILES-누르면열기(사용자 11/30 "파일 메뉴에서 파일 클릭시 뜨는 메뉴 못생김" → "난 옆에 ...도 있으니 아예 저런게 안떴으면 함"):
// - 폰에서 파일 줄(나무 줄·목록 줄)을 누르면 정보·큰 단추 두 줄이 든 상세 창 없이 바로 [열기](예전 창 [열기]와 같은 openCloud — 클라우드 보기 주소를 새 창으로).
// - 예전 창의 동작(받기·공유·업무 자료로 보내기·이름·복사·옮기기·휴지통·별표)은 모두 줄 ⋯ 메뉴에, 정보(위치·크기·바뀐 날)는 메뉴 맨 위 작은 회색 한 줄.
// - ⋯가 없는 목록 줄은 꾹 눌러 고르면 막대 ⋯ 안에 [받기]·[공유].
// - 폴드(마우스) 폭은 한 번 누르기 = 고르기만, 두 번 누르기 = 열기. PC 넓은 폭 오른쪽 정보 칸은 그대로(files-detail-panel.spec.mjs).
// 서버는 흉내(파일·폴더 이름은 모두 가짜).
const root = page => page.locator('#filesRoot');
const tree = page => root(page).locator('[data-fx-tree]');
const prev = page => root(page).locator('[data-fx-prev]');
const menu = page => page.locator('#rowMenu');
const edgeCalls = (server, action) => server.calls.filter(c => c.what === 'edge' && c.action === action);
async function begin(page, context, width) {
  const r = await start(page, width);
  await context.route('https://example.org/**', x => x.fulfill({ status: 200, contentType: 'text/html', body: '<p>가짜</p>' }));
  // 공유 창(navigator.share)이 있는 폰 브라우저 흉내 — 보낸 파일 이름만 화면 메모리에 남긴다.
  await page.addInitScript(() => {
    window.__shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__shared.push(d?.files?.[0]?.name || ''); } });
  });
  await page.reload();
  return r;
}

test('폰 412 나무: 파일 줄 누르기 = 상세 창 없이 바로 열기 · ⋯ 메뉴에 예전 창 동작이 모두, 맨 위 위치·크기·바뀐 날', async ({ page, context }) => {
  test.setTimeout(90000);
  const { errors, server } = await begin(page, context, 412);
  await openFiles(page, 412);
  const od = tree(page).locator('[data-fx-box="od"]');
  await od.locator('[data-fx-fold="od:OD!1"] .ft-main').click();
  const file = od.locator('[data-ft-parent="od:OD!1"]').filter({ hasText: '가짜 안내문.pdf' });
  await expect(file).toBeVisible();
  // ① 누르기 = 새 창으로 열기(open-url). 상세 창은 뜨지 않는다.
  const popup = context.waitForEvent('page');
  await file.locator('[data-fx-tfile]').click();
  await expect.poll(async () => (await popup).url()).toBe('https://example.org/fake-open');
  expect(edgeCalls(server, 'open-url').at(-1).body).toEqual({ action: 'open-url', source: 'od', id: 'OD!11' });
  await expect(prev(page)).toBeHidden();
  await expect(root(page)).not.toHaveAttribute('data-fx-preview', /.*/);
  await expect(root(page).locator('.fx-pv-acts, .fx-pv-meta')).toHaveCount(0);
  await expect(tree(page)).toBeVisible();
  // ② ⋯ 메뉴: 맨 위 회색 한 줄(위치 · 크기 · 바뀐 날) + 예전 창 동작 모두.
  await file.locator('[data-fx-tmenu]').click();
  await expect(menu(page)).toBeVisible();
  const info = menu(page).locator('.row-menu-info');
  await expect(info).toHaveText(/^원드라이브 › 가짜 문서함 · \S+ · \d{4}-\d\d-\d\d \d\d:\d\d$/);
  expect(await info.evaluate(el => el === el.parentElement.firstElementChild)).toBe(true);
  expect(await info.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeLessThanOrEqual(12);
  const names = await menu(page).locator('button').allTextContents();
  for (const n of ['열기', '다운로드', '공유', '업무 자료로 보내기', '이름 바꾸기', '복사', '폴더로 옮기기…', '별표', '삭제']) expect(names, n).toContain(n);
  // 상세 창이 없으니 [열기]가 곧 새 창 — [새 창에서 열기]를 되풀이하지 않는다.
  expect(names).not.toContain('새 창에서 열기');
  // ③ ⋯ [열기]도 누르기와 같은 길(새 창).
  const popup2 = context.waitForEvent('page');
  await menu(page).getByRole('button', { name: '열기', exact: true }).click();
  await expect.poll(async () => (await popup2).url()).toBe('https://example.org/fake-open');
  await expect(prev(page)).toBeHidden();
  // ④ ⋯ [공유] = 공유 창에 그 파일, [받기] = 내려받기.
  await file.locator('[data-fx-tmenu]').click();
  await menu(page).getByRole('button', { name: '공유', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__shared)).toEqual(['가짜 안내문.pdf']);
  const dl = page.waitForEvent('download');
  await file.locator('[data-fx-tmenu]').click();
  await menu(page).getByRole('button', { name: '다운로드', exact: true }).click();
  expect((await dl).url()).toMatch(/^blob:/);
  expect(edgeCalls(server, 'media-url').some(c => c.body.id === 'OD!11')).toBe(true);
  // ⑤ 폴더 줄 누르기는 그대로(그 자리 펼치기·접기) — 열기를 부르지 않는다.
  const opens = edgeCalls(server, 'open-url').length;
  await od.locator('[data-fx-fold="od:OD!1"] .ft-main').click();
  await expect(file).toBeHidden();
  expect(edgeCalls(server, 'open-url').length).toBe(opens);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('폰 412 목록 줄: 누르기 = 바로 열기 · 꾹 눌러 고르면 막대 ⋯ 안에 [받기][공유]', async ({ page, context }) => {
  test.setTimeout(90000);
  const { errors, server } = await begin(page, context, 412);
  await openFiles(page, 412);
  await treeGo(page, 'od', 'OD!1');
  const file = root(page).locator('[data-fx-row="od:OD!11"]');
  await expect(file).toBeVisible();
  const popup = context.waitForEvent('page');
  await file.click();
  await expect.poll(async () => (await popup).url()).toBe('https://example.org/fake-open');
  expect(edgeCalls(server, 'open-url').at(-1).body).toEqual({ action: 'open-url', source: 'od', id: 'OD!11' });
  await expect(prev(page)).toBeHidden();
  // 고르기(마우스 우클릭 = 손가락 꾹 누르기와 같은 고르기 길이 아닌 화면도 있어 Ctrl+누르기로 고른다).
  await file.click({ modifiers: ['Control'] });
  const bar = root(page).locator('[data-fx-bar]');
  await expect(bar).toBeVisible();
  await bar.locator('.kptu-sb-more').click();
  await expect(menu(page).getByRole('button', { name: '다운로드', exact: true })).toBeVisible();
  await menu(page).getByRole('button', { name: '공유', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__shared)).toEqual(['가짜 안내문.pdf']);
  expect(errors).toEqual([]);
});

test('폴드 884(마우스): 한 번 누르기 = 고르기만(상세 창 없음), 두 번 누르기 = 열기', async ({ page, context }) => {
  test.setTimeout(90000);
  const { errors, server } = await begin(page, context, 884);
  await openFiles(page, 884);
  await treeGo(page, 'od', 'OD!1');
  const file = root(page).locator('[data-fx-list] [data-fx-row="od:OD!11"]');
  await file.click();
  await expect(file).toHaveAttribute('aria-selected', 'true');
  await expect(prev(page)).toBeHidden();
  expect(edgeCalls(server, 'open-url')).toHaveLength(0);
  const popup = context.waitForEvent('page');
  await file.dblclick();
  await expect.poll(async () => (await popup).url()).toBe('https://example.org/fake-open');
  await expect.poll(() => edgeCalls(server, 'open-url').length).toBe(1);
  await expect(prev(page)).toBeHidden();
  expect(errors).toEqual([]);
});

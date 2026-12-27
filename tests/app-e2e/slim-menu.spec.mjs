import { test, expect } from '@playwright/test';
import { openHome, OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';
import { asUser } from './helpers/session-login.mjs';
import { baseState, mockApp, signIn } from './helpers/filter-chip-fixture.mjs';
import { appOrigin } from './helpers/test-origin.mjs';

// 이용자 기능 줄이기(이슈 5071, docs/design/slim-users.md 2-3·3-4절): 전체 기능(full_app)이 아닌 계정에는 드라이브·사진·돌아보기·한글 편집·AI가 없고
// 업무 자료는 보기 전용이다. 운영자 계정은 그대로다. 화면 판정은 편의일 뿐이고 막는 것은 서버다(이 시험은 가짜 서버, 이름·자료는 지어낸 값).
const SIZES = [['PC 1280', { width: 1280, height: 900 }], ['폰 412', { width: 412, height: 915 }]];
const EVENING = '2026-10-05T10:00:00Z'; // 월요일 저녁 7시: 돌아보기 한 줄·기록 제안·저녁 초안이 모두 뜰 수 있는 때
const GONE = '[data-view="files"],[data-goto="files"],[data-view="photos"],[data-goto="photos"],[data-view="review"],[data-goto="review"]';
const AI = /\/functions\/v1\/(ai-assist|plant-info|meeting-ai-)|"brief-start"|action=join_start/;

function watch(page) {
  const seen = { errors: [], ai: [], modules: [], writes: [] };
  page.on('pageerror', e => seen.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) seen.errors.push(m.text()); });
  page.on('request', r => {
    const url = r.url();
    if (AI.test(url + (r.postData() || ''))) seen.ai.push(url);
    if (/\/app\/(files|photos|review-report|hwp-lab)\.js/.test(url)) seen.modules.push(url);
    if (r.method() !== 'GET' && /app_documents|app_library_folder|library-files|document-actions|workspace-drive|cloud-files/.test(url) && !/document-text/.test(r.postData() || '')) seen.writes.push(`${r.method()} ${url} ${(r.postData() || '').slice(0, 80)}`);
  });
  return seen;
}
const current = page => page.evaluate(() => window.KPTURouter?.current);
// 메뉴 뼈대(PC 왼쪽 메뉴·폰 하단바·일정 전환 단추)와 업무 자료 머리 단추 — 운영자 화면이 한 글자도 달라지지 않는지 견준다.
// 홈 칸의 '잊지 말기 n' 이름표(home-asks.js)는 숫자를 받은 뒤에 붙는다 — 두 화면을 같은 때(붙은 뒤)에 견준다.
const shell = async page => {
  await page.waitForFunction(() => document.querySelector('#appView > .mobile-tabs > button[data-view="home"]')?.hasAttribute('data-home-name'));
  return shellHtml(page);
};
const shellHtml = page => page.evaluate(() => [...document.querySelectorAll('#appView .app-nav, #appView .mobile-tabs, #appView [data-menu-sub-tabs], #libraryView .lu-head-actions')]
  .map(el => el.outerHTML.replace(/ (aria-(current|pressed|selected|expanded)|style|tabindex)="[^"]*"/g, '').replace(/ class="[^"]*"/g, '')).join('\n'));

for (const [name, viewport] of SIZES) {
  test(`이용자 ${name}: 홈·메뉴에 드라이브·사진·돌아보기·AI가 없고 AI 요청 0번·오류 0개`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const seen = watch(page);
    asUser(page);
    await openHome(page, { features: [], now: EVENING });
    await expect(page.locator(GONE)).toHaveCount(0);
    await expect(page.locator('[data-journal-photos],[data-home-review],[data-journal-suggests] li,[data-journal-reads] li')).toHaveCount(0);
    await expect(page.locator('#newDocumentBtn,#libraryTopMenuBtn')).toHaveCount(0);
    await expect(page.locator('[data-view="library"]').first()).toBeAttached();
    await page.waitForTimeout(3500); // 홈에 2초 머문 뒤 묻던 AI(읽을 글·기록 제안)와 2.5초 뒤 합치기 묻기까지
    expect(seen.ai).toEqual([]);
    expect(seen.modules).toEqual([]);
    expect(seen.errors).toEqual([]);
    // 빠뜨린 화면이 있어도 공용 요청 길에서 멈춘다(보내지 않고 조용한 거절).
    const code = await page.evaluate(() => window.KPTURuntime.api('/functions/v1/ai-assist', { method: 'POST', body: { kind: 'x' } }).then(() => 'sent', e => e.code));
    expect(code).toBe('ai_off');
    expect(seen.ai).toEqual([]);
  });
}

test('이용자: 메뉴를 스스로 고쳐 둔 저장값(옛 사진·자료실 칸)이 있어도 [파일]은 업무 자료를 연다', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  const seen = watch(page);
  asUser(page);
  await openHome(page, { features: [], menuLayout: { bar: ['home', 'photos', 'note'], rest: ['library', 'calendar', 'bottom', 'team'] } });
  const tab = page.locator('.mobile-tabs [data-menu-id="files"]');
  await expect(tab).toHaveCount(1);
  await expect(tab).toHaveAttribute('data-view', 'library');
  await expect(page.locator(GONE)).toHaveCount(0);
  expect(seen.errors).toEqual([]);
});

for (const view of ['files', 'photos', 'review', 'hwp']) {
  test(`이용자: 주소 ?view=${view}로 들어오면 홈이고 화면 프로그램을 받지 않는다`, async ({ page }) => {
    const seen = watch(page);
    asUser(page);
    await openHome(page, { query: `?view=${view}`, features: [] });
    await expect.poll(() => current(page)).toBe('home');
    expect(new URL(page.url()).searchParams.get('view')).not.toBe(view);
    await page.evaluate(v => window.KPTURouter.go(v), view);
    await page.waitForTimeout(300);
    expect(await current(page)).toBe('home');
    expect(seen.modules).toEqual([]);
    expect(seen.errors).toEqual([]);
  });
}

const libraryState = () => {
  const state = baseState();
  state.docs = [{ id: 'doc-1', workspace_id: 'workspace-1', project_id: null, title: '가상 자료.hwp', file_name: '가상 자료.hwp', mime_type: 'application/x-hwp', file_id: 'drive-1', drive_url: 'https://drive.google.com/file/d/drive-1/view', category: '기타', tags: [], created_at: new Date().toISOString() }];
  state.folders = [{ id: 'fold-1', workspace_id: 'workspace-1', project_id: null, parent_id: null, name: '가상 폴더', sort_order: 1 }];
  state.downloads = [];
  return state;
};
// 분류로 묶어 자료 줄이 보이게 연다(두 폭 같은 길).
async function openGroup(page) {
  await page.waitForFunction(() => window.KPTUViewLoader?.isLoaded('library'));
  const groups = page.locator('#documentList details[data-lu-node]');
  await expect(groups.first()).toBeAttached();
  await page.locator('#libraryGroupBy').selectOption('category');
  const row = page.locator('#documentList [data-lu-document="doc-1"]');
  await expect(row).toHaveCount(1);
  if (!await row.isVisible()) await groups.filter({ has: page.locator('[data-lu-document="doc-1"]') }).first().locator(':scope > summary').click();
  await expect(row).toBeVisible();
  return row;
}
for (const [name, viewport] of SIZES) {
  test(`이용자 ${name}: 업무 자료는 보기 전용 — 메뉴는 열기·다운로드뿐이고 쓰는 요청 0번`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const seen = watch(page), state = libraryState();
    await mockApp(page, state);
    await page.route('**/rest/v1/rpc/app_my_features', r => r.fulfill({ json: [] }));
    asUser(page);
    await signIn(page, `${appOrigin}/app/?view=library`);
    const row = await openGroup(page);
    await expect(page.locator('#newDocumentBtn,#libraryTopMenuBtn,[data-lu-node-menu],[data-lu-nav-more],[data-lu-trash],[data-lu-sort]')).toHaveCount(0);
    await expect(page.locator('#documentList [draggable="true"]')).toHaveCount(0);
    // 줄 메뉴: 우클릭(마우스) 또는 ⋯(손가락)
    const dots = row.locator('[data-lu-menu]');
    if (await dots.count()) await dots.click(); else await row.click({ button: 'right' });
    await expect(page.locator('#luMorePanel')).toBeVisible();
    expect((await page.locator('#luMorePanel button').allTextContents()).filter(t => t !== '폴더로 가기')).toEqual(['Drive에서 열기', '다운로드']);
    await page.keyboard.press('Escape');
    await expect(page.locator('#luMorePanel')).toBeHidden();
    // 자판(F2·Delete·Ctrl+A)·끌어다 놓기도 아무 일도 하지 않는다.
    await row.focus();
    for (const key of ['F2', 'Delete', 'Control+a']) await page.keyboard.press(key);
    await page.evaluate(() => {
      const dt = new DataTransfer(); dt.items.add(new File(['x'], '놓은 파일.txt', { type: 'text/plain' }));
      const at = document.querySelector('#documentList');
      for (const type of ['dragenter', 'dragover', 'drop']) at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await page.waitForTimeout(800);
    await expect(page.locator('#documentList input, #librarySelectBar:not([hidden])')).toHaveCount(0);
    await expect(row).toBeVisible();
    expect(seen.writes).toEqual([]);
    expect(seen.ai).toEqual([]);
    expect(state.uploads).toEqual([]);
    expect(seen.errors).toEqual([]);
  });
}

test('운영자: 업무 자료 [+]·⋯와 줄 메뉴의 쓰는 항목이 그대로 있다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const state = libraryState();
  await mockApp(page, state);
  await signIn(page, `${appOrigin}/app/?view=library`);
  await expect(page.locator('#newDocumentBtn')).toBeVisible();
  await expect(page.locator('#libraryTopMenuBtn')).toBeVisible();
  const row = await openGroup(page);
  const dots = row.locator('[data-lu-menu]');
  if (await dots.count()) await dots.click(); else await row.click({ button: 'right' });
  const menu = page.locator('#luMorePanel');
  for (const attr of ['data-lu-rename', 'data-lu-hwp-edit', 'data-lu-edit', 'data-lu-delete', 'data-lu-download']) await expect(menu.locator(`[${attr}]`)).toHaveCount(1);
});

for (const [name, viewport] of SIZES) {
  test(`운영자 ${name}: full_app 줄이 아직 없는 답(통화 작업공간)이어도 메뉴·홈이 그대로다`, async ({ page, browser }) => {
    await page.setViewportSize(viewport);
    const seen = watch(page);
    asUser(page); // 시험 도구가 키를 더하지 않게 — DB 적용 전 서버 답 그대로
    await openHome(page, { features: [...OPERATOR_MENU_FEATURES, 'ai_no_cap'], now: EVENING });
    await expect(page.locator('[data-journal-photos]')).toHaveCount(1);
    await expect(page.locator('[data-home-review]').first()).toBeAttached();
    await expect(page.locator('#appView > .app-nav [data-read-bar-item="feed"]')).toHaveAttribute('data-nav-views', /(^| )review$/); // P11: 돌아보기는 읽을 거리 줄이 맡는다
    await expect(page.locator('#newDocumentBtn')).toHaveCount(1);
    const before = await shell(page);
    const other = await (await browser.newContext({ viewport })).newPage();
    await openHome(other, { now: EVENING }); // full_app 줄이 있는 답
    expect(await shell(other)).toBe(before);
    await other.context().close();
    // 드라이브·사진 줄에 운영자 전용 배경색이 새로 붙지 않는다.
    await expect(page.locator('.ds-ops-only[data-view="files"],.ds-ops-only[data-goto="files"],.ds-ops-only[data-view="photos"],.ds-ops-only[data-goto="photos"]')).toHaveCount(0);
    expect(seen.errors).toEqual([]);
  });
}

test('답을 못 읽으면(500) 아무것도 빼지 않는다 — 운영자 화면이 잠깐 못 읽었다고 줄지 않게', async ({ page }) => {
  asUser(page);
  await openHome(page, { query: '?view=review', features: null, beforeLoad: () => page.route('**/rest/v1/rpc/app_my_features', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' })) });
  await expect.poll(() => current(page)).toBe('review');
  await expect(page.locator('#newDocumentBtn')).toHaveCount(1);
});

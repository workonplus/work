import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { expandLibraryTree, openLibraryPhotoFolds } from './helpers/library-tree.mjs';

// ACT-사진 3단계: 사업 보고 상세 창의 사진 줄. 작은 그림, 눌러서 크게 보기(넘기기·닫기), 사진 올리기(제목·종류·날짜를 싣고 AI에 보내지 않음).
// 자료 목록은 자료실 사업 보고 사진 묶음 줄을 눌러 연다(4단계). 모든 이름·번호는 합성 값.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const M1 = ID(901);
const now = () => new Date().toISOString();

function makeState() {
  const doc = (n, title, file_name, extra = {}) => ({id: ID(n), workspace_id: 'workspace-1', project_id: null, title, file_name, mime_type: file_name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg', category: '투쟁', tags: [], document_date: '2026-10-20', created_at: now(), file_id: 'drive-' + n, drive_url: 'https://drive.google.com/file/d/drive-' + n + '/view', meeting_id: M1, ...extra});
  const docs = [];
  for (let k = 1; k <= 4; k++) docs.push(doc(10 + k, '현장 ' + k, `s${k}.jpg`));
  docs.push(doc(20, '결과 보고', 'result.pdf'));
  return {
    user: {id: 'user-1', email: 'owner@example.org', user_metadata: {display_name: '관리자'}},
    workspace: {id: 'workspace-1', slug: 'team', name: '웹2'},
    photoCalls: [], uploads: [], aiCalls: 0, docs,
    meeting: {id: M1, workspace_id: 'workspace-1', title: '○○ 결의대회', series_name: '○○ 결의대회', round_no: null, meeting_at: '2026-10-24T05:00:00Z', activity_kind: 'struggle', created_by: 'user-1', notes: '', decisions: '', transcript_text: '결과 원문', result_status: 'final'}
  };
}

async function mock(page, state) {
  await page.route(`${SB}/**`, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    const ok = data => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(data ?? null)});
    if (path === '/auth/v1/token') return ok({access_token: 'e2e-access', refresh_token: 'e2e-refresh', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: state.user});
    if (path === '/auth/v1/user') return ok(state.user);
    if (path === '/auth/v1/logout') return ok({});
    if (path === '/functions/v1/library-files' && req.method() === 'GET') {
      state.photoCalls.push({id: url.searchParams.get('document_id'), size: url.searchParams.get('size')});
      return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    }
    if (path === '/functions/v1/library-files' && /^\{"action":"drive-auto"\}$/.test(req.postData() || '')) return ok({ok: true, added: 0}); // S70-73: 자료실을 열 때 자동 등록 부탁 — 올리기가 아님
    if (path === '/functions/v1/library-files' && req.method() === 'POST') {
      state.uploads.push((req.postDataBuffer() || Buffer.alloc(0)).toString('utf8'));
      const n = 100 + state.uploads.length;
      const added = {id: ID(n), workspace_id: 'workspace-1', meeting_id: M1, title: 'new', file_name: 'new.png', mime_type: 'image/png', category: '투쟁', file_id: 'drive-' + n, created_at: now()};
      state.docs.push(added);
      return ok({ok: true, document: added});
    }
    if (path.startsWith('/functions/v1/ai-assist')) { state.aiCalls++; return ok({}); }
    if (path === '/functions/v1/google-calendar') return ok({connected: false, enabled: false, selected: [], calendars: [], events: [], eventColors: {}});
    if (path.startsWith('/functions/v1/')) return ok({});
    if (path.startsWith('/rest/v1/rpc/')) return ok(null);
    if (path === '/rest/v1/app_workspace_members') return ok([{workspace_id: 'workspace-1', user_id: state.user.id, role: 'owner', workspace: state.workspace, created_at: now()}]);
    if (path === '/rest/v1/app_profiles') return ok([{user_id: state.user.id, display_name: '관리자'}]);
    if (path === '/rest/v1/app_workspaces') return ok([state.workspace]);
    if (path === '/rest/v1/app_documents' && req.method() === 'GET') {
      const m = url.searchParams.get('meeting_id');
      return ok(m ? state.docs.filter(d => (m === 'not.is.null' ? d.meeting_id != null : 'eq.' + d.meeting_id === m)) : state.docs);
    }
    if (path === '/rest/v1/app_meetings' && req.method() === 'GET') {
      const id = url.searchParams.get('id') || '';
      if (id.startsWith('in.(')) return ok([state.meeting]);
      if (!id) return ok([state.meeting]);
      return ok('eq.' + M1 === id ? [state.meeting] : []);
    }
    if (path.startsWith('/rest/v1/')) return ok([]);
    return ok({});
  });
}

async function openDetail(page, state, width) {
  await page.setViewportSize({width, height: 900});
  await mock(page, state);
  await page.goto(`${appOrigin}/app/?view=library`);
  await enterLogin(page);
  await signInWithSession(page, 'owner@example.org');
  await expect(page.locator('#documentList [data-lu-photos]').first()).toBeAttached({timeout: 10000});
  await expandLibraryTree(page);
  await openLibraryPhotoFolds(page); // LIB-사진숨김나머지: 사업 보고 사진 묶음 줄은 [사진 n] 안
  // 묶음 줄은 사업 보고 화면의 [사진] 보기로 간다(ACT-사진 6단계). 거기서 사업 보고 머리줄을 눌러 상세 창을 연다.
  await page.locator(`[data-lu-photoset="${M1}"]`).click();
  await page.locator(`[data-rv-set="${M1}"] .rv-set-head`).click();
  // 창은 서버 답을 기다리지 않고 회색 빈 줄로 먼저 열린다. 내용이 채워진 뒤(기다림 표시가 빠짐)에 다음을 누른다 — 전에는 보고를 받기 전에 사진을 골라 아무 일도 일어나지 않는 때가 있었다.
  await expect(page.locator('#meetingRoundDetailModal:not([data-mrd-wait])')).toBeVisible({timeout: 10000});
}

for (const width of [390, 1440]) {
  test(`business report detail shows a photo row and a viewer ${width}`, async ({page}) => {
    const state = makeState();
    await openDetail(page, state, width);
    const grid = page.locator('#mrdPhotos');
    // 사진 줄: 사진만 작은 그림으로, 사진 아닌 자료는 아래 자료 줄에만 있다.
    await expect(page.locator('#mrdPhotosHead')).toHaveText('사진 4');
    await expect(grid.locator('.act-photo-thumb')).toHaveCount(4);
    await expect(grid.locator('.act-photo-thumb[data-state="shown"] img')).toHaveCount(4);
    await expect(page.locator('#mrdMaterials .file-line')).toHaveCount(1);
    await expect(page.locator('#mrdMaterials')).toContainText('result.pdf');
    expect(state.photoCalls.every(c => c.size === 'small' || c.size === 'large')).toBe(true);
    // 가로로 넘치지 않는다.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1)).toBe(true);

    // 크게 보기: 두 번째 사진을 열고 좌우로 넘기고 Esc로 닫는다.
    await grid.locator('.act-photo-thumb').nth(1).click();
    const view = page.locator('.basket-photo-view');
    await expect(view).toBeVisible();
    await expect(view.locator('.basket-photo-count')).toHaveText('2/4');
    await view.locator('.basket-photo-step[data-dir="1"]').click();
    await expect(view.locator('.basket-photo-count')).toHaveText('3/4');
    await page.keyboard.press('ArrowLeft');
    await expect(view.locator('.basket-photo-count')).toHaveText('2/4');
    expect(state.photoCalls.some(c => c.size === 'large')).toBe(true);
    // ⋯ 메뉴에 Drive에서 열기·내려받기·삭제가 있다.
    await view.locator('.basket-photo-more-btn').click();
    await expect(view.locator('.basket-photo-more-panel')).toContainText('삭제');
    await expect(view.locator('.basket-photo-more-panel')).toContainText('열기');
    // STD-메뉴바깥닫기 C8: Esc 한 번 = 맨 위 ⋯ 메뉴만 닫기, 한 번 더 = 크게 보기 닫기.
    await page.keyboard.press('Escape');
    await expect(view.locator('.basket-photo-more-panel')).toBeHidden();
    await expect(view).toBeVisible();
    await expect(view.locator('.basket-photo-more-btn')).toBeFocused(); // Esc로 닫은 메뉴는 연 단추로 초점을 돌려준다
    await page.keyboard.press('Escape');
    await expect(view).toHaveCount(0);
  });
}

// 열림 알림(toggle)은 브라우저가 나중 차례로 보내므로, ⋯을 연 바로 그 순간의 Esc가 알림보다 먼저 올 수 있다(CI에서 위 시험이 이 틈에 걸렸다).
// 그 틈을 일부러 만든다: 같은 차례 안에서 ⋯을 열고 곧바로 Esc를 보낸다. 메뉴만 닫히고 크게 보기는 그대로여야 한다.
test('photo viewer: Esc right after opening the ⋯ menu closes only the menu', async ({page}) => {
  const state = makeState();
  await openDetail(page, state, 390);
  await page.locator('#mrdPhotos .act-photo-thumb').nth(0).click();
  const view = page.locator('.basket-photo-view');
  await expect(view).toBeVisible();
  const before = await page.evaluate(() => {
    const more = document.querySelector('.basket-photo-view details.basket-photo-more'), summary = more.querySelector('summary');
    summary.click(); // 열림 속성은 바로 서지만 toggle 알림은 아직 오지 않았다
    const opened = more.open;
    summary.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true}));
    return {opened, openAfterEsc: more.open, viewAfterEsc: !!document.querySelector('.basket-photo-view')};
  });
  expect(before).toEqual({opened: true, openAfterEsc: false, viewAfterEsc: true});
  await expect(view.locator('.basket-photo-more-panel')).toBeHidden();
  await expect(view).toBeVisible();
  // 뒤늦게 온 toggle 알림이 메뉴를 다시 열거나 기록 칸을 남기지 않는다: Esc 한 번 더 = 크게 보기 닫기, 상세 창은 그대로.
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
  await expect(page.locator('#meetingRoundDetailModal')).toBeVisible();
});

test('business report detail uploads photos directly with the report kind and no AI', async ({page}) => {
  const state = makeState();
  await openDetail(page, state, 1440);
  await page.locator('#mrdPhotoInput').setInputFiles({name: '현장 사진.png', mimeType: 'image/png', buffer: PNG});
  await expect(page.locator('#mrdPhotoStatus')).toContainText('1장을 올렸어요', {timeout: 10000});
  expect(state.uploads.length).toBe(1);
  const body = state.uploads[0];
  expect(body).toContain(M1);
  expect(body).toMatch(/name="category"\r\n\r\n투쟁/);
  expect(body).toMatch(/name="title"\r\n\r\n현장 사진\r\n/);
  expect(body).toMatch(/name="document_date"\r\n\r\n2026-10-24/);
  expect(state.aiCalls).toBe(0);
  // 올린 뒤 사진 줄이 다시 읽혀 5장이 된다.
  await expect(page.locator('#mrdPhotosHead')).toHaveText('사진 5', {timeout: 10000});
});

// 보드 링크 공유(docs/design/board-share-security.md) 화면 시험. 가짜 서버(Supabase 흉내)만, 지어낸 자료만.
// ① 받는 사람 화면(share/board.js): 캔버스 한 장, 글자는 글자로만(스크립트 실행 없음), 붙인 노트는 제목만, 닫힌 링크 안내, 기기 저장·다른 요청 없음.
// ② 공유 창(app/note-board-share.js): 보드 ⋯ [공유] → 기한·전화번호·사진 고르기 → 서버에는 보드 번호·기한·켠 글자·사진 짝·그려진 자리(숫자)만 간다.
import { test, expect } from '@playwright/test';
import { asUser } from './helpers/session-login.mjs';
import { testOrigin } from './helpers/test-origin.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';

test.describe.configure({ timeout: 60000 });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const READ = SB + '/functions/v1/share-page-read', MEDIA = '/functions/v1/share-page-media';
const TOKEN = 'e'.repeat(64);
const SIZES = [{ name: 'PC 1280', width: 1280, height: 800 }, { name: '폰 412', width: 412, height: 860 }];
const XSS = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>';

// ── ① 받는 사람 화면 ──
const BOARD = { v: 1, title: '가상 보드', at: '2026-12-24T00:00:00.000Z', until: '2027-01-23T00:00:00.000Z', photos: {},
  boxes: [
    { id: 'n1', kind: 'topic', x: 0, y: 0, w: 180, h: 44, text: '뿌리 주제', laid: true },
    { id: 'n2', kind: 'topic', x: 260, y: -40, w: 160, h: 36, text: '첫 가지 ' + XSS, parent: 'n1', laid: true },
    { id: 'n3', kind: 'topic', x: 260, y: 40, w: 160, h: 36, text: '연락 ●●●', parent: 'n1', collapsed: true, laid: true },
    { id: 'n4', kind: 'topic', x: 480, y: 40, w: 120, h: 36, text: '접힌 아래 가지', parent: 'n3' },
    { id: 'n5', kind: 'note', x: 0, y: 140, w: 210, h: 40, text: '붙인 노트 제목', laid: true },
    { id: 'n6', kind: 'locked', x: 0, y: 200, w: 210, h: 40, laid: true },
    { id: 'n7', kind: 'photo', x: 260, y: 140, w: 160, h: 120, laid: true }],
  lines: [{ id: 'l1', from: 'n2', to: 'n5', shape: 'curve', dash: 'solid', ends: 'end', label: '관계' }] };
async function openShared(page, size, reply) {
  await page.setViewportSize({ width: size.width, height: size.height });
  const calls = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(SB + '/**', route => { calls.push(route.request().url()); return route.request().url() === READ ? reply(route) : route.abort(); });
  await page.goto(testOrigin + '/share/#t=' + TOKEN);
  return { calls, errors };
}
const boardReply = route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, page: { kind: 'board', title: BOARD.title }, board: BOARD }) });
const painted = page => page.evaluate(() => { const c = document.querySelector('canvas.sb-map'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return seen.size; });

for (const size of SIZES) {
  test(`받는 화면: 지도 한 장·주제 목록·찾기·노트는 제목만·뒤로가기로 닫힘, 스크립트 실행·저장·다른 요청 없음 (${size.name})`, async ({ page }) => {
    const { calls, errors } = await openShared(page, size, boardReply);
    const main = page.locator('#srMain');
    await expect(page.locator('.sb-title')).toHaveText('가상 보드');
    await expect(main).toHaveAttribute('data-sb-boxes', '6'); // 접힌 가지 아래 한 칸은 빠진다
    await expect(page.locator('.sb-foot')).toHaveText('12월 24일 기준 · 1월 23일까지');
    await expect(page).toHaveTitle('가상 보드 · 공유 페이지');
    await expect.poll(() => painted(page)).toBeGreaterThan(2); // 바탕색만이 아니라 상자·글자가 그려졌다
    // 글자는 글자로만: 스크립트 글이 실행되지도, 요소가 되지도 않는다.
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('#srMain img, #srMain script')).toHaveCount(0);
    // 주제 목록(읽기 도구용 글 목록): 접힌 아래 가지는 없고, 잠긴 노트는 이름 없이.
    await page.getByRole('button', { name: '주제 목록' }).click();
    const rows = page.locator('.sb-tree .sb-row');
    await expect(rows).toHaveText(['뿌리 주제', '첫 가지 ' + XSS, '연락 ●●●', '[노트] 붙인 노트 제목', '[잠긴 노트] ']);
    await expect(page.locator('.sb-side')).toBeVisible();
    await page.goBack(); // 폰 뒤로가기 = 옆 칸 닫기(페이지를 떠나지 않는다)
    await expect(page.locator('.sb-side')).toBeHidden();
    await expect(page.locator('.sb-title')).toHaveText('가상 보드');
    // 찾기 → 그 칸으로 가서 가운데에 놓임 → 누르면 옆 칸: 제목과 '제목만 공유됐어요'뿐.
    await page.locator('.sb-find').fill('붙인노트');
    await page.locator('.sb-results .sb-row', { hasText: '붙인 노트 제목' }).click();
    await expect(page.locator('.sb-results')).toBeHidden();
    const box = await page.locator('canvas.sb-map').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.sb-side-title')).toHaveText('노트');
    await expect(page.locator('.sb-side-body')).toHaveText('붙인 노트 제목제목만 공유됐어요.');
    await page.keyboard.press('Escape');
    await expect(page.locator('.sb-side')).toBeHidden();
    // 전체 보기·확대 단추, 가로 넘침 없음.
    await page.getByRole('button', { name: '크게' }).click();
    await page.getByRole('button', { name: '전체 보기' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    // 기기에 아무것도 저장하지 않고, 읽기 요청 한 번 말고는 서버에 가지 않는다.
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
    expect(calls).toEqual([READ]);
    expect(errors).toEqual([]);
  });
}
test('받는 화면: 닫힌 링크(404)와 모양 틀린 답은 같은 한 줄 안내, 지도 없음', async ({ page }) => {
  for (const reply of [r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' }),
    r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, page: { kind: 'board', title: 'x' } }) })]) {
    await page.unrouteAll();
    await openShared(page, SIZES[1], reply);
    await expect(page.locator('.sr-closed .sr-title')).toHaveText('열 수 없는 링크예요');
    await expect(page.locator('canvas.sb-map')).toHaveCount(0);
    await page.goto('about:blank');
  }
});

// ── ② 공유 창 ──
const BID = 'bshare01', PAGE = '60000000-0000-4000-8000-000000000001', MEDIA_ID = '60000000-0000-4000-8000-0000000000m1'.replace('m', 'a');
const id = n => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
async function ownerBoard(page, size, features = ['calls', 'full_app']) {
  await page.setViewportSize({ width: size.width, height: size.height });
  const errors = [], media = [];
  page.on('pageerror', e => errors.push(e.message));
  await installViewPrefsServer(page, { note_boards: [{ id: BID, name: '가상 보드' }], note_board: BID });
  if (!features.includes('full_app')) asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
  await openHome(page, { features }); // 운영자 작업공간 전용: 전체 기능 키(full_app)가 있는 계정
  const row = (rid, title, extra = {}) => ({ id: rid, workspace_id: 'w', kind: 'note', title, raw_text: title + '\n본문', occurred_at: '2026-10-10T01:00:00Z', created_at: '2026-10-10T01:00:00Z', updated_at: '2026-10-10T01:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: { boards: { [BID]: { x: 40, y: 40, r: 0, z: 1 } } }, ...extra });
  const rows = [row(id(1), '붙인 노트'), row(id(2), '칠판 사진', { raw_text: '', attachments: [{ drive_file_id: 'pm1', mime_type: 'image/png', file_name: 'b.png', size_bytes: 3 }], metadata: { boards: { [BID]: { x: 420, y: 120, r: 0, z: 2, w: 160, h: 120 } } } })];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams;
    const pick = x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'));
    return r.fulfill({ json: r.request().method() === 'GET' ? rows.filter(pick).slice(Number(q.get('offset') || 0)) : [] });
  });
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, body: '' }) : r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [] }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  const TDEF = { parent_id: null, ord: 0, side: null, kind: 'topic', color: null, shape: 'round', font: 2, w: null, collapsed: false, h: null, pinned: false, z: 0, board_id: BID };
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_board_texts', r => r.fulfill({ json: r.request().method() === 'GET' ? [{ ...TDEF, id: id(11), body: '연락 010-1234-5678', x: 200, y: 360 }] : [] }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_board_links', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_share_page_links', r => r.fulfill({ json: [{ token: TOKEN }] }));
  // 서버 흉내(share-page-media): 사본은 서버가 짓는다 — 여기서는 받은 요청만 적고 정해진 답을 준다.
  let shared = false;
  await page.route(u => u.origin === SB && u.pathname === MEDIA, r => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, body: '' });
    if ((req.headers()['content-type'] || '').startsWith('multipart/')) { media.push({ upload: true }); return r.fulfill({ json: { ok: true, id: MEDIA_ID, src: 'share:' + MEDIA_ID, width: 1, height: 1 } }); }
    const body = req.postDataJSON(); media.push(body);
    if (body.action === 'board_scan') return r.fulfill({ json: { ok: true, shared, changed: false, found: [{ kind: 'phone', value: '010-1234-5678' }], photos: [id(2)], counts: { boxes: 3, lines: 0, photos: 0 }, ...(shared ? { page_id: PAGE, views: 4, taken_at: '2026-12-24T00:00:00.000Z' } : {}) } });
    if (body.action === 'board_share' && body.prepare) return r.fulfill({ json: { ok: true, page_id: PAGE } });
    if (body.action === 'board_share') { shared = true; return r.fulfill({ json: { ok: true, token: TOKEN, until: '2027-01-23T00:00:00.000Z', taken_at: '2026-12-24T00:00:00.000Z', counts: { boxes: 3, lines: 0, photos: 1 } } }); }
    if (body.action === 'board_stop') { shared = false; return r.fulfill({ json: { ok: true } }); }
    return r.fulfill({ status: 400, json: { error: 'bad_request' } });
  });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await page.locator('[data-read-bar-item="board"]:visible').click();
  await expect(page.locator('[data-note-board] [data-nb-card]')).toHaveCount(2);
  await expect(page.locator('[data-nb-card].nb-card-photo img.nb-photo-img')).toBeVisible();
  return { errors, media };
}
for (const size of SIZES) {
  test(`공유 창: 기한 30일·전화번호 가림·사진 꺼짐이 처음 값, 서버에는 고른 것과 숫자 자리만 간다 → 다시 공유·공유 멈춤 (${size.name})`, async ({ page }) => {
    const { errors, media } = await ownerBoard(page, size);
    await page.locator('[data-nbb] [data-nbb-cur-more]').click();
    await page.locator('[data-nbb-menu] [data-nbb-share]').click();
    const sheet = page.locator('#boardShareSheet');
    await expect(sheet.locator('.nbs-title')).toHaveText('가상 보드 공유');
    await expect(sheet.locator('[data-nbs-status]')).toHaveText('공유 안 함');
    await expect(sheet.locator('[data-nbs-days="30"]')).toHaveAttribute('aria-checked', 'true');
    await expect(sheet.locator('[data-nbs-reveal]')).toHaveText(['010-1234-5678']);
    await expect(sheet.locator('[data-nbs-reveal]')).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet.locator('[data-nbs-photo]')).toHaveCount(1);
    await expect(sheet.locator('[data-nbs-photo]')).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet.locator('[data-nbs-photo] img')).toBeVisible();
    await expect(sheet.getByText('붙인 노트와 파일은 제목만 보여요.')).toBeVisible();
    await expect(sheet.locator('[data-nbs-stop], [data-nbs-copy]')).toHaveCount(0);
    expect(media.map(m => m.action)).toEqual(['board_scan']);
    // 처음 값 그대로 공유: 켠 글자·사진 없음, 기한 30일.
    await sheet.locator('[data-nbs-share]').click();
    await expect(sheet.locator('[data-nbs-status]')).toHaveText('공유 중 · 본 횟수 4 · 12월 24일 기준');
    const first = media.find(m => m.action === 'board_share');
    expect(Object.keys(first).sort()).toEqual(['action', 'board', 'days', 'photos', 'rects', 'reveal']);
    expect(first).toMatchObject({ board: BID, days: 30, reveal: [], photos: {} });
    // 그려진 자리: 원본 번호 → 숫자 넷. 글자·제목·본문은 요청 어디에도 없다.
    expect(Object.keys(first.rects).sort()).toEqual([id(1), id(11), id(2)].sort());
    for (const r of Object.values(first.rects)) { expect(r).toHaveLength(4); expect(r.every(v => typeof v === 'number' && Number.isFinite(v))).toBe(true); }
    expect(JSON.stringify(media)).not.toMatch(/붙인 노트|본문|칠판|workspace|snapshot|pm1/);
    await expect(sheet.locator('[data-nbs-share]')).toHaveText('다시 공유');
    // 7일·전화번호 켬·사진 고름 → 준비(페이지 번호) → 사진 사본 올리기 → 다시 공유.
    media.length = 0;
    await sheet.locator('[data-nbs-days="7"]').click();
    await sheet.locator('[data-nbs-reveal]').click();
    await sheet.locator('[data-nbs-photo]').click();
    await expect(sheet.locator('[data-nbs-photo]')).toHaveAttribute('aria-pressed', 'true');
    await sheet.locator('[data-nbs-share]').click();
    await expect.poll(() => media.filter(m => m.action === 'board_scan').length).toBe(1);
    expect(media.map(m => m.upload ? 'upload' : m.action + (m.prepare ? ':prepare' : ''))).toEqual(['board_share:prepare', 'upload', 'board_share', 'board_scan']);
    expect(media[2]).toMatchObject({ days: 7, reveal: ['010-1234-5678'], photos: { [id(2)]: MEDIA_ID } });
    // 공유 멈춤.
    await sheet.locator('[data-nbs-stop]').click();
    await expect(sheet.locator('[data-nbs-status]')).toHaveText('공유 안 함');
    expect(media.some(m => m.action === 'board_stop' && m.board === BID)).toBe(true);
    // 창이 화면 밖으로 넘치지 않고, 기기에 공유 값이 남지 않는다.
    const b = await sheet.boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(size.width + 0.5);
    expect(await page.evaluate(t => JSON.stringify({ ...localStorage, ...sessionStorage }).includes(t), TOKEN)).toBe(false);
    expect(errors).toEqual([]);
  });
}

test('공유 메뉴는 운영자 작업공간(전체 기능)에만 있다: 키가 없으면 메뉴 줄도 서버 요청도 없다', async ({ page }) => {
  const { errors, media } = await ownerBoard(page, SIZES[1], ['calls']);
  await page.locator('[data-nbb] [data-nbb-cur-more]').click();
  await expect(page.locator('[data-nbb-menu] [data-nbb-export="html"]')).toBeVisible();
  await expect(page.locator('[data-nbb-menu] [data-nbb-share]')).toHaveCount(0);
  expect(media).toEqual([]);
  expect(errors).toEqual([]);
});

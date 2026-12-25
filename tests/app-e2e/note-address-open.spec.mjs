// 요청 5177: 글 하나의 주소(?view=basket&note=<id>)를 밖(텔레그램 봇 [열기]·새 탭)에서 새로 열면, 노트면 그 노트·잊지 말기 글이면 그 글이 바로 열린다.
// 고치기 전에는 잊지 말기 목록에서만 찾아, 노트 주소는 잊지 말기 화면과 '글을 찾을 수 없어요'로 끝났다. 이름·내용은 지어낸 것.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { testOrigin } from './helpers/test-origin.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOTE = U(11), OTHER = U(12), LOCKED = U(13), MEMO = U(21), HELD = U(22), GONE_NOTE = U(31), GONE_MEMO = U(32), NONE = U(99), SECRET = U(1);
const at = '2026-10-05T01:00:00Z';
const row = (id, kind, title, extra = {}) => ({ id, workspace_id: 'w', kind, title: kind === 'note' ? title : null, journal_day: null, raw_text: title + ' 본문', occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, ...extra });
const FAILED = '글을 불러오지 못했어요. 다시 시도해 주세요.';
// 화면 사진: KPTU_SHOTS=<폴더>이면 그 폴더에(PR 전후 사진).
const shot = (page, name) => process.env.KPTU_SHOTS ? page.screenshot({ path: `${process.env.KPTU_SHOTS}/${name}.png` }) : null;

async function boot(page, width, { lock = false } = {}) {
  await page.setViewportSize({ width, height: 860 });
  const s = { errors: [], kindReads: [], trashReads: 0, failKind: false, failTrash: false, failList: false };
  page.on('pageerror', e => s.errors.push(e.message));
  const rows = [row(NOTE, 'note', '가상 새 노트'), row(OTHER, 'note', '가상 다른 노트'), row(LOCKED, 'note', '감춘 노트', { metadata: { folder_id: SECRET, folder: '비밀' } }),
    row(MEMO, 'basket', '가상 업데이트'), row(HELD, 'basket', '가상 보류한 글', { archived_at: at })];
  const trash = [{ kind: 'note', id: GONE_NOTE, note_kind: 'note', title: '지운 가상 노트', preview: '', deleted_at: at }, { kind: 'note', id: GONE_MEMO, note_kind: 'basket', title: '', preview: '지운 가상 글', deleted_at: at }];
  // 한 번이라도 그려진 잊지 말기 목록·폰 화면 제목을 잡는다(그리는 때마다 본다). 열 때마다 새로 센다.
  await page.addInitScript(() => {
    window.__forgetSeen = 0;
    const shown = el => !!el && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    const look = () => { const head = document.querySelector('[data-mobile-view-name]'); if (shown(document.querySelector('#basketView [data-basket-list]')) || (shown(head) && head.textContent.includes('잊지 말기'))) window.__forgetSeen++; requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
      const q = new URL(r.request().url()).searchParams;
      if (r.request().method() !== 'GET') return r.fulfill({ json: [] });
      if (q.get('select') === 'id,kind') { s.kindReads.push(q.get('id')); if (s.failKind) return r.fulfill({ status: 500, json: { message: 'x' } }); }
      if (s.failList && q.get('kind') === 'eq.basket') return r.fulfill({ status: 500, json: { message: 'x' } });
      const ids = q.get('id')?.replace(/^(eq\.|in\.\()|\)$/g, '').split(',');
      const kind = q.get('kind') || '';
      const kinds = kind.startsWith('in.(') ? kind.slice(4, -1).split(',') : kind ? [kind.replace('eq.', '')] : null;
      return r.fulfill({ json: rows.filter(x => (!kinds || kinds.includes(x.kind)) && (!ids || ids.includes(x.id))).map(x => structuredClone(x)) });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [{ id: SECRET, workspace_id: 'w', parent_id: null, name: '비밀', sort_order: 1024, created_at: at }] }));
    await page.route(SB + '/rest/v1/rpc/app_trash_list', r => { s.trashReads++; return s.failTrash ? r.fulfill({ status: 500, json: { message: 'x' } }) : r.fulfill({ json: structuredClone(trash) }); });
    if (lock) {
      await page.route(SB + '/rest/v1/rpc/app_lock_read', r => r.fulfill({ json: { has_pin: true, features: [], relock: '5m', left: 5, blocked_until: null } }));
      await page.route(SB + '/rest/v1/rpc/app_lock_note_folders', r => r.fulfill({ json: { folders: [SECRET], covered: [SECRET], top_names: ['비밀'] } }));
    }
  } });
  return s;
}
const address = id => `${testOrigin}/app/?view=basket&note=${id}`;
// 밖에서 누른 것처럼: 앱 밖(빈 쪽)에서 그 주소를 새로 연다.
async function openFresh(page, id) {
  await page.goto('about:blank'); await page.goto(address(id));
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
}
const basket = page => page.locator('#basketView');
const detail = page => page.locator('[data-note-detail]');
const status = page => page.locator('[data-basket-list-status]');
const forgetSeen = page => page.evaluate(() => window.__forgetSeen);
async function expectNoteOpen(page, title = '가상 새 노트') {
  await expect(detail(page)).toBeVisible(); await expect(detail(page)).toContainText(title);
  await expect(basket(page)).toHaveAttribute('data-kind', 'note');
  await expect(page).toHaveURL(/[?&]pane=note(?:&|$)/); await expect(page).not.toHaveURL(/[?&]note=/);
}

for (const width of [1280, 412, 360, 344]) test.describe(`글 하나의 주소를 새로 열기 ${width}`, () => {
  test.use({ hasTouch: width < 761 });

  test(`노트 주소: 잊지 말기를 그리지 않고 그 노트 · 새로고침은 같은 노트 · 뒤로 한 번은 노트 목록 ${width}`, async ({ page }) => {
    const s = await boot(page, width);
    await openFresh(page, NOTE);
    await shot(page, `note-${width}`);
    await expectNoteOpen(page); await expect(page).toHaveURL(new RegExp(`[?&]doc=${NOTE}(?:&|$)`));
    expect(await forgetSeen(page)).toBe(0);
    expect(s.kindReads).toEqual(['eq.' + NOTE]); expect(s.trashReads).toBeLessThanOrEqual(1); // 종류 읽기는 한 번(휴지통 목록은 노트 화면이 제 개수로 읽는 것뿐)
    await page.reload();
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/); await expectNoteOpen(page);
    expect(await forgetSeen(page)).toBe(0); expect(s.kindReads).toHaveLength(1);
    await page.goBack();
    await expect(detail(page)).toBeHidden(); await expect(basket(page)).toHaveAttribute('data-kind', 'note');
    await expect(page.locator('#noteRows')).toBeVisible(); await expect(page).not.toHaveURL(/[?&]doc=/);
    expect(await forgetSeen(page)).toBe(0); expect(s.errors).toEqual([]);
  });

  test(`잊지 말기 글 주소: 전처럼 그 글 · 보류한 글도 · 뒤로 한 번은 잊지 말기 목록 ${width}`, async ({ page }) => {
    const s = await boot(page, width);
    await openFresh(page, HELD);
    await expect(page.locator('[data-basket-text]')).toHaveValue('가상 보류한 글 본문');
    await openFresh(page, MEMO);
    await expect(page.locator('[data-basket-text]')).toHaveValue('가상 업데이트 본문'); await expect(basket(page)).toHaveAttribute('data-kind', 'memo');
    await expect(page).toHaveURL(new RegExp(`[?&]note=${MEMO}(?:&|$)`)); await expect(page).not.toHaveURL(/[?&]pane=/);
    expect(s.kindReads).toEqual(['eq.' + HELD, 'eq.' + MEMO]);
    await page.goBack();
    await expect(page.locator('[data-basket-detail]')).toBeHidden(); await expect(basket(page)).toHaveAttribute('data-kind', 'memo');
    expect(s.errors).toEqual([]);
  });

  test(`없는 글 · 휴지통에 있는 글 · 휴지통에 있는 노트: 맞는 말 ${width}`, async ({ page }) => {
    const s = await boot(page, width);
    await openFresh(page, NONE);
    await expect(status(page)).toHaveText('글을 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.'); await expect(page.locator('[data-basket-retry]')).toBeHidden();
    await shot(page, `missing-${width}`);
    await openFresh(page, GONE_MEMO);
    await expect(status(page)).toHaveText('휴지통에 있는 글이에요. 되살리면 다시 열 수 있어요.');
    await openFresh(page, GONE_NOTE);
    await expect(page.locator('#toast')).toHaveText('휴지통에 있는 노트예요. 되살리면 다시 열 수 있어요.');
    await expect(basket(page)).toHaveAttribute('data-kind', 'note'); await expect(basket(page).getByText('지운 가상 노트').first()).toBeVisible();
    await shot(page, `trash-${width}`);
    expect(await forgetSeen(page)).toBe(0); expect(s.errors).toEqual([]);
  });

  test(`못 읽었을 때: '없음'이라 하지 않고 [다시 시도] → 그 노트 ${width}`, async ({ page }) => {
    const s = await boot(page, width);
    s.failKind = true;
    await openFresh(page, NOTE);
    await expect(status(page)).toHaveText(FAILED); await expect(page.locator('[data-basket-retry]')).toBeVisible();
    await shot(page, `failed-${width}`);
    await page.locator('[data-basket-retry]').click();
    await expect(status(page)).toHaveText(FAILED); await expect(page.locator('[data-basket-retry]')).toBeVisible(); // 또 실패하면 같은 말
    s.failKind = false;
    await page.locator('[data-basket-retry]').click();
    await expectNoteOpen(page);
    await page.goBack();
    await expect(detail(page)).toBeHidden(); await expect(basket(page)).toHaveAttribute('data-kind', 'note');
    s.failTrash = true; // 줄은 없는데 휴지통을 못 봤으면 없다고 단정하지 않는다
    await openFresh(page, NONE);
    await expect(status(page)).toHaveText(FAILED);
    expect(s.errors).toEqual([]);
  });
});

test('로그인 화면을 거쳐도 그 노트가 열린다 412', async ({ page }) => {
  const s = await boot(page, 412);
  await page.evaluate(() => window.KPTURuntime.session.write(null)); // 로그아웃된 기기
  await page.waitForURL(/\/app\/login\//); await page.goto('about:blank'); await page.goto(address(NOTE));
  await page.waitForURL(/\/app\/login\//);
  await signInWithSession(page, 'home@example.org');
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
  await expectNoteOpen(page); expect(await forgetSeen(page)).toBe(0); expect(s.errors).toEqual([]);
});

test('주소의 글을 못 읽은 뒤 목록 읽기도 실패하면 [다시 시도]는 목록을 다시 읽는다(옛 주소의 노트로 가지 않는다) 412', async ({ page }) => {
  const s = await boot(page, 412);
  s.failKind = true; await openFresh(page, NOTE);
  await expect(status(page)).toHaveText(FAILED);
  await page.evaluate(() => window.KPTURouter.go('home', { source: 'test' }));
  s.failKind = false; s.failList = true;
  await page.evaluate(() => window.KPTURouter.go('basket', { source: 'test' }));
  await expect(status(page)).toHaveText(FAILED); await expect(page.locator('[data-basket-retry]')).toBeVisible();
  s.failList = false; const asked = s.kindReads.length;
  await page.locator('[data-basket-retry]').click();
  await expect(page.locator('#basketView')).toContainText('가상 업데이트 본문');
  await expect(basket(page)).toHaveAttribute('data-kind', 'memo'); expect(s.kindReads).toHaveLength(asked); expect(s.errors).toEqual([]);
});

test('잠긴 노트: 글을 보이지 않고 PIN을 묻는다 412', async ({ page }) => {
  const s = await boot(page, 412, { lock: true });
  await openFresh(page, LOCKED);
  await expect(basket(page)).toHaveAttribute('data-kind', 'note');
  await expect(page.locator('.lk-pad').first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText('감춘 노트 본문');
  await shot(page, 'locked-412');
  expect(await forgetSeen(page)).toBe(0); expect(s.errors).toEqual([]);
});

import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
import { lateAnswers, holdAnswer, settled } from './helpers/late-answer.mjs';
import { bootLibrary } from './helpers/library-folder-server.mjs';
import { noteServer, FOLDERS, DOCS, ITEMS, N2 } from './helpers/library-notes-server.mjs';
import { openRowMenuOn } from './helpers/finger.mjs';
import { repeatServer, repeatTrack as T, gotoRepeatDetail } from './helpers/repeat-server.mjs';
import { habitNoteServer, habitNote } from './helpers/habit-note-server.mjs';
import { fixture as callFixture, W1, W2 } from './helpers/call-feed-server.mjs';
import { installTgServer, telegramRows } from './helpers/tg-room-day-server.mjs';

// 저장·삭제보다 먼저 떠난 읽기의 옛 답이 늦게 와도 방금 바꾼 화면을 덮지 않는다(공용 길: runtime-client.js 쓰기 기록 · quick-act-core.mjs freshRead의 on).
// 가짜 서버·가짜 이름만. 식물·옷장은 life-list-race.spec.mjs.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const watch = page => { const errors = []; page.on('pageerror', e => errors.push(e.message)); return errors; };
const fire = (page, name) => page.evaluate(n => { window.dispatchEvent(new Event(n)); }, name);

test.describe('업무 자료의 노트', () => {
  const rows = page => page.locator('#documentList .lu-row[data-lu-note]');
  const row = page => page.locator(`#documentList .lu-row[data-lu-note="${N2}"]`);
  const LIST = /^GET .*\/app_notes\?.*metadata->>folder_id=in/;
  async function open(page) {
    await lateAnswers(page);
    const r = await bootLibrary(page, 1280, { folders: FOLDERS, items: ITEMS, docs: DOCS, init: { viewPrefs: { library_two: false } }, before: noteServer() });
    await page.locator('#libraryGroupBy').selectOption({ label: '폴더' });
    await expect(row(page)).toBeVisible();
    return r;
  }
  const act = async (page, name) => { await openRowMenuOn(row(page), '[data-lu-menu]'); await page.locator('#luMorePanel').getByRole('button', { name, exact: false }).click(); };

  test('다시 읽는 사이 삭제한 노트가 되살아나지 않는다', async ({ page }) => {
    const { s, errors } = await open(page), answer = await holdAnswer(page, LIST, () => fire(page, 'kptu:basket-notes-restored'));
    await act(page, '삭제'); await expect.poll(() => s.noteTrash.length).toBe(1); await expect(page.locator('body')).toContainText('휴지통으로 옮겼어요');
    await expect(rows(page)).toHaveCount(0); await answer();
    await expect(rows(page)).toHaveCount(0); expect(errors).toEqual([]);
  });

  test('다시 읽는 사이 바꾼 이름이 옛 이름으로 돌아가지 않는다', async ({ page }) => {
    const { errors } = await open(page), answer = await holdAnswer(page, LIST, () => fire(page, 'kptu:basket-notes-restored'));
    await act(page, '이름 바꾸기'); const input = page.locator('#documentList .lu-rename-input'); await input.fill('가상 새 이름'); await input.press('Enter');
    await expect(page.locator('body')).toContainText('이름을 바꿨어요'); await answer();
    await expect(row(page).locator('.lu-row-title')).toHaveText('가상 새 이름'); expect(errors).toEqual([]);
  });
});

test.describe('습관', () => {
  const card = (page, id) => page.locator(`#habitsView [data-repeat-card-item="${id}"]`);
  async function open(page, { notes = [] } = {}) {
    await page.setViewportSize({ width: 1280, height: 900 }); const errors = watch(page); await lateAnswers(page);
    const srv = repeatServer(page, { tracks: [T('a', '가상 독서'), T('w', '가상 근력', { shape: 'sets', cadence: 'weekly_n', per_week: 3, sort: 1 })] }), hn = habitNoteServer(page, notes);
    await openHome(page, { repeatLine: true, beforeLoad: async () => { await hn.install(); await srv.install(); } });
    await page.evaluate(() => window.KPTURouter.go('habits')); await expect(card(page, 'w')).toBeVisible();
    return { s: srv.state, hn, errors };
  }
  async function drop(page, id) {
    await gotoRepeatDetail(page.locator('#habitsView'), id); await page.locator(`#habitsView [data-repeat-edit="${id}"]`).click();
    await page.locator(`#habitsView [data-repeat-edit-box="${id}"]`).getByRole('button', { name: '휴지통으로', exact: true }).click();
  }

  test('되돌리기로 다시 읽는 사이 삭제한 습관이 되살아나지 않는다', async ({ page }) => {
    const { s, errors } = await open(page); await drop(page, 'a'); await expect(card(page, 'a')).toHaveCount(0); const notice = page.locator('.kptu-notice').filter({ hasText: '가상 독서' });
    const answer = await holdAnswer(page, /^GET .*\/app_repeat_tracks\?/, () => notice.getByRole('button', { name: '되돌리기' }).click());
    await drop(page, 'w'); await expect.poll(() => s.tracks.find(t => t.id === 'w').deleted_at).toBeTruthy(); await answer();
    await expect(card(page, 'a')).toBeVisible(); await expect(card(page, 'w')).toHaveCount(0); expect(errors).toEqual([]);
  });

  test('그날 내용: 다시 읽는 사이 삭제한 내용이 되살아나지 않는다', async ({ page }) => {
    const id = '00000000-0000-4000-8000-00000000b001', { hn, errors } = await open(page, { notes: [habitNote(id, 'w', '2026-10-05', '가상 다섯 세트')] });
    await gotoRepeatDetail(page.locator('#habitsView'), 'w'); const line = page.locator('#habitsView [data-hv-note="2026-10-05"]'); await expect(line).toContainText('가상 다섯 세트');
    const answer = await holdAnswer(page, /^GET .*\/app_notes\?.*metadata->habit=not/, () => fire(page, 'kptu:basket-notes-restored'));
    await line.click({ button: 'right' }); await page.locator('#hrpCellMenu').getByRole('button', { name: '내용 삭제' }).click();
    await expect.poll(() => hn.rows.length).toBe(0); await expect(page.locator('body')).toContainText('휴지통으로 옮겼어요'); await answer();
    await expect(page.locator('#habitsView')).not.toContainText('가상 다섯 세트'); expect(errors).toEqual([]);
  });
});

test('의견 칸: 처음 읽기가 겹친 사이 남긴 의견이 늦게 온 옛 답에 사라지지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); const errors = watch(page); await lateAnswers(page);
  const notes = [];
  await openHome(page, { beforeLoad: () => page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_ai_feedback', r => {
    if (r.request().method() === 'GET') return r.fulfill({ json: [...notes].reverse() });
    const b = r.request().postDataJSON(), n = { id: `00000000-0000-4000-8000-00000000500${notes.length}`, place: b.place, kind: b.kind, parent_id: null, body: b.body, active: true, applied: null, created_at: '2026-10-06T00:00:00Z' };
    notes.push(n); return r.fulfill({ status: 201, json: [n] });
  }) });
  const go = v => page.evaluate(v => { void (window.KPTUDeferredFeatures?.openView?.(v) ?? window.KPTURouter.go(v, { source: 'delegated' })); }, v), aside = page.locator('#recsRoot [data-fb-aside]');
  await page.waitForFunction(() => window.KPTURouter && document.querySelector('#appView.kptu-ui-ready'));
  const answer = await holdAnswer(page, /^GET .*\/app_ai_feedback\?/, () => go('recs'));
  await expect(page.locator('#recsView')).toBeVisible({ timeout: 9000 }); // 첫 그림 상한(view-loader.js 4초)이 지나야 열린다
  await go('habits'); await expect(page.locator('#habitsView')).toBeVisible(); await go('recs');
  await aside.locator('[data-fb-input="new"]').fill('가상 의견'); await aside.getByRole('button', { name: '남기기' }).click(); await expect(aside.locator('.fb-note')).toHaveCount(1);
  await answer(); await expect(aside.locator('.fb-note')).toHaveCount(1); expect(errors).toEqual([]);
});

test('조직의 주요 인물: 저장 뒤 다시 읽는 사이 뺀 사람이 되살아나지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 }); const errors = watch(page); await lateAnswers(page);
  let people = ['하나', '둘'].map((n, i) => ({ id: `k${i + 1}`, workspace_id: 'w', organization_id: 'ob', name: `합성인물 ${n}`, match_names: [], sort_order: i + 1, created_at: '2026-09-15T01:00:00Z' }));
  const org = { id: 'ob', workspace_id: 'w', name: '합성 나 지부', active: true, created_by: 'home-test', updated_at: '2026-09-15T01:00:00Z' };
  await openHome(page, { beforeLoad: async () => {
    const route = (t, fn) => page.route(u => u.origin === SB && u.pathname === '/rest/v1/' + t, fn);
    await route('app_suborganizations', r => r.fulfill({ json: [org] })); await route('app_suborganization_assignees', r => r.fulfill({ json: [{ organization_id: 'ob', user_id: 'home-test' }] }));
    for (const t of ['app_suborganization_updates', 'app_documents', 'app_org_key_people_briefs', 'app_meetings']) await route(t, r => r.fulfill({ json: [] }));
    await route('app_org_key_people', r => {
      const m = r.request().method(), id = new URL(r.request().url()).searchParams.get('id')?.replace(/^eq\./, '');
      if (m === 'DELETE') { people = people.filter(p => p.id !== id); return r.fulfill({ status: 204 }); }
      if (m === 'PATCH') { people = people.map(p => p.id === id ? { ...p, ...r.request().postDataJSON() } : p); return r.fulfill({ status: 204 }); }
      return r.fulfill({ json: people });
    });
  } });
  await clickView(page, 'team'); await page.locator('#soOrganizationList [data-so-org="ob"]').click(); await expect(page.locator('#wdTitle')).toHaveText(org.name);
  await page.locator('#wdModal [data-wd-tab="people"]').click(); const chip = id => page.locator(`#wdPeople [data-okp-person="${id}"]`);
  await chip('k1').click({ button: 'right' }); await page.locator('#wdPeople [data-okp-edit="k1"]').click(); await page.locator('#okpName').fill('합성인물 셋');
  const answer = await holdAnswer(page, /^GET .*\/app_org_key_people\?/, () => page.locator('#okpModal [data-okp-save]').click());
  await chip('k2').click({ button: 'right' }); await page.locator('#wdPeople [data-okp-del="k2"]').click(); await page.locator('.kptu-ask').getByRole('button', { name: '빼기' }).click();
  await expect.poll(() => people.length).toBe(1); await expect(chip('k2')).toHaveCount(0); await answer();
  await expect(chip('k1')).toHaveText('합성인물 셋'); await expect(chip('k2')).toHaveCount(0); expect(errors).toEqual([]);
});

test('통화: 다시 읽는 사이 목록에서 삭제한 통화가 되살아나지 않는다', async ({ page }) => {
  await lateAnswers(page); const { db, errors } = await callFixture(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_feed_items', r => {
    if (r.request().method() !== 'PATCH') return r.fallback();
    const row = db.work.find(x => x.id === new URL(r.request().url()).searchParams.get('id').slice(3)); Object.assign(row, r.request().postDataJSON()); return r.fulfill({ json: [row] });
  });
  await clickView(page, 'calls'); const row = id => page.locator(`#callsView [data-cf-row="${id}"]`); await row(W2).click();
  const answer = await holdAnswer(page, /^GET .*\/app_feed_items\?.*source=eq\.call/, () => page.evaluate(() => { void window.KPTUCallFeed.reload(); }));
  await page.locator('#cfDetail [data-cf-more]').click(); await page.locator('#cfMenu').getByRole('button', { name: /^삭제/ }).click();
  await expect(page.locator('#callsView [data-cf-status]')).toContainText('목록에서 삭제했어요'); await expect(row(W2)).toHaveCount(0); await answer();
  await expect(row(W1)).toBeVisible(); await expect(row(W2)).toHaveCount(0); expect(errors).toEqual([]);
});

test('텔레그램 소식: 다시 읽는 사이 삭제한 날 줄이 되살아나지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 }); const errors = watch(page); await lateAnswers(page);
  await openHome(page, { beforeLoad: async () => {
    for (const t of ['app_tg_senders', 'app_tg_day_senders']) await page.route(u => u.origin === SB && u.pathname === '/rest/v1/' + t, r => r.fulfill({ json: [] }));
    await installTgServer(page, { items: telegramRows() });
  } });
  await clickView(page, 'telegram'); const row = page.locator('#telegramView [data-tg-rd="room-b|2026-10-06"]'); await expect(row).toBeVisible(); await settled(page);
  const answer = await holdAnswer(page, /^POST .*\/app_feed_room_day_lines/, () => page.evaluate(() => { void window.KPTUTelegramFeed.reload(); }), { times: 9 });
  await row.click({ button: 'right' }); await page.locator('[data-tg-ract="trash"]').click();
  await expect(page.locator('#telegramView [data-tg-undobar]')).toContainText('삭제했어요'); await expect(row).toHaveCount(0); await answer();
  await expect(page.locator('#telegramView [data-tg-rd="room-a|2026-10-06"]')).toBeVisible(); await expect(row).toHaveCount(0); expect(errors).toEqual([]);
});

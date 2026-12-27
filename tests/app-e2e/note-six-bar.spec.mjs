import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { noteCell } from './helpers/note-view.mjs';

// MENU125b(요청 4688번, 2026-12-17 사용자 결정 안 A, docs/design/approved/menu-six.md): 노트 안 6칸 막대의 자리와 첫 모양.
// ① 폰·폴드: 여섯 칸이 한 줄에 잘리지 않고, [+ 새 노트]는 막대 바로 위 오른쪽 끝이라 어느 칸도 가리지 않으며, 목록 끝까지 내리면 마지막 줄도 가리지 않는다.
// ② 여섯 칸이 모두 그 화면을 연다([저장한 글] 화면이 오류로 아예 안 열리던 회귀).
// ③ 주소로 열기·새로고침·옛 주소: 처음 보인 그림부터 그 보기의 전환 줄이다([폴더|목록|태그]를 보였다가 [밑줄|메모]로 바꾸지 않는다 — AGENTS.md 4절).
// 이름·글은 모두 지어낸 것이고 서버 쓰기는 없다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const NOTES = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, workspace_id: 'w', kind: 'note', title: `가상 노트 ${i}`, raw_text: `가상 노트 ${i}\n첫 줄`, occurred_at: '2026-10-10T01:00:00Z', created_at: '2026-10-10T01:00:00Z', updated_at: `2026-10-10T01:00:${String(i).padStart(2, '0')}Z`, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {} }));
async function serve(page, notes = NOTES) {
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    if (r.request().method() !== 'GET') return r.fulfill({ status: 500, json: {} });
    const q = new URL(r.request().url()).searchParams, kind = q.get('kind');
    return r.fulfill({ json: notes.filter(n => (!kind || kind === 'eq.' + n.kind) && (!q.get('id') || q.get('id') === 'eq.' + n.id)).slice(Number(q.get('offset') || 0)) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [] }));
}
const watch = page => { const errors = []; page.on('pageerror', e => errors.push(e.message)); return errors; };
const box = l => l.evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom }; });
const apart = (a, b) => a.r <= b.x || b.r <= a.x || a.b <= b.y || b.b <= a.y;

for (const width of [360, 412, 700]) test(`[+ 새 노트]는 6칸 막대 바로 위: 어느 칸도·마지막 줄도 가리지 않는다 (${width})`, async ({ page }) => {
  const errors = watch(page);
  await page.setViewportSize({ width, height: 860 });
  await openHome(page);
  await serve(page);
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await page.locator('.nv-switch [data-note-view="list"]').click();
  await expect(page.locator('#noteRows [data-note-row]')).toHaveCount(30);
  const cells = page.locator('[data-read-bar-item]:visible');
  await expect(cells).toHaveText(['노트', '보드', '달력', '밑줄·메모', '읽을 거리', '저장한 글']);
  const add = page.locator('[data-note-new]');
  await expect(add).toBeVisible();
  const bar = await box(page.locator('[data-read-bar]')), plus = await box(add);
  expect(bar.x).toBeGreaterThanOrEqual(0);
  expect(bar.r).toBeLessThanOrEqual(width);
  expect(plus.b).toBeLessThanOrEqual(bar.y); // 막대 위
  expect(bar.y - plus.b).toBeLessThanOrEqual(16); // 바로 위
  expect(width - plus.r).toBeLessThanOrEqual(16); // 오른쪽 끝
  for (const cell of await cells.all()) {
    expect(await cell.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true); // 글자가 잘리지 않음
    // 칸 왼쪽·가운데·오른쪽 어디를 눌러도 그 칸이 눌린다(보이는 칸뿐 아니라 [+]의 44px 누름 범위도 걸리지 않음).
    expect(await cell.evaluate(el => { const r = el.getBoundingClientRect(); return [.1, .5, .9].every(p => el.contains(document.elementFromPoint(r.x + r.width * p, r.y + r.height / 2))); })).toBe(true);
  }
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  const last = await box(page.locator('#noteRows [data-note-row]').last());
  expect(apart(last, await box(add))).toBe(true);
  expect(last.b).toBeLessThanOrEqual(bar.y);
  expect(errors).toEqual([]);
});

// 보드: 판 오른쪽 아래 미니맵 단추(접힘·펼침)도 [+]와 겹치지 않는다.
for (const width of [360, 412, 700]) test(`보드에서 [+ 새 노트]가 판 위 단추를 가리지 않는다 (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 860 });
  await installViewPrefsServer(page, { note_view: 'board', note_boards: [{ id: 'b1a2b3c4', name: '가상 보드' }], note_board: 'b1a2b3c4' });
  await openHome(page);
  await serve(page);
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  const mini = page.locator('[data-nb-mini]'), add = page.locator('[data-note-new]');
  await expect(mini).toBeVisible();
  for (let i = 0; i < 2; i++) {
    expect(apart(await box(mini), await box(add))).toBe(true);
    await page.locator('[data-nb-mini-toggle]').click(); // 접힘 ↔ 펼침
  }
});

for (const width of [412, 1280]) test(`노트 안 6칸이 모두 그 화면을 연다 (${width})`, async ({ page }) => {
  const errors = watch(page);
  await page.setViewportSize({ width, height: 860 });
  await openHome(page);
  await serve(page);
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  const now = () => page.evaluate(() => [window.KPTURouter.current, window.KPTURouter.current === 'basket' ? document.querySelector('[data-note-list]').dataset.notesView : '']);
  for (const [id, view, noteView, panel] of [['board', 'basket', 'board', '#basketView'], ['saved', 'reading', '', '#readingView'], ['calendar', 'basket', 'calendar', '#basketView'],
    ['feed', 'recs', '', '#recsView'], ['marks', 'basket', 'highlight', '#basketView'], ['note', 'basket', 'folder', '#basketView']]) {
    await noteCell(page, id).click();
    await expect.poll(now).toEqual([view, noteView]);
    await expect(page.locator(panel)).toBeVisible();
  }
  expect(errors).toEqual([]);
});

// 처음 보인 그림부터 매 그림마다 보이는 전환 줄(묶음·눌린 단추)과 막대에서 눌린 칸을 적는다.
const watchSwitch = page => page.addInitScript(() => {
  window.__seen = [];
  const shown = e => !!e && e.getClientRects().length > 0;
  const tick = () => {
    const view = document.querySelector('#basketView');
    if (document.querySelector('#appView.kptu-ui-ready') && shown(view) && shown(view.querySelector('[data-note-list]'))) {
      const s = JSON.stringify([[...view.querySelectorAll('[data-nv-group]')].filter(shown).map(g => [g.dataset.nvGroup, g.querySelector('[aria-pressed="true"]')?.dataset.noteView || '']),
        [...document.querySelectorAll('[data-read-bar-item][aria-pressed="true"]')].filter(shown).map(b => b.dataset.readBarItem)]);
      if (window.__seen.at(-1) !== s) window.__seen.push(s);
    }
    requestAnimationFrame(() => setTimeout(tick, 0));
  };
  requestAnimationFrame(() => setTimeout(tick, 0));
});
const GROUP = { folder: ['note', 'note'], list: ['note', 'note'], tag: ['note', 'note'], board: ['', 'board'], calendar: ['', 'calendar'], highlight: ['marks', 'marks'], comment: ['marks', 'marks'] };
for (const width of [412, 1280]) for (const [name, query, nv] of [['밑줄', '?view=basket&pane=note&nv=highlight', 'highlight'], ['메모', '?view=basket&pane=note&nv=comment', 'comment'],
  ['보드', '?view=basket&pane=note&nv=board', 'board'], ['달력', '?view=basket&pane=note&nv=calendar', 'calendar'], ['태그', '?view=basket&pane=note&nv=tag', 'tag'], ['옛 저장한 글 메모 주소', '?view=reading&tab=memos', 'comment']])
  test(`주소로 열기·새로고침: ${name} 전환 줄이 처음부터 그 모양 (${width})`, async ({ page }) => {
    const errors = watch(page);
    await page.setViewportSize({ width, height: 860 });
    await watchSwitch(page);
    const slow = () => page.route(`${SB}/**`, async r => { await new Promise(done => setTimeout(done, 250)); return r.fallback(); }); // 늦는 서버: 목록을 다 읽기 전 그림이 보이게
    await openHome(page, { query, beforeLoad: slow });
    const [group, cell] = GROUP[nv], want = [JSON.stringify([group ? [[group, nv]] : [], width <= 760 ? [cell] : []])];
    const settled = async () => { await expect.poll(() => page.evaluate(() => window.__seen.length)).toBeGreaterThan(0); await page.waitForTimeout(1200); return page.evaluate(() => window.__seen); };
    expect(await settled()).toEqual(want);
    await page.reload();
    await page.locator('#appView.kptu-ui-ready').waitFor();
    expect(await settled()).toEqual(want);
    expect(errors).toEqual([]);
  });

// RC5-01: 여섯 칸 모두에서 — 주소로 바로 열기·새로고침·칸 옮기기 — 전환 줄과 고른 칸이 처음 그림부터 최종 모양이고 한 번도 바뀌지 않는다.
// 위 시험은 노트 목록이 보인 뒤만 본다. 여기서는 앱이 보인 첫 그림부터 어느 화면이든 다 적는다(옛 주소가 [저장한 글]·[폴더|목록|태그]를 먼저 그렸다 바꾸던 회귀).
// 고른 칸 = 폰은 아래 막대, PC는 왼쪽 메뉴 [노트] 아래 줄. 두 폭에서 같은 값으로 본다.
const watchSix = page => page.addInitScript(() => {
  window.__six = [];
  const shown = e => e.getClientRects().length > 0;
  const tick = () => {
    if (document.querySelector('#appView.kptu-ui-ready')) {
      const s = JSON.stringify([[...document.querySelectorAll('[data-nv-group]')].filter(shown).map(g => [g.dataset.nvGroup, g.querySelector('[aria-pressed="true"]')?.dataset.noteView || '']),
        [...document.querySelectorAll('button[data-read-bar-item][aria-pressed="true"], a[data-read-bar-item].active')].filter(shown).map(b => b.dataset.readBarItem)]);
      if (window.__six.at(-1) !== s) window.__six.push(s);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const SIX = { note: [[['note', 'folder']], ['note']], board: [[], ['board']], calendar: [[], ['calendar']], marks: [[['marks', 'highlight']], ['marks']], feed: [[], ['feed']], saved: [[], ['saved']] };
const OPEN = [['노트', 'note', '?view=basket&pane=note'], ['보드', 'board', '?view=basket&pane=note&nv=board'], ['달력', 'calendar', '?view=basket&pane=note&nv=calendar'],
  ['밑줄·메모', 'marks', '?view=basket&pane=note&nv=highlight'], ['읽을 거리', 'feed', '?view=news'], ['저장한 글', 'saved', '?view=reading'],
  ['옛 노트 밑줄 폴더 주소', 'marks', '?view=basket&pane=note&folder=news-hl'], ['옛 저장한 글 밑줄 주소', 'marks', '?view=reading&tab=marks']];
const slowServer = page => page.route(`${SB}/**`, async r => { await new Promise(done => setTimeout(done, 250)); return r.fallback(); });
const sixSeen = async page => { await expect.poll(() => page.evaluate(() => window.__six.length)).toBeGreaterThan(0); await page.waitForTimeout(1200); return page.evaluate(() => window.__six.splice(0).map(s => JSON.parse(s))); };
for (const width of [412, 1280]) {
  for (const [name, cell, query] of OPEN) test(`여섯 칸 주소로 열기·새로고침: ${name} — 전환 줄·고른 칸이 한 번도 안 바뀜 (${width})`, async ({ page }) => {
    const errors = watch(page);
    await page.setViewportSize({ width, height: 860 });
    await watchSix(page);
    await openHome(page, { query, beforeLoad: () => slowServer(page) });
    expect(await sixSeen(page)).toEqual([SIX[cell]]);
    await page.goto(new URL(query, page.url()).href); // 새로고침(처음 적힌 주소 그대로 다시)
    await page.locator('#appView.kptu-ui-ready').waitFor();
    expect(await sixSeen(page)).toEqual([SIX[cell]]);
    await page.reload(); // 앱이 고쳐 쓴 주소로 새로고침
    await page.locator('#appView.kptu-ui-ready').waitFor();
    expect(await sixSeen(page)).toEqual([SIX[cell]]);
    expect(errors).toEqual([]);
  });

  test(`여섯 칸 옮기기: 앞 칸에서 새 칸으로 한 번에 바뀐다 (${width})`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors = watch(page);
    await page.setViewportSize({ width, height: 860 });
    await watchSix(page);
    await openHome(page, { query: '?view=basket&pane=note', beforeLoad: () => slowServer(page) });
    let before = (await sixSeen(page)).at(-1);
    expect(before).toEqual(SIX.note);
    // 노트 화면 안끼리·읽기 화면 ↔ 노트 화면을 모두 지난다(떠날 때 보던 보기와 다른 칸으로 돌아오기 포함).
    for (const id of ['marks', 'board', 'calendar', 'feed', 'marks', 'saved', 'board', 'feed', 'calendar', 'saved', 'note', 'feed', 'note']) {
      await page.evaluate(() => { window.__six.length = 0; });
      await noteCell(page, id).click();
      const seen = await sixSeen(page);
      expect([id, seen.filter((s, i) => i > 0 || JSON.stringify(s) !== JSON.stringify(before))]).toEqual([id, [SIX[id]]]);
      before = SIX[id];
    }
    expect(errors).toEqual([]);
  });
}

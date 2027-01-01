// SAVEDWRITE ①(요청 #4607, 설계 docs/design/saved-write.md, 사용자 결정 12/17 "전부 추천대로"): 저장한 글에 직접 쓴 글.
// - 머리 ＋ 안 두 줄 [주소로 넣기]·[직접 쓰기](A①). [직접 쓰기] = 노트 새 글 큰 창 그대로(B①). 저장하면 노트 한 장 + 서버 함수가 그 노트를 가리키는 줄 하나,
//   목록 맨 위에 평범한 줄(두 번째 자리 '직접 씀', C①)로 들어가고 그 글이 열린다(본문 = 노트 글자, 원래 페이지 ↗ 없음). 알림 [되돌리기] = 줄·노트를 휴지통으로.
// - 직접 쓴 글 칸이 없는 서버(DB 적용 전)면 ＋는 지금처럼 주소 칸을 바로 연다(메뉴 없음).
// - 서버 함수가 거절하면 줄은 생기지 않고 '노트에는 저장했어요' 알림.
// 폰 412·PC 1280. 글은 모두 가짜. 서버는 흉내(owner RLS REST·RPC).
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { noticeText } from './helpers/small-notice.mjs';
import { clickSheetSub } from './helpers/shell-navigation.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const A = 'a7800000-0000-4000-8000-000000000001', NOTE = 'c7800000-0000-4000-8000-000000000001', ROW = 'a7800000-0000-4000-8000-000000000009';
const TITLE = '가상 직접 쓴 글', TEXT = '가상 본문 첫 문단이에요.';

async function server(page, { old = false, refuseAdd = false } = {}) {
  const s = {
    rows: [{ id: A, url: 'https://example.com/a', title: '예시 기사 하나', site: 'example.com', saved_at: '2026-12-16T01:00:00Z', read_at: null, body_state: 'ok', body_at: '2026-12-16T01:00:10Z', business_area_id: null, updated_at: '2026-12-16T01:00:10Z', origin: 'direct', note_id: null, body: '예시 본문.' }],
    notes: [], rpc: [], deletes: [], noteDeletes: [], selects: [],
  };
  const withNote = r => ({ ...r, note: r.note_id ? (s.notes.find(n => n.id === r.note_id) ? { title: s.notes.find(n => n.id === r.note_id).title, raw_text: s.notes.find(n => n.id === r.note_id).raw_text } : null) : null });
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const body = req.postDataJSON?.() ?? null;
    if (p === '/rest/v1/rpc/app_reading_add_note') {
      s.rpc.push(body);
      if (refuseAdd) return ok({ code: '42501', message: 'READING_NOTE_NOT_ALLOWED' }, 403);
      const row = { id: ROW, url: null, title: null, site: null, saved_at: '2026-12-17T03:00:00Z', read_at: '2026-12-17T03:00:00Z', body_state: 'pending', body_at: null, business_area_id: null, updated_at: '2026-12-17T03:00:00Z', origin: 'note', note_id: body.p_note_id, body: null };
      s.rows.unshift(row);
      return ok({ id: ROW, saved_at: row.saved_at, created: true });
    }
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    if (table === 'app_reading_items') {
      const sel = u.searchParams.get('select') || '', id = (u.searchParams.get('id') || '').replace(/^eq\./, '');
      if (method === 'GET') s.selects.push(sel);
      // DB 적용 전 서버: 모르는 칸(note_id·노트 끼워 읽기)을 고르면 거절한다.
      if (method === 'GET' && old && /note/.test(sel)) return ok({ code: '42703', message: 'column app_reading_items.note_id does not exist' }, 400);
      if (method === 'DELETE') { s.deletes.push(id); s.rows = s.rows.filter(r => r.id !== id); return route.fulfill({ status: 204 }); }
      if (method === 'PATCH') { const r = s.rows.find(x => x.id === id); if (r) Object.assign(r, body); return ok(r ? [withNote(r)] : []); }
      const pick = r => { const { body: b, ...rest } = withNote(r); return sel.includes('body') ? { ...rest, body: b } : rest; };
      return ok((id ? s.rows.filter(r => r.id === id) : s.rows).map(pick));
    }
    if (table === 'app_notes' && method === 'POST') {
      const note = { id: NOTE, kind: 'note', title: body.title, raw_text: body.raw_text, metadata: body.metadata || {}, created_at: '2026-12-17T03:00:00Z', updated_at: '2026-12-17T03:00:00Z', archived_at: null };
      s.notes.push(note);
      return ok([note], 201);
    }
    if (table === 'app_notes' && method === 'DELETE') { s.noteDeletes.push((u.searchParams.get('id') || '').replace(/^eq\./, '')); return route.fulfill({ status: 204 }); }
    if (table === 'app_news_highlights') return ok([]);
    return route.fallback();
  });
  return s;
}

async function goReading(page, width) {
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, 'reading');
  } else await page.locator('#appView>.app-nav').getByRole('link', { name: '저장한 글', exact: true }).click();
  await expect(page.locator('#readingView')).toBeVisible();
  await expect(page.locator(`#readingView .rd-row[data-rd-open="${A}"]`)).toBeVisible();
}
const addBtn = page => page.locator('[data-screen-tools] [data-rd-add]:visible');
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [412, 1280]) {
  test(`직접 쓰기 ${width}: ＋ 두 줄 → 노트 새 글 창 → 저장하면 목록 맨 위 '직접 씀' 줄·글 열림`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 900 });
    await openHome(page);
    const s = await server(page);
    await goReading(page, width);
    // 목록을 노트 끼워 읽기와 함께 한 번에 읽는다(따로 두 번 읽지 않음).
    expect(s.selects.some(x => x.includes('note:app_notes(title,raw_text,folder_id:metadata->folder_id,folder:metadata->folder)'))).toBe(true);
    // ＋: 메뉴 두 줄만, 열자마자 그 모양(나중에 줄이 늘거나 바뀌지 않음).
    await addBtn(page).click();
    const menu = page.locator('#rdAddMenu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('button')).toHaveText(['주소로 넣기', '직접 쓰기']);
    await page.waitForTimeout(300);
    await expect(menu.getByRole('button')).toHaveText(['주소로 넣기', '직접 쓰기']);
    // 메뉴 글자는 공용 토큰 크기(--ds-*)를 따른다 — 이 화면 다른 ⋯ 메뉴 항목과 같은 크기.
    const fs = await menu.getByRole('button').first().evaluate(el => getComputedStyle(el).fontSize);
    expect(Number.parseFloat(fs)).toBeGreaterThanOrEqual(12);
    await menu.getByRole('button', { name: '직접 쓰기', exact: true }).click();
    // 노트 새 글 창 그대로(제목 칸 + 본문 + [새 노트로 저장]).
    const win = page.locator('#edWindow');
    await expect(win.locator('.ProseMirror')).toBeVisible();
    // 초점은 그 창 안(노트 새 글 창과 같은 자리 — 본문 칸)에 한 번, 목록·＋로 돌아가지 않는다.
    await expect(win.locator('.ProseMirror')).toBeFocused();
    await page.waitForTimeout(300);
    await expect(win.locator('.ProseMirror')).toBeFocused();
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    await win.locator('[data-edw-title]').fill(TITLE);
    await win.locator('.ProseMirror').click();
    await page.keyboard.insertText(TEXT);
    await win.getByRole('button', { name: '새 노트로 저장' }).click();
    // 노트 한 장 → 서버 함수에 그 노트 id 하나.
    await expect.poll(() => s.rpc.length).toBe(1);
    expect(s.notes).toHaveLength(1);
    expect(s.rpc[0]).toEqual({ p_note_id: NOTE });
    await expect(win).toBeHidden();
    // 목록 맨 위 = 새 줄, 두 번째 자리 '직접 씀'(주소 글과 같은 줄 모양).
    const first = page.locator('#readingView .rd-rows .rd-row').first();
    if (width > 760) {
      await expect(first).toHaveAttribute('data-rd-open', ROW);
      await expect(first.locator('.rd-nm')).toHaveText(TITLE);
      await expect(first.locator('.rd-meta')).toContainText('직접 씀');
      // 두 줄을 한 번에 잰다: 따로 재면 그 사이 목록이 다시 그려져 문서에서 빠진 옛 줄의 높이 0을 읽는다.
      const [mine, other] = await page.evaluate(ids => ids.map(id => document.querySelector(`#readingView .rd-row[data-rd-open="${id}"]`).getBoundingClientRect().height), [ROW, A]);
      expect(mine).toBeGreaterThan(0); expect(Math.abs(mine - other)).toBeLessThanOrEqual(1);
    }
    // 그 글이 열린다: 제목·노트 글자, 원래 페이지 ↗·원문 상태 줄 없음.
    const detail = page.locator('#readingView [data-rd-detail]');
    await expect(detail.locator('.rd-title')).toHaveText(TITLE);
    await expect(detail.locator('[data-rd-prose]')).toContainText(TEXT);
    await expect(detail.locator('.rd-meta-line')).toContainText('직접 씀');
    await expect(detail.locator('a.rd-src')).toHaveCount(0);
    await expect(detail.locator('.ds-doc-fail')).toHaveCount(0);
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    await expect.poll(() => noticeText(page)).toContain('저장한 글에 넣었어요');
  });
  // 되돌리기 알림은 2초만 떠 있다(사용자 결정). 위 시험처럼 여러 가지를 본 뒤 누르면 바쁜 기계에서는 이미 사라져 있으므로 저장하자마자 누르는 시험으로 따로 둔다.
  test(`직접 쓰기 ${width}: 저장 알림 [되돌리기]는 줄과 노트를 휴지통으로`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openHome(page);
    const s = await server(page), win = page.locator('#edWindow'), detail = page.locator('#readingView [data-rd-detail]');
    await goReading(page, width);
    await addBtn(page).click();
    await page.locator('#rdAddMenu').getByRole('button', { name: '직접 쓰기', exact: true }).click();
    await expect(win.locator('.ProseMirror')).toBeFocused();
    await win.locator('[data-edw-title]').fill(TITLE);
    await win.locator('.ProseMirror').click();
    await page.keyboard.insertText(TEXT);
    await win.getByRole('button', { name: '새 노트로 저장' }).click();
    // [되돌리기]: 그 줄과 노트를 휴지통으로(기존 지우기 길 — 줄 DELETE·노트 DELETE).
    await page.locator('.kptu-notice-undo').filter({ hasText: '되돌리기' }).click();
    await expect.poll(() => s.deletes).toEqual([ROW]);
    await expect.poll(() => s.noteDeletes).toEqual([NOTE]);
    // 폰은 되돌리면 앱이 글 보기를 스스로 닫는다(사람이 [‹]를 누르지 않아도 된다).
    if (width <= 760) await expect(detail).toBeHidden();
    await expect(page.locator(`#readingView .rd-row[data-rd-open="${ROW}"]`)).toHaveCount(0);
    await expect(page.locator(`#readingView .rd-row[data-rd-open="${A}"]`)).toBeVisible();
  });
}

test('직접 쓴 글 칸이 없는 서버 1280: ＋는 메뉴 없이 지금처럼 주소 칸', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  const s = await server(page, { old: true });
  await goReading(page, 1280);
  await addBtn(page).click();
  await expect(page.locator('#readingView [data-rd-form] input.rd-url')).toBeVisible();
  await expect(page.locator('#rdAddMenu')).toBeHidden();
  // 노트 칸 없이 다시 읽어 목록은 그대로 그려졌다.
  expect(s.selects.some(x => !x.includes('note'))).toBe(true);
});

test('서버 함수가 거절 412: 줄은 생기지 않고 노트에는 저장했다는 알림', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 412, height: 900 });
  await openHome(page);
  const s = await server(page, { refuseAdd: true });
  await goReading(page, 412);
  await addBtn(page).click();
  await page.locator('#rdAddMenu').getByRole('button', { name: '직접 쓰기', exact: true }).click();
  const win = page.locator('#edWindow');
  await expect(win.locator('.ProseMirror')).toBeVisible();
  await win.locator('[data-edw-title]').fill(TITLE);
  await win.locator('.ProseMirror').click();
  await page.keyboard.insertText(TEXT);
  await win.getByRole('button', { name: '새 노트로 저장' }).click();
  await expect.poll(() => s.rpc.length).toBe(1);
  await expect.poll(() => noticeText(page)).toContain('저장한 글에 넣지 못했어요');
  await expect(page.locator(`#readingView .rd-row[data-rd-open="${ROW}"]`)).toHaveCount(0);
});

// RTB2(2026-12-10 사용자 결정, 요청 3992 "D안인데 전체 추천 아스날 드롭다운 메뉴는 C안처럼 읽을거리에서 바로 나오게 그래서 새 글 12도 한줄로 제대로 보이게"):
// [읽기] 칸 화면은 맨 위 하위 탭 줄([읽을 거리·추천·저장한 글·아스날]) 대신
// MENU125b(2026-12-17 사용자 결정 안 A): 그 막대는 이제 [노트] 안 6칸 [노트 · 보드 · 달력 · 밑줄·메모 · 읽을 거리 · 저장한 글]이고, 밑줄·메모는 노트 화면의 한 칸이다(제목 '노트').
// - 아래 떠 있는 막대 한 줄(폰·펼친 폴드 690 = 노트 보기 막대와 같은 공용 전환 줄 자리).
//   RBP1(2026-12-10 사용자 "pc에서 하단 탭을 보여주면 어떡해"): PC 틀 1280에는 막대가 없고 왼쪽 [노트] 아래 줄 여섯이 같은 일을 한다(read-bar-phone-only.spec.mjs),
// - 머리 제목 '읽을 거리 ▾'(누르면 바로 아래 [전체 · 추천 · 아스날 · 돌아보기] 고르기, 고른 것이 제목에 '추천'), 저장한 글은 고르기 없음,
// - 머리 줄 '읽을 거리 ▾ · 새 글 n · 찾기 · [매체 ▾] · ⋯'은 폰 412에서도 한 줄.
// 옛 주소(?view=recs·arsenal·reading&tab=marks)는 새 자리로, 뒤로가기 = 앞 화면, 막대는 하단바에 가리지 않는다. 글·주소·이름은 모두 예시(가짜 서버).
import { test, expect } from '@playwright/test';
import { asUser } from './helpers/session-login.mjs'; // 시험 도구가 full_app(돌아보기 = 읽을 거리 고르기 넷째 칸, P11)을 더하지 않는 진짜 새 계정
import { openHome } from './helpers/home-entry.mjs';
import { start } from './helpers/news-server.mjs';
import { clickSheetSub, openReadPlace, navClick } from './helpers/shell-navigation.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { readRows, readPicked } from './helpers/read-switch.mjs';
import { noteViewOpen, NOTE_CELLS, NOTE_CELLS_NO_FEED } from './helpers/note-view.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const id = n => `a6848000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const WIDTHS = [412, 690, 1280];
const phone = width => width <= 760;

async function readingServer(page) {
  const rows = Array.from({ length: 25 }, (_, i) => ({
    id: id(i + 1), url: `https://example.com/${i + 1}`, title: `예시 글 ${i + 1}`, site: 'example.com',
    saved_at: `2026-11-2${i % 3}T0${i % 9}:00:00Z`, read_at: i === 24 ? '2026-11-21T02:00:00Z' : null, body_state: 'ok',
    body_at: '2026-11-21T01:00:10Z', business_area_id: null, updated_at: '2026-11-21T01:00:10Z',
  }));
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.pathname !== '/rest/v1/app_reading_items') return route.fallback();
    const one = (u.searchParams.get('id') || '').replace(/^eq\./, '');
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    if (req.method() === 'PATCH') { const r = rows.find(x => x.id === one); if (r) Object.assign(r, req.postDataJSON()); return ok(r ? [r] : []); }
    return ok(one ? rows.filter(x => x.id === one) : rows);
  });
}

const bar = page => page.locator('[data-read-bar]:visible');
// 누르는 칸: 폰 = 아래 막대 칸, PC = 왼쪽 [읽기] 아래 줄(같은 data-read-bar-item, 같은 길).
const barItem = (page, item) => page.locator(`[data-read-bar-item="${item}"]:visible`);
const pick = page => page.locator('[data-read-pick]:visible');
// 머리 제목 칸: 폰은 앱 머리 이름 칸, PC 틀은 맨 위 위치 줄의 '지금 화면'.
const title = (page, width) => page.locator(phone(width) ? '[data-mobile-view-name]' : '[data-topline-where] li:last-child');
const current = page => page.evaluate(() => window.KPTURouter?.current);
const box = async l => { const b = await l.boundingBox(); expect(b).not.toBeNull(); return b; };

// RLB1(2026-12-10 사용자 결정, 요청 4014): 머리 제목 글자는 네 화면 모두 '읽기', 읽을 거리 칸(전체·추천·아스날·돌아보기)만 옆 작은 고르기 단추에 고른 이름.
// viewName: 읽을 거리 칸이면 고른 이름('전체'·'추천'·'아스날'·'돌아보기'), 저장한 글·밑줄·메모면 고르기 없음('').
async function titleState(page, width, viewName) {
  if (viewName === '노트') { await expect(title(page, width)).toContainText('노트'); await expect(pick(page)).toHaveCount(0); return; } // MENU125b: 노트 화면 안 칸
  await expect(title(page, width).locator('.read-title-name')).toHaveText('읽기');
  if (['전체', '추천', '아스날', '돌아보기'].includes(viewName)) await expect(title(page, width).locator('[data-read-pick]')).toHaveText(viewName);
  else await expect(title(page, width).locator('[data-read-pick]')).toHaveCount(0);
}

async function barState(page, width, { pressed, viewName }) {
  await expect(page.locator('[data-menu-sub-tabs]')).toHaveCount(0); // 맨 위 하위 탭 줄 없음
  await expect(readRows(page)).toHaveText(NOTE_CELLS);
  await expect(readPicked(page)).toHaveText([pressed]);
  await titleState(page, width, viewName);
  if (!phone(width)) { await expect(page.locator('[data-read-bar]')).toHaveCount(0); return; } // RBP1: PC 틀은 막대 없음
  await expect(bar(page)).toHaveCount(1);
  await expect(bar(page)).toHaveClass(/(^|\s)ds-seg(\s|$)/);
  // 막대는 화면 안, 하단바·화면 밖에 가리지 않는다.
  const b = await box(bar(page)), vh = page.viewportSize().height;
  expect(b.y + b.height).toBeLessThanOrEqual(vh + 0.5);
  const tabs = await box(page.locator('.mobile-tabs'));
  expect(b.y + b.height).toBeLessThanOrEqual(tabs.y + 0.5);
  expect(b.y + b.height).toBeGreaterThan(tabs.y - 4); // 하단바 바로 위(공용 전환 줄 자리)
}

for (const width of WIDTHS) {
  test(`${width}: 읽을 거리 — 아래 막대 여섯 칸, 맨 위 탭 줄 없음, 제목 '읽을 거리 ▾' 고르기 [전체·추천·아스날·돌아보기], 머리 줄 한 줄, 뒤로가기`, async ({ page }) => {
    test.setTimeout(120000);
    const { errors } = await start(page, width);
    if (phone(width)) { await page.locator('#mobileMenuTab').click(); await clickSheetSub(page, 'outside'); }
    else { await navClick(page.locator('#appView>.app-nav [data-nav-sub="note"] [data-read-bar-item="feed"]')); await openReadPlace(page, 'outside'); }
    await expect(page.locator('#outsideView')).toBeVisible();
    await expect(page.locator('#outsideView .os-tabs')).toHaveCount(0); // 화면 안 [글|밑줄|메모] 탭 줄도 없음
    await barState(page, width, { pressed: '읽을 거리', viewName: '전체' });
    await pickNowGroup(page, 'media');
    await expect(page.locator('[data-sf-note="outside"]')).toHaveText('새 글 2');

    // 머리 줄 한 줄: 제목 단추·새 글 수·[매체 ▾]·⋯가 한 줄에(높이 검사), 제목·새 글 수는 잘리지 않는다.
    const t = await box(pick(page)), note = await box(page.locator('[data-sf-note="outside"]:visible'));
    const media = await box(page.locator('[data-nw-media]:visible')), more = await box(page.locator('[data-os-more]:visible'));
    if (phone(width)) {
      const head = await box(page.locator('.mobile-shell-header'));
      expect(head.height).toBeLessThanOrEqual(48);
      for (const r of [t, note, media, more]) { expect(r.y).toBeGreaterThanOrEqual(head.y - 1); expect(r.y + r.height).toBeLessThanOrEqual(head.y + head.height + 1); }
      expect(more.x + more.width).toBeLessThanOrEqual(width + 0.5);
    } else {
      expect(t.height).toBeLessThanOrEqual(36);
      expect(Math.abs((media.y + media.height / 2) - (more.y + more.height / 2))).toBeLessThan(4);
    }
    expect(t.height).toBeLessThan(30); expect(note.height).toBeLessThan(30);
    expect(await pick(page).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await page.locator('[data-sf-note="outside"]:visible').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // 제목을 누르면 바로 아래에 [전체 · 추천 · 아스날 · 돌아보기](지금 칸 표시). 고른 것이 제목에 보인다.
    await pick(page).click();
    const menu = page.locator('#readPickMenu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('button')).toHaveText(['전체', '추천', '아스날', '돌아보기']);
    await expect(menu.locator('[aria-pressed="true"]')).toHaveText('전체');
    const m = await box(menu), tb = await box(pick(page));
    expect(m.y).toBeGreaterThanOrEqual(tb.y + tb.height - 1);
    expect(m.x).toBeLessThan(tb.x + tb.width);
    await menu.locator('[data-read-pick-view="recs"]').click();
    await expect.poll(() => current(page)).toBe('recs');
    await barState(page, width, { pressed: '읽을 거리', viewName: '추천' });
    await pick(page).click();
    await page.locator('#readPickMenu [data-read-pick-view="arsenal"]').click();
    await expect.poll(() => current(page)).toBe('arsenal');
    await barState(page, width, { pressed: '읽을 거리', viewName: '아스날' });

    // 뒤로가기 = 앞 화면(추천 → 읽을 거리).
    await page.goBack();
    await expect.poll(() => current(page)).toBe('recs');
    await titleState(page, width, '추천');
    await page.goBack();
    await expect.poll(() => current(page)).toBe('outside');
    await titleState(page, width, '전체');
    // 아래 막대 [읽을 거리]는 늘 추천으로(P10 — 전체를 보다 저장한 글에 갔다 와도).
    await barItem(page, 'saved').click();
    await expect.poll(() => current(page)).toBe('reading');
    await pick(page).count().then(n => expect(n).toBe(0)); // 저장한 글은 고르기 없음
    await barItem(page, 'feed').click();
    await expect.poll(() => current(page)).toBe('recs');
    expect(errors).toEqual([]);
  });

  test(`${width}: 저장한 글·밑줄·메모 — 막대로 전환, 저장한 글 안 거르기는 [전체|안 읽음]만, 뒤로가기 = 앞 화면`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 860 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openHome(page);
    await readingServer(page);
    if (phone(width)) { await page.locator('#mobileMenuTab').click(); await clickSheetSub(page, 'outside'); }
    else { await navClick(page.locator('#appView>.app-nav [data-nav-sub="note"] [data-read-bar-item="feed"]')); await openReadPlace(page, 'outside'); }
    await expect.poll(() => current(page)).toBe('outside');

    await barItem(page, 'saved').click();
    await expect.poll(() => current(page)).toBe('reading');
    await barState(page, width, { pressed: '저장한 글', viewName: '' });
    const list = page.locator('#readingView [data-rd-list]');
    await expect(list.locator('.rd-row')).toHaveCount(25);
    await expect(list.locator('.rd-switch .ds-seg-btn')).toHaveText(['전체', '안 읽음 24']);

    await noteViewOpen(page, 'highlight');
    await barState(page, width, { pressed: '밑줄·메모', viewName: '노트' });
    await expect.poll(() => new URL(page.url()).searchParams.get('nv')).toBe('highlight');
    await expect(page.locator('#basketView')).toBeVisible();
    await expect(page.locator('#readingView')).toBeHidden();

    await noteViewOpen(page, 'comment');
    await barState(page, width, { pressed: '밑줄·메모', viewName: '노트' });
    await expect.poll(() => new URL(page.url()).searchParams.get('nv')).toBe('comment');

    await barItem(page, 'saved').click();
    await barState(page, width, { pressed: '저장한 글', viewName: '' });
    await expect.poll(() => new URL(page.url()).searchParams.get('tab')).toBe(null);
    await expect(list.locator('.rd-row')).toHaveCount(25);
    // 목록 마지막 줄이 막대에 가리지 않는다(끝까지 내렸을 때 — 막대가 있는 폰 틀).
    if (phone(width)) {
      // SPL1 두칸따로(2026-12-12 사용자 요청 4264번): 두 칸 보기(600px~)의 목록은 자기 칸 안에서 스크롤한다 — 칸과 화면을 모두 끝까지 내린다.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await list.evaluate(e => { const p = e.closest('.kptu-follow-pane') || e; p.scrollTop = p.scrollHeight; });
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const last = await box(list.locator('.rd-row').last()), b = await box(bar(page));
      expect(last.y + last.height).toBeLessThanOrEqual(b.y + 0.5);
    }

    // 노트 화면 안 보기 바꾸기([밑줄]→[메모])는 기록 칸을 늘리지 않는다 — 뒤로가기 한 번 = 앞 화면(노트 [메모]), 두 번 = 저장한 글, 세 번 = 읽을 거리.
    for (const [view, nv] of [['basket', 'comment'], ['reading', null], ['outside', null]]) {
      await page.goBack();
      await expect.poll(() => page.evaluate(() => [window.KPTURouter.current, new URL(location.href).searchParams.get('nv')])).toEqual([view, nv]);
    }
    // 다른 화면에서 막대 [밑줄·메모]를 누르면 마지막으로 본 쪽(메모)으로 바로.
    await barItem(page, 'marks').click();
    await expect.poll(() => current(page)).toBe('basket');
    await barState(page, width, { pressed: '밑줄·메모', viewName: '노트' });
    await expect(page.locator('.nv-switch [data-note-view="comment"]')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });
}

// 이슈 3383(12/23): 다시 들어온 [밑줄·메모]에서 목록 읽기가 다른 읽기(형광 줄)보다 늦고 목록이 전과 같으면 다시 그리는 일이 없어, 왼쪽 메뉴가 '노트' 줄에 남고 주소에도 보기(nv)가 없었다.
// 목록 답을 붙들어 그 순간을 고정한다: 누른 자리에서 바로 그 칸이고 '노트'를 거치지 않으며, 목록이 온 뒤에도 그대로다.
for (const width of [412, 1280]) test(`${width}: 다른 화면에서 [밑줄·메모]로 다시 들어오면 목록을 읽기 전부터 그 칸이 켜지고 주소도 그 보기다`, async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await start(page, width);
  await openHome(page);
  await readingServer(page);
  let asked = 0, held = null, open = () => {};
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async route => {
    if (held && route.request().method() === 'GET') { asked++; await held; }
    return route.fallback();
  });
  if (phone(width)) { await page.locator('#mobileMenuTab').click(); await clickSheetSub(page, 'outside'); }
  else { await navClick(page.locator('#appView>.app-nav [data-nav-sub="note"] [data-read-bar-item="feed"]')); await openReadPlace(page, 'outside'); }
  await expect.poll(() => current(page)).toBe('outside');
  await noteViewOpen(page, 'comment');
  await expect(page.locator('.nv-switch [data-note-view="comment"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#basketView [data-note-list-status]')).toBeEmpty(); // 처음 읽기가 끝났다
  await expect.poll(() => new URL(page.url()).searchParams.get('nv')).toBe('comment');
  await barItem(page, 'saved').click();
  await expect.poll(() => current(page)).toBe('reading');
  await expect(readPicked(page)).toHaveText(['저장한 글']);

  held = new Promise(done => { open = done; });
  const row = phone(width) ? '[data-read-bar] [aria-pressed="true"]' : '#appView > .app-nav [data-nav-sub="note"] .nav-sub-btn[aria-current]';
  await page.evaluate(sel => { // 그려진 화면마다 켜진 칸
    const seen = window.__picked = [];
    const look = () => { const t = document.querySelector(sel)?.textContent || ''; if (t && seen.at(-1) !== t) seen.push(t); requestAnimationFrame(look); };
    look();
  }, row);
  await barItem(page, 'marks').click();
  await expect.poll(() => current(page)).toBe('basket');
  await expect.poll(() => asked).toBeGreaterThan(0);
  await barState(page, width, { pressed: '밑줄·메모', viewName: '노트' });
  expect(new URL(page.url()).searchParams.get('nv')).toBe('comment');
  open(); held = null;
  await expect(page.locator('#basketView #noteRows')).toBeVisible();
  await barState(page, width, { pressed: '밑줄·메모', viewName: '노트' });
  expect(await page.evaluate(() => window.__picked)).toEqual(['저장한 글', '밑줄·메모']);
  expect(errors).toEqual([]);
});

for (const [query, view, pressed, name] of [
  ['?view=recs', 'recs', '읽을 거리', '추천'],
  ['?view=arsenal', 'arsenal', '읽을 거리', '아스날'],
  ['?view=news', 'outside', '읽을 거리', '전체'],
  ['?view=review', 'review', '읽을 거리', '돌아보기'],
  ['?view=reading', 'reading', '저장한 글', ''],
  ['?view=reading&tab=marks', 'basket', '밑줄·메모', '노트'],
  ['?view=reading&tab=memos', 'basket', '밑줄·메모', '노트'],
]) for (const width of [412, 1280]) test(`옛 주소 ${query} ${width}: 새 자리(막대 '${pressed}' · 제목 ${name || '읽기'})로 열린다`, async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width, height: 860 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page, { query });
  await readingServer(page);
  await expect.poll(() => current(page)).toBe(view);
  await barState(page, width, { pressed, viewName: name });
  expect(errors).toEqual([]);
});

test('운영자 기능이 없는 사람: 아래 막대에 읽을 거리 칸만 없음, 제목 고르기 없음', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  asUser(page); await openHome(page, { features: [], menuLayout: null, query: '?view=reading' });
  await readingServer(page);
  await expect.poll(() => current(page)).toBe('reading');
  await expect(bar(page).locator('.ds-seg-btn')).toHaveText(NOTE_CELLS_NO_FEED);
  await expect(pick(page)).toHaveCount(0);
  await expect(page.locator('[data-mobile-view-name] .read-title-name')).toHaveText('읽기');
});

// RULE-한번에그리기(AGENTS.md 4절): 화면이 처음 보인 순간부터 아래 막대 칸 수·눌린 칸·제목이 최종 모양(늦게 생기거나 바뀌지 않음).
for (const width of [412, 690]) test(`처음 열 때 한 번에 최종 모양 ${width}: 막대 칸·눌린 칸·제목이 보인 뒤 바뀌지 않는다`, async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width, height: 860 });
  await page.addInitScript(() => {
    window.__rbSeen = [];
    const look = () => {
      const b = document.querySelector('[data-read-bar]');
      if (!b || !b.getClientRects().length || document.querySelector('#appView:not(.kptu-ui-ready)')) return;
      const t = document.querySelector('[data-read-pick]') || document.querySelector('[data-mobile-view-name]');
      const v = `${b.querySelectorAll('.ds-seg-btn').length}|${b.querySelector('[aria-pressed="true"]')?.textContent}|${t?.textContent || ''}`;
      if (window.__rbSeen.at(-1) !== v) window.__rbSeen.push(v);
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await openHome(page, { query: '?view=recs' });
  await expect.poll(() => current(page)).toBe('recs');
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__rbSeen)).toEqual(['6|읽을 거리|추천']);
});

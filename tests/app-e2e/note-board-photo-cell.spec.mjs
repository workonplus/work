import { test, expect } from '@playwright/test';
import { boardFixture, SB } from './helpers/note-board-fixture.mjs';

// BOARD-사진칸(요청 3642 ⑤, 사용자 결정 2026-12-11 (나), standard-interactions.md B28). 이름·글은 지어낸 것.
// [이미지] › 출처 줄([이 기기] [원드라이브]) › [원드라이브] = 사진 고르기 창 → 고른 사진마다 노트 없는 사진 칸(판 칸 표 kind photo, 사진은 가리키기만).
// 노트를 만들지 않는다(노트 표에 쓰기 없음), Ctrl+D 복제 = 같은 사진을 가리키는 칸 하나 더, F2(두 번 누름) = 크게 보기.
// 원드라이브 사진 목록은 서버 흉내(Edge onedrive-photos 'library'), 그림 요청은 실패로 둔다(칸은 회색·↻ — 칸 자체는 그대로).
test.describe.configure({ timeout: 60000 });
const BID = 'bk121400';
const ITEMS = [
  { id: '01AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1', name: '바다.jpg', day: '2026-12-01', taken_at: '2026-12-01T03:00:00Z', kind: 'photo' },
  { id: '01AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA2', name: '산.jpg', day: '2026-11-30', taken_at: '2026-11-30T03:00:00Z', kind: 'photo' },
];
const posts = calls => calls.filter(c => c.method === 'POST').map(c => c.body);

test('PC: [이미지] › [원드라이브] 고르기 창 → 사진 두 장 = 노트 없는 사진 칸 두 개, Ctrl+D = 같은 사진 칸 하나 더, F2 = 크게 보기 (1280)', async ({ page }) => {
  const odCalls = [], noteWrites = [];
  page.on('request', r => { if (r.url().startsWith(SB + '/rest/v1/app_notes') && r.method() !== 'GET') noteWrites.push(r.method()); });
  const { errors, textCalls, rows } = await boardFixture(page, 1280, { bid: BID });
  // 뒤에 건 길이 먼저 받는다 — 시험 서버의 공용 Edge 흉내보다 뒤에 건다.
  await page.route(SB + '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON() || {}; odCalls.push(body.action);
    if (body.action === 'library') return r.fulfill({ json: { items: ITEMS, next_cursor: null } });
    return r.fulfill({ status: 503, json: { error: 'od_unavailable' } });
  });
  await page.locator('[data-nb-add-image]').click();
  const row = page.locator('[data-nb-insert="image"]');
  await expect(row).toBeVisible();
  await expect(row.locator('[data-nb-add-photo]')).toHaveText(['이 기기', '원드라이브']);
  await row.locator('[data-nb-add-photo="onedrive"]').click();
  const dlg = page.locator('dialog.nb-ppick');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-ppick-key]')).toHaveCount(2);
  expect(odCalls).toContain('library');
  await expect(dlg.locator('[data-ppick-ok]')).toBeDisabled();
  // 마우스로 끌면 지나간 사진이 함께 바뀌고(첫 칸이 고른 칸이면 모두 풀림), Shift+누르기는 앞에 누른 칸부터.
  const sweep = async () => { const [a, b] = await Promise.all([0, 1].map(i => dlg.locator('[data-ppick-key]').nth(i).boundingBox())); await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 30, b.y + 20, { steps: 5 }); await page.mouse.up(); };
  await sweep(); await expect(dlg.locator('[data-ppick-ok]')).toHaveText('넣기 2'); await sweep(); await expect(dlg.locator('[data-ppick-ok]')).toHaveText('넣기');
  await dlg.locator('[data-ppick-key]').nth(0).click();
  await dlg.locator('[data-ppick-key]').nth(1).click({ modifiers: ['Shift'] });
  await expect(dlg.locator('[data-ppick-ok]')).toHaveText('넣기 2');
  await dlg.locator('[data-ppick-ok]').click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(() => posts(textCalls).length).toBe(2);
  expect(posts(textCalls).map(b => [b.board_id, b.kind, b.photo_src, b.photo_key, b.body])).toEqual(ITEMS.map(it => [BID, 'photo', 'onedrive', it.id, '']));
  const cells = page.locator('[data-nb-texts] [data-nb-text][data-kind="photo"]');
  await expect(cells).toHaveCount(2);
  await expect(page.getByText('사진 2장을 넣었어요')).toBeVisible();
  await expect(page.locator('[data-nb-sel-count]')).toHaveText('2개 선택');
  expect(noteWrites).toEqual([]); // 노트는 만들지 않는다
  expect(rows).toHaveLength(1);
  // 사진 칸 하나를 골라 Ctrl+D = 같은 사진을 가리키는 칸 하나 더
  await page.keyboard.press('Escape');
  await cells.first().locator('.nb-tx').focus();
  await page.keyboard.press('Control+d');
  await expect.poll(() => posts(textCalls).length).toBe(3);
  expect(posts(textCalls)[2]).toMatchObject({ kind: 'photo', photo_src: 'onedrive', photo_key: ITEMS[0].id });
  // 막대: 사진 칸은 글·색·모양·가지 단추 없음
  const bar = page.locator('[data-note-board] .nb-node-bar');
  await expect(bar).toBeVisible();
  await expect(bar.locator('[data-nb-bar-edit]')).toBeHidden();
  await expect(bar.locator('[data-nb-font="1"]')).toBeHidden();
  // F2 = 크게 보기(공용 크게 보기 창)
  await page.keyboard.press('F2');
  await expect(page.locator('.basket-photo-stage')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.basket-photo-stage')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('PC: 고르기 창 [취소]·Esc = 아무것도 넣지 않음 (1280)', async ({ page }) => {
  const { errors, textCalls } = await boardFixture(page, 1280, { bid: BID });
  await page.route(SB + '/functions/v1/onedrive-photos', r => r.fulfill({ json: { items: ITEMS, next_cursor: null } }));
  await page.locator('[data-nb-add-image]').click();
  await page.locator('[data-nb-add-photo="onedrive"]').click();
  const dlg = page.locator('dialog.nb-ppick');
  await expect(dlg.locator('[data-ppick-key]')).toHaveCount(2);
  await dlg.locator('[data-ppick-key]').first().click();
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  await page.locator('[data-nb-add-image]').click();
  await page.locator('[data-nb-add-photo="onedrive"]').click();
  await dlg.locator('[data-ppick-cancel]').click();
  await expect(dlg).toHaveCount(0);
  expect(posts(textCalls)).toEqual([]);
  expect(errors).toEqual([]);
});

// 검증 판정 남은 문제(PR 4162): 아래 줄 [더 보기]·[취소]·[넣기]가 공용 아이콘 단추(32×32)라 글자가 세로로 꺾였다.
// 창 아래 버튼 줄 공용 부품(UI-창아래버튼통일 — 높이 --ds-compact-height-sm, [취소]·[더 보기]는 글자, [넣기]만 채움)으로, 한 줄·글자보다 좁지 않게.
for (const width of [1280, 412]) {
  test(`고르기 창 아래 줄 [더 보기]·[취소]·[넣기] = 창 아래 버튼 줄 부품, 한 줄 (${width})`, async ({ page }) => {
    const { errors } = await boardFixture(page, width, { bid: BID });
    await page.route(SB + '/functions/v1/onedrive-photos', r => r.fulfill({ json: { items: ITEMS, next_cursor: 'next1' } }));
    await page.locator('[data-nb-add-image]').click();
    await page.locator('[data-nb-add-photo="onedrive"]').click();
    const dlg = page.locator('dialog.nb-ppick');
    await expect(dlg.locator('[data-ppick-key]')).toHaveCount(2);
    await expect(dlg.locator('[data-ppick-more]')).toBeVisible();
    await dlg.locator('[data-ppick-key]').first().click();
    const look = await dlg.locator('[data-ppick-more], [data-ppick-cancel], [data-ppick-ok]').evaluateAll(bs => {
      const sm = getComputedStyle(document.documentElement).getPropertyValue('--ds-compact-height-sm').trim();
      return bs.map(b => {
        const s = getComputedStyle(b), r = document.createRange(); r.selectNodeContents(b);
        const lines = new Set([...r.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top))).size;
        return { text: b.textContent.trim(), h: s.height, sm, lines, fits: b.scrollWidth <= b.clientWidth + 1, border: s.borderTopWidth, filled: s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent', icon: b.classList.contains('icon-btn') };
      });
    });
    expect(look.map(l => l.text)).toEqual(['더 보기', '취소', '넣기 1']);
    for (const l of look) {
      expect(l, l.text).toMatchObject({ h: l.sm, lines: 1, fits: true, border: '0px', icon: false });
    }
    expect(look.map(l => l.filled)).toEqual([false, false, true]); // 주 동작 [넣기]만 채움
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

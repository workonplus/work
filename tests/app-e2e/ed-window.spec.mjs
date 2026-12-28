import {test, expect} from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import {openHome} from './helpers/home-entry.mjs';
// ED③-창: the new write window (app/ed-window.js), opened by the test only (no button opens it yet). The test entry is the app page
// itself: the real shell, router, bottom tabs and back handling, with the window imported and opened by a script. 390 phone and 1280 PC.
const LINES = '2026.10.21. 교섭\n- 사측 안 제시\n\n다음 주 재교섭';
const win = page => page.locator('#edWindow');
const input = page => win(page).getByRole('textbox', {name: '본문'});
const plainOf = page => page.evaluate(async () => (await import('/app/ed-text.mjs')).toPlain(window.__edw.editor.getValue()));
const saves = page => page.evaluate(() => window.__saves);
const closed = page => page.evaluate(() => window.__closed);
const sheetPick = (page, id, name) => page.locator(id).getByRole('button', {name, exact: true}).click();

async function start(page, {width, doc = null, text = '', limit = 0, textOnly = false, draft = false, backKeeps = false}) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width, height: width < 700 ? 844 : 800});
  await openHome(page);
  await page.evaluate(async o => {
    const m = await import('/app/ed-window.js');
    window.__saves = []; window.__closed = [];
    window.__edw = m.openEdWindow({title: '시험 쓰기', doc: o.doc, text: o.text, limit: o.limit, textOnly: o.textOnly, draft: o.draft, backKeeps: o.backKeeps,
      save: {run: async r => { window.__saves.push(r); return {ok: true}; }}, onClose: r => { window.__closed.push(r); }});
    await window.__edw.ready;
  }, {doc, text, limit, textOnly, draft, backKeeps});
  await expect(win(page)).toBeVisible();
  await expect(input(page)).toBeVisible();
  return errors;
}
// A small box of the editor: the 정렬 list on PC, the 글자 group list on a phone.
const openBox = async (page, width) => {
  const name = width < 700 ? '글자 서식 선택' : '정렬 선택';
  await win(page).locator('.ed-tools').getByRole('button', {name, exact: true}).click();
  await expect(win(page).locator('.ed-pop:visible').first()).toBeVisible();
};
const doc = (...content) => ({v: 'ed1', doc: {type: 'doc', content}});
const para = (text) => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const table = {type: 'table', content: [0, 1].map(r => ({type: 'table_row', content: [0, 1].map(c => ({type: r ? 'table_cell' : 'table_header', attrs: {}, content: [para(`${r}${c}`)]}))}))};

for (const width of [390, 1280]) {
  test.describe(`새 쓰기 창 ${width}`, () => {
    test.use({hasTouch: width < 700});

    test('열기: 옛 글자가 줄바꿈 그대로 열리고 글자를 다시 뽑아도 같음(빈 줄이 늘지 않음)', async ({page}) => {
      const errors = await start(page, {width, text: LINES});
      await expect(win(page).locator('.ed-input p')).toHaveCount(2);
      expect(await plainOf(page)).toBe(LINES);
      await expect(win(page).locator('h2')).toHaveText('시험 쓰기');
      // The head: ✕ then export at the right end; [취소][저장] are the bottom row (UI-저장자리).
      await expect(win(page).locator('.ed-window-head > button')).toHaveCount(2);
      expect(errors).toEqual([]);
    });

    test('열었다 안 수정하고 닫으면 저장 콜백을 부르지 않음(× 와 저장 아이콘 모두)', async ({page}) => {
      await start(page, {width, text: LINES});
      await win(page).getByRole('button', {name: '닫기', exact: true}).click();
      await expect(win(page)).toHaveCount(0);
      expect(await saves(page)).toEqual([]);
      expect((await closed(page))[0]).toMatchObject({saved: false, changed: false, text: LINES});
      // Save icon without a change: closes, still no save.
      await page.evaluate(async o => { const m = await import('/app/ed-window.js'); window.__edw = m.openEdWindow({text: o, save: {run: async r => { window.__saves.push(r); return {ok: true}; }}}); await window.__edw.ready; }, LINES);
      await win(page).getByRole('button', {name: '저장', exact: true}).click();
      await expect(win(page)).toHaveCount(0);
      expect(await saves(page)).toEqual([]);
    });

    test('수정하고 저장: 서식과 글자를 함께 넘기고 창이 닫힘, 글자만 저장이면 서식은 null', async ({page}) => {
      await start(page, {width, text: LINES});
      await input(page).click();
      await page.keyboard.press('Control+End');
      await page.keyboard.type('!');
      await win(page).getByRole('button', {name: '저장', exact: true}).click();
      await expect(win(page)).toHaveCount(0);
      const [one] = await saves(page);
      expect(one.text).toBe(LINES + '!');
      expect(one.value.v).toBe('ed1');
      expect(one.textOnly).toBe(false);
      expect((await closed(page))[0]).toMatchObject({saved: true, changed: false});
    });

    test('글자만 저장 모드: 안내가 보이고 저장에는 글자만 가고 서식은 null', async ({page}) => {
      await start(page, {width, text: '', textOnly: true, draft: true});
      await expect(win(page).locator('.ed-window-note')).toBeVisible();
      await input(page).click();
      await page.keyboard.type('요약 글');
      await win(page).getByRole('button', {name: '저장', exact: true}).click();
      await expect(win(page)).toHaveCount(0);
      const [one] = await saves(page);
      expect(one).toMatchObject({text: '요약 글', value: null, textOnly: true});
    });

    test('글자 한도: 넘으면 안내하고 저장하지 않으며 창은 그대로, 한도 안으로 줄이면 저장됨', async ({page}) => {
      await start(page, {width, text: '', limit: 5, draft: true});
      await input(page).click();
      await page.keyboard.type('가나다라마바사아');
      await win(page).getByRole('button', {name: '저장', exact: true}).click();
      await expect(win(page).locator('.ed-window-status')).toContainText('5자까지');
      await expect(win(page)).toBeVisible();
      expect(await saves(page)).toEqual([]);
      await input(page).click();
      await page.keyboard.press('Control+End');
      for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
      await win(page).getByRole('button', {name: '저장', exact: true}).click();
      await expect(win(page)).toHaveCount(0);
      expect((await saves(page))[0].text).toBe('가나다라마');
    });

    test('수정한 글을 ×로 닫으면 "저장하지 않고 닫을까요?"를 묻고, 계속 쓰기는 그대로·닫기는 저장 없이 닫힘', async ({page}) => {
      await start(page, {width, text: LINES});
      await input(page).click();
      await page.keyboard.type('수정');
      await win(page).getByRole('button', {name: '닫기', exact: true}).click();
      await expect(page.locator('#edwCloseSheet')).toBeVisible();
      await sheetPick(page, '#edwCloseSheet', '계속 쓰기');
      await expect(win(page)).toBeVisible();
      await win(page).getByRole('button', {name: '닫기', exact: true}).click();
      await sheetPick(page, '#edwCloseSheet', '저장하지 않고 닫기');
      await expect(win(page)).toHaveCount(0);
      expect(await saves(page)).toEqual([]);
      expect((await closed(page))[0]).toMatchObject({saved: false, changed: true});
      expect((await closed(page))[0].text).toContain('수정');
    });

    test('뒤로 가기: 안쪽 작은 상자가 열려 있으면 상자만 닫히고, 한 번 더 누르면 창이 닫힘', async ({page}) => {
      await start(page, {width, text: LINES});
      await input(page).click();
      await openBox(page, width);
      await page.evaluate(() => history.back());
      await expect(win(page).locator('.ed-pop:visible')).toHaveCount(0);
      await expect(win(page)).toBeVisible();
      expect(await closed(page)).toEqual([]);
      await page.evaluate(() => history.back());
      await expect(win(page)).toHaveCount(0);
      expect((await closed(page)).length).toBe(1);
      expect(await saves(page)).toEqual([]);
    });

    test('뒤로 가기: 표 칸 메뉴도 먼저 닫히고, 상자를 선택으로 닫으면 기록이 남지 않아 뒤로 가기 한 번에 창이 닫힘', async ({page}) => {
      await start(page, {width, doc: doc(table)});
      const cell = win(page).locator('td').first();
      await cell.click({button: 'right'});
      const ctx = page.getByRole('menu', {name: '표 칸 메뉴'});
      await expect(ctx).toBeVisible();
      await page.evaluate(() => history.back());
      await expect(ctx).toBeHidden();
      await expect(win(page)).toBeVisible();
      // A box closed by a choice gives its history entry back: one Back now closes the window.
      await openBox(page, width);
      await page.keyboard.press('Escape');
      await expect(win(page).locator('.ed-pop:visible')).toHaveCount(0);
      await expect(win(page)).toBeVisible();
      await page.evaluate(() => history.back());
      await expect(win(page)).toHaveCount(0);
    });

    // 기능 점검 12/28: 쓴 글을 맡길 곳(서버 keep·여는 곳의 칸 backKeeps)이 없는 창은 뒤로가기에서도 [✕]와 같은 물음을 연다.
    test('뒤로 가기: 글을 맡길 곳이 없는 창은 고친 글이 있으면 묻고, 계속 쓰기면 글이 그대로, 닫기를 골라야 닫힘', async ({page}) => {
      const errors = await start(page, {width, text: LINES});
      await input(page).click();
      await page.keyboard.type('고친 글 ');
      const sheet = page.locator('#edwCloseSheet');
      await page.evaluate(() => history.back());
      await expect(sheet).toBeVisible();
      await expect(win(page)).toBeVisible();
      expect(await closed(page)).toEqual([]);
      await sheetPick(page, '#edwCloseSheet', '계속 쓰기');
      await expect(sheet).toBeHidden();
      await expect(win(page)).toBeVisible();
      expect(await plainOf(page)).toContain('고친 글');
      // 한 번 더 뒤로가기 = 다시 묻는다(창의 기록 칸이 다시 쌓여 있다). 물음이 뜬 채 뒤로가기 = 물음만 닫힌다.
      await page.evaluate(() => history.back());
      await expect(sheet).toBeVisible();
      await page.evaluate(() => history.back());
      await expect(sheet).toBeHidden();
      await expect(win(page)).toBeVisible();
      expect(await plainOf(page)).toContain('고친 글');
      await page.evaluate(() => history.back());
      await expect(sheet).toBeVisible();
      await sheetPick(page, '#edwCloseSheet', '저장하지 않고 닫기');
      await expect(win(page)).toHaveCount(0);
      expect((await closed(page)).length).toBe(1);
      expect(await saves(page)).toEqual([]);
      await expect(page.locator('#homeView')).toBeVisible();
      expect(errors).toEqual([]);
    });

    test('뒤로 가기: 고친 것이 없으면 묻지 않고 닫힘', async ({page}) => {
      await start(page, {width, text: LINES});
      await input(page).click();
      await page.evaluate(() => history.back());
      await expect(win(page)).toHaveCount(0);
      await expect(page.locator('#edwCloseSheet')).toBeHidden();
      expect((await closed(page))[0]).toMatchObject({changed: false});
    });

    test('뒤로 가기로 닫으면 수정한 글은 onClose로 넘어옴(잃지 않음) — 여는 곳이 글을 받는 창(backKeeps)', async ({page}) => {
      await start(page, {width, text: '', backKeeps: true});
      await input(page).click();
      await page.keyboard.type('쓰던 글');
      await page.evaluate(() => history.back());
      await expect(win(page)).toHaveCount(0);
      expect((await closed(page))[0]).toMatchObject({changed: true, text: '쓰던 글', saved: false});
      expect(await saves(page)).toEqual([]);
    });

    test('Esc: 상자가 열려 있으면 상자만, 없으면 창이 닫힘', async ({page}) => {
      test.skip(width < 700, 'Esc is a keyboard rule (PC)');
      await start(page, {width, text: LINES});
      await input(page).click();
      await openBox(page, width);
      await page.keyboard.press('Escape');
      await expect(win(page)).toBeVisible();
      await expect(win(page).locator('.ed-pop:visible')).toHaveCount(0);
      await input(page).click();
      await page.keyboard.press('Escape');
      await expect(win(page)).toHaveCount(0);
    });

    test('내보내기: 텔레그램용·한글용 복사 줄이 나오고 HWP는 준비 중', async ({page}) => {
      await start(page, {width, text: LINES});
      await win(page).getByRole('button', {name: '내보내기', exact: true}).click();
      await expect(page.locator('#edwExportSheet')).toBeVisible();
      await expect(page.locator('#edwExportSheet .home-choice-row')).toHaveText(['텔레그램용 복사', '한글용 복사', 'HWP 파일로 받기']);
      await sheetPick(page, '#edwExportSheet', 'HWP 파일로 받기');
      await expect(win(page).locator('.ed-window-status')).toContainText('준비 중');
    });
  });
}

test.describe('폰 390: 하단바', () => {
  test.use({hasTouch: true});

  // S48-6b UI-메뉴판쓰기창(2026-11-02 사용자 결정, #1708 질문 5): 폰 쓰기 창이 열리면 하단 탭이 숨고 창이 화면 끝까지 쓴다(나가기는 ✕·뒤로 가기).
  test('창이 열리면 하단 탭이 숨고 창이 화면 끝까지, 작은 상자는 창 안에, 닫으면 탭이 돌아옴', async ({page}) => {
    await start(page, {width: 390, text: LINES});
    const tabs = page.locator('.mobile-tabs');
    await expect(tabs).toBeHidden();
    const box = await win(page).boundingBox();
    expect(Math.round(box.y + box.height)).toBe(844);
    // The bottom [취소][저장] row is the window's lowest row, at the screen's end.
    const actions = await win(page).locator('.ed-window-actions').boundingBox();
    expect(Math.round(actions.y + actions.height)).toBe(844);
    await input(page).click();
    await openBox(page, 390);
    const pop = await win(page).locator('.ed-pop:visible').first().boundingBox();
    expect(pop.y + pop.height).toBeLessThanOrEqual(box.y + box.height);
    expect(pop.x).toBeGreaterThanOrEqual(0);
    expect(pop.x + pop.width).toBeLessThanOrEqual(390);
    await page.evaluate(() => window.__edw.close());
    await expect(win(page)).toHaveCount(0);
    await expect(tabs).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kptu-mobile-tab-height').trim())).toBe('48px');
  });

  test('창 맨 아래(옛 하단 탭 자리)를 눌러도 다른 화면으로 가지 않음, 수정한 글은 ✕가 먼저 물음', async ({page}) => {
    await start(page, {width: 390, text: LINES});
    const before = await page.evaluate(() => window.KPTURouter.current);
    expect(await page.evaluate(() => !!document.elementFromPoint(300, 844 - 10)?.closest('#edWindow'))).toBe(true);
    await win(page).locator('.ed-input').click();
    await page.keyboard.type('수정');
    await win(page).getByRole('button', {name: '닫기', exact: true}).click();
    await expect(page.locator('#edwCloseSheet')).toBeVisible();
    await expect(win(page)).toBeVisible();
    await sheetPick(page, '#edwCloseSheet', '저장하지 않고 닫기');
    await expect(win(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.KPTURouter.current)).toBe(before);
    expect(await saves(page)).toEqual([]);
    await expect(page.locator('.mobile-tabs')).toBeVisible();
  });
});

// The leave-by-menu path stays for the PC menu beside the window (the phone tabs are hidden while it is open).
test.describe('PC 1280: 앱 메뉴 누르기', () => {
  test('메뉴를 누르면 창이 먼저 닫히고 그 화면으로 감, 수정한 글이 있으면 먼저 물음', async ({page}) => {
    await start(page, {width: 1280, text: LINES});
    await win(page).locator('.ed-input').click();
    await page.keyboard.type('수정');
    // NAV-잊지말기메뉴뺌: 왼쪽 메뉴에 [잊지 말기] 줄이 없어 [일정] 줄을 누른다.
    await navClick(page.locator('#appView>.app-nav .nav-btn[data-view="calendar"]').first());
    await expect(page.locator('#edwCloseSheet')).toBeVisible();
    await expect(win(page)).toBeVisible();
    await sheetPick(page, '#edwCloseSheet', '저장하지 않고 닫기');
    await expect(win(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('calendar');
    expect(await saves(page)).toEqual([]);
  });

  test('수정하지 않았으면 묻지 않고 바로 그 화면으로 감', async ({page}) => {
    await start(page, {width: 1280, text: LINES});
    await navClick(page.locator('#appView>.app-nav .nav-btn[data-view="calendar"]').first());
    await expect(win(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('calendar');
  });
});

test.describe('PC 1280: 앱 메뉴 옆', () => {
  test('창이 세로 메뉴를 가리지 않고 그 옆 본문 자리에서만 열림', async ({page}) => {
    await start(page, {width: 1280, text: LINES});
    const nav = await page.locator('#appView>.app-nav').boundingBox();
    const box = await win(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(nav.x + nav.width);
    await expect(win(page)).toHaveAttribute('data-ed-nav', 'side');
  });
});

// STAB-가족노트로시험: 편집기 글꼴 묶음(prosemirror)이 늦게 와도 ✕의 답은 같다. 미리 채운 새 글 창은 편집기가 실리기 전에 눌러도 한 번 묻고,
// 고쳐 여는 창은 묻지 않고 닫는다. 묶음은 시험이 풀어 줄 때까지 붙잡아 둔다(시간 대기 없음).
test('편집기가 실리기 전 ✕: 미리 채운 새 글은 묻고, 고쳐 여는 창은 그냥 닫는다', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  let release;
  const gate = new Promise(r => { release = r; });
  await page.route(u => u.pathname.endsWith('/prosemirror.min.mjs'), async r => { await gate; await r.continue(); });
  await openHome(page);
  for (const draft of [true, false]) {
    await page.evaluate(o => import('/app/ed-window.js').then(m => {
      window.__closed = [];
      window.__edw = m.openEdWindow({title: '시험 쓰기', text: '미리 채운 줄', draft: o, save: {run: async () => ({ok: true})}, onClose: r => { window.__closed.push(r); }});
    }), draft);
    await expect(win(page)).toBeVisible();
    expect(await page.evaluate(() => !!window.__edw.editor)).toBe(false);
    await win(page).getByRole('button', {name: '닫기', exact: true}).click();
    if (draft) {
      await sheetPick(page, '#edwCloseSheet', '저장하지 않고 닫기');
      await expect(win(page)).toHaveCount(0);
      expect((await closed(page))[0]).toMatchObject({saved: false});
    } else {
      await expect(win(page)).toHaveCount(0);
      await expect(page.locator('#edwCloseSheet')).toBeHidden();
      expect((await closed(page))[0]).toMatchObject({saved: false, changed: false});
    }
  }
  release();
});

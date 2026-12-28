// ED2 폰·펼친 폴드(요청 #5213): 손가락 기기에서 글자를 고르면 PC와 같은 서식 줄이 고른 글 아래에 뜬다. [인용]도 이 줄 안에 있다.
// 자리(손잡이·폰 자체 메뉴·자판·위 서식 줄) · 멈춘 뒤 한 번 · 눌러도 고른 글 그대로 · 폰이 고른 글을 풀어도 적용 · ↶ 한 번 · 스크롤 · 한글 조합. 합성 데이터만.
// 뒤로가기 순서와 실제 노트 화면은 아래 '노트 화면' 시험. 안드로이드 자체 메뉴·손잡이는 브라우저 흉내에 없어 자리(여백)만 본다.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';
import {noteMenuAction} from './helpers/note-menu.mjs';
import {noteField} from './helpers/note-editor.mjs';

const url = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const docOf = (...c) => ({v: 'ed1', doc: {type: 'doc', content: c}});
const LINES = Array.from({length: 60}, (_, i) => p(`${i + 1}번째 합성 문단입니다`));
const open = async (page, d) => {
  await page.goto(`${url}?doc=${encodeURIComponent(JSON.stringify(d))}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await page.locator('.ed-box .ProseMirror').focus();
};
const pop = page => page.getByRole('toolbar', {name: '글자 서식'});
const press = (page, name) => pop(page).getByRole('button', {name, exact: true});
// 손가락 고르기가 남기는 모양(글자 위 DOM 범위). 손잡이를 끄는 것은 이 범위가 거듭 바뀌는 것이다.
const choose = (page, from, to = from) => page.evaluate(([from, to]) => {
  const find = (word, end) => {
    const walker = document.createTreeWalker(document.querySelector('.ed-box .ProseMirror'), NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) { const i = n.data.indexOf(word); if (i >= 0) return [n, end ? i + word.length : i]; }
    throw new Error(`없음: ${word}`);
  };
  const r = document.createRange(); r.setStart(...find(from, false)); r.setEnd(...find(to, true));
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  document.querySelector('.ed-box .ProseMirror').dispatchEvent(new KeyboardEvent('keyup', {bubbles: true})); // 편집기가 고른 글을 바로 읽게(ed-editor.js syncSelection)
}, [from, to]);
const chosen = page => page.evaluate(() => getSelection().toString());
const marks = page => page.evaluate(() => { const out = []; window.ed.view.state.doc.descendants(n => { if (n.isText && n.marks.length) out.push([n.text, ...n.marks.map(m => m.type.name + (m.attrs.color ? ':' + m.attrs.color : ''))]); }); return out; });
const undo = page => page.locator('.ed-tools').getByRole('button', {name: '되돌리기', exact: true});
const boxes = page => page.evaluate(() => {
  const b = el => { const r = el?.getBoundingClientRect(); return r && {left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height, width: r.width}; };
  const root = document.querySelector('.ed-box .ProseMirror').closest('.ed-root') || document;
  return {bar: b(document.querySelector('.ed-fmtpop')), sel: b(getSelection().getRangeAt(0)), stick: b(root.querySelector('.ed-stick')), vw: innerWidth, vh: innerHeight};
});
// 자판 흉내: 화면 위만 덮는 자판(보이는 화면 높이만 줄어듦).
const keyboard = (page, cover) => page.evaluate(cover => {
  if (cover) Object.defineProperty(visualViewport, 'height', {configurable: true, value: innerHeight - cover}); else delete visualViewport.height;
  visualViewport.dispatchEvent(new Event('resize'));
}, cover);
const NAMES = ['B', 'I', 'U', 'S', '형광펜', '글자색', '링크', '서식 삭제', '인용'];

for (const [name, viewport] of [['폰 412', {width: 412, height: 860}], ['폰 360', {width: 360, height: 740}], ['폰 344', {width: 344, height: 860}], ['폴드 펼침 700', {width: 700, height: 840}], ['폴드 펼침 884', {width: 884, height: 1000}]]) {
  test.describe(name, () => {
    test.use({viewport, hasTouch: true, isMobile: true});

    test('ED2 고르면 같은 서식 줄이 고른 글 아래 한 줄로, [인용]도 그 안에', async ({page}) => {
      await open(page, docOf(p('가나다 라마바 사아자'), p('둘째 문단 글')));
      await expect(pop(page)).toBeHidden();
      await choose(page, '라마바');
      await expect(pop(page)).toBeVisible();
      await expect(pop(page).locator('button')).toHaveText(NAMES);
      await expect(page.locator('.ed-qmenu')).toBeHidden(); // [인용]이 따로 뜨지 않는다
      const {bar, sel, stick, vw} = await boxes(page);
      expect(bar.top).toBeGreaterThanOrEqual(sel.bottom + 24); // 손잡이 자리
      expect(bar.top).toBeLessThan(sel.bottom + 48);
      expect(bar.top).toBeGreaterThanOrEqual(stick.bottom);
      expect(bar.left).toBeGreaterThanOrEqual(8); expect(bar.right).toBeLessThanOrEqual(vw - 8 + 0.5);
      expect(bar.height).toBeLessThan(48); // 한 줄
      const cells = await pop(page).locator('button').evaluateAll(list => list.map(b => { const r = b.getBoundingClientRect(); return {top: r.top, h: r.height, w: r.width, right: r.right}; }));
      for (const c of cells) { expect(c.h).toBeGreaterThanOrEqual(36); expect(c.w).toBeGreaterThanOrEqual(36); expect(c.top).toBe(cells[0].top); }
      expect(cells[4].right).toBeLessThanOrEqual(bar.right); // 형광펜은 밀지 않아도 다 보인다
      // 넘치면 옆으로 밀어 [인용]까지, 밀어도 줄은 그 자리.
      await pop(page).evaluate(el => { el.scrollLeft = 999; });
      await expect.poll(() => press(page, '선택한 글 인용').evaluate(b => b.getBoundingClientRect().right <= b.parentElement.getBoundingClientRect().right)).toBe(true);
      expect((await boxes(page)).bar.top).toBe(bar.top);
    });

    test('ED2 형광펜은 두 번에 칠해지고 고른 글·초점 그대로, ↶ 한 번에 돌아온다', async ({page}) => {
      await open(page, docOf(p('가나다 라마바 사아자')));
      const field = page.getByRole('textbox', {name: '본문'});
      await choose(page, '라마바');
      await press(page, '형광펜').tap();
      await expect(pop(page).locator('.ed-fmt-swatch')).toHaveCount(4);
      await expect(pop(page).locator('.ed-fmt-swatch').first()).toHaveAccessibleName('형광펜 노랑'); // PC와 같은 순서
      await expect(field).toBeFocused();
      const fits = await boxes(page); expect(fits.bar.right).toBeLessThanOrEqual(fits.vw - 7);
      await press(page, '형광펜 분홍').tap();
      expect(await marks(page)).toEqual([['라마바', 'highlight:pink']]);
      expect(await chosen(page)).toBe('라마바');
      await expect(field).toBeFocused();
      await expect(pop(page).locator('button')).toHaveText(NAMES); // 칠한 뒤 단추 줄로, 계속 떠 있다
      await press(page, '글자색').tap();
      await expect(pop(page).locator('.ed-fmt-swatch')).toHaveCount(6);
      await pop(page).locator('.ed-fmt-swatch').nth(1).tap();
      expect((await marks(page))[0]).toHaveLength(3);
      await press(page, '굵게').tap();
      await expect(press(page, '굵게')).toHaveAttribute('aria-pressed', 'true');
      expect((await marks(page))[0]).toHaveLength(4);
      for (const left of [3, 2, 0]) { await undo(page).tap(); await expect.poll(async () => (await marks(page))[0]?.length || 0).toBe(left); }
    });

    test('ED2 [인용]은 고른 글 아래 인용 칸을 만들고 줄은 닫힌다, ↶ 한 번에 돌아온다', async ({page}) => {
      await open(page, docOf(p('가나다 라마바 사아자'), p('둘째')));
      await choose(page, '라마바');
      await expect(pop(page)).toBeVisible();
      await press(page, '선택한 글 인용').tap();
      await expect(page.locator('.ed-box blockquote.ed-quote')).toHaveText('라마바');
      await expect(pop(page)).toBeHidden();
      await expect(page.getByRole('textbox', {name: '본문'})).toBeFocused();
      await undo(page).tap();
      await expect(page.locator('.ed-box blockquote')).toHaveCount(0);
    });

    test('ED2 자판이 뜨면 자판 위에, 아래 자리가 없으면 고른 글 위(폰 자체 메뉴 자리 띄움), 스크롤하면 따라간다', async ({page}) => {
      await open(page, docOf(...LINES));
      await choose(page, '8번째 합성');
      await expect(pop(page)).toBeVisible();
      let b = await boxes(page);
      const gap = b.bar.top - b.sel.bottom;
      // 자판 위 끝이 고른 글 바로 밑: 아래에는 못 놓는다.
      const top = Math.round(b.sel.bottom + 40);
      await keyboard(page, viewport.height - top);
      await expect.poll(async () => { const x = await boxes(page); return x.sel.top - x.bar.bottom; }).toBeGreaterThanOrEqual(56);
      b = await boxes(page);
      expect(b.bar.top).toBeGreaterThanOrEqual(b.stick.bottom);
      await keyboard(page, 0);
      await expect.poll(async () => { const x = await boxes(page); return Math.round(x.bar.top - x.sel.bottom - gap); }).toBe(0);
      // 스크롤: 고른 글과 같은 만큼 움직인다.
      const before = (await boxes(page)).sel.top;
      await page.evaluate(() => { for (let el = document.querySelector('.ed-box'); el; el = el.parentElement) el.scrollTop += 40; });
      await expect.poll(async () => (await boxes(page)).sel.top).toBeLessThan(before);
      await expect.poll(async () => { const x = await boxes(page); return Math.round(x.bar.top - x.sel.bottom - gap); }).toBe(0);
    });

    test('ED2 화면보다 긴 글을 고르면 보이는 화면 맨 아래에, 끝 손잡이는 덮지 않는다', async ({page}) => {
      await open(page, docOf(...LINES));
      await keyboard(page, viewport.height - 420);
      await choose(page, '1번째 합성', '60번째 합성');
      await expect(pop(page)).toBeVisible();
      const {bar, stick} = await boxes(page);
      expect(bar.bottom).toBeLessThanOrEqual(420 - 8); expect(bar.top).toBeGreaterThanOrEqual(stick.bottom);
    });
  });
}

test.describe('폰 412 때와 놓침', () => {
  test.use({viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true});

  test('ED2 손잡이를 끄는 동안에는 뜨지 않고 멈춘 뒤 한 번만 뜬다', async ({page}) => {
    await open(page, docOf(p('가나다 라마바 사아자 차카타')));
    await page.evaluate(() => { window.shows = 0; const el = document.querySelector('.ed-fmtpop'); let was = el.hidden; new MutationObserver(() => { if (was && !el.hidden) window.shows++; was = el.hidden; }).observe(el, {attributes: true, attributeFilter: ['hidden']}); });
    // 손잡이 끌기 흉내: 고른 끝이 50ms마다 한 글자씩 늘어난다(페이지 안에서 정한 박자로 돌려 시험 컴퓨터 속도를 타지 않게).
    await page.evaluate(async () => {
      const n = document.querySelector('.ed-box p').firstChild;
      for (let end = 1; end <= 11; end++) { getSelection().setBaseAndExtent(n, 0, n, end); await new Promise(r => setTimeout(r, 50)); if (!document.querySelector('.ed-fmtpop').hidden) window.early = true; }
    });
    await expect(pop(page)).toBeVisible();
    expect(await page.evaluate(() => [window.shows, !!window.early])).toEqual([1, false]);
    // 떠 있는 줄도 다시 끌면 숨고, 멈추면 새 자리에 한 번.
    await page.evaluate(() => { const n = document.querySelector('.ed-box p').firstChild; getSelection().setBaseAndExtent(n, 4, n, 7); });
    await expect.poll(() => page.evaluate(() => window.shows)).toBe(2);
    expect(await chosen(page)).toBe('라마바');
  });

  test('ED2 줄을 누르는 사이 폰이 고른 글을 풀어도 뜰 때 받아 둔 자리에 칠한다', async ({page}) => {
    await open(page, docOf(p('가나다 라마바 사아자')));
    await choose(page, '라마바');
    await expect(pop(page)).toBeVisible();
    // 손가락이 닿은 순간(pointerdown) 고른 글이 풀린다.
    await page.evaluate(() => document.querySelector('.ed-fmtpop').addEventListener('pointerdown', () => getSelection().collapseToEnd()));
    await press(page, '형광펜').tap();
    await press(page, '형광펜 노랑').tap();
    expect(await marks(page)).toEqual([['라마바', 'highlight:yellow']]);
    expect(await chosen(page)).toBe('라마바');
    // 누르지 않고 푼 것이면 닫힌다.
    await page.waitForTimeout(900); // 누름 뒤 기다리는 시간(PRESS_MS)이 지난 뒤
    await page.evaluate(() => getSelection().collapseToEnd());
    await expect(pop(page)).toBeHidden();
  });

  // CI에서 한 번 난 실패(누른 뒤 글 칸 초점이 빠짐): 누름이 누른 횟수 0(detail 0)으로 와도 키보드 누름으로 보고 초점을 줄로 옮기면 안 된다(폰 자판이 닫힌다).
  test('ED2 손가락 누름은 누른 횟수가 0으로 와도 글 칸 초점을 지킨다', async ({page}) => {
    await open(page, docOf(p('가나다 라마바 사아자')));
    await choose(page, '라마바');
    await expect(pop(page)).toBeVisible();
    for (const name of ['형광펜', '형광펜 하늘', '굵게']) {
      await press(page, name).evaluate(b => { b.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, pointerType: 'touch'})); b.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, detail: 0})); });
      await expect(page.getByRole('textbox', {name: '본문'})).toBeFocused();
    }
    expect((await marks(page))[0]).toEqual(expect.arrayContaining(['highlight:blue', 'strong']));
  });

  test('ED2 코드 칸·빈칸만 고른 때·한글 조합 중에는 뜨지 않는다', async ({page}) => {
    await open(page, docOf({type: 'code_block', content: [{type: 'text', text: 'abc def'}]}, p('가   나')));
    await choose(page, 'abc');
    await expect(page.locator('.ed-qmenu')).toBeVisible(); // 서식이 없는 코드 칸은 예전처럼 [인용]만
    await page.waitForTimeout(400);
    await expect(pop(page)).toBeHidden();
    await choose(page, '   ');
    await page.waitForTimeout(400);
    await expect(pop(page)).toBeHidden();
    await choose(page, '나');
    await expect(pop(page)).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.imeSetComposition', {text: '하', selectionStart: 0, selectionEnd: 1});
    await expect(pop(page)).toBeHidden();
    await page.waitForTimeout(400);
    await expect(pop(page)).toBeHidden();
    await cdp.send('Input.insertText', {text: '하나'});
    await choose(page, '하나');
    await expect(pop(page)).toBeVisible();
  });

  test('ED2 [링크]를 누르면 고른 글에 링크를 단다', async ({page}) => {
    await open(page, docOf(p('가나다 라마바 사아자')));
    await choose(page, '라마바');
    await press(page, '링크').tap();
    const input = page.locator('.ed-link-input');
    await expect(input).toBeFocused();
    await expect(pop(page)).toBeHidden();
    await input.fill('https://example.com/');
    await page.keyboard.press('Enter');
    await expect(page.locator('.ed-box a')).toHaveText('라마바');
  });
});

// 마우스로 쓰는 창은 지금 그대로(ed-format-pop.spec.mjs가 전부 지킨다). 여기서는 손가락용 모양·[인용]이 새지 않는지만.
test.describe('PC 1280 회귀', () => {
  test.use({viewport: {width: 1280, height: 800}});
  test('ED2 PC 서식 창은 고른 글 위, 단추 여덟, [인용]은 아래 따로', async ({page}) => {
    await open(page, docOf(p('위 문단'), p('가나다 라마바 사아자')));
    await choose(page, '라마바');
    await expect(pop(page)).toBeVisible();
    await expect(pop(page).locator('button')).toHaveText(NAMES.slice(0, 8));
    await expect(page.locator('.ed-qmenu')).toBeVisible();
    const {bar, sel} = await boxes(page);
    expect(bar.bottom).toBeLessThanOrEqual(sel.top); expect(bar.height).toBeLessThan(40);
  });
});

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', at = '2026-10-20T01:00:00Z';
const NOTE = {id: 'n-ft', workspace_id: 'w', kind: 'note', title: '합성 서식 노트', raw_text: '첫 문단은 그대로 둔다\n\n이 문장에 형광펜을 칠한다\n\n끝 문단', occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}};
async function openNote(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({json: new URL(r.request().url()).searchParams.get('metadata') ? [] : [NOTE]}) : r.fulfill({status: 500, json: {}}));
  await page.route(SB + '/rest/v1/app_record_links?**', r => r.fulfill({json: []}));
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  return errors;
}
for (const width of [412, 700]) {
  test.describe(`노트 화면 ${width}`, () => {
    test.use({viewport: {width, height: 860}, hasTouch: true, isMobile: true});
    test('ED2 뒤로가기는 색 줄 → 서식 줄 → 화면 순, 단추 높이·하단바', async ({page}) => {
      const errors = await openNote(page);
      await page.locator('[data-note-host] [data-note-row]').filter({hasText: '합성 서식 노트'}).tap();
      await noteMenuAction(page, 'data-note-edit', {width});
      const field = noteField(page); await expect(field).toBeVisible(); await field.focus();
      await choose(page, '형광펜을');
      await expect(pop(page)).toBeVisible();
      expect(await pop(page).locator('button').evaluateAll(l => l.every(b => b.getBoundingClientRect().height === 36))).toBe(true); // 앱 공용 단추 규칙이 바꾸지 않는다
      await press(page, '형광펜').tap();
      await expect(pop(page).locator('.ed-fmt-swatch')).toHaveCount(4);
      await page.goBack();
      await expect(pop(page).locator('.ed-fmt-swatch')).toHaveCount(0);
      await expect(pop(page)).toBeVisible();
      await page.goBack();
      await expect(pop(page)).toBeHidden();
      await expect(field).toBeVisible();
      expect(await chosen(page)).toBe('형광펜을');
      // 다시 골라 칠하면 줄이 다시 뜨고, 칠한 뒤 뒤로가기 한 번 = 서식 줄만.
      await choose(page, '문장에');
      await press(page, '형광펜').tap(); await press(page, '형광펜 연두').tap();
      await expect(field.locator('mark.ed-hl-green')).toHaveText('문장에');
      await expect(pop(page).locator('.ed-fmt-swatch')).toHaveCount(0);
      await page.goBack();
      await expect(pop(page)).toBeHidden();
      await expect(field.locator('mark.ed-hl-green')).toHaveText('문장에');
      expect(errors).toEqual([]);
    });
  });
}
// 편집기는 처음 초점이 온 20ms 뒤 브라우저의 커서를 자기가 아는 자리로 되돌린다. 화면이 바쁘면 그 예약이 '고른 글이 바뀌었다'는 알림보다 먼저 와서,
// 막 고른 글(꾹 눌러 낱말 고르기)이 풀리고 서식 줄이 뜨지 않았다. 그 차례를 늘 같게 만들려고 20ms 예약을 붙잡았다가 고른 바로 뒤에 부른다.
test.describe('초점 직후 고르기 412', () => {
  test.use({viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true});
  test('ED2 초점이 오자마자 고른 글은 편집기가 읽기 전에도 풀리지 않고 서식 줄이 뜬다', async ({page}) => {
    await page.goto(`${url}?doc=${encodeURIComponent(JSON.stringify(docOf(p('가나다 라마바 사아자'))))}`);
    await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
    const held = await page.evaluate(() => {
      const real = window.setTimeout, held = []; window.setTimeout = (fn, ms, ...rest) => ms === 20 ? held.push(fn) : real(fn, ms, ...rest);
      const box = document.querySelector('.ed-box .ProseMirror'), n = box.querySelector('p').firstChild;
      box.focus(); getSelection().setBaseAndExtent(n, 4, n, 7);
      window.setTimeout = real; held.forEach(fn => fn()); return held.length;
    });
    expect(held).toBe(1);
    await expect(pop(page)).toBeVisible();
    expect(await chosen(page)).toBe('라마바');
  });
});
test.describe('새 노트 창 412', () => {
  test.use({viewport: {width: 412, height: 860}, hasTouch: true, isMobile: true});
  test('ED2 새 노트 창에서도 같은 줄', async ({page}) => {
    await openNote(page);
    await page.locator('[data-note-new]:visible').first().tap();
    const field = page.locator('#edWindow .ed-window-body .ProseMirror');
    await expect(field).toBeVisible(); await field.focus();
    await page.keyboard.insertText('새 노트에 쓴 합성 글');
    await page.evaluate(() => { const n = document.querySelector('#edWindow .ProseMirror p').firstChild; getSelection().setBaseAndExtent(n, 0, n, 3); });
    await expect(pop(page)).toBeVisible();
    await expect(pop(page).locator('button')).toHaveText(NAMES);
    await press(page, '형광펜').tap(); await press(page, '형광펜 노랑').tap();
    await expect(field.locator('mark')).toHaveText('새 노');
  });
});
